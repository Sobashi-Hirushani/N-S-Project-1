import { useDraftGuidance } from './DraftGuidance';
import { BusinessDraftAllowance } from './BusinessDraftAllowance';
import type { DraftAllowance } from './BusinessDraftAllowance';
import { sitePath } from './site-path';
import commercial from '../config/commercial.json';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { api } from './api';
import type { MemoryProfile } from './memory-fields';
import { Button, Input, Select, State, Stepper } from './ui';

type Metric = { metric: string; unit: string; current: string; previous: string };
type DateRange = { start: string; end: string };
type ReportData = {
  clientId: string; clientName: string; reportType?: string; period: DateRange; comparison: DateRange | null;
  source: string; comparisonSource: string; metrics: Metric[];
};
type Comparison = Metric & { difference: string | null; changePercent: string | null };
type SavedReport = { payload: ReportData | null; revision: number; comparison: Comparison[] };
type ImportResult = { metrics: { metric: string; unit?: string; total: string }[] };

const blank: Metric = { metric: '', unit: '', current: '', previous: '' };
const blankRange = { start: '', end: '' };
const initial: ReportData = { clientId: '', clientName: '', period: blankRange, comparison: null,
  source: '', comparisonSource: '', metrics: [blank] };
const decimalPattern = '-?[0-9]{1,12}([.][0-9]{1,6})?';
const maxMetrics = 30;
const steps = ['Client and period', 'Add data', 'Check the numbers', 'Create the report'];
const reportTypes = ['Performance summary', 'Search performance', 'Sales summary', 'Custom report'];
const metricPresets = [
  { metric: 'Website clicks', unit: 'clicks' },
  { metric: 'Qualified leads', unit: 'leads' },
  { metric: 'Revenue', unit: '$' },
  { metric: 'Conversion rate', unit: '%' },
];

function downloadSampleCsv() {
  const csv = [
    'metric,value,unit',
    'Website clicks,1840,clicks',
    'Qualified leads,54,leads',
    'Revenue,12500,$',
    'Conversion rate,2.9,%',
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

export default function ClientReport({ workspaceId, documentId, currentText, disabled, onDraft }: {
  workspaceId: string; documentId: string; currentText: string; disabled: boolean; onDraft: (text: string) => void;
}) {
  const [step, setStep] = useState(0);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [data, setData] = useState<ReportData>(initial);
  const [saved, setSaved] = useState<SavedReport | null>(null);
  const [profiles, setProfiles] = useState<MemoryProfile[]>([]);
  const [ai, setAi] = useState(false);
  const [allowance, setAllowance] = useState<DraftAllowance[]>();
  const [useAi, setUseAi] = useState(false);
  const [uploadMb, setUploadMb] = useState(commercial.uploadMegabytes);
  const [mapping, setMapping] = useState('');
  const [target, setTarget] = useState<'current' | 'previous'>('current');
  const [file, setFile] = useState<File | null>(null);
  const [candidate, setCandidate] = useState('');
  const [failure, setFailure] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const workspace = '/workspaces/' + workspaceId;
  const path = workspace + '/documents/' + documentId + '/report';

  useEffect(() => {
    let active = true;
    void Promise.all([
      api<SavedReport>(path), api<MemoryProfile[]>(workspace + '/profiles'), api<{ ai: boolean; allowance?: DraftAllowance[] }>(workspace + '/drafting'),
      api<{ megabytes: number }>(workspace + '/reports/import-limits'),
    ]).then(([report, memory, config, uploadLimits]) => {
      if (!active) return;
      setSaved(report);
      setData(report.payload ?? initial);
      setStep(report.payload ? 2 : 0);
      setProfiles(memory.filter(({ type }) => type === 'client'));
      setAi(config.ai);
      setUploadMb(uploadLimits.megabytes);
      setAllowance(config.allowance);
      setFailure('');
    }).catch(() => { if (active) setFailure('The report builder could not be loaded.'); });
    return () => { active = false; };
  }, [path, workspace, retry]);

  const locked = disabled || busy;
  const guidance = useDraftGuidance(workspaceId, locked, true);
  const dirty = JSON.stringify(data) !== JSON.stringify(saved?.payload);
  const canCompile = Boolean(saved?.payload) && !dirty;
  const currentValue = (value: string) => value || 'Missing';
  const canAppend = currentText.length + candidate.length + 2 <= 16000;
  async function run(message: string, action: () => Promise<void>) {
    setBusy(true);
    setFailure('');
    setMessage('');
    try {
      await action();
      setMessage(message);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'The report could not be updated.');
    } finally {
      setBusy(false);
    }
  }

  function goTo(next: number) {
    setStep(next);
    setFile(null);
    setFailure('');
    setConfirmReplace(false);
    requestAnimationFrame(() => stepHeading.current?.focus());
  }

  function update(next: ReportData) {
    setData(next);
    setCandidate('');
  }

  function addPresetMetric(preset: { metric: string; unit: string }) {
    const emptyIndex = data.metrics.findIndex(item => !item.metric && !item.unit && !item.current && !item.previous);
    if (emptyIndex >= 0) {
      update({
        ...data,
        metrics: data.metrics.map((item, idx) => idx === emptyIndex ? { ...item, ...preset } : item),
      });
      return;
    }
    if (data.metrics.length >= maxMetrics) return;
    update({
      ...data,
      metrics: [...data.metrics, { ...blank, ...preset }],
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!saved) return;
    void run('Report data saved. Review the calculated changes before compiling.', async () => {
      const result = await api<SavedReport>(path, 'PUT', { revision: saved.revision, payload: { ...data, metrics: data.comparison ? data.metrics : data.metrics.map((item) => ({ ...item, previous: '' })) } });
      setSaved(result);
      setData(result.payload ?? initial);
      setCandidate('');
      goTo(2);
    });
  }

  function importFile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    void run('Metrics imported. Review the units and save the report data.', async () => {
      const format = file.name.split('.').pop()?.toLowerCase();
      if (!format || !['csv', 'xlsx', 'pdf'].includes(format) || file.size > uploadMb * 1024 * 1024) {
        throw new Error(`Choose a CSV, XLSX or text PDF no larger than ${uploadMb} MB.`);
      }
      if (mapping && format !== 'csv') throw new Error('Google summary mapping requires a CSV file.');
      const query = mapping ? '?' + new URLSearchParams({ mapping }) : '';
      const response = await fetch(sitePath('/api' + workspace + '/reports/import/' + format + query), {
        method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'The report file could not be imported.');
      const { metrics } = result as ImportResult;
      const merged = data.metrics.filter(({ metric, unit, current, previous }) => metric || unit || current || previous)
        .map((item) => ({ ...item }));
      for (const entry of metrics) {
        const index = merged.findIndex(({ metric }) =>
          metric.trim().normalize('NFKC').toLowerCase() === entry.metric.normalize('NFKC').toLowerCase());
        const match = merged[index];
        if (match && entry.unit && match.unit && entry.unit !== match.unit) {
          throw new Error('Units differ for ' + entry.metric + '. Use the same unit in both periods.');
        }
        if (match && match[target]) throw new Error('Clear the existing ' + entry.metric + ' value for this period before importing.');
        if (match) merged[index] = { ...match, unit: match.unit || entry.unit || '', [target]: entry.total };
        else merged.push({ ...blank, metric: entry.metric, unit: entry.unit || '', [target]: entry.total });
      }
      if (merged.length > maxMetrics) throw new Error('Use at most 30 metrics per report.');
      const source = (mapping === 'ga4' ? 'GA4 summary · ' : mapping === 'gsc' ? 'Search Console summary · ' : '') + file.name;
      update({ ...data, metrics: merged, ...(target === 'current'
        ? { source: data.source || source.slice(0, 120) } : { comparisonSource: data.comparisonSource || source.slice(0, 120) }) });
    });
  }

  if (!saved) return <section className="panel settings-panel">
    {failure ? <State kind="error" title={failure}>
      <Button onClick={() => setRetry((count) => count + 1)}>Retry report</Button>
    </State> : <State kind="loading" title="Loading report builder…" />}
  </section>;

  return <section className="panel settings-panel report-builder">
    <h2>Client report builder</h2>
    <p>Step {step + 1} of {steps.length}</p>
    <progress aria-label="Report builder progress" value={step + 1} max={steps.length} />
    <Stepper steps={steps} current={step} disabled={locked} onSelect={(index) => { if (index < step) goTo(index); }} />
    <div key={step} className="grid gap-3 step-transition">
    <h3 ref={stepHeading} tabIndex={-1}>{steps[step]}</h3>
    {step === 0 && <form className="grid gap-3" onSubmit={event => { event.preventDefault(); goTo(1); }}>
      <fieldset className="grid gap-2" disabled={locked}>
        <legend>Client and dates</legend>
        {(profiles.length > 0 || data.clientId) && <Select label="Client profile" value={data.clientId}
          onChange={(event) => update({ ...data, clientId: event.target.value })}>
          <option value="">Enter a client name</option>
          {data.clientId && !profiles.some(({ id }) => id === data.clientId) && <option value={data.clientId}>{data.clientName} (removed)</option>}
          {profiles.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </Select>}
        {!data.clientId && <Input label="Client name" required maxLength={120} value={data.clientName}
          onChange={(event) => update({ ...data, clientName: event.target.value })} />}
        <Select label="Report type" value={data.reportType ?? ''} onChange={event => update({ ...data, reportType: event.target.value || undefined })}>
          <option value="">Select a report type</option>
          {reportTypes.map(type => <option key={type}>{type}</option>)}
        </Select>
        <Input label="Reporting month (optional)" type="month" onChange={event => {
          const month = event.target.value;
          if (!/^\d{4}-\d{2}$/.test(month)) return;
          const [year, number] = month.split('-').map(Number);
          const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
          update({ ...data, period: { start: month + '-01', end: month + '-' + last } });
        }} />
        <Input label="Reporting period start" type="date" required value={data.period.start}
          onChange={(event) => update({ ...data, period: { ...data.period, start: event.target.value } })} />
        <Input label="Reporting period end" type="date" required min={data.period.start} value={data.period.end}
          onChange={(event) => update({ ...data, period: { ...data.period, end: event.target.value } })} />
        <label><input type="checkbox" checked={Boolean(data.comparison)} onChange={(event) => {
          setTarget('current');
          update({ ...data, comparison: event.target.checked ? blankRange : null });
        }} /> Include a comparison period</label>
        {data.comparison && <>
          <Input label="Comparison period start" type="date" required value={data.comparison.start}
            onChange={(event) => update({ ...data, comparison: { ...data.comparison!, start: event.target.value } })} />
          <Input label="Comparison period end" type="date" required min={data.comparison.start} value={data.comparison.end}
            onChange={(event) => update({ ...data, comparison: { ...data.comparison!, end: event.target.value } })} />
        </>}
      </fieldset>
      <Button type="submit" tone="primary" disabled={locked}>Continue to add data</Button>
    </form>}
    {step === 1 && <>
    <form className="grid gap-2" onSubmit={importFile}>
      <fieldset className="grid gap-2" disabled={locked}>
        <legend>Import metrics</legend>
        <p>Use CSV, values-only XLSX or a selectable-text PDF. Google mappings accept a single full-period summary row in CSV.</p>
        <div className="flex flex-wrap gap-2">
          <Button tone="neutral" onClick={downloadSampleCsv}>Download sample CSV</Button>
        </div>
        <Select label="Import format" value={mapping} onChange={(event) => setMapping(event.target.value)}>
          <option value="">Metric and value file</option>
          <option value="ga4">Google Analytics summary CSV</option>
          <option value="gsc">Google Search Console summary CSV</option>
        </Select>
        {data.comparison && <Select label="Import period" value={target} onChange={(event) =>
          setTarget(event.target.value === 'previous' ? 'previous' : 'current')}>
          <option value="current">Reporting period</option><option value="previous">Comparison period</option>
        </Select>}
        <Input label="Metrics file" hint={`Accepts CSV, values-only Excel (.xlsx), or selectable-text PDF up to ${uploadMb} MB.`}
          type="file" accept={mapping ? '.csv' : '.csv,.xlsx,.pdf'}
          onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
        <Button type="submit" disabled={!file}>Import metrics</Button>
      </fieldset>
    </form>
    <form className="grid gap-3" onSubmit={submit}>
      <fieldset className="grid gap-2" disabled={locked}>
        <legend>Metrics and sources</legend>
        <Input label="Reporting source" hint="Where these numbers came from, e.g. Google Analytics or November invoice sheet." required maxLength={120} value={data.source}
          onChange={(event) => update({ ...data, source: event.target.value })} />
        {data.comparison && <Input label="Comparison source" required maxLength={120} value={data.comparisonSource}
            onChange={(event) => update({ ...data, comparisonSource: event.target.value })} />}
        <div className="metric-preset-bar" aria-label="Quick-add common metrics">
          <span className="metric-preset-label">Quick-add common metrics</span>
          {metricPresets.map(preset => <Button key={preset.metric} tone="neutral"
            disabled={locked || data.metrics.length >= maxMetrics}
            onClick={() => addPresetMetric(preset)}>
            + {preset.metric} ({preset.unit})
          </Button>)}
        </div>
        <p className="muted">Use one row per metric and the same unit for both periods. Leave unavailable values blank.</p>
        {data.metrics.map((metric, index) => {
          const updateRow = (values: Partial<Metric>) => update({ ...data, metrics: data.metrics.map((item, row) =>
            row === index ? { ...item, ...values } : item) });
          return <fieldset key={index} className="report-metric">
            <legend>Metric {index + 1}</legend>
            <Input label={'Metric name ' + (index + 1)} value={metric.metric} required maxLength={60}
              onChange={(event) => updateRow({ metric: event.target.value })} />
            <Input label={'Unit ' + (index + 1)} hint="e.g. %, $, clicks" value={metric.unit} required maxLength={24}
              onChange={(event) => updateRow({ unit: event.target.value })} />
            <Input label={'Reporting value ' + (index + 1)} value={metric.current} inputMode="decimal" pattern={decimalPattern}
              onChange={(event) => updateRow({ current: event.target.value })} />
            {data.comparison && <Input label={'Comparison value ' + (index + 1)} value={metric.previous} inputMode="decimal" pattern={decimalPattern}
              onChange={(event) => updateRow({ previous: event.target.value })} />}
            {data.metrics.length > 1 && <Button onClick={() => update({ ...data, metrics: data.metrics.filter((_, row) => row !== index) })}>
              Remove metric {index + 1}
            </Button>}
          </fieldset>;
        })}
        <Button disabled={data.metrics.length >= maxMetrics} onClick={() => update({ ...data, metrics: [...data.metrics, blank] })}>Add metric</Button>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button disabled={locked} onClick={() => goTo(0)}>Back</Button>
        {dirty ? <Button type="submit" tone="primary" disabled={locked}>Save report data</Button>
          : <Button tone="primary" disabled={locked} onClick={() => goTo(2)}>Check the numbers</Button>}
      </div>
    </form>
    </>}
    {step === 2 && canCompile && <>
      <div className="plan-table" role="region" aria-label="Calculated report metrics" tabIndex={0}>
        <table>
          <thead><tr><th scope="col">Metric</th><th scope="col">Reporting value</th>{data.comparison && <>
            <th scope="col">Comparison value</th><th scope="col">Change</th>
          </>}</tr></thead>
          <tbody>{saved.comparison.map(item => <tr key={item.metric}>
            <th scope="row">{item.metric} ({item.unit})</th><td>{currentValue(item.current)}</td>
            {data.comparison && <><td>{currentValue(item.previous)}</td><td>
              {item.difference === null ? 'A period is missing a value' : <>
                {item.difference} {item.unit === '%' ? 'percentage points' : item.unit}.
                {' '}{item.changePercent === null ? 'Relative change is unavailable for a zero baseline.' : 'Relative change ' + item.changePercent + '%.'}
              </>}
            </td></>}
          </tr>)}</tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button disabled={locked} onClick={() => goTo(1)}>Correct the numbers</Button>
        <Button tone="primary" disabled={locked} onClick={() => goTo(3)}>Continue to create report</Button>
      </div>
    </>}
    {step === 3 && canCompile && <>
      <p>The report uses the numbers you just checked. It can be edited before approval and downloaded from the document after approval.</p>
      <BusinessDraftAllowance allowance={allowance} />
      {ai && <div className="grid gap-1">
        <label><input type="checkbox" checked={useAi} disabled={locked} onChange={(event) => { setUseAi(event.target.checked); setCandidate(''); }} />
          {' '}Use AI to suggest observations from the calculated results
        </label>
        <span className="field-hint">Optional: only sends the checked report numbers and selected Business Memory notes to Google when ticked.</span>
      </div>}
      {guidance.controls}
      <div className="flex flex-wrap gap-2">
        <Button disabled={locked} onClick={() => goTo(2)}>Back to the numbers</Button>
        <Button tone="primary" disabled={locked || (useAi && !guidance.ready)} onClick={() => void run('Report preview ready for review.', async () => {
          const result = await api<{ content: string; allowance?: DraftAllowance[] }>(workspace + '/drafting', 'POST', { reportId: documentId, useAi, ...(useAi && guidance.input) });
          if (result.allowance) setAllowance(result.allowance);
          setCandidate(result.content);
          setConfirmReplace(false);
        })}>{currentText ? 'Rewrite report preview' : 'Create report preview'}</Button>
      </div>
      {candidate && <>
        <label className="field">Report preview<textarea readOnly value={candidate} /></label>
        {currentText && <label><input type="checkbox" checked={confirmReplace} onChange={event => setConfirmReplace(event.target.checked)} />
          {' '}Replace the current document text with this preview
        </label>}
        <Button disabled={locked || Boolean(currentText && !confirmReplace) || candidate.length > 16000} onClick={() => {
          onDraft(candidate);
          setCandidate('');
          setConfirmReplace(false);
          setMessage('Report added to the editor. Save the draft to keep it.');
        }}>{currentText ? 'Replace report text' : 'Use report in editor'}</Button>
        {currentText && <Button disabled={locked || !canAppend} onClick={() => {
          onDraft(currentText + '\n\n' + candidate);
          setCandidate('');
          setConfirmReplace(false);
          setMessage('Report appended to the editor. Save the draft to keep it.');
        }}>Append report to editor</Button>}
        {candidate.length > 16000 && <p>The report is too long for the editor. Shorten the input and create a new preview.</p>}
      </>}
    </>}
    </div>
    <p role="status">{busy ? 'Working…' : message}</p>
    {failure && <p role="alert">{failure}</p>}
  </section>;
}
