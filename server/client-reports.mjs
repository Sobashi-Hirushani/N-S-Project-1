import { jsonColumn } from './json-column.mjs';
import { parse } from 'csv-parse/sync';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const scale = 1_000_000n;
const decimal = /^-?\d{1,12}(?:\.\d{1,6})?$/;

function fixed(value) {
  const [whole, fraction = ''] = value.replace(/^-/, '').split('.');
  const units = BigInt(whole) * scale + BigInt(fraction.padEnd(6, '0'));
  return value.startsWith('-') ? -units : units;
}

function formatted(value, unit = scale, places = 6) {
  const abs = value < 0n ? -value : value;
  const fraction = String(abs % unit).padStart(places, '0').replace(/0+$/, '');
  return (value < 0n ? '-' : '') + abs / unit + (fraction ? '.' + fraction : '');
}

function reportDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const labelValue = (value, max) => typeof value === 'string' && value.length <= max &&
  Array.from(value).every((character) => character.charCodeAt(0) >= 32);

const reportTypes = new Set(['Performance summary', 'Search performance', 'Sales summary', 'Custom report']);

export function validateReport(body) {
  const { clientId, clientName, reportType, period, comparison, source, comparisonSource, metrics } = body ?? {};
  if ((reportType !== undefined && !reportTypes.has(reportType)) || !labelValue(clientName, 120) || (clientId !== '' && (typeof clientId !== 'string' || !uuid.test(clientId))) ||
      !labelValue(source, 120) || !labelValue(comparisonSource, 120) ||
      !period || !reportDate(period.start) || !reportDate(period.end) || period.start > period.end ||
      (comparison !== null && (!comparison || !reportDate(comparison.start) || !reportDate(comparison.end) ||
        comparison.start > comparison.end || comparison.end >= period.start)) ||
      !Array.isArray(metrics) || metrics.length < 1 || metrics.length > 30) return null;
  const names = new Set();
  const normalized = [];
  for (const row of metrics) {
    const { metric, unit, current, previous } = row ?? {};
    if (!labelValue(metric, 60) || !metric.trim() || !labelValue(unit, 24) || !unit.trim() ||
        typeof current !== 'string' || (current !== '' && !decimal.test(current)) ||
        typeof previous !== 'string' || (previous !== '' && (!comparison || !decimal.test(previous))) ||
        (current === '' && previous === '')) return null;
    const normalizedName = metric.trim().normalize('NFKC').toLowerCase();
    if (names.has(normalizedName)) return null;
    names.add(normalizedName);
    normalized.push({ metric: metric.trim(), unit: unit.trim(), current, previous });
  }
  if ((!clientId && !clientName.trim()) || !source.trim() || (comparison && !comparisonSource.trim())) return null;
  return { clientId, clientName: clientName.trim(), ...(reportType && { reportType }), period: { start: period.start, end: period.end },
    comparison: comparison && { start: comparison.start, end: comparison.end }, source: source.trim(),
    comparisonSource: comparison ? comparisonSource.trim() : '', metrics: normalized };
}

export function compareReport(metrics) {
  return metrics.map(({ current, previous, ...item }) => {
    if (!current || !previous) return { ...item, current, previous, difference: null, changePercent: null, direction: 'unavailable' };
    const baseline = fixed(previous);
    const delta = fixed(current) - baseline;
    const denominator = baseline < 0n ? -baseline : baseline;
    const abs = delta < 0n ? -delta : delta;
    const sign = delta < 0n ? -1n : 1n;
    const percent = denominator ? formatted(sign * ((abs * 10_000n + denominator / 2n) / denominator), 100n, 2) : null;
    return { ...item, current, previous, difference: formatted(delta), changePercent: percent,
      direction: delta > 0n ? 'increased' : delta < 0n ? 'decreased' : 'unchanged' };
  });
}

const sources = {
  ga4: { sessions: ['Sessions', 'count'], 'active users': ['Active users', 'count'],
    'engagement rate': ['Engagement rate', '%'], 'key events': ['Key events', 'count'] },
  gsc: { clicks: ['Clicks', 'count'], impressions: ['Impressions', 'count'],
    ctr: ['CTR', '%'], position: ['Average position', 'position'] },
};

export function mapGoogleSummary(csv, mapping) {
  if (typeof mapping !== 'string' || !Object.hasOwn(sources, mapping) || Buffer.byteLength(csv) > 64 * 1024) throw new Error('Use a supported Google CSV under 64 KB.');
  const rows = parse(csv, { bom: true, trim: true, skip_empty_lines: true, comment: '#', comment_no_infix: true, max_record_size: 2048 });
  if (rows.length !== 2) throw new Error('Use a Google export with one summary row for the full period.');
  const [headers, values] = rows;
  const fields = sources[mapping];
  const metrics = [];
  const seen = new Set();
  for (const [index, header] of headers.entries()) {
    const key = header.toLowerCase();
    if (!Object.hasOwn(fields, key)) continue;
    const [metric, unit] = fields[key];
    if (seen.has(key)) throw new Error('Google summary contains duplicate metric columns.');
    seen.add(key);
    const text = values[index];
    if (text === '') continue;
    let total = text;
    if (unit === '%') {
      if (text.endsWith('%')) total = text.slice(0, -1);
      else if (mapping === 'ga4' && decimal.test(text) && fixed(text) >= 0n && fixed(text) <= scale) {
        total = formatted(fixed(text) * 100n);
      } else throw new Error('Enter percentage fields with a percent sign or a GA4 rate between 0 and 1.');
    }
    if (!decimal.test(total) || (unit === '%' && (fixed(total) < 0n || fixed(total) > 100n * scale))) throw new Error('Use plain decimal metric values without grouping separators.');
    metrics.push({ metric, unit, total });
  }
  if (!metrics.length) throw new Error('No supported Google summary metrics were found.');
  return { rows: 1, metrics };
}

export function renderReport(report, insights = []) {
  const { period, comparison, metrics, clientName, reportType, source, comparisonSource } = report;
  const span = (dates) => dates.start + ' to ' + dates.end;
  const lines = [
    'Client: ' + clientName,
    ...(reportType ? ['Report type: ' + reportType] : []),
    'Reporting period: ' + span(period),
    'Source: ' + source,
    ...(comparison ? ['Comparison period: ' + span(comparison), 'Comparison source: ' + comparisonSource] : []),
    '', 'Executive summary',
    comparison ? 'This report compares the supplied data for the two periods shown above.' : 'This report summarizes the supplied data for the reporting period.',
    '', 'Source metrics and calculated changes',
  ];
  const calculated = compareReport(metrics);
  for (const item of calculated) {
    lines.push(item.metric + ' (' + item.unit + '): ' + (item.current || 'missing') +
      (comparison ? ' vs ' + (item.previous || 'missing') : '') +
      (item.difference === null ? '' : ' | change ' + item.difference + (item.unit === '%' ? ' percentage points' : ' ' + item.unit) +
        (item.changePercent === null ? ' | relative change undefined (zero baseline)' : ' | relative change ' + item.changePercent + '%')));
  }
  const increases = calculated.filter(item => item.direction === 'increased');
  const decreases = calculated.filter(item => item.direction === 'decreased');
  const incomplete = comparison ? calculated.filter(item => item.direction === 'unavailable') : calculated.filter(item => !item.current);
  lines.push('', 'Key achievements',
    increases.length ? 'Increases to review: ' + increases.map(item => item.metric).join(', ') + '. Confirm which were achievements.'
      : 'No increases were measured in the available comparison data.',
    '', 'Roadblocks',
    decreases.length ? 'Decreases to review: ' + decreases.map(item => item.metric).join(', ') + '.'
      : 'The available data does not show any decreases. Confirm any roadblocks with the client.');
  if (incomplete.length) lines.push('Missing values: ' + incomplete.map(item => item.metric).join(', ') + '.');
  lines.push('', 'Next-month plan', 'Confirm missing values and discuss which results to track in the next period.');
  if (insights.length) {
    lines.push('', 'Suggested follow-up');
    for (const { index, action } of insights) {
      const item = calculated[index];
      lines.push(item.metric + ' ' + (item.direction === 'unavailable' ? 'has an incomplete comparison' : item.direction) + '. ' + reportActions[action]);
    }
  }
  return lines.join('\n');
}

export const reportActions = {
  check_source: 'Confirm that the source and filters are consistent across periods.',
  review_breakdown: 'Review the period breakdown and document any verified explanations.',
  monitor_next: 'Track the metric in the next reporting period.',
};

export async function loadClientReport(db, workspaceId, documentId) {
  if (typeof documentId !== 'string' || !uuid.test(documentId)) return null;
  const [rows] = await db.execute(
    "SELECT d.archived_at IS NOT NULL AS archived, d.status, r.payload, r.revision FROM documents d LEFT JOIN client_reports r ON r.document_id=d.id WHERE d.workspace_id=? AND d.id=? AND d.kind='report'",
    [workspaceId, documentId],
  );
  return rows[0] ? { archived: Boolean(rows[0].archived), status: rows[0].status, payload: jsonColumn(rows[0].payload) ?? null, revision: rows[0].revision ?? 0 } : null;
}

export function mountClientReports({ workspace, db, requireWriteAccess }) {
  workspace.get('/documents/:id/report', async (req, res) => {
    const record = await loadClientReport(db, req.workspace.id, req.params.id);
    return record ? res.json({ ...record, comparison: record.payload ? compareReport(record.payload.metrics) : [] }) : res.sendStatus(404);
  });
  workspace.put('/documents/:id/report', requireWriteAccess, async (req, res) => {
    if (req.workspace.role === 'viewer') return res.sendStatus(403);
    const workspaceId = req.workspace.id;
    const documentId = req.params.id;
    const record = await loadClientReport(db, workspaceId, documentId);
    if (!record) return res.sendStatus(404);
    if (record.archived) return res.status(409).json({ error: 'Restore the document before editing report data.' });
    if (record.status === 'approved') return res.status(409).json({ error: 'Start a new draft before editing this approved report.' });
    const { revision } = req.body ?? {};
    const payload = validateReport(req.body?.payload);
    if (!payload || !Number.isInteger(revision) || revision < 0 || revision >= 4294967295) {
      return res.status(400).json({ error: 'Enter a client, valid periods, sources and unique metrics with plain decimal values.' });
    }
    if (payload.clientId) {
      const [clients] = await db.execute(
        "SELECT label FROM memory_profiles WHERE workspace_id=? AND id=? AND profile_type='client'", [workspaceId, payload.clientId],
      );
      if (!clients.length) return res.status(404).json({ error: 'Client profile not found.' });
      payload.clientName = clients[0].label;
    }
    try {
      const [result] = revision === 0 ? await db.execute(
        "INSERT INTO client_reports (document_id, payload, revision) SELECT id, ?, 1 FROM documents WHERE workspace_id=? AND id=? AND archived_at IS NULL AND status<>'approved' AND kind='report'",
        [JSON.stringify(payload), workspaceId, documentId],
      ) : await db.execute(
        "UPDATE client_reports r JOIN documents d ON d.id=r.document_id SET r.payload=?, r.revision=r.revision+1 WHERE d.workspace_id=? AND d.id=? AND d.archived_at IS NULL AND d.status<>'approved' AND r.revision=?",
        [JSON.stringify(payload), workspaceId, documentId, revision],
      );
      if (result.affectedRows) return res.json({ payload, revision: revision + 1, comparison: compareReport(payload.metrics) });
    } catch (error) {
      if (error.code !== 'ER_DUP_ENTRY') throw error;
    }
    return res.status(409).json({ error: 'This report data changed. Reload the document before saving.' });
  });
}
