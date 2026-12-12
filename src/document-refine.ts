export function applyRefinementText(markdown: string, instruction: string): string {
  const clean = instruction.trim();
  if (!clean) return markdown;
  const lower = clean.toLowerCase();

  if (lower.includes('security') || lower.includes('warning') || lower.includes('safety')) {
    return `${markdown}\n\n> **Security warning:** ${clean}. Verify permissions and sensitive data handling before approval.`;
  }
  if (lower.includes('checklist') || lower.includes('sign-off') || lower.includes('signoff')) {
    return `${markdown}\n\n### Verification checklist addition\n- ${clean}\n- Confirm owner sign-off and completion timestamp before sharing.`;
  }
  return `${markdown}\n\n### Updated guidance\n- ${clean}`;
}

export function computeChangedSnippets(before: string, after: string): string[] {
  const prevLines = new Set(
    before
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length >= 6),
  );
  const added = after
    .split('\n')
    .map((line) => line.replace(/^[#>*\s\d.)|-]+/, '').trim())
    .filter((line) => line.length >= 6 && !prevLines.has(line) && !before.toLowerCase().includes(line.toLowerCase()));
  return Array.from(new Set(added)).slice(0, 12);
}
