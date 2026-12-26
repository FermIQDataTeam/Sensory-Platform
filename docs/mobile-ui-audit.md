# Mobile questionnaire and admin regression checks

Run `pnpm run test:e2e responsive-workflows` with the normal Vite environment and Playwright Chromium installed. Both desktop Chromium and the Pixel 7 profile run the same scenarios. The tests intercept Supabase Auth and REST calls with synthetic records. They do not create users, change roster status or save study results.

| Flow | Reproduction on the previous build | Expected behavior |
| --- | --- | --- |
| Single sample | Tab through the liking scales at 390 × 844. The old action bar covered the aroma slider and scores. | Tab and Shift+Tab through the scales. Focus stays below the header and above the bottom of the viewport. Navigation follows the last scale. |
| Attribute definitions | Touch the underlined name. Hover instructions gave touch users no reliable way to open help. | Tap or activate the definition button, then close with the labeled button or Escape. Check that a score selection updates the pressed state. |
| Triangle test | At 320 px the introduction required 375 px. | Both actions fit. Start the test and check the coded serving and rating controls. |
| Admin | Settings → Access reached 738 px on narrow screens. The roster action was offscreen. | Check settings and the roster at 320, 390, 768 and 1024 px. Narrow containers have stacked records. Check Panelists at 320 px. |
| Company request | Company applicants saw a panelist consent link and research consent was recorded with signup. | Request workspace access using a recognized domain. The request includes the applicant name and the time of agreement to workspace terms. Research consent is a separate panelist step. |

## Visual checks before release

- Check 320, 390, 768 and 1440 CSS pixels. After fonts load, compare the document scroll width to the viewport and check nested scrolling, clipped labels, focus and button visibility.
- Include sign-in, legal pages, box entry, profile setup, tasting tasks, questionnaire review, triangle instructions, project and study navigation, import history, admin settings tabs and roster actions. Use synthetic panelists, including a long email address.
- Review the page title, description and 1200 × 630 social image. Never include panelist data in public previews.
- The layout sweep and fixture tests do not establish production database permissions, physical device performance or successful delivery of account verification emails.
