/** Knowledge UI uses existing authenticated transport and modal; no external services. */
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const query=v=>new URLSearchParams(Object.entries(v).filter(([,x])=>x!==null&&x!==undefined)).toString();
export function createKnowledgeUI({api,modal,closeModal,state,refreshTreeOnly,findPage,flush,lang}) {
 const l=(pl,en)=>lang?.()==='en'?en:pl;
 // A global modal may show data from a notebook other than the active editor.
 // Close it when a previously visible page loses access or a PIN is relocked;
 // do not leave protected snippets on screen during an offline session.
 let guardState=null,checkingGuard=false;
 const visibleTree=books=>new Map((books||[]).filter(b=>!b.locked).flatMap(b=>(b.sections||[]).flatMap(s=>(s.pages||[]).map(p=>[p.id,b.permission]))));
 function showModal(title,html,submit){
  const token=crypto.randomUUID?.()||String(Date.now())+Math.random();
  guardState={token,user:state.user?.id,visible:visibleTree(state.books),checked:Date.now()};
  modal(title,'<div data-knowledge-view="'+esc(token)+'">'+html+'</div>',submit);
  return token;
 }
 const modalCurrent=token=>guardState?.token===token&&!!document.querySelector('[data-knowledge-view="'+token+'"]');
 setInterval(async()=>{
  const guard=guardState;
  if(!guard||checkingGuard||!document.querySelector('[data-knowledge-view="'+guard.token+'"]'))return;
  if(state.user?.id!==guard.user){closeModal();guardState=null;return}
  checkingGuard=true;
  try{
   const next=visibleTree((await api('/notebooks')).notebooks);
   if(guardState!==guard||!document.querySelector('[data-knowledge-view="'+guard.token+'"]'))return;
   if([...guard.visible].some(([pid,permission])=>!next.has(pid)||next.get(pid)!==permission)){closeModal();guardState=null;return}
   guard.visible=next;guard.checked=Date.now();
  }catch{if(guardState===guard&&Date.now()-guard.checked>15000){closeModal();guardState=null}}
  finally{checkingGuard=false}
 },4000);
 const button=(action,label,attrs='',cls='outline')=>'<button type="button" class="'+cls+'" data-knowledge="'+action+'" '+attrs+'>'+esc(label)+'</button>';
 const field=(label,content)=>'<label class="field">'+esc(label)+content+'</label>';
 const form=(html,label=l('Zapisz','Save'))=>'<form id="modal-form" class="knowledge-form">'+html+'<div class="dialog-actions"><button type="button" data-action="modal-close">'+esc(l('Anuluj','Cancel'))+'</button><button type="submit" class="primary">'+esc(label)+'</button></div></form>';
 const option=(value,label,current)=>'<option value="'+esc(value)+'" '+(String(value)===String(current)?'selected':'')+'>'+esc(label)+'</option>';
 const pageName=p=>esc(p.title)+'<small>'+esc(p.notebookTitle+' / '+p.sectionTitle)+'</small>';
 const writable=p=>p&&p.permission!=='read';
 const pageId=()=>{if(!state.pid||!state.page)throw new Error(l('Otwórz notatkę.','Open a note.'));return state.pid};
 const err=e=>({
  conflict:l('Konflikt. Odśwież i spróbuj ponownie.','Conflict. Refresh and retry.'),
  not_found:l('Treść nie jest dostępna.','Content is not available.'),
  forbidden:l('Brak uprawnień.','Permission denied.'),
  pin_locked:l('Notes jest zablokowany.','Notebook is locked.'),
  invalid_assignee:l('Ta osoba nie ma uprawnień do edycji notesu.','This person cannot edit the notebook.'),
  ocr_unavailable:l('Lokalny silnik OCR nie jest dostępny.','The local OCR engine is unavailable.'),
  ocr_timeout:l('Przekroczono czas OCR.','OCR timed out.'),
  ocr_failed:l('Nie udało się rozpoznać tekstu.','Text recognition failed.'),
  ocr_interrupted:l('Przerwano podczas restartu. Możesz ponowić ręcznie.','Interrupted by restart. Retry manually.'),
  ocr_unsupported:l('Nieobsługiwany lub zbyt duży plik (limit 10 MB).','Unsupported or oversized file (10 MB limit).'),
  ocr_busy:l('Rozpoznawanie już trwa.','Recognition is already running.'),
  ocr_queue_full:l('Kolejka OCR jest pełna. Spróbuj później.','OCR queue is full. Retry later.'),
  not_checklist:l('To nie jest checklista.','This is not a checklist.'),
  invalid_link:l('Nieprawidłowy odnośnik.','Invalid link.')
 }[e.code||e.message]||e.message||l('Wystąpił błąd','An error occurred'));
 const showError=e=>{const el=document.querySelector('#modal-error');if(el)el.textContent=err(e);else console.warn('SPDnote knowledge action failed')};
 let taskFilter={status:'open',priority:'all',assignee:'all',due:'all',q:'',page:1};
 let taskCache=[];
 let searchFilter={q:'',tag:'',page:1};
 let searchCache=[];
 let activePid=null;
 let linkCache=[];
 const pager=(total,page,limit,action)=>'<div class="knowledge-pager">'+button(action,l('Poprzednia','Previous'),'data-page="'+(page-1)+'" '+(page<=1?'disabled':''))+'<span>'+esc(page+' / '+Math.max(1,Math.ceil(total/limit))+' · '+total)+'</span>'+button(action,l('Następna','Next'),'data-page="'+(page+1)+'" '+(page*limit>=total?'disabled':''))+'</div>';
 const itemLink=(p,action='open')=>button(action,p.title,'data-pid="'+esc(p.id)+'"','knowledge-title')+'<small class="muted">'+esc(p.notebookTitle+' / '+p.sectionTitle)+'</small>';
 async function open(id){
  if(flush&&!await flush())return;closeModal();await findPage(id);
 }
 async function refreshActive(id){
  if(state.pid===id&&!state.dirty){await refreshTreeOnly();await findPage(id)}
  else await refreshTreeOnly();
 }
 async function openTags(pid=pageId()){
  activePid=pid;const data=await api('/knowledge/pages/'+encodeURIComponent(pid)),can=data.permission!=='read';
  showModal(l('Tagi notatki','Note tags'),'<div class="knowledge-list">'+(data.tags.map(tag=>'<div class="knowledge-row"><span class="knowledge-badge">'+esc(tag)+'</span>'+button('search-tag',l('Znajdź','Find'),'data-tag="'+esc(tag)+'"')+(can?button('remove-tag',l('Usuń','Remove'),'data-tag="'+esc(tag)+'"'):'')+'</div>').join('')||'<p class="muted">'+esc(l('Brak tagów.','No tags.'))+'</p>')+'</div>'+(can?form(field(l('Nowy tag','New tag'),'<input name="tag" maxlength="60" required>'),l('Dodaj tag','Add tag')):''),async v=>{
   await api('/knowledge/pages/'+encodeURIComponent(pid)+'/tags','POST',{tag:v.tag});await openTags(pid)
  });
 }
 async function search(q='',tag='',page=1){
  if(flush&&!await flush())return;
  searchFilter={q,tag,page};
  const data=await api('/knowledge/search?'+query({...searchFilter,limit:30}));searchCache=data.items||[];
  const filters=field(l('Szukaj w dostępnych notatkach, załącznikach i OCR','Search accessible notes, attachments and OCR'),'<input name="q" value="'+esc(q)+'" maxlength="200">')+
   field(l('Tag','Tag'),'<select name="tag">'+option('',l('Wszystkie tagi','All tags'),tag)+data.tags.map(t=>option(t.tag,t.tag+' ('+t.count+')',tag)).join('')+'</select>');
  showModal(l('Wyszukiwanie i tagi','Search and tags'),form(filters,l('Szukaj','Search'))+'<div class="knowledge-list">'+(searchCache.map(p=>'<div class="knowledge-card">'+itemLink(p)+'<p class="knowledge-snippet">'+esc(p.snippet)+'</p>'+(p.source==='ocr'?'<span class="knowledge-badge">OCR</span>':'')+p.tags.map(t=>button('search-tag',t,'data-tag="'+esc(t)+'"','knowledge-badge')).join('')+'</div>').join('')||'<p class="muted">'+esc(l('Brak wyników.','No results.'))+'</p>')+'</div>'+pager(data.total,data.page,data.limit,'search-page'),async v=>search(v.q,v.tag,1));
 }
 async function openLinks(pid=pageId(),q=null,page=1){
  if(flush&&!await flush())return;
  activePid=pid;
  const data=await api('/knowledge/pages/'+encodeURIComponent(pid));const can=data.permission!=='read';
  linkCache=[];
  let results='';
  if(q!==null){
   const found=await api('/knowledge/search?'+query({q,page,limit:20}));linkCache=found.items.filter(x=>x.id!==pid);
   results='<h3>'+esc(l('Wyniki wyszukiwania','Search results'))+'</h3>'+linkCache.map(p=>'<div class="knowledge-row"><div>'+itemLink(p)+'</div>'+button('link-add',l('Powiąż','Link'),'data-pid="'+esc(p.id)+'"')+'</div>').join('')+pager(found.total,found.page,found.limit,'link-page');
  }
  showModal(l('Powiązane notatki','Linked notes'),'<h3>'+esc(l('Odnośniki wychodzące','Outgoing links'))+'</h3><div class="knowledge-list">'+(data.outgoing.map(p=>'<div class="knowledge-row"><div>'+itemLink(p)+'</div>'+button('link-copy',l('Kopiuj adres','Copy link'),'data-href="'+esc(p.href)+'"')+(can&&p.explicit?button('link-remove',l('Usuń','Remove'),'data-pid="'+esc(p.id)+'"'):'')+'</div>').join('')||'<p class="muted">'+esc(l('Brak powiązań','No links'))+'</p>')+'</div><h3>'+esc(l('Odnośniki przychodzące','Backlinks'))+'</h3><div class="knowledge-list">'+(data.incoming.map(p=>'<div class="knowledge-card">'+itemLink(p)+'</div>').join('')||'<p class="muted">'+esc(l('Brak powiązań','No links'))+'</p>')+'</div>'+(can?form(field(l('Znajdź inną notatkę','Find another note'),'<input name="q" maxlength="200" value="'+esc(q||'')+'">')+'<input type="hidden" name="pid" value="'+esc(pid)+'">',l('Szukaj i powiąż','Find and link'))+results:''),async v=>openLinks(pid,v.q,1));
 }
 const priorityLabel=v=>({high:l('Wysoki','High'),normal:l('Normalny','Normal'),low:l('Niski','Low')}[v]||v);
 async function openTasks(filter=taskFilter,expectedView=null){
  if(flush&&!await flush())return;
  if(expectedView&&!modalCurrent(expectedView))return;
  taskFilter={...filter};const result=await api('/knowledge/tasks?'+query({...taskFilter,limit:30}));
  if(expectedView&&!modalCurrent(expectedView))return;
  taskCache=result.items;
  const selectors='<div class="knowledge-filters">'+field(l('Stan','Status'),'<select name="status">'+[['all',l('Wszystkie','All')],['open',l('Otwarte','Open')],['done',l('Wykonane','Done')]].map(([v,n])=>option(v,n,filter.status)).join('')+'</select>')+
   field(l('Priorytet','Priority'),'<select name="priority">'+option('all',l('Wszystkie','All'),filter.priority)+['high','normal','low'].map(v=>option(v,priorityLabel(v),filter.priority)).join('')+'</select>')+
   field(l('Przypisanie','Assignment'),'<select name="assignee">'+[['all',l('Wszystkie','All')],['me',l('Moje','Mine')],['unassigned',l('Nieprzypisane','Unassigned')]].map(([v,n])=>option(v,n,filter.assignee)).join('')+'</select>')+
   field(l('Termin','Due'),'<select name="due">'+[['all',l('Wszystkie','All')],['today',l('Dzisiaj','Today')],['overdue',l('Po terminie','Overdue')],['upcoming',l('Nadchodzące','Upcoming')],['none',l('Bez terminu','No due date')]].map(([v,n])=>option(v,n,filter.due)).join('')+'</select>')+'</div>'+field(l('Szukaj','Search'),'<input name="q" maxlength="150" value="'+esc(filter.q)+'">');
  const repeated=new Set();
  showModal(l('Centrum zadań','Task hub'),form(selectors,l('Filtruj','Filter'))+'<div class="knowledge-list">'+(taskCache.map((task,i)=>{
   const can=task.permission!=='read',showRepeat=can&&!repeated.has(task.page.id);repeated.add(task.page.id);
   return '<div class="knowledge-card"><div class="knowledge-row"><strong class="'+(task.done?'knowledge-done':'')+'">'+esc(task.label)+'</strong><span class="knowledge-badge">'+esc(priorityLabel(task.priority))+'</span></div><div class="knowledge-row"><span>'+esc(task.due||l('Bez terminu','No due date'))+'</span><span>'+esc(task.assignee?.name||l('Nieprzypisane','Unassigned'))+'</span></div>'+itemLink(task.page)+'<div class="knowledge-actions">'+(can?button('task-toggle',task.done?l('Oznacz jako otwarte','Mark open'):l('Oznacz wykonane','Mark done'),'data-index="'+i+'" aria-pressed="'+task.done+'"')+button('task-edit',l('Szczegóły','Details'),'data-index="'+i+'"'):'')+(showRepeat?button('repeat',l('Powtórz checklistę','Repeat checklist'),'data-pid="'+esc(task.page.id)+'"'):'')+'</div></div>';
  }).join('')||'<p class="muted">'+esc(l('Brak zadań.','No tasks.'))+'</p>')+'</div>'+pager(result.total,result.page,result.limit,'task-page'),async v=>openTasks({...v,page:1}));
 }
 async function editTask(task){
  const title=l('Szczegóły zadania','Task details');
  // Replace the hub immediately: its filter and this editor share field names.
  // Never leave the old interactive filter visible while loading assignees.
  const loading=showModal(title,'<p role="status">'+esc(l('Ładowanie szczegółów…','Loading task details…'))+'</p>'+button('task-back',l('Wróć do zadań','Back to tasks')));
  let assignees;
  try{assignees=await api('/knowledge/assignees/'+task.page.id)}
  catch(e){if(modalCurrent(loading))showError(e);return}
  // A cancelled or superseded request cannot unexpectedly reopen its modal.
  if(!modalCurrent(loading))return;
  const editor=showModal(title,form('<strong>'+esc(task.label)+'</strong>'+field(l('Priorytet','Priority'),'<select name="priority">'+['high','normal','low'].map(v=>option(v,priorityLabel(v),task.priority)).join('')+'</select>')+field(l('Termin','Due'),'<input type="date" name="due" value="'+esc(task.due||'')+'">')+field(l('Osoba odpowiedzialna','Assignee'),'<select name="assignee">'+option('',l('Nieprzypisane','Unassigned'),task.assignee?.id||'')+assignees.items.map(a=>option(a.id,a.name,task.assignee?.id)).join('')+'</select>')),async (v,f)=>{
   if(!modalCurrent(editor))return;
   const submit=f.querySelector('button[type=submit]');if(submit.disabled)return;submit.disabled=true;
   try{await api('/knowledge/tasks/'+task.page.id+'/'+task.id,'PATCH',{...v,revision:task.detailRevision});if(modalCurrent(editor))await openTasks(taskFilter,editor)}
   catch(e){if(modalCurrent(editor)){showError(e);submit.disabled=false}}
  });
 }
 async function toggleTask(task){
  if(flush&&!await flush())return;
  const page=await api('/pages/'+task.page.id),t=page.tasks.find(t=>t.id===task.id);if(!t)throw new Error(l('Zadanie zostało usunięte.','The task was removed.'));
  const desired=!task.done;
  if(t.done!==desired)await api('/pages/'+page.id,'PATCH',{title:page.title,doc:page.doc,kind:page.kind,tasks:page.tasks.map(x=>x.id===t.id?{...x,done:desired}:x),revision:page.revision,mutationId:crypto.randomUUID?.()||undefined});
  await refreshActive(page.id);await openTasks();
 }
 async function repeatChecklist(pid=pageId()){
  if(flush&&!await flush())return;
  const page=await api('/pages/'+pid);
  if(page.kind==='note')throw new Error(l('To nie jest checklista.','This is not a checklist.'));
  showModal(l('Nowy przebieg checklisty','Repeat checklist'),form(field(l('Tytuł nowej strony','New page title'),'<input name="title" maxlength="200" required value="'+esc(page.title+' · '+new Date().toISOString().slice(0,10))+'">')+'<p class="muted">'+esc(l('Nowa kopia z wyzerowanymi wynikami. Poprzedni przebieg oraz jego załączniki pozostają bez zmian.','Creates a fresh copy. The previous run and its attachments stay unchanged.'))+'</p>',l('Utwórz nowy przebieg','Create new run')),async v=>{const r=await api('/knowledge/pages/'+pid+'/repeat','POST',v);await refreshTreeOnly();await open(r.id)});
 }
 async function quickCapture(){
  const data=await api('/notebooks');
  const books=data.notebooks.filter(b=>!b.locked&&b.permission!=='read');
  const opts=books.flatMap(b=>b.sections.filter(s=>!s.is_group&&!s.isGroup&&!s.group).map(s=>option(s.id,b.title+' / '+s.title,state.sid))).join('');
  const target=location.origin+'/#capture';
  // This bookmarklet shares through clipboard only. It never submits to a server.
  const clipper='javascript:(()=>{const t=(String(window.getSelection()).trim()||document.title)+"\\n\\n"+location.href;try{navigator.clipboard.writeText(t).catch(()=>prompt("Copy text",t))}catch{prompt("Copy text",t)}window.open('+JSON.stringify(target)+',"_blank","noopener")})()';
  showModal(l('Szybka notatka','Quick capture'),(opts?form(field(l('Docelowa sekcja','Destination section'),'<select name="sectionId" required>'+opts+'</select>')+field(l('Tytuł','Title'),'<input name="title" maxlength="200" required>')+field(l('Treść','Text'),'<textarea id="knowledge-capture-text" name="text" rows="8" maxlength="100000"></textarea>')+button('clipboard-paste',l('Wklej ze schowka','Paste from clipboard'))+field(l('Adres źródłowy (opcjonalny)','Source URL (optional)'),'<input type="url" name="source" maxlength="1800">'),l('Utwórz notatkę','Create note')):'<p class="muted">'+esc(l('Utwórz lub odblokuj notes, aby wybrać docelową sekcję.','Create or unlock a notebook to choose a destination.'))+'</p>')+'<details class="knowledge-clipper"><summary>'+esc(l('Przechwytywanie z przeglądarki','Browser capture'))+'</summary><p>'+esc(l('Utwórz zakładkę przeglądarki, wklej poniższy kod jako jej adres. Po kliknięciu zaznaczony tekst oraz adres strony trafią wyłącznie do schowka, a SPDnote otworzy szybkie przechwytywanie. Wklej i zatwierdź samodzielnie.','Create a browser bookmark using the following code as its URL. Clicking it copies selected text and page URL only to your clipboard and opens SPDnote quick capture. Paste and confirm yourself.'))+'</p><textarea id="knowledge-clipper-code" rows="4" readonly>'+esc(clipper)+'</textarea>'+button('clipper-copy',l('Kopiuj kod zakładki','Copy bookmarklet'))+'</details>',async v=>{if(flush&&!await flush())return;const r=await api('/knowledge/capture','POST',v);await refreshTreeOnly();await open(r.id)});
 }
 const stateLabel=s=>({queued:l('W kolejce','Queued'),running:l('Rozpoznawanie','Recognizing'),done:l('Gotowe','Done'),failed:l('Błąd','Failed'),interrupted:l('Przerwano','Interrupted')}[s]||s);
 async function openOCR(pid=pageId()){
  activePid=pid;const data=await api('/knowledge/pages/'+pid),p=await api('/pages/'+pid),can=data.permission!=='read';
  const map=new Map(data.ocr.map(x=>[x.id,x]));
  showModal(l('Lokalne OCR','Local OCR'),'<p class="knowledge-info">'+esc(l('Opcjonalne rozpoznawanie obrazu i pierwszych 5 stron PDF. Maks. 10 MB na plik; wyniki pozostają na serwerze i są dostępne w wyszukiwaniu tylko dla uprawnionych osób.','Optional recognition of images and the first 5 PDF pages. Max 10 MB per file; results stay on your server and only authorised users can search them.'))+'</p>'+(can?field(l('Język rozpoznawania','Recognition language'),'<select id="knowledge-ocr-language">'+option('pol+eng',l('Polski i angielski','Polish and English'),'pol+eng')+option('pol',l('Polski','Polish'),'')+option('eng',l('Angielski','English'),'')+'</select>'):'')+'<div class="knowledge-list">'+(p.attachments.filter(a=>['image/png','image/jpeg','image/webp','application/pdf'].includes(a.mime)).map(a=>{
   const meta=map.get(a.id),running=meta&&['queued','running'].includes(meta.state);
   return '<div class="knowledge-card"><strong>'+esc(a.name)+'</strong><p class="muted">'+esc(meta?stateLabel(meta.state)+(meta.pages?' · '+meta.pages+' '+l('stron','pages'):'')+(meta.error?' · '+err({code:meta.error,message:meta.error}):''):l('Bez rozpoznania','Not recognized'))+'</p><div class="knowledge-actions">'+(meta?.state==='done'?button('ocr-view',l('Pokaż tekst','View text'),'data-id="'+esc(a.id)+'"'):'')+(can?button('ocr-start',meta?l('Ponów OCR','Retry OCR'):l('Rozpoznaj tekst','Recognize text'),'data-id="'+esc(a.id)+'" '+(running||a.size>10*1024*1024?'disabled':''))+(meta?button('ocr-remove',l('Usuń wynik','Remove result'),'data-id="'+esc(a.id)+'"'):''):'')+'</div></div>';
  }).join('')||'<p class="muted">'+esc(l('Brak obrazów i plików PDF.','No images or PDF files.'))+'</p>')+'</div>'+button('ocr-refresh',l('Odśwież stan','Refresh status')));
 }
 async function showOCR(id){
  const r=await api('/knowledge/ocr/'+id);
  showModal(l('Rozpoznany tekst','Recognized text'),'<textarea id="knowledge-ocr-text" readonly rows="14">'+esc(r.text)+'</textarea>'+button('ocr-copy',l('Kopiuj tekst','Copy text'))+button('ocr-refresh',l('Wróć','Back')));
 }
 async function copy(value){
  if(navigator.clipboard?.writeText){try{await navigator.clipboard.writeText(value);return}catch{}}
  const area=document.createElement('textarea');area.value=value;document.querySelector('#modal-body').append(area);area.select();
  if(document.execCommand('copy'))area.remove();else area.readOnly=true;
 }
 document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-knowledge]');if(!b||b.disabled)return;
  const d=b.dataset;
  try{
   switch(d.knowledge){
    case 'open':await open(d.pid);break;
    case 'search-tag':await search('',d.tag,1);break;
    case 'search-page':await search(searchFilter.q,searchFilter.tag,+d.page);break;
    case 'remove-tag':await api('/knowledge/pages/'+activePid+'/tags','DELETE',{tag:d.tag});await openTags(activePid);break;
    case 'link-add':await api('/knowledge/pages/'+activePid+'/links','POST',{targetId:d.pid});await openLinks(activePid);break;
    case 'link-remove':await api('/knowledge/pages/'+activePid+'/links','DELETE',{targetId:d.pid});await openLinks(activePid);break;
    case 'link-copy':await copy(new URL(d.href,location.origin).href);break;
    case 'link-page':await openLinks(activePid,document.querySelector('#modal-form input[name=q]')?.value||'',+d.page);break;
    case 'task-page':await openTasks({...taskFilter,page:+d.page});break;
    case 'task-back':closeModal();guardState=null;await openTasks();break;
    case 'task-edit':await editTask(taskCache[+d.index]);break;
    case 'task-toggle':await toggleTask(taskCache[+d.index]);break;
    case 'repeat':await repeatChecklist(d.pid);break;
    case 'clipboard-paste':{const area=document.querySelector('#knowledge-capture-text');try{area.value=await navigator.clipboard.readText()}catch{area.focus();area.placeholder=l('Wklej ręcznie (Ctrl+V).','Paste manually (Ctrl+V).')}break}
    case 'clipper-copy':await copy(document.querySelector('#knowledge-clipper-code').value);break;
    case 'ocr-start':await api('/knowledge/pages/'+activePid+'/ocr','POST',{attachmentId:d.id,language:document.querySelector('#knowledge-ocr-language').value});await openOCR(activePid);break;
    case 'ocr-view':await showOCR(d.id);break;
    case 'ocr-remove':if(confirm(l('Usunąć rozpoznany tekst? Oryginalny plik pozostanie.','Remove recognized text? The original file stays.'))){await api('/knowledge/ocr/'+d.id,'DELETE');await openOCR(activePid)}break;
    case 'ocr-copy':await copy(document.querySelector('#knowledge-ocr-text').value);break;
    case 'ocr-refresh':await openOCR(activePid);break;
   }
  }catch(error){showError(error)}
 });
 return {openTags,openLinks,openTasks,quickCapture,search,openOCR,repeatChecklist};
}
