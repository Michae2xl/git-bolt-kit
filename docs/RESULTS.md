# Compatibility and pilot results

**Git Bolt Kit 0.6.1 · 18 December 2026**
The pilot used disposable repositories. Each row describes a separate run, and several tests overlap across platforms.

| Environment | Result | What ran |
| --- | --- | --- |
| macOS arm64 · Git 2.56.1 · Node 26.5.0 | [90 passed, no skips](test-run.txt) | Lifecycle, diagnostics, SSH signing, rollback, Action, plugin servers, simulated editor API and packaging tests |
| Ubuntu 24.04 x64 · Git 2.56.1 | 46 passed, 9 skipped | Real CLI downloads, the Action and the shared test subset. The skipped 1.x cases passed on macOS. |
| VS Code 1.151.0 on Ubuntu | Passed | Installed VSIX in a fresh profile, using the built-in Git provider and integrated terminal |
| VSCodium 1.143.1 on Ubuntu | Passed | Same VSIX and checks as VS Code. The extension was installed from a file. |
| Windows x64 · Git 2.56.1.windows.2 | 5 passed, no skips | Verified download, verification-only and stamping modes, inherited settings, offline rollback and recovery. No Windows editor UI test. |

## What the checks established

- **Installation and consent.** Both Linux editors downloaded the pinned 4.0.0 binary and verified SHA-256 and BLAKE3 in the test driver. Installation, diagnostics and declining setup left Git configuration unchanged. The installer itself enforces SHA-256 and shows BLAKE3 for independent verification.
- **End to end.** In each editor, a commit through Source Control and a second through the integrated terminal verified at their final IDs. A local scan ran, and a separately authorized check verified one public workflow pin without changing the policy or lockfile. Undo restored the original configuration byte for byte. Another commit worked without a stamp. The editor detected inherited verification without changing the global or local configuration.
- **Recovery.** A simulated interruption left a receipt with the original configuration. Explicit undo removed only that record. An unrelated edit or an occupied lock stopped recovery. Both verification and stamping could be removed after the executable disappeared.
- **GitHub Action.** The hosted Action reported one stamped and one unstamped commit in a mixed range. Separate checks rejected a digest disagreement and a shallow clone. The range test summarized 100 real commits and rejected 101 before starting verification. The tests also cover a filtered checkout and an incorrect HEAD, both rejected before downloading the CLI.
- **CLI versions.** The local matrix used 1.1.0, 1.3.0, 2.0.0, a development build of [the JSON commands](https://github.com/servil-software-factory/git-bolt/pull/154), 3.0.1 and 4.0.0. Versions 3.0.1 and 4.0.0 verified each other’s v3 links in SHA-1 and SHA-256 repositories and verified rewritten tips after a real rebase. SSH signatures were verified with temporary software keys. Version 1.1.0 rejected SHA-256 setup.
- **Diagnostics.** A damaged test Notebook blocked setup and remained unchanged. Separate simulated exit codes 2, 3 and 4 stopped report mode even with otherwise valid absent JSON. The exit 4 fixture only tests how a CLI report is handled.
- **Agent plugins.** The two stdio servers exposed three diagnostic tools. The tests covered unapproved and approved HEAD checks and checked that the response excluded author details, messages and full commit IDs.
- **Release verification.** The Linux pilot fetched the pinned [4.0.0 release](https://github.com/servil-software-factory/git-bolt/commit/47133e94e6c594b3998af61c97ebc9b4d760e14e) with complete history. It checked the exact tag and commit IDs, then verified both BLAKE3 anchors with 4.0.0. The upstream tag is unsigned. This establishes no signer identity.
- **Distribution.** The build checks generated runtime copies, both manifests, extracted files and a byte-for-byte rebuild. The extension and plugins include the license and icon. The CLI is distributed separately.

## Limits

The pilot does not establish compatibility with WSL, remote development windows, hardware signing devices, enterprise proxies or every marketplace client. The setup flow refuses remote windows and linked worktrees. Linux arm64 and the published macOS CLI binary have release pins but were not installed in the hosted matrix. The public fork workflow and volunteer adoption goals in the [pilot plan](PILOT.md) are separate evaluations.

## Repeat the hosted checks

The [compatibility workflow](../.github/workflows/pilot.yml) can be dispatched manually on the default branch. It also runs on same-repository pull requests when the repository is private. It uses read-only repository permissions. The Linux driver accepts prompts only inside disposable Xvfb sessions. Electron runs there with the sandbox and workspace trust prompt disabled. Never run that driver on a personal desktop.

## Reproduce from the kit root

Use trusted local executables, Python 3.10+, Node.js 22+ and `b3sum`. The normal local suite does not download a CLI. Missing executable inputs skip the corresponding tests. SSH checks need `/usr/bin/ssh-keygen`.

```sh
export GIT_EXE="$(command -v git)"
export BOLT_1="/absolute/path/to/1.1/git-bolt"
export BOLT_STABLE="/absolute/path/to/1.3/git-bolt"
export BOLT_2="/absolute/path/to/2.0/git-bolt"
export BOLT_3="/absolute/path/to/3.0.1/git-bolt"
export BOLT_4="/absolute/path/to/4.0.0/git-bolt"
export BOLT_JSON="/absolute/path/to/build-with-154/git-bolt"
python3 tools/sync.py --check
node --test --test-concurrency=2 --test-reporter=spec tests/*.test.js
python3 tools/build.py
python3 tools/check-build.py
```
