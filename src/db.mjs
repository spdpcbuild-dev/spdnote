import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID, randomBytes, createHash, createHmac, timingSafeEqual, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
const derive=promisify(scrypt);
export const id=()=>randomUUID();
export const token=()=>randomBytes(32).toString('base64url');
export const digest=t=>createHash('sha256').update(t).digest('hex');
export const now=()=>new Date().toISOString();
export const days=n=>Date.now()+n*86400000;
export const err=(status,code)=>Object.assign(new Error(code),{status,code});
export const ensure=(condition,status,code)=>{if(!condition)throw err(status,code);};
export const text=(v,max=200,blank=false)=>{ensure(typeof v==='string'&&v.length<=max&&(blank||v.trim()),422,'invalid_text');return v.trim()};
export function normalizeEmail(value){
 if(typeof value!=='string')return null;
 const email=value.trim().toLowerCase();
 if(email.length>254||!/^[a-z0-9.!#$%&'*+/=?^_\x60{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(email))return null;
 const local=email.split('@')[0];return local.length<=64&&!local.startsWith('.')&&!local.endsWith('.')&&!local.includes('..')?email:null;
}
export const role=(v)=>{ensure(['read','write'].includes(v),422,'invalid_role');return v};
export async function hashSecret(value){const salt=randomBytes(16).toString('hex');return salt+':'+(await derive(value,salt,64,{N:16384,r:8,p:1,maxmem:64*1024*1024})).toString('hex')}
export async function verifySecret(value,stored){if(typeof value!=='string'||value.length>1024||typeof stored!=='string')return false;const [salt,hash]=stored.split(':');if(!/^[a-f0-9]{32}$/i.test(salt||'')||!/^[a-f0-9]{128}$/i.test(hash||''))return false;const b=await derive(value,salt,64,{N:16384,r:8,p:1,maxmem:64*1024*1024});return timingSafeEqual(b,Buffer.from(hash,'hex'))}
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isId=value=>typeof value==='string'&&uuidPattern.test(value);
const internalLink=/^\/notebooks\/[0-9a-f-]{36}\/sections\/[0-9a-f-]{36}\/pages\/[0-9a-f-]{36}$/i;
const tags=new Set(['p','div','h1','h2','h3','h4','strong','b','em','i','u','s','strike','ul','ol','li','blockquote','pre','code','table','thead','tbody','tfoot','tr','td','th','br','hr','a','span']);
export function cleanDoc(doc){ensure(Array.isArray(doc),422,'invalid_doc');let count=0,len=0;function node(n,depth){ensure(n&&typeof n==='object'&&depth<=40&&++count<=20000,422,'invalid_doc');if(n.t==='text'){ensure(typeof n.v==='string',422,'invalid_doc');len+=n.v.length;ensure(len<=500000,413,'document_too_large');return {t:'text',v:n.v}}if(n.t==='attachment'){ensure(isId(n.attachmentId)&&['image','pdf','file'].includes(n.display)&&Array.isArray(n.c)&&!n.c.length,422,'invalid_doc');const v={t:'attachment',attachmentId:n.attachmentId,display:n.display,c:[]};if(n.width!==undefined){ensure(Number.isInteger(n.width)&&n.width>=120&&n.width<=1200,422,'invalid_doc');v.width=n.width}if(n.caption!==undefined)v.caption=text(n.caption,500,true);return v}ensure(tags.has(n.t),422,'invalid_doc');const v={t:n.t,c:[]};if(n.t==='a'){ensure(typeof n.href==='string'&&n.href.length<2048&&(!/[\x00-\x1f\x7f]/.test(n.href))&&(/^(https?:\/\/|mailto:)/i.test(n.href)||(internalLink.test(n.href)&&n.href.split('/').filter(isId).length===3)),422,'invalid_link');v.href=n.href}if(n.t==='pre'&&n.language!==undefined){ensure(typeof n.language==='string'&&/^[a-z0-9_+.-]{1,24}$/i.test(n.language),422,'invalid_doc');v.language=n.language}if(n.t==='div'&&n.block!==undefined){ensure(n.block==='freeform',422,'invalid_doc');v.block=n.block;if(n.layout!==undefined){ensure(n.layout&&Number.isInteger(n.layout.width)&&n.layout.width>=120&&n.layout.width<=1200&&Number.isInteger(n.layout.height)&&n.layout.height>=60&&n.layout.height<=1200,422,'invalid_doc');v.layout={width:n.layout.width,height:n.layout.height}}}if(['td','th'].includes(n.t)){for(const k of ['colspan','rowspan'])if(n[k]!==undefined){ensure(Number.isInteger(n[k])&&n[k]>=1&&n[k]<=20,422,'invalid_doc');v[k]=n[k]}}ensure(Array.isArray(n.c),422,'invalid_doc');v.c=n.c.map(x=>node(x,depth+1));return v}return doc.map(n=>node(n,0))}
export function docText(doc){return (doc||[]).map(n=>n.t==='text'?n.v:n.t==='attachment'?(n.caption||''):docText(n.c)).join(' ')}
export function docAttachmentIds(doc){const out=[];for(const n of doc||[]){if(n.t==='attachment')out.push(n);else if(Array.isArray(n.c))out.push(...docAttachmentIds(n.c))}return out}
export const kinds=['note','check','shopping','test'];
export function cleanTasks(tasks,kind){ensure(Array.isArray(tasks)&&tasks.length<=5000,422,'invalid_tasks');const seen=new Set();return tasks.map(t=>{ensure(t&&typeof t==='object'&&typeof t.id==='string'&&/^[0-9a-f-]{36}$/.test(t.id)&&!seen.has(t.id),422,'invalid_task');seen.add(t.id);let out={id:t.id,label:text(t.label,2000),done:t.done===true};if(kind==='shopping')Object.assign(out,{quantity:text(t.quantity||'',40,true),unit:text(t.unit||'',30,true),category:text(t.category||'',100,true),note:text(t.note||'',1000,true)});if(kind==='test'){ensure(['pending','ok','nok','skipped'].includes(t.result),422,'invalid_result');Object.assign(out,{result:t.result,note:text(t.note||'',4000,true)})}return out})}
export const emptyDoc=()=>[{t:'p',c:[{t:'br',c:[]}]}];
export class Store{
 constructor(dir){
  mkdirSync(dir,{recursive:true,mode:0o700});this.dir=dir;this.db=new DatabaseSync(join(dir,'spdnote.sqlite'));this.db.exec('PRAGMA foreign_keys=ON;PRAGMA journal_mode=WAL;PRAGMA busy_timeout=5000;');
  this.db.exec(`
   CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,username TEXT NOT NULL UNIQUE COLLATE NOCASE,name TEXT NOT NULL,password TEXT NOT NULL,admin INTEGER NOT NULL, disabled INTEGER NOT NULL DEFAULT 0,theme TEXT DEFAULT 'dark',locale TEXT DEFAULT 'pl',created TEXT NOT NULL,deleted_at TEXT,reset_pending INTEGER NOT NULL DEFAULT 0);
   CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),csrf TEXT NOT NULL,expires INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS invites(hash TEXT PRIMARY KEY,created_by TEXT REFERENCES users(id),expires INTEGER NOT NULL,used INTEGER DEFAULT 0,id TEXT,email TEXT COLLATE NOCASE,created TEXT,revoked INTEGER NOT NULL DEFAULT 0,admin INTEGER NOT NULL DEFAULT 0);
   CREATE TABLE IF NOT EXISTS notebooks(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id),title TEXT NOT NULL,colour TEXT NOT NULL,position INTEGER NOT NULL,revision INTEGER NOT NULL DEFAULT 1,pin TEXT,pin_minutes INTEGER DEFAULT 5,deleted TEXT);
   CREATE TABLE IF NOT EXISTS members(book_id TEXT NOT NULL REFERENCES notebooks(id),user_id TEXT NOT NULL REFERENCES users(id),permission TEXT NOT NULL CHECK(permission IN ('read','write')),PRIMARY KEY(book_id,user_id));
   CREATE TABLE IF NOT EXISTS sections(id TEXT PRIMARY KEY,book_id TEXT NOT NULL REFERENCES notebooks(id),title TEXT NOT NULL,position INTEGER NOT NULL,revision INTEGER DEFAULT 1,deleted TEXT,parent_id TEXT REFERENCES sections(id),is_group INTEGER NOT NULL DEFAULT 0);
   CREATE TABLE IF NOT EXISTS pages(id TEXT PRIMARY KEY,section_id TEXT NOT NULL REFERENCES sections(id),title TEXT NOT NULL,doc TEXT NOT NULL,kind TEXT NOT NULL,tasks TEXT NOT NULL,position INTEGER NOT NULL,revision INTEGER NOT NULL DEFAULT 1,created TEXT NOT NULL,updated TEXT NOT NULL,modified_by TEXT NOT NULL REFERENCES users(id),deleted TEXT,parent_id TEXT REFERENCES pages(id));
   CREATE TABLE IF NOT EXISTS versions(page_id TEXT NOT NULL REFERENCES pages(id),revision INTEGER NOT NULL,snapshot TEXT NOT NULL,author TEXT REFERENCES users(id),created TEXT NOT NULL,PRIMARY KEY(page_id,revision));
   CREATE TABLE IF NOT EXISTS attachments(id TEXT PRIMARY KEY,page_id TEXT NOT NULL REFERENCES pages(id),storage TEXT NOT NULL,name TEXT NOT NULL,mime TEXT NOT NULL,size INTEGER NOT NULL,sha TEXT NOT NULL,created TEXT NOT NULL,deleted TEXT);
   CREATE TABLE IF NOT EXISTS preferences(user_id TEXT REFERENCES users(id),page_id TEXT REFERENCES pages(id),favourite INTEGER NOT NULL DEFAULT 0,pinned INTEGER NOT NULL DEFAULT 0,last_opened TEXT,PRIMARY KEY(user_id,page_id));
   CREATE TABLE IF NOT EXISTS templates(id TEXT PRIMARY KEY,owner_id TEXT REFERENCES users(id),name TEXT NOT NULL,doc TEXT NOT NULL,kind TEXT NOT NULL,tasks TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS api_keys(id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),hash TEXT NOT NULL UNIQUE,prefix TEXT NOT NULL,label TEXT NOT NULL,scopes TEXT NOT NULL,books TEXT,created TEXT NOT NULL,expires INTEGER,revoked INTEGER DEFAULT 0);
   CREATE TABLE IF NOT EXISTS unlocks(session_hash TEXT REFERENCES sessions(hash) ON DELETE CASCADE,book_id TEXT REFERENCES notebooks(id),expires INTEGER NOT NULL,PRIMARY KEY(session_hash,book_id));
   CREATE TABLE IF NOT EXISTS attempts(key TEXT PRIMARY KEY,count INTEGER NOT NULL,until INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS password_resets(hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),created_by TEXT NOT NULL REFERENCES users(id),expires INTEGER NOT NULL,used INTEGER NOT NULL DEFAULT 0,revoked INTEGER NOT NULL DEFAULT 0);
   CREATE INDEX IF NOT EXISTS ix_password_resets_user ON password_resets(user_id);
   CREATE INDEX IF NOT EXISTS ix_sections_book ON sections(book_id,position);CREATE INDEX IF NOT EXISTS ix_pages_section ON pages(section_id,position);
   CREATE INDEX IF NOT EXISTS ix_attachments_page ON attachments(page_id);CREATE INDEX IF NOT EXISTS ix_members_user ON members(user_id);
   CREATE INDEX IF NOT EXISTS ix_pages_updated ON pages(updated);
   CREATE VIRTUAL TABLE IF NOT EXISTS page_search USING fts5(page_id UNINDEXED,title,content,attachments, tokenize='unicode61');
  `);
  this.tx(()=>{
   const userColumns=new Set(this.all('PRAGMA table_info(users)').map(x=>x.name));
   if(!userColumns.has('deleted_at'))this.db.exec('ALTER TABLE users ADD COLUMN deleted_at TEXT');
   if(!userColumns.has('reset_pending'))this.db.exec('ALTER TABLE users ADD COLUMN reset_pending INTEGER NOT NULL DEFAULT 0');
   const sectionColumns=new Set(this.all('PRAGMA table_info(sections)').map(x=>x.name));
   if(!sectionColumns.has('parent_id'))this.db.exec('ALTER TABLE sections ADD COLUMN parent_id TEXT REFERENCES sections(id)');
   if(!sectionColumns.has('is_group'))this.db.exec('ALTER TABLE sections ADD COLUMN is_group INTEGER NOT NULL DEFAULT 0');
   const pageColumns=new Set(this.all('PRAGMA table_info(pages)').map(x=>x.name));
   if(!pageColumns.has('parent_id'))this.db.exec('ALTER TABLE pages ADD COLUMN parent_id TEXT REFERENCES pages(id)');
   this.db.exec('CREATE INDEX IF NOT EXISTS ix_sections_parent ON sections(book_id,parent_id,position);CREATE INDEX IF NOT EXISTS ix_pages_parent ON pages(section_id,parent_id,position)');
   const columns=new Set(this.all('PRAGMA table_info(invites)').map(x=>x.name));
   for(const [name,type] of Object.entries({id:'TEXT',email:'TEXT COLLATE NOCASE',created:'TEXT',revoked:'INTEGER NOT NULL DEFAULT 0',admin:'INTEGER NOT NULL DEFAULT 0'}))if(!columns.has(name))this.db.exec('ALTER TABLE invites ADD COLUMN '+name+' '+type);
   this.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ix_invites_id ON invites(id); CREATE INDEX IF NOT EXISTS ix_invites_email ON invites(email)');
   this.run('UPDATE invites SET revoked=1 WHERE email IS NULL');
   this.run('INSERT OR IGNORE INTO meta(key,value) VALUES(?,?)','secret',token());
   this.run("INSERT INTO meta(key,value) VALUES('schema','4') ON CONFLICT(key) DO UPDATE SET value=excluded.value");
  });
 }
 get(sql,...args){return this.db.prepare(sql).get(...args)}
 all(sql,...args){return this.db.prepare(sql).all(...args)}
 run(sql,...args){return this.db.prepare(sql).run(...args)}
 tx(fn){this.db.exec('BEGIN IMMEDIATE');try{let r=fn();this.db.exec('COMMIT');return r}catch(e){this.db.exec('ROLLBACK');throw e}}
 close(){this.db.close()}
 rate(key,limit=5,window=60000){const t=Date.now();return this.tx(()=>{let a=this.get('SELECT * FROM attempts WHERE key=?',key);if(!a||a.until<=t){this.run('INSERT INTO attempts(key,count,until) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=1,until=excluded.until',key,t+window);return}ensure(a.count<limit,429,'rate_limited');this.run('UPDATE attempts SET count=count+1 WHERE key=?',key)})}
 resetRate(key){this.run('DELETE FROM attempts WHERE key=?',key)}
 userCount(){return this.get('SELECT count(*) n FROM users').n}
 async createUser(username,name,password,initial=false,invite=null){
  username=normalizeEmail(username);ensure(username,422,'invalid_email');name=text(name,100);ensure(typeof password==='string'&&password.length>=10&&password.length<=256,422,'password_length');const pass=await hashSecret(password);
  return this.tx(()=>{let admin=initial;if(initial)ensure(this.userCount()===0,409,'already_setup');else{ensure(typeof invite==='string'&&invite.length<=128,403,'invalid_invite');const i=this.get('SELECT * FROM invites WHERE hash=?',digest(invite));ensure(i&&!i.used&&!i.revoked&&i.email&&i.expires>Date.now(),403,'invalid_invite');ensure(i.email===username,403,'invite_email_mismatch');ensure(this.get('SELECT id FROM users WHERE id=? AND admin=1 AND disabled=0 AND deleted_at IS NULL',i.created_by),403,'invalid_invite');admin=!!i.admin;this.run('UPDATE invites SET used=1 WHERE hash=?',i.hash)}
   ensure(!this.get('SELECT id FROM users WHERE username=?',username),409,'username_taken');const uid=id();this.run('INSERT INTO users(id,username,name,password,admin,created) VALUES(?,?,?,?,?,?)',uid,username,name,pass,Number(admin),now());return uid});
 }
 safeUser(u){return {id:u.id,username:u.username,email:normalizeEmail(u.username),name:u.name,admin:!!u.admin,theme:u.theme,locale:u.locale}}
 session(uid){const s=token(),csrf=token();this.run('INSERT INTO sessions VALUES(?,?,?,?)',digest(s),uid,csrf,days(14));return {s,csrf,user:this.safeUser(this.get('SELECT * FROM users WHERE id=?',uid))}}
 sessionAuth(s){if(!s)return null;return this.get('SELECT u.*,s.hash session_hash,s.csrf FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.expires>? AND u.disabled=0 AND u.deleted_at IS NULL AND u.reset_pending=0',digest(s),Date.now())}
 keyAuth(key){if(!key)return null;const k=this.get('SELECT k.*,u.disabled FROM api_keys k JOIN users u ON u.id=k.user_id WHERE k.hash=? AND k.revoked=0 AND (k.expires IS NULL OR k.expires>?) AND u.disabled=0 AND u.deleted_at IS NULL AND u.reset_pending=0',digest(key),Date.now());return k&&{...k,scopes:JSON.parse(k.scopes),books:k.books?JSON.parse(k.books):null}}
 activePrincipal(user){
  ensure(user&&typeof user.id==='string',401,'unauthorized');
  if(user.session_hash){ensure(this.get('SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND u.disabled=0 AND u.deleted_at IS NULL AND u.reset_pending=0',user.session_hash,user.id,Date.now()),401,'unauthorized')}
  else ensure(this.get('SELECT 1 FROM users WHERE id=? AND disabled=0 AND deleted_at IS NULL AND reset_pending=0',user.id),401,'unauthorized');
  return user;
 }
 access(bookId,user,{write=false,owner=false,unlock=true,deleted=false}={}){
  this.activePrincipal(user);
  const b=this.get('SELECT b.*,CASE WHEN b.owner_id=? THEN \'owner\' ELSE m.permission END permission FROM notebooks b LEFT JOIN members m ON m.book_id=b.id AND m.user_id=? WHERE b.id=?',user.id,user.id,bookId);
  ensure(b&&b.permission&&(deleted||!b.deleted),404,'not_found');ensure(!owner||b.permission==='owner',403,'forbidden');ensure(!write||b.permission!=='read',403,'forbidden');
  if(unlock&&b.pin)ensure(this.unlocked(b,user),423,'pin_locked');return b;
 }
 unlocked(b,user){return !b.pin||!!(user.session_hash&&this.get('SELECT 1 FROM unlocks WHERE book_id=? AND session_hash=? AND expires>?',b.id,user.session_hash,Date.now()))}
 ancestors(table,row,parentColumn,scopeColumn){
  const out=[],seen=new Set([row.id]);let parent=row.parent_id;
  while(parent){ensure(!seen.has(parent)&&seen.size<100,409,'invalid_hierarchy');seen.add(parent);const value=this.get('SELECT * FROM '+table+' WHERE id=?',parent);ensure(value&&value[scopeColumn]===row[scopeColumn]&&(!parentColumn||value[parentColumn]),409,'invalid_hierarchy');out.push(value);parent=value.parent_id}
  return out;
 }
 section(sid,user,opts={}){
  const s=this.get('SELECT * FROM sections WHERE id=?',sid);ensure(s&&(opts.deleted||!s.deleted),404,'not_found');const b=this.access(s.book_id,user,opts);
  const ancestors=this.ancestors('sections',s,'is_group','book_id');if(!opts.deleted)ensure(ancestors.every(x=>!x.deleted),404,'not_found');return {s,b,sectionAncestors:ancestors};
 }
 page(pid,user,opts={}){
  const p=this.get('SELECT * FROM pages WHERE id=?',pid);ensure(p&&(opts.deleted||!p.deleted),404,'not_found');const result=this.section(p.section_id,user,opts);ensure(!result.s.is_group,409,'invalid_hierarchy');
  const ancestors=this.ancestors('pages',p,null,'section_id');if(!opts.deleted)ensure(ancestors.every(x=>!x.deleted),404,'not_found');return {p,...result,pageAncestors:ancestors};
 }
 subtree(table,row,scopeColumn,{active=false}={}){
  const rows=this.all('SELECT * FROM '+table+' WHERE '+scopeColumn+'=? ORDER BY position,id',row[scopeColumn]),children=new Map();
  for(const item of rows){const list=children.get(item.parent_id)||[];list.push(item);children.set(item.parent_id,list)}
  const out=[],seen=new Set();function visit(item,depth){ensure(depth<100&&!seen.has(item.id),409,'invalid_hierarchy');seen.add(item.id);if(active&&item.deleted)return;out.push(item);for(const child of children.get(item.id)||[])visit(child,depth+1)}visit(row,0);return out;
 }
 listBooks(user){this.activePrincipal(user);return this.all('SELECT b.*,CASE WHEN b.owner_id=? THEN \'owner\' ELSE m.permission END permission FROM notebooks b LEFT JOIN members m ON m.book_id=b.id AND m.user_id=? WHERE b.deleted IS NULL AND (b.owner_id=? OR m.user_id=?) ORDER BY b.position,b.title,b.id',user.id,user.id,user.id,user.id)}
 attachList(pid){return this.all('SELECT id,name,mime,size,created FROM attachments WHERE page_id=? AND deleted IS NULL ORDER BY created,id',pid)}
 projectPage(p,user,b){const pref=this.get('SELECT favourite,pinned,last_opened FROM preferences WHERE user_id=? AND page_id=?',user.id,p.id);let data={...p,doc:JSON.parse(p.doc),tasks:JSON.parse(p.tasks),attachments:this.attachList(p.id),favourite:!!pref?.favourite,pinned:!!pref?.pinned,last_opened:pref?.last_opened||null,modifiedName:this.get('SELECT name FROM users WHERE id=?',p.modified_by)?.name,permission:b.permission,protected:!!b.pin};const secret=this.get('SELECT value FROM meta WHERE key=\'secret\'').value;data.draftKey=createHmac('sha256',secret).update(user.id+':'+b.id+':'+(b.pin||'unprotected')).digest('base64url');data.parentId=p.parent_id||null;data.shared=b.permission!=='owner'||!!this.get('SELECT 1 FROM members WHERE book_id=?',b.id);data.pinExpires=b.pin?(this.get('SELECT expires FROM unlocks WHERE book_id=? AND session_hash=?',b.id,user.session_hash)?.expires??null):null;return data}
 validateDocAttachments(pid,doc){
  for(const item of docAttachmentIds(doc)){const a=this.get('SELECT mime FROM attachments WHERE id=? AND page_id=? AND deleted IS NULL',item.attachmentId,pid);ensure(a,422,'invalid_attachment_reference');ensure(item.display==='file'||(item.display==='image'&&['image/png','image/jpeg','image/webp'].includes(a.mime))||(item.display==='pdf'&&a.mime==='application/pdf'),422,'invalid_attachment_reference')}
  return doc;
 }
 index(pid){const p=this.get('SELECT * FROM pages WHERE id=?',pid);this.run('DELETE FROM page_search WHERE page_id=?',pid);if(p)this.run('INSERT INTO page_search VALUES(?,?,?,?)',pid,p.title,docText(JSON.parse(p.doc))+' '+JSON.parse(p.tasks).map(t=>[t.label,t.quantity,t.unit,t.category,t.note].filter(Boolean).join(' ')).join(' '),this.attachList(pid).map(a=>a.name).join(' '))}
 snapshot(pid){const p=this.get('SELECT * FROM pages WHERE id=?',pid);const snap={title:p.title,doc:JSON.parse(p.doc),kind:p.kind,tasks:JSON.parse(p.tasks),attachments:this.attachList(pid).map(a=>a.id)};this.run('INSERT INTO versions VALUES(?,?,?,?,?)',pid,p.revision,JSON.stringify(snap),p.modified_by,now());this.index(pid);this.knowledgeSync?.(this,pid)}
 newPage(sid,uid,title='Nowa strona',kind='note',doc=emptyDoc(),tasks=[],{parentId=null,snapshot=true}={}){
  ensure(kinds.includes(kind),422,'invalid_kind');const section=this.get('SELECT * FROM sections WHERE id=?',sid);ensure(section&&!section.is_group&&!section.deleted,422,'not_section');
  if(parentId){const parent=this.get('SELECT * FROM pages WHERE id=? AND section_id=? AND deleted IS NULL',parentId,sid);ensure(parent&&this.ancestors('pages',parent,null,'section_id').every(x=>!x.deleted),422,'invalid_parent')};
  let pid=id(),t=now(),position=this.get('SELECT COALESCE(MAX(position),-1)+1 n FROM pages WHERE section_id=? AND parent_id IS ?',sid,parentId).n;
  const clean=cleanDoc(doc);this.run('INSERT INTO pages(id,section_id,title,doc,kind,tasks,position,created,updated,modified_by,parent_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)',pid,sid,text(title),JSON.stringify(clean),kind,JSON.stringify(cleanTasks(tasks,kind)),position,t,t,uid,parentId);
  this.validateDocAttachments(pid,clean);if(snapshot)this.snapshot(pid);return pid;
 }
 revision(p,rev){ensure(Number.isInteger(rev)&&p.revision===rev,409,'conflict')}
 touchPage(pid,uid){this.run('UPDATE pages SET revision=revision+1,updated=?,modified_by=? WHERE id=?',now(),uid,pid);this.snapshot(pid)}
 visiblePages(user,keys=null){
  const allowed=this.listBooks(user).filter(b=>keys?(!b.pin&&(!keys.books||keys.books.includes(b.id))):this.unlocked(b,user));
  const pages=[];for(const b of allowed){
   const sections=new Map(this.all('SELECT * FROM sections WHERE book_id=?',b.id).map(s=>[s.id,s]));
   const rows=this.all('SELECT p.*,s.book_id,s.title sectionTitle,b.title notebookTitle FROM pages p JOIN sections s ON s.id=p.section_id JOIN notebooks b ON b.id=s.book_id WHERE s.book_id=?',b.id);
   const byId=new Map(rows.map(p=>[p.id,p]));
   function active(row,map,scope){let cur=row,seen=new Set();while(cur){if(cur.deleted||seen.has(cur.id)||seen.size>=100)return false;seen.add(cur.id);if(!cur.parent_id)return true;const parent=map.get(cur.parent_id);if(!parent||parent[scope]!==cur[scope])return false;cur=parent}return false}
   for(const p of rows){const s=sections.get(p.section_id);if(s&&!s.is_group&&active(s,sections,'book_id')&&active(p,byId,'section_id'))pages.push(p)}
  }
  return {books:allowed,pages};
 }
}
