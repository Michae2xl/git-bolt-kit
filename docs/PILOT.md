# Pilot plan

## Test one decision

Can a contributor choose the correct mode and produce the expected first commit without a maintainer explaining a failed PR? Start with disposable repositories and one supported desktop platform. A suggested pilot is five volunteers, each free to decline or withdraw. No automatic telemetry is included.

| Step | Expected outcome |
| --- | --- |
| Open a trusted clone with Git Bolt installed but inactive | Detect the binary. Leave configuration untouched. No background installation. |
| Cancel onboarding | Observe identical configuration and no preview receipt. |
| Verify local history once | Report matched and unseen objects without changing HEAD, hooks or Notebook. |
| Inspect a disposable damaged Notebook with 4.0 | Report the integrity failure and repair hint. Leave its bytes and Git configuration intact. |
| Decline network access | No pin request. An empty lockfile must never show full coverage. |
| Run the isolated trial | Compare the clean clone and available modes without configuring the open project. |
| Opt in to stamping and commit from a terminal | Confirm the final ID with `git rev-parse HEAD` and check that exact commit. |
| Repeat with signing enabled | Verify the final signature independently. Record any extra prompts. |
| Choose verification only on a compatible build | Expect a reference-transaction hook, notebook and no new local stamp. |
| Open a clone with global hooks | Detect inherited scope and preserve it. Do not offer duplicate setup as a fix. |
| Undo, close the editor and commit again | Confirm no preview hooks remain. Existing global settings may still apply. |
| Run the PR check in report mode | Inspect counts for all new commits, including an unstamped parent with a verified tip. |

## Measure by consent

Record only voluntary, aggregated observations. Do not collect code, paths, author names, repository URLs, keys or commit IDs.

| Measure | Definition |
| --- | --- |
| First stamped commit success | Participants whose first new commit verifies divided by participants who opted into stamping and attempted a commit. |
| Time to first verified commit | Median elapsed time from choosing stamping to verification. List failed attempts separately. |
| Correct choice of mode | Participants who accurately predict the result of their chosen mode divided by participants who chose a mode. |
| Friction | Count extra prompts, conflicting settings, unsupported Git versions and requests for help. |
| Rollback | Successful removals preserving unrelated settings divided by attempted removals. |

A declined setup is a valid choice. Keep it outside the failure denominator. Stop on an unapproved write, a false verified status, a lost signature, accidental global configuration or a removal that changes unrelated settings. Keep CI advisory for absent headers until the project agrees on policy and recovery support.

## Broader rollout and marketplace review

- Repeat the desktop checks from the [compatibility matrix](RESULTS.md) for each release. Exercise a clean profile and inherited configuration.
- Independently review all published asset hashes, redirects, platform packaging, notarization or signing and upgrade behavior. The preview's SHA-256 pins rely on the upstream release metadata and this package's own trustworthiness.
- Test a hosted PR from a fork and an organization-owned test repository. Repeat the 100-commit boundary test with a representative team history and measure runtime.
- Review enterprise proxy requirements, worktrees, signed commits using hardware devices, branch rewrites, cache and notebook retention and recovery after interrupted setup.
- Review the included license and icon. Choose a publisher account, namespace, support contact and organization policy. Keep marketplace submissions separate from activation.
