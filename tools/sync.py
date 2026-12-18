"""Generate the runtime copies, or compare them without changing any files."""
import argparse
import sys
from pathlib import Path

kit = Path(__file__).resolve().parents[1]
editor = kit / 'editor'
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--check', action='store_true', help='fail on stale or missing generated files')
args = parser.parse_args()
stale = []

def emit(path, data):
    if isinstance(data, str):
        data = data.encode('utf-8')
    if path.is_file() and path.read_bytes() == data:
        return
    if args.check:
        stale.append(str(path.relative_to(kit)))
    else:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)

# Restrict the agent bundles to local read-only operations.
trial = (editor / 'trial.js').read_text()
trial = trial[trial.index("'use strict';"):trial.index('function cleanEnvironment(')]
trial += 'module.exports={executable,discover,invoke,validateCheck,capabilities,verificationExits,checkFinding,publicFinding};\n'
release = (editor / 'release.js').read_text().replace("const https=require('node:https');", '')
release = release[:release.index('function permitted(')] + release[release.index('async function fileDigest('):release.index('async function privateDir(')]
release += 'module.exports={release,fileDigest,exists,hash,dataDir};\n'
plugins = [kit / 'agents' / host / 'plugins/git-bolt-guide' for host in ('codex', 'claude')]
for target in [*plugins, kit / 'action']:
    lib = target / 'lib'
    for name in ('core.js', 'releases.json'):
        emit(lib / name, (editor / name).read_bytes())
    emit(lib / 'trial.js', trial)
    if target in plugins:
        emit(target / 'server.js', (kit / 'agents/server.js').read_bytes())
        emit(lib / 'release.js', release)
        emit(target / 'LICENSE', (kit / 'LICENSE').read_bytes())
        for name in ('icon.png','bolt.svg'):
            emit(target / 'assets' / name, (kit / 'assets' / name).read_bytes())
    else:
        emit(lib / 'release.js', (editor / 'release.js').read_bytes())
emit(editor / 'icon.png', (kit / 'assets/icon.png').read_bytes())
emit(editor / 'LICENSE.txt', (kit / 'LICENSE').read_bytes())
if stale:
    print('Run python3 tools/sync.py to update:\n' + '\n'.join(stale), file=sys.stderr)
    sys.exit(1)
