import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const widths = [320, 375, 390, 768, 1024, 1440, 1920, 2560];
const rules = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const axeWidths = [320, 768, 1440, 2560];
const backgrounds = { light: 'rgb(249, 248, 255)', dark: 'rgb(19, 18, 32)' };

async function assertAxe(page) {
  const result = await new AxeBuilder({ page }).withTags(rules).analyze();
  expect(result.violations).toEqual([]);
}

async function assertTargets(page) {
  expect(await page.locator('a[href], button, input, select').evaluateAll((nodes) =>
    nodes.filter((node) => {
      const { width, height } = node.getBoundingClientRect();
      return width > 0 && height > 0 && (width < 44 || height < 44);
    }).map((node) => node.outerHTML),
  )).toEqual([]);
}

for (const width of widths) {
  for (const colorScheme of ['light', 'dark']) {
    test(`dashboard fits ${width}px in ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width < 768 ? 800 : 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto('/?demo=1');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Welcome back, Elena');
      await expect(page.getByText('Demo workspace · Synthetic data only')).toBeVisible();
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await expect(page.getByRole('navigation', {
        name: width < 1024 ? 'Quick navigation' : 'Workspace navigation',
      })).toBeVisible();
      await expect(page.locator('body')).toHaveCSS('background-color', backgrounds[colorScheme]);
      await assertTargets(page);
      if (axeWidths.includes(width)) await assertAxe(page);
    });
  }
}

test('search, filter, empty state and keyboard preview', async ({ page }) => {
  await page.goto('/#documents');
  const search = page.getByRole('searchbox', { name: 'Search sample documents' });
  await search.fill('apex');
  await expect(page.getByRole('status')).toHaveText('3 documents');
  await page.getByLabel('Status', { exact: true }).selectOption('Verified');
  await expect(page.getByRole('status')).toHaveText('1 document');
  const preview = page.getByRole('button', { name: 'Preview Apex Performance Audit' });
  await preview.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Apex Performance Audit' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Close dialog' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBeTruthy();
  const result = await new AxeBuilder({ page }).withTags(rules).analyze();
  expect(result.violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(preview).toBeFocused();
  await search.fill('not a sample document');
  await expect(page.getByRole('heading', { name: 'No matching documents' })).toBeVisible();
});

test('mobile keyboard navigation, route focus and history', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/?demo=1');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  const menu = page.getByRole('button', { name: 'Open navigation' });
  await menu.focus();
  await page.keyboard.press('Enter');
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await page.keyboard.press('Enter');
  await drawer.getByRole('link', { name: 'Create Document' }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Sign in to create your own' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Welcome back, Elena' })).toBeVisible();
});

test('explicit theme persists and System responds live', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.goto('/#settings');
  const theme = page.getByLabel('Theme', { exact: true });
  const root = page.locator('html');
  await expect(theme).toHaveValue('system');
  await expect(page.locator('body')).toHaveCSS('background-color', backgrounds.dark);
  await theme.selectOption('light');
  await expect(root).toHaveCSS('color-scheme', 'light');
  await expect(page.getByRole('status')).toHaveText('Light theme saved for this browser.');
  await page.reload();
  await expect(theme).toHaveValue('light');
  await theme.selectOption('dark');
  await expect(root).toHaveCSS('color-scheme', 'dark');
  const result = await new AxeBuilder({ page }).withTags(rules).analyze();
  expect(result.violations).toEqual([]);
  await theme.selectOption('system');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('body')).toHaveCSS('background-color', backgrounds.light);
});

test('loading feedback and recovery if the app chunk fails', async ({ page }) => {
  await page.route('**/assets/App-*.js', async (route) => {
    await expect(page.getByRole('status')).toContainText('Loading workspace');
    await route.abort();
  });
  await page.goto('/?demo=1', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('alert')).toContainText("The workspace couldn't load");
  await page.unroute('**/assets/App-*.js');
  await page.getByRole('button', { name: 'Reload workspace' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back, Elena' })).toBeVisible();
});

for (const colorScheme of ['light', 'dark']) {
  test(`saved ${colorScheme} applies before the app loads`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: colorScheme === 'light' ? 'dark' : 'light' });
    await page.addInitScript((choice) => localStorage.setItem('workspace.appearance.v1', choice), colorScheme);
    await page.route('**/assets/App-*.js', async (route) => {
      await expect(page.getByRole('status')).toHaveText('Loading workspace…');
      await expect(page.locator('body')).toHaveCSS('background-color', backgrounds[colorScheme]);
      await route.continue();
    });
    await page.goto('/?demo=1', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test(`narrow drawer, document browser and appearance work in ${colorScheme}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 360 });
    await page.emulateMedia({ colorScheme });
    await page.goto('/?demo=1');
    const menu = page.getByRole('button', { name: 'Open navigation' });
    await menu.focus();
    await expect(menu).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await assertAxe(page);
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();

    await page.getByRole('link', { name: 'Browse sample documents' }).click();
    const docSearch = page.getByRole('searchbox', { name: 'Search sample documents' });
    await docSearch.focus();
    await expect(docSearch).toBeFocused();
    const preview = page.getByRole('button', { name: 'Preview Q4 Paid Media Optimization' });
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(preview).toBeFocused();
    await expect.poll(async () => {
      const target = await preview.boundingBox();
      const dock = await page.getByRole('navigation', { name: 'Quick navigation' }).boundingBox();
      return target.y + target.height - dock.y;
    }).toBeLessThanOrEqual(0);
    for (const route of ['documents', 'settings']) {
      await page.goto('/#' + route);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(route === 'documents' ? 'All Documents' : 'Appearance');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
      await assertTargets(page);
      await assertAxe(page);
    }
  });
}

test('browser Back closes a preview and focuses the destination', async ({ page }) => {
  await page.goto('/?demo=1');
  await page.getByRole('link', { name: 'Browse sample documents' }).click();
  await page.getByRole('button', { name: 'Preview Q4 Paid Media Optimization' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Welcome back, Elena');
});

test('desktop resize restores focus when the mobile menu opener disappears', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/?demo=1');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('main')).toBeFocused();
});

test('invalid checkout link displays recovery without initializing Paddle', async ({ page }) => {
  await page.goto('/?_ptxn=invalid');
  await expect(page.getByRole('heading', { name: 'Continue to Paddle Checkout' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText('This checkout link is invalid.');
  await expect(page.getByRole('link', { name: 'Back to the workspace' })).toBeVisible();
});

for (const width of [360, 768, 1440]) {
  for (const colorScheme of ['light', 'dark']) {
    test(`public pages fit ${width}px in ${colorScheme}`, async ({ page }) => {
      test.setTimeout(90000);
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ colorScheme });
      for (const [route, heading] of [
        ['/?site=product', 'Stop writing SOPs'],
        ['/pricing', 'Invest in Confidence'],
        ['/policies', 'Workspace policies'],
        ['/help', 'ScribeOps help'],
        ['/contact', 'Contact support'],
      ]) {
        await page.goto(route);
        await expect(page.getByRole('heading', { level: 1 })).toContainText(heading);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        await assertAxe(page);
      }
    });
  }
}

test('global workspace search opens sample results with the keyboard', async ({ page }) => {
  await page.goto('/?demo=1');
  const search = page.getByRole('searchbox', { name: 'Search documents, templates, help' });
  await expect(search).toBeVisible();
  await page.keyboard.press('/');
  await expect(search).toBeFocused();
  await search.fill('Apex Performance Audit');
  await expect(page.locator('[data-search-item]').filter({ hasText: 'Apex Performance Audit' })).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Apex Performance Audit' })).toBeVisible();
});
