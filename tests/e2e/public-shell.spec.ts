import { expect, test } from '@playwright/test';

// Match only the local placeholder domain. Real workspace checks use live branding.
test.beforeEach(async ({ page }) => {
  await page.route('https://fixture.invalid/rest/v1/rpc/get_public_workspace_config', route => {
    const tenant = route.request().postDataJSON()?.org_slug;
    return route.fulfill({ json: [tenant === 'fermiq'
      ? { workspace_name: 'FermIQ Food', logo_url: '/fermiq-food-logo.png', primary_color: '#0e3a5f' }
      : { workspace_name: 'New Food Innovation', allow_self_signup: true }] });
  });
});

test('sign-in shell is usable without application errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));

  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await expect(page).toHaveTitle('Sign in | Sensory Platform');
  await expect(page.locator('link[rel=icon]')).toHaveAttribute('href', '/new_foodinnovation_ltd_logo.jpg');
  await expect(page.getByLabel('Email address')).toBeVisible();
  await expect(page.getByLabel('Password')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  await expect(page.getByRole('link', { name: 'Privacy' })).toBeVisible();
  await expect(page.locator('.tenant-auth-shell')).toHaveCSS('background-color', 'rgb(17, 17, 17)');
  expect(errors).toEqual([]);
});

test('FermIQ preview applies tenant identity without application errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));

  const tenantPreviewUrl = process.env.E2E_BASE_URL
    ? `${process.env.E2E_BASE_URL}/?tenant=fermiq`
    : 'http://fermiq.localhost:4173';
  await page.goto(tenantPreviewUrl);

  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await expect(page.getByText('Open your FermIQ Food workspace')).toBeVisible();
  await expect(page.getByRole('img', { name: 'FermIQ Food' }).first()).toBeVisible();
  await expect(page.locator('.tenant-auth-shell')).toHaveCSS('background-color', 'rgb(14, 58, 95)');
  expect(errors).toEqual([]);
});

test('bare-localhost tenant hints redirect to the canonical local tenant host', async ({ page }) => {
  test.skip(Boolean(process.env.E2E_BASE_URL), 'Canonical localhost redirects apply only to local development.');

  await page.goto('http://localhost:4173/?tenant=fermiq');

  await expect(page).toHaveURL('http://fermiq.localhost:4173/');
  await expect(page.getByText('Open your FermIQ Food workspace')).toBeVisible();
});

test('tenant sign-in fails safely when verified branding cannot load', async ({ page }) => {
  await page.route('**/rest/v1/rpc/get_public_workspace_config', async route => {
    await route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'Public workspace configuration is temporarily unavailable.' }),
    });
  });
  const tenantPreviewUrl = process.env.E2E_BASE_URL
    ? `${process.env.E2E_BASE_URL}/?tenant=fermiq`
    : 'http://fermiq.localhost:4173';

  await page.goto(tenantPreviewUrl);

  await expect(page.getByRole('heading', { name: 'Workspace sign-in is temporarily unavailable' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeEnabled();
  await expect(page.getByText('To avoid showing the wrong company identity')).toBeVisible();
  await expect(page.getByText('Open your NFI workspace')).toHaveCount(0);
});

test('mobile sign-in prioritizes the form without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');

  const kicker = page.getByText('Workspace sign-in');
  const signIn = page.getByRole('button', { name: 'Sign in' });
  await expect(kicker).toBeVisible();
  await expect(signIn).toBeVisible();
  const kickerBox = await kicker.boundingBox();
  const signInBox = await signIn.boundingBox();
  expect(kickerBox?.y).toBeLessThan(220);
  expect(kickerBox?.y).toBeGreaterThan(100);
  expect((signInBox?.y ?? 844) + (signInBox?.height ?? 0)).toBeLessThan(844);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('public legal routes remain available without authentication', async ({ page }) => {
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { name: 'Privacy Policy' })).toBeVisible();

  await page.goto('/terms');
  await expect(page.getByRole('heading', { name: 'Terms of Use' })).toBeVisible();

  await page.goto('/panelist-consent');
  await expect(page.getByRole('heading', { name: 'Panelist Consent' })).toBeVisible();
});

test('protected routes redirect to sign-in when unauthenticated', async ({ page }) => {
  await page.goto('/survey-analysis');
  // ProtectedRoute sends unauthenticated users back to the sign-in shell.
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();

  await page.goto('/decision');
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});

test('unknown routes fall back to the sign-in shell when unauthenticated', async ({ page }) => {
  // The SPA rewrite serves index.html for any path; the App-level auth gate then
  // shows sign-in for unauthenticated users rather than blanking or erroring.
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));

  await page.goto('/this-route-does-not-exist');
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('panelists can open box signup without requesting company access', async ({ page }) => {
  // All writes intercepted. No account, real pass or email is used.
  let attempts = 0;
  await page.route('**/rest/v1/rpc/get_public_workspace_config', route =>
    route.fulfill({ json: [{workspace_name: 'Test kitchen', allow_self_signup: false}] }));
  await page.route('**/rest/v1/rpc/get_panelist_kit_by_manual_code', route =>
    route.fulfill({ json: [{kit_code:'KIT-001', org_id:'test-org', product_name:'Coded tasting',
      assigned_product_count:4, calculated_status:'generated', sample_code:'123'}] }));
  await page.route('**/auth/v1/signup**', route => {
    attempts++;
    return route.fulfill({json: {id:'test-account',email:'taste@example.invalid'}});
  });
  await page.goto('/');
  await expect(page.getByText('Request company workspace access')).toHaveCount(0);
  await page.getByRole('link', { name: 'enter your box code' }).click();
  await page.getByLabel('Box code').fill('NFI-8F2K1A3B');
  await page.getByRole('button',{name:'Find my box'}).click();
  await expect(page.getByRole('heading',{name:'Create your panelist account'})).toBeVisible();
  const submit = page.getByRole('button',{name:'Create panelist account'});
  await expect(submit).toBeDisabled();
  await page.getByLabel('Full name').fill('Test Taster');
  await page.getByLabel('Email',{exact:true}).fill('taste@example.invalid');
  await page.getByLabel('Password',{exact:true}).fill('lowercase');
  await page.getByRole('checkbox').check();
  await submit.click();
  await expect(page.getByText(/Password must include at least one uppercase/)).toBeVisible();
  expect(attempts).toBe(0);
  await page.getByLabel('Password',{exact:true}).fill('Example12345');
  await submit.click();
  await expect(page.getByText(/Check your email to confirm/)).toBeVisible();
  expect(attempts).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('a panelist can apply with a personal email without a kit or company domain', async ({ page }) => {
  await page.route('**/rest/v1/rpc/get_public_workspace_config', route =>
    route.fulfill({ json: [{ workspace_name: 'New Food Innovation', allow_self_signup: false }] }));
  const applications: Record<string, unknown>[] = [];
  await page.route('**/auth/v1/signup**', route => {
    applications.push(route.request().postDataJSON().data);
    return route.fulfill({ json: { id: 'applicant', email: 'test@example.invalid' } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign up as a panelist' }).click();
  await expect(page.getByText(/No invitation or box code needed/)).toBeVisible();
  const submit = page.getByRole('button', { name: 'Submit application' });
  await expect(submit).toBeDisabled();
  await page.getByLabel('Full Name').fill('  Test Taster  ');
  await page.getByLabel('Email', { exact: true }).fill('test@example.invalid');
  await page.getByLabel('Password', { exact: true }).fill('Example12345');
  await page.getByRole('checkbox').check();
  await submit.click();
  await expect(page.getByText(/Once an admin approves/)).toBeVisible();
  expect(applications).toHaveLength(1);
  expect(applications[0]).toMatchObject({ name: 'Test Taster', account_type: 'panelist_application' });
  expect(applications[0]).not.toHaveProperty('org_id');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByLabel('Email address')).toBeVisible();
  await page.goto('/?signup=panelist');
  await expect(submit).toBeVisible();
  await expect(page).toHaveTitle('Panelist signup | Sensory Platform');
  await page.getByRole('button', { name: 'Back to sign in' }).click();
  await expect(page).not.toHaveURL(/signup=panelist/);
});
