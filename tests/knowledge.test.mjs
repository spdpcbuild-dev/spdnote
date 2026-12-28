import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {createApp} from '../src/server.mjs';

const password='knowledge-test-password';
const block=v=>({t:'p',c:[{t:'text',v}]});
async function withApp(fn){
 const dir=mkdtempSync(join(tmpdir(),'spdnote-knowledge-'));let app;
 try{
  app=createApp({dataDir:dir});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+app.server.address().port;
  const ask=async(path,method='GET',data,headers={})=>{const r=await fetch(base+'/api/v1'+path,{method,headers:{'Content-Type':'application/json',...headers},...(data===undefined?{}:{body:JSON.stringify(data)})});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}};
  const session=r=>({cookie:r.cookie,'x-spdnote-csrf':r.data.csrf});
  const admin=await ask('/setup','POST',{email:'owner@example.test',name:'Owner',password});assert.equal(admin.status,201);
  const a=session(admin);
  const invite=await ask('/invites','POST',{email:'guest@example.test'},a);assert.equal(invite.status,201);
  const token=new URLSearchParams(new URL(invite.data.link).hash.slice(1)).get('invite');
  const guest=await ask('/register','POST',{email:'guest@example.test',name:'Guest',password,invite:token});assert.equal(guest.status,201);
  await fn({app,base,ask,a,g:session(guest),owner:admin.data.user.id,guest:guest.data.user.id});
 }finally{if(app)await app.close();rmSync(dir,{recursive:true,force:true})}
}
async function createBook(ask,a,title){const r=await ask('/notebooks','POST',{title,colour:'blue'},a);assert.equal(r.status,201);return r.data}
async function createPage(ask,a,b,title,kind='note',doc=[block('fixture')],tasks=[]){const r=await ask('/sections/'+b.sectionId+'/pages','POST',{title,kind,doc,tasks},a);assert.equal(r.status,201,JSON.stringify(r.data));return r.data.id}
const knowledge='/knowledge';
test('tags, explicit and inline links, backlinks, search, capture and private ACL/locked PIN',async()=>withApp(async({ask,a,g,guest,base})=>{
 const privateBook=await createBook(ask,a,'Private book'),sharedBook=await createBook(ask,a,'Shared book');
 const privatePid=await createPage(ask,a,privateBook,'Hidden note','note',[block('SECRETWORD')]);
 const sharedPid=await createPage(ask,a,sharedBook,'Public in shared scope','note',[block('Shared content')]);
 assert.equal((await ask('/notebooks/'+sharedBook.id+'/members','PUT',{userId:guest,permission:'read'},a)).status,200);
 for(const tag of ['Security','security'])assert.equal((await ask(knowledge+'/pages/'+privatePid+'/tags','POST',{tag},a)).status,200);
 assert.equal((await ask(knowledge+'/pages/'+sharedPid+'/tags','POST',{tag:'SharedTag'},a)).status,200);
 const t=await ask(knowledge+'/tags','GET',undefined,a);assert.equal(t.data.tags.filter(x=>x.tag.toLowerCase()==='security').length,1);
 assert.equal((await ask(knowledge+'/tags','GET',undefined,g)).data.tags.some(x=>x.tag.toLowerCase()==='security'),false);
 assert.equal((await ask(knowledge+'/pages/'+privatePid,'GET',undefined,g)).status,404);
 assert.equal((await ask(knowledge+'/pages/'+sharedPid+'/tags','POST',{tag:'unauthorized'},g)).status,403);
 assert.equal((await ask(knowledge+'/pages/'+sharedPid+'/links','POST',{targetId:privatePid},a)).status,200);
 const ownLinks=(await ask(knowledge+'/pages/'+sharedPid,'GET',undefined,a)).data;
 assert.equal(ownLinks.outgoing[0].id,privatePid);
 assert.equal((await ask(knowledge+'/pages/'+privatePid,'GET',undefined,a)).data.incoming[0].id,sharedPid);
 assert.deepEqual((await ask(knowledge+'/pages/'+sharedPid,'GET',undefined,g)).data.outgoing,[]);
 assert.equal((await ask(knowledge+'/search?q=SECRETWORD','GET',undefined,g)).data.total,0);
 assert.equal((await ask(knowledge+'/search?q=SECRETWORD','GET',undefined,a)).data.total,1);
 assert.equal((await ask(knowledge+'/search?tag=Security','GET',undefined,g)).data.total,0);
 const captured=await ask(knowledge+'/capture','POST',{sectionId:sharedBook.sectionId,title:'Capture fixture',text:'Clipboard fixture only',source:'https://example.test/no-fetch'},a);
 assert.equal(captured.status,201);
 const read=await ask('/pages/'+captured.data.id,'GET',undefined,a);assert.equal(read.data.doc.at(-1).c[0].href,'https://example.test/no-fetch');
 assert.equal((await ask(knowledge+'/capture','POST',{sectionId:sharedBook.sectionId,title:'Denied',text:'x'},g)).status,403);
 assert.equal((await ask(knowledge+'/capture','POST',{sectionId:sharedBook.sectionId,title:'Denied',text:'x',source:'javascript:alert(1)'},a)).status,422);
 // Link in real editor AST produces backlinks without a separately maintained index.
 const p=await ask('/pages/'+sharedPid,'GET',undefined,a);
 const localPath='/notebooks/'+privateBook.id+'/sections/'+privateBook.sectionId+'/pages/'+privatePid;
 const updated=await ask('/pages/'+sharedPid,'PATCH',{title:p.data.title,doc:[{t:'p',c:[{t:'a',href:localPath,c:[{t:'text',v:'Local reference'}]}]}],kind:p.data.kind,tasks:p.data.tasks,revision:p.data.revision,mutationId:randomUUID()},a);
 assert.equal(updated.status,200,JSON.stringify(updated.data));
 assert.equal((await ask(knowledge+'/pages/'+sharedPid+'/links','DELETE',{targetId:privatePid},a)).status,200);
 assert.equal((await ask(knowledge+'/pages/'+sharedPid,'GET',undefined,a)).data.outgoing[0].explicit,false);
 assert.equal((await ask(knowledge+'/pages/'+sharedPid,'GET',undefined,g)).data.outgoing.length,0);
 const pin=await ask('/notebooks/'+privateBook.id+'/pin','PUT',{pin:'1234',minutes:1},a);assert.equal(pin.status,200,JSON.stringify(pin.data));
 await ask('/notebooks/'+privateBook.id+'/lock','POST',{},a);
 assert.equal((await ask(knowledge+'/pages/'+privatePid,'GET',undefined,a)).status,423);
 assert.equal((await ask(knowledge+'/search?q=SECRETWORD','GET',undefined,a)).data.total,0);
 assert.equal((await ask(knowledge+'/pages/'+sharedPid,'GET',undefined,a)).data.outgoing.length,0);
 await ask('/notebooks/'+privateBook.id+'/unlock','POST',{pin:'1234'},a);
 assert.equal((await ask(knowledge+'/search?q=SECRETWORD','GET',undefined,a)).data.total,1);
}));
test('global tasks, authorised assignment, filters, revision conflict, repeating checklist leaves original intact',async()=>withApp(async({ask,a,g,guest})=>{
 const book=await createBook(ask,a,'Checks');
 assert.equal((await ask('/notebooks/'+book.id+'/members','PUT',{userId:guest,permission:'write'},a)).status,200);
 const task={id:randomUUID(),label:'Synthetic check',done:true,result:'ok',note:'previous measurement'};
 const pid=await createPage(ask,a,book,'Acceptance','test',[block('Test')],[task]);
 const data=await ask(knowledge+'/tasks?status=done','GET',undefined,a);
 assert.equal(data.data.items.length,1);
 assert.equal((await ask(knowledge+'/tasks/'+pid+'/'+task.id,'PATCH',{priority:'high',due:'2026-12-30',assignee:guest,revision:0},a)).status,200);
 assert.equal((await ask(knowledge+'/tasks/'+pid+'/'+task.id,'PATCH',{priority:'low',revision:0},a)).status,409);
 assert.equal((await ask(knowledge+'/tasks/'+pid+'/'+task.id,'PATCH',{due:'2026-02-31',revision:1},a)).status,422);
 const mine=await ask(knowledge+'/tasks?assignee=me&priority=high&status=done','GET',undefined,g);
 assert.equal(mine.data.total,1);assert.equal(mine.data.items[0].assignee.id,guest);
 assert.equal((await ask(knowledge+'/pages/'+pid+'/tags','POST',{tag:'Regression'},a)).status,200);
 const repeat=await ask(knowledge+'/pages/'+pid+'/repeat','POST',{title:'Next acceptance'},a);assert.equal(repeat.status,201,JSON.stringify(repeat.data));
 const copy=await ask('/pages/'+repeat.data.id,'GET',undefined,a);assert.equal(copy.data.tasks[0].done,false);assert.equal(copy.data.tasks[0].result,'pending');assert.notEqual(copy.data.tasks[0].id,task.id);assert.equal(copy.data.tasks[0].note,'');
 assert.equal((await ask('/pages/'+pid,'GET',undefined,a)).data.tasks[0].done,true);
 assert.deepEqual((await ask(knowledge+'/pages/'+repeat.data.id,'GET',undefined,a)).data.tags,['Regression']);
 assert.equal((await ask(knowledge+'/tasks?status=open','GET',undefined,a)).data.total,1);
 await ask('/notebooks/'+book.id+'/members','DELETE',{userId:guest},a);
 assert.equal((await ask(knowledge+'/tasks','GET',undefined,g)).data.total,0);
 assert.equal((await ask(knowledge+'/tasks/'+pid+'/'+task.id,'PATCH',{priority:'low',revision:1},g)).status,404);
}));
function syntheticPDF(){
 const stream='BT /F1 30 Tf 50 700 Td (SPDN OTE OCR ALPHA) Tj 0 -45 Td (SYNTHETIC DOCUMENT) Tj ET';
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'\nendstream'];
 let s='%PDF-1.4\n',offsets=[0];for(let i=0;i<objects.length;i++){offsets.push(Buffer.byteLength(s));s+=(i+1)+' 0 obj\n'+objects[i]+'\nendobj\n'}
 const xref=Buffer.byteLength(s);s+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';return Buffer.from(s);
}
const hasOCR=spawnSync('tesseract',['--list-langs']).stdout?.toString().includes('eng')&&spawnSync('pdftoppm',['-v']).status===0;
test('local PDF OCR, authorized search only, deleting OCR result leaves attachment', {skip:!hasOCR,timeout:60000},async()=>withApp(async({ask,a,g,base})=>{
 const b=await createBook(ask,a,'OCR');
 const pid=await createPage(ask,a,b,'Scan test');
 const p=await ask('/pages/'+pid,'GET',undefined,a);
 const resp=await fetch(base+'/api/v1/pages/'+pid+'/attachments',{method:'POST',headers:{...a,'content-type':'application/octet-stream','x-filename':'fixture.pdf','x-revision':String(p.data.revision)},body:syntheticPDF()});assert.equal(resp.status,201,await resp.clone().text());
 const upload=await resp.json();const aid=upload.attachments[0].id;
 const launched=await ask(knowledge+'/pages/'+pid+'/ocr','POST',{attachmentId:aid,language:'eng'},a);assert.equal(launched.status,202,JSON.stringify(launched.data));
 let r;for(let i=0;i<180;i++){r=await ask(knowledge+'/ocr/'+aid,'GET',undefined,a);if(!['queued','running'].includes(r.data.state))break;await new Promise(resolve=>setTimeout(resolve,200))}
 assert.equal(r.data.state,'done',JSON.stringify(r.data));assert.match(r.data.text,/SYNTHETIC DOCUMENT/i);
 assert.equal((await ask(knowledge+'/search?q=SYNTHETIC','GET',undefined,a)).data.total,1);
 assert.equal((await ask(knowledge+'/search?q=SYNTHETIC','GET',undefined,g)).data.total,0);
 assert.equal((await ask(knowledge+'/ocr/'+aid,'GET',undefined,g)).status,404);
 assert.equal((await ask(knowledge+'/ocr/'+aid,'DELETE',undefined,a)).status,200);
 assert.equal((await ask(knowledge+'/search?q=SYNTHETIC','GET',undefined,a)).data.total,0);
 assert.equal((await fetch(base+'/api/v1/attachments/'+aid,{headers:{cookie:a.cookie}})).status,200);
}));
