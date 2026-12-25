# Panel screening

The Screening page runs a supervised recruitment session for one 36-person cohort per workspace. Each active panelist can receive one locked candidate code and one three-digit cheese code. The assignment appears in their task inbox. Screening is independent of project decisions and does not create product ratings, send emails or grant panel membership.

## Prepare the workspace

1. Deploy the `panel-screening` Edge Function to the same Supabase project as the frontend. Set `ALLOWED_ORIGINS` to include the actual web origin. The function verifies bearer tokens with Auth, checks active workspace membership and blocks public demo workspaces. It uses the standard Supabase function environment and needs no custom browser credentials.
2. Verify that Storage has no broad client policies granting direct access to `private-panel-screening`. The function creates this private bucket on first install. Only the service client should be able to list, read or write its objects. Test anonymous, ordinary authenticated and cross-workspace denial in staging before entering participant data.
3. Deploy the web build. In a non-demo workspace, use **Screening** or **Studies → Panelists → Open panel screening**.
4. Give participants the study privacy notice and confirm that the workspace consent and retention arrangements cover screening. Prepare verified product allergen declarations in Studies for the actual samples and accompaniments.
5. Import the private JSON once. Confirm the session lead expects seven taste cups. The booklet refers to eight but the corrected workbook supplies seven codes per candidate. A different protocol requires a new reviewed packet and workspace.

The source Word and Excel files and the compiled JSON contain private study material. Keep them out of Git, the frontend build and public storage. The compiler reads the two original Word forms and the corrected workbook in that order. It requires Python with openpyxl. It does not read names from the workbook. It expects this specific form layout, candidate IDs and worksheet structure.

```sh
python3 scripts/compile-screening.py "$INTERVIEW" "$BOOKLET" "$WORKBOOK" "$PRIVATE_DIR/NFI-screening.json"
pnpm exec node scripts/check-screening.mjs "$PRIVATE_DIR/NFI-screening.json"
supabase functions deploy panel-screening --project-ref "$SUPABASE_PROJECT_REF"
```

The local check uses Chromium, simulated accounts, mocked Storage and the actual function handler and React screens. Install Chromium with `pnpm exec playwright install chromium` or provide `PLAYWRIGHT_CHROMIUM_EXECUTABLE`. Run this outside shared CI to keep the protocol private. The check does not verify live Auth, Storage policies, product data or email delivery.

## Run a session

1. Invite or choose an existing panelist. Check the candidate code and physical cheese label before confirming the assignment. The candidate completes profile setup, consent and eligibility requirements, then opens screening from their inbox.
2. Review the 21 interview responses. Ask the candidate to wait after submission. Use **Refresh** to see each submission. Choose **Start next activity** only when ready. The participant uses **Check for next activity**.
3. Show the colour plates in person. Collect paper responses and transcribe all 12 positions. Leave unseen plates blank. The platform does not display or score the plates.
4. Serve samples in the displayed order. Choose product declarations covering the complete activity, including accompaniments. The function calls the existing eligibility check for each selected product at release and again during participation. The researcher must verify that those declarations match everything actually served. Do not proceed if an item is missing or suitability is unclear.
5. Review taste matches and absolute saltiness and bitterness rank matches. Declined samples are separate. Review incomplete rankings manually. Vial references are chemical labels, so no automatic descriptor score is inferred. Review cheese descriptions and aftertaste as free text.
6. Record a human selection outcome and notes. Contact the participant separately within the timeframe in the booklet. The outcome and answer key stay in the researcher view.

## Records and recovery

The bucket contains an organization-scoped protocol, assignment directory and separate candidate response documents. Each write creates the next revision without overwriting an existing object. The previous revision is removed after a successful save. On a conflict, reload the latest record before retrying. Investigate any cleanup errors in the function logs and reconcile retained revisions.

Saving a draft is explicit. Stopping ends a session and clears the draft. Submitted responses stay available to the researcher. **Erase screening answers** clears a closed session's responses, release history and notes. The user-to-code assignment remains locked. Address any separate account, assignment or backup retention requests through the workspace administrator. Do not assume that deleting a profile removes private Storage objects.

The temporary `generationVisible` switch in `src/app/lib/generation-ui.ts` controls generation surfaces and routes. The separate `conceptSurveysVisible` switch hides assigned and completed surveys, the study list entries, and direct survey links. Historical response data is preserved for admin analysis. Restoring the switches and rebuilding leaves existing GO gates in effect.
