# How this preview fits the Git Bolt projects

A contributor can use the editor preview with the released 4.0.0 CLI. None of the changes below are prerequisites.

## GitHub App

| Pull request | Scope |
| --- | --- |
| [#30 · Version-aware guidance](https://github.com/servil-software-factory/git-bolt-app/pull/30) | Explain the v2 stamping flag when a stamp is missing. Keep integrity failures separate and avoid recommending a blanket history rewrite. |
| [#31 · Git process output](https://github.com/servil-software-factory/git-bolt-app/pull/31) | Read stdout and stderr while Git runs so a full pipe cannot stall a large response. |
| [#32 · Check Run summaries](https://github.com/servil-software-factory/git-bolt-app/pull/32) | Show the most important failures first when a summary exceeds 60 KiB. Account for every commit in the verdict. |

These are independent changes to the App. Its large-range tests do not describe the [separate pilot Action](../action/README.md), which rejects ranges over 100 commits.

## Rollout order

On 18 December 2026 the [App dependency](https://github.com/servil-software-factory/git-bolt-app/blob/main/Cargo.toml) and [required workflow](https://github.com/servil-software-factory/.github/blob/main/.github/workflows/require-git-bolt.yml) both referenced 3.0.1. The App merged [#32](https://github.com/servil-software-factory/git-bolt-app/pull/32) after both checks passed. Confirm the verifier used by each target before enabling 3.x or 4.x stamping. A 3.0.1 verifier accepts 2.0.0 history and v3 links written by 4.0.0. A 2.0.0 verifier classified a v3-only stamp as absent in the local fixture.

## Merged CLI diagnostics

[CLI PR #154](https://github.com/servil-software-factory/git-bolt/pull/154) landed in [ff6cbea](https://github.com/servil-software-factory/git-bolt/commit/ff6cbea5bcdeb1af2c78ff6e50ed79163324d999). The [3.0.0 release](https://github.com/servil-software-factory/git-bolt/releases/tag/v3.0.0%2Bblake3-36648df6dc0daa8f540f86bad730bc8e66c960f3f7314a5959f8202a3a6ce520) includes both commands. The 2.0.0 release predates them.

- `git bolt status --json` describes the hook mode, scope, object format, Notebook and HEAD.
- `git bolt doctor --json` provides versioned category codes. A missing event with a command still present must require review.
- [The editor](../editor/preflight.js) detects both commands before use. Clients without the commands retain local Git checks. Conflicting or unknown reports stop setup.
