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
import { generateDraft } from './drafting.mjs';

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
