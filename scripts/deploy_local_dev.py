#!/usr/bin/env python3
"""Local verified-source deploy; fail closed if original compose cannot be resolved."""
import json, os, re, subprocess, sys, pathlib, tempfile, time, tarfile, shutil
from urllib.parse import urlsplit
P=pathlib.Path
def run(*args, capture=True, **kw):
    return subprocess.run(args, check=True, stdout=subprocess.PIPE if capture else None, stderr=subprocess.PIPE if capture else None, text=True, **kw).stdout

def inspect(name): return json.loads(run('docker','inspect',name))[0]
def envlist(items): return dict(x.split('=',1) for x in items if '=' in x)
def require(condition, reason):
    if not condition: raise RuntimeError(reason)
def resolve_file(path):
    p=P(path)
    if p.is_file(): return p
    if str(p).startswith('/data/'):
        candidates=[]
        for cid in run('docker','ps','-q').splitlines():
            c=inspect(cid)
            if 'portainer' not in c['Config']['Image'].lower(): continue
            for mount in c['Mounts']:
                if mount['Destination']=='/data':
                    q=P(mount['Source'])/p.relative_to('/data')
                    if q.is_file(): candidates.append(q)
        require(len(set(candidates))==1,'Portainer source path is unavailable or ambiguous; no change made.')
        return candidates[0]
    raise RuntimeError('Original compose source unavailable; no change made.')
def signature(c):
    return (c['Config']['Hostname'],{k:v for k,v in envlist(c['Config']['Env']).items() if k not in ('NODE_VERSION','YARN_VERSION','PATH')},sorted((m['Destination'],m['Source'],m['RW']) for m in c['Mounts']),c['HostConfig']['PortBindings'],c['HostConfig']['RestartPolicy'],c['HostConfig']['NetworkMode'])
def standalone_plan(old, old_image):
    """Reconstruct supported docker-run options from inspect, never from untrusted shell text."""
    c=old['Config'];h=old['HostConfig'];modes=old.get('NetworkSettings',{}).get('Networks',{}) or {};args=[]
    # Reject complex/security-sensitive configuration rather than dropping it.
    for key in ('Privileged','ReadonlyRootfs','PublishAllPorts','AutoRemove','Init','CapAdd','CapDrop','SecurityOpt','Devices','DeviceRequests','DeviceCgroupRules','GroupAdd','VolumesFrom','Links','ExtraHosts','Dns','DnsOptions','DnsSearch','Sysctls','Tmpfs','Ulimits','CgroupParent','Cgroup','BlkioWeight','BlkioWeightDevice','BlkioDeviceReadBps','BlkioDeviceWriteBps','BlkioDeviceReadIOps','BlkioDeviceWriteIOps','Memory','MemoryReservation','MemorySwap','MemorySwappiness','NanoCpus','CpuShares','CpuPeriod','CpuQuota','CpuRealtimePeriod','CpuRealtimeRuntime','CpusetCpus','CpusetMems','StorageOpt','OomKillDisable','OomScoreAdj','PidsLimit','PidMode','UTSMode','UsernsMode','Isolation','ContainerIDFile','PortBindingsDisabled'):
        v=h.get(key);require(v in (None,False,0,'',[],{}) or key=='PidsLimit' and v==-1,'Unsupported standalone Docker option: '+key)
    require(h.get('IpcMode','private') in ('','private'),'Unsupported standalone IPC mode');require(h.get('Runtime','runc') in ('','runc'),'Unsupported container runtime');require(h.get('CgroupnsMode','private') in ('','private'),'Unsupported cgroup namespace')
    require(h.get('ShmSize',67108864) in (0,67108864),'Unsupported standalone shared-memory setting')
    require(not c.get('Tty') and not c.get('OpenStdin') and not c.get('StdinOnce'),'Unsupported standalone interactive configuration')
    old_cfg=old_image.get('Config',{})
    for key in ('Entrypoint','Cmd','WorkingDir','StopSignal','StopTimeout','Healthcheck','Shell'):
        require(c.get(key)==old_cfg.get(key),'Unsupported standalone override: '+key)
    if c.get('User'):args+=['--user',c['User']]
    if c.get('Domainname'):args+=['--domainname',c['Domainname']]
    restart=h.get('RestartPolicy') or {};policy=restart.get('Name','no') or 'no';require(policy in ('no','always','unless-stopped','on-failure'),'Unsupported restart policy');count=restart.get('MaximumRetryCount',0) or 0
    args+=['--restart',policy+(':'+str(count) if policy=='on-failure' and count else '')]
    # A standalone container can have explicit bind/volume mounts. Preserve effective sources/modes and propagation. Reject exotic options.
    for m in old.get('Mounts',[]):
        kind=m['Type'];target=m['Destination'];require(kind in ('bind','volume') and target.startswith('/') and ',' not in target,'Unsupported Docker mount type/path')
        source=m['Source'] if kind=='bind' else m.get('Name');require(source and ',' not in source,'Unsupported Docker mount source')
        spec='type='+kind+',source='+source+',target='+target
        if not m['RW']:spec+=',readonly'
        if kind=='bind':
            mode=m.get('Mode','');require(all(x in ('','rw','ro','private','rprivate','shared','rshared','slave','rslave') for x in mode.split(',')),'Unsupported bind mode')
            propagation=m.get('Propagation');require(propagation in (None,'','private','rprivate','shared','rshared','slave','rslave'),'Unsupported bind propagation')
            if propagation:spec+=',bind-propagation='+propagation
        else:
            require(not m.get('Driver') or m['Driver']=='local','Unsupported volume driver');require(m.get('Mode','') in ('','rw','ro'),'Unsupported volume mode');spec+=',volume-nocopy'
        args+=['--mount',spec]
    for spec in h.get('Mounts') or []:
        require(not (spec.get('BindOptions') or {}).get('NonRecursive') and not (spec.get('BindOptions') or {}).get('ReadOnlyNonRecursive') and not (spec.get('BindOptions') or {}).get('ReadOnlyForceRecursive') and not (spec.get('VolumeOptions') or {}).get('Subpath') and not (spec.get('VolumeOptions') or {}).get('DriverConfig') and not spec.get('Consistency'),'Unsupported extended mount options')
    for key,bindings in (h.get('PortBindings') or {}).items():
        require(re.fullmatch(r'\d+/(tcp|udp|sctp)',key),'Unsupported port binding');port,protocol=key.split('/')
        for b in bindings or []:
            ip=b.get('HostIp','') or '';published=b.get('HostPort','');require(published.isdigit() and int(published)>0,'Dynamic port allocation unsupported')
            if ':' in ip:ip='['+ip+']'
            args+=['--publish',(ip+':' if ip else '')+published+':'+port+'/'+protocol]
    # Exposed ports are harmless metadata but preserve explicit additions.
    for port in c.get('ExposedPorts') or {}:args+=['--expose',port]
    mode=h.get('NetworkMode','default') or 'default';require(mode in ('default','bridge','host','none') or re.fullmatch(r'[A-Za-z0-9_.-]+',mode),'Unsupported standalone Docker network mode')
    require(len(modes)<=1,'Multiple networks require explicit manual migration; no changes made')
    actual_network=next(iter(modes),mode);net=modes.get(actual_network) or {};require(not net.get('IPAMConfig') and not net.get('Links') and not net.get('DriverOpts'),'Static addressing or advanced network settings unsupported')
    require(mode in ('default','bridge') and actual_network in ('default','bridge') or mode==actual_network or mode==net.get('NetworkID'),'Network identity mismatch')
    aliases=[a for a in (net.get('Aliases') or []) if a not in (old['Id'],old['Id'][:12],old['Name'].lstrip('/'),c.get('Hostname'))]
    require(not aliases or actual_network not in ('default','bridge','host','none'),'Aliases on default/special network unsupported')
    if mode=='host':require(not h.get('PortBindings'),'Host network with published ports unsupported')
    args+=['--network',mode]
    for a in aliases:args+=['--network-alias',a]
    log=h.get('LogConfig') or {};driver=log.get('Type');
    if driver:
        args+=['--log-driver',driver]
        for k,v in (log.get('Config') or {}).items():
            require(not any(x in k.lower() for x in ('secret','password','token','key')),'Sensitive logging driver configuration requires manual migration');args+=['--log-opt',k+'='+v]
    labels={k:v for k,v in (c.get('Labels') or {}).items() if not k.startswith('com.docker.compose.') and k not in ('org.opencontainers.image.revision','org.opencontainers.image.version')}
    for k,v in labels.items():require('\n' not in k and '\n' not in str(v) and '=' not in k,'Unsupported label')
    env=envlist(c.get('Env',[]));require(all(re.fullmatch(r'[^=\n\r]+',k) and '\n' not in v and '\r' not in v for k,v in env.items()),'Unsupported multiline environment')
    return args,env,labels

def standalone_sig(c):
    h=c['HostConfig'];cfg=c['Config'];network=h.get('NetworkMode','default');network='bridge' if network in ('default','bridge') else network
    aliases=[]
    for name,n in (c.get('NetworkSettings',{}).get('Networks') or {}).items():
        aliases.append((name,sorted(a for a in (n.get('Aliases') or []) if a not in (c['Id'],c['Id'][:12],c['Name'].lstrip('/'),cfg.get('Hostname')))))
    labels={k:v for k,v in (cfg.get('Labels') or {}).items() if not k.startswith('com.docker.compose.') and k not in ('org.opencontainers.image.revision','org.opencontainers.image.version')}
    return (cfg.get('User'),cfg.get('Domainname'),envlist(cfg.get('Env',[])),sorted((m['Destination'],m['Source'],m['RW'],m.get('Propagation',''),m['Type']) for m in c.get('Mounts',[])),h.get('PortBindings') or {},h.get('RestartPolicy'),network,sorted(aliases),labels,h.get('LogConfig'),tuple(h.get('MaskedPaths') or []),tuple(h.get('ReadonlyPaths') or []),h.get('Runtime','runc'),h.get('CgroupnsMode','private'),h.get('IpcMode','private'),h.get('ShmSize',67108864))


# The approved image gained one OCI metadata label; it is not an operator setting.
# Everything else remains part of the strict signature. In particular custom
# labels, changed bind permissions, ports, network and security are never masked.
SIGNATURE_FIELDS=('user','domainname','environment','mounts','published ports','restart policy','network mode','network aliases','labels','logging','masked paths','readonly paths','runtime','cgroup namespace','IPC mode','shared-memory size')
OCI_LICENSE='org.opencontainers.image.licenses'
def expected_standalone_signature(before,new_image):
    expected=list(before);labels=dict(before[8]);new_labels=new_image.get('Config',{}).get('Labels') or {}
    if OCI_LICENSE not in labels and new_labels.get(OCI_LICENSE)=='GPL-3.0-only':
        labels[OCI_LICENSE]='GPL-3.0-only'
    expected[8]=labels
    return tuple(expected)

def require_standalone_signature(actual,expected,*,pending=False):
    differences=[label for index,label in enumerate(SIGNATURE_FIELDS) if (not pending or index!=7) and actual[index]!=expected[index]]
    require(not differences,('Standalone create settings differ; no migration started' if pending else 'Standalone configuration differs after recreate')+': '+', '.join(differences))

def probe_standalone(args,env_path,label_path,new,expected,probe_name):
    # Docker create performs no application startup. Existing named volumes are
    # mounted with volume-nocopy, and bind mounts are preserved from live inspect.
    # Run an isolated, stopped candidate before touching the live container.
    created=False
    try:
        run('docker','create','--name',probe_name,'--hostname','spdnote','--env-file',str(env_path),'--label-file',str(label_path),*args,new);created=True
        candidate=inspect(probe_name)
        require(not candidate['State'].get('Running'),'Standalone probe unexpectedly running')
        require(candidate['Image']==new and candidate['Config']['Hostname']=='spdnote','Standalone probe image or hostname differs')
        require_standalone_signature(standalone_sig(candidate),expected,pending=True)
    finally:
        if created:run('docker','rm',probe_name)

def backup_stopped(name, backupdir, image):
    with open(backupdir/'data.tar.partial','wb') as f:
        subprocess.run(['docker','cp',name+':/data/.','-'],stdout=f,stderr=subprocess.PIPE,check=True);f.flush();os.fsync(f.fileno())
    with tarfile.open(backupdir/'data.tar.partial') as tar:
        found=False
        for m in tar:
            if m.name.endswith('/spdnote.sqlite') or m.name=='spdnote.sqlite':
                f=tar.extractfile(m);require(f and f.read(16)==b'SQLite format 3\x00','Backup SQLite header invalid');found=True
        require(found,'Backup misses SQLite')
    (backupdir/'data.tar.partial').replace(backupdir/'data.tar');(backupdir/'image-id.txt').write_text(image)

def deploy_standalone(old,old_name,sha):
    old_image=inspect(old['Image']);args,env,labels=standalone_plan(old,old_image);before=standalone_sig(old)
    if len(sys.argv)>3 and sys.argv[3]=='--check':print('Preflight only: standalone inspect, origin, mounts, ports and network verified. No changes.');return
    state=P.home()/'.spdnote'/'deploy'/'standalone';state.mkdir(parents=True,exist_ok=True,mode=0o700);os.chmod(state,0o700)
    new='spdnote:dev-'+sha;rollback='spdnote:rollback-'+old['Id'][7:19];old_rollback='spdnote-rollback-'+old['Id'][7:19]
    run('docker','build','--label','org.opencontainers.image.revision='+sha,'--label','org.opencontainers.image.version=0.9.5-beta.1','-t',new,'.',capture=False)
    ni=inspect(new);require(ni['Config']['Labels'].get('org.opencontainers.image.revision')==sha,'Image SHA mismatch');expected=expected_standalone_signature(before,ni);run('docker','tag',old['Image'],rollback)
    require(inspect(old_name)['Id']==old['Id'] and standalone_sig(inspect(old_name))==before,'Live standalone container changed; no deployment')
    backupdir=state/('backup-'+time.strftime('%Y%m%d-%H%M%S'));backupdir.mkdir(mode=0o700)
    stopped=False;renamed=False;created=False;started=False
    # Keep secrets out of command-line arguments and terminal output. Private temp env/label files erased below.
    with tempfile.TemporaryDirectory(dir=state) as d:
        ep=P(d)/'env';lp=P(d)/'labels';ep.write_text(''.join(k+'='+v+'\n' for k,v in env.items()));lp.write_text(''.join(k+'='+str(v)+'\n' for k,v in labels.items()));os.chmod(ep,0o600);os.chmod(lp,0o600)
        try:
            probe_standalone(args,ep,lp,ni['Id'],expected,'spdnote-probe-'+P(d).name)
            require(inspect(old_name)['Id']==old['Id'] and standalone_sig(inspect(old_name))==before,'Live standalone container changed; no deployment')
            run('docker','stop','--time','30',old_name);stopped=True;backup_stopped(old_name,backupdir,old['Image'])
            # Old container retains the same volumes; disable restart to prevent it writing them after host reboot.
            run('docker','update','--restart=no',old_name);run('docker','rename',old_name,old_rollback);renamed=True
            run('docker','create','--name','spdnote','--hostname','spdnote','--env-file',str(ep),'--label-file',str(lp),*args,ni['Id']);created=True
            # Compare settings prior to first process start, except network endpoint aliases assigned on start.
            pending=inspect('spdnote');require(pending['Image']==ni['Id'] and pending['Config']['Hostname']=='spdnote','Standalone create image or hostname differs; no migration started');require_standalone_signature(standalone_sig(pending),expected,pending=True)
            started=True;run('docker','start','spdnote')
            for i in range(90):
                current=inspect('spdnote');health=current['State'].get('Health',{}).get('Status')
                if current['State'].get('Running') and health=='healthy':break
                if not current['State'].get('Running'):raise RuntimeError('New standalone container failed to start')
                time.sleep(1)
            else:raise RuntimeError('New standalone healthcheck did not become healthy')
            require_standalone_signature(standalone_sig(current),expected);require(current['Image']==ni['Id'] and current['Config']['Hostname']=='spdnote','Standalone image or hostname differs after recreate')
            print('SPDnote 0.9.5-beta.1 ready for local acceptance; SHA '+sha+'; backup: '+str(backupdir)+'; stopped rollback container: '+old_rollback)
        except Exception:
            if started:
                try:run('docker','stop','--time','30','spdnote')
                except Exception:pass
                print('New instance stopped; prior container '+old_rollback+' and full backup '+str(backupdir)+' retained. Restore prior data before starting old image.',file=sys.stderr)
            elif stopped:
                if created:run('docker','rm','spdnote')
                if renamed:run('docker','rename',old_rollback,old_name)
                restart=old['HostConfig']['RestartPolicy'];policy=restart['Name'] or 'no';n=restart.get('MaximumRetryCount',0);run('docker','update','--restart='+policy+(':'+str(n) if policy=='on-failure' and n else ''),old_name);run('docker','start',old_name)
            raise

def main():
    sha=sys.argv[1];require(re.fullmatch('[a-f0-9]{40}',sha),'Invalid SHA');require(json.loads(P('package.json').read_text())['version']=='0.9.5-beta.1','Unexpected version')
    try:old=inspect('spdnote')
    except subprocess.CalledProcessError:old=inspect('spdnote-dev')
    old_name=old['Name'].lstrip('/');require(old_name in ('spdnote','spdnote-dev') and old['State']['Running'],'Existing running spdnote required')
    env=envlist(old['Config']['Env']);origin=env.get('BASE_URL','');parsed=urlsplit(origin);require(parsed.scheme in ('http','https') and parsed.hostname and not parsed.username and not parsed.password and parsed.path in ('','/') and not parsed.query and not parsed.fragment,'Missing or invalid current BASE_URL');expected=sys.argv[2] if len(sys.argv)>2 else '';require(not expected or origin.rstrip('/')==expected.rstrip('/'),'BASE_URL differs from explicitly expected origin')
    require(old['Config']['Hostname'] in ('spdnote','spdnote-dev'),'Unexpected hostname')
    mount=[m for m in old['Mounts'] if m['Destination']=='/data'];require(len(mount)==1 and mount[0]['RW'],'Missing writable /data')
    labels=old['Config'].get('Labels') or {};project=labels.get('com.docker.compose.project');service=labels.get('com.docker.compose.service');paths=labels.get('com.docker.compose.project.config_files','').split(',');
    if not any(k.startswith('com.docker.compose.') for k in labels):return deploy_standalone(old,old_name,sha)
    require(project and service and all(paths),'Incomplete Compose labels: no changes made')
    state=P.home()/'.spdnote'/'deploy'/project;state.mkdir(parents=True,exist_ok=True,mode=0o700);os.chmod(state,0o700)
    override=state/'image-override.json';source_files=[resolve_file(x) for x in paths if P(x)!=override];require(source_files,'No original compose')
    workdir=source_files[0].parent;args=['docker','compose','--project-name',project,'--project-directory',str(workdir)]
    e=labels.get('com.docker.compose.project.environment_file');ifiles=[resolve_file(x) for x in e.split(',')] if e else [p for p in (workdir/'.env',workdir/'stack.env') if p.is_file()];require(len(ifiles)<=1,'Ambiguous compose environment');
    if ifiles:args+=['--env-file',str(ifiles[0])]
    for path in source_files: args+=['-f',str(path)]
    # Compare rendered manifest against actual baseline before any live change.
    baseline_args=args+(['-f',str(override)] if override.exists() and str(override) in paths else []);cfg=json.loads(run(*baseline_args,'config','--format','json'))['services'][service];require(cfg.get('container_name')==old_name,'Container name changed');require(str(cfg.get('hostname',''))==old['Config']['Hostname'],'Hostname changed');require(cfg.get('environment',{}).get('BASE_URL')==origin,'Rendered BASE_URL differs')
    image_defaults=envlist(inspect(old['Image'])['Config'].get('Env',[]));expected_env={**image_defaults,**{k:str(v) for k,v in (cfg.get('environment') or {}).items()}};require(expected_env==env,'Rendered environment differs from live container')
    actual_mounts={m['Destination']:m for m in old['Mounts']};require(set(actual_mounts)=={v['target'] for v in cfg.get('volumes',[])},'Mount destinations differ')
    for v in cfg.get('volumes',[]):
        a=actual_mounts[v['target']];require(v.get('read_only',False)!=a['RW'],'Mount mode differs');require(v['type']==a['Type'],'Mount type differs');
        if v['type']=='bind':require(P(v['source']).resolve()==P(a['Source']).resolve(),'Bind source differs')
        elif v['type']=='volume':require(v['source']==a['Name'] or project+'_'+v['source']==a['Name'],'Volume source differs')
    # Compare port bindings, restart, and explicit network mode before building or touching service.
    declared_ports=[]
    for port in cfg.get('ports',[]):
        declared_ports.append((str(port['target'])+'/'+port.get('protocol','tcp'),str(port.get('published','')),port.get('host_ip','') or ''))
    actual_ports=[(k,str(b['HostPort']),b.get('HostIp','') or '') for k,bindings in (old['HostConfig']['PortBindings'] or {}).items() for b in bindings]
    require(sorted(declared_ports)==sorted(actual_ports),'Published port binding differs')
    require(cfg.get('restart','no').split(':',1)[0]==old['HostConfig']['RestartPolicy']['Name'],'Restart policy differs')
    if cfg.get('network_mode'):require(cfg['network_mode']==old['HostConfig']['NetworkMode'],'Network mode differs')
    if len(sys.argv)>3 and sys.argv[3]=='--check':
        print('Preflight only: live Compose, origin, mounts and port bindings verified. No changes.');return
    before=signature(old);target=('spdnote',*before[1:]);new='spdnote:dev-'+sha;rollback='spdnote:rollback-'+old['Id'][7:19];
    run('docker','build','--label','org.opencontainers.image.revision='+sha,'--label','org.opencontainers.image.version=0.9.5-beta.1','-t',new,'.',capture=False)
    require(inspect(new)['Config']['Labels'].get('org.opencontainers.image.revision')==sha,'Image SHA mismatch');run('docker','tag',old['Image'],rollback)
    require(inspect(old_name)['Id']==old['Id'] and signature(inspect(old_name))==before,'Live container changed; no deployment')
    backupdir=state/('backup-'+time.strftime('%Y%m%d-%H%M%S'));backupdir.mkdir(mode=0o700);prior=override.read_bytes() if override.exists() else None
    stopped=False;recreated=False
    def set_image(image):
        temp=override.with_suffix('.tmp');temp.write_text(json.dumps({'services':{service:{'image':image,'container_name':'spdnote','hostname':'spdnote'}}}));os.chmod(temp,0o600);temp.replace(override)
    def up(image):
        set_image(image);run(*args,'-f',str(override),'up','-d','--no-deps','--force-recreate','--no-build','--pull','never','--wait','--wait-timeout','90',service,capture=False)
    try:
        run('docker','stop','--time','30',old_name);stopped=True
        # Docker copy, stopped SQLite/WAL plus all attachments/config. No secret output.
        with open(backupdir/'data.tar.partial','wb') as f: subprocess.run(['docker','cp',old_name+':/data/.','-'],stdout=f,stderr=subprocess.PIPE,check=True);f.flush();os.fsync(f.fileno())
        with tarfile.open(backupdir/'data.tar.partial') as tar:
            found=False
            for m in tar:
                if m.name.endswith('/spdnote.sqlite') or m.name=='spdnote.sqlite':
                    f=tar.extractfile(m); require(f and f.read(16)==b'SQLite format 3\x00','Backup SQLite header invalid');found=True
            require(found,'Backup misses SQLite')
        (backupdir/'data.tar.partial').replace(backupdir/'data.tar');(backupdir/'image-id.txt').write_text(old['Image'])
        recreated=True;up(new);current=inspect('spdnote');require(signature(current)==target,'Live settings differ after recreate');require(current['Image']==inspect(new)['Id'] and current['State']['Health']['Status']=='healthy','Image or health mismatch');print('SPDnote 0.9.5-beta.1 ready for local acceptance; SHA '+sha+'; backup: '+str(backupdir))
    except Exception:
        if recreated:
            # Never start an older binary against migrated data, or overwrite potential post-upgrade writes.
            try:run('docker','stop','--time','30','spdnote')
            except Exception:pass
            print('New instance stopped to prevent additional changes. Old image '+rollback+' and full backup '+str(backupdir)+' retained. Restore the complete backup before running old image; no automatic data rollback.',file=sys.stderr)
        elif stopped:
            if prior is not None: override.write_bytes(prior)
            elif override.exists():override.unlink()
            run('docker','start',old_name,capture=False)
        raise
if __name__=='__main__':
    try:main()
    except Exception as e:
        # Never echo detailed compose, env or secret values from subprocess exceptions.
        print(str(e) if isinstance(e,RuntimeError) else 'Deployment aborted; inspect local Docker/Compose status.',file=sys.stderr);sys.exit(1)
