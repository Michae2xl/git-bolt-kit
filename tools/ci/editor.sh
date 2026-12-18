#!/usr/bin/env bash
set -euo pipefail
[[ "$GITHUB_ACTIONS" == true && "$RUNNER_OS" == Linux && "$RUNNER_ARCH" == X64 ]]
root=$(mktemp -d "$RUNNER_TEMP/kit-window.XXXXXXXX")
export HOME="$root/home" XDG_CONFIG_HOME="$root/config" XDG_DATA_HOME="$root/data" XDG_CACHE_HOME="$root/cache"
export BOLT_TEST_ROOT="$root" GIT_CONFIG_NOSYSTEM=1 GIT_BOLT_REAL_GIT="$GIT_EXE"
mkdir -p "$HOME" "$root/code" "$root/profile/User" "$root/extensions"
case "$1" in
vscode)
  export BOLT_TEST_EDITOR='Visual Studio Code'
  # Microsoft's update service supplies the archive SHA-256 on its redirect.
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' \
    -D "$root/headers" -o "$root/code.tar.gz" https://update.code.visualstudio.com/latest/linux-x64/stable
  digest=$(awk 'tolower($1)=="x-sha256:" {gsub("\r","",$2); print $2; exit}' "$root/headers")
  [[ "$digest" =~ ^[a-fA-F0-9]{64}$ ]]
  echo "$digest  $root/code.tar.gz" | sha256sum -c -
  tar -xzf "$root/code.tar.gz" --strip-components=1 -C "$root/code"
  cli="$root/code/bin/code"
  desktop="$root/code/code"
  ;;
codium)
  export BOLT_TEST_EDITOR='VSCodium'
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' \
    -o "$root/codium.tar.gz" https://github.com/VSCodium/vscodium/releases/download/1.143.17232/VSCodium-linux-x64-1.143.17232.tar.gz
  echo "ca1895aa040bd91a09c709d79eac7862d8c1aa0237fdc25b503deeb8bcd87efd  $root/codium.tar.gz" | sha256sum -c -
  tar -xzf "$root/codium.tar.gz" -C "$root/code"
  cli=$(find "$root/code" -path '*/bin/codium' -type f -print -quit)
  [[ -x "$cli" ]]
  desktop="$(dirname "$(dirname "$cli")")/codium"
  ;;
*) exit 2 ;;
esac
[[ -x "$desktop" && -x "$cli" ]]
git init -q -b main "$root/sample"
git -C "$root/sample" config user.name Pilot
git -C "$root/sample" config user.email pilot@example.invalid
git -C "$root/sample" config commit.gpgsign false
cat >"$root/profile/User/settings.json" <<EOF
{
  "git.path": "$GIT_EXE",
  "git.autofetch": false,
  "git.confirmSync": false,
  "update.mode": "none",
  "extensions.autoCheckUpdates": false,
  "extensions.autoUpdate": false,
  "workbench.startupEditor": "none",
  "window.dialogStyle": "custom",
  "telemetry.telemetryLevel": "off",
  "terminal.integrated.shellIntegration.enabled": false
}
EOF
args=(--user-data-dir "$root/profile" --extensions-dir "$root/extensions" --disable-gpu)
"$cli" "${args[@]}" --install-extension "$PWD/dist/Git_Bolt_Preview.vsix" --force
# The test driver is separate from the installed VSIX. It only runs on this
# disposable X display, with a new home and a repository created above.
export BOLT_TEST_DRIVER="$PWD/tests/host"
timeout 240s xvfb-run -a bash -c '
  openbox >"$BOLT_TEST_ROOT/wm.log" 2>&1 &
  export BOLT_TEST_DISPLAY="$DISPLAY"
  exec "$@"
' pilot "$desktop" "${args[@]}" --new-window --skip-welcome --skip-release-notes \
  --extensionDevelopmentPath="$BOLT_TEST_DRIVER" --disable-workspace-trust --no-sandbox \
  "$root/sample" > "$root/desktop.log" 2>&1 || true
if ! grep -qx PASS "$root/result" 2>/dev/null; then
  tail -n 14 "$root/desktop.log" | cut -c1-240
  grep -hEi 'pilot|local-preview|activation failed' "$root"/profile/logs/*/window*/exthost/exthost.log 2>/dev/null | tail -n 10 | cut -c1-240 || true
  cat "$root/result" 2>/dev/null || true
  exit 1
fi
cat "$root/result"
