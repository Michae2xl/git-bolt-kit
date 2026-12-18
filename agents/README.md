# Install the agent guides locally

The two marketplace folders each contain one independently usable diagnostic plugin. Each uses a Node.js stdio server. Review the source first and install only in a profile you choose. There is no automatic activation of Git hooks or installation of Git Bolt.

With Node.js 22+ and the relevant host CLI on PATH, start at the unpacked kit root. Keep this folder available while the host references it.

### Codex

```sh
codex plugin marketplace add "$PWD/agents/codex"
codex plugin add git-bolt-guide@bolt-preview
codex plugin list -m bolt-preview --json
codex mcp list --json
```

### Claude Code

```sh
claude plugin validate --strict "$PWD/agents/claude/plugins/git-bolt-guide" --json
claude plugin marketplace add "$PWD/agents/claude" --scope user
claude plugin install git-bolt-guide@bolt-preview --scope user
claude plugin list --json
```

Restart the host or reload plugins. Use **git_bolt_guide** first. Only share a trusted local path with your agent if its data policy permits it. **git_bolt_status** reads the effective Git setup. **git_bolt_check_head** requires an approved executable and returns the short HEAD and status. The model can see the tool inputs and results. Neither plugin offers mutation tools. Your host may have independent shell permissions.

To remove, disable or uninstall `git-bolt-guide@bolt-preview` in the host's plugins view. Remove the local `bolt-preview` catalog if unused. This has no effect on separately activated editor hooks.

Each ZIP in `dist/` is a standalone plugin without a marketplace wrapper. The commands above use the included local catalog folders. Each plugin contains the license and original icon assets. Production directory submission still requires a publisher identity and separate review.

[Codex package documentation](https://developers.openai.com/plugins/build/plugins) · [Claude Code plugin reference](https://code.claude.com/docs/en/plugins-reference)
