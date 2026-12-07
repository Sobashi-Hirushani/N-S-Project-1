import { useState } from 'react';
import { api } from './api';
import { maxSelectedProfiles, profileScope } from './memory-fields';
import type { MemoryProfile } from './memory-fields';
import { Button } from './ui';

export function useDraftGuidance(workspaceId: string, locked: boolean, report = false) {
  const path = '/workspaces/' + workspaceId;
  const [profiles, setProfiles] = useState<MemoryProfile[]>();
  const [selected, setSelected] = useState<string[]>([]);
  const [useMemory, setUseMemory] = useState(false);
  const [preview, setPreview] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = { useMemory, profileIds: selected, guidancePreview: preview };
  const hasSelection = useMemory || selected.length > 0;
  const disabled = locked || busy;
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await action(); }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Business Memory could not be loaded.'); }
    finally { setBusy(false); }
  }
  return {
    input,
    ready: !busy && (!hasSelection || preview !== undefined),
    controls: <fieldset className="grid gap-2">
      <legend>Business Memory</legend>
      <label><input type="checkbox" checked={useMemory} disabled={disabled} onChange={event => {
        setUseMemory(event.target.checked);
        setPreview(undefined);
      }} /> Include workspace notes</label>
      {!profiles && <Button disabled={disabled} onClick={() => void run(async () => {
        setProfiles(await api<MemoryProfile[]>(path + '/profiles'));
      })}>Load memory profiles</Button>}
      {profiles?.length === 0 && <p>No profiles are available.</p>}
      {profiles?.map(item => <label key={item.id}>
        <input type="checkbox" checked={selected.includes(item.id)}
          disabled={disabled || (selected.length >= maxSelectedProfiles && !selected.includes(item.id))}
          onChange={event => {
            setSelected(event.target.checked ? [...selected, item.id] : selected.filter(id => id !== item.id));
            setPreview(undefined);
          }} />
        {' '}{item.label} · {profileScope[item.type]}
      </label>)}
      {profiles && profiles.length > 0 && <p>Choose up to three profiles.</p>}
      {hasSelection && <>
        <Button disabled={disabled} onClick={() => void run(async () => {
          setPreview(undefined);
          const result = await api<{ memory: string }>(path + '/drafting/guidance', 'POST', input);
          setPreview(result.memory);
        })}>Review selected guidance</Button>
        {preview !== undefined && <>
          <p>{report ? 'For local reports, use this guidance as a reference. With AI enabled, it is sent to Google with the calculated metric summaries.' : 'If you choose AI drafting, this guidance is sent to Google with the drafting input.'}</p>
          <div className="template-preview" aria-label="Selected guidance">{preview || 'Your selection has no saved guidance.'}</div>
        </>}
      </>}
      {error && <p role="alert">{error}</p>}
    </fieldset>,
  };
}
