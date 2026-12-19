# Git Bolt Kit

**0.6.1 preview** · An independent companion to [Git Bolt](https://github.com/servil-software-factory/git-bolt) for VS Code, VSCodium, Codex, Claude Code and GitHub Actions.

Git printed `69574a5` for a test commit. After Git Bolt added its BLAKE3 stamp, the final commit started with `4a3b86b`. **Check Final HEAD** tells you which commit you are about to push and whether its stamp verifies.

You can also check repository history without enabling hooks. The kit is opt-in per repository. Opening a project never installs the CLI or changes Git settings.

**[Download the preview](https://github.com/Michae2xl/git-bolt-kit/releases/tag/v0.6.1)** · [Compatibility](docs/RESULTS.md) · [How to undo setup](#recovery-without-the-editor)

## Try it in a disposable repository

1. Download `Git_Bolt_Kit_0.6.1.zip` and compare its checksum against a trusted copy of the attached SHA-256 or BLAKE3 manifest. Unpack the archive.
2. In a separate VS Code or VSCodium profile, select **Extensions → Install from VSIX** and open `dist/Git_Bolt_Preview.vsix`. Open a trusted local clone.
3. Click **Bolt** and choose **Try a Disposable Repository**. Review the selected Git and Git Bolt paths. The demo uses a temporary home and removes its sample repositories when finished. If you need Git Bolt, **Install Verified Release** separately confirms the download and checks the pinned SHA-256.

For a terminal-only trial, run `node tools/try.js` from the unpacked kit to inspect executable paths. Run `node tools/try.js --run` after reviewing those paths. Both trials require Git 2.54+ with native config-based hooks.

## Choose what to check

| Goal | Where to start | What changes |
| --- | --- | --- |
| Inspect local history once | **Verify Repository Locally** | Compares existing Notebook observations without saving new ones. |
| Check a workflow dependency | **Verify Workflow Pins on GitHub** | Requests separate network consent. Leaves the lockfile intact. |
| Verify future fetches | **Enable Verification Only Here** | Adds one local hook. New commit IDs stay unchanged. |
| Contribute to a strict repository | **Enable Commit Stamping Here** | Adds four local hooks. Stamping changes the final ID and may require signing twice. |
| Get help in [Codex or Claude Code](agents/README.md) | `git_bolt_guide` | Provides guidance. The local tools cannot install hooks. |
| Test a [PR in report mode](action/README.md) | `mode: report` | Lists up to 100 new commits. Missing stamps are advisory. Integrity failures stop the job. |

## One commit, three outcomes

The same change was committed in three disposable clones using Git 2.56.1 and Git Bolt 4.0.0.

| Contributor choice | Local hooks | Final HEAD, abbreviated | Strict check |
| --- | ---: | --- | --- |
| Keep the clone unchanged | 0 | `69574a5ad603` | Stamp absent |
| Verify only | 1 | `69574a5ad603` | Stamp absent, as expected |
| Stamp new commits | 4 | `4a3b86b3f736` | **Verified** |

Git initially printed `69574a5` in all three clones. In the third clone, stamping moved `HEAD` to `4a3b86b`. Both are abbreviated Git IDs, one before stamping and one after.

Use **Review Before Committing** to check the effective hook mode and signing settings. After a commit, **Check Final HEAD** verifies the exact final ID. A stamp cannot establish author identity or code safety. An initial Notebook scan has no prior observations to compare.

For 4.0.0, setup stops on failed diagnostics, including a damaged Notebook. Review `git bolt doctor` before considering any manual repair. The kit never asks the CLI to repair files or move conflicting records.

## From the terminal to the editor

[Zooko suggested](https://github.com/servil-software-factory/git-bolt/issues/60) showing the BLAKE3 hash and Git’s SHA-1 commit ID side by side in the terminal. [John Servil shipped that change in Git Bolt](https://github.com/servil-software-factory/git-bolt/pull/62). Both values identify the **same stamped commit**.

Git Bolt Kit is my independent contribution. It brings the final commit check into VS Code and VSCodium.

I also contributed [PR #32 to the Git Bolt App](https://github.com/servil-software-factory/git-bolt-app/pull/32). The merged change puts failures first when a pull request summary would exceed 60 KiB. The App still checks every commit.

— [@Michae2xl](https://github.com/Michae2xl)

## Check the receiving project before stamping

Git Bolt 3.0.1 and 4.0.0 read each other’s v3 stamps. These `bolt-links` records include the Git ID and BLAKE3 digest of the tree and each parent. An older verifier can miss these records. If your target still uses 2.x, keep a compatible trusted binary for stamping until its checks have been upgraded. Existing repository receipts keep their approved path and hash. Installing 4.0.0 leaves those hooks unchanged.

In a local Git 2.56.1 rebase with stamping enabled, the rewritten tip verified. A separate synthetic commit with links copied to a different parent required review. Always check the final ID and coverage after rewriting.

## Contents

| Path | What to review |
| --- | --- |
| [editor](editor/README.md) | Installation, consent, status, trusted binary selection and rollback. One VSIX for VS Code and compatible Open VSX clients. |
| [agents](agents/README.md) | Independent Codex and Claude Code catalogs, each with three diagnostic MCP tools. |
| [action](action/README.md) | Linux GitHub Action, example workflow, report mode and optional strict policy. |
| [Pilot](docs/PILOT.md) | Manual checks, explicit stop criteria and suggested adoption measurements. |
| [Evidence](docs/RESULTS.md) | Test environment, coverage, known gaps and reproducible commands. |
| [Related work](docs/ISSUE.md) | Three independent GitHub App PRs and the merged CLI diagnostics in #154. |
| `dist/` | Generated locally by the build, or included in the packaged kit. Contains the VSIX, plugin ZIPs and checksums. |

## Operating boundaries

Use Node.js 22+ for local scripts, Git 2.54+ for hook activation and Python 3.10+ with `b3sum` for packaging. The drift test also requires Python. The extension uses the editor's Node runtime. There are no npm packages to install.

The consent dialog covers one local repository and its future Git operations. The hooks are native Git settings in `.git/config`. Their effects extend to other clients using the same working tree. A trusted editor profile alone does not isolate Git's global settings. If any Git Bolt settings already exist, this preview refuses activation and leaves them intact. A machine with global hooks can still run the isolated trial.

The installer enforces SHA-256 for [Git Bolt 4.0.0](https://github.com/servil-software-factory/git-bolt/releases/tag/v4.0.0%2Bblake3-fbe780fa1040bc7bee333c4faf8864e51cc048f017c16a5495d1aaefb47bec67). [The release manifest](editor/releases.json) includes upstream BLAKE3 values for independent checks. It supports Linux x64 and arm64, macOS arm64 and Windows x64. A separately selected binary needs an independent trust decision. The preview stores a path and digest outside the working tree. This does not guarantee the provenance of custom binaries or protect native Git calls against later replacement. Only use trusted local projects and executable paths.

## Recovery without the editor

From the kit root, inspect the record before authorizing removal.

```sh
node tools/undo.js /absolute/path/to/repository --inspect
node tools/undo.js /absolute/path/to/repository --undo
```

After an interrupted setup, `--inspect` can recognize the original configuration and `--undo` can remove the stale receipt without rewriting the file. Close any active Git operations first. A pre-existing Git lock stops the operation. If the block was edited, the repository moved, the receipt was lost, or worktrees were added, stop and review the marked block plus the user-owned receipt before changing anything. Keep the executable in place until the hooks are accounted for. Never delete a full Git configuration or another user's hooks to repair this preview. Native caches, integrity observations and existing commit IDs are retained.

## Rebuild

Shared runtime files are generated from `editor/`, `agents/server.js`, `assets/` and `LICENSE`. After changing a source, run `python3 tools/sync.py` and review the changes. A build fails if generated copies drift.

```sh
python3 tools/sync.py --check
python3 tools/build.py
python3 tools/check-build.py
```

The last command verifies both manifests and rebuilds the packages from an extracted copy of the kit. The outer `dist/SHA256SUMS.txt` and `dist/BLAKE3SUMS.txt` cover the VSIX, both plugins and the kit ZIP. Inside the ZIP, each manifest covers the three installable packages. Compare external manifests with a trusted copy before installation.

The kit is licensed under [MIT OR Apache-2.0](LICENSE). The official CLI is downloaded separately and retains its own terms. This preview is distributed as a VSIX and local plugin catalogs. It has no marketplace listing.
