import { expect, test, type Page } from '@playwright/test';

// Intercept Auth and PostgREST. No accounts, studies or responses are written.
const sampleId = '66666666-6666-4666-8666-666666666666';
const triangleId = '77777777-7777-4777-8777-777777777777';

async function openAs(
  page: Page,
  role: 'admin' | 'panelist',
  path: string,
  sampleOverrides: Record<string, unknown> = {},
) {
  const user = {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'test@example.invalid',
    name: 'Test User',
  };
  const organization = { id: '11111111-1111-1111-1111-111111111111', slug: 'nfi', status: 'active' };
  const date = '2026-08-01T12:00:00Z';
  const sample = {
    id: sampleId,
    name: 'Test product',
    category: 'Cheese',
    status: 'active',
    survey_sections: ['hedonic'],
    blinded: true,
    blind_code: '709',
    assigned_panelist_ids: [user.id],
    created_at: date,
    ...sampleOverrides,
  };
  const triangle = {
    ...sample,
    id: triangleId,
    is_multi_sample: true,
    blind_code: '314',
    samples: ['208', '916', '740'].map((code, i) => ({
      id: 'serving-' + i,
      code,
      isDifferent: i === 2,
      label: i === 2 ? 'B' : 'A',
    })),
  };
  // Never let a fixture send an email, even when this suite targets a deployment.
  await page.route('**/functions/v1/**', (route) => route.abort());
  await page.route('**/auth/v1/**', (route) =>
    route.fulfill({
      json: {
        access_token: 'fixture',
        token_type: 'bearer',
        expires_in: 3600,
        refresh_token: 'fixture',
        user,
      },
    }),
  );
  await page.route('**/rest/v1/**', (route) => {
    const url = new URL(route.request().url());
    const fixtures: Record<string, unknown> = {
      get_public_workspace_config: [{ workspace_name: 'New Food Innovation', allow_self_signup: true }],
      profiles: url.searchParams.has('id')
        ? {
            ...user,
            organization,
            org_id: organization.id,
            role,
            status: 'active',
            consent_accepted_at: date,
            profile_completed_at: date,
            eligibility_completed_at: date,
          }
        : [],
      list_panelist_directory: [{ ...user, status: 'active', panelist_id: 'NFI-021', completed_count: 1 }],
      products: [
        sample,
        triangle,
        {
          ...sample,
          id: '88888888-8888-4888-8888-888888888888',
          name: 'Draft sauce',
          status: 'draft',
          assigned_panelist_ids: [],
        },
      ].filter((p) => !url.searchParams.has('id') || url.searchParams.get('id') === 'eq.' + p.id),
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
  await expect(page.getByRole('button', { name: '9 Like extremely' })).toBeVisible();
  await fits(page, 320);
});

test('triangle submission keeps the serving order and both cleansing intervals', async ({ page }) => {
  await page.clock.install();
  await openAs(page, 'panelist', '/multi-sample/' + triangleId);
  await page.getByRole('button', { name: 'Begin Evaluation' }).click();
  const codes: string[] = [];
  const button = (name: string | RegExp) =>
    page.getByRole('button', { name, exact: typeof name === 'string' });
  for (let i = 0; i < 3; i++) {
    const heading = await page.getByRole('heading', { name: /^Sample [0-9]+/ }).innerText();
    codes.push(heading.split(' ')[1]);
    await button('9 Like extremely').click();
    await button('Review all').click();
    await button(i === 2 ? 'Compare samples' : 'Next sample').click();
    if (i < 2) {
      await expect(button(/^Wait /)).toBeDisabled();
      await page.clock.fastForward(1000);
      await page.clock.runFor(20_000);
      await button(/^Start sample /).click();
    }
  }
  expect([...codes].sort()).toEqual(['208', '740', '916']);
  await button(/740/).click();
  await button('Review & Confirm').click();
  const posts: unknown[] = [];
  await page.route('**/rest/v1/responses*', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    const json = route.request().postDataJSON();
    posts.push(json);
    return route.fulfill({ json });
  });
  await button('Submit questionnaire').click();
  await expect(page.getByText('Triangle test submitted', { exact: true })).toBeVisible();
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject(
    codes.map((code) => ({
      sample_code: code,
      presentation_order: codes,
      different_sample: '740',
      hedonic_scores: { overall: 9 },
    })),
  );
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
  await expect(page.getByRole('button', { name: 'Invite panelists', exact: true })).toBeVisible();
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
  const option = page.getByRole('button', { name: '5 Neither like nor dislike' });
  await expect(option).toHaveAttribute('aria-pressed', 'false');
  await option.focus();
  await page.keyboard.press('Enter');
  await expect(option).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Skip question' }).click();
  await fits(page, 320);
  const aroma = page.getByRole('button', { name: '7 Like moderately' });
  if (isMobile) await aroma.tap();
  else await aroma.click();
  await expect(aroma).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('2 of 5 answered')).toBeVisible();
  await page.getByRole('button', { name: 'Back to tasting inbox' }).click();
  await page.getByRole('link', { name: 'Resume tasting' }).click();
  await expect(page.getByRole('heading', { name: /like the aroma/ })).toBeVisible();
  await page.getByRole('button', { name: 'Review all' }).click();
  await expect(page.getByText(/3 unanswered/)).toBeVisible();
  await page.getByRole('button', { name: /Appearance Skipped/i }).click();
  await page.getByRole('button', { name: '9 Like extremely' }).click();
  await page.getByRole('button', { name: 'Save answer' }).click();
  await expect(page.getByRole('button', { name: /Appearance 9/i })).toBeVisible();
  let submitted: unknown;
  await page.route('**/rest/v1/responses*', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    submitted = route.request().postDataJSON();
    return route.fulfill({ json: submitted });
  });
  await page.getByRole('button', { name: 'Submit Questionnaire' }).click();
  await expect(page.getByText('Response submitted', { exact: true })).toBeVisible();
  expect(submitted).toMatchObject([{ sample_code: '709', presentation_order: ['709'] }]);
  expect((submitted as { hedonic_scores: unknown }[])[0].hedonic_scores).toEqual({
    overall: 5,
    appearance: 9,
    aroma: 7,
  });
  await fits(page, 320);
});

test('a workspace request collects workspace terms separately from research consent', async ({ page }) => {
  let metadata: unknown;
  await page.route('**/auth/v1/**', (route) => {
    if (new URL(route.request().url()).pathname.endsWith('/signup')) {
      metadata = route.request().postDataJSON().data;
      return route.fulfill({ json: { id: 'new-applicant', email: 'reviewer@example.invalid' } });
    }
    return route.fulfill({ json: {} });
  });
  await page.route('**/rest/v1/**', (route) => {
    const rpc = new URL(route.request().url()).pathname.split('/').pop();
    if (rpc === 'email_domain_has_workspace') return route.fulfill({ json: true });
    return route.fulfill({
      json:
        rpc === 'get_public_workspace_config'
          ? [{ workspace_name: 'New Food Innovation', allow_self_signup: true }]
          : [],
    });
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

test('admin reviews a filtered roster, assignment eligibility, invitations and progress', async ({
  page,
}) => {
  await openAs(page, 'admin', '/admin?tab=panelists');
  await page.getByRole('button', { name: 'Panel notifications' }).click();
  await expect(page.getByText('Notifications', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Panel notifications' }).click();
  await page.getByRole('button', { name: /Outstanding/ }).click();
  await page.locator('summary').filter({ hasText: 'Test User' }).click();
  await expect(page.getByRole('button', { name: 'Safety declaration' })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Select Test User' }).check();
  await page.getByRole('button', { name: 'Assign samples' }).click();
  await page.getByRole('checkbox', { name: 'Draft sauce' }).check();
  await page.getByRole('button', { name: 'Review eligibility' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: 'Launch study' })).toBeDisabled();
  await expect(sheet.getByText('Verify the exact-sample allergen declaration.')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  await expect(page.getByText('0 of 1 finished all assigned tasks')).toBeVisible();
  await page.getByRole('button', { name: 'Panelists', exact: true }).last().click();
  await page.getByRole('button', { name: 'Invite panelists', exact: true }).click();
  await page.getByRole('button', { name: 'Invite multiple panelists' }).click();
  await page
    .getByLabel('Panelist emails')
    .fill('first@example.invalid, first@example.invalid; second@example.invalid');
  await page.getByRole('button', { name: 'Review recipients (2)' }).click();
  const emails: string[] = [];
  await page.route('**/functions/v1/invite-panelist', (route) => {
    const { email } = route.request().postDataJSON();
    emails.push(email);
    return email.startsWith('first')
      ? route.fulfill({ json: {} })
      : route.fulfill({ status: 400, json: { error: 'Test failure' } });
  });
  await page.getByRole('button', { name: 'Send 2 invites' }).click();
  await expect(page.getByText(/1 of 2 invitations sent/)).toBeVisible();
  expect(emails).toEqual(['first@example.invalid', 'second@example.invalid']);
  await expect(page.getByLabel('Panelist emails')).toHaveValue('second@example.invalid');
  await fits(page, 320);
});

test('removing a descriptor removes its intensity and a blank form cannot be submitted', async ({ page }) => {
  await openAs(page, 'panelist', '/questionnaire/' + sampleId, {
    survey_sections: ['cata', 'intensity', 'hedonic', 'emotions', 'comments'],
    custom_attributes: ['Creamy', 'Salty'],
  });
  const button = (name: string | RegExp) =>
    page.getByRole('button', { name, exact: typeof name === 'string' });
  await button(/Begin Evaluation/).click();
  await button('Review all').click();
  await expect(button('Submit Questionnaire')).toBeDisabled();
  await button('Back to tasting').click();
  const creamy = page.getByRole('checkbox', { name: 'Creamy', exact: true });
  await creamy.check();
  await button('Continue').click();
  await button(/9 Extremely intense/i).click();
  await button('Review all').click();
  await expect(button(/Creamy intensity/)).toBeVisible();
  await button(/Flavor and aroma/).click();
  await creamy.uncheck();
  await button('Save answer').click();
  await expect(button(/Creamy intensity/)).toHaveCount(0);
  await button(/Comments No comment/).click();
  await page.getByRole('textbox').fill('A test comment');
  await button('Save answer').click();
  let submitted: unknown;
  await page.route('**/rest/v1/responses*', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    submitted = route.request().postDataJSON();
    return route.fulfill({ json: submitted });
  });
  await button('Submit Questionnaire').click();
  await expect(page.getByText('Response submitted', { exact: true })).toBeVisible();
  expect(submitted).toMatchObject([
    { comments: 'A test comment', cata_attributes: [], intensity_ratings: {} },
  ]);
  expect((submitted as { intensity_ratings: unknown }[])[0].intensity_ratings).toEqual({});
});

test('launch stops when eligibility changes during confirmation', async ({ page }) => {
  await openAs(page, 'admin', '/admin?tab=panelists');
  let eligible = true;
  const calls: string[] = [];
  await page.route('**/rest/v1/sample_allergen_declarations*', (route) =>
    route.fulfill({
      json: [
        {
          id: 'declaration',
          product_id: '88888888-8888-4888-8888-888888888888',
          status: 'verified',
          version: 1,
          contains_allergens: [],
          may_contain_allergens: [],
          other_allergens: [],
        },
      ],
    }),
  );
  await page.route('**/rest/v1/rpc/list_eligible_panelists', (route) =>
    route.fulfill({
      json: eligible
        ? [{ name: 'Test User', id: '22222222-2222-4222-8222-222222222222', panelist_id: 'NFI-021' }]
        : [],
    }),
  );
  page.on('request', (request) => {
    if (
      request.url().includes('/functions/v1/') ||
      (request.url().includes('/rest/v1/products') && request.method() === 'PATCH')
    )
      calls.push(request.url());
  });
  await page.getByRole('checkbox', { name: 'Select Test User' }).check();
  await page.getByRole('button', { name: 'Assign samples' }).click();
  await page.getByRole('checkbox', { name: 'Draft sauce' }).check();
  await page.getByRole('button', { name: 'Review eligibility' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Launch study' }).click();
  eligible = false;
  await sheet.getByRole('button', { name: 'Confirm launch' }).click();
  await expect(sheet.getByText(/declaration or eligibility changed/)).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Launch study' })).toBeDisabled();
  expect(calls).toEqual([]);
});
