export const REPORT_DECIMAL_PATTERN = /^-?\d{1,12}(?:\.\d{1,6})?$/;

export interface ReportMetricInput {
  metric: string;
  unit: string;
  current: string;
  previous: string;
}

export interface ValidationIssue {
  fieldKey: string;
  targetId: string;
  label: string;
  message: string;
  section: 'main' | 'metrics' | 'more';
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
  fieldErrors: Record<string, string>;
  firstIssue: ValidationIssue | null;
}

export function isValidDecimalValue(value: string): boolean {
  const trimmed = value.trim();
  return trimmed === '' || REPORT_DECIMAL_PATTERN.test(trimmed);
}

export function isValidCalendarDate(value: string): boolean {
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const parsed = new Date(`${trimmed}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === trimmed;
}

function hasControlChars(value: string): boolean {
  return Array.from(value).some((ch) => ch.charCodeAt(0) < 32);
}

function finalizeIssues(issues: ValidationIssue[]): ValidationResult {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) {
    if (!Object.hasOwn(fieldErrors, issue.fieldKey)) {
      fieldErrors[issue.fieldKey] = issue.message;
    }
  }
  return {
    valid: issues.length === 0,
    issues,
    fieldErrors,
    firstIssue: issues[0] ?? null,
  };
}

function validateMetricRows({
  rows,
  requireAllRows,
  requireUnit,
  allowPrevious,
  rowId,
  labelPrefix = '',
}: {
  rows: ReadonlyArray<ReportMetricInput>;
  requireAllRows: boolean;
  requireUnit: boolean;
  allowPrevious: boolean;
  rowId: (index: number, col: 'metric' | 'unit' | 'current' | 'previous') => string;
  labelPrefix?: string;
}): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const seen = new Set<string>();

  rows.forEach((row, idx) => {
    const metric = row.metric.trim();
    const unit = row.unit.trim();
    const current = row.current.trim();
    const previous = row.previous.trim();
    const isStarted = Boolean(metric || unit || current || previous);

    if (!requireAllRows && !isStarted) {
      return;
    }

    const rowNum = idx + 1;

    if (!metric) {
      issues.push({
        fieldKey: `metric-${idx}-metric`,
        targetId: rowId(idx, 'metric'),
        label: `Metric name ${rowNum}`,
        message: `Enter a metric name for ${labelPrefix}row ${rowNum}.`,
        section: 'metrics',
      });
    } else if (metric.length > 60 || hasControlChars(row.metric)) {
      issues.push({
        fieldKey: `metric-${idx}-metric`,
        targetId: rowId(idx, 'metric'),
        label: `Metric name ${rowNum}`,
        message: `Metric name on row ${rowNum} must be 60 characters or fewer without control characters.`,
        section: 'metrics',
      });
    } else {
      const normalized = metric.normalize('NFKC').toLowerCase();
      if (seen.has(normalized)) {
        issues.push({
          fieldKey: `metric-${idx}-metric`,
          targetId: rowId(idx, 'metric'),
          label: `Metric name ${rowNum}`,
          message: `Duplicate metric "${metric}". Use a unique metric name on each row.`,
          section: 'metrics',
        });
      } else {
        seen.add(normalized);
      }
    }

    if (requireUnit && !unit) {
      issues.push({
        fieldKey: `metric-${idx}-unit`,
        targetId: rowId(idx, 'unit'),
        label: `Unit ${rowNum}`,
        message: `Enter a unit for row ${rowNum} (for example, $, %, or clicks).`,
        section: 'metrics',
      });
    } else if (unit.length > 24 || hasControlChars(row.unit)) {
      issues.push({
        fieldKey: `metric-${idx}-unit`,
        targetId: rowId(idx, 'unit'),
        label: `Unit ${rowNum}`,
        message: `Unit on row ${rowNum} must be 24 characters or fewer without control characters.`,
        section: 'metrics',
      });
    }

    const currentInvalid = current !== '' && !isValidDecimalValue(current);
    const previousInvalid = allowPrevious && previous !== '' && !isValidDecimalValue(previous);

    if (currentInvalid) {
      issues.push({
        fieldKey: `metric-${idx}-current`,
        targetId: rowId(idx, 'current'),
        label: `Current value ${rowNum}`,
        message: `Enter a plain decimal number (up to 6 decimal places) for row ${rowNum}.`,
        section: 'metrics',
      });
    }

    if (previousInvalid) {
      issues.push({
        fieldKey: `metric-${idx}-previous`,
        targetId: rowId(idx, 'previous'),
        label: `Previous value ${rowNum}`,
        message: `Enter a plain decimal number (up to 6 decimal places) for row ${rowNum} previous value.`,
        section: 'metrics',
      });
    }

    if (!currentInvalid && !previousInvalid && current === '' && (!allowPrevious || previous === '')) {
      issues.push({
        fieldKey: `metric-${idx}-current`,
        targetId: rowId(idx, 'current'),
        label: `Current value ${rowNum}`,
        message: allowPrevious
          ? `Enter a current or previous numeric value for row ${rowNum}.`
          : `Enter a numeric value for row ${rowNum}.`,
        section: 'metrics',
      });
    }
  });

  return issues;
}

export function validateTemplateFillerSubmission(input: {
  docTitle: string;
  content: string;
  isReport: boolean;
  reportMetrics: ReadonlyArray<ReportMetricInput>;
  reportSource: string;
  reportPeriodStart: string;
  reportPeriodEnd: string;
  ids: {
    titleId: string;
    contentTargetId?: string;
    reportSourceId: string;
    reportStartId: string;
    reportEndId: string;
    metricRowId: (index: number, col: 'metric' | 'unit' | 'current' | 'previous') => string;
  };
}): ValidationResult {
  const issues: ValidationIssue[] = [];
  const cleanTitle = input.docTitle.trim();

  if (!cleanTitle) {
    issues.push({
      fieldKey: 'docTitle',
      targetId: input.ids.titleId,
      label: 'Document title',
      message: 'Give your document a title before saving.',
      section: 'main',
    });
  } else if (cleanTitle.length > 160) {
    issues.push({
      fieldKey: 'docTitle',
      targetId: input.ids.titleId,
      label: 'Document title',
      message: 'Shorten the document title to 160 characters or fewer.',
      section: 'main',
    });
  }

  const contentTarget = input.ids.contentTargetId || input.ids.titleId;
  if (input.content.length > 16000) {
    issues.push({
      fieldKey: 'content',
      targetId: contentTarget,
      label: 'Document details',
      message: 'This document exceeds 16,000 characters. Shorten the text before saving.',
      section: 'main',
    });
  } else if (!input.content.trim()) {
    issues.push({
      fieldKey: 'content',
      targetId: contentTarget,
      label: 'Document details',
      message: 'Add document details before saving.',
      section: 'main',
    });
  }

  if (input.isReport) {
    const metricIssues = validateMetricRows({
      rows: input.reportMetrics,
      requireAllRows: false,
      requireUnit: false,
      allowPrevious: true,
      rowId: input.ids.metricRowId,
    });
    issues.push(...metricIssues);

    const hasMetricActivity = input.reportMetrics.some(
      (row) => row.metric.trim() || row.unit.trim() || row.current.trim() || row.previous.trim(),
    );
    const hasPartialReportMeta = Boolean(
      input.reportSource.trim() || input.reportPeriodStart.trim() || input.reportPeriodEnd.trim(),
    );

    if (hasMetricActivity || hasPartialReportMeta) {
      const cleanSource = input.reportSource.trim();
      if (hasMetricActivity && !cleanSource) {
        issues.push({
          fieldKey: 'reportSource',
          targetId: input.ids.reportSourceId,
          label: 'Metrics source',
          message: 'Enter a metrics source under More details before saving report metrics.',
          section: 'more',
        });
      } else if (cleanSource.length > 120 || hasControlChars(input.reportSource)) {
        issues.push({
          fieldKey: 'reportSource',
          targetId: input.ids.reportSourceId,
          label: 'Metrics source',
          message: 'Metrics source must be 120 characters or fewer without control characters.',
          section: 'more',
        });
      }

      const startRaw = input.reportPeriodStart.trim();
      const endRaw = input.reportPeriodEnd.trim();
      const startValid = isValidCalendarDate(startRaw);
      const endValid = isValidCalendarDate(endRaw);

      if (hasMetricActivity || endRaw || startRaw) {
        if (!startRaw) {
          issues.push({
            fieldKey: 'reportPeriodStart',
            targetId: input.ids.reportStartId,
            label: 'Period start',
            message: 'Enter a reporting period start date under More details.',
            section: 'more',
          });
        } else if (!startValid) {
          issues.push({
            fieldKey: 'reportPeriodStart',
            targetId: input.ids.reportStartId,
            label: 'Period start',
            message: 'Enter a valid reporting period start date (YYYY-MM-DD).',
            section: 'more',
          });
        }

        if (!endRaw) {
          issues.push({
            fieldKey: 'reportPeriodEnd',
            targetId: input.ids.reportEndId,
            label: 'Period end',
            message: 'Enter a reporting period end date under More details.',
            section: 'more',
          });
        } else if (!endValid) {
          issues.push({
            fieldKey: 'reportPeriodEnd',
            targetId: input.ids.reportEndId,
            label: 'Period end',
            message: 'Enter a valid reporting period end date (YYYY-MM-DD).',
            section: 'more',
          });
        } else if (startValid && startRaw > endRaw) {
          issues.push({
            fieldKey: 'reportPeriodEnd',
            targetId: input.ids.reportEndId,
            label: 'Period end',
            message: `Period end date must be on or after ${startRaw}.`,
            section: 'more',
          });
        }
      }
    }
  }

  return finalizeIssues(issues);
}

export function validateClientReportStep0(input: {
  clientName: string;
  periodStart: string;
  periodEnd: string;
  comparison: { start: string; end: string } | null;
  ids: {
    clientNameId: string;
    periodStartId: string;
    periodEndId: string;
    comparisonStartId: string;
    comparisonEndId: string;
  };
}): ValidationResult {
  const issues: ValidationIssue[] = [];
  const client = input.clientName.trim();

  if (!client) {
    issues.push({
      fieldKey: 'clientName',
      targetId: input.ids.clientNameId,
      label: 'Client name',
      message: 'Enter a client name.',
      section: 'main',
    });
  } else if (client.length > 120 || hasControlChars(input.clientName)) {
    issues.push({
      fieldKey: 'clientName',
      targetId: input.ids.clientNameId,
      label: 'Client name',
      message: 'Client name must be 120 characters or fewer without control characters.',
      section: 'main',
    });
  }

  const pStart = input.periodStart.trim();
  const pEnd = input.periodEnd.trim();
  const pStartValid = isValidCalendarDate(pStart);
  const pEndValid = isValidCalendarDate(pEnd);

  if (!pStart) {
    issues.push({
      fieldKey: 'periodStart',
      targetId: input.ids.periodStartId,
      label: 'Reporting period start',
      message: 'Enter a reporting period start date.',
      section: 'main',
    });
  } else if (!pStartValid) {
    issues.push({
      fieldKey: 'periodStart',
      targetId: input.ids.periodStartId,
      label: 'Reporting period start',
      message: 'Enter a valid reporting period start date (YYYY-MM-DD).',
      section: 'main',
    });
  }

  if (!pEnd) {
    issues.push({
      fieldKey: 'periodEnd',
      targetId: input.ids.periodEndId,
      label: 'Reporting period end',
      message: 'Enter a reporting period end date.',
      section: 'main',
    });
  } else if (!pEndValid) {
    issues.push({
      fieldKey: 'periodEnd',
      targetId: input.ids.periodEndId,
      label: 'Reporting period end',
      message: 'Enter a valid reporting period end date (YYYY-MM-DD).',
      section: 'main',
    });
  } else if (pStartValid && pStart > pEnd) {
    issues.push({
      fieldKey: 'periodEnd',
      targetId: input.ids.periodEndId,
      label: 'Reporting period end',
      message: `Reporting period end date must be on or after ${pStart}.`,
      section: 'main',
    });
  }

  if (input.comparison) {
    const cStart = input.comparison.start.trim();
    const cEnd = input.comparison.end.trim();
    const cStartValid = isValidCalendarDate(cStart);
    const cEndValid = isValidCalendarDate(cEnd);

    if (!cStart) {
      issues.push({
        fieldKey: 'comparisonStart',
        targetId: input.ids.comparisonStartId,
        label: 'Comparison period start',
        message: 'Enter a comparison period start date.',
        section: 'main',
      });
    } else if (!cStartValid) {
      issues.push({
        fieldKey: 'comparisonStart',
        targetId: input.ids.comparisonStartId,
        label: 'Comparison period start',
        message: 'Enter a valid comparison period start date (YYYY-MM-DD).',
        section: 'main',
      });
    }

    if (!cEnd) {
      issues.push({
        fieldKey: 'comparisonEnd',
        targetId: input.ids.comparisonEndId,
        label: 'Comparison period end',
        message: 'Enter a comparison period end date.',
        section: 'main',
      });
    } else if (!cEndValid) {
      issues.push({
        fieldKey: 'comparisonEnd',
        targetId: input.ids.comparisonEndId,
        label: 'Comparison period end',
        message: 'Enter a valid comparison period end date (YYYY-MM-DD).',
        section: 'main',
      });
    } else if (cStartValid && cStart > cEnd) {
      issues.push({
        fieldKey: 'comparisonEnd',
        targetId: input.ids.comparisonEndId,
        label: 'Comparison period end',
        message: `Comparison period end date must be on or after ${cStart}.`,
        section: 'main',
      });
    } else if (pStartValid && cEnd >= pStart) {
      issues.push({
        fieldKey: 'comparisonEnd',
        targetId: input.ids.comparisonEndId,
        label: 'Comparison period end',
        message: `Comparison period must end before the reporting period starts (${pStart}).`,
        section: 'main',
      });
    }
  }

  return finalizeIssues(issues);
}

export function validateClientReportStep1(input: {
  source: string;
  comparisonEnabled: boolean;
  comparisonSource: string;
  metrics: ReadonlyArray<ReportMetricInput>;
  ids: {
    sourceId: string;
    comparisonSourceId: string;
    metricRowId: (index: number, col: 'metric' | 'unit' | 'current' | 'previous') => string;
  };
}): ValidationResult {
  const issues: ValidationIssue[] = [];
  const source = input.source.trim();

  if (!source) {
    issues.push({
      fieldKey: 'source',
      targetId: input.ids.sourceId,
      label: 'Reporting source',
      message: 'Enter a reporting source (for example, Google Analytics).',
      section: 'main',
    });
  } else if (source.length > 120 || hasControlChars(input.source)) {
    issues.push({
      fieldKey: 'source',
      targetId: input.ids.sourceId,
      label: 'Reporting source',
      message: 'Reporting source must be 120 characters or fewer without control characters.',
      section: 'main',
    });
  }

  if (input.comparisonEnabled) {
    const compSource = input.comparisonSource.trim();
    if (!compSource) {
      issues.push({
        fieldKey: 'comparisonSource',
        targetId: input.ids.comparisonSourceId,
        label: 'Comparison source',
        message: 'Enter a comparison source.',
        section: 'main',
      });
    } else if (compSource.length > 120 || hasControlChars(input.comparisonSource)) {
      issues.push({
        fieldKey: 'comparisonSource',
        targetId: input.ids.comparisonSourceId,
        label: 'Comparison source',
        message: 'Comparison source must be 120 characters or fewer without control characters.',
        section: 'main',
      });
    }
  }

  issues.push(
    ...validateMetricRows({
      rows: input.metrics,
      requireAllRows: true,
      requireUnit: true,
      allowPrevious: input.comparisonEnabled,
      rowId: input.ids.metricRowId,
      labelPrefix: 'metric ',
    }),
  );

  return finalizeIssues(issues);
}
