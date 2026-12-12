export type ReportMetricRow = {
  metric: string;
  unit: string;
  current: string;
  previous: string;
};

export type ReportDateRange = {
  start: string;
  end: string;
};

export type ClientReportPayload = {
  clientId: string;
  clientName: string;
  reportType?: string;
  period: ReportDateRange;
  comparison: ReportDateRange | null;
  source: string;
  comparisonSource: string;
  metrics: ReportMetricRow[];
};

export type ComputedMetricComparison = ReportMetricRow & {
  difference: string | null;
  changePercent: string | null;
  direction: 'increased' | 'decreased' | 'unchanged' | 'unavailable';
};

export const MAX_REPORT_METRICS = 30;
export const REPORT_DECIMAL_PATTERN = /^-?\d{1,12}(?:\.\d{1,6})?$/;

export const QUICK_METRIC_PRESETS: ReadonlyArray<{ metric: string; unit: string }> = [
  { metric: 'Total Ad Spend', unit: '$' },
  { metric: 'Website clicks', unit: 'clicks' },
  { metric: 'Qualified leads', unit: 'leads' },
  { metric: 'Cost per acquisition', unit: '$' },
  { metric: 'Conversion rate', unit: '%' },
  { metric: 'Return on ad spend', unit: 'x' },
];

const SCALE = 1_000_000n;

function toFixedUnits(value: string): bigint {
  const [whole, fraction = ''] = value.replace(/^-/, '').split('.');
  const units = BigInt(whole) * SCALE + BigInt(fraction.padEnd(6, '0'));
  return value.startsWith('-') ? -units : units;
}

function formatUnits(value: bigint, unit = SCALE, places = 6): string {
  const abs = value < 0n ? -value : value;
  const fraction = String(abs % unit).padStart(places, '0').replace(/0+$/, '');
  return (value < 0n ? '-' : '') + String(abs / unit) + (fraction ? '.' + fraction : '');
}

export function isValidDecimalInput(value: string): boolean {
  const trimmed = value.trim();
  return trimmed === '' || REPORT_DECIMAL_PATTERN.test(trimmed);
}

/**
 * Deterministic period-over-period math matching server/client-reports.mjs.
 * Numbers and percentage deltas are strictly calculated in code, never by AI.
 */
export function computeReportComparisons(metrics: ReportMetricRow[]): ComputedMetricComparison[] {
  return metrics.map((row) => {
    const metric = row.metric.trim();
    const unit = row.unit.trim();
    const current = row.current.trim();
    const previous = row.previous.trim();

    if (!current || !previous || !REPORT_DECIMAL_PATTERN.test(current) || !REPORT_DECIMAL_PATTERN.test(previous)) {
      return {
        metric,
        unit,
        current,
        previous,
        difference: null,
        changePercent: null,
        direction: 'unavailable',
      };
    }

    const baseline = toFixedUnits(previous);
    const delta = toFixedUnits(current) - baseline;
    const denominator = baseline < 0n ? -baseline : baseline;
    const abs = delta < 0n ? -delta : delta;
    const sign = delta < 0n ? -1n : 1n;
    const changePercent = denominator
      ? formatUnits(sign * ((abs * 10_000n + denominator / 2n) / denominator), 100n, 2)
      : null;

    return {
      metric,
      unit,
      current,
      previous,
      difference: formatUnits(delta),
      changePercent,
      direction: delta > 0n ? 'increased' : delta < 0n ? 'decreased' : 'unchanged',
    };
  });
}

export function formatMetricDisplayValue(value: string, unit: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '—';
  const normalizedUnit = unit.trim();
  if (!normalizedUnit || normalizedUnit === 'count') return trimmed;
  if (normalizedUnit === '$') {
    return trimmed.startsWith('-') ? `-$${trimmed.slice(1)}` : `$${trimmed}`;
  }
  if (normalizedUnit === '%' || normalizedUnit === 'x') {
    return `${trimmed}${normalizedUnit}`;
  }
  return `${trimmed} ${normalizedUnit}`;
}

export function formatComputedDelta(item: ComputedMetricComparison): string {
  if (item.difference === null) {
    return '—';
  }
  const signedDiff = item.difference.startsWith('-') || item.difference === '0'
    ? item.difference
    : `+${item.difference}`;
  const diffFormatted = formatMetricDisplayValue(
    signedDiff.replace(/^\+/, ''),
    item.unit === '%' ? ' pts' : item.unit,
  );
  const signedPrefix = item.difference.startsWith('-') || item.difference === '0' ? '' : '+';
  const rel =
    item.changePercent === null
      ? ''
      : ` (${item.changePercent.startsWith('-') || item.changePercent === '0' ? '' : '+'}${item.changePercent}%)`;
  return `${signedPrefix}${diffFormatted}${rel}`;
}

export function buildMetricsMarkdownTable(rows: ReportMetricRow[]): string {
  const activeRows = rows.filter(
    (r) => r.metric.trim() && (r.current.trim() || r.previous.trim()),
  );
  if (activeRows.length === 0) return '';

  const comparisons = computeReportComparisons(activeRows);
  const lines = [
    '| Metric | Current Period | Previous Period | Change | Target Status |',
    '| --- | --- | --- | --- | --- |',
  ];

  for (const row of comparisons) {
    const label = row.unit ? `${row.metric} (${row.unit})` : row.metric;
    const current = formatMetricDisplayValue(row.current, row.unit);
    const previous = formatMetricDisplayValue(row.previous, row.unit);
    const change = formatComputedDelta(row);
    const status =
      row.direction === 'increased'
        ? 'Up vs. previous'
        : row.direction === 'decreased'
          ? 'Down vs. previous'
          : row.direction === 'unchanged'
            ? 'Flat vs. previous'
            : 'Single period';
    lines.push(`| ${label.replaceAll('|', '/')} | ${current} | ${previous} | ${change} | ${status} |`);
  }

  return lines.join('\n');
}

export function getDefaultReportDates(): { period: ReportDateRange; comparison: ReportDateRange } {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth(); // 0-indexed current month

  const endCurrent = new Date(Date.UTC(year, month + 1, 0));
  const startCurrent = new Date(Date.UTC(year, month, 1));

  const endPrevious = new Date(Date.UTC(year, month, 0));
  const startPrevious = new Date(Date.UTC(year, month - 1, 1));

  return {
    period: {
      start: startCurrent.toISOString().slice(0, 10),
      end: endCurrent.toISOString().slice(0, 10),
    },
    comparison: {
      start: startPrevious.toISOString().slice(0, 10),
      end: endPrevious.toISOString().slice(0, 10),
    },
  };
}

export function buildValidServerReportPayload(options: {
  clientId?: string;
  clientName?: string;
  reportType?: string;
  periodStart?: string;
  periodEnd?: string;
  source?: string;
  metrics: ReportMetricRow[];
}): ClientReportPayload | null {
  const validRows = options.metrics
    .map((m) => ({
      metric: m.metric.trim().slice(0, 60),
      unit: (m.unit.trim() || 'count').slice(0, 24),
      current: m.current.trim(),
      previous: m.previous.trim(),
    }))
    .filter(
      (m) =>
        m.metric &&
        (m.current !== '' || m.previous !== '') &&
        (m.current === '' || REPORT_DECIMAL_PATTERN.test(m.current)) &&
        (m.previous === '' || REPORT_DECIMAL_PATTERN.test(m.previous)),
    );

  if (validRows.length === 0) return null;

  // Deduplicate metric labels normalized case-insensitively as required by server validateReport
  const seen = new Set<string>();
  const uniqueRows: ReportMetricRow[] = [];
  for (const row of validRows) {
    const norm = row.metric.normalize('NFKC').toLowerCase();
    if (seen.has(norm)) continue;
    seen.add(norm);
    uniqueRows.push(row);
    if (uniqueRows.length >= MAX_REPORT_METRICS) break;
  }

  const defaults = getDefaultReportDates();
  const hasPrevious = uniqueRows.some((r) => r.previous !== '');
  const isoDate = /^\d{4}-\d{2}-\d{2}$/;
  const start = options.periodStart && isoDate.test(options.periodStart) ? options.periodStart : defaults.period.start;
  const end =
    options.periodEnd && isoDate.test(options.periodEnd) && options.periodEnd >= start
      ? options.periodEnd
      : start > defaults.period.end
        ? start
        : defaults.period.end;

  let comparison: ReportDateRange | null = null;
  if (hasPrevious) {
    const startDate = new Date(start + 'T00:00:00Z');
    const compEnd = new Date(startDate.getTime() - 86_400_000);
    const compStart = new Date(Date.UTC(compEnd.getUTCFullYear(), compEnd.getUTCMonth(), 1));
    comparison = {
      start: compStart.toISOString().slice(0, 10),
      end: compEnd.toISOString().slice(0, 10),
    };
  }

  const clientId = options.clientId?.trim() || '';
  const clientName = (options.clientName?.trim() || 'Client Account').slice(0, 120);
  const source = (options.source?.trim() || 'Imported / Manual Metrics').slice(0, 120);

  return {
    clientId,
    clientName: clientId ? clientName : clientName || 'Client Account',
    reportType: options.reportType || 'Performance summary',
    period: { start, end },
    comparison,
    source,
    comparisonSource: comparison ? source : '',
    metrics: comparison ? uniqueRows : uniqueRows.map((r) => ({ ...r, previous: '' })),
  };
}

export function downloadSampleReportCsv() {
  const csv = [
    'metric,value,unit',
    'Total Ad Spend,14250,$',
    'Website clicks,1840,clicks',
    'Qualified leads,482,leads',
    'Conversion rate,3.84,%',
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'sample-report-metrics.csv';
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
