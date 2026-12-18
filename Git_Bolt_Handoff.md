# Git Bolt Kit · preview 0.6.1

**18 December 2026 · independent companion to Git Bolt**

For a general repository, start with **Verify Repository Locally**. The editor compares existing Notebook observations, reports unseen objects without saving them and checks anchored tags. A first scan with no matched observations cannot establish a trusted history. Stamps and author identity are separate checks.

## Choose the scope

| Goal | Git Bolt 2.x, 3.x and 4.x | Effect |
| --- | --- | --- |
| Inspect history once | `git bolt verify --read-only --no-shallow --skip-pins` | No activation, remote lookup or Notebook update |
| Verify workflow references | `git bolt verify pins` | Separate consent for GitHub HTTPS access. No lockfile update |
| Observe future fetches | `git bolt enable --local` | One native hook and the local Notebook. Commit IDs stay unchanged |
| Contribute to a strict repository | `git bolt enable --local --stamp-commits` | Four native hooks. New commit IDs may change. Signing can prompt again |

Check the target first. Versions 3.0.1 and 4.0.0 share the v3 link format. A 2.x verifier cannot verify v3 links. Retain a 2.x stamping binary for targets that require it. These CLI commands explain the modes. Activate through the editor if you want preview-managed rollback. A manual activation belongs to the CLI. The editor preserves existing hooks.

## Review the pilot

1. Read the [recorded example](README.md#one-commit-three-outcomes). Inspect discovered paths with `node tools/try.js`. Run `node tools/try.js --run` only after reviewing the executables.
2. Check the [local evidence](docs/RESULTS.md) and the compatibility workflow. The [merged CLI diagnostics](docs/ISSUE.md) are detected at runtime. The installer and Action pin 4.0.0. The editor reads v4 repair hints and blocks activation on diagnosis failures. Repair always requires a separate manual decision.
3. In a disposable trusted clone, install the VSIX. Decline once, then choose one mode. Compare the final committed object in the editor and terminal. Check the exact configuration after **Undo Setup for This Repository**.
4. For Actions, review the mixed range and rejection cases. The pilot allows absent stamps in report mode. Keep the organization's current enforcement policy.

The source and packaged clients include the [MIT OR Apache-2.0 license](LICENSE). The publisher remains a preview identity. A source release leaves marketplace submissions and organizational policy to separate decisions. See the [pilot checklist](docs/PILOT.md).
