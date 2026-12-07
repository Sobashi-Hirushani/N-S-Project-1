export type DraftAllowance = {
  kind: 'operations' | 'report';
  used: number;
  remaining: number;
  limit: number;
  resetAt: string;
};

export function BusinessDraftAllowance({ allowance }: { allowance?: DraftAllowance[] }) {
  if (!allowance?.length) return null;
  return <div>
    <p>Your Business AI allowance</p>
    <ul>{allowance.map(item => <li key={item.kind}>
      {item.kind === 'report' ? 'Reports' : 'Operations drafts'} · {item.used} of {item.limit} used, {item.remaining} available
    </li>)}</ul>
    <p>Resets on {allowance[0].resetAt.slice(0, 10)} at 00:00 UTC.</p>
  </div>;
}
