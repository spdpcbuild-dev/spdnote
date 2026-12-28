import {cleanDoc,cleanTasks,kinds,text,now,id,ensure,digest,err} from './db.mjs';

const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const conflict=()=>{throw err(409,'merge_conflict')};
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const missing=Symbol('missing');
function spliceOf(base,next,equal){
 let start=0,end=0;
 while(start<base.length&&start<next.length&&equal(base[start],next[start]))start++;
 while(end<base.length-start&&end<next.length-start&&equal(base[base.length-1-end],next[next.length-1-end]))end++;
 return {start,end:base.length-end,insert:next.slice(start,next.length-end)};
}
function mergeSequence(base,a,b,equal){
 const x=spliceOf(base,a,equal),y=spliceOf(base,b,equal);
 if(x.start===y.start)conflict();
 if(x.end>y.start&&y.end>x.start)conflict();
 let out=base.slice();for(const edit of [x,y].sort((a,b)=>b.start-a.start))out.splice(edit.start,edit.end-edit.start,...edit.insert);
 return out;
}
export function mergeValue(base,a,b){
 if(eq(a,b))return a;if(eq(base,a))return b;if(eq(base,b))return a;
 if(typeof base==='string'&&typeof a==='string'&&typeof b==='string')return mergeSequence([...base],[...a],[...b],(x,y)=>x===y).join('');
 if(Array.isArray(base)&&Array.isArray(a)&&Array.isArray(b)){
  if(base.length===a.length&&base.length===b.length)return base.map((v,i)=>mergeValue(v,a[i],b[i]));
  return mergeSequence(base,a,b,eq);
 }
 if(plain(base)&&plain(a)&&plain(b)){
  const out=Object.create(null);for(const k of new Set([...Object.keys(base),...Object.keys(a),...Object.keys(b)])){
   const v=mergeValue(Object.hasOwn(base,k)?base[k]:missing,Object.hasOwn(a,k)?a[k]:missing,Object.hasOwn(b,k)?b[k]:missing);
   if(v!==missing)out[k]=v;
  }return out;
 }
 return conflict();
}
// Tasks have durable IDs. Merge each changed field independently; simultaneous reorders
// that cannot be reconciled are rejected instead of silently dropping a task or edit.
export function mergeTasks(base,a,b){
 const map=t=>new Map(t.map(v=>[v.id,v])),m=map(base),x=map(a),y=map(b);
 const vals=new Map();for(const key of new Set([...m.keys(),...x.keys(),...y.keys()])){
  const v=mergeValue(m.get(key)??missing,x.get(key)??missing,y.get(key)??missing);if(v!==missing)vals.set(key,v);
 }
 const original=base.map(t=>t.id),onlyOld=t=>t.filter(v=>m.has(v.id)&&vals.has(v.id)).map(v=>v.id);
 const old=original.filter(k=>vals.has(k)),ax=onlyOld(a),by=onlyOld(b);
 const order=mergeValue(old,ax,by);
 // New rows: preserve each author's insertion order and anchor to predecessor when possible.
 for(const list of [a,b]){let prev=null;for(const t of list){if(!vals.has(t.id))continue;if(!order.includes(t.id)){const pos=prev===null?0:order.indexOf(prev)+1;order.splice(pos,0,t.id)}prev=t.id}}
 return order.map(k=>vals.get(k));
}
function content(v){
 ensure(kinds.includes(v.kind),422,'invalid_kind');
 return {title:text(v.title,200,true)||'Untitled',kind:v.kind,doc:cleanDoc(v.doc),tasks:cleanTasks(v.tasks,v.kind)};
}
export class Collaboration {
 constructor(db){this.db=db;db.db.exec(`
 CREATE TABLE IF NOT EXISTS document_updates(page_id TEXT NOT NULL REFERENCES pages(id),actor_id TEXT NOT NULL REFERENCES users(id),mutation_id TEXT NOT NULL,request_hash TEXT NOT NULL,revision INTEGER NOT NULL,created TEXT NOT NULL,PRIMARY KEY(page_id,actor_id,mutation_id));
 CREATE TABLE IF NOT EXISTS document_presence(page_id TEXT NOT NULL REFERENCES pages(id),session_hash TEXT NOT NULL REFERENCES sessions(hash) ON DELETE CASCADE,seen INTEGER NOT NULL,PRIMARY KEY(page_id,session_hash));
 CREATE INDEX IF NOT EXISTS ix_presence_seen ON document_presence(seen);
 `)}
 save(pid,u,v){
  const db=this.db;return db.tx(()=>{
   let {p,b}=db.page(pid,u,{write:true});const local=content(v);
   ensure(Number.isInteger(v.revision)&&v.revision>0&&v.revision<=p.revision,409,'conflict');
   const mutation=v.mutationId;let hash;
   if(mutation!==undefined){
    ensure(typeof mutation==='string'&&/^[a-f0-9-]{36}$/i.test(mutation),422,'invalid_mutation');hash=digest(JSON.stringify([v.revision,local]));
    const logged=db.get('SELECT * FROM document_updates WHERE page_id=? AND actor_id=? AND mutation_id=?',pid,u.id,mutation);
    if(logged){ensure(logged.request_hash===hash,409,'mutation_reused');return db.projectPage(p,u,b)}
   }else db.revision(p,v.revision);
   const remoteRaw={title:p.title,kind:p.kind,doc:JSON.parse(p.doc),tasks:JSON.parse(p.tasks)},remote=content(remoteRaw);let next=local;
   if(v.revision!==p.revision){
    const row=db.get('SELECT snapshot FROM versions WHERE page_id=? AND revision=?',pid,v.revision);ensure(row,409,'merge_conflict');const base=content(JSON.parse(row.snapshot));
    const kind=mergeValue(base.kind,local.kind,remote.kind);
    // Kind transitions have different task schemas: concurrent edits must not be reinterpreted.
    if(kind!==base.kind&&(!eq(base.tasks,local.tasks)&&!eq(base.tasks,remote.tasks)))conflict();
    next=content({title:mergeValue(base.title,local.title,remote.title),kind,doc:mergeValue(base.doc,local.doc,remote.doc),tasks:mergeTasks(base.tasks,local.tasks,remote.tasks)});
   }
   db.validateDocAttachments(pid,next.doc);
   if(!eq(next,remote)){
    const old=new Map(remoteRaw.tasks.map(t=>[t.id,t]));const tasks=next.tasks.map(t=>{const before=old.get(t.id);if(t.done!==before?.done||t.result!==before?.result){t.actor=u.id;t.changedAt=now()}else if(before){if(before.actor)t.actor=before.actor;if(before.changedAt)t.changedAt=before.changedAt}return t});
    db.run('UPDATE pages SET title=?,doc=?,kind=?,tasks=? WHERE id=?',next.title,JSON.stringify(next.doc),next.kind,JSON.stringify(tasks),pid);db.touchPage(pid,u.id);
    ({p,b}=db.page(pid,u,{write:true}));
   }
   if(mutation)db.run('INSERT INTO document_updates VALUES(?,?,?,?,?,?)',pid,u.id,mutation,hash,p.revision,now());
   return db.projectPage(p,u,b);
  })
 }
 presence(pid,u){
  const db=this.db,{p,b}=db.page(pid,u);const t=Date.now();
  db.run('DELETE FROM document_presence WHERE seen<?',t-15000);
  db.run('INSERT INTO document_presence VALUES(?,?,?) ON CONFLICT(page_id,session_hash) DO UPDATE SET seen=excluded.seen',pid,u.session_hash,t);
  const out=new Map();for(const row of db.all('SELECT d.session_hash,s.user_id,s.expires,u.name FROM document_presence d JOIN sessions s ON s.hash=d.session_hash JOIN users u ON u.id=s.user_id WHERE page_id=? AND seen>? AND expires>? AND disabled=0',pid,t-15000,t)){
   try{const other={id:row.user_id,session_hash:row.session_hash};db.page(pid,other);out.set(other.id,{id:other.id,name:row.name})}catch{}
  }
  return {page:db.projectPage(p,u,b),presence:[...out.values()]};
 }
 async route({req,res,path,u,body,json,userAuth}){
  const match=/^\/api\/v1\/pages\/([^/]+)\/sync$/.exec(path);if(!match)return false;
  ensure(req.method==='POST',405,'method_not_allowed');await body(req);u=userAuth(req);ensure(u,401,'unauthorized');
  json(res,this.presence(match[1],u));return true;
 }
}
