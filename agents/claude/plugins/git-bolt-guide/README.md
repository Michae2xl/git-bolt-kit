# Git Bolt Guide

Review a trusted local repository before opting in to Git Bolt. This preview uses a local Node.js MCP server over stdio. It exposes no setup command, network client or hook installer. It needs Node.js 22+ on PATH and a Git installation in one of the standard locations. Use Git 2.54+ for native hook discovery.

## Start with a question

> Check the Git Bolt status of my selected local repository. Explain the effective scope and ask before any change. Do not modify any settings.

| Tool | Returned information |
| --- | --- |
| `git_bolt_guide` | A setup and rollback checklist without inspecting the machine. |
| `git_bolt_status` | Git version, scope, mode, signing, checkout completeness, presence of a commit and a suggested next step. |
| `git_bolt_check_head` | Local strict verification status and a 12-character ID for final HEAD. Requires a pinned managed executable or an approved per-repository setup record. |

For status or verification, select a standard trusted working tree by absolute path. Only ask for a check if you agree to share these results with your agent. The path is an input to the host. Your agent provider may process tool arguments and results. The plugin omits file contents, diffs, remotes, authors and commit messages from its responses. Native verification may use Git Bolt's own local cache.

The server cannot opt you in to hooks. Your agent can have unrelated shell permissions. Tell it to stop after the review. Use **Git Bolt Preview → Undo Setup for This Repository** in the editor to remove preview hooks. Removing this plugin only removes its tools.

Install from the local catalog with `claude plugin install git-bolt-guide@bolt-preview --scope user` after adding the catalog. This independent preview is licensed under [MIT OR Apache-2.0](LICENSE).
