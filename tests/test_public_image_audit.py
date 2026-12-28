import importlib.util, io, pathlib, tarfile, tempfile, unittest, sys
p=pathlib.Path(__file__).resolve().parents[1]/'scripts'/'audit-public-image.py'
spec=importlib.util.spec_from_file_location('image_audit',p);audit=importlib.util.module_from_spec(spec);spec.loader.exec_module(audit)
def make_tar(entries):
 b=io.BytesIO()
 with tarfile.open(fileobj=b,mode='w') as t:
  for name,data in entries.items():
   info=tarfile.TarInfo(name);info.size=len(data);t.addfile(info,io.BytesIO(data))
 b.seek(0);return tarfile.open(fileobj=b,mode='r:')
class TestImageAudit(unittest.TestCase):
 def test_clean_and_tampered_file(self):
  with tempfile.TemporaryDirectory() as d:
   p=pathlib.Path(d)/'app.js';p.write_bytes(b'const port=8080; const url="http://localhost";')
   expected={'app/public/app.js':p}
   self.assertEqual(audit.verify_flat(make_tar({'app/public/app.js':p.read_bytes()}),expected),1)
   with self.assertRaisesRegex(ValueError,'application-file-digest-mismatch'):audit.verify_flat(make_tar({'app/public/app.js':b'new data'}),expected)
   with self.assertRaisesRegex(ValueError,'unexpected-data-state'):audit.verify_flat(make_tar({'data/notes.sqlite':b'sensitive'}),{})
 def test_private_patterns_not_values(self):
  for example in (b'https://device.private.local',b'192.168.5.17',b'password="private-value-123"',b'-----BEGIN PRIVATE KEY-----',b'person@private.example',b'/home/personal/private',b'ghp_abcdefghijklmnopqrstuvwxyz12345'):
   result=audit.findings(example,'fixture');self.assertTrue(result);self.assertNotIn(example.decode(),str(result))
  self.assertEqual(audit.findings(b'http://127.0.0.1:8080 user@example.test password="new-password"','fixture'),[])
 def test_deleted_layer_secrets_and_unsafe_paths(self):
  with self.assertRaisesRegex(ValueError,'layer-holds-data-state'):audit.verify_layer(make_tar({'data/deleted.db':b'x'}),{})
  with self.assertRaisesRegex(ValueError,'unexpected-app-file'):audit.verify_layer(make_tar({'app/private.txt':b'x'}),{})
  with self.assertRaisesRegex(ValueError,'unsafe-tar-entry'):audit.verify_layer(make_tar({'app/../../escape':b'x'}),{})
 def test_configuration_rejects_secret_env(self):
  image={'Os':'linux','Architecture':'amd64','Config':{'Labels':{'org.opencontainers.image.revision':'a'*40,'org.opencontainers.image.version':'0.9.5-beta.1'},'Env':['NODE_ENV=production','DATA_DIR=/data','PORT=8080'],'User':'node','Volumes':{'/data':{}},'WorkingDir':'/app','Cmd':['node','src/server.mjs'],'ExposedPorts':{'8080/tcp':{}}}}
  audit.verify_config(image,'amd64','a'*40)
  image['Config']['Env'].append('SECRET=private-secret')
  with self.assertRaisesRegex(ValueError,'unexpected-image-environment-variable'):audit.verify_config(image,'amd64','a'*40)
if __name__=='__main__':unittest.main()
