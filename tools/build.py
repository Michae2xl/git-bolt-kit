"""Build the preview locally with Python 3 and b3sum. No downloads."""
from pathlib import Path
from xml.etree import ElementTree as ET
import hashlib, json, re, shutil, zipfile
import subprocess, sys
kit=Path(__file__).resolve().parents[1]
root=kit/'editor'
out=kit/'dist'
subprocess.run([sys.executable,str(kit/'tools/sync.py'),'--check'],check=True)
b3sum=shutil.which('b3sum')
if not b3sum:
    sys.exit('Install b3sum to build and verify the BLAKE3 distribution checksums.')
out.mkdir(exist_ok=True)
metadata=json.loads((root/'package.json').read_text())
assert metadata['private'] and metadata['activationEvents']==['onStartupFinished']
manifest=ET.Element('PackageManifest',{'Version':'2.0.0','xmlns':'http://schemas.microsoft.com/developer/vsx-schema/2011','xmlns:d':'http://schemas.microsoft.com/developer/vsx-schema-design/2011'})
m=ET.SubElement(manifest,'Metadata')
ET.SubElement(m,'Identity',Language='en-US',Id=metadata['name'],Version=metadata['version'],Publisher=metadata['publisher'])
for name,value in [('DisplayName',metadata['displayName']),('Description',metadata['description']),
                   ('Tags',','.join(metadata['keywords'])),('Categories',','.join(metadata['categories'])),
                   ('GalleryFlags','Preview'),('Icon','extension/icon.png'),('License','extension/LICENSE.txt')]:
    ET.SubElement(m,name).text=value
properties=ET.SubElement(m,'Properties')
for key,val in [('Engine',metadata['engines']['vscode']),('ExtensionKind','ui'),('ExtensionDependencies',','.join(metadata['extensionDependencies'])),('ExtensionPack',''),('LocalizedLanguages',''),('EnabledApiProposals',''),('ExecutesCode','true')]:
    ET.SubElement(properties,'Property',Id='Microsoft.VisualStudio.Code.'+key,Value=val)
ET.SubElement(ET.SubElement(manifest,'Installation'),'InstallationTarget',Id='Microsoft.VisualStudio.Code')
ET.SubElement(manifest,'Dependencies')
assets=ET.SubElement(manifest,'Assets')
for key,filename in [('Microsoft.VisualStudio.Code.Manifest','package.json'),
                     ('Microsoft.VisualStudio.Services.Content.Details','README.md'),
                     ('Microsoft.VisualStudio.Services.Icons.Default','icon.png'),
                     ('Microsoft.VisualStudio.Services.Content.License','LICENSE.txt')]:
    ET.SubElement(assets,'Asset',Type=key,Path='extension/'+filename,Addressable='true')
types=ET.Element('Types',xmlns='http://schemas.openxmlformats.org/package/2006/content-types')
for ext,mime in [('vsixmanifest','text/xml'),('json','application/json'),('md','text/markdown'),
                 ('js','application/javascript'),('png','image/png'),('txt','text/plain')]:
    ET.SubElement(types,'Default',Extension=ext,ContentType=mime)
def encode(obj):
    return ET.tostring(obj,encoding='utf-8',xml_declaration=True)
def pack(filename,contents):
    with zipfile.ZipFile(filename,'w') as z:
        for name,raw in sorted(contents.items()):
            info=zipfile.ZipInfo(name,(2026,12,18,0,0,0))
            info.create_system=3
            info.external_attr=0o100644<<16
            # Small, source-only payloads. Avoid platform-specific zlib output.
            z.writestr(info,raw,compress_type=zipfile.ZIP_STORED)
    with zipfile.ZipFile(filename) as z:
        assert z.testzip() is None
        assert set(z.namelist())==set(contents)
        for key,raw in contents.items(): assert z.read(key)==raw
    print(filename.name,hashlib.sha256(filename.read_bytes()).hexdigest())
files=['package.json','README.md','trial.js','extension.js','preflight.js','core.js','setup.js',
       'release.js','releases.json','verify.js','LICENSE.txt','icon.png']
included={'extension/'+k:(root/k).read_bytes() for k in files}
included['[Content_Types].xml']=encode(types)
included['extension.vsixmanifest']=encode(manifest)
vsix=out/'Git_Bolt_Preview.vsix'
pack(vsix,included)
with zipfile.ZipFile(vsix) as z:
    ET.fromstring(z.read('[Content_Types].xml'))
    ident=ET.fromstring(z.read('extension.vsixmanifest')).find('.//{*}Identity')
    assert ident.get('Id')==metadata['name']
    for a in ET.fromstring(z.read('extension.vsixmanifest')).findall('.//{*}Asset'):
        assert a.get('Path') in z.namelist()
    assert json.loads(z.read('extension/package.json'))['main']=='./extension.js'

def sha256(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()
def blake3(file):
    digest=subprocess.check_output([b3sum,str(file)],text=True).split()[0]
    if not re.fullmatch(r'[a-f0-9]{64}',digest):
        raise ValueError('Invalid b3sum output')
    return digest
def gather(base):
    for file in sorted(base.rglob('*')):
        if file.is_symlink():
            raise ValueError('No links allowed')
        if (file.is_file() and not file.name.startswith('._') and
                (file.name=='LICENSE' or file.suffix in ('.md','.js','.py','.yml','.json','.txt','.svg','.png','.sh'))):
            if file.suffix=='.json':
                json.loads(file.read_text())
            yield file
bundles=[vsix]
for host in ('codex','claude'):
    plugin=kit/'agents'/host/'plugins/git-bolt-guide'
    entries={str(f.relative_to(plugin.parent)):f.read_bytes() for f in gather(plugin)}
    assert 'git-bolt-guide/server.js' in entries
    assert 'git-bolt-guide/.mcp.json' in entries
    for name in ('assets/bolt.svg','assets/icon.png','LICENSE'):
        assert entries['git-bolt-guide/'+name]==(kit/name).read_bytes()
    manifest_name='git-bolt-guide/.'+host+'-plugin/plugin.json'
    assert json.loads(entries[manifest_name])['version']==metadata['version']
    if host=='codex':
        obj=json.loads(entries['git-bolt-guide/plugin.json'])
        assert len(obj['extensions']['com.openai']['interface']['shortDescription'])<=30
    target=out/('Git_Bolt_'+host.capitalize()+'.zip')
    pack(target,entries)
    bundles.append(target)
def write_checks(files):
    paths=[]
    for name,digest in [('SHA256SUMS.txt',sha256),('BLAKE3SUMS.txt',blake3)]:
        checks=out/name
        checks.write_bytes(''.join(digest(f)+'  '+f.name+'\n' for f in files).encode('ascii'))
        paths.append(checks)
    return paths
contents=[kit/'README.md',kit/'Git_Bolt_Handoff.md',kit/'LICENSE',kit/'.gitattributes',kit/'.gitignore',
          *bundles,*write_checks(bundles)]
for name in ('agents','editor','action','tools','docs','tests','assets','.github/workflows'):
    contents.extend(gather(kit/name))
archive={'git-bolt-kit/'+str(f.relative_to(kit)):f.read_bytes() for f in contents}
for k,b in archive.items():
    assert '..' not in Path(k).parts and not Path(k).is_absolute()
    assert (b'/Us'+b'ers/') not in b and (b'BEGIN OPENSSH '+b'PRIVATE KEY') not in b, k
source=out/('Git_Bolt_Kit_'+metadata['version']+'.zip')
pack(source,archive)
# Only the outer manifests can include the digest of the archive itself.
write_checks([*bundles,source])
