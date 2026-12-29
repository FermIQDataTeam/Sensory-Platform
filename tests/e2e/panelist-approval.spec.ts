import { expect, test } from '@playwright/test';

// Browser contract test. Only the disposable Supabase suite creates real users.
for (const bulk of [true, false]) test('panelist signup stays pending until the admin reviews it ' + (bulk ? 'in a batch' : 'individually'), async ({ page }) => {
  const application = { id: '22222222-2222-4222-8222-222222222222', name: 'Test Taster', email: 'panel@example.invalid' };
  const admin = { id: '33333333-3333-4333-8333-333333333333', name: 'Test Reviewer', email: 'review@example.invalid' };
  const org = { id: '11111111-1111-1111-1111-111111111111', slug: 'nfi', status: 'active' };
  let profileComplete = false;
  const sample = {
    id: '44444444-4444-4444-8444-444444444444', name: 'Synthetic test product', category: 'Test',
    status: 'active', survey_sections: ['hedonic'], blinded: true, blind_code: '739',
    assigned_panelist_ids: [application.id], created_at: new Date().toISOString(),
  };
  const submissions: { user_id: string; product_id: string; hedonic_scores: Record<string, number> }[] = [];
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
    if (url.pathname.endsWith('/products')) {
      return route.fulfill({ json: profileComplete && !reviewing ? [sample] : [] });
    }
    if (url.pathname.endsWith('/responses')) {
      if (req.method() === 'POST') submissions.push(...req.postDataJSON());
      return route.fulfill({ json: submissions });
    }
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
        ...(profileComplete ? {
          consent_accepted_at: sample.created_at, eligibility_completed_at: sample.created_at, profile_completed_at: sample.created_at,
        } : {}),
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
  await expect(page.getByText('Your tasting inbox')).toHaveCount(0);
  reviewing = true;
  await page.goto('/admin?tab=panelists');
  await login(admin.email);
  const queue = page.getByRole('region', { name: 'Panelist applications' });
  await expect(queue.getByText(application.email)).toBeVisible();
  await expect(queue.getByLabel('Share this signup link')).toHaveValue(new URL('/?signup=panelist', page.url()).href);
  await expect(queue.getByRole('button', { name: 'Copy link' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (bulk) {
    await queue.getByRole('checkbox',{name:'Select all pending applications'}).check();
    await queue.getByRole('button',{name:'Approve selected (1)'}).click();
    expect(approved).toBe(false);
    await queue.getByRole('button',{name:'Confirm approval'}).click();
  } else {
    await queue.getByRole('button', { name: 'Approve', exact: true }).click();
  }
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
  // Simulate the separate consent, eligibility and assignment steps. Never
  // manufacture participant declarations or responses on a shared service.
  profileComplete = true;
  await page.goto('/panelist');
  await expect(page.getByText(/739/).first()).toBeVisible();
  await expect(page.getByText(sample.name)).toHaveCount(0);
  await page.getByRole('link', { name: 'Open tasting' }).click();
  await page.getByRole('button', { name: 'Continue to sample' }).click();
  await page.getByRole('button', { name: 'Start rating' }).click();
  for (let i = 0; i < 5; i++) {
    await page.getByRole('button', { name: '9 Like extremely' }).click();
    await page.getByRole('button', { name: i === 4 ? 'Review answers' : 'Continue', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Submit questionnaire' }).click();
  await expect(page.getByText('Response submitted', { exact: true })).toBeVisible();
  expect(submissions).toHaveLength(1);
  expect(submissions[0]).toMatchObject({ user_id: application.id, product_id: sample.id });
  const values = Object.values(submissions[0].hedonic_scores);
  expect(values.length).toBeGreaterThan(0);
  expect(values.every(score => score === 9)).toBe(true);
  expect(errors).toEqual([]);
});
