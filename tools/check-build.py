"""Verify both manifests, unpack the kit and rebuild it with no network access."""
import hashlib
from pathlib import Path
import json
import subprocess
import sys
import tempfile
import zipfile

kit = Path(__file__).resolve().parents[1]
version = json.loads((kit / 'editor/package.json').read_text())['version']
archive = 'Git_Bolt_Kit_' + version + '.zip'
packages = ['Git_Bolt_Preview.vsix', 'Git_Bolt_Codex.zip', 'Git_Bolt_Claude.zip']
sums = ['SHA256SUMS.txt', 'BLAKE3SUMS.txt']

def check(dist, names):
    for manifest in sums:
        expected = []
        for name in names:
            file = dist / name
            digest = (hashlib.sha256(file.read_bytes()).hexdigest() if manifest == sums[0]
                      else subprocess.check_output(['b3sum', str(file)], text=True).split()[0])
            expected.append(digest + '  ' + name)
        if (dist / manifest).read_text().splitlines() != expected:
            sys.exit('Invalid ' + manifest)

dist = kit / 'dist'
check(dist, [*packages, archive])
with tempfile.TemporaryDirectory() as temp:
    with zipfile.ZipFile(dist / archive) as z:
        if any('..' in Path(p).parts or not p.startswith('git-bolt-kit/') for p in z.namelist()):
            sys.exit('Unexpected archive path')
        z.extractall(temp)
    unpacked = Path(temp) / 'git-bolt-kit'
    check(unpacked / 'dist', packages)
    if (unpacked / 'dist' / archive).exists():
        sys.exit('Unexpected nested source archive')
    subprocess.run([sys.executable, 'tools/build.py'], cwd=unpacked, check=True)
    for name in [*packages, archive, *sums]:
        if (dist / name).read_bytes() != (unpacked / 'dist' / name).read_bytes():
            sys.exit('Rebuild differs for ' + name)
print('Both manifests and the byte-for-byte rebuild passed.')
