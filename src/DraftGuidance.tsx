import { useEffect, useState } from 'react';
import { api } from './api';
import { maxSelectedProfiles, profileScope } from './memory-fields';
import type { MemoryProfile } from './memory-fields';
import { Button } from './ui';

export function useDraftGuidance(workspaceId: string, locked: boolean, report = false) {
  const path = '/workspaces/' + workspaceId;
  const [profiles, setProfiles] = useState<MemoryProfile[]>();
  const [selected, setSelected] = useState<string[]>([]);
  const [useMemory, setUseMemory] = useState(false);
  const [reload, setReload] = useState(0);
  const [guidanceState, setGuidanceState] = useState<{ key: string; memory?: string; error?: string }>({ key: '' });
  const selectedKey = selected.join(',');
  const hasSelection = useMemory || selected.length > 0;
  const requestKey = `${useMemory ? '1' : '0'}:${selectedKey}:${reload}`;

  useEffect(() => {
    let active = true;
    void api<MemoryProfile[]>(path + '/profiles').then(items => {
      if (active) setProfiles(items.filter((item) => item.type !== 'client'));
    }).catch(() => {});
    return () => { active = false; };
  }, [path]);

  useEffect(() => {
    if (!hasSelection) return;
    let active = true;
    const profileIds = selectedKey ? selectedKey.split(',') : [];
    void api<{ memory: string }>(path + '/drafting/guidance', 'POST', { useMemory, profileIds })
      .then(result => {
        if (active) setGuidanceState({ key: requestKey, memory: result.memory });
      })
      .catch(problem => {
        if (active) {
          setGuidanceState({
            key: requestKey,
            error: problem instanceof Error ? problem.message : 'Business Memory could not be loaded.',
          });
        }
      });
    return () => { active = false; };
  }, [path, useMemory, selectedKey, hasSelection, requestKey]);

  const matching = hasSelection && guidanceState.key === requestKey;
  const preview = matching ? guidanceState.memory : undefined;
  const error = matching ? (guidanceState.error ?? '') : '';
  const busy = hasSelection && !matching;
  const disabled = locked || busy;
  const input = { useMemory, profileIds: selected, guidancePreview: preview };

  return {
    input,
    ready: !busy && (!hasSelection || preview !== undefined),
    controls: <fieldset className="grid gap-2">
      <legend>Business Memory</legend>
      <label><input type="checkbox" checked={useMemory} disabled={disabled} onChange={event => {
        setUseMemory(event.target.checked);
      }} /> Include workspace notes</label>
      {profiles === undefined && <p className="muted" role="status">Loading saved profiles…</p>}
      {profiles?.length === 0 && <p className="muted">No Business Memory profiles yet. You can add them under Business Memory.</p>}
      {profiles?.map(item => <label key={item.id}>
        <input type="checkbox" checked={selected.includes(item.id)}
          disabled={disabled || (selected.length >= maxSelectedProfiles && !selected.includes(item.id))}
          onChange={event => {
            setSelected(event.target.checked ? [...selected, item.id] : selected.filter(id => id !== item.id));
          }} />
        {' '}{item.label} · {profileScope[item.type]}
      </label>)}
      {profiles && profiles.length > 0 && <span className="field-hint">Optional: choose up to three profiles to shape your draft.</span>}
      {hasSelection && <>
        {busy && <p className="muted" role="status">Preparing selected guidance…</p>}
        {preview !== undefined && <details className="panel settings-panel">
          <summary>Preview included notes ({preview ? 'Ready' : 'No saved notes'})</summary>
          <p>{report ? 'For local reports, use this guidance as a reference. With AI enabled, it is sent to Google with the calculated metric summaries.' : 'If you choose AI drafting, this guidance is sent to Google with the drafting input.'}</p>
          <div className="template-preview" aria-label="Selected guidance">{preview || 'Your selection has no saved guidance.'}</div>
        </details>}
        {error && <Button disabled={disabled} onClick={() => setReload(count => count + 1)}>Retry loading notes</Button>}
      </>}
      {error && <p role="alert">{error}</p>}
    </fieldset>,
  };
}
