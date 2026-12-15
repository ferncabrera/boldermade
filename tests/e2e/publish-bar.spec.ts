import { expect, test, type Page } from '@playwright/test';

/**
 * The publish bar in the editor: whether the shop shows the latest save, and
 * if not, why. GitHub is not reachable from the tests, so the bar's question
 * (/api/admin/publish) is answered here; what the Worker answers from GitHub
 * is covered by tests/unit/publish.test.ts.
 *
 * The editor moves itself from localhost to 127.0.0.1 when it uses GitHub, so
 * that is where it is opened and signed in.
 */
const staging = process.env.NOINDEX === '1';
const branch = staging ? 'staging' : 'main';
/** The test server, as the editor addresses it. */
const host = (baseURL: string | undefined) => new URL(baseURL!.replace('//localhost', '//127.0.0.1')).origin;

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const answer = {
  state: 'failed',
  liveSince: ago(60),
  waitingSince: ago(5),
  problems: ['"alien ring" (content/products/alien-ring.mdoc): it is published but has no photo.'],
  technical: [],
  run: 'https://github.com/ferncabrera/boldermade/actions/runs/1/job/2',
  checks: true,
  alerts: true,
};

async function open(page: Page, baseURL: string | undefined, reply: object, signedIn = true) {
  const asked: string[] = [];
  if (signedIn) {
    await page.context().addCookies([{ name: 'keystatic-gh-access-token', value: 'e2e-not-a-token', url: host(baseURL) }]);
  }
  // The editor itself would ask GitHub for the signed-in account; it is offline here.
  await page.route('https://api.github.com/**', (route) => route.abort());
  await page.route('**/api/admin/publish?**', (route) => {
    asked.push(route.request().url());
    return route.fulfill({ json: reply });
  });
  await page.goto(`${host(baseURL)}/keystatic/branch/${branch}`);
  return asked;
}

const bar = (page: Page) => page.locator('[data-publish-bar]');

test('the bar’s question is refused to anyone not signed in to the editor', async ({ request }) => {
  const res = await request.get(`/api/admin/publish?branch=${branch}`);
  expect(res.status()).toBe(401);
  expect(res.headers()['cache-control']).toContain('no-store');
});

test('shows nothing to a visitor who is not signed in, whatever it is told', async ({ page, baseURL }) => {
  const asked = await open(page, baseURL, answer, false);
  await expect(page.getByRole('button', { name: /log in with github/i })).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(bar(page)).toHaveCount(0);
  expect(asked).toEqual([]);
});

test('says why the latest save is not on the shop, and links each piece to where it is fixed', async ({ page, baseURL }) => {
  const asked = await open(page, baseURL, answer);
  const card = bar(page);
  await expect(card).toContainText('Your latest save isn’t on the shop');
  await expect(card).toContainText('The shop is fine: customers still see it as it was');
  await expect(card).toContainText('it is published but has no photo.');
  await expect(card.getByRole('link', { name: 'alien ring', exact: true })).toHaveAttribute(
    'href',
    `/keystatic/branch/${branch}/collection/products/item/alien-ring`
  );
  await expect(card.getByRole('link', { name: 'Details for Fern' })).toHaveAttribute('href', answer.run);
  // It asks about this site's own branch.
  expect(new URL(asked[0]!).searchParams.get('branch')).toBe(branch);
});

test('folds away, and opens again', async ({ page, baseURL }) => {
  await open(page, baseURL, answer);
  await bar(page).getByRole('button', { name: 'Make this smaller' }).click();
  await expect(bar(page)).toHaveText('⚠ Not on the shop yet — 1 thing to fix');
  await bar(page).click();
  await expect(bar(page)).toContainText('To publish your changes, fix this:');
});

test('while publishing, and when it was not her doing', async ({ page, baseURL }) => {
  await open(page, baseURL, { ...answer, state: 'publishing', problems: [] });
  await expect(bar(page)).toHaveText(/^Publishing your latest save…/);

  const billing = 'The job was not started because recent account payments have failed.';
  await page.unroute('**/api/admin/publish?**');
  await page.route('**/api/admin/publish?**', (route) => route.fulfill({ json: { ...answer, problems: [], technical: [billing] } }));
  await page.reload();
  await expect(bar(page)).toContainText('not with anything you did');
  await expect(bar(page)).toContainText('Fern is emailed about it automatically.');
  await expect(bar(page)).toContainText(billing);
});

test('shows nothing when the shop is up to date', async ({ page, baseURL }) => {
  const asked = await open(page, baseURL, { ...answer, state: 'live', problems: [] });
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  await expect(bar(page)).toHaveCount(0);
});
