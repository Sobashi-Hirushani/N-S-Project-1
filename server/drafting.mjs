import { readAiConfig, formatAiError, testConnection, fillTemplate, editDocument, composeSteps, writeReportSummary } from './aiService.js';
import { documentGuides } from '../src/guides.ts';
import { loadClientReport, renderReport } from './client-reports.mjs';
import { compileGuide, loadGuide } from './document-guides.mjs';
import { resolveDraftContext } from './memory.mjs';
import { requireVerifiedEmail } from './email-verification.mjs';
import { boundedOperation, resourceRateLimit } from './resource-limits.mjs';
import { businessDraftUsage, reserveBusinessDraft, settleBusinessDraft, utcBillingMonth } from './business-draft-usage.mjs';
import { randomUUID } from 'node:crypto';

export async function generateReportDraft(report, ai, fetcher = fetch, memory = '') {
  const config = ai ? readAiConfig(process.env, ai) : readAiConfig();
  const observations = await writeReportSummary(config, fetcher, { report, memory });
  return renderReport(report, observations);
}

export async function generateDraft({ kind, brief, memory, ai, fetcher = fetch, guide }) {
  const config = ai ? readAiConfig(process.env, ai) : readAiConfig();
  const headings = guide ? documentGuides[kind].headings : undefined;
  if (!ai && (!config.key || !config.model)) {
    if (!guide) return outlineDraft(kind, brief, memory);
    const fallbackHeadings = documentGuides[kind].headings;
    return [...fallbackHeadings.map((heading, index) => heading + '\n' + (guide[index] || '[Complete during review.]')),
      ...(memory ? ['Workspace guidance\n' + memory] : [])].join('\n\n');
  }
  return composeSteps(config, fetcher, { kind, brief, memory, headings });
}

export async function fillTemplateWithAi({ templateTitle, templateKind, templateContent, requirements = '', fields, memory = '', ai, fetcher = fetch }) {
  const config = ai ? readAiConfig(process.env, ai) : readAiConfig();
  return fillTemplate(config, fetcher, { templateTitle, templateKind, templateContent, requirements, fields, memory });
}

export function formatProviderError(err) {
  return formatAiError(err);
}

export function readGeminiDailyLimit(value = '200') {
  if (!/^[1-9][0-9]{0,4}$/.test(value)) {
    throw new Error('GEMINI_GLOBAL_DAILY_LIMIT must be an integer from 1 to 99999.');
  }
  return Number(value);
}

const sections = {
  sop: ['Purpose and scope', 'Roles and prerequisites', 'Procedure', 'Quality checks and exceptions'],
  report: ['Executive summary', 'Source metrics', 'Observed changes', 'Decisions and next actions'],
  'work-instruction': ['Expected outcome', 'Materials and prerequisites', 'Instructions', 'Completion checks'],
  'training-guide': ['Learning objectives', 'Preparation', 'Practice activities', 'Assessment and feedback'],
  'qa-checklist': ['Scope and evidence', 'Verification items', 'Exceptions and escalation', 'Approval'],
  policy: ['Purpose and applicability', 'Requirements', 'Roles and exceptions', 'Review and approval'],
};

const templateKinds = new Set(Object.keys(sections));

export function outlineDraft(kind, brief, memory) {
  const headings = sections[kind];
  return [
    'Brief\n' + brief,
    ...(memory ? ['Workspace guidance\n' + memory] : []),
    ...headings.map((heading) => heading + '\n[Complete during review.]'),
  ].join('\n\n');
}

export function mountDrafting({ workspace, db, ai, requireWriteAccess, getLimits, fetcher = fetch, geminiDailyLimit = readGeminiDailyLimit() }) {
  const aiConfig = readAiConfig(process.env, ai);

  workspace.get('/drafting', async (req, res) => {
    const limits = await getLimits(req.workspace.id);
    const allowance = limits.id === 'business' ? await businessDraftUsage(db, req.account.id, limits) : undefined;
    const isConfigured = Boolean(aiConfig.key && aiConfig.model);
    res.json({
      ai: isConfigured && Boolean(req.account.allowGemini),
      allowGemini: Boolean(req.account.allowGemini),
      providerAvailable: isConfigured,
      providerStatus: aiConfig.status,
      model: isConfigured ? aiConfig.model : null,
      allowance,
    });
  });

  workspace.post('/drafting/test-connection', requireWriteAccess, async (req, res) => {
    if (req.workspace.role !== 'owner') {
      return res.status(403).json({ ok: false, error: 'Only workspace owners can test the AI connection.', code: 'forbidden' });
    }
    if (!aiConfig.key) {
      return res.status(503).json({
        ok: false,
        code: 'no_server_key',
        error: "AI isn't set up on this server (GEMINI_API_KEY is not configured).",
      });
    }
    if (!aiConfig.model) {
      return res.status(503).json({
        ok: false,
        code: 'missing_model',
        error: "AI isn't set up on this server (GEMINI_MODEL is not configured).",
      });
    }

    const start = Date.now();
    try {
      await testConnection(aiConfig, fetcher, { workspaceId: req.workspace.id });
      const durationMs = Date.now() - start;
      return res.json({
        ok: true,
        model: aiConfig.model,
        status: 'ready',
        responseStatus: 'ok',
        durationMs,
        latencyMs: durationMs,
        message: `Connected to ${aiConfig.model} cleanly.`,
      });
    } catch (err) {
      const formatted = formatAiError(err);
      return res.status(formatted.status).json({ ok: false, code: formatted.code, error: formatted.error });
    }
  });

  async function reserveAiSlot({ workspaceId, accountId, kindKey, limits }) {
    const id = randomUUID();
    const cap = limits.monthlyAi ?? (kindKey === 'report' ? limits.reports : limits.operations);
    const business = limits.id === 'business' ? { id, accountId, kind: kindKey, month: utcBillingMonth(), limit: cap } : null;
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      if (business) {
        const exhausted = await reserveBusinessDraft(connection, business);
        if (exhausted) {
          return {
            errorStatus: 429,
            errorBody: {
              error: 'No Business ' + (kindKey === 'report' ? 'reports' : 'operations drafts') +
                ' are available. ' + exhausted.used + ' of ' + exhausted.limit + ' used. Resets on ' +
                exhausted.resetAt.slice(0, 10) + ' at 00:00 UTC.',
              code: 'business_draft_limit',
              ...exhausted,
            },
          };
        }
      } else {
        await connection.execute('SELECT id FROM workspaces WHERE id=? FOR UPDATE', [workspaceId]);
        await connection.execute('DELETE FROM draft_reservations WHERE workspace_id=? AND expires_at<=UTC_TIMESTAMP()', [workspaceId]);
        const filter = "workspace_id=? AND (? OR kind=?) AND (? OR created_at>=DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-01'))";
        const args = [workspaceId, limits.monthlyAi !== undefined, kindKey, limits.trial === true];
        const [usage] = await connection.execute(
          'SELECT (SELECT COUNT(*) FROM draft_usage WHERE ' + filter +
            ') + (SELECT COUNT(*) FROM draft_reservations WHERE ' + filter + ') AS count',
          [...args, ...args],
        );
        if (usage[0].count >= cap) {
          return { errorStatus: 429, errorBody: { error: 'The workspace has used its AI drafting allowance.' } };
        }
      }
      await connection.execute('INSERT INTO gemini_daily_budget (budget_date, attempts) VALUES (UTC_DATE(), 0) ON DUPLICATE KEY UPDATE attempts=attempts');
      const [daily] = await connection.execute(
        'UPDATE gemini_daily_budget SET attempts=attempts+1 WHERE budget_date=UTC_DATE() AND attempts<?', [geminiDailyLimit],
      );
      if (!daily.affectedRows) {
        return { errorStatus: 429, errorBody: { error: 'Daily AI limit reached for this deployment. Try again tomorrow.' } };
      }
      if (!business) {
        await connection.execute(
          'INSERT INTO draft_reservations VALUES (?, ?, ?, UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL 2 MINUTE))',
          [id, workspaceId, kindKey],
        );
      }
      await connection.commit();
      return { id, business };
    } finally {
      try { await connection.rollback(); } finally { connection.release(); }
    }
  }

  async function releaseAiSlot({ id, workspaceId, business }) {
    if (business) await db.execute('DELETE FROM business_draft_reservations WHERE id=? AND account_id=?', [id, business.accountId]);
    else await db.execute('DELETE FROM draft_reservations WHERE id=? AND workspace_id=?', [id, workspaceId]);
  }

  async function commitAiSlot({ id, workspaceId, business }) {
    const completion = await db.getConnection();
    try {
      await completion.beginTransaction();
      let completed;
      if (business) completed = await settleBusinessDraft(completion, business, true);
      else {
        await completion.execute('SELECT id FROM workspaces WHERE id=? FOR UPDATE', [workspaceId]);
        const [result] = await completion.execute(
          'INSERT INTO draft_usage (id, workspace_id, kind, created_at) SELECT id, workspace_id, kind, created_at FROM draft_reservations WHERE id=? AND workspace_id=? AND expires_at>UTC_TIMESTAMP()',
          [id, workspaceId],
        );
        await completion.execute('DELETE FROM draft_reservations WHERE id=? AND workspace_id=?', [id, workspaceId]);
        completed = Boolean(result.affectedRows);
      }
      await completion.commit();
      return completed;
    } finally {
      try { await completion.rollback(); } finally { completion.release(); }
    }
  }

  const draftWithAi = boundedOperation(2)(async (req, res) => {
    const { kind, brief, guide, report, refineInstruction, currentContent } = res.locals.draftInput;
    const kindKey = kind === 'report' ? 'report' : 'operations';
    const workspaceId = req.workspace.id;
    const limits = await getLimits(workspaceId);
    const slot = await reserveAiSlot({ workspaceId, accountId: req.account.id, kindKey, limits });
    if (slot.errorStatus) return res.status(slot.errorStatus).json(slot.errorBody);

    let content;
    try {
      if (refineInstruction) {
        content = await editDocument(aiConfig, fetcher, { content: currentContent, instruction: refineInstruction, memory: res.locals.draftMemory, workspaceId });
      } else if (report) {
        const obs = await writeReportSummary(aiConfig, fetcher, { report, memory: res.locals.draftMemory, workspaceId });
        content = renderReport(report, obs);
      } else {
        const headings = guide ? documentGuides[kind].headings : undefined;
        content = await composeSteps(aiConfig, fetcher, { kind, brief, memory: res.locals.draftMemory, headings, workspaceId });
      }
    } catch (err) {
      await releaseAiSlot({ id: slot.id, workspaceId, business: slot.business });
      const formatted = formatAiError(err);
      return res.status(formatted.status).json({ error: formatted.error, code: formatted.code });
    }

    const completed = await commitAiSlot({ id: slot.id, workspaceId, business: slot.business });
    if (!completed) return res.status(503).json({ error: 'Draft request expired. Try again.', code: 'reservation_expired' });
    const allowance = slot.business ? await businessDraftUsage(db, slot.business.accountId, limits) : undefined;
    return res.json({ content, source: 'gemini', appliedContext: res.locals.appliedContext, allowance });
  });

  const limitAi = resourceRateLimit(10);
  workspace.post('/drafting',
    (req, res, next) => req.body?.useAi === true ? limitAi(req, res, next) : next(),
    (req, res, next) => req.body?.useAi === true ? requireVerifiedEmail(req, res, next) : next(),
    requireWriteAccess, async (req, res) => {
      if (req.workspace.role === 'viewer') return res.sendStatus(403);
      const { documentId, reportId, useAi, refineInstruction, currentContent } = req.body ?? {};
      if (useAi === true && !req.account.allowGemini) {
        return res.status(403).json({ error: 'Gemini is disabled in your privacy settings.', code: 'user_disabled' });
      }
      let { kind, brief } = req.body ?? {};
      let guide;
      let report;
      if (refineInstruction !== undefined) {
        if (typeof refineInstruction !== 'string' || !refineInstruction.trim() || refineInstruction.length > 500 ||
            typeof currentContent !== 'string' || !currentContent.trim() || currentContent.length > 16000) {
          return res.status(400).json({ error: 'Enter an edit instruction up to 500 characters for your document.' });
        }
        kind = 'sop';
      } else if (reportId !== undefined) {
        const saved = await loadClientReport(db, req.workspace.id, reportId);
        if (!saved) return res.status(404).json({ error: 'Client report not found.' });
        if (saved.archived) return res.status(409).json({ error: 'Restore the report before compiling.' });
        if (!saved.payload) return res.status(400).json({ error: 'Save the report data before compiling.' });
        report = saved.payload;
        kind = 'report';
      } else if (documentId !== undefined) {
        const saved = await loadGuide(db, req.workspace.id, documentId);
        if (!saved) return res.status(404).json({ error: 'Document guide not found.' });
        if (saved.archived) return res.status(409).json({ error: 'Restore the document before compiling.' });
        guide = compileGuide(saved);
        if (!guide) return res.status(400).json({ error: 'Complete the required guide fields before compiling.' });
        kind = saved.kind;
        brief = '';
      } else {
        if (typeof kind !== 'string' || !Object.hasOwn(sections, kind) || typeof brief !== 'string' ||
            !brief.trim() || brief.length > 4000) {
          return res.status(400).json({ error: 'Choose a document type and enter a brief of up to 4,000 characters.' });
        }
        brief = brief.trim();
      }
      if (useAi === true && (!aiConfig.key || !aiConfig.model)) {
        const errorMsg = !aiConfig.key ? "AI isn't set up on this server." : "AI model is not configured on this server.";
        return res.status(503).json({ error: errorMsg, code: !aiConfig.key ? 'no_server_key' : 'missing_model' });
      }
      const context = await resolveDraftContext(db, req.workspace, req.body ?? {});
      if (context.error) return res.status(context.status).json({ error: context.error });
      if (req.body?.guidancePreview !== undefined && req.body.guidancePreview !== context.memory) {
        return res.status(409).json({ error: 'Business Memory changed. Review the selected guidance again.' });
      }
      if (useAi !== true) {
        if (refineInstruction !== undefined) {
          return res.status(400).json({ error: 'Use local edit controls or enable AI drafting in Settings.' });
        }
        const content = report ? renderReport(report) : outlineDraft(kind, brief, context.memory);
        if (content.length > 16000) return res.status(400).json({ error: 'Select less context so the draft fits the editor.' });
        return res.json({ content, source: 'template', appliedContext: context.applied });
      }

      res.locals.draftInput = {
        kind,
        brief,
        guide,
        report,
        refineInstruction: typeof refineInstruction === 'string' ? refineInstruction.trim() : undefined,
        currentContent: typeof currentContent === 'string' ? currentContent : undefined,
      };
      res.locals.draftMemory = context.memory;
      res.locals.appliedContext = context.applied;
      return draftWithAi(req, res);
    });

  workspace.post('/drafting/fill-template',
    limitAi,
    requireVerifiedEmail,
    requireWriteAccess,
    boundedOperation(2)(async (req, res) => {
      if (req.workspace.role === 'viewer') return res.sendStatus(403);
      if (!req.account.allowGemini) {
        return res.status(403).json({ error: 'Gemini is disabled in your privacy settings.', code: 'user_disabled' });
      }
      if (!aiConfig.key || !aiConfig.model) {
        const errorMsg = !aiConfig.key ? "AI isn't set up on this server." : "AI model is not configured on this server.";
        return res.status(503).json({ error: errorMsg, code: !aiConfig.key ? 'no_server_key' : 'missing_model' });
      }

      const { templateTitle, templateKind, templateContent, requirements = '', fields } = req.body ?? {};
      if (
        typeof templateTitle !== 'string' || !templateTitle.trim() || templateTitle.length > 160 ||
        typeof templateKind !== 'string' || !templateKinds.has(templateKind) ||
        typeof templateContent !== 'string' || !templateContent.trim() || templateContent.length > 16000 ||
        typeof requirements !== 'string' || requirements.length > 2000 ||
        !Array.isArray(fields) || fields.length < 1 || fields.length > 25 ||
        fields.some((f) =>
          !f || typeof f.key !== 'string' || !f.key.trim() || f.key.length > 80 ||
          typeof f.label !== 'string' || !f.label.trim() || f.label.length > 120 ||
          (f.hint !== undefined && (typeof f.hint !== 'string' || f.hint.length > 300)) ||
          (f.value !== undefined && (typeof f.value !== 'string' || f.value.length > 700)))
      ) {
        return res.status(400).json({ error: 'Provide a valid template, fields, and requirements up to 2,000 characters.' });
      }

      const context = await resolveDraftContext(db, req.workspace, req.body ?? {});
      if (context.error) return res.status(context.status).json({ error: context.error });
      if (req.body?.guidancePreview !== undefined && req.body.guidancePreview !== context.memory) {
        return res.status(409).json({ error: 'Business Memory changed. Review the selected guidance again.' });
      }

      const kindKey = templateKind === 'report' ? 'report' : 'operations';
      const workspaceId = req.workspace.id;
      const limits = await getLimits(workspaceId);
      const slot = await reserveAiSlot({ workspaceId, accountId: req.account.id, kindKey, limits });
      if (slot.errorStatus) return res.status(slot.errorStatus).json(slot.errorBody);

      let filled;
      try {
        filled = await fillTemplate(aiConfig, fetcher, {
          templateTitle: templateTitle.trim(),
          templateKind,
          templateContent,
          requirements,
          fields,
          memory: context.memory,
          workspaceId,
        });
      } catch (err) {
        await releaseAiSlot({ id: slot.id, workspaceId, business: slot.business });
        const formatted = formatAiError(err);
        return res.status(formatted.status).json({ error: formatted.error, code: formatted.code });
      }

      const completed = await commitAiSlot({ id: slot.id, workspaceId, business: slot.business });
      if (!completed) return res.status(503).json({ error: 'Draft request expired. Try again.', code: 'reservation_expired' });
      const allowance = slot.business ? await businessDraftUsage(db, slot.business.accountId, limits) : undefined;
      return res.json({
        ...filled,
        source: 'gemini',
        appliedContext: context.applied,
        allowance,
      });
    }),
  );
}
