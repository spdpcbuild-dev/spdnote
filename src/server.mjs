import http from 'node:http';
import { readFileSync, existsSync, mkdirSync, writeFileSync, renameSync, unlinkSync, statSync, createReadStream, openSync, closeSync, writeSync, fsyncSync, fstatSync, constants } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Collaboration } from './collaboration.mjs';
import { createAbout } from './about.mjs';
import { emptyTrash, runTrashRetention, saveTrashPolicy, trashPolicy, trashSummary } from './trash.mjs';
import { initKnowledge,syncKnowledge,copyKnowledge,stopKnowledge,knowledgeRoutes } from './knowledge.mjs';
import { portabilityRoutes,sweepPortability } from './portability.mjs';
import { Store,isId,docAttachmentIds,id,token,digest,now,days,ensure,err,text,kinds,role,cleanDoc,cleanTasks,emptyDoc,hashSecret,verifySecret,normalizeEmail } from './db.mjs';

import QRCode from 'qrcode';
import {BUILTIN_TEMPLATES} from './templates.mjs';
import {normalizeNotebookColor} from '../public/notebook-colors.js';

const publicDir=fileURLToPath(new URL('../public/',import.meta.url));
const version='0.9.5-beta.1';
const scopes=['summary:read','notes:read','tasks:read','status:read'];
const mimeTypes={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json; charset=utf-8','.ico':'image/x-icon','.png':'image/png','.webmanifest':'application/manifest+json; charset=utf-8'};
const cookieName='spdnote_session';
const safeKey=(x)=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
function cookies(req){return Object.fromEntries(String(req.headers.cookie||'').split(';').map(s=>s.trim().split('=')).filter(a=>a.length===2))}
function json(res,data,status=200){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store'});res.end(JSON.stringify(data))}
function security(res){res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; frame-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'")}
async function readBody(req,limit=4*1024*1024){const length=Number(req.headers['content-length']||0);ensure(Number.isSafeInteger(length)&&length>=0&&length<=limit,413,'body_too_large');const chunks=[];let total=0;for await(const chunk of req){total+=chunk.length;ensure(total<=limit,413,'body_too_large');chunks.push(chunk)}return Buffer.concat(chunks)}
async function body(req){ensure(String(req.headers['content-type']||'').split(';')[0]==='application/json',415,'json_required');let x;try{x=JSON.parse((await readBody(req)).toString())}catch(e){if(e.status)throw e;throw err(400,'bad_json')}ensure(x&&typeof x==='object'&&!Array.isArray(x),422,'invalid_shape');req.spdnoteReauth?.();return x}
const publicUser=(u)=>({id:u.id,name:u.name,username:u.username,email:normalizeEmail(u.username),admin:!!u.admin,theme:u.theme,locale:u.locale});
function attachmentMime(b){if(b.length>=8&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';if(b.length>=4&&b[0]===255&&b[1]===216&&b.at(-2)===255&&b.at(-1)===217)return 'image/jpeg';if(b.length>=12&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')return 'image/webp';if(b.subarray(0,5).toString()==='%PDF-')return 'application/pdf';return 'application/octet-stream'}
const safeFilename=(n)=>text(String(n).replace(/[\\/\r\n\x00-\x1f]/g,'_'),200);
function replaceTaskIds(tasks){return tasks.map(t=>({...t,id:id(),done:false,...(t.result?{result:'pending'}:{})}))}
export function createApp({dataDir=process.env.DATA_DIR||'./data',baseUrl=process.env.BASE_URL||'',uploadLimit=Number(process.env.MAX_UPLOAD_MB||25)*1024*1024,releaseFetch=globalThis.fetch}={}){
 const db=new Store(resolve(dataDir));sweepPortability(db);const collab=new Collaboration(db);initKnowledge(db);db.knowledgeSync=syncKnowledge;const files=join(db.dir,'attachments');mkdirSync(files,{recursive:true,mode:0o700});
 const about=createAbout(version,{releaseFetch});
 let origin=null;if(baseUrl){const u=new URL(baseUrl);ensure(['http:','https:'].includes(u.protocol)&&u.pathname==='/'&&!u.username&&!u.password&&!u.search&&!u.hash,500,'invalid_base_url');origin=u.origin}
 const secure=origin?.startsWith('https:')||false;
 const siteCookie=(s,age=1209600)=>cookieName+'='+s+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age+(secure?'; Secure':'');
 const userAuth=req=>db.sessionAuth(cookies(req)[cookieName]);
 const requestOrigin=(req)=>origin||(req.socket.encrypted?'https://':'http://')+req.headers.host;
 const guard=(req,user=null)=>{const o=req.headers.origin;if(o)ensure(o===requestOrigin(req),403,'bad_origin');if(req.headers['sec-fetch-site'])ensure(['same-origin','none'].includes(req.headers['sec-fetch-site']),403,'bad_origin');if(user)ensure(req.headers['x-spdnote-csrf']===user.csrf,403,'csrf')};
 function safeBook(b,u){return {id:b.id,title:b.title,colour:b.colour,position:b.position,revision:b.revision,permission:b.permission,shared:b.permission!=='owner'||!!db.get('SELECT 1 FROM members WHERE book_id=?',b.id),protected:!!b.pin,locked:!db.unlocked(b,u),pinMinutes:b.pin_minutes}}
 function bookTree(u){return db.listBooks(u).map(b=>{let out=safeBook(b,u);out.sections=out.locked?[]:db.all('SELECT * FROM sections WHERE book_id=? AND deleted IS NULL ORDER BY position,id',b.id).filter(s=>db.ancestors('sections',s,'is_group','book_id').every(x=>!x.deleted)).map(s=>({id:s.id,title:s.title,position:s.position,revision:s.revision,parentId:s.parent_id||null,group:!!s.is_group,pages:s.is_group?[]:db.all('SELECT p.*,COALESCE(f.favourite,0) favourite,COALESCE(f.pinned,0) pinned FROM pages p LEFT JOIN preferences f ON f.page_id=p.id AND f.user_id=? WHERE p.section_id=? AND p.deleted IS NULL ORDER BY p.position,p.id',u.id,s.id).filter(p=>db.ancestors('pages',p,null,'section_id').every(x=>!x.deleted)).map(p=>({id:p.id,title:p.title,position:p.position,kind:p.kind,revision:p.revision,updated:p.updated,favourite:p.favourite,pinned:p.pinned,parentId:p.parent_id||null,completed:JSON.parse(p.tasks).filter(t=>t.done).length,total:JSON.parse(p.tasks).length}))}));return out})}
 function link(req,p){return requestOrigin(req)+'/notebooks/'+p.book_id+'/sections/'+p.section_id+'/pages/'+p.id}
 function widgetPage(req,p,u){let f=db.get('SELECT favourite,pinned FROM preferences WHERE user_id=? AND page_id=?',u.id,p.id);return {id:p.id,title:p.title,notebookTitle:p.notebookTitle,sectionTitle:p.sectionTitle,href:link(req,p),updatedAt:p.updated,favourite:!!f?.favourite,pinned:!!f?.pinned}}
 function taskCounts(pages){let completed=0,pending=0;for(let p of pages)for(let t of JSON.parse(p.tasks))t.done?completed++:pending++;return {completed,pending,total:completed+pending}}
 function nextPos(t,col,scope,parent=null){return db.get('SELECT COALESCE(MAX(position),-1)+1 n FROM '+t+' WHERE '+col+'=?'+(t==='notebooks'?'':' AND parent_id IS ?'),...([scope,...(t==='notebooks'?[]:[parent])])).n}
 function sortMove(t,col,scope,itemId,targetIndex,parent=null){const rows=db.all('SELECT id,position FROM '+t+' WHERE '+col+'=? AND deleted IS NULL'+(t==='notebooks'?'':' AND parent_id IS ?')+' ORDER BY position,id',...([scope,...(t==='notebooks'?[]:[parent])]));const i=rows.findIndex(r=>r.id===itemId);ensure(i>=0&&Number.isInteger(targetIndex)&&targetIndex>=0&&targetIndex<rows.length,422,'invalid_position');const [x]=rows.splice(i,1);rows.splice(targetIndex,0,x);rows.forEach((r,j)=>{if(r.position!==j)db.run('UPDATE '+t+' SET position=? WHERE id=?',j,r.id)})}
 function sectionParent(parent,bid,u){if(parent==null)return null;const {s,b}=db.section(parent,u,{write:true});ensure(b.id===bid&&s.is_group,422,'invalid_parent');return s.id}
 function pageParent(parent,sid,u){if(parent==null)return null;const {p}=db.page(parent,u,{write:true});ensure(p.section_id===sid,422,'invalid_parent');return p.id}
 const copyName=t=>t.slice(0,193)+' (copy)';
 function copyPage(p,sid,u,parent=null,top=true){const pid=db.newPage(sid,u.id,top?copyName(p.title):p.title,p.kind,emptyDoc(),JSON.parse(p.tasks).map(t=>({...t,id:id()})),{parentId:parent,snapshot:false});const map=new Map();for(let a of db.all('SELECT * FROM attachments WHERE page_id=? AND deleted IS NULL',p.id)){const aid=id();map.set(a.id,aid);db.run('INSERT INTO attachments(id,page_id,storage,name,mime,size,sha,created) VALUES(?,?,?,?,?,?,?,?)',aid,pid,a.storage,a.name,a.mime,a.size,a.sha,now())}const doc=JSON.parse(p.doc);function remap(n){if(n.t==='attachment'){ensure(map.has(n.attachmentId),409,'invalid_attachment');n.attachmentId=map.get(n.attachmentId)}for(const c of n.c||[])remap(c)}for(const n of doc)remap(n);db.validateDocAttachments(pid,doc);db.run('UPDATE pages SET doc=? WHERE id=?',JSON.stringify(doc),pid);db.snapshot(pid);copyKnowledge(db,p.id,pid);for(let c of db.all('SELECT * FROM pages WHERE parent_id=? AND deleted IS NULL ORDER BY position,id',p.id))copyPage(c,sid,u,pid,false);return pid}
 function copySection(s,bid,u,parent=null,top=true){const sid=id();db.run('INSERT INTO sections(id,book_id,title,position,parent_id,is_group) VALUES(?,?,?,?,?,?)',sid,bid,top?copyName(s.title):s.title,nextPos('sections','book_id',bid,parent),parent,s.is_group);if(s.is_group){for(const c of db.all('SELECT * FROM sections WHERE parent_id=? AND deleted IS NULL ORDER BY position,id',s.id))copySection(c,bid,u,sid,false)}else{for(let p of db.all('SELECT * FROM pages WHERE section_id=? AND parent_id IS NULL AND deleted IS NULL ORDER BY position,id',s.id))copyPage(p,sid,u,null,false)}return sid}
 async function dispatch(req,res){
  security(res);const url=new URL(req.url,'http://localhost'),path=url.pathname,method=req.method;const match=(re)=>path.match(re);
  
  if(path==='/api/v1/health'&&method==='GET'){try{db.get('SELECT 1');return json(res,{status:'ok',version})}catch{return json(res,{status:'unavailable'},503)}}
  const host=String(req.headers.host||'');const hostAllowed=new Set((process.env.ALLOWED_HOSTS||'').split(',').map(x=>x.trim()).filter(Boolean));if(origin)hostAllowed.add(new URL(origin).host);ensure(hostAllowed.has(host)||(!origin&&/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host)),403,'bad_host');
  if(!path.startsWith('/api/')){
    ensure(['GET','HEAD'].includes(method),405,'method_not_allowed');let name=path==='/'||/^\/notebooks\/[^/]+\/sections\/[^/]+\/pages\/[^/]+$/.test(path)?'index.html':path.slice(1);ensure(/^[a-zA-Z0-9_.-]+$/.test(name),404,'not_found');const file=join(publicDir,name);ensure(existsSync(file)&&statSync(file).isFile(),404,'not_found');let ext=name.slice(name.lastIndexOf('.'));res.writeHead(200,{'Content-Type':mimeTypes[ext]||'application/octet-stream','Cache-Control':'no-cache'});return method==='HEAD'?res.end():res.end(readFileSync(file))}
  if(!path.startsWith('/api/v1/'))throw err(404,'not_found');
  if(path==='/api/v1/bootstrap'&&method==='GET')return json(res,{setup:db.userCount()===0,version});
  if(path==='/api/v1/setup'&&method==='POST'){guard(req);ensure(db.userCount()===0,409,'already_setup');db.rate('setup:'+req.socket.remoteAddress,10,60000);const v=await body(req);const uid=await db.createUser(v.email??v.username,v.name,v.password,true);const s=db.session(uid);res.setHeader('Set-Cookie',siteCookie(s.s));return json(res,{user:s.user,csrf:s.csrf},201)}
  if(path==='/api/v1/register'&&method==='POST'){guard(req);let v=await body(req);db.rate('register:'+req.socket.remoteAddress,15,60000);const uid=await db.createUser(v.email??v.username,v.name,v.password,false,v.invite);const s=db.session(uid);res.setHeader('Set-Cookie',siteCookie(s.s));return json(res,{user:s.user,csrf:s.csrf},201)}
  if(path==='/api/v1/login'&&method==='POST'){guard(req);let v=await body(req);const login=v.email??v.username;ensure(typeof login==='string'&&login.trim().length<=254&&typeof v.password==='string',422,'invalid_credentials');let identifier=login.trim(),k='login:'+digest(identifier.toLowerCase()),ip='loginip:'+req.socket.remoteAddress;db.rate(ip,40,60000);db.rate(k,5,60000);let u=db.get('SELECT * FROM users WHERE username=?',identifier);ensure(u&&!u.disabled&&!u.reset_pending&&!u.deleted_at&&await verifySecret(v.password,u.password),401,'invalid_credentials');ensure(db.get('SELECT id FROM users WHERE id=? AND disabled=0 AND deleted_at IS NULL AND reset_pending=0 AND password=?',u.id,u.password),401,'invalid_credentials');db.resetRate(k);const s=db.session(u.id);res.setHeader('Set-Cookie',siteCookie(s.s));return json(res,{user:s.user,csrf:s.csrf})}
  if(path==='/api/v1/invites/resolve'&&method==='POST'){
   guard(req);db.rate('invite-resolve:'+req.socket.remoteAddress,30,60000);
   const v=await body(req);ensure(typeof v.token==='string'&&v.token.length<=128,403,'invalid_invite');
   const i=db.get('SELECT email,expires,used,revoked,admin,created_by FROM invites WHERE hash=?',digest(v.token));
   ensure(i&&i.email&&!i.used&&!i.revoked&&i.expires>Date.now(),403,'invalid_invite');
   ensure(db.get('SELECT id FROM users WHERE id=? AND admin=1 AND disabled=0 AND deleted_at IS NULL AND reset_pending=0',i.created_by),403,'invalid_invite');return json(res,{email:i.email,admin:!!i.admin,expires:new Date(i.expires).toISOString()});
  }
  if((path==='/api/v1/password-reset/resolve'||path==='/api/v1/password-reset')&&method==='POST'){
   guard(req);db.rate('reset:'+req.socket.remoteAddress,15,60000);const v=await body(req);ensure(typeof v.token==='string'&&v.token.length<=128,403,'invalid_reset');
   const key=digest(v.token);const lookup=()=>{const r=db.get('SELECT r.*,u.username FROM password_resets r JOIN users u ON u.id=r.user_id JOIN users a ON a.id=r.created_by WHERE r.hash=? AND r.expires>? AND r.used=0 AND r.revoked=0 AND u.disabled=0 AND u.deleted_at IS NULL AND u.reset_pending=1 AND a.admin=1 AND a.disabled=0 AND a.deleted_at IS NULL AND a.reset_pending=0',key,Date.now());ensure(r,403,'invalid_reset');return r};
   const r=lookup();if(path.endsWith('/resolve'))return json(res,{email:r.username,expires:new Date(r.expires).toISOString()});ensure(typeof v.password==='string'&&v.password.length>=10&&v.password.length<=256,422,'invalid_password');const pass=await hashSecret(v.password);db.tx(()=>{lookup();db.run('UPDATE users SET password=?,reset_pending=0 WHERE id=?',pass,r.user_id);db.run('UPDATE password_resets SET used=1 WHERE hash=?',key);db.run('UPDATE password_resets SET revoked=1 WHERE user_id=? AND hash<>?',r.user_id,key);db.run('DELETE FROM sessions WHERE user_id=?',r.user_id);db.run('UPDATE api_keys SET revoked=1 WHERE user_id=?',r.user_id)});return json(res,{ok:true})
  }
  const widget=path.startsWith('/api/v1/widget/')||path==='/api/v1/status';
  if(widget){
   ensure(method==='GET',405,'method_not_allowed');const auth=String(req.headers.authorization||'');const k=db.keyAuth(auth.startsWith('Bearer ')?auth.slice(7):'');ensure(k,401,'invalid_key');db.rate('api:'+k.id,240,60000);const u={id:k.user_id};const requireScope=s=>ensure(k.scopes.includes(s),403,'missing_scope');
   if(path==='/api/v1/status'){requireScope('status:read');return json(res,{status:'ok',version})}
   const visible=db.visiblePages(u,k);const lim=Number(url.searchParams.get('limit')||10);ensure(Number.isInteger(lim)&&lim>=1&&lim<=50,422,'invalid_limit');
   if(path==='/api/v1/widget/summary'){requireScope('summary:read');return json(res,{notebooks:visible.books.length,sharedNotebooks:visible.books.filter(b=>b.owner_id!==u.id).length,pages:visible.pages.length,...(k.scopes.includes('tasks:read')?{tasks:taskCounts(visible.pages)}:{})})}
   if(path==='/api/v1/widget/tasks'){requireScope('tasks:read');return json(res,taskCounts(visible.pages))}
   if(path==='/api/v1/widget/recent'||path==='/api/v1/widget/favourites'){requireScope('notes:read');let items=visible.pages.map(p=>widgetPage(req,p,u));if(path.endsWith('favourites'))items=items.filter(p=>p.favourite||p.pinned).sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id));else items.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id));return json(res,{items:items.slice(0,lim)})}
   throw err(404,'not_found');
  }
  let u=userAuth(req);ensure(u,401,'unauthorized');if(!['GET','HEAD'].includes(method))guard(req,u);req.spdnoteReauth=()=>{const fresh=userAuth(req);ensure(fresh&&fresh.id===u.id&&fresh.session_hash===u.session_hash,401,'unauthorized');return fresh};
  const ctx={db,files,origin,userAuth,guard,json,body,readBody,link,publicUser,requestOrigin,id,now,ensure,err};const args={req,res,url,path,method,u};
  if(await collab.route({req,res,path,u,body,json,userAuth}))return;if(await portabilityRoutes(ctx,args))return;if(await knowledgeRoutes(ctx,args))return;
  if(path==='/api/v1/about'&&method==='GET')return json(res,about.facts());
  if(path==='/api/v1/about/updates'&&method==='POST'){await body(req);db.rate('updatecheck:'+u.id,6,60000);const result=await about.check();req.spdnoteReauth();return json(res,result)}
  if(path==='/api/v1/me'&&method==='GET')return json(res,{user:publicUser(u),csrf:u.csrf,version});
  if(path==='/api/v1/logout'&&method==='POST'){db.run('DELETE FROM sessions WHERE hash=?',u.session_hash);res.setHeader('Set-Cookie',siteCookie('',0));return json(res,{ok:true})}
  if(path==='/api/v1/me'&&method==='PATCH'){const v=await body(req);ensure(['dark','light'].includes(v.theme)&&['pl','en'].includes(v.locale),422,'invalid_settings');db.run('UPDATE users SET theme=?,locale=? WHERE id=?',v.theme,v.locale,u.id);return json(res,{user:publicUser(db.get('SELECT * FROM users WHERE id=?',u.id))})}
  if(path==='/api/v1/me/identity'&&method==='PATCH'){
   const v=await body(req),email=normalizeEmail(v.email);ensure(email,422,'invalid_email');
   const name=text(v.name,100);db.rate('identity:'+u.id,5,60000);ensure(await verifySecret(v.password,u.password),401,'invalid_credentials');
   ensure(userAuth(req),401,'unauthorized');
   db.tx(()=>{ensure(!db.get('SELECT id FROM users WHERE username=? AND id<>?',email,u.id),409,'username_taken');db.run('UPDATE users SET username=?,name=? WHERE id=?',email,name,u.id);db.run('UPDATE invites SET revoked=1 WHERE email=? AND used=0',email)});
   db.resetRate('identity:'+u.id);return json(res,{user:publicUser(db.get('SELECT * FROM users WHERE id=?',u.id))});
  }
  if(path==='/api/v1/users'&&method==='GET')return json(res,{users:db.all('SELECT id,name,username,admin FROM users WHERE disabled=0 AND deleted_at IS NULL AND reset_pending=0 ORDER BY name').map(x=>({id:x.id,name:x.name,email:normalizeEmail(x.username),admin:!!x.admin}))});
  if(path==='/api/v1/admin/users'&&method==='GET'){
   ensure(u.admin,403,'forbidden');return json(res,{users:db.all('SELECT id,name,username,admin,disabled,created,reset_pending FROM users WHERE deleted_at IS NULL ORDER BY name').map(x=>({...x,email:normalizeEmail(x.username),admin:!!x.admin,disabled:!!x.disabled,resetPending:!!x.reset_pending}))});
  }
  const resetTarget=match(/^\/api\/v1\/admin\/users\/([^/]+)\/reset-password$/);
  if(resetTarget&&['POST','DELETE'].includes(method)){ensure(u.admin,403,'forbidden');const v=await body(req);db.rate('adminreset:'+u.id,10,60000);ensure(await verifySecret(v.adminPassword,u.password),401,'invalid_credentials');const fresh=req.spdnoteReauth();ensure(fresh.admin&&fresh.password===u.password,403,'forbidden');const raw=token(),expires=Date.now()+900000;return json(res,db.tx(()=>{const target=db.get('SELECT * FROM users WHERE id=? AND disabled=0 AND deleted_at IS NULL',resetTarget[1]);ensure(target&&target.id!==u.id,404,'not_found');ensure(typeof v.confirmation==='string'&&v.confirmation.trim().toLowerCase()===target.username.toLowerCase(),422,'confirmation_required');db.run('UPDATE password_resets SET revoked=1 WHERE user_id=? AND used=0',target.id);if(method==='DELETE'){db.run('UPDATE users SET reset_pending=0 WHERE id=?',target.id);return {ok:true}}db.run('INSERT INTO password_resets(hash,user_id,created_by,expires) VALUES(?,?,?,?)',digest(raw),target.id,u.id,expires);db.run('UPDATE users SET reset_pending=1 WHERE id=?',target.id);db.run('DELETE FROM sessions WHERE user_id=?',target.id);db.run('UPDATE api_keys SET revoked=1 WHERE user_id=?',target.id);return {resetLink:requestOrigin(req)+'/#reset='+raw,expires:new Date(expires).toISOString()}}))}
  const targetUser=match(/^\/api\/v1\/admin\/users\/([^/]+)$/);
  if(targetUser&&['PATCH','DELETE'].includes(method)){
   ensure(u.admin,403,'forbidden');const v=await body(req);
   ensure(userAuth(req)?.admin,403,'forbidden');
   const result=db.tx(()=>{
    const target=db.get('SELECT * FROM users WHERE id=? AND deleted_at IS NULL',targetUser[1]);ensure(target,404,'not_found');
    const protect=()=>{ensure(target.id!==u.id,403,'protected_admin');if(target.admin&&!target.disabled)ensure(db.get('SELECT count(*) n FROM users WHERE admin=1 AND disabled=0 AND deleted_at IS NULL AND id<>?',target.id).n>0,403,'last_admin')};
    if(method==='PATCH'){
     ensure((Object.hasOwn(v,'admin')||Object.hasOwn(v,'disabled'))&&(!Object.hasOwn(v,'admin')||typeof v.admin==='boolean')&&(!Object.hasOwn(v,'disabled')||typeof v.disabled==='boolean'),422,'invalid_user');
     const admin=v.admin??!!target.admin,disabled=v.disabled??!!target.disabled;
     if(!admin||disabled)protect();
     db.run('UPDATE users SET admin=?,disabled=? WHERE id=?',Number(admin),Number(disabled),target.id);
     if(disabled||admin!==!!target.admin)db.run('DELETE FROM sessions WHERE user_id=?',target.id);
     if(disabled)db.run('UPDATE api_keys SET revoked=1 WHERE user_id=?',target.id);
     if(disabled||!admin){db.run('UPDATE invites SET revoked=1 WHERE created_by=? AND used=0',target.id);db.run('UPDATE password_resets SET revoked=1 WHERE created_by=? AND used=0',target.id)}
     return {ok:true};
    }
    protect();
    ensure(typeof v.confirmation==='string'&&v.confirmation.trim().toLowerCase()===target.username.toLowerCase(),422,'confirmation_required');
    const archived=db.run('UPDATE notebooks SET deleted=COALESCE(deleted,?) WHERE owner_id=? AND deleted IS NULL',now(),target.id);
    db.run('DELETE FROM members WHERE user_id=? OR book_id IN (SELECT id FROM notebooks WHERE owner_id=?)',target.id,target.id);
    db.run('DELETE FROM unlocks WHERE book_id IN (SELECT id FROM notebooks WHERE owner_id=?)',target.id);
    db.run('DELETE FROM sessions WHERE user_id=?',target.id);
    db.run('DELETE FROM api_keys WHERE user_id=?',target.id);
    db.run('DELETE FROM preferences WHERE user_id=?',target.id);
    db.run('DELETE FROM templates WHERE owner_id=?',target.id);
    db.run('UPDATE invites SET revoked=1 WHERE used=0 AND (created_by=? OR email=?)',target.id,target.username);
    db.run('UPDATE password_resets SET revoked=1 WHERE user_id=? OR created_by=?',target.id,target.id);
    // Keep an anonymised foreign-key anchor for shared history and inaccessible archived notebooks.
    db.run('UPDATE users SET username=?,name=?,password=?,admin=0,disabled=1,deleted_at=? WHERE id=?','deleted:'+target.id,'Usunięty użytkownik','',now(),target.id);
    return {ok:true,archivedNotebooks:Number(archived.changes)};
   });
   return json(res,result);
  }
  if(path==='/api/v1/invites'&&method==='GET'){
   ensure(u.admin,403,'forbidden');
   return json(res,{invites:db.all('SELECT id,email,created,expires,used,revoked,admin FROM invites WHERE id IS NOT NULL ORDER BY created DESC').map(i=>({id:i.id,email:i.email,admin:!!i.admin,created:i.created,expires:new Date(i.expires).toISOString(),status:i.used?'used':i.revoked?'revoked':i.expires<=Date.now()?'expired':'pending'}))});
  }
  if(path==='/api/v1/invites'&&method==='POST'){
   ensure(u.admin,403,'forbidden');const v=await body(req),email=normalizeEmail(v.email);
   ensure(email,422,'invalid_email');ensure(v.admin===undefined||typeof v.admin==='boolean',422,'invalid_user');const admin=v.admin===true,hours=Number(v.hours??24);ensure(Number.isInteger(hours)&&hours>=1&&hours<=168,422,'invalid_expiry');
   ensure(!db.get('SELECT id FROM users WHERE username=?',email),409,'username_taken');
   const key=token(),iid=id(),expires=Date.now()+hours*3600000,link=requestOrigin(req)+'/#invite='+key;
   const qr=await QRCode.toDataURL(link,{errorCorrectionLevel:'M',width:320,margin:4});
   ensure(userAuth(req)?.admin,403,'forbidden');db.tx(()=>{ensure(!db.get('SELECT id FROM users WHERE username=?',email),409,'username_taken');db.run('UPDATE invites SET revoked=1 WHERE email=? AND used=0',email);db.run('INSERT INTO invites(hash,created_by,expires,id,email,created,admin) VALUES(?,?,?,?,?,?,?)',digest(key),u.id,expires,iid,email,now(),Number(admin))});
   return json(res,{id:iid,email,admin,link,qr,expires:new Date(expires).toISOString()},201);
  }
  const targetInvite=match(/^\/api\/v1\/invites\/([^/]+)$/);
  if(targetInvite&&method==='DELETE'){
   ensure(u.admin,403,'forbidden');const i=db.get('SELECT id,used FROM invites WHERE id=?',targetInvite[1]);ensure(i,404,'not_found');ensure(!i.used,409,'invite_used');
   db.run('UPDATE invites SET revoked=1 WHERE id=?',i.id);return json(res,{ok:true});
  }
  if(path==='/api/v1/notebooks'&&method==='GET')return json(res,{notebooks:bookTree(u)});
  if(path==='/api/v1/notebooks'&&method==='POST'){let v=await body(req);const colour=normalizeNotebookColor(v.colour);ensure(colour,422,'invalid_colour');let bid=id(),sid=id();db.tx(()=>{let pos=db.get('SELECT COALESCE(MAX(position),-1)+1 n FROM notebooks WHERE owner_id=?',u.id).n;db.run('INSERT INTO notebooks(id,owner_id,title,colour,position) VALUES(?,?,?,?,?)',bid,u.id,text(v.title),colour,pos);db.run('INSERT INTO sections(id,book_id,title,position) VALUES(?,?,?,0)',sid,bid,typeof v.sectionTitle==='string'?text(v.sectionTitle):'General')});return json(res,{id:bid,sectionId:sid},201)}
  let m;
  if((m=match(/^\/api\/v1\/notebooks\/([^/]+)$/))){
   const bid=m[1];ensure(safeKey(bid),404,'not_found');
   if(method==='PATCH'){let v=await body(req),b=db.access(bid,u,{owner:true});db.revision(b,v.revision);const colour=normalizeNotebookColor(v.colour??b.colour);ensure(colour,422,'invalid_colour');db.run('UPDATE notebooks SET title=?,colour=?,revision=revision+1 WHERE id=?',text(v.title??b.title),colour,bid);return json(res,{ok:true})}
   if(method==='DELETE'){db.access(bid,u,{owner:true});db.tx(()=>{db.run('UPDATE notebooks SET deleted=?,revision=revision+1 WHERE id=?',now(),bid);db.run('DELETE FROM unlocks WHERE book_id=?',bid)});return json(res,{ok:true})}
  }
  if((m=match(/^\/api\/v1\/notebooks\/([^/]+)\/sections$/))&&method==='POST'){const v=await body(req),b=db.access(m[1],u,{write:true}),parent=sectionParent(v.parentId,b.id,u),sid=id();db.run('INSERT INTO sections(id,book_id,title,position,parent_id,is_group) VALUES(?,?,?,?,?,?)',sid,b.id,text(v.title),nextPos('sections','book_id',b.id,parent),parent,Number(v.group===true));return json(res,{id:sid},201)}
  if((m=match(/^\/api\/v1\/notebooks\/([^/]+)\/copy$/))&&method==='POST'){const v=await body(req),b=db.access(m[1],u,{owner:true});ensure(v.confirm===true,422,'confirmation_required');return json(res,db.tx(()=>{const bid=id();db.run('INSERT INTO notebooks(id,owner_id,title,colour,position,pin,pin_minutes) VALUES(?,?,?,?,?,?,?)',bid,u.id,text(v.title??copyName(b.title)),b.colour,nextPos('notebooks','owner_id',u.id),b.pin,b.pin_minutes);for(const section of db.all('SELECT * FROM sections WHERE book_id=? AND parent_id IS NULL AND deleted IS NULL ORDER BY position,id',b.id))copySection(section,bid,u,null,false);return {id:bid,sectionId:db.get('SELECT id FROM sections WHERE book_id=? AND is_group=0 ORDER BY position,id',bid)?.id??null}}),201)}

  if((m=match(/^\/api\/v1\/notebooks\/([^/]+)\/members$/))){
   if(method==='GET'){const b=db.access(m[1],u,{owner:true});return json(res,{members:db.all('SELECT u.id,u.name,u.username,m.permission FROM members m JOIN users u ON u.id=m.user_id WHERE m.book_id=?',b.id)})}
   if(method==='PUT'){const v=await body(req),b=db.access(m[1],u,{owner:true});ensure(v.userId!==u.id&&db.get('SELECT id FROM users WHERE id=? AND disabled=0',v.userId),422,'invalid_user');db.tx(()=>{db.run('INSERT INTO members VALUES(?,?,?) ON CONFLICT(book_id,user_id) DO UPDATE SET permission=excluded.permission',b.id,v.userId,role(v.permission));db.run('UPDATE notebooks SET revision=revision+1 WHERE id=?',b.id)});return json(res,{ok:true})}
   if(method==='DELETE'){const v=await body(req),b=db.access(m[1],u,{owner:true});db.tx(()=>{db.run('DELETE FROM members WHERE book_id=? AND user_id=?',b.id,v.userId);db.run('DELETE FROM unlocks WHERE book_id=? AND session_hash IN (SELECT hash FROM sessions WHERE user_id=?)',b.id,v.userId);db.run('UPDATE notebooks SET revision=revision+1 WHERE id=?',b.id)});return json(res,{ok:true})}
  }
  if((m=match(/^\/api\/v1\/notebooks\/([^/]+)\/pin$/))&&method==='PUT'){
   const v=await body(req),b=db.access(m[1],u,{owner:true,unlock:false});let k='pin:'+u.id+':'+b.id;
   if(b.pin){db.rate(k);db.rate('pinuser:'+u.id,15);ensure(await verifySecret(v.currentPin,b.pin),403,'wrong_pin');db.resetRate(k)}
   ensure(v.pin===''||typeof v.pin==='string'&&/^\d{4,6}$/.test(v.pin),422,'invalid_pin');let minutes=Number(v.minutes||5);ensure([1,5,10,15,30].includes(minutes),422,'invalid_timeout');let next=v.pin?await hashSecret(v.pin):null;
   db.tx(()=>{const current=db.access(b.id,u,{owner:true,unlock:false});ensure(current.revision===b.revision,409,'conflict');db.run('UPDATE notebooks SET pin=?,pin_minutes=?,revision=revision+1 WHERE id=?',next,minutes,b.id);db.run('DELETE FROM unlocks WHERE book_id=?',b.id)});return json(res,{ok:true})
  }
  if((m=match(/^\/api\/v1\/notebooks\/([^/]+)\/(unlock|lock|touch)$/))&&method==='POST'){
   const b=db.access(m[1],u,{unlock:false,deleted:true});ensure(!b.deleted||b.permission==='owner',404,'not_found');if(m[2]==='lock'){db.run('DELETE FROM unlocks WHERE session_hash=? AND book_id=?',u.session_hash,b.id);return json(res,{ok:true})}
   ensure(b.pin,422,'no_pin');
   if(m[2]==='touch'){ensure(db.unlocked(b,u),423,'pin_locked');db.run('UPDATE unlocks SET expires=? WHERE session_hash=? AND book_id=?',Date.now()+b.pin_minutes*60000,u.session_hash,b.id);return json(res,{ok:true})}
   let v=await body(req),k='pin:'+u.id+':'+b.id;db.rate(k);db.rate('pinuser:'+u.id,15);ensure(await verifySecret(v.pin,b.pin),403,'wrong_pin');const cur=db.access(b.id,u,{unlock:false,deleted:true});ensure(cur.pin===b.pin,409,'conflict');db.resetRate(k);db.run('INSERT INTO unlocks VALUES(?,?,?) ON CONFLICT(session_hash,book_id) DO UPDATE SET expires=excluded.expires',u.session_hash,b.id,Date.now()+b.pin_minutes*60000);return json(res,{ok:true,expires:Date.now()+b.pin_minutes*60000})
  }
  if((m=match(/^\/api\/v1\/notebooks\/([^/]+)\/(?:reorder|move)$/))&&method==='POST'){const v=await body(req),b=db.access(m[1],u,{owner:true});db.tx(()=>sortMove('notebooks','owner_id',u.id,b.id,v.position));return json(res,{ok:true})}
  if((m=match(/^\/api\/v1\/sections\/([^/]+)$/))){
   if(method==='PATCH'){const v=await body(req),{s,b}=db.section(m[1],u,{write:true});db.revision(s,v.revision);db.run('UPDATE sections SET title=?,revision=revision+1 WHERE id=?',text(v.title),s.id);return json(res,{ok:true})}
   if(method==='DELETE'){const {s}=db.section(m[1],u,{write:true});db.run('UPDATE sections SET deleted=?,revision=revision+1 WHERE id=?',now(),s.id);return json(res,{ok:true})}
  }
  if((m=match(/^\/api\/v1\/sections\/([^/]+)\/reorder$/))&&method==='POST'){const v=await body(req),{s,b}=db.section(m[1],u,{write:true});db.tx(()=>sortMove('sections','book_id',b.id,s.id,v.position,s.parent_id));return json(res,{ok:true})}
  if((m=match(/^\/api\/v1\/sections\/([^/]+)\/move$/))&&method==='POST'){
   const v=await body(req),{s,b}=db.section(m[1],u,{write:true}),dest=db.access(v.bookId,u,{write:true}),parent=sectionParent(v.parentId,dest.id,u);ensure(b.id===dest.id||v.confirm===true,422,'confirm_visibility');return json(res,db.tx(()=>{const sub=db.subtree('sections',s,'book_id');ensure(!sub.some(x=>x.id===parent),422,'invalid_parent');let sid;if(v.copy){sid=copySection(s,dest.id,u,parent)}else{sid=s.id;for(const x of sub)db.run('UPDATE sections SET book_id=?,revision=revision+1 WHERE id=?',dest.id,x.id);db.run('UPDATE sections SET parent_id=?,position=? WHERE id=?',parent,nextPos('sections','book_id',dest.id,parent),sid)}if(v.position!==undefined)sortMove('sections','book_id',dest.id,sid,v.position,parent);return {ok:true,id:sid}}))
  }

  if((m=match(/^\/api\/v1\/sections\/([^/]+)\/pages$/))&&method==='POST'){const v=await body(req),{s}=db.section(m[1],u,{write:true});let kind=v.kind||'note',doc=v.doc||emptyDoc(),tasks=v.tasks||[];if(v.templateId){const builtin=Object.hasOwn(BUILTIN_TEMPLATES,v.templateId)?BUILTIN_TEMPLATES[v.templateId]:null;const t=builtin||db.get('SELECT * FROM templates WHERE id=? AND owner_id=?',v.templateId,u.id);ensure(t,404,'not_found');kind=t.kind;doc=builtin?t.doc:JSON.parse(t.doc);tasks=replaceTaskIds(builtin?t.tasks:JSON.parse(t.tasks))}let pid=db.tx(()=>db.newPage(s.id,u.id,v.title||'New page',kind,doc,tasks,{parentId:pageParent(v.parentId,s.id,u)}));return json(res,{id:pid},201)}
  if((m=match(/^\/api\/v1\/pages\/([^/]+)$/))){
   if(method==='GET'){let {p,b}=db.page(m[1],u);db.run('INSERT INTO preferences(user_id,page_id,last_opened) VALUES(?,?,?) ON CONFLICT(user_id,page_id) DO UPDATE SET last_opened=excluded.last_opened',u.id,p.id,now());return json(res,db.projectPage(p,u,b))}
   if(method==='PATCH'){const v=await body(req),fresh=req.spdnoteReauth();if(v.doc===undefined&&v.kind===undefined&&v.tasks===undefined){return json(res,db.tx(()=>{let {p,b}=db.page(m[1],fresh,{write:true});db.revision(p,v.revision);db.run('UPDATE pages SET title=? WHERE id=?',text(v.title,200,true)||'Untitled',p.id);db.touchPage(p.id,u.id);return db.projectPage(db.page(p.id,fresh).p,fresh,b)}))}return json(res,collab.save(m[1],fresh,v))}
   if(method==='DELETE'){const {p}=db.page(m[1],u,{write:true});db.tx(()=>{db.run('UPDATE pages SET deleted=? WHERE id=?',now(),p.id);db.touchPage(p.id,u.id)});return json(res,{ok:true})}
  }
  if((m=match(/^\/api\/v1\/pages\/([^/]+)\/preferences$/))&&method==='PATCH'){const v=await body(req),{p}=db.page(m[1],u);db.run('INSERT INTO preferences(user_id,page_id,favourite,pinned) VALUES(?,?,?,?) ON CONFLICT(user_id,page_id) DO UPDATE SET favourite=excluded.favourite,pinned=excluded.pinned',u.id,p.id,Number(v.favourite===true),Number(v.pinned===true));return json(res,{ok:true})}
  if((m=match(/^\/api\/v1\/pages\/([^/]+)\/reorder$/))&&method==='POST'){const v=await body(req),{p,s}=db.page(m[1],u,{write:true});db.tx(()=>sortMove('pages','section_id',s.id,p.id,v.position,p.parent_id));return json(res,{ok:true})}
  if((m=match(/^\/api\/v1\/pages\/([^/]+)\/move$/))&&method==='POST'){const v=await body(req),{p,b}=db.page(m[1],u,{write:true}),{s,b:dest}=db.section(v.sectionId,u,{write:true}),parent=pageParent(v.parentId,s.id,u);ensure(!s.is_group,422,'invalid_parent');ensure(b.id===dest.id||v.confirm===true,422,'confirm_visibility');return json(res,db.tx(()=>{const sub=db.subtree('pages',p,'section_id');ensure(!sub.some(x=>x.id===parent),422,'invalid_parent');let pid;if(v.copy){pid=copyPage(p,s.id,u,parent)}else{pid=p.id;for(const x of sub)db.run('UPDATE pages SET section_id=? WHERE id=?',s.id,x.id);db.run('UPDATE pages SET parent_id=?,position=? WHERE id=?',parent,nextPos('pages','section_id',s.id,parent),pid);for(const x of sub)db.touchPage(x.id,u.id)}if(v.position!==undefined)sortMove('pages','section_id',s.id,pid,v.position,parent);return {id:pid}}))}

  if((m=match(/^\/api\/v1\/pages\/([^/]+)\/versions$/))&&method==='GET'){const {p}=db.page(m[1],u);return json(res,{versions:db.all('SELECT v.revision,v.created,u.name AS author FROM versions v LEFT JOIN users u ON u.id=v.author WHERE page_id=? ORDER BY revision DESC',p.id)})}
  if((m=match(/^\/api\/v1\/pages\/([^/]+)\/versions\/(\d+)$/))){
   const {p}=db.page(m[1],u,{write:method==='POST'});const v=db.get('SELECT * FROM versions WHERE page_id=? AND revision=?',p.id,Number(m[2]));ensure(v,404,'not_found');const snap=JSON.parse(v.snapshot);
   if(method==='GET')return json(res,{snapshot:snap,revision:v.revision,created:v.created});
   if(method==='POST'){const x=await body(req);db.tx(()=>{const {p:current}=db.page(p.id,u,{write:true});db.revision(current,x.revision);db.run('UPDATE pages SET title=?,doc=?,kind=?,tasks=? WHERE id=?',snap.title,JSON.stringify(snap.doc),snap.kind,JSON.stringify(snap.tasks),p.id);db.run('UPDATE attachments SET deleted=? WHERE page_id=?',now(),p.id);for(let a of snap.attachments)db.run('UPDATE attachments SET deleted=NULL WHERE id=? AND page_id=?',a,p.id);db.validateDocAttachments(p.id,cleanDoc(snap.doc));db.touchPage(p.id,u.id)});let {p:current,b}=db.page(p.id,u);return json(res,db.projectPage(current,u,b))}
  }
  if((m=match(/^\/api\/v1\/pages\/([^/]+)\/attachments$/))&&method==='POST'){
   const {p}=db.page(m[1],u,{write:true});const rev=Number(req.headers['x-revision']);db.revision(p,rev);let name;try{name=safeFilename(decodeURIComponent(req.headers['x-filename']||'attachment'))}catch{throw err(422,'invalid_filename')};
   const length=Number(req.headers['content-length']||0);ensure(Number.isSafeInteger(length)&&length>=0&&length<=uploadLimit,413,'body_too_large');
   const aid=id(),storage=id(),file=join(files,storage),tmp=file+'.tmp',hash=createHash('sha256');let fd,total=0,first=Buffer.alloc(0),last=Buffer.alloc(0),published=false;
   try{fd=openSync(tmp,'wx',0o600);for await(const chunk of req){req.spdnoteReauth();db.page(p.id,u,{write:true});total+=chunk.length;ensure(total<=uploadLimit,413,'body_too_large');hash.update(chunk);if(first.length<16)first=Buffer.concat([first,chunk.subarray(0,16-first.length)]);last=chunk.length>=2?Buffer.from(chunk.subarray(-2)):Buffer.concat([last,chunk]).subarray(-2);let pos=0;while(pos<chunk.length)pos+=writeSync(fd,chunk,pos,chunk.length-pos)}ensure(total,422,'empty_file');fsyncSync(fd);closeSync(fd);fd=undefined;const mime=attachmentMime(Buffer.concat([first,last]));req.spdnoteReauth();db.tx(()=>{const current=db.page(p.id,u,{write:true}).p;db.revision(current,rev);renameSync(tmp,file);published=true;db.run('INSERT INTO attachments(id,page_id,storage,name,mime,size,sha,created) VALUES(?,?,?,?,?,?,?,?)',aid,p.id,storage,name,mime,total,hash.digest('hex'),now());db.touchPage(p.id,u.id)})}catch(e){if(published)try{unlinkSync(file)}catch{}throw e}finally{if(fd!==undefined)closeSync(fd);try{unlinkSync(tmp)}catch{}}
   let {p:current,b}=db.page(p.id,u);return json(res,db.projectPage(current,u,b),201)
  }

  if((m=match(/^\/api\/v1\/attachments\/([^/]+)$/))){
   const a=db.get('SELECT * FROM attachments WHERE id=? AND deleted IS NULL',m[1]);ensure(a,404,'not_found');const {p}=db.page(a.page_id,u,{write:method==='DELETE'});
   if(method==='DELETE'){const v=await body(req);db.tx(()=>{const current=db.page(p.id,u,{write:true}).p;db.revision(current,v.revision);const trim=nodes=>nodes.filter(n=>n.t!=='attachment'||n.attachmentId!==a.id).map(n=>n.c?{...n,c:trim(n.c)}:n);db.run('UPDATE pages SET doc=? WHERE id=?',JSON.stringify(trim(JSON.parse(current.doc))),p.id);db.run('UPDATE attachments SET deleted=? WHERE id=?',now(),a.id);db.touchPage(p.id,u.id)});let {p:current,b}=db.page(p.id,u);return json(res,db.projectPage(current,u,b))}
   if(method==='GET'||method==='HEAD'){ensure(isId(a.storage),404,'not_found');const f=join(files,a.storage);let fd;try{fd=openSync(f,constants.O_RDONLY|constants.O_NOFOLLOW)}catch{throw err(404,'not_found')}try{const st=fstatSync(fd);ensure(st.isFile()&&a.size===st.size&&a.size>0,404,'not_found');const inline=['image/png','image/jpeg','image/webp','application/pdf'].includes(a.mime);const headers={'Content-Type':inline?a.mime:'application/octet-stream','Content-Disposition':(inline?'inline':'attachment')+"; filename*=UTF-8''"+encodeURIComponent(safeFilename(a.name)),'Cache-Control':'private, no-store','Content-Security-Policy':"sandbox; default-src 'none'; frame-ancestors 'self'",'X-Frame-Options':'SAMEORIGIN','Accept-Ranges':'bytes'};let start=0,end=a.size-1,status=200;if(req.headers.range){const r=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);if(!r||!r[1]&&!r[2]){res.setHeader('Content-Range','bytes */'+a.size);throw err(416,'invalid_range')}if(!r[1]){const n=Number(r[2]);start=Math.max(0,a.size-n)}else{start=Number(r[1]);end=r[2]?Math.min(Number(r[2]),end):end}if(!(Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start<=end&&start<a.size)){res.setHeader('Content-Range','bytes */'+a.size);throw err(416,'invalid_range')}status=206;headers['Content-Range']='bytes '+start+'-'+end+'/'+a.size}headers['Content-Length']=end-start+1;res.writeHead(status,headers);if(method==='HEAD')return res.end();const stream=createReadStream(f,{fd,start,end,autoClose:false});for await(const chunk of stream){req.spdnoteReauth();db.page(a.page_id,u);ensure(db.get('SELECT 1 FROM attachments WHERE id=? AND deleted IS NULL',a.id),404,'not_found');if(!res.write(chunk))await new Promise((resolve,reject)=>{const done=()=>{res.off('close',closed);resolve()};const closed=()=>{res.off('drain',done);reject(err(499,'connection_closed'))};res.once('drain',done);res.once('close',closed);if(res.destroyed)closed()})}return res.end()}finally{closeSync(fd)}}

  }
  if(path==='/api/v1/search'&&method==='GET'){let q=text(url.searchParams.get('q')||'',200,true);if(!q)return json(res,{items:[]});const {pages}=db.visiblePages(u);const query=q.split(/\s+/).map(w=>'"'+w.replace(/"/g,'""')+'"*').join(' AND ');let found=new Set();try{found=new Set(db.all('SELECT page_id FROM page_search WHERE page_search MATCH ?',query).map(x=>x.page_id))}catch{}const lowered=q.toLowerCase();return json(res,{items:pages.filter(p=>found.has(p.id)||p.title.toLowerCase().includes(lowered)).slice(0,50).map(p=>widgetPage(req,p,u))})}
  if(path==='/api/v1/recent'&&method==='GET'){const {pages}=db.visiblePages(u);const items=pages.map(p=>({...widgetPage(req,p,u),lastOpened:db.get('SELECT last_opened FROM preferences WHERE user_id=? AND page_id=?',u.id,p.id)?.last_opened})).filter(p=>p.lastOpened).sort((a,b)=>b.lastOpened.localeCompare(a.lastOpened));return json(res,{items:items.slice(0,50)})}
  if(path==='/api/v1/favourites'&&method==='GET'){const {pages}=db.visiblePages(u);return json(res,{items:pages.map(p=>widgetPage(req,p,u)).filter(p=>p.pinned||p.favourite)})}
  if(path==='/api/v1/trash/policy'&&method==='GET')return json(res,trashPolicy(db,u.id));
  if(path==='/api/v1/trash/policy'&&method==='PUT'){const v=await body(req);return json(res,saveTrashPolicy(db,req.spdnoteReauth(),v))}
  if(path==='/api/v1/trash/empty'&&method==='POST'){const v=await body(req);return json(res,emptyTrash(db,files,req.spdnoteReauth(),v))}
  if(path==='/api/v1/trash'&&method==='GET'){let items=[];for(let b of db.all('SELECT * FROM notebooks WHERE owner_id=? AND deleted IS NOT NULL',u.id))items.push({type:'notebook',id:b.id,title:b.title,deleted:b.deleted,protected:!!b.pin,locked:!db.unlocked(b,u),bookId:b.id});for(let b of db.listBooks(u).filter(x=>x.permission!=='read'&&db.unlocked(x,u))){for(let s of db.all('SELECT * FROM sections WHERE book_id=?',b.id)){if(!db.ancestors('sections',s,'is_group','book_id').every(x=>!x.deleted))continue;if(s.deleted)items.push({type:'section',id:s.id,title:s.title,deleted:s.deleted,bookId:b.id});else for(let p of db.all('SELECT * FROM pages WHERE section_id=? AND deleted IS NOT NULL',s.id))if(db.ancestors('pages',p,null,'section_id').every(x=>!x.deleted))items.push({type:'page',id:p.id,title:p.title,deleted:p.deleted,bookId:b.id})}}return json(res,{items,purge:trashSummary(db,u)})}
  if(path==='/api/v1/trash/restore'&&method==='POST'){const v=await body(req);db.tx(()=>{if(v.type==='notebook'){const b=db.access(v.id,u,{owner:true,deleted:true});ensure(b.deleted,409,'not_deleted');db.run('UPDATE notebooks SET deleted=NULL,revision=revision+1 WHERE id=?',v.id)}else if(v.type==='section'){const {s,b,sectionAncestors}=db.section(v.id,u,{write:true,deleted:true});ensure(s.deleted&&!b.deleted&&sectionAncestors.every(x=>!x.deleted),409,'restore_parent');db.run('UPDATE sections SET deleted=NULL,revision=revision+1 WHERE id=?',s.id)}else if(v.type==='page'){const {p,s,b,sectionAncestors,pageAncestors}=db.page(v.id,u,{write:true,deleted:true});ensure(p.deleted&&!s.deleted&&!b.deleted&&sectionAncestors.every(x=>!x.deleted)&&pageAncestors.every(x=>!x.deleted),409,'restore_parent');db.run('UPDATE pages SET deleted=NULL WHERE id=?',p.id);db.touchPage(p.id,u.id)}else throw err(422,'invalid_type')});return json(res,{ok:true})}
  if(path==='/api/v1/templates'&&method==='GET')return json(res,{templates:[...Object.entries(BUILTIN_TEMPLATES).map(([id,t])=>({id,name:t.name,kind:t.kind,builtin:true})),...db.all('SELECT id,name,kind FROM templates WHERE owner_id=? ORDER BY name',u.id)]});
  if(path==='/api/v1/templates'&&method==='POST'){const v=await body(req),{p,b}=db.page(v.pageId,u);ensure(!b.pin,403,'protected_template');ensure(docAttachmentIds(JSON.parse(p.doc)).length===0,422,'template_attachment_reference');const tid=id();db.run('INSERT INTO templates VALUES(?,?,?,?,?,?)',tid,u.id,text(v.name),p.doc,p.kind,JSON.stringify(replaceTaskIds(JSON.parse(p.tasks))));return json(res,{id:tid},201)}
  if(path==='/api/v1/api-keys'&&method==='GET')return json(res,{keys:db.all('SELECT id,prefix,label,scopes,books,created,expires FROM api_keys WHERE user_id=? AND revoked=0 ORDER BY created DESC',u.id).map(k=>({...k,scopes:JSON.parse(k.scopes),books:k.books?JSON.parse(k.books):null}))});
  if(path==='/api/v1/api-keys'&&method==='POST'){const v=await body(req);ensure(Array.isArray(v.scopes)&&v.scopes.length&&v.scopes.every(s=>scopes.includes(s)),422,'invalid_scope');let books=null;if(v.books!==null&&v.books!==undefined){ensure(Array.isArray(v.books)&&v.books.length<=1000,422,'invalid_books');books=[...new Set(v.books)];books.forEach(b=>db.access(b,u,{unlock:false}))}let raw='spdn_'+token(),kid=id(),ex=v.days?days(Number(v.days)):null;ensure(!v.days||Number(v.days)>=1&&Number(v.days)<=365,422,'invalid_expiry');db.run('INSERT INTO api_keys(id,user_id,hash,prefix,label,scopes,books,created,expires) VALUES(?,?,?,?,?,?,?,?,?)',kid,u.id,digest(raw),raw.slice(0,12),text(v.label),JSON.stringify([...new Set(v.scopes)]),books?JSON.stringify(books):null,now(),ex);return json(res,{id:kid,key:raw},201)}
  if((m=match(/^\/api\/v1\/api-keys\/([^/]+)$/))&&method==='DELETE'){ensure(db.get('SELECT 1 FROM api_keys WHERE id=? AND user_id=?',m[1],u.id),404,'not_found');db.run('UPDATE api_keys SET revoked=1 WHERE id=?',m[1]);return json(res,{ok:true})}
  if((m=match(/^\/api\/v1\/api-keys\/([^/]+)\/rotate$/))&&method==='POST'){const k=db.get('SELECT * FROM api_keys WHERE id=? AND user_id=? AND revoked=0',m[1],u.id);ensure(k,404,'not_found');const raw='spdn_'+token();db.run('UPDATE api_keys SET hash=?,prefix=? WHERE id=?',digest(raw),raw.slice(0,12),k.id);return json(res,{id:k.id,key:raw})}
  throw err(404,'not_found');
 }
 const retention=()=>{try{const result=runTrashRetention(db,files);if(result.errors||result.deferredFiles)console.warn('trash retention deferred work',result.errors,result.deferredFiles)}catch{console.warn('trash retention failed; no unverified cleanup')}};
 retention();const retentionTimer=setInterval(retention,60*60*1000);retentionTimer.unref();
 const server=http.createServer((req,res)=>{dispatch(req,res).catch(e=>{if(res.headersSent){res.destroy();return}if(!e.status)console.error('request error',e.message);json(res,{error:e.code||'server_error'},e.status||500)})});
 server.requestTimeout=120000;server.headersTimeout=15000;
 return {server,db,close:async()=>{clearInterval(retentionTimer);await new Promise(r=>server.close(r));await stopKnowledge(db);db.close()}};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const app=createApp();const port=Number(process.env.PORT||8080);app.server.listen(port,'0.0.0.0',()=>console.log('SPDnote '+version+' listening on '+port));for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>app.close().then(()=>process.exit(0)));
}
