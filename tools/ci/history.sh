#!/usr/bin/env bash
set -euo pipefail
[[ "$GITHUB_ACTIONS" == true && "$RUNNER_OS" == Linux && ! -e candidate ]]
export HOME
HOME=$(mktemp -d "$RUNNER_TEMP/bolt-test.XXXXXXXX")
export GIT_CONFIG_NOSYSTEM=1 GIT_BOLT_REAL_GIT="$GIT_EXE"
bin=$(node -e "require('./editor/release').install(undefined,process.env.HOME).then(console.log)")
expected=$(node -p "require('./editor/release').release().blake3")
test "$(b3sum "$bin" | cut -d' ' -f1)" = "$expected"
"$bin" --version | grep -Fx 'git-bolt 4.0.0'
echo "BOLT_4=$bin" >> "$GITHUB_ENV"
echo "BOLT_JSON=$bin" >> "$GITHUB_ENV"
# The upstream tag is unsigned. Verify its exact object, peeled commit and
# both BLAKE3 anchors using a verifier that understands v3 links.
tag=$(node -p "decodeURIComponent(require('./editor/releases.json').source.split('/').pop())")
git init -q "$HOME/cli-release"
(
  cd "$HOME/cli-release"
  git fetch --quiet --no-tags https://github.com/servil-software-factory/git-bolt.git "refs/tags/$tag:refs/tags/$tag"
  test "$(git rev-parse "refs/tags/$tag")" = a199a53d3a2b64f4b6e359a9ab0ccee861b24742
  test "$(git rev-parse "refs/tags/$tag^{commit}")" = 47133e94e6c594b3998af61c97ebc9b4d760e14e
  "$bin" verify tag "$tag" --allow-unsigned --strict --no-shallow
)
# Regression fixtures only. The editor and the Action use the managed v4 release.
v3="$HOME/v3/git-bolt"
mkdir "$HOME/v3"
curl -fsSL --proto '=https' --proto-redir '=https' -o "$v3" \
  https://github.com/servil-software-factory/git-bolt/releases/download/v3.0.1%2Bblake3-63f254a8c4d9872aa9646253438c886404ae483b71319748d4b4716ad33c5f77/git-bolt-x86_64-unknown-linux-gnu
echo "875d44fd9955fd108d84f000104818894c102ae284abeaacd6edc7e6f2c1cc58  $v3" | sha256sum -c -
test "$(b3sum "$v3" | cut -d' ' -f1)" = b4a273348f84331444275aa339f866c64c95f69517c50ecbd255107ec2999623
chmod 700 "$v3"
echo "BOLT_3=$v3" >> "$GITHUB_ENV"
previous="$HOME/previous/git-bolt"
mkdir "$HOME/previous"
curl -fsSL --proto '=https' --proto-redir '=https' -o "$previous" \
  https://github.com/servil-software-factory/git-bolt/releases/download/v2.0.0%2Bblake3-929b0f7553d6b4df867bf0203964b54a742fc7328d7d06317cd391e39277bab0/git-bolt-x86_64-unknown-linux-gnu
echo "dd435290f1fe18f1a8b9b38f45f39a7d21119703d767df23428c5ff44443f8ac  $previous" | sha256sum -c -
test "$(b3sum "$previous" | cut -d' ' -f1)" = 2d2c8f4fd2cd68f352f60b260f58f9c547013f1f51d2cf37a086e25baa1508e1
chmod 700 "$previous"
echo "BOLT_2=$previous" >> "$GITHUB_ENV"
git init -q -b main "$HOME/source"
(
  cd "$HOME/source"
  git config user.name Pilot
  git config user.email pilot@example.invalid
  git commit -q --allow-empty -m base
  echo "base=$(git rev-parse HEAD)" >> "$GITHUB_OUTPUT"
  git commit -q --allow-empty -m plain
  "$bin" enable --local --stamp-commits
  git commit -q --allow-empty -m stamped
  "$bin" check HEAD --strict --no-shallow --json
  echo "head=$(git rev-parse HEAD)" >> "$GITHUB_OUTPUT"
)
git clone -q --no-local "$HOME/source" candidate
