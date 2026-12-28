import { lstatSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { ensure } from './db.mjs';

const POLICY='trash:policy:', GC='trash:gc:';
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const valid=x=>x&&typeof x.enabled==='boolean'&&Number.isInteger(x.days)&&x.days>=7&&x.days<=90;
export function trashPolicy(db,uid){
 try{const x=JSON.parse(db.get('SELECT value FROM meta WHERE key=?',POLICY+uid)?.value||'null');if(valid(x))return {enabled:x.enabled,days:x.days}}catch{}
 return {enabled:false,days:30};
}
export function saveTrashPolicy(db,u,v){
 db.activePrincipal(u);ensure(valid(v),422,'invalid_trash_policy');
 const policy={enabled:v.enabled,days:v.days};
 db.run('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',POLICY+u.id,JSON.stringify(policy));return policy;
}
function roots(db,uid,{shared=true,protectedBooks=true}={}){
 const result=[];
 for(const book of db.all('SELECT * FROM notebooks WHERE owner_id=?',uid)){
  const isShared=!!db.get('SELECT 1 FROM members WHERE book_id=?',book.id);
  if((!shared&&isShared)||(!protectedBooks&&book.pin))continue;
  const add=(type,row)=>result.push({type,id:row.id,deleted:row.deleted,book,shared:isShared});
  if(book.deleted){add('notebook',book);continue}
  for(const section of db.all('SELECT * FROM sections WHERE book_id=?',book.id)){
   if(db.ancestors('sections',section,'is_group','book_id').some(x=>x.deleted))continue;
   if(section.deleted){add('section',section);continue}
   for(const p of db.all('SELECT * FROM pages WHERE section_id=? AND deleted IS NOT NULL',section.id)){
    if(db.ancestors('pages',p,null,'section_id').some(x=>x.deleted))continue;
    add('page',p);
   }
  }
 }
 return result;
}
export function trashSummary(db,u){
 db.activePrincipal(u);
 const items=[];let protectedHidden=false;
 for(const r of roots(db,u.id)){
  if(r.book.pin&&!db.unlocked(r.book,u)){protectedHidden=true;continue}
  items.push({type:r.type,id:r.id,deleted:r.deleted,protected:!!r.book.pin,shared:r.shared});
 }
 return {items,protectedHidden,bulkCount:items.filter(i=>!i.protected).length,policy:trashPolicy(db,u.id)};
}
function descendants(db,r){
 let books=[],sections=[],pages=[];
 if(r.type==='notebook'){books=[r.book];sections=db.all('SELECT * FROM sections WHERE book_id=?',r.book.id)}
 else if(r.type==='section'){
  const section=db.get('SELECT * FROM sections WHERE id=?',r.id);sections=db.subtree('sections',section,'book_id');
 }else{
  const page=db.get('SELECT * FROM pages WHERE id=?',r.id);pages=db.subtree('pages',page,'section_id');
 }
 if(sections.length)pages=db.all('SELECT * FROM pages WHERE section_id IN (SELECT value FROM json_each(?))',JSON.stringify(sections.map(x=>x.id)));
 return {books,sections,pages};
}
const older=(date,cutoff)=>typeof date==='string'&&Number.isFinite(Date.parse(date))&&Date.parse(date)<cutoff;
function purge(db,chosen,{cutoff=null}={}){
 const report={purged:0,notebooks:0,sections:0,pages:0,skipped:0};
 for(const r of chosen){
  const tree=descendants(db,r);
  if(cutoff!==null&&(!older(r.deleted,cutoff)||[...tree.sections,...tree.pages].some(x=>x.deleted&&!older(x.deleted,cutoff)))){report.skipped++;continue}
  const pids=JSON.stringify(tree.pages.map(x=>x.id)),sids=JSON.stringify(tree.sections.map(x=>x.id));
  const attachments=db.all('SELECT id,storage FROM attachments WHERE page_id IN (SELECT value FROM json_each(?))',pids);
  const aid=JSON.stringify(attachments.map(x=>x.id));
  // Existing versions and active documents must not keep an ID belonging to the purged subtree.
  // Normal writes enforce same-page references; this extra guard fails closed on legacy/inconsistent data.
  ensure(!db.get(`SELECT 1 FROM versions v,json_tree(v.snapshot) j WHERE v.page_id NOT IN (SELECT value FROM json_each(?)) AND j.value IN (SELECT value FROM json_each(?)) LIMIT 1`,pids,aid),409,'trash_referenced');
  ensure(!db.get(`SELECT 1 FROM pages p,json_tree(p.doc) j WHERE p.id NOT IN (SELECT value FROM json_each(?)) AND j.key='attachmentId' AND j.value IN (SELECT value FROM json_each(?)) LIMIT 1`,pids,aid),409,'trash_referenced');
  db.db.exec('PRAGMA defer_foreign_keys=ON');
  // Explicit dependent rows, including collaboration history; knowledge tables have ON DELETE CASCADE.
  for(const table of ['versions','preferences','document_updates','document_presence','attachments','page_search'])db.run('DELETE FROM '+table+' WHERE page_id IN (SELECT value FROM json_each(?))',pids);
  db.run('DELETE FROM pages WHERE id IN (SELECT value FROM json_each(?))',pids);
  db.run('DELETE FROM sections WHERE id IN (SELECT value FROM json_each(?))',sids);
  if(tree.books.length){
   db.run('DELETE FROM unlocks WHERE book_id=?',r.book.id);db.run('DELETE FROM members WHERE book_id=?',r.book.id);
   db.run('DELETE FROM notebooks WHERE id=?',r.book.id);
  }
  for(const a of attachments){if(uuid(a.storage)&&!db.get('SELECT 1 FROM attachments WHERE storage=?',a.storage))db.run('INSERT OR IGNORE INTO meta(key,value) VALUES(?,?)',GC+a.storage,'pending')}
  report.purged++;report.notebooks+=tree.books.length;report.sections+=tree.sections.length;report.pages+=tree.pages.length;
 }
 return report;
}
export function sweepTrashFiles(db,files){
 let filesRemoved=0,deferredFiles=0;
 for(const row of db.all('SELECT key FROM meta WHERE key LIKE ?',GC+'%')){
  const storage=row.key.slice(GC.length);
  if(!uuid(storage)||db.get('SELECT 1 FROM attachments WHERE storage=?',storage)){db.run('DELETE FROM meta WHERE key=?',row.key);continue}
  try{
   const path=join(files,storage);
   try{const stat=lstatSync(path);if(!stat.isFile()||stat.isSymbolicLink()){deferredFiles++;continue}unlinkSync(path);filesRemoved++}
   catch(e){if(e.code!=='ENOENT')throw e}
   db.run('DELETE FROM meta WHERE key=?',row.key);
  }catch{deferredFiles++}
 }
 return {filesRemoved,deferredFiles};
}
export function emptyTrash(db,files,u,request){
 db.activePrincipal(u);
 ensure(request.confirmed===true&&['bulk','single'].includes(request.mode)&&Array.isArray(request.items)&&request.items.length>0&&request.items.length<=10000,422,'confirmation_required');
 if(request.mode==='single')ensure(request.items.length===1,422,'confirmation_required');
 const result=db.tx(()=>{
  db.activePrincipal(u);const available=new Map(roots(db,u.id).map(r=>[r.type+':'+r.id,r]));
  const keys=new Set(),chosen=[];
  for(const item of request.items){
   ensure(item&&uuid(item.id)&&['notebook','section','page'].includes(item.type)&&typeof item.deleted==='string',422,'invalid_trash_item');
   const key=item.type+':'+item.id;ensure(!keys.has(key),422,'invalid_trash_item');keys.add(key);
   const r=available.get(key);ensure(r,404,'not_found');ensure(r.deleted===item.deleted,409,'trash_changed');
   if(r.book.pin){ensure(request.mode==='single',423,'pin_locked');ensure(db.unlocked(r.book,u),423,'pin_locked')}
   chosen.push(r);
  }
  return purge(db,chosen);
 });
 return {...result,...sweepTrashFiles(db,files)};
}
export function runTrashRetention(db,files,clock=Date.now()){
 const report={purged:0,errors:0};
 for(const row of db.all('SELECT key FROM meta WHERE key LIKE ?',POLICY+'%')){
  const uid=row.key.slice(POLICY.length),policy=trashPolicy(db,uid);
  if(!policy.enabled||!db.get('SELECT 1 FROM users WHERE id=? AND disabled=0 AND deleted_at IS NULL AND reset_pending=0',uid))continue;
  try{
   const result=db.tx(()=>{
    const current=trashPolicy(db,uid);if(!current.enabled)return {purged:0};
    const cutoff=clock-current.days*86400000;
    return purge(db,roots(db,uid,{shared:false,protectedBooks:false}).filter(r=>older(r.deleted,cutoff)),{cutoff});
   });report.purged+=result.purged;
  }catch{report.errors++}
 }
 return {...report,...sweepTrashFiles(db,files)};
}
