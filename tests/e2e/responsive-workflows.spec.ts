import { expect, test, type Page } from '@playwright/test';

// Intercept Auth and PostgREST. No accounts, studies or responses are written.
const sampleId = '66666666-6666-4666-8666-666666666666';
const triangleId = '77777777-7777-4777-8777-777777777777';

async function openAs(page: Page, role: 'admin' | 'panelist', path: string) {
  const user = { id: '22222222-2222-4222-8222-222222222222', email: 'test@example.invalid', name: 'Test User' };
  const organization = { id: '11111111-1111-1111-1111-111111111111', slug: 'nfi', status: 'active' };
  const date = '2026-08-01T12:00:00Z';
  const sample = {
    id: sampleId, name: 'Test product', category: 'Cheese', status: 'active', survey_sections: ['hedonic'],
    blinded: true, blind_code: '709', assigned_panelist_ids: [user.id], created_at: date,
  };
  const triangle = { ...sample, id: triangleId, is_multi_sample: true, blind_code: '314',
    samples: ['208', '916', '740'].map((code, i) => ({ code, label: i === 2 ? 'B' : 'A' })) };
  await page.route('**/auth/v1/**', route => route.fulfill({ json: {
    access_token: 'fixture', token_type: 'bearer', expires_in: 3600, refresh_token: 'fixture', user,
  } }));
  await page.route('**/rest/v1/**', route => {
    const url = new URL(route.request().url());
    const fixtures: Record<string, unknown> = {
      get_public_workspace_config: [{ workspace_name: 'New Food Innovation', allow_self_signup: true }],
      profiles: url.searchParams.has('id') ? { ...user, organization, org_id: organization.id, role,
        status: 'active', consent_accepted_at: date, profile_completed_at: date, eligibility_completed_at: date } : [],
      list_panelist_directory: [{ ...user, status: 'active', panelist_id: 'NFI-021', completed_count: 1 }],
      products: [sample, triangle].filter(p => !url.searchParams.has('id') || url.searchParams.get('id') === 'eq.' + p.id),
      is_platform_operator: true,
    };
    return route.fulfill({ json: fixtures[url.pathname.split('/').pop()!] ?? [] });
  });
  await page.goto(path);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill('TestOnly123');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

async function fits(page: Page, width: number) {
  await page.setViewportSize({ width, height: 844 });
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
}

test('triangle actions and all sample codes fit a small phone', async ({ page }) => {
  await openAs(page, 'panelist', '/multi-sample-info/' + triangleId);
  const start = page.getByRole('button', { name: 'Begin Triangle Test' });
  await expect(start).toBeVisible();
  await fits(page, 320);
  await start.click();
  await expect(page.getByText(/coded servings sequentially/)).toBeVisible();
  await fits(page, 320);
  await page.getByRole('button', { name: 'Begin Evaluation' }).click();
  await expect(page.getByRole('slider').first()).toBeVisible();
  await fits(page, 320);
});

test('settings and roster actions fit phone and tablet widths', async ({ page }) => {
  await openAs(page, 'admin', '/settings?tab=access');
  const action = page.getByRole('button', { name: 'Deactivate', exact: true });
  await expect(action).toBeVisible();
  for (const width of [320, 390, 768, 1024]) {
    await fits(page, width);
    const box = await action.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
  }
  await page.goto('/admin?tab=panelists');
  await expect(page.getByText('Invite a panelist', { exact: true })).toBeVisible();
  await fits(page, 320);
});

test('definitions open on demand and keyboard scores stay uncovered', async ({ page, isMobile }) => {
  await openAs(page, 'panelist', '/questionnaire/' + sampleId);
  await page.getByRole('button', { name: 'Begin Evaluation' }).click();
  await fits(page, 390);
  const term = page.getByRole('button', { name: /definition.*overall/i }).first();
  if (isMobile) await term.tap();
  else await term.click();
  const definition = page.getByText('Your overall impression of the product', { exact: true });
  await expect(definition).toBeVisible();
  const close = page.getByRole('button', { name: 'Close definition' });
  await expect(close).toBeFocused();
  if (isMobile) await close.tap();
  else await page.keyboard.press('Escape');
  await expect(definition).toBeHidden();
  await page.getByRole('slider').first().focus();
  for (let i = 0; i < 108; i++) {
    const visible = await page.evaluate(() => {
      const el = document.activeElement!;
      const b = el.getBoundingClientRect();
      const header = document.querySelector('header')!;
      return b.top >= header.getBoundingClientRect().bottom && b.bottom <= window.innerHeight &&
        el.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2));
    });
    expect(visible, 'Uncovered keyboard stop ' + i).toBe(true);
    await page.keyboard.press(i < 54 ? 'Tab' : 'Shift+Tab');
  }
  await fits(page, 320);
  await page.getByRole('button', { name: 'aroma 7', exact: true }).click();
  await expect(page.getByRole('button', { name: 'aroma 7', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('a workspace request collects workspace terms separately from research consent', async ({ page }) => {
  let metadata: unknown;
  await page.route('**/auth/v1/**', route => {
    if (new URL(route.request().url()).pathname.endsWith('/signup')) {
      metadata = route.request().postDataJSON().data;
      return route.fulfill({ json: { id: 'new-applicant', email: 'reviewer@example.invalid' } });
    }
    return route.fulfill({ json: {} });
  });
  await page.route('**/rest/v1/**', route => {
    const rpc = new URL(route.request().url()).pathname.split('/').pop();
    if (rpc === 'email_domain_has_workspace') return route.fulfill({ json: true });
    return route.fulfill({ json: rpc === 'get_public_workspace_config'
      ? [{ workspace_name: 'New Food Innovation', allow_self_signup: true }] : [] });
  });
  await page.goto('/');
  await page.getByText('Request company workspace access').click();
  const submit = page.getByRole('button', { name: 'Request workspace access' });
  await expect(submit).toBeDisabled();
  await fits(page, 320);
  await page.getByLabel('Full Name').fill('Test Reviewer');
  await page.getByLabel('Company email').fill('reviewer@example.invalid');
  await page.getByLabel('Password', { exact: true }).fill('TestOnly123');
  await page.getByRole('checkbox', { name: /Privacy Policy and Terms of Use/ }).check();
  await submit.click();
  await expect(page.getByRole('heading', { name: 'Request sent' })).toBeVisible();
  expect(metadata).toEqual({ name: 'Test Reviewer', workspace_terms_accepted_at: expect.any(String) });
});
