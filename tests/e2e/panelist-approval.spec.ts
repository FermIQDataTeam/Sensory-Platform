import { expect, test } from '@playwright/test';

// Browser contract test. Only the disposable Supabase suite creates real users.
test('panelist signup stays pending until the admin reviews it', async ({ page }) => {
  const application = { id: '22222222-2222-4222-8222-222222222222', name: 'Test Taster', email: 'panel@example.invalid' };
  const admin = { id: '33333333-3333-4333-8333-333333333333', name: 'Test Reviewer', email: 'review@example.invalid' };
  const org = { id: '11111111-1111-1111-1111-111111111111', slug: 'nfi', status: 'active' };
  let approved = false;
  let reviewing = false;
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/auth/v1/**', route => {
    if (!route.request().url().includes('/token')) return route.fulfill({ json: {} });
    const user = reviewing ? admin : application;
    return route.fulfill({ json: {
      access_token: 'local-fixture', token_type: 'bearer', expires_in: 3600, refresh_token: 'local-fixture',
      user: { ...user, user_metadata: reviewing ? {} : { account_type: 'panelist_application' } },
    } });
  });
  await page.route('**/rest/v1/**', route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname.endsWith('/profiles')) {
      if (req.method() === 'PATCH') {
        expect(reviewing).toBe(true);
        expect(url.searchParams.get('id')).toBe('eq.' + application.id);
        expect(url.searchParams.get('role')).toBe('eq.panelist');
        expect(url.searchParams.get('status')).toBe('eq.pending');
        expect(req.postDataJSON()).toEqual({ status: 'active' });
        approved = true;
        return route.fulfill({ json: [{ id: application.id }] });
      }
      if (url.searchParams.get('status') === 'eq.pending') {
        return route.fulfill({ json: approved ? [] : [application] });
      }
      return route.fulfill({ json: {
        ...(reviewing ? admin : application), role: reviewing ? 'admin' : 'panelist',
        status: reviewing || approved ? 'active' : 'pending', org_id: org.id,
        organization: reviewing || approved ? org : null,
      } });
    }
    if (url.pathname.endsWith('/get_public_workspace_config')) {
      return route.fulfill({ json: [{ workspace_name: 'New Food Innovation', allow_self_signup: false }] });
    }
    return route.fulfill({ json: [] });
  });
  async function login(email: string) {
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password', { exact: true }).fill('Example12345');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  }
  await page.goto('/panelist');
  await login(application.email);
  await expect(page.getByText(/waiting for admin approval/)).toBeVisible();
  await expect(page.getByText('Your task inbox')).toHaveCount(0);
  reviewing = true;
  await page.goto('/admin?tab=panelists');
  await login(admin.email);
  const queue = page.getByRole('region', { name: 'Panelist applications' });
  await expect(queue.getByText(application.email)).toBeVisible();
  await queue.getByRole('button', { name: 'Approve' }).click();
  await expect(queue.getByText(/can now sign in/)).toBeVisible();
  await expect(queue.getByText(application.email)).toHaveCount(0);
  expect(approved).toBe(true);
  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  reviewing = false;
  await page.goto('/panelist');
  await login(application.email);
  await expect(page).toHaveURL(/\/panelist\/profile$/);
  await expect(page.getByRole('heading', { name: 'Account details' })).toBeVisible();
  await expect(page.getByLabel('Create password')).toHaveCount(0);
  expect(errors).toEqual([]);
});
