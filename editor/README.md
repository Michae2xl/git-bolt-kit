# Git Bolt · Local Preview

## Inspect history without installing hooks

Choose **Verify Repository Locally** with a trusted Git Bolt 2.x, 3.x or 4.x executable and a full checkout. It runs `git bolt verify --read-only --no-shallow --skip-pins`. It compares the local Notebook and checks anchored tags. Unseen objects are reported without recording them. A first scan with no baseline cannot detect historical changes to unseen objects. Tag signer identity and individual commit stamps require separate checks.

Choose **Verify Workflow Pins on GitHub** to run `git bolt verify pins` with separate consent. GitHub may receive repository names and revisions over HTTPS. With neither `.bolt/policy` nor `.bolt/pins.lock` present, the command stops locally. Review skipped references and zero coverage. Creating a lockfile with `git bolt lock` or creating a digest-bound tag with `git bolt tag --digest-name` are separate manual operations.

The managed installer enforces SHA-256. Compare the listed BLAKE3 value separately with `b3sum` if desired.

## Review Before Committing

Open a trusted local repository, click **Bolt** and select **Review Before Committing**. The report explains the current hook settings and the next step before the first or next commit. It can run without a Git Bolt installation. Discovery alone never authorizes an executable. For an unapproved binary, review its path and SHA-256 before allowing a one-time diagnostic.

Git Bolt 3.x and 4.x require structured diagnostics. Legacy builds without either command use Git configuration checks. If a build advertises both JSON commands from [CLI #154](https://github.com/servil-software-factory/git-bolt/pull/154), the report also checks the versioned replies against Git, flags inconsistent or unknown data, and describes notebook state. This step does not activate hooks or verify any commit. After making a commit, choose **Check Final HEAD**. The setup command always requires a separate confirmation. On builds that advertise JSON, a failed diagnosis or an inconsistent report stops setup before any hook is written.

A damaged Notebook blocks setup. Review the categories locally with `git bolt doctor`. The preview never requests `--repair` or `--set-aside-conflicts`. Back up the affected files before considering a manual recovery.

The editor uses read-only history scans. Its HEAD and workflow pin checks disable the CLI evidence sink so the preview cannot silently save raw objects. Hooks enabled separately through Git still follow the CLI’s own settings.

## Compatibility with CI

Existing preview records retain the approved executable and hash. If a target still runs a 2.x verifier, select a compatible trusted 2.x binary for stamping. Accepting the 4.0.0 download does not switch existing hooks. Use a 3.x or 4.x verifier for v3 records. Copied or incomplete links require review before relying on an ID.

## Try it safely

1. Open an ordinary, trusted, local Git repository with the built-in Git extension enabled. Select **Git Bolt Preview** in the command palette or click **Bolt** in the status bar.
2. Run **Try a Disposable Repository**. The trial uses a temporary home, blank Git templates and synthetic commits. It compares a clean clone with the available modes and deletes the samples on exit.
3. Use **Install Verified Release** for the pinned 4.0.0 binary if needed. Choose a GitHub download or import the exact release asset. For a separately trusted build, use **Select a Trusted Git Bolt Binary** and verify its origin yourself.
4. Review the path, SHA-256, scope, signing and ID implications. Choose **Enable Commit Stamping Here** for new stamped commits. Choose **Enable Verification Only Here** on a compatible build when you want to observe incoming history without stamping your own commits.
5. Make one commit in the terminal or editor. Run **Check Final HEAD** to see the final ID and outcome.

Git 2.54+ is required for native hook activation. Do not configure a worktree that already has Git Bolt hooks or a notebook. Inherited, incomplete and external setups are left alone. Remote windows, virtual workspaces, linked worktrees, partial clones, shallow histories and untrusted workspaces are outside this setup pilot.

| Display | Meaning |
| --- | --- |
| Off | No recognized Git Bolt configuration. |
| Stamping | Four named native hooks were detected. Always check the final commit separately. |
| Verify only | The reference-transaction hook and notebook are active. Missing stamps on new local commits are expected. |
| Verified | The declared digest on final HEAD passed a strict, complete-to-roots check. |
| No stamp | The checked commit has no stamp. This is distinct from a failed integrity check. |
| Unchecked or Review | No trustworthy result is available. Inspect the tooltip and run the explicit check. |

Automatic verification is limited to repositories activated by this preview. A manually checked external setup retains that result in memory for its exact HEAD. Configuration detection alone cannot guarantee that a hook executed.

## Remove safely

Run **Undo Setup for This Repository** for every managed repository before uninstalling. That command removes the exact managed block from `.git/config`. It leaves commit history, cache, notebook data, other hooks and external installations intact. If the preview block changed, review it manually. **Remove Managed Binary** is separate and rejects outstanding records. Check for external users of the executable first.

If setup stops between saving the receipt and changing Git configuration, **Undo Setup** can remove the stale receipt. This requires an exact match to the original configuration fingerprint stored by 0.6.1 and a free Git configuration lock. Older receipts still require an intact managed block. The preview never clears another process’s lock.

The editor keeps receipts under `~/.local/share/git-bolt-preview/receipts`. The managed CLI is under `~/.local/share/git-bolt-preview/bin` and survives editor upgrades. For recovery after uninstalling, use `tools/undo.js` from the source kit.

The executable runs as your user. Hashes are compared with bundled pins at installation and when the preview uses the binary. Native Git invokes the configured executable directly outside the editor. Protect its path. These checks do not prove publisher identity, authorship, code safety or independent submodule integrity.
