const dbName='spdnote-drafts-v1';
const encoder=new TextEncoder(),decoder=new TextDecoder();
const uuid=()=>crypto.randomUUID?.()||'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>(c==='x'?Math.random()*16|0:8+Math.random()*4|0).toString(16));
const content=p=>({title:p.title,doc:p.doc,kind:p.kind,tasks:p.tasks,revision:p.revision});
const clone=x=>JSON.parse(JSON.stringify(x));
function database(){return new Promise((resolve,reject)=>{const req=indexedDB.open(dbName,1);req.onupgradeneeded=()=>req.result.createObjectStore('drafts');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
async function request(mode,fn){
 const db=await database();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('drafts',mode);const r=fn(tx.objectStore('drafts'));let result;r.addEventListener('success',()=>{result=r.result});tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('draft_storage_failed'))})}finally{db.close()}
}
function keyBytes(raw){return Uint8Array.from(atob(raw.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))}
async function cryptoKey(raw){if(!crypto.subtle||!raw)throw Error('draft_encryption_unavailable');return crypto.subtle.importKey('raw',keyBytes(raw),{name:'AES-GCM'},false,['encrypt','decrypt'])}
export class DraftSync{
 constructor(api){this.api=api;this.user=null;this.records=new Map();this.serial=Promise.resolve()}
 queue(fn){const run=this.serial.catch(()=>{}).then(fn);this.serial=run;return run}
 key(pid){return this.user+':'+pid}
 async open(userId,page){
  if(this.user&&this.user!==userId){this.records.clear()}
  this.user=userId;const key=this.key(page.id);let recovered=null,draftError=null;
  try{const row=await request('readonly',s=>s.get(key));if(row){
   const k=await cryptoKey(page.draftKey);recovered=JSON.parse(decoder.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv,additionalData:encoder.encode(key)},k,row.cipher)));
   if(recovered.payload.revision>page.revision)throw Error('draft_revision_invalid');
  }}catch(e){if(e.name==='OperationError'){await request('readwrite',s=>s.delete(key)).catch(()=>{})}else draftError=e.message||'draft_storage_failed'}
  if(page.permission==='read'){await this.clear(page.id);return {base:page,page,payload:null,dirty:false}}
  if(recovered){this.records.set(page.id,recovered);return {base:page,page:{...page,...recovered.payload},payload:recovered.payload,dirty:true}}
  return {base:page,page,payload:null,dirty:false,draftError};
 }
 capture(page,payload){
  if(!this.user||page.permission==='read')return Promise.reject(Error('draft_not_writable'));
  const key=this.key(page.id),copy=clone(payload),old=this.records.get(page.id);
  const rec=old&&JSON.stringify(old.payload)===JSON.stringify(copy)?old:{payload:copy,mutationId:uuid()};
  this.records.set(page.id,rec);
  return this.queue(async()=>{if(this.records.get(page.id)!==rec)return;const k=await cryptoKey(page.draftKey);const iv=crypto.getRandomValues(new Uint8Array(12));const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(key)},k,encoder.encode(JSON.stringify(rec)));if(this.records.get(page.id)!==rec)return;await request('readwrite',s=>s.put({iv,cipher},key))});
 }
 async save(page,payload){
  // If local durability is unavailable (insecure context/storage denied), still try
  // saving online. Caller must show the capture failure and not claim offline durability.
  const uid=this.user,pending=this.capture(page,payload);
  const rec=this.records.get(page.id);
  await pending.catch(()=>{});
  if(!rec||uid!==this.user||!this.records.has(page.id))throw Error('draft_not_writable');
  const saved=await this.api('/pages/'+page.id,'PATCH',{...rec.payload,mutationId:rec.mutationId});
  if(this.records.get(page.id)===rec)await this.clear(page.id,rec);
  return saved;
 }
 async poll(page){let timer;try{return await Promise.race([this.api('/pages/'+page.id+'/sync','POST',{}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('sync_timeout')),8000)})])}finally{clearTimeout(timer)}}
 async forget(pid){await this.serial.catch(()=>{});this.records.delete(pid)}
 async clear(pid,expected){
  if(expected&&this.records.get(pid)!==expected)return;
  this.records.delete(pid);const key=this.key(pid);return this.queue(()=>request('readwrite',s=>s.delete(key))).catch(()=>{});
 }
 async purge(){const uid=this.user;this.records.clear();if(!uid)return;
  await this.queue(()=>request('readwrite',s=>{const r=s.openCursor();r.onsuccess=()=>{const cursor=r.result;if(cursor){if(String(cursor.key).startsWith(uid+':'))cursor.delete();cursor.continue()}};return r})).catch(()=>{});this.user=null;
 }
 // Rebase unsent edits taken while a save was in flight. If server merged remote
 // content, retain the previous base and submit the new local draft rather than
 // marking remote edits as deleted by rebasing against an unseen document.
 rebase(page,payload,sent,saved){const same=['title','doc','kind','tasks'].every(k=>JSON.stringify(content(sent)[k])===JSON.stringify(content(saved)[k]));
  return {...payload,revision:same?saved.revision:sent.revision};
 }
}
export function installOffline(){
 if('serviceWorker'in navigator&&window.isSecureContext)navigator.serviceWorker.register('/offline-worker.js',{scope:'/'}).catch(error=>console.warn('SPDnote offline shell unavailable',error));
}
