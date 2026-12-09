import { useDraftGuidance } from './DraftGuidance';
import { BusinessDraftAllowance } from './BusinessDraftAllowance';
import type { DraftAllowance } from './BusinessDraftAllowance';
import { sitePath } from './site-path';
import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { api } from './api';
import { limitProfileField, memoryProfileTypes, profileScope } from './memory-fields';
import type { MemoryProfile, MemoryProfileType } from './memory-fields';
import PasswordInput from './PasswordInput';
import { Button, Dialog, Input, Select, State } from './ui';

function useAction() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function run(action: () => Promise<string>) {
    setBusy(true); setMessage(''); setError('');
    try { setMessage(await action()); }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Try again.'); }
    finally { setBusy(false); }
  }
  function form(action: (fields: Record<string, FormDataEntryValue>) => Promise<string>) {
    return (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const fields = Object.fromEntries(new FormData(event.currentTarget));
      void run(() => action(fields));
    };
  }
  return {
    busy, form, run, feedback: <>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
    </>,
  };
}

export function AccountTools({ onDeleted }: { onDeleted: () => void }) {
  const action = useAction();
  return <details className="panel settings-panel">
    <summary>Delete account or download data</summary>
    <a className="text-link" href={sitePath('/api/auth/export')}>Download workspace and account data</a>
    <p>Deleting your account also deletes documents and data in workspaces you own and removes other members’ access.</p>
    <form className="grid gap-2" onSubmit={action.form(async (fields) => {
      await api('/auth/delete', 'POST', fields);
      onDeleted();
      return '';
    })}>
      <PasswordInput label="Current password" name="password" autoComplete="current-password" required />
      <Input label="Type DELETE to confirm" name="confirm" required pattern="DELETE" />
      <Button type="submit" disabled={action.busy}>Permanently delete account</Button>
    </form>
    {action.feedback}
  </details>;
}

type MailStatus = { used: number; limit: number; remaining: number; nearLimit: boolean; queued: number };

export function MailQueueStatus({ workspaceId }: { workspaceId: string }) {
  const [status, setStatus] = useState<MailStatus>();
  useEffect(() => {
    let active = true;
    const load = () => void api<MailStatus>('/workspaces/' + workspaceId + '/mail-status')
      .then(value => { if (active) setStatus(value); }).catch(() => {});
    load();
    const timer = window.setInterval(load, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [workspaceId]);
  if (!status) return null;
  return <section className="panel settings-panel" aria-label="Deployment mail quota">
    <h2>Email delivery</h2>
    <p>{status.used} of {status.limit} send attempts used in the last 24 hours. {status.queued} queued.</p>
    {status.nearLimit && <p role="status" className="tag tag--warning">
      Email is nearing its daily quota. {status.remaining} send attempts remain. Queued email may take longer to arrive.
    </p>}
  </section>;
}

export function PrivacySettings() {
  const action = useAction();
  const [preference, setPreference] = useState<boolean | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    void api<{ allowGemini: boolean }>('/auth/privacy').then((result) => {
      if (active) { setPreference(result.allowGemini); setLoadFailed(false); }
    }).catch(() => { if (active) setLoadFailed(true); });
    return () => { active = false; };
  }, [reload]);

  return <section className="panel settings-panel">
    <h2>Privacy and AI drafting</h2>
    <p>Turn off AI drafting for your account to prevent new requests from sending content to Google. Local templates remain available.</p>
    {preference === null ? loadFailed ? <>
      <p role="alert">The privacy preference could not be loaded.</p>
      <Button onClick={() => setReload((count) => count + 1)}>Retry</Button>
    </> : <p role="status">Loading privacy preference…</p> : <form className="grid gap-2"
      onSubmit={action.form(async () => {
        const result = await api<{ allowGemini: boolean }>('/auth/privacy', 'PUT', { allowGemini: preference });
        setPreference(result.allowGemini);
        return 'Privacy preference saved.';
      })}>
      <label><input type="checkbox" checked={preference} disabled={action.busy}
        onChange={(event) => setPreference(event.target.checked)} /> Allow AI drafting for my account</label>
      <Button type="submit" disabled={action.busy}>Save privacy preference</Button>
    </form>}
    {action.feedback}
  </section>;
}

type Member = { id: string; email: string; role: string };
type Invitation = Member & { expiresAt: string };

export function TeamTools({ workspaceId, owner, onJoined }: {
  workspaceId: string; owner: boolean; onJoined: (id: string) => Promise<void>;
}) {
  const action = useAction();
  const path = '/workspaces/' + workspaceId + '/team';
  const [members, setMembers] = useState<Member[] | null>(null);
  const [invitations, setInvitations] = useState<Invitation[] | null>(null);
  const [token, setToken] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (!owner) return;
    let active = true;
    void Promise.all([api<Member[]>(path), api<Invitation[]>(path + '/invitations')])
      .then(([list, pending]) => {
        if (!active) return;
        setMembers(list);
        setInvitations(pending);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [owner, path]);

  const inviteUrl = token ? new URL(sitePath('/invite#code=' + token), location.origin).href : '';

  return <details className="panel settings-panel">
    <summary>Team access</summary>
    {owner && <>
      <Button disabled={action.busy} onClick={() => void action.run(async () => {
        const [list, pending] = await Promise.all([api<Member[]>(path), api<Invitation[]>(path + '/invitations')]);
        setMembers(list);
        setInvitations(pending);
        return 'Team list refreshed.';
      })}>{members ? 'Refresh members and invitations' : 'Show members and invitations'}</Button>
      {members && <><h3>Members</h3><ul className="grid gap-3">{members.map((member) => <li key={member.id}>
        <span>{member.email} · {member.role}</span>
        {member.role !== 'owner' && <>
          <form className="flex flex-wrap items-end gap-2" onSubmit={action.form(async (fields) => {
            await api(path + '/' + member.id, 'PUT', fields);
            setMembers(await api<Member[]>(path));
            return 'Member role updated.';
          })}>
            <Select label={'Role for ' + member.email} name="role" defaultValue={member.role}>
              <option value="editor">Editor</option><option value="viewer">Viewer</option>
            </Select>
            <Button type="submit" disabled={action.busy}>Save role</Button>
          </form>
          <Button tone="quiet" disabled={action.busy} onClick={() => void action.run(async () => {
            await api(path + '/' + member.id, 'DELETE');
            setMembers(await api<Member[]>(path));
            return 'Member removed.';
          })}>Remove {member.email}</Button>
        </>}
      </li>)}</ul></>}
      {invitations && <><h3>Pending invitations</h3>
        {invitations.length ? <ul className="grid gap-2">{invitations.map((invite) => <li key={invite.id}>
          <span>{invite.email} · {invite.role} · expires {new Date(invite.expiresAt).toLocaleDateString()}</span>{' '}
          <Button tone="quiet" disabled={action.busy} onClick={() => void action.run(async () => {
            await api(path + '/invitations/' + invite.id, 'DELETE');
            setInvitations((current) => current?.filter(({ id }) => id !== invite.id) ?? []);
            setToken('');
            return 'Invitation revoked.';
          })}>Revoke invitation for {invite.email}</Button>
        </li>)}</ul> : <p className="muted">No pending invitations.</p>}
      </>}
      <form className="grid gap-2" onSubmit={action.form(async (fields) => {
        const invite = await api<{ token: string; emailSent: boolean; emailQueued?: boolean }>(path, 'POST', fields);
        setToken(invite.token);
        setCopiedLink(false);
        setInvitations(await api<Invitation[]>(path + '/invitations'));
        if (invite.emailQueued) return 'Invitation email queued. You can also share the link directly.';
        return invite.emailSent ? 'Invitation email sent. The link expires in seven days.' : 'Share the invitation link directly. It expires in seven days.';
      })}>
        <Input label="Invite email" name="email" type="email" required />
        <Select label="Member role" name="role"><option value="editor">Editor</option><option value="viewer">Viewer</option></Select>
        <Button type="submit" disabled={action.busy}>Create invitation</Button>
        {token && <div className="invite-share-row">
          <Input label="Invitation link to share" readOnly value={inviteUrl} />
          <Button tone="neutral" onClick={() => {
            void navigator.clipboard?.writeText(inviteUrl).then(() => {
              setCopiedLink(true);
              window.setTimeout(() => setCopiedLink(false), 2000);
            }).catch(() => {});
          }}>{copiedLink ? 'Copied' : 'Copy link'}</Button>
        </div>}
      </form>
    </>}
    <form className="grid gap-2" onSubmit={action.form(async (fields) => {
      const result = await api<{ workspaceId: string }>('/team/accept', 'POST', fields);
      await onJoined(result.workspaceId);
      return 'Workspace joined.';
    })}>
      <Input label="Invitation code" name="token" required minLength={64} maxLength={64} />
      <Button type="submit" disabled={action.busy}>Join workspace</Button>
    </form>
    {action.feedback}
  </details>;
}

export function WorkspaceBrand({ workspaceId }: { workspaceId: string }) {
  const action = useAction();
  const path = '/workspaces/' + workspaceId + '/brand';
  const [logo, setLogo] = useState<File | null>(null);
  const [savedLogoVisible, setSavedLogoVisible] = useState(true);
  const [logoVersion, setLogoVersion] = useState(0);
  const [style, setStyle] = useState({ label: '', color: '#3730a3' });
  useEffect(() => {
    let active = true;
    void api<typeof style>(path).then((data) => { if (active) setStyle(data); }).catch(() => {});
    return () => { active = false; };
  }, [path]);

  const logoPreviewUrl = useMemo(() => (logo ? URL.createObjectURL(logo) : ''), [logo]);
  useEffect(() => {
    return () => {
      if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
    };
  }, [logoPreviewUrl]);

  const previewLogo = logoPreviewUrl || (savedLogoVisible ? sitePath('/api' + path + '/logo?v=' + logoVersion) : '');

  return <details className="panel settings-panel">
    <summary>PDF branding</summary>
    <div className="brand-pdf-preview" aria-label="Live PDF header preview">
      <svg className="brand-pdf-accent" viewBox="0 0 120 4" preserveAspectRatio="none" aria-hidden="true">
        <rect width="120" height="4" fill={style.color || '#3730a3'} />
      </svg>
      <div className="brand-pdf-header">
        <div>
          <strong>{style.label.trim() || 'Your PDF brand header'}</strong>
          <small> · Approved PDF Export</small>
        </div>
        {previewLogo && <img src={previewLogo} alt="" className="brand-pdf-logo" onError={() => { if (!logoPreviewUrl) setSavedLogoVisible(false); }} />}
      </div>
      <div className="brand-pdf-skeleton" aria-hidden="true"><span /><span /></div>
    </div>
    <form className="grid gap-2" onSubmit={action.form(async (fields) => {
      setStyle(await api<typeof style>(path, 'PUT', fields));
      return 'PDF branding saved.';
    })}>
      <Input label="PDF brand label" name="label" value={style.label} maxLength={120} required
        onChange={(event) => setStyle({ ...style, label: event.target.value })} />
      <Input label="PDF accent color" name="color" type="color" value={style.color}
        onChange={(event) => setStyle({ ...style, color: event.target.value })} />
      <Button type="submit" disabled={action.busy}>Save PDF branding</Button>
    </form>
    <form className="grid gap-2" onSubmit={(event) => {
      event.preventDefault();
      if (!logo) return;
      void action.run(async () => {
        const response = await fetch(sitePath('/api' + path + '/logo'), { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body: logo });
        if (!response.ok) throw new Error('The logo could not be saved. Use a PNG under 128 KB and 512 × 512 pixels.');
        setLogo(null);
        setSavedLogoVisible(true);
        setLogoVersion((v) => v + 1);
        return 'Logo saved for future PDF exports.';
      });
    }}>
      <Input label="PNG logo" type="file" accept="image/png" onChange={(event) => setLogo(event.target.files?.[0] ?? null)} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={action.busy || !logo}>Upload PDF logo</Button>
        <Button disabled={action.busy} onClick={() => void action.run(async () => {
          await api(path + '/logo', 'DELETE');
          setLogo(null);
          setSavedLogoVisible(false);
          return 'Logo removed.';
        })}>Remove logo</Button>
      </div>
    </form>
    {action.feedback}
  </details>;
}

function ClientLogo({ path, profile, owner }: { path: string; profile: MemoryProfile; owner: boolean }) {
  const action = useAction();
  const [hasLogo, setHasLogo] = useState(Boolean(profile.hasLogo));
  const [imageVersion, setImageVersion] = useState(0);
  const url = sitePath('/api' + path);
  return <div className="grid gap-2">
    {hasLogo && <img src={url + '?v=' + imageVersion} alt={profile.label + ' logo'} className="h-14 w-28 object-contain" loading="lazy" />}
    {owner && <form className="grid gap-2" onSubmit={action.form(async (fields) => {
      const image = fields.logo;
      if (!(image instanceof File) || !image.size || image.size > 128 * 1024) throw new Error('Choose a PNG logo under 128 KB.');
      const result = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body: image });
      if (!result.ok) {
        const detail = await result.json().catch(() => ({}));
        throw new Error(detail.error ?? 'The client logo could not be saved.');
      }
      setHasLogo(true);
      setImageVersion((version) => version + 1);
      return 'Client logo saved.';
    })}>
      <Input label="Client logo (PNG)" name="logo" type="file" accept="image/png" required disabled={action.busy} />
      <p>Up to 128 KB and 512 × 512 pixels. Plans with PDF branding use this logo on approved reports linked to this client.</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={action.busy}>{hasLogo ? 'Replace client logo' : 'Upload client logo'}</Button>
        {hasLogo && <Button disabled={action.busy} onClick={() => void action.run(async () => {
          await api(path, 'DELETE');
          setHasLogo(false);
          return 'Client logo removed.';
        })}>Remove client logo</Button>}
      </div>
    </form>}
    {action.feedback}
  </div>;
}

export function MemoryProfiles({ workspaceId, owner, clientsOnly = false }: { workspaceId: string; owner: boolean; clientsOnly?: boolean }) {
  const action = useAction();
  const path = '/workspaces/' + workspaceId + '/profiles';
  const [profiles, setProfiles] = useState<MemoryProfile[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [reload, setReload] = useState(0);
  const [form, setForm] = useState<MemoryProfile | 'new' | null>(null);
  const [type, setType] = useState<MemoryProfileType>('general');
  const [removing, setRemoving] = useState<MemoryProfile | null>(null);

  useEffect(() => {
    let active = true;
    void api<MemoryProfile[]>(path).then((items) => {
      if (active) { setProfiles(items); setLoadError(false); }
    }).catch(() => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [path, reload]);

  const visibleProfiles = profiles?.filter(item => clientsOnly ? item.type === 'client' : item.type !== 'client');
  const firstCompany = !clientsOnly && visibleProfiles?.length === 0;
  const selected = form && form !== 'new' ? form : null;
  const fields = Object.entries(memoryProfileTypes[type].fields);
  const guidedFields = ['brandVoice', 'preferredTerms', 'standards'];
  const guided = firstCompany && form === 'new' && type === 'company';
  function profileField([key, label]: [string, string]) {
    return <label key={type + key} className="field">{label}
      <textarea name={key} maxLength={limitProfileField} defaultValue={selected?.context?.[key]} />
      {type === 'company' && key === 'brandVoice' && <small>Example: Use plain English and explain abbreviations.</small>}
      {type === 'company' && key === 'preferredTerms' && <small>Example: Use “client” consistently throughout the document.</small>}
      {type === 'company' && key === 'standards' && <small>Example: Check dates, owners, and source figures before approval.</small>}
    </label>;
  }
  return <section className="panel settings-panel" aria-labelledby="profiles-heading">
    <h2 id="profiles-heading">{clientsOnly ? 'Client profiles' : 'Business Memory profiles'}</h2>
    <p>Save reusable guidance and choose which profiles apply when drafting. You choose when to send profile details to the AI service.</p>
    {loadError ? <State kind="error" title="Profiles could not be loaded">
      <Button onClick={() => setReload((count) => count + 1)}>Retry</Button>
    </State> : !visibleProfiles ? <State kind="loading" title="Loading profiles…" />
      : visibleProfiles.length === 0 ? <State kind="empty" title={firstCompany ? "Give your team a shared writing guide" : "No client profiles yet"}>
        {firstCompany && <p>Start with your writing tone, preferred terms, and checks before approval.</p>}
      </State> : <ul className="grid gap-3">
        {visibleProfiles.map((item) => <li key={item.id} className={clientsOnly ? undefined : "memory-profile-card"}>
          <details>
            <summary>{item.label} · {memoryProfileTypes[item.type].label}</summary>
            {item.notes && <p>{item.notes}</p>}
            <dl className="document-details">{Object.entries(memoryProfileTypes[item.type].fields)
              .filter(([key]) => item.context?.[key]).map(([key, label]) =>
                <div key={key}><dt>{label}</dt><dd>{item.context?.[key]}</dd></div>)}</dl>
            {clientsOnly && <ClientLogo path={path + '/' + item.id + '/logo'} profile={item} owner={owner} />}
            {owner && <div className="flex flex-wrap gap-2">
              <Button disabled={action.busy} onClick={() => { setForm(item); setType(item.type); }}>Edit {item.label}</Button>
              <Button disabled={action.busy} onClick={() => setRemoving(item)}>Remove {item.label}</Button>
            </div>}
          </details>
          {!clientsOnly && <p className="memory-profile-scope">{profileScope[item.type]}</p>}
        </li>)}
      </ul>}
    {owner && form === null && profiles && <Button tone="primary" disabled={action.busy}
      onClick={() => { setForm('new'); setType(clientsOnly ? 'client' : 'company'); }}>{clientsOnly ? 'Add client profile' : firstCompany ? 'Set up company guidance' : 'Add profile'}</Button>}
    {owner && form && <form key={selected?.id ?? 'new'} className="grid gap-2" onSubmit={action.form(async (inputs) => {
      const context = Object.fromEntries(fields.map(([key]) => [key, String(inputs[key] ?? '')]));
      const item = await api<MemoryProfile>(selected ? path + '/' + selected.id : path, selected ? 'PUT' : 'POST', {
        type, context, label: inputs.label, notes: inputs.notes, revision: selected?.revision,
      });
      setProfiles((current) => [...(current ?? []).filter(({ id }) => id !== item.id), item]
        .sort((first, second) => first.label.localeCompare(second.label)));
      setForm(null);
      return selected ? 'Profile saved.' : 'Profile created.';
    })}>
      <h3>{selected ? 'Edit ' + selected.label : firstCompany ? 'Set up company guidance' : 'New profile'}</h3>
      <Input label={clientsOnly ? "Client name" : "Profile name"} name="label" autoFocus required maxLength={120} defaultValue={selected?.label} />
      {!clientsOnly && !guided && <Select label="Profile type" value={type} disabled={Boolean(selected) || action.busy}
        onChange={(event) => setType(event.target.value as MemoryProfileType)}>
        {Object.entries(memoryProfileTypes).filter(([key]) => key !== 'client').map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
      </Select>}
      {(guided ? fields.filter(([key]) => guidedFields.includes(key)) : fields).map(profileField)}
      {guided ? <details>
        <summary>More company guidance</summary>
        {fields.filter(([key]) => !guidedFields.includes(key)).map(profileField)}
        <label className="field">Profile notes<textarea name="notes" maxLength={4000} /></label>
      </details> : <label className="field">Profile notes<textarea name="notes" maxLength={4000} defaultValue={selected?.notes} /></label>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" tone="primary" disabled={action.busy}>{selected ? 'Save profile' : 'Create profile'}</Button>
        <Button disabled={action.busy} onClick={() => setForm(null)}>Cancel</Button>
      </div>
    </form>}
    {!removing && action.feedback}
    {removing && <Dialog title="Remove profile?" onClose={() => setRemoving(null)}>
      <p>{removing.label} will be removed from Business Memory. Saved documents retain their existing text.</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setRemoving(null)}>Cancel</Button>
        <Button disabled={action.busy} onClick={() => void action.run(async () => {
          await api(path + '/' + removing.id, 'DELETE');
          setProfiles((current) => current?.filter(({ id }) => id !== removing.id) ?? []);
          if (selected?.id === removing.id) setForm(null);
          setRemoving(null);
          return 'Profile removed.';
        })}>Remove profile</Button>
      </div>
      {action.feedback}
    </Dialog>}
  </section>;
}

type AppliedContext = { id?: string; label: string; type: string; fields: string[] };

export function DraftingTools({ workspaceId, kind, documentId, currentText, disabled, onDraft }: {
  workspaceId: string; kind: string; documentId?: string; currentText: string; disabled: boolean; onDraft: (content: string) => void;
}) {
  const action = useAction();
  const path = '/workspaces/' + workspaceId + '/drafting';
  const [ai, setAi] = useState(false);
  const [allowance, setAllowance] = useState<DraftAllowance[]>();
  const [candidate, setCandidate] = useState('');
  const guidance = useDraftGuidance(workspaceId, disabled || action.busy);
  const [applied, setApplied] = useState<AppliedContext[]>([]);
  useEffect(() => {
    let active = true;
    void api<{ ai: boolean; allowance?: DraftAllowance[] }>(path).then((result) => { if (active) { setAi(result.ai); setAllowance(result.allowance); } }).catch(() => {});
    return () => { active = false; };
  }, [path]);

  return <details className="panel settings-panel">
    <summary>{documentId ? 'Compile draft' : 'Draft from a brief'}</summary>
    <form className="grid gap-2" onSubmit={action.form(async (fields) => {
      const result = await api<{ content: string; source: string; appliedContext: AppliedContext[]; allowance?: DraftAllowance[] }>(path, 'POST', {
        kind, documentId, brief: fields.brief, useAi: fields.provider === 'gemini', ...guidance.input,
      });
      if (result.allowance) setAllowance(result.allowance);
      setCandidate(result.content);
      setApplied(result.appliedContext);
      return result.source === 'gemini' ? 'AI draft ready for review.' : 'Template outline ready for review.';
    })}>
      {!documentId && <label className="field">Document brief<textarea name="brief" required maxLength={4000} /></label>}
      {guidance.controls}
      <BusinessDraftAllowance allowance={allowance} />
      <Select label="Drafting method" name="provider">
        <option value="template">Local template</option>
        {ai && <option value="gemini">AI draft · sends your brief and selected notes to Google</option>}
      </Select>
      <Button type="submit" disabled={disabled || action.busy || !guidance.ready}>Prepare draft</Button>
    </form>
    {candidate && <>
      <div>
        <h3>Applied Business Memory</h3>
        {applied.length ? <ul>{applied.map((item) => <li key={item.id ?? 'workspace'}>
          {item.label}{item.fields.length > 0 && ' · ' + item.fields.join(', ')}
        </li>)}</ul> : <p>No Business Memory selected for this draft.</p>}
      </div>
      <label className="field">Draft preview<textarea readOnly value={candidate} /></label>
      <Button disabled={disabled || action.busy || currentText.length + candidate.length + 2 > 16000}
        onClick={() => { onDraft(currentText ? currentText + '\n\n' + candidate : candidate); setCandidate(''); }}>
        Append draft to editor
      </Button>
    </>}
    {action.feedback}
  </details>;
}
