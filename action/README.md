# Git Bolt PR check

This Node 24 action checks every commit in the exact Git range `base..head`. It uses one pinned Git Bolt 4.0.0 release asset, downloaded into a fresh runner directory and verified against a bundled SHA-256. No installed runner hook is needed.

## How it fits

The [Git Bolt App](https://github.com/servil-software-factory/git-bolt-app) provides GitHub Check Runs. The [Servil required workflow](https://github.com/servil-software-factory/.github/blob/main/.github/workflows/require-git-bolt.yml) defines organization enforcement where adopted. Those checks retain their existing authority.

This Action is an optional report-mode pilot for teams measuring missing stamps before a rollout. A green report may include missing stamps. A digest mismatch or incomplete history always fails. The compatibility workflow tests the implementation with synthetic repositories. Use the trusted-base example below to evaluate real candidate commits.

## Pilot

1. Review and copy the complete `action/` directory into the trusted base at the repository root. Keep the JavaScript libraries and pins together.
2. Add `example-workflow.yml` as `.github/workflows/git-bolt-preview.yml` in a separate, reviewed change. The verifier must already exist on the base before the workflow runs. The example uses a Linux runner with read-only contents permission, no persisted checkout credentials and no project build steps.
3. Keep `mode: report` initially. Inspect counts in the step summary. Require the check only after a pilot and a separate policy decision.

The example checks out the base revision under `reviewer` and the PR's actual head under `candidate`. It never loads the action implementation from the candidate. Protect the workflow file itself with your platform's review controls. For enforcement, consider an organization-required workflow outside contributor control. Avoid giving PR code secrets or write grants.

| Input | Contract |
| --- | --- |
| `base` / `head` | Distinct full commit IDs, 40 or 64 lowercase hex characters of equal length. HEAD must match the proposed head. |
| `checkout` | `candidate` by default. Use `.` only for an independently trusted action running on a full root checkout. |
| `mode` | `report` permits absent stamps and records counts. `strict` fails if any new commit lacks a stamp. |

The Action rejects shallow, filtered, oversized and unrelated ranges before downloading the CLI. The verifier accepts previous stamp formats. Copied or incomplete v3 links require review. Malformed results, mismatches, missing history, operational failures, empty or unrelated ranges and more than 100 commits fail both modes. No partial pass is reported. Successful classification writes `checked`, `verified` and `absent`. The job summary lists all new commits in a collapsible table with a 12-character ID and the stamp result. It omits author details, messages and file paths. A report with missing stamps can still be green. Enabling hooks affects future commits only. Rewriting an existing PR is a separate maintainer decision.

## Handling a failed check

Only exit 1 with a consistent `absent` result for the requested full ID counts as a missing stamp. With v4 the Action stops for every finding below, even in report mode. It suppresses raw CLI diagnostics and disables local evidence writes during the check.

| Exit | Response |
| --- | --- |
| 2 | Investigate the conflicting digests or observations. A disagreement alone cannot establish the cause. |
| 3 | Preserve the unreadable or damaged Git Bolt files and review them locally with `git bolt doctor`. |
| 4 | The CLI reports a collision proof. Stop, preserve the objects and verify independently. |

## Limits

The preview targets Linux x64 and arm64 runners with `/usr/bin/git` and direct access to GitHub release assets. Verification runs sequentially with a 30-second per-process limit and a 12-minute example job limit. Measure performance on representative histories before requiring it. It does not independently verify submodule checkouts, author identity, signatures, CI workflow integrity or the content's safety.

Use the existing Servil integration when it is required by project policy. Keep this pilot out of required checks until the maintenance and policy boundaries are clear.

- [Checkout pin](https://github.com/actions/checkout/commit/3d3c42e5aac5ba805825da76410c181273ba90b1)
- [Release pins](https://github.com/servil-software-factory/git-bolt/releases/tag/v4.0.0%2Bblake3-fbe780fa1040bc7bee333c4faf8864e51cc048f017c16a5495d1aaefb47bec67)
- [JavaScript action metadata](https://docs.github.com/en/actions/reference/workflows-and-actions/metadata-syntax)
