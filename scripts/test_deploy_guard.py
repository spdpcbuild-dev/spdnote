import copy, json, tempfile, pathlib, unittest, sys
from unittest.mock import patch
import deploy_local_dev as deploy
class Guards(unittest.TestCase):
 def test_valid_preflight_and_origin_or_mount_drift(self):
  with tempfile.TemporaryDirectory() as d:
   root=pathlib.Path(d);file=root/'compose.yaml';file.touch();mount=root/'data';mount.mkdir()
   base={'Name':'/spdnote-dev','Id':'sha256:'+'1'*64,'Image':'sha256:'+'2'*64,'State':{'Running':True},'Config':{'Hostname':'spdnote-dev','Env':['BASE_URL=https://test.example','NODE_ENV=production'], 'Labels':{'com.docker.compose.project':'notes','com.docker.compose.service':'spdnote','com.docker.compose.project.config_files':str(file)}},'Mounts':[{'Destination':'/data','Source':str(mount),'RW':True,'Type':'bind'}], 'HostConfig':{'PortBindings':{'8080/tcp':[{'HostIp':'127.0.0.1','HostPort':'3345'}]},'RestartPolicy':{'Name':'unless-stopped'},'NetworkMode':'notes_default'}}
   config={'services':{'spdnote':{'container_name':'spdnote-dev','hostname':'spdnote-dev','environment':{'BASE_URL':'https://test.example'},'volumes':[{'target':'/data','source':str(mount),'type':'bind','read_only':False}],'ports':[{'target':8080,'published':'3345','host_ip':'127.0.0.1'}],'restart':'unless-stopped'}}}
   def inspect(name):
    if name=='spdnote':raise deploy.subprocess.CalledProcessError(1,'inspect')
    return base if name=='spdnote-dev' else {'Config':{'Env':['NODE_ENV=production']}}
   def run(*a,**kw):
    assert a[0:2]==('docker','compose') and 'config' in a, f'Unexpected operation {a}'
    return json.dumps(config)
   with patch.object(deploy,'inspect',inspect),patch.object(deploy,'run',run),patch.object(deploy.P,'home',return_value=root),patch.object(sys,'argv',['deploy','a'*40,'https://test.example','--check']):
    deploy.main();config['services']['spdnote']['environment']['BASE_URL']='https://wrong.example'
    with self.assertRaisesRegex(RuntimeError,'BASE_URL'):deploy.main()
    config['services']['spdnote']['environment']['BASE_URL']='https://test.example';config['services']['spdnote']['volumes'][0]['read_only']=True
    with self.assertRaisesRegex(RuntimeError,'Mount mode'):deploy.main()
 def test_standalone_inspect_reconstruct_and_fail_closed(self):
  old={'Name':'/spdnote','Id':'sha256:'+'1'*64,'Image':'sha256:'+'2'*64,'State':{'Running':True},'Config':{'Hostname':'spdnote','Env':['BASE_URL=https://test.example','SECRET=private'], 'Labels':{'custom.label':'value'},'User':'node','Cmd':['node','src/server.mjs'],'WorkingDir':'/app','ExposedPorts':{'8080/tcp':{}}},'Mounts':[{'Destination':'/data','Source':'/srv/example/notes','RW':True,'Type':'bind','Propagation':'rprivate','Mode':'rw'}], 'HostConfig':{'PortBindings':{'8080/tcp':[{'HostIp':'192.0.2.10','HostPort':'3345'}]},'RestartPolicy':{'Name':'unless-stopped','MaximumRetryCount':0},'NetworkMode':'custom'},'NetworkSettings':{'Networks':{'custom':{'Aliases':['spdnote','notes'], 'IPAMConfig':None,'DriverOpts':None}}}}
  img={'Config':{k:old['Config'].get(k) for k in ('Entrypoint','Cmd','WorkingDir','StopSignal','StopTimeout','Healthcheck','Shell')}}
  args,env,labels=deploy.standalone_plan(old,img);self.assertIn('192.0.2.10:3345:8080/tcp',args);self.assertIn('type=bind,source=/srv/example/notes,target=/data,bind-propagation=rprivate',args);self.assertIn('notes',args);self.assertEqual(env['SECRET'],'private');self.assertNotIn('private',args);self.assertEqual(labels,{'custom.label':'value'})
  with patch.object(deploy,'inspect',side_effect=lambda name:old if name=='spdnote' else img),patch.object(deploy,'run',side_effect=AssertionError('unexpected mutating call')),patch.object(sys,'argv',['deploy','a'*40,'https://test.example','--check']):deploy.main()
  old['HostConfig']['Privileged']=True
  with self.assertRaisesRegex(RuntimeError,'Privileged'):deploy.standalone_plan(old,img)
  old['HostConfig']['Privileged']=False;old['NetworkSettings']['Networks']['custom']['IPAMConfig']={'IPv4Address':'192.0.2.1'}
  with self.assertRaisesRegex(RuntimeError,'Static addressing'):deploy.standalone_plan(old,img)

 def test_license_metadata_transition_is_exact(self):
  old={'Name':'/spdnote','Id':'a'*64,'Config':{'User':'node','Hostname':'spdnote','Env':['BASE_URL=https://test.example','SECRET=private'],'Labels':{'operator.label':'preserve'}},'Mounts':[{'Destination':'/data','Source':'/srv/example/notes','RW':True,'Type':'bind','Propagation':'rprivate'}],'HostConfig':{'PortBindings':{'8080/tcp':[{'HostIp':'192.0.2.10','HostPort':'3345'}]},'RestartPolicy':{'Name':'unless-stopped','MaximumRetryCount':0},'NetworkMode':'custom','LogConfig':{'Type':'json-file','Config':{}},'MaskedPaths':['/proc/kcore'],'ReadonlyPaths':['/proc/sys'],'Runtime':'runc','CgroupnsMode':'private','IpcMode':'private','ShmSize':67108864},'NetworkSettings':{'Networks':{'custom':{'Aliases':['spdnote','notes']}}}}
  before=deploy.standalone_sig(old);image={'Config':{'Labels':{deploy.OCI_LICENSE:'GPL-3.0-only','org.opencontainers.image.revision':'b'*40}}}
  expected=deploy.expected_standalone_signature(before,image)
  pending=copy.deepcopy(old);pending['Name']='/spdnote-probe-fixture';pending['Id']='c'*64;pending['Config']['Labels'][deploy.OCI_LICENSE]='GPL-3.0-only';pending['NetworkSettings']['Networks']['custom']['Aliases']=[]
  sig=deploy.standalone_sig(pending);deploy.require_standalone_signature(sig,expected,pending=True)
  with self.assertRaisesRegex(RuntimeError,'network aliases'):deploy.require_standalone_signature(sig,expected)
  pending['Name']='/spdnote';pending['NetworkSettings']['Networks']['custom']['Aliases']=['spdnote','notes'];deploy.require_standalone_signature(deploy.standalone_sig(pending),expected)
  for change,field in [(lambda c:c['Config']['Labels'].update({'operator.label':'changed'}),'labels'),(lambda c:c['Config']['Labels'].update({'arbitrary.new':'unexpected'}),'labels'),(lambda c:c['Config']['Labels'].update({deploy.OCI_LICENSE:'not-expected'}),'labels'),(lambda c:c['Config']['Env'].append('EXTRA=private'),'environment'),(lambda c:c['Mounts'][0].update({'RW':False}),'mounts'),(lambda c:c['HostConfig'].update({'ReadonlyPaths':[]}),'readonly paths'),(lambda c:c['HostConfig']['PortBindings']['8080/tcp'][0].update({'HostIp':'0.0.0.0'}),'published ports')]:
   bad=copy.deepcopy(pending);change(bad)
   with self.assertRaisesRegex(RuntimeError,field) as failure:deploy.require_standalone_signature(deploy.standalone_sig(bad),expected,pending=True)
   self.assertNotIn('private',str(failure.exception));self.assertNotIn('unexpected',str(failure.exception))
  custom=copy.deepcopy(old);custom['Config']['Labels'][deploy.OCI_LICENSE]='operator-supplied';custom_before=deploy.standalone_sig(custom)
  self.assertEqual(deploy.expected_standalone_signature(custom_before,image),custom_before)
  self.assertEqual(deploy.expected_standalone_signature(before,{'Config':{'Labels':{deploy.OCI_LICENSE:'different'}}}),before)
 def test_probe_rejects_drift_before_any_stop_and_cleans_up(self):
  # Use a minimal synthetic signature; verify only create/inspect/rm happen.
  expected=(None,None,{},[],{},None,'bridge',[],{},None,(),(),'runc','private','private',67108864)
  actual=list(expected);actual[8]={'unexpected':'private-value'};calls=[]
  def run(*a,**kw):
   calls.append(a);self.assertEqual(a[:2],('docker','create') if len(calls)==1 else ('docker','rm'))
  with patch.object(deploy,'run',run),patch.object(deploy,'inspect',return_value={'State':{'Running':False},'Image':'image','Config':{'Hostname':'spdnote'}}),patch.object(deploy,'standalone_sig',return_value=tuple(actual)):
   with self.assertRaisesRegex(RuntimeError,'labels') as failure:deploy.probe_standalone([],pathlib.Path('env'),pathlib.Path('labels'),'image',expected,'spdnote-probe-fixture')
  self.assertEqual(len(calls),2);self.assertNotIn('private-value',str(failure.exception))

if __name__=='__main__':unittest.main()
