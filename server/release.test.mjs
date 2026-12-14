import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as XLSX from '@e965/xlsx';
import { compileGuide, guideFields } from './document-guides.mjs';
import { buildPdf } from './pdf.mjs';
import { streamMetricUpload } from './imports.mjs';
import { readUploadPolicy } from './upload-policy.mjs';
import { Readable } from 'node:stream';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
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
  assert.deepEqual(formatProviderError({ status: 400, message: 'API_KEY_INVALID: API key not valid.' }), {
    status: 502,
    error: 'AI key is unauthorized or invalid. Check server configuration.',
    code: 'invalid_key',
  });
  assert.deepEqual(formatProviderError({ status: 401, message: 'UNAUTHENTICATED' }), {
    status: 502,
    error: 'AI authentication expired or failed. Check server configuration.',
    code: 'auth_expired',
  });
  assert.deepEqual(formatProviderError({ status: 404, message: 'NOT_FOUND: model not found' }), {
    status: 502,
    error: 'Configured AI model was not found or is unsupported by the provider.',
    code: 'invalid_model',
  });
  assert.deepEqual(formatProviderError({ status: 429, message: 'RESOURCE_EXHAUSTED' }), {
    status: 429,
    error: 'AI is busy, try again in a minute.',
    code: 'quota_busy',
  });
  assert.deepEqual(formatProviderError(new Error('Request timed out')), {
    status: 504,
    error: 'AI provider timed out or could not be reached. Your entries were kept.',
    code: 'provider_timeout',
  });

  // 3. Unconfigured server key reports no_server_key without faking ready
  const unconfiguredRoutes = {};
  mountDrafting({
    workspace: {
      get(path, handler) { unconfiguredRoutes[`GET ${path}`] = handler; },
      post(path, ...handlers) { unconfiguredRoutes[`POST ${path}`] = handlers[handlers.length - 1]; },
    },
    db: {},
    ai: undefined,
    requireWriteAccess: (_req, _res, next) => next?.(),
    getLimits: async () => ({ id: 'starter', operations: 10 }),
  });
  let unconfiguredStatus;
  await unconfiguredRoutes['GET /drafting'](
    { workspace: { id: 'w1' }, account: { id: 'a1', allowGemini: true } },
    { json: (res) => { unconfiguredStatus = res; } },
  );
  assert.equal(unconfiguredStatus.providerStatus, 'no_server_key');
  assert.equal(unconfiguredStatus.providerAvailable, false);
  assert.equal(unconfiguredStatus.ai, false);

  let noKeyCode, noKeyBody;
  await unconfiguredRoutes['POST /drafting/test-connection'](
    { workspace: { id: 'w1', role: 'owner' } },
    { status: (code) => { noKeyCode = code; return { json: (b) => { noKeyBody = b; } }; } },
  );
  assert.equal(noKeyCode, 503);
  assert.equal(noKeyBody.code, 'no_server_key');

  // 4. Configured mountDrafting status check and owner-only test-connection endpoint
  const registeredRoutes = {};
  const mockWorkspace = {
    get(path, handler) { registeredRoutes[`GET ${path}`] = handler; },
    post(path, ...handlers) { registeredRoutes[`POST ${path}`] = handlers[handlers.length - 1]; },
  };
  mountDrafting({
    workspace: mockWorkspace,
    db: {},
    ai: { key: 'test-key', model: 'gemini-4-hydrogen' },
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
  assert.equal(statusResult.model, 'gemini-4-hydrogen');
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
  assert.equal(ownerBody.model, 'gemini-4-hydrogen');
  assert.equal(ownerBody.responseStatus, 'ok');
});

test('Phase 2: starter templates and schemas have blank defaults without fake dates, names, or fabricated verdicts', async () => {
  const starterJson = await import('../config/starter-templates.json', { with: { type: 'json' } });
  const starters = starterJson.default;
  const {
    createBlankTemplate,
    extractTemplateFields,
    extractUnfilledPlaceholders,
    renderFilledTemplate,
  } = await import('../src/template-filler.ts');

  for (const tpl of starters) {
    assert.doesNotMatch(tpl.content, /Approved for Client Presentation/i, `${tpl.id} must not fabricate approval`);
    assert.doesNotMatch(tpl.content, /\b20\d{2}-\d{2}-\d{2}\b/, `${tpl.id} must not hardcode real ISO dates`);
    assert.doesNotMatch(tpl.content, /@scribeops\.local/i, `${tpl.id} must not contain fake local email`);

    const fields = extractTemplateFields(tpl);
    for (const field of fields) {
      assert.equal(
        field.defaultValue,
        '',
        `Field "${field.key}" on starter "${tpl.id}" must default to blank ('')`,
      );
    }
  }

  // Blank and custom templates also keep all field defaults blank
  for (const kind of ['sop', 'report', 'work-instruction', 'training-guide', 'qa-checklist', 'policy']) {
    const blankFields = extractTemplateFields(createBlankTemplate(kind, kind));
    for (const field of blankFields) {
      assert.equal(field.defaultValue, '', `Blank ${kind} field "${field.key}" must default to blank`);
    }
  }
  const customFields = extractTemplateFields({
    id: 'custom-1',
    title: 'Custom',
    kind: 'sop',
    content: '# Custom\n\nClient: [Client name]\nLaunch: [Launch date]',
  });
  for (const field of customFields) {
    assert.equal(field.defaultValue, '', `Custom field "${field.key}" must default to blank`);
  }

  // Report period dates render cleanly when explicitly provided, and stay as placeholder when omitted
  const reportTpl = starters.find((t) => t.id === 'builtin-client-performance');
  const reportFields = extractTemplateFields(reportTpl);
  const uneditedReport = renderFilledTemplate(reportTpl, {}, reportFields, { highlightBlanks: false });
  assert.ok(extractUnfilledPlaceholders(uneditedReport).includes('[Client name]'));
  assert.ok(extractUnfilledPlaceholders(uneditedReport).includes('[Reporting period]'));

  const datedReport = renderFilledTemplate(
    reportTpl,
    { clientName: 'Acme Clinic' },
    reportFields,
    { highlightBlanks: false, reportPeriodStart: '2026-01-01', reportPeriodEnd: '2026-01-31' },
  );
  assert.match(datedReport, /\*\*Reporting period:\*\* 2026-01-01 to 2026-01-31/);
  assert.deepEqual(extractUnfilledPlaceholders(datedReport), []);

  // Placeholder extraction catches unfilled tokens while ignoring checkboxes, numeric refs, and links
  const extracted = extractUnfilledPlaceholders(
    [
      '# Policy for [Client name]',
      'Effective: [Effective date]',
      'Contact: [Security contact email] or [Security contact email]',
      '- [ ] Completed task',
      '- [x] Checked task',
      'See [docs](https://example.com) and footnote [12]',
      'UTM: [campaign_name] / [Primary event name]',
    ].join('\n'),
  );
  assert.deepEqual(extracted, [
    '[Client name]',
    '[Effective date]',
    '[Security contact email]',
    '[campaign_name]',
    '[Primary event name]',
  ]);
});

test('Phase 3: report save runs in a single transaction, rolls back step-2 failures, and enforces idempotency keys', async (t) => {
  const { once } = await import('node:events');
  const { randomUUID } = await import('node:crypto');
  const { createMockDb } = await import('./mock-db.mjs');
  const { createApp } = await import('./app.mjs');

  const baseDb = createMockDb();
  let forceStep2Failure = false;
  const db = {
    isMock: baseDb.isMock,
    on: baseDb.on.bind(baseDb),
    query: (...args) => baseDb.query(...args),
    execute: (...args) => baseDb.execute(...args),
    end: () => baseDb.end(),
    async getConnection() {
      const conn = await baseDb.getConnection();
      return {
        beginTransaction: () => conn.beginTransaction(),
        commit: () => conn.commit(),
        rollback: () => conn.rollback(),
        release: () => conn.release(),
        query: (...args) => conn.query(...args),
        async execute(sql, params) {
          if (forceStep2Failure && String(sql).trim().startsWith('INSERT INTO client_reports')) {
            throw new Error('Forced failure on second transaction step (client_reports)');
          }
          return conn.execute(sql, params);
        },
      };
    },
  };

  const origin = 'http://127.0.0.1:3000';
  const app = createApp({ db, origin, secureCookies: false, trialEnabled: false });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  const email = `phase3-${randomUUID()}@example.test`;
  const password = 'SafeTestPassword123!';
  const reg = await fetch(base + '/auth/register', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, workspace: 'Phase 3 Workspace' }),
  });
  assert.equal(reg.status, 201);
  const { token } = await reg.json();
  const authHeaders = (extra = {}) => ({
    Origin: origin,
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    ...extra,
  });

  const wsRes = await fetch(base + '/workspaces', { headers: { Origin: origin, Authorization: `Bearer ${token}` } });
  const workspaceId = (await wsRes.json()).workspaces[0].id;
  const wsPath = `/workspaces/${workspaceId}`;

  const clientRes = await fetch(base + wsPath + '/profiles', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ label: 'Northwind Health', type: 'client' }),
  });
  assert.equal(clientRes.status, 201);
  const client = await clientRes.json();

  const validReportPayload = {
    clientId: client.id,
    clientName: 'Northwind Health',
    period: { start: '2026-02-01', end: '2026-02-28' },
    comparison: null,
    source: 'GA4 summary',
    comparisonSource: '',
    metrics: [{ metric: 'Qualified leads', unit: 'leads', current: '42', previous: '' }],
  };

  const docBody = {
    kind: 'report',
    title: 'February Northwind Report',
    initialContent: '# February Northwind Report\n\nClient: Northwind Health',
    status: 'approved',
    reportPayload: validReportPayload,
  };

  // 1. Forced failure on step 2 rolls back BOTH documents and idempotency table completely
  forceStep2Failure = true;
  const failedSave = await fetch(base + wsPath + '/documents', {
    method: 'POST',
    headers: authHeaders({ 'Idempotency-Key': 'save-report-key-0001' }),
    body: JSON.stringify(docBody),
  });
  assert.equal(failedSave.status, 500);
  forceStep2Failure = false;

  const afterRollbackList = await (await fetch(base + wsPath, { headers: { Origin: origin, Authorization: `Bearer ${token}` } })).json();
  assert.equal(afterRollbackList.documents.length, 0, 'Forced step-2 failure must leave zero orphan documents');

  // 2. Retry with the SAME idempotency key succeeds cleanly now that the failed transaction rolled back
  const createdRes = await fetch(base + wsPath + '/documents', {
    method: 'POST',
    headers: authHeaders({ 'Idempotency-Key': 'save-report-key-0001' }),
    body: JSON.stringify(docBody),
  });
  assert.equal(createdRes.status, 201);
  const createdDoc = await createdRes.json();
  assert.equal(createdDoc.status, 'approved');
  assert.equal(createdDoc.reportRevision, 1);

  // Verify client_reports row exists atomically and PDF export works right away
  const reportRes = await fetch(base + wsPath + `/documents/${createdDoc.id}/report`, {
    headers: { Origin: origin, Authorization: `Bearer ${token}` },
  });
  assert.equal(reportRes.status, 200);
  const reportData = await reportRes.json();
  assert.equal(reportData.payload.clientName, 'Northwind Health');
  assert.equal(reportData.comparison[0].metric, 'Qualified leads');

  // 3. Replaying the same request with the same Idempotency-Key returns 200 and same document without duplicating
  const replayRes = await fetch(base + wsPath + '/documents', {
    method: 'POST',
    headers: authHeaders({ 'Idempotency-Key': 'save-report-key-0001' }),
    body: JSON.stringify(docBody),
  });
  assert.equal(replayRes.status, 200);
  const replayedDoc = await replayRes.json();
  assert.equal(replayedDoc.id, createdDoc.id);

  const afterReplayList = await (await fetch(base + wsPath, { headers: { Origin: origin, Authorization: `Bearer ${token}` } })).json();
  assert.equal(afterReplayList.documents.length, 1, 'Idempotent retry must not create duplicate documents');

  // 4. Reusing the same Idempotency-Key for different content fails with 409 conflict
  const conflictRes = await fetch(base + wsPath + '/documents', {
    method: 'POST',
    headers: authHeaders({ 'Idempotency-Key': 'save-report-key-0001' }),
    body: JSON.stringify({ ...docBody, title: 'Different Title Attempt' }),
  });
  assert.equal(conflictRes.status, 409);

  // 5. Missing client profile rolls back without creating orphan document
  const missingClientRes = await fetch(base + wsPath + '/documents', {
    method: 'POST',
    headers: authHeaders({ 'Idempotency-Key': 'save-report-key-0002' }),
    body: JSON.stringify({
      ...docBody,
      reportPayload: { ...validReportPayload, clientId: randomUUID() },
    }),
  });
  assert.equal(missingClientRes.status, 404);
  const afterMissingClientList = await (await fetch(base + wsPath, { headers: { Origin: origin, Authorization: `Bearer ${token}` } })).json();
  assert.equal(afterMissingClientList.documents.length, 1, 'Missing client must leave no orphan document');

  // 6. Invalid Idempotency-Key format is rejected with 400
  const badKeyRes = await fetch(base + wsPath + '/documents', {
    method: 'POST',
    headers: authHeaders({ 'Idempotency-Key': 'bad!' }),
    body: JSON.stringify(docBody),
  });
  assert.equal(badKeyRes.status, 400);
});

test('Phase 4: form recovery detects storage quota failures and warns before leaving without a recovery copy', async () => {
  const {
    persistRecoveryCopy,
    shouldWarnBeforeUnload,
    storageFailureWarning,
  } = await import('../src/form-recovery.ts');

  const workingStore = () => {
    const map = new Map();
    return {
      setItem(k, v) { map.set(k, v); },
      removeItem(k) { map.delete(k); },
      get(k) { return map.get(k); },
    };
  };
  const failingStore = () => ({
    setItem() { throw new Error('QuotaExceededError'); },
    removeItem() {},
  });

  // 1. Both storages succeed -> recovery copy exists, no warning, no beforeunload prompt
  const bothOk = persistRecoveryCopy({
    session: workingStore(),
    local: workingStore(),
    key: 'k1',
    legacyKey: 'legacy1',
    value: '{"docTitle":"SOP"}',
  });
  assert.deepEqual(bothOk, {
    tabSaved: true,
    localSaved: true,
    hasRecoveryCopy: true,
    anyWriteFailed: false,
  });
  assert.equal(storageFailureWarning(bothOk), '');
  assert.equal(shouldWarnBeforeUnload({ hasUnsavedChanges: true, hasRecoveryCopy: bothOk.hasRecoveryCopy }), false);

  // 2. localStorage fails with quota error while sessionStorage succeeds -> flags write failure once, keeps tab copy
  const localFailed = persistRecoveryCopy({
    session: workingStore(),
    local: failingStore(),
    key: 'k1',
    value: '{"docTitle":"SOP"}',
  });
  assert.equal(localFailed.tabSaved, true);
  assert.equal(localFailed.localSaved, false);
  assert.equal(localFailed.hasRecoveryCopy, true);
  assert.equal(localFailed.anyWriteFailed, true);
  assert.match(storageFailureWarning(localFailed), /Cross-tab recovery storage is full or disabled/);

  // 3. Both session and local storage fail -> no recovery copy exists, warning + leave guard activate
  const bothFailed = persistRecoveryCopy({
    session: failingStore(),
    local: failingStore(),
    key: 'k1',
    value: '{"docTitle":"SOP"}',
  });
  assert.deepEqual(bothFailed, {
    tabSaved: false,
    localSaved: false,
    hasRecoveryCopy: false,
    anyWriteFailed: true,
  });
  assert.match(storageFailureWarning(bothFailed), /Browser storage is full or disabled/);
  assert.equal(shouldWarnBeforeUnload({ hasUnsavedChanges: true, hasRecoveryCopy: bothFailed.hasRecoveryCopy }), true);

  // 4. Unmodified form never warns on leave even without a stored copy
  assert.equal(shouldWarnBeforeUnload({ hasUnsavedChanges: false, hasRecoveryCopy: false }), false);
});

test('Phase 5: Save draft never prompts for AI review or placeholders, while approval and PDF export do', async () => {
  const { readFile } = await import('node:fs/promises');
  const { resolveDocumentSaveGate, resolveTemplateSaveGate } = await import('../src/save-gates.ts');

  // 1. Template filler: Save draft never prompts even with unfilled placeholders and unchecked AI keys
  assert.equal(
    resolveTemplateSaveGate({
      mode: 'draft',
      unfilledPlaceholders: ['[Client name]', '[Effective date]'],
      uncheckedAiKeys: ['summary', 'scope'],
    }),
    'none',
  );
  // Export PDF prompts for unfilled placeholders first, then AI review, then proceeds cleanly
  assert.equal(
    resolveTemplateSaveGate({
      mode: 'pdf',
      unfilledPlaceholders: ['[Client name]'],
      uncheckedAiKeys: ['summary'],
    }),
    'unfilled',
  );
  assert.equal(
    resolveTemplateSaveGate({
      mode: 'pdf',
      unfilledPlaceholders: [],
      uncheckedAiKeys: ['summary'],
    }),
    'ai-review',
  );
  assert.equal(
    resolveTemplateSaveGate({
      mode: 'pdf',
      unfilledPlaceholders: [],
      uncheckedAiKeys: [],
    }),
    'none',
  );

  // 2. Document review editor: draft and needs-review never prompt; only approved and pdf do
  assert.equal(resolveDocumentSaveGate({ action: 'draft', unfilledPlaceholders: ['[Client name]'] }), 'none');
  assert.equal(resolveDocumentSaveGate({ action: 'needs-review', unfilledPlaceholders: ['[Client name]'] }), 'none');
  assert.equal(resolveDocumentSaveGate({ action: 'approved', unfilledPlaceholders: ['[Client name]'] }), 'unfilled');
  assert.equal(resolveDocumentSaveGate({ action: 'pdf', unfilledPlaceholders: ['[Client name]'] }), 'unfilled');
  assert.equal(resolveDocumentSaveGate({ action: 'approved', unfilledPlaceholders: [] }), 'none');
  assert.equal(resolveDocumentSaveGate({ action: 'pdf', unfilledPlaceholders: [] }), 'none');

  // 3. Guard against regressions in UI state types
  const fillerSrc = await readFile(new URL('../src/TemplateFiller.tsx', import.meta.url), 'utf8');
  assert.match(fillerSrc, /const \[quickCheck, setQuickCheck\] = useState<'pdf' \| null>\(null\)/);
  assert.match(fillerSrc, /const \[unfilledWarning, setUnfilledWarning\] = useState<\{ mode: 'pdf'; placeholders: string\[] \} \| null>\(null\)/);
});

test('Phase 6: Field-level report validation detects errors in DOM order for summary, inline aria-invalid, and focus', async () => {
  const {
    isValidCalendarDate,
    isValidDecimalValue,
    validateClientReportStep0,
    validateClientReportStep1,
    validateTemplateFillerSubmission,
  } = await import('../src/report-validation.ts');

  const fillerIds = {
    titleId: 'tpl-title',
    contentTargetId: 'tpl-req',
    reportSourceId: 'tpl-source',
    reportStartId: 'tpl-start',
    reportEndId: 'tpl-end',
    metricRowId: (idx, col) => `tpl-metric-${idx}-${col}`,
  };

  assert.equal(isValidCalendarDate('2026-02-28'), true);
  assert.equal(isValidCalendarDate('2026-02-30'), false);
  assert.equal(isValidDecimalValue('123.456789'), true);
  assert.equal(isValidDecimalValue('1,234'), false);

  // 1. Multiple errors across main, metrics, and More details preserve DOM order and pick title first
  const multiInvalid = validateTemplateFillerSubmission({
    docTitle: '   ',
    content: '# Draft',
    isReport: true,
    reportMetrics: [
      { metric: 'Leads', unit: 'leads', current: '12,00', previous: '' },
      { metric: 'leads', unit: 'leads', current: '', previous: '' },
    ],
    reportSource: '',
    reportPeriodStart: '2026-02-30',
    reportPeriodEnd: '2026-02-01',
    ids: fillerIds,
  });
  assert.equal(multiInvalid.valid, false);
  assert.equal(multiInvalid.firstIssue?.fieldKey, 'docTitle');
  assert.equal(multiInvalid.firstIssue?.targetId, 'tpl-title');
  assert.ok(multiInvalid.fieldErrors['metric-0-current']);
  assert.match(multiInvalid.fieldErrors['metric-1-metric'], /Duplicate metric/);
  assert.ok(multiInvalid.fieldErrors['metric-1-current']);
  assert.ok(multiInvalid.fieldErrors.reportSource);
  assert.ok(multiInvalid.fieldErrors.reportPeriodStart);

  // 2. Hidden More details fields are targeted when earlier fields are valid
  const moreOnlyInvalid = validateTemplateFillerSubmission({
    docTitle: 'April Client Report',
    content: '# April Client Report',
    isReport: true,
    reportMetrics: [{ metric: 'Leads', unit: 'leads', current: '45', previous: '30' }],
    reportSource: 'Google Analytics',
    reportPeriodStart: '2026-04-15',
    reportPeriodEnd: '2026-04-01',
    ids: fillerIds,
  });
  assert.equal(moreOnlyInvalid.valid, false);
  assert.equal(moreOnlyInvalid.firstIssue?.section, 'more');
  assert.equal(moreOnlyInvalid.firstIssue?.fieldKey, 'reportPeriodEnd');
  assert.equal(moreOnlyInvalid.firstIssue?.targetId, 'tpl-end');

  // 3. Valid report passes cleanly, and non-metric blank report does not require source/dates
  const validWithMetrics = validateTemplateFillerSubmission({
    docTitle: 'April Client Report',
    content: '# April Client Report',
    isReport: true,
    reportMetrics: [{ metric: 'Leads', unit: 'leads', current: '45', previous: '30' }],
    reportSource: 'Google Analytics',
    reportPeriodStart: '2026-04-01',
    reportPeriodEnd: '2026-04-30',
    ids: fillerIds,
  });
  assert.equal(validWithMetrics.valid, true);
  assert.deepEqual(validWithMetrics.issues, []);

  const validWithoutMetrics = validateTemplateFillerSubmission({
    docTitle: 'Narrative Update',
    content: '# Narrative Update',
    isReport: true,
    reportMetrics: [{ metric: '', unit: '', current: '', previous: '' }],
    reportSource: '',
    reportPeriodStart: '',
    reportPeriodEnd: '',
    ids: fillerIds,
  });
  assert.equal(validWithoutMetrics.valid, true);

  // 4. ClientReport Step 0 & Step 1 enforce client, non-overlapping comparison dates, units, and unique decimals
  const step0Invalid = validateClientReportStep0({
    clientName: 'Northwind Dental',
    periodStart: '2026-04-01',
    periodEnd: '2026-04-30',
    comparison: { start: '2026-03-01', end: '2026-04-05' },
    ids: {
      clientNameId: 'cr-client',
      periodStartId: 'cr-pstart',
      periodEndId: 'cr-pend',
      comparisonStartId: 'cr-cstart',
      comparisonEndId: 'cr-cend',
    },
  });
  assert.equal(step0Invalid.valid, false);
  assert.equal(step0Invalid.firstIssue?.fieldKey, 'comparisonEnd');
  assert.equal(step0Invalid.firstIssue?.targetId, 'cr-cend');

  const step1Invalid = validateClientReportStep1({
    source: 'GA4 Export',
    comparisonEnabled: true,
    comparisonSource: '',
    metrics: [{ metric: 'Clicks', unit: '', current: '100', previous: 'abc' }],
    ids: {
      sourceId: 'cr-source',
      comparisonSourceId: 'cr-csource',
      metricRowId: (idx, col) => `cr-m-${idx}-${col}`,
    },
  });
  assert.equal(step1Invalid.valid, false);
  assert.equal(step1Invalid.firstIssue?.fieldKey, 'comparisonSource');
  assert.ok(step1Invalid.fieldErrors['metric-0-unit']);
  assert.ok(step1Invalid.fieldErrors['metric-0-previous']);

  const step1Valid = validateClientReportStep1({
    source: 'GA4 Export',
    comparisonEnabled: true,
    comparisonSource: 'Prior Month GA4 Export',
    metrics: [{ metric: 'Clicks', unit: 'clicks', current: '100', previous: '80' }],
    ids: {
      sourceId: 'cr-source',
      comparisonSourceId: 'cr-csource',
      metricRowId: (idx, col) => `cr-m-${idx}-${col}`,
    },
  });
  assert.equal(step1Valid.valid, true);
});

test('workspace leave-guard dialog works outside documents page and legacy memory does not lock overview buttons', async () => {
  const workspaceSource = await readFile(new URL('../src/Workspace.tsx', import.meta.url), 'utf8');
  const homeSource = await readFile(new URL('../src/WorkspaceHome.tsx', import.meta.url), 'utf8');

  const documentsSectionStart = workspaceSource.indexOf("{page === 'documents' && <>");
  const documentsSectionEnd = workspaceSource.indexOf('</div>}\n      </>}');
  const leaveDialogStart = workspaceSource.indexOf('{pendingLeaveHash && (');
  assert.ok(documentsSectionStart !== -1, 'Expected documents page section in Workspace.tsx');
  assert.ok(documentsSectionEnd !== -1, 'Expected end of documents page section in Workspace.tsx');
  assert.ok(leaveDialogStart !== -1, 'Expected pendingLeaveHash dialog in Workspace.tsx');
  assert.ok(
    leaveDialogStart > documentsSectionEnd,
    'Leave-with-unsaved-changes dialog must render outside {page === "documents"} so Overview/Create/Memory buttons never silently stall',
  );

  assert.match(
    workspaceSource,
    /const baselineMemory = serializeStructuredMemory\(parseStructuredMemory\(memory\)\);/,
    'Business Memory dirty detection should compare against parsed normalized baseline',
  );
  assert.match(
    workspaceSource,
    /const memoryDirty = Boolean\(\s*workspace &&\s*memoryDraft &&\s*memoryDraft\.base === memory &&\s*serializedMemory !== baselineMemory,\s*\);/,
    'Untouched legacy Business Memory must not set memoryDirty true',
  );

  assert.match(homeSource, /onClick=\{\(\) => onCreate\('sop'\)\}/);
  assert.match(homeSource, /onClick=\{\(\) => onCreate\('report'\)\}/);
  assert.match(homeSource, /href="#templates"/);
});






