# Mobile questionnaire and admin regression checks

Run `pnpm run test:e2e responsive-workflows` with the normal Vite environment and Playwright Chromium installed. Both desktop Chromium and the Pixel 7 profile run the same scenarios. The tests intercept Supabase Auth and REST calls with synthetic records. They do not create users, change roster status or save study results.

| Flow | Reproduction on the previous build | Expected behavior |
| --- | --- | --- |
| Single sample | Tab through the liking scales at 390 × 844. The old action bar covered the aroma slider and scores. | Focus a rating button and press Enter. Check the selected state, skip a question, reopen the draft from the inbox and edit a skipped rating in review. |
| Attribute definitions | Touch the underlined name. Hover instructions gave touch users no reliable way to open help. | Tap or activate the definition button, then close with the labeled button or Escape. Check that a score selection updates the pressed state. |
| Triangle test | At 320 px the introduction required 375 px. | Both actions fit. Start the test and check the coded serving and rating controls. |
| Admin | Settings → Access reached 738 px on narrow screens. The roster action was offscreen. | Check settings and the roster at 320, 390, 768 and 1024 px. Narrow containers have stacked records. Check Panelists at 320 px. |
| Company request | Company applicants saw a panelist consent link and research consent was recorded with signup. | Request workspace access using a recognized domain. The request includes the applicant name and the time of agreement to workspace terms. Research consent is a separate panelist step. |

## Visual checks before release

- Check 320, 390, 768 and 1440 CSS pixels. After fonts load, compare the document scroll width to the viewport and check nested scrolling, clipped labels, focus and button visibility.
- Include sign-in, legal pages, box entry, profile setup, tasting tasks, questionnaire review, triangle instructions, project and study navigation, import history, admin settings tabs and roster actions. Use synthetic panelists, including a long email address.
- Review the page title, description and 1200 × 630 social image. Never include panelist data in public previews.
- The layout sweep and fixture tests do not establish production database permissions, physical device performance or successful delivery of account verification emails.

## Tasting and study workspace

Open **Studies → Panelists** to choose a study or review the whole active roster. The bell summarizes setup issues and drafts. Select a status count to filter the roster. The progress tab counts a person once per assigned study, even if they submitted a repeat or a three-row triangle response. It refreshes assignment and response data every 30 seconds while the workspace is visible. Outstanding covers everyone with an unfinished assignment. The admin cannot see answers being typed in a browser.

- **Invitations** accept a pasted list of addresses. Review the unique recipients and confirm before sending. After partial delivery, only the failed addresses remain in the retry list. A successful request does not verify inbox delivery.
- **Assignment** starts from the selected active panelists and draft studies. Review exact-sample eligibility in the configuration screen. Check exclusions and the selected count before saving. Saving a draft or previewing saves the eligible assignment list. A profile marked ready to match still needs to pass sample-specific checks.
- **Launch** requires a configured questionnaire, sample identifiers, a verified allergen declaration and an eligible roster. A final confirmation rechecks eligibility and declaration version before activating the study and requesting notifications. The server remains responsible for enforcing eligibility. Use the existing batch workflow for a set of single-sample studies.
- **Tasting** shows one question at a time. Rating buttons use the original 1–9 scales. Unanswered ratings remain absent. Review lets panelists edit answers before submission. At least one response is required per serving, including an explicitly confirmed empty CATA selection where applicable. Changing the CATA selection changes the applicable intensity questions.
- **Drafts** are scoped to the current browser tab, person and study. Closing the tab can lose an unfinished draft. Triangle tests preserve the assigned order, require a 20-second break between servings and submit the complete set together. Existing screening sequences are unchanged.

The responsive workflow tests use synthetic data and intercept email requests. They cover keyboard scoring, draft recovery, skipped scores, CATA edits, both timed breaks, submitted serving order, a failed invitation and a change in eligibility during launch confirmation. Run tests against an environment with verified workspace branding for the separate public sign-in checks.

## Study controls and motion

- **Studies** lists a next action for each draft or active tasting. Choose **New study** to select single sample or triangle test. Use the row menu to edit or close an active study. The study status, study type and search filters work together.
- **Preview as panelist** opens the actual instruction and questionnaire components inside a separate preview. Choose a panelist before starting to use their serving order. An unassigned study uses an example. Preview does not load a person's responses or draft, impersonate them, submit scores or update kit status. Account onboarding and prior completions are outside the preview.
- **QR code** appears for active tastings with assignments. Download the printable SVG or copy the link. It contains an ordinary study route on this workspace's host. A scan still needs an authenticated, assigned panelist and checks serving order. The QR cannot grant access, create an account or claim a box.
- A valid edit to the questionnaire sections or attributes of a saved draft autosaves after a short pause. Watch for **Questionnaire saved** or retry a failed save. The database request is limited to draft rows. Active edits, roster changes, serving order, allergen verification, launch and invitations require explicit actions. Panelist answers still autosave in the current tab.
- In **Panelists**, select rows to export the selection. Assign samples only to selected active accounts, subject to eligibility. Search and readiness filter changes clear the selection. The study setup flow also hides actions that require a selection until records are selected.
- Try a settings switch, checkbox, rating, button and the assignment toolbar with normal and reduced motion. Check that each action still fires once, controls keep their focus ring, keyboard selection works, and no touch action depends on hover. The responsive browser suite uses intercepted data for previews, QR access, draft saving and switch state.
