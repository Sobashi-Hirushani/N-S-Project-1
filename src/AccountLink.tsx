import PublicHeader from './PublicHeader';
import { useTheme } from './theme';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { api, ApiError } from './api';
import { brand } from './brand';
import { currentPath, sitePath } from './site-path';
import PasswordInput from './PasswordInput';
import { Button, Input } from './ui';

const tokenPattern = /^[a-f0-9]{64}$/;
const heading = currentPath === '/forgot-password' ? 'Forgot password' : currentPath === '/reset-password' ? 'Reset password'
  : currentPath === '/verify-email' ? 'Verify your email' : 'Accept workspace invitation';

export default function AccountLink() {
  const { theme, changeTheme } = useTheme();
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get('code') ?? '');
  const [delivery, setDelivery] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [signInNeeded, setSignInNeeded] = useState(false);
  const [joinedId, setJoinedId] = useState('');
  const forgot = currentPath === '/forgot-password';
  const reset = currentPath === '/reset-password';
  const verify = currentPath === '/verify-email';
  useEffect(() => {
    document.title = heading + ' | ' + brand.name;
    if (!forgot) return;
    let active = true;
    void api<{ available: boolean }>('/auth/recovery').then(result => { if (active) setDelivery(result.available); })
      .catch(() => { if (active) setError('Recovery could not load. Reload this page to try again.'); });
    return () => { active = false; };
  }, [forgot]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setError(''); setSignInNeeded(false);
    try {
      if (forgot) {
        const response = await api<{ message: string }>('/auth/recovery', 'POST', fields);
        setMessage(response.message);
        return;
      }
      const code = typeof fields.token === 'string' ? fields.token.trim() : '';
      if (!tokenPattern.test(code)) throw new Error('Enter the full code from your link or email.');
      if (reset) {
        if (fields.password !== fields.passwordConfirmation) throw new Error('The passwords do not match.');
        await api('/auth/reset', 'POST', { ...fields, token: code });
        setMessage('Your password was changed. Sign in with your new password.');
      } else if (verify) {
        await api('/auth/email-verification/confirm', 'POST', { token: code });
        setMessage('Your email is verified.');
      } else {
        const result = await api<{ workspaceId: string }>('/team/accept', 'POST', { token: code });
        setJoinedId(result.workspaceId);
        setMessage('You joined the workspace.');
      }
      history.replaceState(null, '', sitePath(currentPath));
    } catch (problem) {
      setSignInNeeded(!forgot && !reset && problem instanceof ApiError && problem.status === 401);
      setError(problem instanceof Error ? problem.message : 'This request could not be completed. Try again.');
    } finally { setBusy(false); }
  }

  const action = forgot ? 'Send reset link' : reset ? 'Set new password' : verify ? 'Verify email' : 'Accept invitation';
  return <>
    <a className="skip-link" href="#account-content">Skip to content</a>
    <PublicHeader theme={theme} changeTheme={changeTheme} />
    <main id="account-content" className="material-main" tabIndex={-1}>
    <section className="panel settings-panel">
      <h1>{heading}</h1>
      {forgot && delivery === false && <p>Password reset email is unavailable. <a className="text-link" href={'mailto:' + brand.supportEmail}>Email support</a></p>}
      {!message && (!forgot || delivery === true) && <form className="grid gap-2" onSubmit={submit}>
        {forgot ? <Input label="Work email" type="email" name="email" required maxLength={254} autoComplete="email" /> :
          <Input label={verify ? 'Verification code' : reset ? 'Reset code' : 'Invitation code'} name="token"
            defaultValue={token} required minLength={64} maxLength={64} autoComplete="one-time-code" />}
        {reset && <>
          <PasswordInput label="New password" name="password" required minLength={12} maxLength={256} autoComplete="new-password" />
          <PasswordInput label="Confirm new password" name="passwordConfirmation" hint="Enter the same password a second time to confirm." required minLength={12} maxLength={256} autoComplete="new-password" />
        </>}
        <Button type="submit" tone="primary" disabled={busy}>{action}</Button>
      </form>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {signInNeeded && <p>Sign in with the email that received this link, then return here to continue.</p>}
      <a className="text-link" href={sitePath('/?workspace=1' + (joinedId ? '&open=' + encodeURIComponent(joinedId) : ''))}
        target={signInNeeded ? '_blank' : undefined} rel={signInNeeded ? 'noopener' : undefined}>
        {message && !forgot && !reset ? 'Open workspace' : 'Go to sign in'}
      </a>
      {forgot && <a className="text-link" href={sitePath('/reset-password')}>Enter a reset code</a>}
    </section>
    </main>
  </>;
}
