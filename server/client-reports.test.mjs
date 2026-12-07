import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareReport, mapGoogleSummary, renderReport, validateReport } from './client-reports.mjs';
import { generateReportDraft } from './drafting.mjs';

const report = {
  clientId: '', clientName: 'Client Alpha',
  period: { start: '2026-11-01', end: '2026-11-30' },
  comparison: { start: '2026-10-01', end: '2026-10-31' },
  source: 'November export', comparisonSource: 'October export',
  metrics: [
    { metric: 'Revenue', unit: 'USD', current: '900000000000.000001', previous: '900000000000.000000' },
    { metric: 'Clicks', unit: 'count', current: '2', previous: '0' },
    { metric: 'CTR', unit: '%', current: '3', previous: '2' },
    { metric: 'Impressions', unit: 'count', current: '', previous: '100' },
  ],
};

test('client report calculations preserve precision and distinguish missing and zero metrics', () => {
  assert.deepEqual(validateReport(report), report);
  const [revenue, clicks, ctr, impressions] = compareReport(report.metrics);
  assert.equal(revenue.difference, '0.000001');
  assert.equal(clicks.changePercent, null);
  assert.equal(ctr.difference, '1');
  assert.equal(ctr.changePercent, '50');
  assert.equal(impressions.difference, null);
  assert.match(renderReport(report), /change 1 percentage points/);
  assert.match(renderReport(report), /Impressions \(count\): missing vs 100/);
  assert.equal(validateReport({ ...report, comparison: report.period }), null);
  assert.equal(validateReport({ ...report, period: { ...report.period, start: '2026-11-31' } }), null);
  assert.equal(validateReport({ ...report, metrics: [report.metrics[0], { ...report.metrics[0], metric: 'REVENUE', unit: 'EUR' }] }), null);
});

test('Google summary imports map supported fields without summing ratios or unique users', () => {
  assert.deepEqual(mapGoogleSummary('# Summary\nSessions,Active users,Engagement rate\n12,9,0.55', 'ga4'), {
    rows: 1, metrics: [
      { metric: 'Sessions', unit: 'count', total: '12' },
      { metric: 'Active users', unit: 'count', total: '9' },
      { metric: 'Engagement rate', unit: '%', total: '55' },
    ],
  });
  assert.deepEqual(mapGoogleSummary('Clicks,Impressions,CTR,Position\n1,10,10%,4.2', 'gsc').metrics.at(-1),
    { metric: 'Average position', unit: 'position', total: '4.2' });
  assert.throws(() => mapGoogleSummary('Clicks,CTR\n1,10%\n2,50%', 'gsc'), /one summary row/);
  assert.throws(() => mapGoogleSummary('Clicks,CTR\n1,120%', 'gsc'));
});

test('AI report output accepts only computed metric indices and bounded recommendation choices', async () => {
  const ai = { key: 'test', model: 'test' };
  const answer = (index, action) => async () => Response.json({ candidates: [{ content: { parts: [{
    text: JSON.stringify({ observations: [{ index, action }] }),
  }] } }] });
  const memory = 'Focus the observations on engagement.';
  const preview = await generateReportDraft(report, ai, async (_url, options) => {
    const sent = JSON.parse(JSON.parse(options.body).contents[0].parts[0].text);
    assert.deepEqual(Object.keys(sent), ['metrics', 'memory']);
    assert.equal(sent.memory, memory);
    return answer(2, 'check_source')();
  }, memory);
  assert.ok(!preview.includes(memory));
  assert.match(preview, /CTR increased\. Confirm that the source/);
  await assert.rejects(generateReportDraft(report, ai, answer(20, 'check_source')), /Invalid report observations/);
  await assert.rejects(generateReportDraft(report, ai, answer(0, 'Revenue rose 300% because of advertising.')), /Invalid report observations/);
});
