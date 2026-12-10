import { expect, test } from '@playwright/test';

test('the home page shows data from the API', async ({ page }) => {
  const title = `e2e ${Date.now()}`;
  await page.goto('/');
  await page.getByLabel('New item').fill(title);
  await page.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByText(title)).toBeVisible();
  await page.reload();
  await expect(page.getByText(title)).toBeVisible();
});

test('a long title without spaces does not overflow a narrow screen', async ({ page }) => {
  const title = `${Date.now()}${'x'.repeat(180)}`;
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await page.getByLabel('New item').fill(title);
  await page.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByText(title)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test('a double click adds the item only once', async ({ page }) => {
  const title = `double ${Date.now()}`;
  await page.goto('/');
  await page.getByLabel('New item').fill(title);
  await page.getByRole('button', { name: 'Add' }).dblclick();
  await expect(page.getByText(title)).toHaveCount(1);
  await page.reload();
  await expect(page.getByText(title)).toHaveCount(1);
});
