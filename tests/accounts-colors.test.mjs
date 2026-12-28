import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createApp} from '../src/server.mjs';
import {hashSecret} from '../src/db.mjs';
import {NOTEBOOK_COLORS} from '../public/notebook-colors.js';

const jsonHeaders={'Content-Type':'application/json'};
async function runApp(fn,prepare){
 const dir=mkdtempSync(join(tmpdir(),'spdnote-accounts-'));let app;
 try{if(prepare)await prepare(dir);app=createApp({dataDir:dir});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port;
 const request=async(path,method='GET',data,headers={})=>{const res=await fetch(base+'/api/v1'+path,{method,headers:{...jsonHeaders,...headers},...(data===undefined?{}:{body:JSON.stringify(data)})});return {status:res.status,data:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]}};
 const session=r=>({cookie:r.cookie,'x-spdnote-csrf':r.data.csrf});
 await fn({request,session,base,app});
 }finally{if(app)await app.close();rmSync(dir,{recursive:true,force:true})}
}
const password='test-password-123';

test('16 presets, custom HEX, update, dangerous colour rejection, built-in templates',async()=>runApp(async({request,session})=>{
 const admin=await request('/setup','POST',{email:'admin@example.test',name:'Admin',password});assert.equal(admin.status,201);const headers=session(admin);
 assert.equal(Object.keys(NOTEBOOK_COLORS).length,16);
 for(const colour of Object.keys(NOTEBOOK_COLORS))assert.equal((await request('/notebooks','POST',{title:colour,colour},headers)).status,201);
 const custom=await request('/notebooks','POST',{title:'Custom',colour:'#aa12f9'},headers);assert.equal(custom.status,201);
 let tree=await request('/notebooks','GET',undefined,headers),b=tree.data.notebooks.find(x=>x.id===custom.data.id);
 assert.equal(b.colour,'#AA12F9');
 assert.equal((await request('/notebooks/'+b.id,'PATCH',{title:'Changed',colour:'#000000',revision:b.revision},headers)).status,200);
 tree=await request('/notebooks','GET',undefined,headers);b=tree.data.notebooks.find(x=>x.id===custom.data.id);assert.equal(b.colour,'#000000');assert.equal(b.title,'Changed');assert.ok(tree.data.notebooks.some(x=>x.colour==='yellow'));
 for(const colour of ['red; position:fixed','#abc','constructor','#123456\n',null])assert.equal((await request('/notebooks','POST',{title:'Bad',colour},headers)).status,422);
 const templates=await request('/templates','GET',undefined,headers);assert.equal(templates.data.templates.filter(t=>t.builtin).length,10);
 for(const t of templates.data.templates.filter(t=>t.builtin)){const made=await request('/sections/'+custom.data.sectionId+'/pages','POST',{title:t.name,templateId:t.id},headers);assert.equal(made.status,201,'create '+t.id);const saved=await request('/pages/'+made.data.id,'GET',undefined,headers);assert.equal(saved.data.kind,t.kind);assert.ok(saved.data.doc.length>0);}
 const page=await request('/sections/'+custom.data.sectionId+'/pages','POST',{title:'Test',templateId:'builtin-test'},headers);assert.equal(page.status,201);
 const p=await request('/pages/'+page.data.id,'GET',undefined,headers);assert.equal(p.data.kind,'test');assert.ok(p.data.tasks.length>=4);assert.ok(p.data.tasks.every(t=>!t.done&&t.result==='pending'));
 const second=await request('/sections/'+custom.data.sectionId+'/pages','POST',{title:'Test 2',templateId:'builtin-test'},headers);assert.equal(second.status,201);const secondPage=await request('/pages/'+second.data.id,'GET',undefined,headers);assert.notEqual(secondPage.data.tasks[0].id,p.data.tasks[0].id);
}));

test('Email-bound invitation, local QR, single-use, admin revokes access and sessions',async()=>runApp(async({request,session,base})=>{
 const admin=await request('/setup','POST',{email:'admin@example.test',name:'Admin',password});assert.equal(admin.status,201);const a=session(admin);
 assert.equal((await request('/invites','POST',{email:'not-an-email'},a)).status,422);
 const invite=await request('/invites','POST',{email:'Member@Example.test',hours:24},a);assert.equal(invite.status,201);assert.equal(invite.data.email,'member@example.test');assert.match(invite.data.qr,/^data:image\/png;base64,/);assert.equal(Buffer.from(invite.data.qr.split(',')[1],'base64').subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.ok(invite.data.link.startsWith(base+'/#invite='));
 const token=new URLSearchParams(new URL(invite.data.link).hash.slice(1)).get('invite');assert.equal((await request('/invites/resolve','POST',{token})).data.email,'member@example.test');
 assert.equal((await request('/register','POST',{email:'wrong@example.test',name:'Wrong',password,invite:token})).status,403);
 const member=await request('/register','POST',{email:'member@example.test',name:'Member',password,invite:token});assert.equal(member.status,201);assert.equal(member.data.user.email,'member@example.test');const m=session(member);
 assert.equal((await request('/register','POST',{email:'member@example.test',name:'Other',password,invite:token})).status,403);assert.equal((await request('/invites/resolve','POST',{token})).status,403);
 assert.equal((await request('/admin/users','GET',undefined,m)).status,403);assert.equal((await request('/invites','POST',{email:'third@example.test'},m)).status,403);
 const users=await request('/admin/users','GET',undefined,a);assert.equal(users.data.users.length,2);
 const privateBook=await request('/notebooks','POST',{title:'Private',colour:'blue'},a);assert.equal(privateBook.status,201);assert.equal((await request('/notebooks','GET',undefined,m)).data.notebooks.length,0);
 assert.equal((await request('/notebooks/'+privateBook.data.id+'/members','PUT',{userId:member.data.user.id,permission:'read'},a)).status,200);
 assert.equal((await request('/notebooks','GET',undefined,m)).data.notebooks.length,1);
 const key=await request('/api-keys','POST',{label:'Member key',scopes:['summary:read']},m);assert.equal(key.status,201);
 assert.equal((await request('/admin/users/'+member.data.user.id,'PATCH',{disabled:true},a)).status,200);assert.equal((await request('/me','GET',undefined,m)).status,401);assert.equal((await request('/login','POST',{email:'member@example.test',password})).status,401);assert.equal((await request('/widget/summary','GET',undefined,{authorization:'Bearer '+key.data.key})).status,401);
 assert.equal((await request('/admin/users/'+admin.data.user.id,'PATCH',{disabled:true},a)).status,403);
 assert.equal((await request('/admin/users/'+member.data.user.id,'PATCH',{disabled:false},a)).status,200);assert.equal((await request('/login','POST',{email:'MEMBER@example.test',password})).status,200);assert.equal((await request('/widget/summary','GET',undefined,{authorization:'Bearer '+key.data.key})).status,401);
 const next=await request('/invites','POST',{email:'next@example.test'},a);const oldToken=new URLSearchParams(new URL(next.data.link).hash.slice(1)).get('invite');
 const refreshed=await request('/invites','POST',{email:'next@example.test'},a);assert.equal((await request('/invites/resolve','POST',{token:oldToken})).status,403);
 assert.equal((await request('/invites/'+refreshed.data.id,'DELETE',undefined,a)).status,200);
 const newToken=new URLSearchParams(new URL(refreshed.data.link).hash.slice(1)).get('invite');assert.equal((await request('/invites/resolve','POST',{token:newToken})).status,403);
 const list=await request('/invites','GET',undefined,a);assert.ok(list.data.invites.some(i=>i.status==='used'));assert.ok(list.data.invites.every(i=>!i.hash&&!i.link));
}));

test('Legacy DB: preserve old admin login, migrate invitation table and change to email',async()=>runApp(async({request,session})=>{
 const r=await request('/login','POST',{username:'admin',password});assert.equal(r.status,200);assert.equal(r.data.user.email,null);const headers=session(r);
 assert.equal((await request('/me/identity','PATCH',{email:'admin@example.test',name:'Admin',password:'wrong-password'},headers)).status,401);
 const changed=await request('/me/identity','PATCH',{email:'admin@example.test',name:'Admin',password},headers);assert.equal(changed.status,200);assert.equal(changed.data.user.id,r.data.user.id);assert.equal(changed.data.user.email,'admin@example.test');
 assert.equal((await request('/login','POST',{email:'admin@example.test',password})).status,200);
 const i=await request('/invites','POST',{email:'guest@example.test'},headers);assert.equal(i.status,201);
},async dir=>{
 const db=new DatabaseSync(join(dir,'spdnote.sqlite'));
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT NOT NULL UNIQUE COLLATE NOCASE,name TEXT NOT NULL,password TEXT NOT NULL,admin INTEGER NOT NULL,disabled INTEGER NOT NULL DEFAULT 0,theme TEXT DEFAULT 'dark',locale TEXT DEFAULT 'pl',created TEXT NOT NULL); CREATE TABLE invites(hash TEXT PRIMARY KEY,created_by TEXT REFERENCES users(id),expires INTEGER NOT NULL,used INTEGER DEFAULT 0);");
 db.prepare('INSERT INTO users(id,username,name,password,admin,created) VALUES(?,?,?,?,1,?)').run('00000000-0000-4000-8000-000000000001','admin','Admin',await hashSecret(password),new Date().toISOString());
 db.close();
}));


test('System roles, authorised promotion/demotion, admin invitations and safe account deletion',async()=>runApp(async({request,session,app})=>{
 const first=await request('/setup','POST',{email:'admin@example.test',name:'Admin',password});assert.equal(first.status,201);const a=session(first),aid=first.data.user.id;
 const inviteToken=r=>new URLSearchParams(new URL(r.data.link).hash.slice(1)).get('invite');
 const create=async(email,admin=false,headers=a)=>{
  const i=await request('/invites','POST',{email,admin},headers);assert.equal(i.status,201);assert.equal(i.data.admin,admin);
  const token=inviteToken(i);assert.equal((await request('/invites/resolve','POST',{token})).data.admin,admin);
  const r=await request('/register','POST',{email,name:email,password,invite:token,admin:true});assert.equal(r.status,201);assert.equal(r.data.user.admin,admin);return r;
 };
 const member=await create('member@example.test'),mid=member.data.user.id,m=session(member);
 for(const [path,method,data] of [
  ['/admin/users','GET'],['/admin/users/'+mid,'PATCH',{admin:true}],['/admin/users/'+aid,'DELETE',{confirmation:'admin@example.test'}],['/invites','POST',{email:'rogue@example.test',admin:true}]
 ])assert.equal((await request(path,method,data,m)).status,403);
 assert.equal((await request('/admin/users/'+aid,'PATCH',{admin:false},a)).status,403);
 assert.equal((await request('/admin/users/'+aid,'DELETE',{confirmation:'admin@example.test'},a)).status,403);
 assert.equal((await request('/admin/users/'+mid,'PATCH',{admin:'true'},a)).status,422);
 const privateBook=await request('/notebooks','POST',{title:'Private admin',colour:'blue'},a);
 const sharedBook=await request('/notebooks','POST',{title:'Member book',colour:'blue'},m);assert.equal(sharedBook.status,201);
 const page=await request('/sections/'+sharedBook.data.sectionId+'/pages','POST',{title:'Preserve content',kind:'note'},m);assert.equal(page.status,201);
 assert.equal((await request('/notebooks/'+sharedBook.data.id+'/members','PUT',{userId:aid,permission:'write'},m)).status,200);
 const key=await request('/api-keys','POST',{label:'Member key',scopes:['summary:read']},m);assert.equal(key.status,201);
 assert.equal((await request('/admin/users/'+mid,'PATCH',{admin:true},a)).status,200);
 assert.equal((await request('/me','GET',undefined,m)).status,401);
 let promoted=await request('/login','POST',{email:'member@example.test',password});assert.equal(promoted.data.user.admin,true);let mp=session(promoted);
 assert.equal((await request('/admin/users','GET',undefined,mp)).status,200);
 assert.ok(!(await request('/notebooks','GET',undefined,mp)).data.notebooks.some(b=>b.id===privateBook.data.id),'admin does not bypass notebook ACL');
 const other=await create('other@example.test',true,mp);const oid=other.data.user.id,o=session(other);
 const pending=await request('/invites','POST',{email:'pending@example.test',admin:true},mp);assert.equal(pending.status,201);
 assert.equal((await request('/admin/users/'+mid,'PATCH',{admin:false},o)).status,200);
 assert.equal((await request('/me','GET',undefined,mp)).status,401);
 assert.equal((await request('/invites/resolve','POST',{token:inviteToken(pending)})).status,403);
 promoted=await request('/login','POST',{email:'member@example.test',password});assert.equal(promoted.data.user.admin,false);mp=session(promoted);
 assert.equal((await request('/admin/users','GET',undefined,mp)).status,403);
 assert.equal((await request('/admin/users/'+mid,'DELETE',{confirmation:'wrong@example.test'},a)).status,422);
 assert.equal((await request('/admin/users/'+mid,'DELETE',{confirmation:'member@example.test'},a)).data.archivedNotebooks,1);
 assert.equal((await request('/me','GET',undefined,mp)).status,401);
 assert.equal((await request('/login','POST',{email:'member@example.test',password})).status,401);
 assert.equal((await request('/widget/summary','GET',undefined,{authorization:'Bearer '+key.data.key})).status,401);
 assert.ok(!(await request('/admin/users','GET',undefined,a)).data.users.some(u=>u.id===mid));
 assert.ok(!(await request('/users','GET',undefined,a)).data.users.some(u=>u.id===mid));
 assert.equal((await request('/pages/'+page.data.id,'GET',undefined,a)).status,404);
 assert.ok((await request('/notebooks','GET',undefined,a)).data.notebooks.some(b=>b.id===privateBook.data.id));
 const fresh=await create('member@example.test');assert.notEqual(fresh.data.user.id,mid);
 assert.equal((await request('/notebooks','GET',undefined,session(fresh))).data.notebooks.length,0);
 assert.equal((await request('/admin/users/'+oid,'DELETE',{confirmation:'other@example.test'},a)).status,200);
 assert.equal((await request('/me','GET',undefined,o)).status,401);
 assert.equal((await request('/admin/users/'+aid,'PATCH',{disabled:true},a)).status,403);
}));
