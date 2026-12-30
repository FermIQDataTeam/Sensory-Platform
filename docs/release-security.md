# Production release checks

The deployment repository requires an up-to-date pull request, an application
build and a linked schema check. Keep the Supabase management token in the
team repository. Never copy it into a pull request or share it with a fork.

1. Bring the candidate up to date with production main. Review all workflow
   and script changes before pushing a trusted candidate to the team repo.
2. A team maintainer runs the following from the reviewed commit. Use only
   a trusted branch. Never automate this step for external contributions.

   ```sh
   tree=$(git rev-parse 'HEAD^{tree}')
   git push https://github.com/FermIQDataTeam/Sensory-Platform.git "HEAD:refs/heads/codex/verify-$tree"
   ```

3. The team's linked-schema job compares the generated types, migration
   history, checked-in score source checksums and deployed bundle metadata.
   For a new score release, run the edge tests and the disposable isolation
   suite, then compare the deployed source including shared files with Git.
   Update the bundle digest in the workflow and source hashes in
   `scripts/score-release.sha256` together after review.
4. Push the reviewed branch to the deployment repository. Its release-schema
   job checks the exact Git tree and the successful team job. The result expires
   after 24 hours. Re-run the team workflow on the verification branch if
   needed, then re-run the deployment check. A changed merge tree requires
   fresh validation. Review all checks before promoting.
5. Confirm the production revision, public workspace response, readiness and
   authenticated synthetic check. If a release fails, promote a previously
   verified artifact and reconcile the source tree through another reviewed PR.

## Administrator enrollment

NFI admins can pair an authenticator under Settings → Access. Verify recovery
ownership and keep a second authorized admin available before enrollment.
Test a fresh sign-in after pairing. The Data API requires a verified second
factor on sessions belonging to enrolled admins. Check separate services and
storage policies independently. Keep a record of enrollment coverage. Require
a second factor for all admins only after a recovery drill and full enrollment.

## Shared devices

Sign out between participants. Sign-out and account changes clear kit tokens
and drafts. Profile drafts expire on read after 30 minutes and tasting drafts
after two hours. Browser session storage is not durable backup storage.
