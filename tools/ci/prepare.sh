#!/usr/bin/env bash
set -euo pipefail
[[ "$GITHUB_ACTIONS" == true && "$RUNNER_OS" == Linux && "$RUNNER_ARCH" == X64 ]]
sudo apt-get update -qq
sudo apt-get install -y b3sum xauth xvfb xdotool openbox libasound2t64 libgtk-3-0t64 libnss3 libgbm1
# The hosted image supplies Git. Confirm its hook support before the pilot.
git --version
echo "GIT_EXE=$(command -v git)" >> "$GITHUB_ENV"
git hook list -h > "$RUNNER_TEMP/hook-help" 2>&1 || true
grep -F 'git hook list' "$RUNNER_TEMP/hook-help"
