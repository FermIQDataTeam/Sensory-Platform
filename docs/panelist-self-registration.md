# NFI panelist applications

## Running a panel

1. Open **Studies → Panelists → Pending applications**. Select **Copy link** or ask a candidate to select **Sign up as a panelist** on the NFI sign-in page. A personal email works. Company workspace requests are separate.
2. The applicant supplies a name, email and password, accepts the account terms and follows any email verification prompt. Applications are recorded when the account is created. A pending entry alone does not prove email ownership.
3. Use **Refresh**, then **Approve** or **Decline**. For several applicants, select their rows, choose **Approve selected**, check the email list and confirm. Failed applications remain selected if still pending. The first decision removes the entry from the queue. Declined accounts are archived. Tell the applicant the decision directly. There is no automatic approval email.
4. Approved applicants sign in with the same password. They complete the profile, consent and eligibility steps before taking part. Approval alone does not assign a sample or clear anyone for tasting.

Existing accounts keep their status. NFI self-registration via a box also requires approval. Keep the box code and return to the box page after approval. Admin-issued account invitations use a separate flow. The workbook screening orders and study serving orders are unchanged.

## Deployment order

Apply [the migration](../supabase/migrations/20261229210306_panelist_self_registration.sql) with the normal Supabase migration workflow before publishing the web build. Verify that the target is the platform project and that the pending migration list contains only the intended change. The migration changes the profile status constraint, account creation, workspace isolation, review permissions and access token claims. It adds no public columns or RPC signatures.

Regenerate the public and graphql_public TypeScript definitions and run the schema and migration history checks. Publish the matching web build only after those checks pass. Before rollout, use a dedicated QA mailbox and an isolated test study to verify email confirmation, review, profile completion, sample assignment and submission. Do not use actual participant records for release tests.

## What the tests cover

- The disposable Supabase test in `src/app/lib/rls-isolation.test.ts` creates real test accounts, checks isolation and review decisions, and deletes them. Never point that suite at production.
- Browser tests in `tests/e2e/public-shell.spec.ts` and `tests/e2e/panelist-approval.spec.ts` intercept signup, authentication and data requests. They check the form, waiting notice, approval action, first profile screen, and a simulated assigned sample and response. They do not verify real email delivery, declarations, study assignment, or production persistence.
