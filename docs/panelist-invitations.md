# Panelist invitations and follow-up

Admins can paste up to 50 new email addresses into **Studies → Panelists**, review the recipients, and send invitations. Lines, commas, semicolons, and whitespace separate addresses. Invalid addresses must be corrected; duplicates and known panelist accounts are skipped. Existing accounts are never silently re-invited by a bulk send.

Each request has its own result: accepted for sending, failed, or not sent. Sending is sequential. A provider rate limit stops the remaining requests; the admin can also stop between requests. Requests are not automatically retried because a network failure can happen after an account or email was created. Check the directory before retrying. Closing the page stops subsequent requests, but cannot cancel a request already sent; results from that browser session are not a durable email audit log.

## Setup status and next actions

The directory reads existing saved profiles. It distinguishes setup incomplete, profile update needed, renewal due, expired declaration, ready for matching, and inactive. The setup-incomplete filter lets admins find unfinished accounts quickly. Setup status does not claim the invite was delivered or opened, or that a draft onboarding step has been completed. Loading and failed directory requests have explicit states and a retry action.

- **Resend setup link:** available for active panelists whose setup is incomplete. An unconfirmed account receives a renewed invite. An already-confirmed account receives an existing-account sign-in email linking back to profile setup.
- **Send profile reminder:** available for active panelists needing a profile update or declaration renewal; sends an existing-account access email to the profile page.
- **Ready for matching:** the admin can select the panelist in study/shipment configuration. The existing sample-specific eligibility checks still apply; no automatic assignment is added.

Follow-up requires an explicit recipient review in the UI. The server checks active administrator status, rejects public-demo sends, scopes the target to an active panelist in the same organization, and verifies the canonical Auth email before sending another access link. Auth timestamps enforce a one-minute cooldown in addition to provider limits. Concurrent requests can still race; this is not a transactional email queue. No authentication link or token is returned to the admin.

## Deployment

This change uses existing profiles and Supabase Auth fields. It does not change the database schema or generated types.

1. Deploy `supabase/functions/invite-panelist` (including `handler.ts`) to the linked production Supabase project before publishing the frontend. It remains compatible with the old single-invite request body.
2. Verify Supabase Auth email/SMTP settings and redirect allowlisting for each deployed origin's `/panelist/profile` route. Set the Edge Function's existing `ALLOWED_ORIGINS` for additional hosts, including CloudFront. Requests cannot supply an arbitrary redirect origin.
3. Confirm the Auth magic-link email template includes `{{ .ConfirmationURL }}`. Confirmed-account follow-up uses `signInWithOtp` with `shouldCreateUser: false`; an OTP-only template would not provide the intended link. This uses Auth's configured email delivery, not the separate survey-notification provider.
4. Publish the frontend through the normal deployment process.
5. With an explicitly authorized test recipient in a non-demo workspace, verify invite receipt, link navigation, interrupted setup and resend, completed setup, and a profile-renewal reminder. Verify cross-workspace and archived recipients are rejected. Do not use real participant addresses for smoke tests.

Supabase references: [existing-account email sign-in](https://supabase.com/docs/reference/javascript/auth-signinwithotp), [invitation handling](https://github.com/supabase/auth/blob/master/internal/api/invite.go).

## Verification

Automated tests cover recipient normalization, duplicates, batch limits, partial failures, cancellation, rate-limit stopping, authorization, demo restrictions, cross-tenant targets, stale account emails, duplicate invitations, confirmed/unconfirmed follow-up, cooldowns, provider failures, and normalized follow-up requests from the frontend data layer. Tests inject email effects; they send no email.

Production email delivery and an end-to-end onboarding walkthrough are separate deployment checks. Unit success is not evidence of inbox delivery. The browser tools were unavailable during this implementation; the new UI has not yet had an interactive browser review.

Local validation on 30 November 2026: 810 tests passed, 9 existing integration tests skipped; coverage thresholds, ESLint, TypeScript, production build/bundle budgets, and `deno check` of the email function passed. The seven invitation UI rendering tests check loading/error presentation and follow-up availability; they do not replace an interactive browser walkthrough.
