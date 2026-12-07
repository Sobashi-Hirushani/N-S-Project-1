import { useTheme } from './theme';
import ThemeControl from './ThemeControl';
import { sitePath } from './site-path';
import { refundPolicy } from './commercial-copy';
import { useState } from 'react';
import { initializePaddle } from '@paddle/paddle-js';
import { Button } from './ui';

export default function PaymentLink() {
  const transactionId = new URLSearchParams(location.search).get('_ptxn') ?? '';
  const valid = /^txn_[a-z0-9]{26}$/.test(transactionId);
  const { theme, changeTheme } = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function resume() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(sitePath('/api/paddle/client'));
      if (!response.ok) throw new Error('Checkout is currently unavailable.');
      const { token, mode } = await response.json();
      const paddle = await initializePaddle({ token, environment: mode });
      if (!paddle) throw new Error('Paddle Checkout could not load.');
      paddle.Checkout.open({
        transactionId,
        settings: { successUrl: new URL(sitePath('/?workspace=1'), location.origin).href },
      });
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Checkout is currently unavailable.');
    } finally {
      setBusy(false);
    }
  }

  return <main className="main-content launch-workspace">
    <div className="section-heading"><h1>Continue to Paddle Checkout</h1><ThemeControl value={theme} onChange={changeTheme} /></div>
    <p className="muted">Review the purchase details in Paddle before confirming payment.</p>
    {valid ? <Button tone="primary" disabled={busy} onClick={() => void resume()}>
      {busy ? 'Opening checkout…' : 'Open checkout'}
    </Button> : <p role="alert">This checkout link is invalid.</p>}
    {transactionId && <p>{refundPolicy}</p>}
    {error && <p role="alert">{error}</p>}
    <p><a className="text-link" href={sitePath('/?workspace=1')}>Back to the workspace</a></p>
  </main>;
}
