import { parse } from 'csv-parse/sync';

const metricTypes = new Set(['additive', 'non-additive', 'rate', 'ratio', 'average', 'unique-count']);
const legacyCounts = new Set(['clicks', 'impressions', 'orders', 'conversions']);
const labelledTypes = new Map([
  ['users', 'unique-count'], ['unique users', 'unique-count'], ['active users', 'unique-count'],
  ['ctr', 'rate'], ['click-through rate', 'rate'], ['bounce rate', 'rate'],
  ['conversion rate', 'rate'], ['average position', 'average'],
]);

export function summarizeMetrics(csv) {
  if (typeof csv !== 'string' || Buffer.byteLength(csv) > 64 * 1024) {
    throw new Error('Use a CSV file no larger than 64 KB.');
  }
  let rows;
  try {
    rows = parse(csv, { bom: true, skip_empty_lines: true, trim: true, max_record_size: 512 });
  } catch {
    throw new Error('Use valid CSV with metric,value or metric,value,type,unit columns.');
  }
  return summarizeMetricRows(rows);
}

export function summarizeMetricRows(rows) {
  const [header, ...entries] = rows;
  const typed = header?.join(',') === 'metric,value,type,unit';
  if ((!typed && header?.join(',') !== 'metric,value') || entries.length < 1 || entries.length > 1000) {
    throw new Error('Use metric,value or metric,value,type,unit followed by 1–1,000 rows.');
  }
  const totals = new Map();
  for (const [metric, value, declaredType, declaredUnit] of entries) {
    if (!/^[\p{L}\p{N}][\p{L}\p{N} ()/%_.-]{0,59}$/u.test(metric) ||
        !/^-?\d{1,12}(?:\.\d{1,6})?$/.test(value)) {
      throw new Error('Use short metric labels and plain numbers with up to six decimal places.');
    }
    const label = metric.normalize('NFKC').toLowerCase().replace(/ +/g, ' ');
    const knownType = labelledTypes.get(label) ?? (legacyCounts.has(label) ? 'additive' : undefined);
    const type = typed ? declaredType : knownType ?? 'non-additive';
    const unit = typed ? declaredUnit : legacyCounts.has(label) ? 'count' : '';
    if (!metricTypes.has(type) || (typed && !/^[A-Za-z0-9%][A-Za-z0-9% /.:-]{0,23}$/.test(unit))) {
      throw new Error('Provide a supported metric type and unit on every typed row.');
    }
    if (type === 'additive' && ((knownType && knownType !== 'additive') || /%|\b(?:unique|average|rates?|ratio)\b/i.test(label) || unit === '%')) {
      throw new Error('Rates, ratios, averages and unique counts require a single value.');
    }
    const previous = totals.get(label);
    if (previous && (type !== 'additive' || previous.type !== type || previous.unit !== unit)) {
      throw new Error('Repeated metric labels require an additive type and matching units.');
    }
    const [whole, fraction = ''] = value.replace(/^-/, '').split('.');
    const units = BigInt(whole) * 1000000n + BigInt(fraction.padEnd(6, '0'));
    totals.set(label, { metric: previous?.metric ?? metric, type, unit, units: (previous?.units ?? 0n) + (value.startsWith('-') ? -units : units) });
  }
  if (totals.size > 100) throw new Error('Use no more than 100 distinct metrics per file.');

  return {
    rows: entries.length,
    metrics: [...totals.values()].map(({ metric, type, unit, units }) => {
      const absolute = units < 0n ? -units : units;
      const fractional = (absolute % 1000000n).toString().padStart(6, '0').replace(/0+$/, '');
      return { metric, ...(typed && { type, unit }), total: `${units < 0n ? '-' : ''}${absolute / 1000000n}${fractional ? '.' + fractional : ''}` };
    }),
  };
}
