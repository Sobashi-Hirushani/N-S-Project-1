import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { PNG } from 'pngjs';

test.skip(process.env.WORKSPACE_INTEGRATION !== '1', 'Requires a local MySQL database and workspace API.');

const origin = 'http://127.0.0.1:4173';
const password = 'Local integration password 47!';
const account = (label) => ({
  email: `${label}-${crypto.randomUUID()}@example.test`,
  password,
  workspace: `${label} workspace`,
});

test('create account, persist Business Memory and review a document', async ({ page }) => {
  test.setTimeout(60_000);
  const input = account('Workflow');
  await page.goto('/?workspace=1');
  await page.getByRole('button', { name: 'Create a workspace' }).click();
  await page.getByLabel('Your name').fill('QA Tester');
  await page.getByLabel('Workspace name').fill(input.workspace);
  await page.getByLabel('Work email').fill(input.email);
  await expect(page.getByRole('checkbox', { name: /I agree/ })).not.toBeChecked();
  await page.getByRole('checkbox', { name: /I agree/ }).check();
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Show password', exact: true }).click();
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Hide password', exact: true }).click();
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'password');
  await page.getByLabel('Confirm password', { exact: true }).fill(password + ' mismatch');
  await page.getByRole('button', { name: 'Create workspace', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('The passwords do not match');
  await page.getByLabel('Confirm password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create workspace', exact: true }).click();
  await expect(page.getByRole('heading', { name: input.workspace })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Documents', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Continue setup' }).click();
  await page.getByLabel('What do you want to create?').selectOption('Both');
  await page.getByRole('button', { name: 'Continue setup' }).click();
  await page.getByLabel('How many people are on your team?').selectOption('Just me');
  await page.getByRole('button', { name: 'Save answers' }).click();
  await expect(page.getByRole('status', { name: 'Workspace status' })).toHaveText('Business Memory saved.');

  await page.getByRole('navigation', { name: 'Workspace navigation' }).getByRole('link', { name: 'Business Memory' }).click();
  await page.getByRole('button', { name: 'Set up company guidance' }).click();
  await page.getByLabel('Profile name').fill('Editorial standards');
  await page.getByLabel('Brand voice').fill('Use plain, calm language.');
  await page.getByLabel('Preferred terms').fill('Use client instead of customer.');
  await page.getByLabel('Checks before approval').fill('Check dates and source figures.');
  await page.getByRole('button', { name: 'Create profile' }).click();
  await expect(page.getByText('Editorial standards · Company')).toBeVisible();
  await page.getByLabel('Workspace notes').fill('Use plain English and name the approver.');
  await page.getByRole('button', { name: 'Save Business Memory' }).click();
  await expect(page.getByRole('status', { name: 'Workspace status' })).toHaveText('Business Memory saved.');
  await expect(page.locator('time[datetime]')).toBeVisible();
  await page.getByRole('navigation', { name: 'Workspace navigation' }).getByRole('link', { name: 'Create Document' }).click();
  await page.getByLabel('New document title').fill('Client review SOP');
  await page.getByRole('button', { name: 'Create draft' }).click();
  await page.getByLabel('Process name').fill('Client draft review');
  await page.getByLabel('Purpose', { exact: true }).fill('Review client drafts.');
  await page.getByLabel('Who follows this procedure?').fill('An owner approves client drafts.');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByText('Step 2 of 4')).toBeVisible();
  await page.getByLabel('Procedure steps').fill('Check the brief and request approval.');
  await page.getByRole('button', { name: 'Save progress' }).click();
  await expect(page.getByText('Guide progress saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Close document' }).click();
  await page.getByRole('button', { name: 'Client review SOP · Draft' }).click();
  await expect(page.getByLabel('Procedure steps')).toHaveValue('Check the brief and request approval.');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByLabel('Who follows this procedure?')).toHaveValue('An owner approves client drafts.');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByLabel('Quality checks').fill('Check spelling and facts.');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByText('Step 4 of 4')).toBeVisible();
  await page.getByText('Compile draft', { exact: true }).click();
  await page.getByRole('button', { name: 'Load memory profiles' }).click();
  await page.getByRole('checkbox', { name: /Editorial standards/ }).check();
  await expect(page.getByRole('button', { name: 'Prepare draft' })).toBeDisabled();
  await page.getByRole('button', { name: 'Review selected guidance' }).click();
  await expect(page.getByLabel('Selected guidance')).toContainText('Use client instead of customer.');
  await expect(page.getByLabel('Selected guidance')).toContainText('Check dates and source figures.');
  await page.getByRole('button', { name: 'Prepare draft' }).click();
  await expect(page.getByLabel('Draft preview')).toHaveValue(/Use plain, calm language/);
  await expect(page.getByLabel('Draft preview')).toHaveValue(/Check the brief and request approval/);
  await expect(page.getByText(/Editorial standards · Brand voice.*Preferred terms/)).toBeVisible();
  await page.getByRole('button', { name: 'Append draft to editor' }).click();
  await page.getByText('Rewrite individual sections', { exact: true }).click();
  await page.getByRole('button', { name: 'Rewrite goal and scope' }).click();
  await page.getByLabel('Replacement text').fill('Review the submitted draft.');
  await page.getByRole('button', { name: 'Apply rewrite' }).click();
  await expect(page.getByLabel('Document text')).toHaveValue(/Review the submitted draft/);
  await expect(page.getByLabel('Document text')).toHaveValue(/Check the brief and request approval/);
  await page.getByLabel('Document text').fill('1. Check the brief.\n2. Ask the owner to review the result.');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByRole('status', { name: 'Workspace status' })).toHaveText('Draft saved.');
  await page.getByRole('button', { name: 'Send for review' }).click();
  await expect(page.getByText(/standard operating procedure · needs review/i)).toBeVisible();
  const documentText = page.getByLabel('Document text');
  const recoveredText = (await documentText.inputValue()) + '\nConfirm the client’s sign-off.';
  await documentText.fill(recoveredText);
  await page.context().setOffline(true);
  await expect(page.getByText('You are offline.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save draft' })).toBeDisabled();
  await page.context().setOffline(false);
  await expect(page.getByText('Offline changes saved.')).toBeVisible();
  await expect(page.getByText(/standard operating procedure · needs review/i)).toBeVisible();
  await expect(documentText).toHaveValue(recoveredText);
  const workspaceId = (await (await page.request.get('/api/workspaces')).json()).workspaces[0].id;
  const workspacePath = '/api/workspaces/' + workspaceId;
  const savedDocument = (await (await page.request.get(workspacePath)).json()).documents
    .find(item => item.title === 'Client review SOP');
  await page.context().setOffline(true);
  await documentText.fill(recoveredText + '\nOffline note');
  const savedText = recoveredText + '\nNewer saved note.';
  const updated = await page.request.put(workspacePath + '/documents/' + savedDocument.id, {
    headers: { Origin: origin },
    data: { title: savedDocument.title, revision: savedDocument.revision, content: savedText, status: 'needs-review' },
  });
  expect(updated.status()).toBe(200);
  await page.context().setOffline(false);
  await expect(page.getByText(/saved document changed while you were offline/i)).toBeVisible();
  await page.getByRole('button', { name: 'Close document' }).click();
  await page.getByRole('button', { name: 'Client review SOP · Needs review' }).click();
  await expect(documentText).toHaveValue(/Offline note/);
  await expect(page.getByRole('button', { name: 'Save draft' })).toBeDisabled();
  await page.getByRole('button', { name: 'Use saved version' }).click();
  await expect(documentText).toHaveValue(savedText);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await documentText.fill(savedText + '\nBefore offline reload');
  await page.context().setOffline(true);
  await expect(page.getByText('You are offline.', { exact: false })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'You’re offline' })).toBeVisible();
  await expect(page.getByLabel('Document text')).toHaveValue(/Before offline reload/);
  await page.getByLabel('Document text').fill(savedText + '\nEdited after offline reload');
  await expect(page.getByText('Changes kept in this tab.')).toBeVisible();
  const otherTab = await page.context().newPage();
  await otherTab.goto('/?workspace=1');
  await expect(otherTab.getByRole('heading', { name: 'You’re offline' })).toBeVisible();
  await expect(otherTab.getByLabel('Document text')).toBeHidden();
  await otherTab.close();

  await page.context().setOffline(false);
  await page.getByRole('link', { name: 'Return to workspace' }).click();
  await expect(page.getByText(/Offline changes recovered/)).toBeVisible();
  await expect(documentText).toHaveValue(/Edited after offline reload/);


  await page.getByRole('button', { name: 'Approve document' }).click();
  await expect(page.getByRole('status', { name: 'Workspace status' })).toHaveText('Document approved.');
  await expect(page.getByLabel('Document text')).toHaveAttribute('readonly', '');
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download approved PDF' }).click();
  expect((await download).suggestedFilename()).toBe('approved-document.pdf');
  await page.getByText('Revision history', { exact: true }).click();
  await page.getByRole('button', { name: 'Load earlier revisions' }).click();
  await page.getByRole('button', { name: /Revision 1/ }).click();
  await expect(page.getByLabel('Revision text')).toHaveValue(/Check the brief/);
  await page.getByText('Save as template', { exact: true }).click();
  await page.getByLabel('Template name').fill('Client approval template');
  await page.getByLabel('Template text').fill('Review the work for [Client name].');
  await page.getByRole('button', { name: 'Save template' }).click();
  await expect(page.getByRole('status', { name: 'Workspace status' })).toHaveText('Template saved.');
  await page.getByRole('button', { name: 'Duplicate saved document' }).click();
  await expect(page.getByRole('status', { name: 'Workspace status' })).toHaveText('Saved text copied to a new draft.');
  await page.getByRole('button', { name: 'Archive saved document' }).click();
  await expect(page.getByRole('status', { name: 'Workspace status' })).toHaveText('Document archived.');
  await expect(page.getByLabel('Document text')).toHaveAttribute('readonly', '');
  await page.getByRole('button', { name: 'Restore document' }).click();
  await expect(page.getByRole('status', { name: 'Workspace status' })).toHaveText('Document restored.');
  await page.getByRole('button', { name: 'Close document' }).click();
  await page.getByLabel('Search document titles').fill('Client review');
  await page.getByLabel('Filter by document status').selectOption('approved');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page.getByRole('button', { name: 'Client review SOP · approved' })).toBeVisible();
  await page.getByRole('button', { name: 'Client review SOP · approved' }).click();
  await page.getByRole('button', { name: 'Delete document', exact: true }).click();
  const confirmRemoval = page.getByRole('dialog', { name: 'Delete document?' });
  await confirmRemoval.getByRole('button', { name: 'Move to Archived' }).click();
  await expect(page.getByRole('button', { name: 'Client review SOP · approved' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo removal' }).click();
  await expect(page.getByRole('button', { name: 'Client review SOP · approved' })).toBeVisible();

  await page.getByLabel('Filter by document status').selectOption('draft');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await page.getByRole('button', { name: 'Copy of Client review SOP · Draft' }).click();
  await page.getByRole('button', { name: 'Archive saved document' }).click();
  await page.getByRole('button', { name: 'Delete document', exact: true }).click();
  await expect(confirmRemoval.getByText(/will be permanently deleted/)).toBeVisible();
  await confirmRemoval.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByLabel('Document title')).toHaveValue('Copy of Client review SOP');
  await page.getByRole('button', { name: 'Delete document', exact: true }).click();
  await confirmRemoval.getByRole('button', { name: 'Permanently delete document' }).click();
  await expect(page.getByRole('status', { name: 'Workspace status' })).toHaveText('Document deleted.');
  await page.getByLabel('Filter by document status').selectOption('archived');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page.getByText('No matching documents')).toBeVisible();

  await page.getByRole('navigation', { name: 'Workspace navigation' }).getByRole('link', { name: 'Templates' }).click();
  await page.getByRole('button', { name: 'Preview Monthly SEO report' }).click();
  const starterPreview = page.getByRole('dialog', { name: 'Monthly SEO report' });
  await expect(starterPreview.getByText(/absolute and percentage changes/)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Preview Client approval template' }).click();
  const savedPreview = page.getByRole('dialog', { name: 'Client approval template' });
  await expect(savedPreview.getByText('Review the work for [Client name].')).toBeVisible();
  await savedPreview.getByRole('button', { name: 'Use template', exact: true }).click();
  await expect(page.getByText('Template: Client approval template')).toBeVisible();
  await page.getByRole('button', { name: 'Clear template' }).click();
  await page.getByRole('navigation', { name: 'Workspace navigation' }).getByRole('link', { name: 'Create Document' }).click();
  const client = await page.request.post(workspacePath + '/profiles', {
    headers: { Origin: origin }, data: { type: 'client', label: 'Client Alpha', notes: '', context: {} },
  });
  expect(client.status()).toBe(201);
  const clientProfile = await client.json();
  const clientLogoPath = workspacePath + '/profiles/' + clientProfile.id + '/logo';
  const invalidLogo = await page.request.put(clientLogoPath, {
    headers: { Origin: origin, 'Content-Type': 'image/png' }, data: Buffer.from('not a PNG'),
  });
  expect(invalidLogo.status()).toBe(400);
  const teamNav = page.getByRole('navigation', { name: 'Workspace navigation' });
  await teamNav.getByRole('link', { name: 'Client Profiles' }).click();
  await page.getByText('Client Alpha · Client', { exact: true }).click();
  const clientLogo = PNG.sync.write(new PNG({ width: 17, height: 13 }));
  await page.getByLabel('Client logo (PNG)').setInputFiles({ name: 'client.png', mimeType: 'image/png', buffer: clientLogo });
  await page.getByRole('button', { name: 'Upload client logo' }).click();
  await expect(page.getByText('Client logo saved.')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Client Alpha logo' })).toHaveJSProperty('naturalWidth', 17);
  const brandedPng = PNG.sync.write(new PNG({ width: 11, height: 9 }));
  expect((await page.request.put(workspacePath + '/brand/logo', {
    headers: { Origin: origin, 'Content-Type': 'image/png' }, data: brandedPng,
  })).status()).toBe(204);
  await teamNav.getByRole('link', { name: 'Create Document' }).click();

  await page.getByLabel('New document title').fill('Client analytics');
  await page.getByRole('radio', { name: 'Client report' }).check();
  await page.getByRole('button', { name: 'Create draft' }).click();
  await expect(page.getByText('Step 1 of 4').last()).toBeVisible();
  await page.getByLabel('Client profile').selectOption({ label: 'Client Alpha' });
  await page.getByLabel('Report type').selectOption('Search performance');
  await page.getByLabel('Reporting period start').fill('2026-11-01');
  await page.getByLabel('Reporting period end').fill('2026-11-30');
  await page.getByLabel('Include a comparison period').check();
  await page.getByLabel('Comparison period start').fill('2026-10-01');
  await page.getByLabel('Comparison period end').fill('2026-10-31');
  await page.getByRole('button', { name: 'Continue to add data' }).click();
  await page.getByLabel('Metrics file').setInputFiles({
    name: 'metrics.csv', mimeType: 'text/csv', buffer: Buffer.from('metric,value\nClicks,0.1\nClicks,0.2'),
  });
  await page.getByRole('button', { name: 'Import metrics' }).click();
  await expect(page.getByLabel('Reporting value 1')).toHaveValue('0.3');
  await page.getByLabel('Unit 1').fill('count');
  await page.getByLabel('Comparison source').fill('October export');
  await page.getByLabel('Comparison value 1').fill('0.2');
  await page.getByRole('button', { name: 'Save report data' }).click();
  await expect(page.getByText(/Relative change 50%/)).toBeVisible();
  await page.getByRole('button', { name: 'Continue to create report' }).click();
  await page.getByRole('button', { name: 'Create report preview' }).click();
  await page.getByRole('button', { name: 'Use report in editor' }).click();
  await expect(page.getByLabel('Document text')).toHaveValue(/Clicks \(count\): 0\.3 vs 0\.2/);
  await page.getByRole('button', { name: 'Back to the numbers' }).click();
  await page.getByRole('button', { name: 'Correct the numbers' }).click();
  await page.getByLabel('Reporting value 1').fill('0.4');
  await page.getByRole('button', { name: 'Save report data' }).click();
  await expect(page.getByText(/Relative change 100%/)).toBeVisible();
  await page.getByRole('button', { name: 'Continue to create report' }).click();
  await page.getByRole('button', { name: 'Rewrite report preview' }).click();
  await expect(page.getByLabel('Report preview')).toHaveValue(/Clicks \(count\): 0\.4 vs 0\.2/);
  await expect(page.getByRole('button', { name: 'Replace report text' })).toBeDisabled();
  await page.getByRole('checkbox', { name: 'Replace the current document text with this preview' }).check();
  await page.getByRole('button', { name: 'Replace report text' }).click();
  await expect(page.getByLabel('Document text')).not.toHaveValue(/Clicks \(count\): 0\.3 vs 0\.2/);
  await expect(page.getByLabel('Document text')).toHaveValue(/relative change 100%/);
  await page.getByRole('button', { name: 'Close document' }).click();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByLabel('Search document titles')).toHaveValue('');
  await page.getByLabel('Filter by client').selectOption({ label: 'Client Alpha' });
  await page.getByLabel('Filter by document type').selectOption('report');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page.getByText('1 document', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Client review SOP · Approved' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Client analytics · Draft' }).click();
  await page.getByLabel('Document text').fill('Unsaved report note');
  await page.goBack();
  await expect(page.getByLabel('Filter by client')).toHaveValue(clientProfile.id);
  await expect(page.getByLabel('Filter by document type')).toHaveValue('report');
  await expect(page.getByRole('main')).toBeFocused();
  await page.goForward();
  await expect(page.getByLabel('Document text')).toHaveValue('Unsaved report note');
  await page.getByRole('button', { name: 'Approve document' }).click();
  const reportPath = await page.getByRole('link', { name: 'Download approved PDF' }).getAttribute('href');
  const pdf = await page.request.get(reportPath);
  expect(pdf.status()).toBe(200);
  expect((await pdf.body()).toString('latin1')).toMatch(/\/Width 17\s+\/Height 13/);

  await page.getByRole('button', { name: 'Close document' }).click();
  await expect(page.getByLabel('Filter by client')).toHaveValue(clientProfile.id);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByRole('button', { name: 'Client review SOP · Approved' })).toBeVisible();
  await teamNav.getByRole('link', { name: 'Client Profiles' }).click();
  await page.getByText('Client Alpha · Client', { exact: true }).click();
  await page.getByRole('button', { name: 'Remove client logo' }).click();
  await expect(page.getByText('Client logo removed.')).toBeVisible();
  expect((await page.request.get(clientLogoPath)).status()).toBe(404);
  const fallbackPdf = await page.request.get(reportPath);
  expect(fallbackPdf.status()).toBe(200);
  expect((await fallbackPdf.body()).toString('latin1')).toMatch(/\/Width 11\s+\/Height 9/);


  await teamNav.getByRole('link', { name: 'Templates' }).click();
  await expect(page.getByRole('button', { name: /^Preview / })).toHaveCount(6);
  await page.getByRole('button', { name: 'Use template: Client onboarding SOP' }).click();
  await page.getByLabel('New document title').fill('Alpha onboarding');
  await page.getByLabel('Client profile (optional)').selectOption({ label: 'Client Alpha' });
  await page.getByRole('button', { name: 'Create draft', exact: true }).click();
  await expect(page.getByLabel('Document text')).toHaveValue(/Give Client Alpha a clear start/);
  await expect(page.getByLabel('Document text')).toBeEditable();
  await page.getByRole('button', { name: 'Close document' }).click();


  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(input.email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const navigation = page.getByRole('navigation', { name: 'Workspace navigation' });
  await navigation.getByRole('link', { name: 'Business Memory' }).click();
  await expect(page.getByLabel('Workspace notes')).toHaveValue('Use plain English and name the approver.');
  await navigation.getByRole('link', { name: 'All Documents' }).click();
  await expect(page.getByRole('button', { name: 'Client review SOP · approved' })).toBeVisible();
  await page.getByRole('button', { name: 'Client review SOP · approved' }).click();
  await expect(page.getByLabel('Document text')).toHaveAttribute('readonly', '');
  await page.getByRole('button', { name: 'Start a new draft' }).click();
  await expect(page.getByLabel('Document text')).toBeEditable();
  await page.getByText('Revision history', { exact: true }).click();
  await page.getByRole('button', { name: 'Load earlier revisions' }).click();
  await page.getByRole('button', { name: /Revision 1 ·/ }).click();
  await page.getByRole('button', { name: 'Restore as draft' }).click();
  await expect(page.getByRole('status', { name: 'Workspace status' })).toHaveText('Earlier revision restored as a draft.');
});

test('workspace membership, stale revision and origin controls', async ({ playwright }) => {
  const first = await playwright.request.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } });
  const second = await playwright.request.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } });
  try {
    const created = await first.post('/api/auth/register', { data: account('Owner') });
    expect(created.status()).toBe(201);
    expect(created.headers()['set-cookie']).toMatch(/HttpOnly; SameSite=Lax/);
    expect((await second.post('/api/auth/register', { data: account('Separate') })).status()).toBe(201);
    const owner = (await (await first.get('/api/workspaces')).json()).workspaces[0];
    const outsider = (await (await second.get('/api/workspaces')).json()).workspaces[0];
    const ownerPath = '/api/workspaces/' + owner.id;
    expect((await second.get(ownerPath)).status()).toBe(404);
    const doc = await first.post(ownerPath + '/documents', { data: { kind: 'report', title: 'Internal report' } });
    expect(doc.status()).toBe(201);
    const id = (await doc.json()).id;
    expect((await second.get('/api/workspaces/' + outsider.id + '/documents/' + id)).status()).toBe(404);
    const update = { title: 'Internal report', content: 'Reviewed figures', status: 'draft', revision: 0 };
    expect((await first.put(ownerPath + '/documents/' + id, { data: update })).status()).toBe(200);
    expect((await first.put(ownerPath + '/documents/' + id, { data: update })).status()).toBe(409);
    expect((await first.put(ownerPath + '/memory', {
      headers: { Origin: 'https://other.example' }, data: { memory: 'No change', revision: 0 },
    })).status()).toBe(403);
    expect((await second.delete('/api/workspaces/' + outsider.id + '/documents/' + id)).status()).toBe(404);
    expect((await first.delete(ownerPath + '/documents/' + id)).status()).toBe(204);
    expect((await first.get(ownerPath + '/documents/' + id)).status()).toBe(404);
    expect((await first.post('/api/auth/logout')).status()).toBe(204);
    expect((await first.get('/api/workspaces')).status()).toBe(401);
  } finally {
    await first.dispose();
    await second.dispose();
  }
});

test('team invite is email-bound, role-scoped and single use', async ({ playwright }) => {
  const owner = await playwright.request.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } });
  const member = await playwright.request.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } });
  const recipient = account('Invited');
  try {
    expect((await owner.post('/api/auth/register', { data: account('TeamOwner') })).status()).toBe(201);
    expect((await member.post('/api/auth/register', { data: recipient })).status()).toBe(201);
    const ownerWorkspace = (await (await owner.get('/api/workspaces')).json()).workspaces[0];
    const path = '/api/workspaces/' + ownerWorkspace.id;
    const guideDoc = await (await owner.post(path + '/documents', { data: { kind: 'work-instruction', title: 'Queue checks' } })).json();
    const guidePath = path + '/documents/' + guideDoc.id + '/guide';
    expect((await member.get(guidePath)).status()).toBe(404);
    const progress = { step: 0, revision: 0, fields: { subject: 'Queue checks', purpose: 'Triage requests' } };
    expect((await owner.put(guidePath, { data: progress })).status()).toBe(200);
    expect((await owner.put(guidePath, { data: progress })).status()).toBe(409);
    expect((await owner.post(path + '/drafting', { data: { documentId: guideDoc.id } })).status()).toBe(400);
    const completed = await owner.put(guidePath, { data: {
      step: 4, revision: 1, fields: { ...progress.fields, procedure: 'Read the intake notes.' },
    } });
    expect(completed.status()).toBe(200);
    const compiled = await owner.post(path + '/drafting', { data: { documentId: guideDoc.id } });
    expect((await compiled.json()).content).toContain('Work instructions');

    const response = await owner.post(path + '/team', { data: { email: recipient.email, role: 'viewer' } });
    expect(response.status()).toBe(201);
    const { token } = await response.json();
    expect((await owner.post('/api/team/accept', { data: { token } })).status()).toBe(404);
    expect((await member.post('/api/team/accept', { data: { token } })).status()).toBe(200);
    expect((await member.post('/api/team/accept', { data: { token } })).status()).toBe(404);
    expect((await member.get(path)).status()).toBe(200);
    expect((await member.put(guidePath, { data: progress })).status()).toBe(403);
    expect((await member.post(path + '/documents', { data: { kind: 'sop', title: 'Viewer test' } })).status()).toBe(403);
    expect((await member.get(path + '/team/invitations')).status()).toBe(403);
    const pending = await owner.post(path + '/team', { data: { email: 'revoke@example.test', role: 'editor' } });
    expect(pending.status()).toBe(201);
    const invitations = await (await owner.get(path + '/team/invitations')).json();
    const matching = invitations.find(({ email }) => email === 'revoke@example.test');
    expect(matching.id).toBeTruthy();
    expect(matching.token).toBeUndefined();
    expect((await owner.delete(path + '/team/invitations/' + matching.id)).status()).toBe(204);

    const members = await (await owner.get(path + '/team')).json();
    const joined = members.find((entry) => entry.role === 'viewer');
    expect((await owner.put(path + '/team/' + joined.id, { data: { role: 'editor' } })).status()).toBe(204);
    expect((await member.post(path + '/documents', { data: { kind: 'sop', title: 'Editor test' } })).status()).toBe(201);
    expect((await owner.put(path + '/team/' + joined.id, { data: { role: 'viewer' } })).status()).toBe(204);

    const newProfile = await owner.post(path + '/profiles', { data: { label: 'Client brand', notes: 'Use clear prose.' } });
    expect(newProfile.status()).toBe(201);
    const profile = await newProfile.json();
    const draft = await owner.post(path + '/drafting', { data: { kind: 'sop', brief: 'Review invoices', profileId: profile.id } });
    expect((await draft.json()).content).toContain('Use clear prose.');
    const structured = await owner.post(path + '/profiles', { data: {
      label: 'Client reporting', type: 'client', context: { reporting: 'Compare calendar quarters.' },
    } });
    expect(structured.status()).toBe(201);
    const client = await structured.json();
    expect((await member.put(path + '/profiles/' + client.id, { data: client })).status()).toBe(403);
    expect((await owner.put(path + '/profiles/' + client.id, { data: {
      ...client, context: { reporting: 'Compare matching UTC date ranges.' },
    } })).status()).toBe(200);
    expect((await owner.put(path + '/profiles/' + client.id, { data: client })).status()).toBe(409);
    expect((await owner.post(path + '/profiles', { data: {
      label: 'Invalid profile', type: 'client', context: { approvals: 'Department-only field' },
    } })).status()).toBe(400);
    const picked = await owner.post(path + '/drafting', { data: {
      kind: 'report', brief: 'Report on activity', profileIds: [profile.id, client.id],
    } });
    expect(picked.status()).toBe(200);
    const result = await picked.json();
    expect(result.content).toContain('Compare matching UTC date ranges.');
    expect(result.content).toContain('Use clear prose.');
    expect(result.appliedContext.map(({ label }) => label)).toEqual(['Client brand', 'Client reporting']);
    const otherWorkspace = (await (await member.get('/api/workspaces')).json()).workspaces
      .find(({ id }) => id !== ownerWorkspace.id);
    expect((await member.post('/api/workspaces/' + otherWorkspace.id + '/drafting', { data: {
      kind: 'report', brief: 'Report on activity', profileIds: [client.id],
    } })).status()).toBe(404);
    const stored = await (await owner.get(path + '/profiles')).json();
    expect(stored.find(({ id }) => id === client.id).revision).toBe(1);

    expect((await owner.put(path + '/brand', { data: { label: 'Client brand', color: '#123456' } })).status()).toBe(200);
    const logo = PNG.sync.write(new PNG({ width: 2, height: 2 }));
    expect((await owner.put(path + '/brand/logo', { data: logo, headers: { 'Content-Type': 'image/png' } })).status()).toBe(204);
    expect((await owner.delete(path + '/team/' + joined.id)).status()).toBe(204);
    expect((await member.get(path)).status()).toBe(404);
    expect((await member.get('/api/auth/export')).status()).toBe(200);
    expect((await member.post('/api/auth/delete', { data: { password, confirm: 'DELETE' } })).status()).toBe(204);
    expect((await member.get('/api/workspaces')).status()).toBe(401);
  } finally {
    await owner.dispose();
    await member.dispose();
  }
});

test('signed-in shell fits both themes and routes from the mobile drawer', async ({ page }) => {
  const input = account('Navigation');
  expect((await page.request.post(origin + '/api/auth/register', { headers: { Origin: origin }, data: input })).status()).toBe(201);
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto('/?workspace=1');
  await expect(page.getByRole('heading', { name: input.workspace })).toBeVisible();
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Help & Support' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Workspace guides' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Quick navigation' }).getByRole('button', { name: 'More' }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Settings', exact: true }).click();
  const header = page.getByRole('banner');
  const search = header.getByRole('searchbox');
  const home = header.getByRole('link', { name: 'Home', exact: true });
  const signOut = header.getByRole('button', { name: 'Sign out', exact: true });
  await search.fill('report');
  await expect(page.getByLabel('Search results')).toBeVisible();
  await header.getByRole('button', { name: 'Clear search' }).click();
  await page.keyboard.press('Escape');
  for (const theme of ['light', 'dark']) {
    await page.getByLabel('Theme', { exact: true }).selectOption(theme);
    for (const width of [320, 768, 1440, 2560]) {
      await page.setViewportSize({ width, height: 760 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const [searchBox, homeBox, signOutBox] = await Promise.all(
        [search, home, signOut].map(control => control.boundingBox()),
      );
      expect(searchBox.x + searchBox.width).toBeLessThanOrEqual(homeBox.x);
      expect(homeBox.x + homeBox.width).toBeLessThanOrEqual(signOutBox.x);
      expect(signOutBox.x + signOutBox.width).toBeLessThanOrEqual(width);
      const centers = [searchBox, homeBox, signOutBox].map(box => box.y + box.height / 2);
      expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(2);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    }
  }
  await page.reload();
  await expect(page.getByLabel('Theme', { exact: true })).toHaveValue('dark');
  await home.click();
  await expect(page).toHaveURL(/site=product/);
});

test('workspace drafts sync across tabs and accounts without overwriting concurrent edits', async ({ browser }) => {
  test.setTimeout(90_000);
  const owner = await browser.newContext({ baseURL: origin });
  const member = await browser.newContext({ baseURL: origin });
  const ownerInput = account('SyncOwner');
  const memberInput = account('SyncMember');
  const headers = { Origin: origin };
  const post = (context, path, data) => context.request.post(path, { headers, data });
  try {
    expect((await post(owner, '/api/auth/register', ownerInput)).status()).toBe(201);
    expect((await post(member, '/api/auth/register', memberInput)).status()).toBe(201);
    const workspace = (await (await owner.request.get('/api/workspaces')).json()).workspaces[0].id;
    const path = '/api/workspaces/' + workspace;
    const invitation = await post(owner, path + '/team', { email: memberInput.email, role: 'editor' });
    expect(invitation.status()).toBe(201);
    expect((await post(member, '/api/team/accept', { token: (await invitation.json()).token })).status()).toBe(200);
    const created = await post(owner, path + '/documents', { kind: 'report', title: 'Shared report' });
    expect(created.status()).toBe(201);
    const documentId = (await created.json()).id;
    const open = async context => {
      const page = await context.newPage();
      await page.goto('/?workspace=1&open=' + workspace + '#documents');
      await page.getByRole('button', { name: 'Shared report · Draft' }).click();
      const edit = page.getByRole('tab', { name: 'Edit', exact: true });
      if (await edit.getAttribute('aria-selected') !== 'true') await edit.click();
      return page;
    };
    const first = await open(owner);
    const second = await open(owner);
    const third = await open(member);
    const field = page => page.getByRole('textbox', { name: 'Document visual editor', exact: true });
    const save = page => page.getByRole('button', { name: 'Save draft', exact: true }).click();

    await field(first).fill('Owner first change');
    await field(third).fill('Editor independent change');
    await save(first);
    await expect(first.getByRole('status').filter({ hasText: 'Draft saved.' })).toHaveText('Draft saved.');
    await second.bringToFront();
    await expect(field(second)).toHaveText('Owner first change', { timeout: 20000 });
    await third.bringToFront();
    await expect(third.getByLabel('Latest saved text')).toHaveValue('Owner first change', { timeout: 20000 });
    await expect(field(third)).toHaveText('Editor independent change');
    await expect(third.getByRole('button', { name: 'Save draft', exact: true })).toBeDisabled();

    await third.getByRole('button', { name: 'Keep my edits' }).click();
    await save(third);
    await first.bringToFront();
    await expect(field(first)).toHaveText('Editor independent change', { timeout: 20000 });
    const versions = await (await owner.request.get(path + '/documents/' + documentId + '/revisions')).json();
    expect((await (await owner.request.get(path + '/documents/' + documentId + '/revisions/' + versions[0].revision)).json()).content)
      .toBe('Owner first change');

    await member.setOffline(true);
    await expect(third.getByText('You are offline.', { exact: false })).toBeVisible();
    await field(third).fill('Editor change after disconnect');
    await member.setOffline(false);
    await expect(third.getByText('Offline changes saved.')).toBeVisible();
    await first.bringToFront();
    await expect(field(first)).toHaveText('Editor change after disconnect', { timeout: 20000 });

    await field(first).fill('Rapid save one');
    await save(first);
    await expect(first.getByRole('status').filter({ hasText: 'Draft saved.' })).toHaveText('Draft saved.');
    await field(first).fill('Rapid save two');
    await save(first);
    await second.bringToFront();
    await expect(field(second)).toHaveText('Rapid save two', { timeout: 20000 });
  } finally {
    await owner.close();
    await member.close();
  }
});
