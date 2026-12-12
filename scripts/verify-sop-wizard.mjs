/* global document, window */
import { chromium } from '@playwright/test';

const BASE_URL = 'http://localhost:3000';

async function run() {
  console.log('🚀 Starting SOP Wizard automated verification...');
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1456, height: 900 } });
  const page = await context.newPage();

  const consoleErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    consoleErrors.push(err.message);
  });

  const results = {
    screen1PromptBoxAndGrow: false,
    screen1SingleTemplateSelection: false,
    screen1BackAndRefreshPreserved: false,
    screen2Navigation: false,
    screen3PromptStepComposition: false,
    screen3StepTextareaWrappingAndGrow: false,
    screen4SuccessTransitionWithAiOn: false,
    screen4FormattedPreviewAndControls: false,
    screen4RefreshPersistence: false,
    forcedFailureRecovery: false,
    aiDisabledNoticeAndLocalTemplates: false,
    responsive1456px: false,
    responsive1024px: false,
    responsive375px: false,
    noUnexpectedConsoleErrors: false,
  };

  try {
    // 1. Sign in via real workspace entry
    console.log('Signing in at /?workspace=1...');
    await page.goto(`${BASE_URL}/?workspace=1`);
    await page.waitForLoadState('networkidle');

    const emailField = page.locator('input[type="email"]').first();
    if (await emailField.isVisible({ timeout: 5000 }).catch(() => false)) {
      await emailField.fill('admin@scribeops.test');
      const passField = page.locator('input[type="password"]').first();
      await passField.fill('SecurePassword123!');
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await page.waitForSelector('.app-shell', { timeout: 10000 });
    }

    // Start a fresh SOP via Create Document UI
    console.log('Navigating to #create to start SOP wizard...');
    await page.goto(`${BASE_URL}/?workspace=1#create`);
    await page.waitForTimeout(800);

    // If a document was already open, close it first or create a fresh one via UI
    const returnLink = page.locator('a:has-text("Return to")');
    if (await returnLink.isVisible().catch(() => false)) {
      await returnLink.click();
      await page.waitForTimeout(500);
      const exitBtn = page.locator('button[aria-label="Exit wizard"], button:has-text("Close document")').first();
      if (await exitBtn.isVisible().catch(() => false)) {
        await exitBtn.click();
        await page.waitForTimeout(500);
      }
      await page.goto(`${BASE_URL}/?workspace=1#create`);
      await page.waitForTimeout(800);
    }

    const startSopBtn = page.getByRole('button', { name: 'Start SOP wizard' });
    if (await startSopBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await startSopBtn.click();
    } else {
      // Fallback: create via API and set wizard sessionStorage flag
      const wsRes = await page.request.get(`${BASE_URL}/api/workspaces`);
      const { workspaces } = await wsRes.json();
      const ws = workspaces[0];
      const docRes = await page.request.post(`${BASE_URL}/api/workspaces/${ws.id}/documents`, {
        data: { kind: 'sop', title: 'Untitled SOP' },
      });
      const doc = await docRes.json();
      await page.evaluate(
        ({ wsId, docId }) => sessionStorage.setItem(`scribeops.wizard:${wsId}:${docId}`, '1'),
        { wsId: ws.id, docId: doc.id },
      );
      await page.goto(`${BASE_URL}/?workspace=1#documents/${doc.id}`);
    }

    await page.waitForSelector('.sop-wizard-shell', { timeout: 10000 });

    // TEST 1: SCREEN 1 PROMPT BOX, AUTO-GROW, AND SINGLE TEMPLATE SELECTION
    console.log('Testing Screen 1...');
    const templateChips = page.locator('.sop-template-row .quick-tap-chip');
    const chipCount = await templateChips.count();
    if (chipCount >= 2) {
      await templateChips.nth(0).click();
      await page.waitForTimeout(150);
      await templateChips.nth(1).click();
      await page.waitForTimeout(150);
      const activeCount = await page.locator('.sop-template-row .quick-tap-chip--active').count();
      const firstActive = await templateChips.nth(0).evaluate((el) => el.classList.contains('quick-tap-chip--active'));
      const secondActive = await templateChips.nth(1).evaluate((el) => el.classList.contains('quick-tap-chip--active'));
      console.log('Active chips count:', activeCount, 'firstActive:', firstActive, 'secondActive:', secondActive);
      if (activeCount === 1 && !firstActive && secondActive) {
        results.screen1SingleTemplateSelection = true;
      }
    }

    const processInput = page.locator('input[placeholder*="Weekly client onboarding"]');
    await processInput.fill('Marketing Client Onboarding');

    const promptTextarea = page.locator('.sop-prompt-textarea');
    await promptTextarea.waitFor({ state: 'visible', timeout: 5000 });
    const placeholder = await promptTextarea.getAttribute('placeholder');
    const initialPromptHeight = await promptTextarea.evaluate((el) => el.offsetHeight);

    const longPrompt =
      'We onboard marketing clients. Include a contract check, access setup and a kickoff call.\nLine 2: Verify NDA and billing.\nLine 3: Provision CRM access.\nLine 4: Share creative assets.\nLine 5: Schedule weekly syncs.';
    await promptTextarea.fill(longPrompt);
    await page.waitForTimeout(200);
    const grownPromptHeight = await promptTextarea.evaluate((el) => el.offsetHeight);
    console.log('Prompt placeholder:', placeholder);
    console.log('Prompt height initial -> grown:', initialPromptHeight, '->', grownPromptHeight);

    if (
      placeholder === 'e.g. We onboard marketing clients. Include a contract check, access setup and a kickoff call.' &&
      grownPromptHeight > initialPromptHeight
    ) {
      results.screen1PromptBoxAndGrow = true;
    }

    // Wait for auto-save, then test Next -> Back -> Refresh preservation
    await page.waitForTimeout(1100);
    await page.locator('.sop-wizard-footer-right button:has-text("Next")').click();
    await page.waitForTimeout(500);

    const screen2Heading = await page.locator('.sop-wizard-title').textContent();
    console.log('Screen 2 heading:', screen2Heading);
    if (screen2Heading?.includes('Department and role')) {
      results.screen2Navigation = true;
    }

    // Go Back to Screen 1 and reload to verify prompt persistence
    await page.locator('.sop-wizard-footer-left button:has-text("Back")').click();
    await page.waitForTimeout(600);
    const promptAfterBack = await page.locator('.sop-prompt-textarea').inputValue();
    await page.reload();
    await page.waitForSelector('.sop-wizard-shell', { timeout: 10000 });
    const promptAfterRefresh = await page.locator('.sop-prompt-textarea').inputValue();
    console.log('Prompt preserved on Back:', promptAfterBack === longPrompt, 'Refresh:', promptAfterRefresh === longPrompt);
    if (promptAfterBack === longPrompt && promptAfterRefresh === longPrompt) {
      results.screen1BackAndRefreshPreserved = true;
    }

    // Re-set a concise prompt to test step composition cleanly
    const promptText = 'We onboard marketing clients. Include a contract check, access setup and a kickoff call.';
    await page.locator('.sop-prompt-textarea').fill(promptText);
    await page.waitForTimeout(300);

    // Advance Screen 1 -> Screen 2
    await page.locator('.sop-wizard-footer-right button:has-text("Next")').click();
    await page.waitForTimeout(500);

    // Select Department & Role tags
    await page.locator('.quick-tap-chip:has-text("Client Success")').first().click();
    await page.locator('.quick-tap-chip:has-text("Team Leads")').first().click();

    // Advance Screen 2 -> Screen 3
    await page.locator('.sop-wizard-footer-right button:has-text("Next")').click();
    await page.waitForTimeout(600);

    // TEST 3: STEP COMPOSITION FROM PROMPT & TEXTAREA WRAPPING / AUTO-GROW
    const stepTextareas = page.locator('.sop-step-textarea');
    const stepCount = await stepTextareas.count();
    const composedSteps = [];
    for (let i = 0; i < stepCount; i++) {
      composedSteps.push(await stepTextareas.nth(i).inputValue());
    }
    console.log('Composed steps on Screen 3:', composedSteps);
    const joinedSteps = composedSteps.join(' ').toLowerCase();
    if (joinedSteps.includes('contract check') && joinedSteps.includes('access setup') && joinedSteps.includes('kickoff call')) {
      results.screen3PromptStepComposition = true;
    }

    const beforeStepHeight = await stepTextareas.nth(0).evaluate((el) => el.offsetHeight);
    const longStep =
      'Review the signed contract and statement of work with the account executive, verify all compliance and legal clauses, confirm retainer billing terms, and record approval in the CRM before provisioning client workspaces.';
    await stepTextareas.nth(0).fill(longStep);
    await page.waitForTimeout(200);
    const afterStepHeight = await stepTextareas.nth(0).evaluate((el) => el.offsetHeight);
    console.log('Step 1 textarea height:', beforeStepHeight, '->', afterStepHeight);
    if (afterStepHeight > beforeStepHeight && afterStepHeight >= 60) {
      results.screen3StepTextareaWrappingAndGrow = true;
    }

    // TEST 4: CREATE SOP WITH AI ON -> SCREEN 4
    // Intercept GET & POST /drafting to simulate AI enabled returning rich Markdown
    await page.route('**/api/workspaces/*/drafting', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ai: true, allowGemini: true, providerAvailable: true }),
        });
      } else if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            source: 'gemini',
            content:
              '# Marketing Client Onboarding\n\n**Department:** Client Success  \n**Role:** Team Leads\n\n## 1. Purpose\nStandardize marketing client onboarding with verified contracts, workspace access, and kickoff alignment.\n\n## 2. Step-by-step\n1. Contract check and legal verification\n2. Access setup and permission audit\n3. Kickoff call with client stakeholders\n4. Conduct final quality review and sign-off with Team Leads.\n',
          }),
        });
      } else {
        await route.continue();
      }
    });

    // Reload Screen 3 so component picks up ai: true from mocked GET /drafting
    await page.waitForTimeout(1000);
    await page.reload();
    await page.waitForSelector('.sop-wizard-shell', { timeout: 10000 });

    console.log('Clicking Create SOP (AI ON)...');
    await page.locator('.sop-wizard-footer-right button:has-text("Create SOP")').click();

    await page.waitForSelector('.sop-step3-page', { timeout: 15000 });
    results.screen4SuccessTransitionWithAiOn = true;

    const previewVisible = await page.locator('.sop-step3-article').isVisible();
    const previewTabVisible = await page.locator('.segmented-tab:has-text("Preview")').isVisible();
    const editTabVisible = await page.locator('.segmented-tab:has-text("Edit")').isVisible();
    const aiBarVisible = await page.locator('.sop-step3-ai-dock').isVisible();
    const saveDraftVisible = await page.locator('.sop-step3-desktop-save').isVisible();
    const primaryActionVisible = await page
      .locator('.sop-step3-topbar-right button:has-text("Approve"), .sop-step3-topbar-right button:has-text("Send for review")')
      .first()
      .isVisible();
    const articleHtml = await page.locator('.sop-step3-article').innerHTML();
    const hasFormattedHeading = /<h[12][^>]*>/.test(articleHtml) && !articleHtml.includes('## 1. Purpose');
    console.log(
      'Screen 4 checks:',
      { previewVisible, previewTabVisible, editTabVisible, aiBarVisible, saveDraftVisible, primaryActionVisible, hasFormattedHeading },
    );

    if (
      previewVisible &&
      previewTabVisible &&
      editTabVisible &&
      aiBarVisible &&
      saveDraftVisible &&
      primaryActionVisible &&
      hasFormattedHeading
    ) {
      results.screen4FormattedPreviewAndControls = true;
    }

    // TEST 5: REFRESH ON SCREEN 4 KEEPS CREATED SOP
    console.log('Refreshing on Screen 4...');
    await page.reload();
    await page.waitForSelector('.sop-step3-page', { timeout: 10000 });
    const articleTextAfterReload = await page.locator('.sop-step3-article').textContent();
    if (articleTextAfterReload?.includes('Marketing Client Onboarding')) {
      results.screen4RefreshPersistence = true;
    }

    // TEST 6: FORCED FAILURE WITH "TRY AGAIN" & INPUT PRESERVATION
    console.log('Testing forced failure on Create SOP...');
    await page.locator('.sop-step3-back-btn').click();
    await page.waitForSelector('.sop-wizard-shell', { timeout: 10000 });

    await page.unroute('**/api/workspaces/*/drafting');
    await page.route('**/api/workspaces/*/drafting', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ai: true, allowGemini: true, providerAvailable: true }),
        });
      } else if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 502,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Gemini could not produce a valid draft. Try again or edit manually.' }),
        });
      } else {
        await route.continue();
      }
    });

    await page.locator('.sop-wizard-footer-right button:has-text("Create SOP")').click();
    await page.waitForSelector('.sop-wizard-error', { timeout: 10000 });
    const errorBannerText = await page.locator('.sop-wizard-error').textContent();
    const tryAgainVisible = await page.locator('.sop-wizard-error button:has-text("Try again")').isVisible();
    const preservedStepsCount = await page.locator('.sop-step-textarea').count();
    console.log('Forced failure text:', errorBannerText, 'Try again:', tryAgainVisible, 'Steps kept:', preservedStepsCount);
    if (errorBannerText?.includes('Gemini could not produce a valid draft') && tryAgainVisible && preservedStepsCount >= 3) {
      results.forcedFailureRecovery = true;
    }

    // TEST 7: AI DRAFTING OFF NOTICE & LOCAL TEMPLATES
    console.log('Testing AI drafting OFF...');
    await page.unroute('**/api/workspaces/*/drafting');
    await page.route('**/api/workspaces/*/drafting', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ai: false, allowGemini: false, providerAvailable: false }),
        });
      } else {
        await route.continue();
      }
    });

    // Navigate back to Screen 1 & reload so allowGemini = false
    await page.locator('.sop-wizard-footer-left button:has-text("Back")').click();
    await page.waitForTimeout(400);
    await page.locator('.sop-wizard-footer-left button:has-text("Back")').click();
    await page.waitForTimeout(400);
    await page.reload();
    await page.waitForSelector('.sop-wizard-shell', { timeout: 10000 });

    const aiOffBanner = await page.locator('text=/prompt won\'t be used/i').first().isVisible();
    await page.locator('.sop-wizard-footer-right button:has-text("Next")').click();
    await page.waitForTimeout(400);
    await page.locator('.sop-wizard-footer-right button:has-text("Next")').click();
    await page.waitForTimeout(400);
    await page.locator('button:has-text("Re-compose")').click();
    await page.waitForTimeout(300);

    const localStep1 = await page.locator('.sop-step-textarea').nth(0).inputValue();
    console.log('AI OFF banner visible:', aiOffBanner, 'Local template step 1:', localStep1);
    if (aiOffBanner && !localStep1.toLowerCase().includes('contract check')) {
      results.aiDisabledNoticeAndLocalTemplates = true;
    }

    // TEST 8: RESPONSIVE VIEWPORTS (1456px, 1024px, 375px)
    console.log('Checking responsive widths...');
    await page.locator('.sop-wizard-footer-left button:has-text("Back")').click();
    await page.waitForTimeout(300);
    await page.locator('.sop-wizard-footer-left button:has-text("Back")').click();
    await page.waitForTimeout(300);

    for (const [key, width, height] of [
      ['responsive1456px', 1456, 900],
      ['responsive1024px', 1024, 768],
      ['responsive375px', 375, 667],
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(300);
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        wizardWidth: document.querySelector('.sop-wizard-shell')?.getBoundingClientRect().width ?? 0,
      }));
      console.log(`Viewport ${width}px:`, metrics);
      if (metrics.scrollWidth <= metrics.innerWidth) {
        results[key] = true;
      }
    }

    // Filter out expected 502 error from our forced-failure test if logged by browser
    const realConsoleErrors = consoleErrors.filter(
      (msg) => !msg.includes('502') && !msg.includes('WebSocket') && !msg.includes('401'),
    );
    console.log('Console errors (excluding forced 502 / initial 401):', realConsoleErrors);
    results.noUnexpectedConsoleErrors = realConsoleErrors.length === 0;
  } catch (err) {
    console.error('❌ Test encountered error:', err);
  } finally {
    await browser.close();
  }

  console.log('\n================ TEST SUMMARY ================');
  console.log(JSON.stringify(results, null, 2));
  console.log('==============================================');

  const allPassed = Object.values(results).every(Boolean);
  if (!allPassed) {
    process.exitCode = 1;
  }
}

run();
