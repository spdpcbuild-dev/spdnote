#!/usr/bin/env python3
"""Fail-closed SPDnote release image privacy audit; no container app is started.
Inspect and Docker-save the exact image; inspect flattened export and /data from a
new stopped container. Only the checkout's app/assets/licenses may be in /app.
No candidate secret values, filenames or file contents are emitted to CI output.
"""
import argparse, hashlib, io, ipaddress, json, os, pathlib, re, subprocess, sys, tarfile, tempfile, struct, zlib, shlex
P=pathlib.Path
MAX=20*1024*1024
# Public product URLs are intentional; private hostnames, RFC1918 addresses, local
# filesystem roots, authenticated URLs, private keys and common token signatures are not.
PATTERNS={
 'private-host':rb'(?i)\b(?:[a-z0-9-]+\.)+(?:local|lan|internal|home\.arpa)\b',
 'private-ip':rb'(?<![\w.])(?:10|127|172|192|100|169)\.\d{1,3}\.\d{1,3}\.\d{1,3}(?![\w.])',
 'private-host-path':rb'(?i)(?:^|[\s\"\'=:])(?:/[a-z0-9_-]+)?/(?:mnt|media|home|root)/[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)?|\b[A-Z]:\\(?:Users|Documents and Settings)\\',
 'private-key':rb'-----BEGIN (?:OPENSSH |RSA |EC |DSA |ENCRYPTED )?PRIVATE KEY-----',
 'known-token':rb'(?i)\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,}|xox[baprs]-[A-Za-z0-9-]{15,}|AKIA[A-Z0-9]{16}|AIza[0-9A-Za-z_-]{35})\b',
 'url-credentials':rb'(?i)\bhttps?://[^\s/@\"\']+:[^\s/@\"\']+@',
 'literal-secret':rb'(?i)(?:[\"\']?(?:password|passwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret)[\"\']?)\s*[:=]\s*[\"\']([A-Za-z0-9_+/=@.\-]{8,})[\"\']',
 'email-address':rb'(?i)\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b',
 'hashed-credential':rb'(?i)\b[a-f0-9]{32}:[a-f0-9]{128}\b|\$2[aby]\$\d\d\$[A-Za-z0-9./]{53}',
}
# Explicit neutral dummy examples only. Do not blanket-exempt actual private addresses.
DUMMY={b'localhost',b'127.0.0.1',b'0.0.0.0',b'example@example.test',b'user@example.test',b'you@example.com',b'admin@example.test',b'example.com',b'example.test'}
PUBLIC_EMAILS=set() # No personal/business e-mail required in runtime assets.
# Runtime JS legitimate user-facing error codes / labels, not passwords. Only exact values.
NON_SECRET_LITERALS={b'current-password',b'new-password',b'password_length',b'invalid_password',b'invalid_credentials',b'password_reset',b'password_required',b'password_confirm',b'password_mismatch',b'password_placeholder',b'not_required'}

def sha(b):return hashlib.sha256(b).hexdigest()
def check(condition,code):
 if not condition:raise ValueError(code)
def run(*args,stdout=subprocess.PIPE):
 result=subprocess.run(args,stdout=stdout,stderr=subprocess.PIPE,check=False)
 check(result.returncode==0,'docker-operation-failed');return result.stdout

def cleanpath(name):
 # Docker tar uses ./ prefixes; no symlink extraction is performed.
 while name.startswith('./'):name=name[2:]
 name=name.rstrip('/')
 check(not name.startswith('/') and '..' not in pathlib.PurePosixPath(name).parts,'unsafe-tar-entry')
 return name

def findings(data,scope):
 out=[]
 for name,pattern in PATTERNS.items():
  for m in re.finditer(pattern,data):
   value=(m.group(1) if name=='literal-secret' else m.group()).lower()
   if value in DUMMY:continue
   if name=='private-ip':
    try:
     ip=ipaddress.ip_address(value.decode());
     if not (ip.is_private or ip.is_link_local or ip in ipaddress.ip_network('100.64.0.0/10')):continue
    except ValueError:continue
   if name=='literal-secret' and (value in NON_SECRET_LITERALS or value.startswith(b'invalid_')):continue
   if name=='email-address' and (value in PUBLIC_EMAILS or value.endswith(b'@example.test') or value.endswith(b'@example.com') or (value.endswith(b'@example.pl') and b'placeholder=' in data[max(0,m.start()-70):m.start()])):continue
   out.append(scope+':'+name);break
 return sorted(set(out))

def png_meta(data):
 check(data.startswith(b'\x89PNG\r\n\x1a\n'),'invalid-public-png');i=8
 while i<len(data):
  check(i+12<=len(data),'invalid-public-png');n=struct.unpack('>I',data[i:i+4])[0];tag=data[i+4:i+8];check(i+12+n<=len(data),'invalid-public-png')
  # Metadata can hide EXIF, comments, file paths, or compressed text: require clean PNGs.
  check(tag not in (b'tEXt',b'zTXt',b'iTXt',b'eXIf'),'public-png-metadata-not-allowed');i+=12+n
 check(i==len(data),'invalid-public-png')

def verify_dockerfile(repo):
 text=(repo/'Dockerfile').read_text();check('\x00' not in text,'invalid-dockerfile');allowed={'package.json','package-lock.json','src','src/','public','public/','LICENSE','NOTICE.md','docs/third-party','docs/third-party/'}
 for line in text.replace('\\\n',' ').splitlines():
  line=line.strip()
  if not line or line.startswith('#'):continue
  op,_,tail=line.partition(' ');op=op.upper();check(op not in ('ADD','ONBUILD'),'unexpected-dockerfile-file-source');check(not re.search(r'(?i)--mount=type=(?:secret|ssh)',tail),'secret-build-mount-not-allowed')
  if op!='COPY':continue
  words=shlex.split(tail);words=[x for x in words if not x.startswith('--')];check(len(words)>=2 and all(x in allowed for x in words[:-1]),'unexpected-dockerfile-copy-source')

def expected_files(repo):
 verify_dockerfile(repo)
 result={}
 for root in ('src','public'):
  p=repo/root;check(p.is_dir(),'missing-source-tree')
  for file in p.rglob('*'):
   check(not file.is_symlink(),'source-symlink')
   if file.is_file():result['app/'+file.relative_to(repo).as_posix()]=file
 for name in ('package.json','package-lock.json','LICENSE','NOTICE.md'):
  p=repo/name;check(p.is_file(),'missing-required-app-license-or-metadata');result['app/'+name]=p
 # One supported alternative: Dockerfile COPY docs/third-party /app/licenses.
 # Root license and notice remain mandatory in /app (adjust explicit mapping to Dockerfile).
 third=repo/'docs'/'third-party';check(third.is_dir(),'missing-third-party-license-source')
 for p in third.rglob('*'):
  check(not p.is_symlink(),'source-license-symlink')
  if p.is_file():result['app/licenses/'+p.relative_to(third).as_posix()]=p
 return result

def read_member(tar,m):
 check(m.size<=MAX,'application-file-over-audit-limit');f=tar.extractfile(m);check(f is not None,'unreadable-app-file');return f.read()
def relevant(name):
 return name.startswith('app/') and not name.startswith('app/node_modules/')

def dangerous_name(name):
 low=name.lower();parts=low.split('/');base=parts[-1]
 return (name.startswith('data/') or any(p in ('.git','.ssh','.aws','.gnupg','.docker','.codex','__pycache__') for p in parts) and (name.startswith('app/') or name.startswith('root/') or name.startswith('home/')) or relevant(name) and (base.startswith('.env') or base.endswith(('.sqlite','.sqlite3','.db','.wal','.pem','.key','.pfx','.p12','.bak','.tar','.zip','.log','.csv','.xlsx'))))

def verify_flat(tar,expected):
 seen=set();violations=[];total=0
 for m in tar:
  name=cleanpath(m.name)
  if name=='data':check(m.isdir(),'data-not-directory');continue
  if name.startswith('data/'):check(m.isdir() and name=='data/','unexpected-data-state')
  if dangerous_name(name):raise ValueError('unexpected-private-file-path')
  if name in ('app','app/node_modules') or not relevant(name):continue
  if m.isdir():continue
  check(m.isfile() and name in expected,'unexpected-application-file');check(name not in seen,'duplicate-application-file')
  b=read_member(tar,m);check(sha(b)==sha(expected[name].read_bytes()),'application-file-digest-mismatch');seen.add(name);total+=1
  if name.endswith('.png'):png_meta(b)
  elif name.startswith('app/src/') or name.startswith('app/public/') or name in ('app/package.json','app/package-lock.json'):violations+=findings(b,'application-content')
 check(seen==set(expected),'missing-application-files');check(not violations,'sensitive-pattern-in-'+','.join(sorted(set(violations))))
 return total

def verify_layer(tar,expected):
 count=0
 for m in tar:
  name=cleanpath(m.name)
  if name.startswith('data/') and not m.isdir():raise ValueError('layer-holds-data-state')
  if m.isdir():continue
  if dangerous_name(name):raise ValueError('layer-holds-private-file-path')
  if not relevant(name):continue
  check(name in expected and m.isfile(),'layer-holds-unexpected-app-file')
  b=read_member(tar,m);check(sha(b)==sha(expected[name].read_bytes()),'layer-holds-unexpected-app-content')
  if name.endswith('.png'):png_meta(b)
  elif name.startswith('app/src/') or name.startswith('app/public/') or name in ('app/package.json','app/package-lock.json'):check(not findings(b,'layer-content'),'layer-holds-sensitive-pattern')
  count+=1
 return count

def verify_saved(path,expected):
 layers=0;files=0
 with tarfile.open(path,'r:*') as archive:
  manifest=json.load(archive.extractfile('manifest.json'));check(len(manifest)==1,'ambiguous-saved-image')
  item=manifest[0];cfg=json.load(archive.extractfile(item['Config']))
  owned=False
  for h in cfg.get('history',[]):
   command=str(h.get('created_by',''));owned=owned or 'WORKDIR /app' in command
   hits=findings(command.encode(),'image-history')
   if not owned:hits=[x for x in hits if not x.endswith(':private-host-path') and not x.endswith(':email-address')] # base Node/Alpine may contain standard home paths/maintainer attribution
   check(not hits,'sensitive-image-history')
  check(owned,'application-image-history-missing')
  for name in item['Layers']:
   f=archive.extractfile(name);check(f is not None,'missing-image-layer');
   with tarfile.open(fileobj=f,mode='r|*') as t:files+=verify_layer(t,expected)
   layers+=1
 check(layers>0,'missing-image-layers');return layers,files

def verify_config(image,arch,revision):
 check(image['Os']=='linux' and image['Architecture']==arch,'wrong-platform-image')
 c=image['Config'];labels=c.get('Labels') or {};env=dict(x.split('=',1) for x in c.get('Env',[]) if '=' in x)
 check(labels.get('org.opencontainers.image.revision')==revision and labels.get('org.opencontainers.image.version')=='0.9.5-beta.1','image-labels-version-sha-mismatch')
 check(c.get('User') not in ('','0','root','0:0',None),'image-runs-as-root');check(c.get('WorkingDir')=='/app','image-workdir-mismatch')
 check(set(c.get('Volumes') or {})=={'/data'},'unexpected-volume')
 required={'NODE_ENV':'production','DATA_DIR':'/data','PORT':'8080'};check(all(env.get(k)==v for k,v in required.items()),'required-image-environment-mismatch')
 check(set(env)<=set(required)|{'PATH','NODE_VERSION','YARN_VERSION','TZ','LANG','LC_ALL'},'unexpected-image-environment-variable')
 check(not findings(json.dumps(labels).encode(),'image-labels'),'sensitive-image-labels')
 check(not findings(json.dumps(env).encode(),'image-env'),'sensitive-image-env')
 check(c.get('Cmd')==['node','src/server.mjs'],'unexpected-default-command');check('8080/tcp' in (c.get('ExposedPorts') or {}),'missing-app-port')

def verify_data_tar(tar):
 for m in tar:
  name=cleanpath(m.name);check(m.isdir() and name in ('','data','.'),'fresh-data-not-empty')

def audit(image,arch,revision,repo):
 expected=expected_files(repo);info=json.loads(run('docker','image','inspect',image))[0];verify_config(info,arch,revision);iid=info['Id'];container=None
 with tempfile.TemporaryDirectory(prefix='spdnote-audit-') as d:
  p=P(d);flat=p/'rootfs.tar';saved=p/'image.tar';volume=p/'data.tar'
  try:
   container=run('docker','create','--network','none',iid).decode().strip();check(bool(re.fullmatch(r'[a-f0-9]{64}',container)),'unexpected-container-id')
   with flat.open('wb') as f:run('docker','export',container,stdout=f)
   with tarfile.open(flat,'r:*') as t:count=verify_flat(t,expected)
   with volume.open('wb') as f:run('docker','cp',container+':/data/.','-',stdout=f)
   with tarfile.open(volume,'r:*') as t:verify_data_tar(t)
   with saved.open('wb') as f:run('docker','save',iid,stdout=f)
   layers,layer_files=verify_saved(saved,expected)
   print(f'PASS: {arch}; {count} exact app/license files; {layers} image layers, {layer_files} app-layer files; empty /data; safe config; no app started')
  finally:
   if container:run('docker','rm','-v',container)

def main():
 a=argparse.ArgumentParser();a.add_argument('--image',required=True);a.add_argument('--arch',required=True,choices=('amd64','arm64'));a.add_argument('--revision',required=True);a.add_argument('--repo',type=P,default=P.cwd());v=a.parse_args();check(bool(re.fullmatch('[a-f0-9]{40}',v.revision)),'invalid-source-sha');audit(v.image,v.arch,v.revision,v.repo.resolve())
if __name__=='__main__':
 try:main()
 except Exception as e:
  # Errors never reproduce file names/content or commands. Only fixed audit category.
  code=str(e) if isinstance(e,ValueError) and re.fullmatch(r'[a-z0-9:,-]+',str(e)) else 'audit-operation-failed';print('FAIL: '+code,file=sys.stderr);sys.exit(1)
