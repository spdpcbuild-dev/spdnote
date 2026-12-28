/** SPDnote knowledge features. All content stays on this server. */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { lstatSync, realpathSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { id, now, ensure, text, docText, err } from './db.mjs';

const exec = promisify(execFile);
const ids = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const priorityOrder={high:0,normal:1,low:2};
const languages=new Set(['pol','eng','pol+eng']);
const MAX_PDF_PAGES=5, MAX_OCR_BYTES=10*1024*1024, MAX_OCR_TEXT=200_000;
const workers=new WeakMap();
const qint=(value, fallback, min, max)=>{const n=value===null?fallback:Number(value);ensure(Number.isInteger(n)&&n>=min&&n<=max,422,'invalid_page');return n};
const tagLabel=s=>{const label=text(s,60).normalize('NFKC').trim();ensure(!/[\u0000-\u001f\u007f]/u.test(label),422,'invalid_tag');return label};
const key=s=>s.normalize('NFKC').toLocaleLowerCase('und');
const dateOK=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const parse=s=>JSON.parse(s||'[]');
const scopeIds=byId=>JSON.stringify([...byId.keys()]);
const href=p=>'/notebooks/'+p.book_id+'/sections/'+p.section_id+'/pages/'+p.id;

export function initKnowledge(db) {
 db.db.exec(`
   CREATE TABLE IF NOT EXISTS page_tags(page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,tag TEXT NOT NULL,tag_key TEXT NOT NULL,PRIMARY KEY(page_id,tag_key));
   CREATE INDEX IF NOT EXISTS ix_page_tags_key ON page_tags(tag_key,page_id);
   CREATE TABLE IF NOT EXISTS page_links(source_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,target_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,PRIMARY KEY(source_id,target_id));
   CREATE INDEX IF NOT EXISTS ix_page_links_target ON page_links(target_id);
   CREATE TABLE IF NOT EXISTS task_details(page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,task_id TEXT NOT NULL,priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('high','normal','low')),due TEXT,assignee TEXT REFERENCES users(id),revision INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(page_id,task_id));
   CREATE TABLE IF NOT EXISTS ocr_items(attachment_id TEXT PRIMARY KEY REFERENCES attachments(id) ON DELETE CASCADE,page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,requested_by TEXT NOT NULL REFERENCES users(id),session_hash TEXT NOT NULL,language TEXT NOT NULL,state TEXT NOT NULL,text TEXT NOT NULL DEFAULT '',error TEXT,created TEXT NOT NULL,updated TEXT NOT NULL,pages INTEGER NOT NULL DEFAULT 0);
   CREATE INDEX IF NOT EXISTS ix_ocr_state ON ocr_items(state,created);
   CREATE INDEX IF NOT EXISTS ix_ocr_page ON ocr_items(page_id);
 `);
 // A stopped process cannot assume a previous browser session remains authorised.
 db.run("UPDATE ocr_items SET state='interrupted',error='ocr_interrupted',updated=? WHERE state IN ('queued','running')",now());
}
export function syncKnowledge(_db,_pid) {
 // Explicit relations are stored independently. Inline links are read from the
 // current document, so moving/restoring a page never leaves a stale link index.
}
export function copyKnowledge(db,oldPid,newPid) {
 db.run('INSERT INTO page_tags SELECT ?,tag,tag_key FROM page_tags WHERE page_id=?',newPid,oldPid);
 // Links and assignments intentionally are not copied across ACL boundaries.
}
function authorized(db,u) {
 const result=db.visiblePages(u);
 return {pages:result.pages,byId:new Map(result.pages.map(p=>[p.id,p])),books:result.books};
}
function inlineTargets(doc,origin) {
 const targets=new Set();
 const walk=nodes=>{for(const n of nodes||[]){if(n?.t==='a'&&typeof n.href==='string'){
  try{
   const url=new URL(n.href,origin||'http://spdnote.invalid');
   if((n.href.startsWith('/')&&!n.href.startsWith('//')||origin&&url.origin===origin) && !url.search){
    const m=/^\/notebooks\/([^/]+)\/sections\/([^/]+)\/pages\/([^/]+)$/.exec(url.pathname);
    if(m&&m.slice(1).every(v=>ids.test(v)))targets.add(m[3]);
   }
  }catch{}
 } if(n?.t==='noteLink'&&ids.test(n.pageId||''))targets.add(n.pageId);walk(n?.c)}};
 walk(parse(doc));return targets;
}
function simple(p) {return {id:p.id,title:p.title,notebookTitle:p.notebookTitle,sectionTitle:p.sectionTitle,href:href(p),updatedAt:p.updated};}
function pageRelations(db,u,pid,origin) {
 db.page(pid,u);
 const {pages,byId}=authorized(db,u);
 const source=byId.get(pid);ensure(source,404,'not_found');
 const outgoing=new Map(), incoming=new Map();
 const linkRows=db.all('SELECT source_id,target_id FROM page_links WHERE source_id=? OR target_id=?',pid,pid);
 for(const l of linkRows){if(l.source_id===pid&&byId.has(l.target_id))outgoing.set(l.target_id,{...simple(byId.get(l.target_id)),explicit:true});if(l.target_id===pid&&byId.has(l.source_id))incoming.set(l.source_id,simple(byId.get(l.source_id)))}
 for(const target of inlineTargets(source.doc,origin))if(byId.has(target)&&target!==pid&&!outgoing.has(target))outgoing.set(target,{...simple(byId.get(target)),explicit:false});
 for(const p of pages)if(p.id!==pid&&inlineTargets(p.doc,origin).has(pid))incoming.set(p.id,simple(p));
 return {outgoing:[...outgoing.values()],incoming:[...incoming.values()]};
}
function visibleTags(db,byId) {
 const tags=new Map();
 for(const t of db.all('SELECT page_id,tag,tag_key FROM page_tags WHERE page_id IN (SELECT value FROM json_each(?)) ORDER BY tag_key',scopeIds(byId))){
  if(!byId.has(t.page_id))continue;
  const entry=tags.get(t.tag_key)||{tag:t.tag,count:0};entry.count++;tags.set(t.tag_key,entry);
 }
 return [...tags.values()];
}
function scopedKnowledge(db,u,pid,origin) {
 const {p,b}=db.page(pid,u);
 return {tags:db.all('SELECT tag FROM page_tags WHERE page_id=? ORDER BY tag_key',pid).map(t=>t.tag),
   ...pageRelations(db,u,pid,origin),permission:b.permission,pageRevision:p.revision,
   ocr:db.all(`SELECT o.attachment_id id,a.name,o.language,o.state,o.error,o.updated,o.pages
      FROM ocr_items o JOIN attachments a ON a.id=o.attachment_id WHERE o.page_id=? AND a.deleted IS NULL ORDER BY o.created DESC`,pid)};
}
function search(db,u,url) {
 const query=text(url.searchParams.get('q')||'',200,true);
 const wanted=url.searchParams.get('tag');const tag=wanted?key(tagLabel(wanted)):null;
 const page=qint(url.searchParams.get('page'),1,1,100000),limit=qint(url.searchParams.get('limit'),30,1,100);
 const {pages,byId}=authorized(db,u);
 const terms=query.trim().toLocaleLowerCase('und').split(/\s+/).filter(Boolean);
 const tags=new Map();
 for(const t of db.all('SELECT page_id,tag,tag_key FROM page_tags WHERE page_id IN (SELECT value FROM json_each(?))',scopeIds(byId)))if(byId.has(t.page_id)){
  if(!tags.has(t.page_id))tags.set(t.page_id,[]);tags.get(t.page_id).push(t);
 }
 // Access is checked before counts, matching, excerpts or pagination. Only active attachments are searchable.
 const ocr=new Map();
 const attachments=new Map();
 for(const a of db.all('SELECT id,page_id,name FROM attachments WHERE deleted IS NULL AND page_id IN (SELECT value FROM json_each(?))',scopeIds(byId)))if(byId.has(a.page_id)){
  const rows=attachments.get(a.page_id)||[];rows.push(a.name);attachments.set(a.page_id,rows);
 }
 for(const o of db.all("SELECT o.page_id,o.text FROM ocr_items o JOIN attachments a ON a.id=o.attachment_id WHERE o.state='done' AND a.deleted IS NULL AND o.page_id IN (SELECT value FROM json_each(?))",scopeIds(byId)))if(byId.has(o.page_id)){
  const rows=ocr.get(o.page_id)||[];rows.push(o.text);ocr.set(o.page_id,rows);
 }
 const items=[];
 for(const p of pages){
  const pt=tags.get(p.id)||[];
  if(tag&&!pt.some(t=>t.tag_key===tag))continue;
  const metadata=[p.title,p.notebookTitle,p.sectionTitle,...pt.map(t=>t.tag),...(attachments.get(p.id)||[])].join(' ');
  const content=docText(parse(p.doc))+' '+parse(p.tasks).map(t=>[t.label,t.category,t.note,t.quantity,t.unit].filter(Boolean).join(' ')).join(' ');
  const recognized=(ocr.get(p.id)||[]).join(' ');
  const hay=[metadata,content,recognized].join(' ').toLocaleLowerCase('und');
  if(!terms.every(t=>hay.includes(t)))continue;
  let excerptSource=content,foundIn='content';
  if(terms.length&&terms.some(t=>recognized.toLocaleLowerCase('und').includes(t))&&!terms.every(t=>(metadata+' '+content).toLocaleLowerCase('und').includes(t))){excerptSource=recognized;foundIn='ocr'}
  const pos=terms.length?excerptSource.toLocaleLowerCase('und').indexOf(terms[0]):0;
  const start=Math.max(0,pos-45);
  items.push({...simple(p),tags:pt.map(t=>t.tag),source:foundIn,snippet:(start?'…':'')+excerptSource.slice(start,start+180)+(excerptSource.length>start+180?'…':'')});
 }
 items.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id));
 return {items:items.slice((page-1)*limit,page*limit),total:items.length,page,limit,tags:visibleTags(db,byId)};
}
function taskRows(db,u,url) {
 const status=url.searchParams.get('status')||'all',priority=url.searchParams.get('priority')||'all',assignee=url.searchParams.get('assignee')||'all',due=url.searchParams.get('due')||'all';
 ensure(['all','open','done'].includes(status)&&['all','high','normal','low'].includes(priority)&&['all','me','unassigned'].includes(assignee)&&['all','today','overdue','upcoming','none'].includes(due),422,'invalid_filter');
 const query=text(url.searchParams.get('q')||'',150,true).toLocaleLowerCase('und'),today=new Date().toISOString().slice(0,10);
 const page=qint(url.searchParams.get('page'),1,1,100000),limit=qint(url.searchParams.get('limit'),30,1,100);
 const {pages,byId,books}=authorized(db,u),permissions=new Map(books.map(b=>[b.id,b.permission]));
 const details=new Map();
 for(const t of db.all('SELECT * FROM task_details WHERE page_id IN (SELECT value FROM json_each(?))',scopeIds(byId)))if(byId.has(t.page_id))details.set(t.page_id+':'+t.task_id,t);
 const users=new Map();
 const validAssignee=(bookId,uid)=>{
  if(!uid)return null;
  const k=bookId+':'+uid;
  if(!users.has(k))users.set(k,db.get(`SELECT u.id,u.name FROM users u JOIN notebooks b ON b.id=? LEFT JOIN members m ON m.book_id=b.id AND m.user_id=u.id WHERE u.id=? AND u.deleted_at IS NULL AND u.disabled=0 AND (b.owner_id=u.id OR m.permission='write')`,bookId,uid)||null);
  return users.get(k);
 };
 const rows=[];
 for(const p of pages)for(const task of parse(p.tasks)){
  const d=details.get(p.id+':'+task.id)||{},a=validAssignee(p.book_id,d.assignee);
  if(status==='open'&&task.done||status==='done'&&!task.done)continue;
  if(priority!=='all'&&priority!==(d.priority||'normal'))continue;
  if(assignee==='me'&&a?.id!==u.id||assignee==='unassigned'&&a)continue;
  if(due==='today'&&d.due!==today||due==='overdue'&&(!d.due||d.due>=today||task.done)||due==='upcoming'&&(!d.due||d.due<=today)||due==='none'&&d.due)continue;
  if(query&&![task.label,task.note,p.title,p.notebookTitle,p.sectionTitle].filter(Boolean).join(' ').toLocaleLowerCase('und').includes(query))continue;
  rows.push({...task,page:simple(p),kind:p.kind,permission:permissions.get(p.book_id),pageRevision:p.revision,priority:d.priority||'normal',due:d.due||null,assignee:a,detailRevision:d.revision||0});
 }
 rows.sort((a,b)=>Number(a.done)-Number(b.done)||String(a.due||'9999').localeCompare(String(b.due||'9999'))||priorityOrder[a.priority]-priorityOrder[b.priority]||a.page.title.localeCompare(b.page.title)||a.id.localeCompare(b.id));
 return {items:rows.slice((page-1)*limit,page*limit),total:rows.length,page,limit};
}
function activeActor(db,row) {
 const u=db.get('SELECT u.*,s.hash session_hash FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.expires>? AND u.disabled=0 AND u.deleted_at IS NULL',row.session_hash,Date.now());
 ensure(u&&u.id===row.requested_by,401,'unauthorized');return u;
}
function ocrSource(db,row,files) {
 const actor=activeActor(db,row);
 db.page(row.page_id,actor,{write:true});
 const a=db.get('SELECT * FROM attachments WHERE id=? AND page_id=? AND deleted IS NULL',row.attachment_id,row.page_id);
 ensure(a&&ids.test(a.storage)&&a.size<=MAX_OCR_BYTES&&['image/png','image/jpeg','image/webp','application/pdf'].includes(a.mime),422,'ocr_unsupported');
 const base=realpathSync(files),p=resolve(base,a.storage);
 ensure(p.startsWith(base+sep)&&!lstatSync(p).isSymbolicLink()&&lstatSync(p).isFile()&&lstatSync(p).size===a.size,422,'ocr_unsupported');
 return {a,p};
}
async function localOCR(path,mime,language,signal) {
 const options={signal,timeout:25000,maxBuffer:1024*1024,killSignal:'SIGKILL',env:{...process.env,OMP_THREAD_LIMIT:'1'}};
 const recognize=async file=>(await exec('tesseract',[file,'stdout','-l',language,'--psm','3'],options)).stdout.trim();
 if(mime!=='application/pdf')return {text:(await recognize(path)).slice(0,MAX_OCR_TEXT),pages:1};
 const dir=await mkdtemp(join(tmpdir(),'spdnote-ocr-'));
 try{
  await exec('pdftoppm',['-f','1','-l',String(MAX_PDF_PAGES),'-scale-to','1800','-png',path,join(dir,'page')],options);
  const pictures=(await readdir(dir)).filter(n=>/^page-\d+\.png$/.test(n)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})).slice(0,MAX_PDF_PAGES);
  ensure(pictures.length,422,'ocr_empty');
  const chunks=[];
  for(const name of pictures)chunks.push(await recognize(join(dir,name)));
  return {text:chunks.join('\n\n').slice(0,MAX_OCR_TEXT),pages:pictures.length};
 }finally{await rm(dir,{recursive:true,force:true})}
}
function pumpOCR(ctx) {
 const {db,files}=ctx;
 if(workers.get(db))return;
 const controller=new AbortController();
 const promise=(async()=>{
  while(!controller.signal.aborted){
   const row=db.tx(()=>{
    const r=db.get("SELECT * FROM ocr_items WHERE state='queued' ORDER BY created LIMIT 1");
    if(r)db.run("UPDATE ocr_items SET state='running',updated=? WHERE attachment_id=?",now(),r.attachment_id);return r;
   });
   if(!row)return;
   try{
    const {a,p}=ocrSource(db,row,files);
    const result=await localOCR(p,a.mime,row.language,controller.signal);
    // Session, permissions, PIN and attachment are rechecked after the asynchronous process.
    db.tx(()=>{const current=db.get("SELECT * FROM ocr_items WHERE attachment_id=? AND state='running'",row.attachment_id);ensure(current&&current.created===row.created,409,'ocr_cancelled');const fresh=ocrSource(db,current,files);ensure(fresh.a.sha===a.sha,409,'ocr_changed');db.run("UPDATE ocr_items SET state='done',text=?,error=NULL,pages=?,updated=? WHERE attachment_id=?",result.text,result.pages,now(),row.attachment_id)});
   }catch(e){
    // No command output or source path is returned to the browser.
    try{db.run("UPDATE ocr_items SET state='failed',text='',error=?,updated=? WHERE attachment_id=? AND state='running' AND created=?",e.status?e.code:e.code==='ENOENT'?'ocr_unavailable':e.code==='ABORT_ERR'?'ocr_interrupted':e.killed?'ocr_timeout':'ocr_failed',now(),row.attachment_id,row.created)}catch{}
   }
  }
 })();
 workers.set(db,{promise,controller});promise.catch(()=>{}).finally(()=>workers.delete(db));
}
export async function stopKnowledge(db){
 const active=workers.get(db);
 if(active){
  db.run("UPDATE ocr_items SET state='interrupted',error='ocr_interrupted',updated=? WHERE state='queued'",now());
  active.controller.abort();await active.promise.catch(()=>{});
 }
}
export async function knowledgeRoutes(ctx,{req,res,url,path,method,u}) {
 if(!path.startsWith('/api/v1/knowledge/'))return false;
 const {db,json,body,userAuth,origin}=ctx;
 const fresh=()=>{const actor=userAuth(req);ensure(actor&&actor.id===u.id,401,'unauthorized');return actor};
 const send=(v,status=200)=>{json(res,v,status);return true};
 const m=path.match(/^\/api\/v1\/knowledge\/pages\/([^/]+)(?:\/(tags|links|ocr|repeat))?$/);
 if(path==='/api/v1/knowledge/search'&&method==='GET')return send(search(db,u,url));
 if(path==='/api/v1/knowledge/tags'&&method==='GET')return send({tags:visibleTags(db,authorized(db,u).byId)});
 if(path==='/api/v1/knowledge/tasks'&&method==='GET')return send(taskRows(db,u,url));
 if(path==='/api/v1/knowledge/capture'&&method==='POST'){
  const v=await body(req),actor=fresh();const title=text(v.title||'Quick capture',200);ensure(typeof v.text==='string'&&v.text.length<=100000,422,'invalid_text');const raw=v.text,source=v.source?text(v.source,1800):'';
  ensure(raw||source,422,'empty_capture');if(source){let parsed;try{parsed=new URL(source)}catch{}ensure(parsed&&['http:','https:'].includes(parsed.protocol)&&!parsed.username&&!parsed.password,422,'invalid_link')}
  const pid=db.tx(()=>{const {s}=db.section(v.sectionId,actor,{write:true});const lines=raw.split('\n');ensure(lines.length<=9000,422,'document_too_large');const doc=lines.map(line=>({t:'p',c:[{t:'text',v:line}]}));if(source)doc.push({t:'p',c:[{t:'a',href:source,c:[{t:'text',v:source}]}]});return db.newPage(s.id,actor.id,title,'note',doc)});
  return send({id:pid},201);
 }
 const task=path.match(/^\/api\/v1\/knowledge\/tasks\/([^/]+)\/([^/]+)$/);
 if(task&&method==='PATCH'){
  const v=await body(req),actor=fresh();
  const updated=db.tx(()=>{const {p,b}=db.page(task[1],actor,{write:true});ensure(parse(p.tasks).some(t=>t.id===task[2]),404,'not_found');const d=db.get('SELECT * FROM task_details WHERE page_id=? AND task_id=?',p.id,task[2])||{};ensure(v.revision===(d.revision||0),409,'conflict');
   const priority=v.priority??d.priority??'normal',due=v.due===undefined?d.due??null:v.due||null,assignee=v.assignee===undefined?d.assignee??null:v.assignee||null;
   ensure(['high','normal','low'].includes(priority)&&(!due||dateOK(due)),422,'invalid_task_details');
   if(assignee)ensure(db.get(`SELECT 1 FROM users x LEFT JOIN members m ON m.book_id=? AND m.user_id=x.id WHERE x.id=? AND x.disabled=0 AND x.deleted_at IS NULL AND (x.id=? OR m.permission='write')`,b.id,assignee,b.owner_id),422,'invalid_assignee');
   const rev=(d.revision||0)+1;
   db.run('INSERT INTO task_details VALUES(?,?,?,?,?,?) ON CONFLICT(page_id,task_id) DO UPDATE SET priority=excluded.priority,due=excluded.due,assignee=excluded.assignee,revision=excluded.revision',p.id,task[2],priority,due,assignee,rev);
   return {priority,due,assignee,revision:rev};
  });return send(updated);
 }
 const ocr=path.match(/^\/api\/v1\/knowledge\/ocr\/([^/]+)$/);
 if(ocr&&['GET','DELETE'].includes(method)){
  if(method==='GET'){const row=db.get('SELECT * FROM ocr_items WHERE attachment_id=?',ocr[1]);ensure(row,404,'not_found');db.page(row.page_id,u);ensure(db.get('SELECT 1 FROM attachments WHERE id=? AND deleted IS NULL',ocr[1]),404,'not_found');return send({state:row.state,text:row.state==='done'?row.text:'',error:row.error,pages:row.pages,language:row.language})}
  const actor=fresh();db.tx(()=>{const row=db.get('SELECT * FROM ocr_items WHERE attachment_id=?',ocr[1]);ensure(row,404,'not_found');db.page(row.page_id,actor,{write:true});db.run('DELETE FROM ocr_items WHERE attachment_id=?',ocr[1])});return send({ok:true});
 }
 if(m){
  const pid=m[1],action=m[2];
  if(!action&&method==='GET')return send(scopedKnowledge(db,u,pid,origin||ctx.requestOrigin(req)));
  if(action==='tags'&&['POST','DELETE'].includes(method)){
   const v=await body(req),actor=fresh(),label=tagLabel(v.tag);
   db.tx(()=>{db.page(pid,actor,{write:true});if(method==='POST'){
    ensure(db.get('SELECT count(*) n FROM page_tags WHERE page_id=?',pid).n<100||db.get('SELECT 1 FROM page_tags WHERE page_id=? AND tag_key=?',pid,key(label)),422,'too_many_tags');
    db.run('INSERT OR IGNORE INTO page_tags VALUES(?,?,?)',pid,label,key(label));
   }else db.run('DELETE FROM page_tags WHERE page_id=? AND tag_key=?',pid,key(label))});return send(scopedKnowledge(db,actor,pid,origin||ctx.requestOrigin(req)));
  }
  if(action==='links'&&['POST','DELETE'].includes(method)){
   const v=await body(req),actor=fresh();ensure(ids.test(v.targetId||'')&&v.targetId!==pid,422,'invalid_link');
   db.tx(()=>{db.page(pid,actor,{write:true});if(method==='POST'){
    db.page(v.targetId,actor);ensure(db.get('SELECT count(*) n FROM page_links WHERE source_id=?',pid).n<500||db.get('SELECT 1 FROM page_links WHERE source_id=? AND target_id=?',pid,v.targetId),422,'too_many_links');
    db.run('INSERT OR IGNORE INTO page_links VALUES(?,?)',pid,v.targetId);
   }else db.run('DELETE FROM page_links WHERE source_id=? AND target_id=?',pid,v.targetId)});return send(scopedKnowledge(db,actor,pid,origin||ctx.requestOrigin(req)));
  }
  if(action==='ocr'&&method==='POST'){
   const v=await body(req),actor=fresh();const language=v.language||'pol+eng';ensure(languages.has(language),422,'ocr_language');
   db.page(pid,actor,{write:true});db.rate('ocr:'+actor.id,8,60000);
   db.tx(()=>{const existing=db.get('SELECT state FROM ocr_items WHERE attachment_id=?',v.attachmentId);
    ensure(!existing||!['queued','running'].includes(existing.state),409,'ocr_busy');
    ensure(db.get("SELECT count(*) n FROM ocr_items WHERE state IN ('queued','running')").n<20,429,'ocr_queue_full');
    const row={attachment_id:v.attachmentId,page_id:pid,requested_by:actor.id,session_hash:actor.session_hash};ocrSource(db,row,ctx.files);
    const at=now();db.run(`INSERT INTO ocr_items VALUES(?,?,?,?,?,'queued','',NULL,?,?,0) ON CONFLICT(attachment_id) DO UPDATE SET requested_by=excluded.requested_by,session_hash=excluded.session_hash,language=excluded.language,state='queued',text='',error=NULL,created=excluded.created,updated=excluded.updated,pages=0`,v.attachmentId,pid,actor.id,actor.session_hash,language,at,at);
   });pumpOCR(ctx);return send({state:'queued'},202);
  }
  if(action==='repeat'&&method==='POST'){
   const v=await body(req),actor=fresh();
   const newPid=db.tx(()=>{const {p,s}=db.page(pid,actor,{write:true});ensure(p.kind!=='note',422,'not_checklist');
    const tasks=parse(p.tasks).map(t=>({...t,id:id(),done:false,...(p.kind==='test'?{result:'pending',note:''}:{})}));
    const title=text(v.title||p.title+' ('+new Date().toISOString().slice(0,10)+')',200);
    const strip=nodes=>(nodes||[]).filter(n=>n.t!=='attachment').map(n=>n.t==='text'?n:{...n,c:strip(n.c)});
    const newPid=db.newPage(s.id,actor.id,title,p.kind,strip(parse(p.doc)),tasks);
    copyKnowledge(db,p.id,newPid);return newPid;
   });return send({id:newPid},201);
  }
 }
 const members=path.match(/^\/api\/v1\/knowledge\/assignees\/([^/]+)$/);
 if(members&&method==='GET'){
  const {b}=db.page(members[1],u,{write:true});
  return send({items:db.all(`SELECT x.id,x.name FROM users x LEFT JOIN members m ON m.book_id=? AND m.user_id=x.id WHERE x.disabled=0 AND x.deleted_at IS NULL AND (x.id=? OR m.permission='write') ORDER BY x.name`,b.id,b.owner_id)});
 }
 throw err(404,'not_found');
}
