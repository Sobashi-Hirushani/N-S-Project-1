import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as XLSX from '@e965/xlsx';
import { compileGuide, guideFields } from './document-guides.mjs';
import { buildPdf } from './pdf.mjs';
import { streamMetricUpload } from './imports.mjs';
import { readUploadPolicy } from './upload-policy.mjs';
import { Readable } from 'node:stream';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const importMetrics = (format, bytes) => streamMetricUpload(Readable.from([bytes]), { format, megabytes: 2 });

test('upload policy gates large tiers and streaming always removes transient files', async () => {
  const off = readUploadPolicy();
  const on = readUploadPolicy({ TIERED_UPLOADS_ENABLED: 'true', UPLOAD_LIMIT_BUSINESS_MB: '80' });
  assert.deepEqual(['starter', 'professional', 'business'].map(id => off.limitFor({ id })), [2, 2, 2]);
  assert.deepEqual(['starter', 'professional', 'business', 'trial'].map(id => on.limitFor({ id })), [5, 25, 80, 2]);
  const directory = await mkdtemp(join(tmpdir(), 'scribeops-upload-test-'));
  const upload = (input, format = 'csv') => streamMetricUpload(input, { format, megabytes: 2, tempDir: directory });
  try {
    await upload(Readable.from([Buffer.from('metric,value\nClicks,2')]));
    await assert.rejects(upload(Readable.from([Buffer.from('bad')]), 'pdf'), /format/);
    await assert.rejects(upload(Readable.from([Buffer.alloc(2 * 1024 * 1024), Buffer.from('x')])), { status: 413 });
    await assert.rejects(upload(Readable.from(async function* () {
      yield Buffer.from('metric,value\n');
      throw new Error('interrupted');
    }())), /interrupted/);
    assert.deepEqual(await readdir(directory), []);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
import { fillTemplateWithAi, formatProviderError, generateDraft, mountDrafting } from './drafting.mjs';

test('CSV and workbook imports compute exact decimal totals', async () => {
  const values = [['metric', 'value'], ['Clicks', 0.1], ['Clicks', 0.2]];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(values), 'Metrics');
  const expected = { rows: 2, metrics: [{ metric: 'Clicks', total: '0.3' }] };
  assert.deepEqual(await importMetrics('xlsx', XLSX.write(book, { type: 'buffer', bookType: 'xlsx' })), expected);
  assert.deepEqual(await importMetrics('csv', Buffer.from('metric,value\nClicks,0.1\nClicks,0.2')), expected);
  await assert.rejects(importMetrics('xlsx', Buffer.from('unrecognized')), /format/);
});

test('text PDF metrics import and branded PDF generation', async () => {
  // The metric header starts the extracted document; use a plain text PDF fixture.
  const { default: PDFDocument } = await import('pdfkit');
  const fixture = await new Promise((resolve, reject) => {
    const pdf = new PDFDocument();
    const chunks = [];
    pdf.on('data', (chunk) => chunks.push(chunk));
    pdf.on('error', reject);
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.text('metric,value\nClicks,2\nClicks,3').end();
  });
  assert.deepEqual(await importMetrics('pdf', fixture), { rows: 2, metrics: [{ metric: 'Clicks', total: '5' }] });
  const exported = await buildPdf({ title: 'Approval', content: 'Reviewed' }, 'QA Workspace', '#123456');
  assert.match(exported.subarray(0, 8).toString(), /^%PDF-/);
});

test('drafting works without credentials and validates Gemini responses', async () => {
  assert.match(await generateDraft({ kind: 'sop', brief: 'Inspect equipment', memory: 'Review annually' }), /Review annually/);
  const ai = { key: 'test-only', model: 'model-test' };
  const result = await generateDraft({ kind: 'sop', brief: 'Inspect equipment', memory: '', ai, async fetcher(url, options) {
    assert.match(url, /generativelanguage\.googleapis\.com/);
    assert.equal(options.headers['x-goog-api-key'], 'test-only');
    assert.equal(JSON.parse(options.body).generationConfig.responseMimeType, 'application/json');
    return Response.json({ candidates: [{ content: { parts: [{ text: '{"sections":[{"heading":"Procedure","body":"Inspect equipment."}]}' }] } }] });
  } });
  assert.equal(result, 'Procedure\nInspect equipment.');
  await assert.rejects(generateDraft({ kind: 'sop', brief: 'Check', memory: '', ai,
    fetcher: async () => Response.json({ candidates: [] }) }));
});

test('typed imports sum only compatible additive metrics using exact decimals', async () => {
  const header = 'metric,value,type,unit\n';
  const csv = (rows) => importMetrics('csv', Buffer.from(header + rows));
  assert.deepEqual(await csv('Revenue,999999999999.999999,additive,USD\nrevenue,0.000002,additive,USD'),
    { rows: 2, metrics: [{ metric: 'Revenue', type: 'additive', unit: 'USD', total: '1000000000000.000001' }] });
  for (const type of ['non-additive', 'rate', 'ratio', 'average', 'unique-count']) {
    await assert.rejects(csv(`Metric,1,${type},count\nMetric,2,${type},count`), /Repeated metric/);
    assert.equal((await csv(`Metric,1,${type},count`)).metrics[0].type, type);
  }
  await assert.rejects(csv('Revenue,2,additive,USD\nRevenue,3,additive,EUR'), /matching units/);
  await assert.rejects(csv('Unique users,2,additive,count'), /unique counts/);
  await assert.rejects(importMetrics('csv', Buffer.from('metric,value\nCustom,1\ncustom,2')), /Repeated metric/);
});

test('each guided document accepts and compiles the wizard context', () => {
  const input = {
    subject: 'Example document',
    prompt: 'Include the handover steps.',
    department: 'Support',
    experience: 'Team leads',
    roles: 'Team leads (Responsible)',
    purpose: 'Give the team clear instructions.',
    procedure: 'Record the handover.',
  };
  for (const kind of ['sop', 'work-instruction', 'training-guide', 'qa-checklist', 'policy']) {
    const fields = guideFields(kind, input);
    assert.deepEqual(fields, input, kind);
    const draft = compileGuide({ kind, fields }).join('\n');
    for (const value of Object.values(input)) assert.ok(draft.includes(value), kind + ': ' + value);
  }
});

test('guided AI sections must follow the requested schema headings', async () => {
  const request = { kind: 'sop', memory: '', brief: '', ai: { key: 'test', model: 'test' },
    guide: ['Scope', 'Preparation', 'Procedure', 'Exceptions', 'Checks'] };
  const response = (sections) => Response.json({ candidates: [{ content: { parts: [{
    text: JSON.stringify({ sections }),
  }] } }] });
  await assert.rejects(generateDraft({
    ...request, fetcher: async () => response([{ heading: 'Wrong section', body: 'Draft body' }]),
  }), /Unexpected guide headings/);
  const headings = ['Goal and scope', 'What you need before starting', 'Step-by-step', 'If something goes wrong', 'Checklist'];
  const content = await generateDraft({
    ...request, fetcher: async () => response(headings.map((heading) => ({ heading, body: 'Review this.' }))),
  });
  assert.match(content, /Checklist\nReview this\./);
});


test('branded English PDF preserves heading, pagination, logo, and final paragraph', async () => {
  const { PDFParse } = await import('pdf-parse');
  const { PNG } = await import('pngjs');
  const logo = PNG.sync.write(new PNG({ width: 12, height: 4 }));
  const content = Array.from({ length: 110 }, (_, index) =>
    'Paragraph ' + (index + 1) + ' reviews the submitted figures and records the next approval.').join('\n\n');
  const result = await buildPdf({ title: 'Monthly Review', content }, 'Sample Agency', '#3730a3', logo);
  assert.match(result.toString('latin1'), /\/Subtype \/Image/);
  const pdf = new PDFParse({ data: new Uint8Array(result) });
  try {
    const extracted = await pdf.getText();
    assert.ok(extracted.pages.length > 1);
    assert.match(extracted.pages[0].text, /Sample Agency\s+Monthly Review/);
    assert.match(extracted.pages.at(-1).text, /Paragraph 110 reviews the submitted/);
  } finally {
    await pdf.destroy();
  }
});

test('report metrics math uses exact fixed-point decimals and builds Markdown tables', async () => {
  const {
    computeReportComparisons,
    buildMetricsMarkdownTable,
    buildValidServerReportPayload,
    formatComputedDelta,
  } = await import('../src/report-metrics.ts');

  const compared = computeReportComparisons([
    { metric: 'CTR', unit: '%', current: '0.3', previous: '0.1' },
    { metric: 'Spend', unit: '$', current: '850.5', previous: '1000' },
    { metric: 'New Metric', unit: '', current: '15', previous: '0' },
    { metric: 'Incomplete', unit: '', current: '10', previous: '' },
  ]);

  assert.equal(compared[0].difference, '0.2');
  assert.equal(compared[0].changePercent, '200');
  assert.equal(compared[0].direction, 'increased');
  assert.equal(formatComputedDelta(compared[0]), '+0.2 pts (+200%)');

  assert.equal(compared[1].difference, '-149.5');
  assert.equal(compared[1].direction, 'decreased');

  assert.equal(compared[2].difference, '15');
  assert.equal(compared[2].changePercent, null);

  assert.equal(compared[3].difference, null);

  const md = buildMetricsMarkdownTable([
    { metric: 'Leads', unit: '', current: '48', previous: '32' },
  ]);
  assert.match(md, /\| Metric \| Current Period \| Previous Period \| Change \| Target Status \|/);
  assert.match(md, /\| Leads \| 48 \| 32 \| \+16 \(\+50%\) \| Up vs\. previous \|/);

  const payload = buildValidServerReportPayload({
    periodStart: '2026-11-01',
    periodEnd: '2026-11-30',
    source: 'GA4 CSV',
    metrics: [
      { metric: 'Leads', unit: 'leads', current: '48', previous: '32' },
      { metric: 'Incomplete', unit: '', current: '12', previous: '' },
    ],
  });
  const { validateReport } = await import('./client-reports.mjs');
  assert.ok(payload);
  assert.equal(payload.metrics.length, 2);
  assert.equal(payload.metrics[0].metric, 'Leads');
  assert.ok(validateReport(payload), 'buildValidServerReportPayload must pass server validateReport');
});

test('all 18 starter templates and Blank options for all 6 types extract fields and render cleanly', async () => {
  const starterJson = await import('../config/starter-templates.json', { with: { type: 'json' } });
  const starters = starterJson.default;
  const {
    createBlankTemplate,
    extractTemplateFields,
    isBlankTemplate,
    renderFilledTemplate,
  } = await import('../src/template-filler.ts');

  const types = ['sop', 'report', 'work-instruction', 'training-guide', 'qa-checklist', 'policy'];
  for (const kind of types) {
    const forKind = starters.filter((t) => t.kind === kind);
    assert.ok(forKind.length >= 3, `Expected at least 3 starter templates for ${kind}`);
    for (const tpl of forKind) {
      const fields = extractTemplateFields(tpl);
      assert.ok(fields.length >= 3, `Expected fields for starter ${tpl.id}`);
      const rendered = renderFilledTemplate(
        tpl,
        { [fields[0].key]: 'Acme Test Client' },
        fields,
        {
          docTitle: `${tpl.title} Custom`,
          reportMetrics: kind === 'report' ? [{ metric: 'Conversions', unit: '', current: '25', previous: '20' }] : undefined,
        },
      );
      assert.match(rendered, new RegExp(`^# ${tpl.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} Custom`));
      assert.match(rendered, /Acme Test Client/);
      if (kind === 'report') {
        assert.match(rendered, /\| Conversions \| 25 \| 20 \| \+5 \(\+25%\) \| Up vs\. previous \|/);
      }
    }

    const blank = createBlankTemplate(kind, kind);
    assert.equal(isBlankTemplate(blank), true);
    const blankFields = extractTemplateFields(blank);
    assert.ok(blankFields.length >= 3);
    const renderedBlank = renderFilledTemplate(
      blank,
      {
        purposeAndScope: 'Verify clean onboarding.',
        keySteps: '- Prepare brief\n- Run kickoff',
        reviewChecks: '- [ ] Confirm owner sign-off',
      },
      blankFields,
      { docTitle: `Blank ${kind} doc` },
    );
    assert.match(renderedBlank, /Verify clean onboarding\./);
    assert.match(renderedBlank, /Run kickoff/);
    assert.match(renderedBlank, /Confirm owner sign-off/);
  }
});


test('fillTemplateWithAi preserves user values verbatim and fills missing blanks cleanly', async () => {
  const ai = { key: 'test-only', model: 'model-test' };
  const result = await fillTemplateWithAi({
    templateTitle: 'Client onboarding SOP',
    templateKind: 'sop',
    templateContent: '# Client Onboarding\n\n**Account Manager:** Account Manager\n\n- [ ] Kickoff call for [Client name]',
    requirements: 'Dental clinic onboarding in Austin. The account manager is Jordan Lee.',
    fields: [
      { key: 'clientName', label: 'Client name', value: 'BrightSmile Dental' },
      { key: 'accountManager', label: 'Account manager', value: '' },
    ],
    ai,
    async fetcher(_url, options) {
      const payload = JSON.parse(options.body);
      assert.equal(payload.generationConfig.responseMimeType, 'application/json');
      return Response.json({
        candidates: [{
          content: {
            parts: [{
              text: JSON.stringify({
                filledFields: [
                  { key: 'clientName', value: 'AI Tried To Overwrite' },
                  { key: 'accountManager', value: 'Jordan Lee' },
                ],
                content: '# Client Onboarding\n\n**Account Manager:** Jordan Lee\n\n- [ ] Kickoff call for BrightSmile Dental',
              }),
            }],
          },
        }],
      });
    },
  });

  assert.equal(result.filledFields.clientName, 'BrightSmile Dental');
  assert.equal(result.fieldSources.clientName, 'user');
  assert.equal(result.filledFields.accountManager, 'Jordan Lee');
  assert.equal(result.fieldSources.accountManager, 'ai');
  assert.match(result.content, /BrightSmile Dental/);
  assert.match(result.content, /Jordan Lee/);
});

test('fillTemplateWithAi never invents numbers or dates in blank fields', async () => {
  const ai = { key: 'test-only', model: 'model-test' };
  const result = await fillTemplateWithAi({
    templateTitle: 'Monthly Client Performance Report',
    templateKind: 'report',
    templateContent: '# Report\n\n**Client:** [Client name]',
    requirements: 'Focus on organic search and lead quality',
    fields: [
      { key: 'clientName', label: 'Client name', fieldType: 'text', allowAi: true, value: 'Apex Dental' },
      { key: 'preparedBy', label: 'Prepared by', fieldType: 'text', allowAi: true, value: '' },
      { key: 'nextPriority', label: 'Next focus', fieldType: 'textarea', allowAi: true, value: '' },
      { key: 'adSpend', label: 'Total Ad Spend', fieldType: 'number', allowAi: false, value: '' },
      { key: 'effectiveDate', label: 'Effective date', fieldType: 'date', allowAi: false, value: '' },
    ],
    ai,
    async fetcher() {
      return Response.json({
        candidates: [{
          content: {
            parts: [{
              text: JSON.stringify({
                filledFields: [
                  { key: 'clientName', value: 'Wrong Client' },
                  { key: 'preparedBy', value: 'Analytics & Search Team' },
                  { key: 'nextPriority', value: 'Increase budget by 45% starting January 2027' },
                  { key: 'adSpend', value: '$19,000' },
                  { key: 'effectiveDate', value: '2027-01-15' },
                ],
                content: '# Report\n\n**Client:** Apex Dental',
              }),
            }],
          },
        }],
      });
    },
  });

  assert.equal(result.filledFields.clientName, 'Apex Dental');
  assert.equal(result.fieldSources.clientName, 'user');
  assert.equal(result.filledFields.preparedBy, '');
  assert.equal(result.fieldSources.preparedBy, 'default');
  // Invented numbers/dates in text or blocked date/number fields must remain blank
  assert.equal(result.filledFields.nextPriority, '');
  assert.equal(result.fieldSources.nextPriority, 'default');
  assert.equal(result.filledFields.adSpend, '');
  assert.equal(result.fieldSources.adSpend, 'default');
  assert.equal(result.filledFields.effectiveDate, '');
  assert.equal(result.fieldSources.effectiveDate, 'default');
});

test('buildPdf formats metadata boxes, headings, checklists, and tables', async () => {
  const { PDFParse } = await import('pdf-parse');
  const content = [
    '# Monthly SEO Report',
    '**Client:** Acme Dental\n**Prepared by:** Analytics Lead',
    '## Performance Summary\n\n| Metric | Current | Previous |\n| --- | --- | --- |\n| Leads | 48 | 36 |',
    '- [ ] Confirm next month budget\n- [x] Verify tracking pixel',
  ].join('\n\n');
  const bytes = await buildPdf({ kind: 'sop', title: 'Monthly SEO Report', content }, 'ScribeOps Agency', '#3730a3');
  const pdf = new PDFParse({ data: new Uint8Array(bytes) });
  try {
    const extracted = await pdf.getText();
    const fullText = extracted.pages.map((p) => p.text).join('\n');
    assert.match(fullText, /Acme Dental/);
    assert.match(fullText, /Performance Summary/);
    assert.match(fullText, /Leads/);
    assert.match(fullText, /Confirm next month budget/);
  } finally {
    await pdf.destroy();
  }
});

test('Phase 1: AI connection rejects unconfigured models, maps granular statuses, and secures admin test endpoint', async () => {
  // 1. Rejects missing model or key without falling back to hardcoded models
  await assert.rejects(
    generateDraft({ kind: 'sop', brief: 'Test', ai: { key: 'test-key' } }),
    /Gemini model is not configured/,
  );
  await assert.rejects(
    generateDraft({ kind: 'sop', brief: 'Test', ai: { model: 'gemini-test' } }),
    /Gemini API key is not configured/,
  );

  // 2. formatProviderError maps granular status codes and masks sensitive provider internals
  assert.deepEqual(formatProviderError(new Error('Gemini model is not configured.')), {
    status: 503,
    error: "AI isn't set up on this server (GEMINI_MODEL is not configured).",
    code: 'missing_model',
  });
  assert.deepEqual(formatProviderError(new Error('Gemini API key is not configured.')), {
    status: 503,
    error: "AI isn't set up on this server (GEMINI_API_KEY is not configured).",
    code: 'no_server_key',
  });
  assert.deepEqual(formatProviderError({ status: 429, message: 'RESOURCE_EXHAUSTED' }), {
    status: 429,
    error: 'AI is busy, try again in a minute.',
    code: 'quota_busy',
  });
  assert.deepEqual(formatProviderError({ status: 403, message: 'API_KEY_INVALID' }), {
    status: 502,
    error: 'AI key is unauthorized or invalid. Check server configuration.',
    code: 'invalid_key',
  });

  // 3. mountDrafting status check and owner-only test-connection endpoint
  const registeredRoutes = {};
  const mockWorkspace = {
    get(path, handler) { registeredRoutes[`GET ${path}`] = handler; },
    post(path, ...handlers) { registeredRoutes[`POST ${path}`] = handlers[handlers.length - 1]; },
  };
  mountDrafting({
    workspace: mockWorkspace,
    db: {},
    ai: { key: 'test-key', model: 'gemini-2.5-flash' },
    requireWriteAccess: (_req, _res, next) => next?.(),
    getLimits: async () => ({ id: 'starter', operations: 10 }),
    fetcher: async () => Response.json({ candidates: [{ content: { parts: [{ text: '{"status":"ok"}' }] } }] }),
  });

  // Verify GET /drafting returns ready status
  let statusResult;
  await registeredRoutes['GET /drafting'](
    { workspace: { id: 'w1' }, account: { id: 'a1', allowGemini: true } },
    { json: (res) => { statusResult = res; } },
  );
  assert.equal(statusResult.providerStatus, 'ready');
  assert.equal(statusResult.model, 'gemini-2.5-flash');
  assert.equal(statusResult.ai, true);

  // Verify non-owner is rejected with 403 on test-connection
  let nonOwnerStatus, nonOwnerBody;
  await registeredRoutes['POST /drafting/test-connection'](
    { workspace: { id: 'w1', role: 'member' } },
    { status: (code) => { nonOwnerStatus = code; return { json: (b) => { nonOwnerBody = b; } }; } },
  );
  assert.equal(nonOwnerStatus, 403);
  assert.match(nonOwnerBody.error, /Only workspace owners/);

  // Verify owner receives successful test result
  let ownerBody;
  await registeredRoutes['POST /drafting/test-connection'](
    { workspace: { id: 'w1', role: 'owner' } },
    { json: (b) => { ownerBody = b; } },
  );
  assert.equal(ownerBody.ok, true);
  assert.equal(ownerBody.model, 'gemini-2.5-flash');
  assert.equal(ownerBody.responseStatus, 'ok');
});
