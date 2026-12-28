import {english,labels} from './i18n.js';
import {installPortability} from './portability.js';
import {createKnowledgeUI} from './knowledge.js';
import {DraftSync,installOffline} from './collaboration.js';
import {NOTEBOOK_COLORS,normalizeNotebookColor,notebookColorHex} from './notebook-colors.js';
const root=document.querySelector('#spd-app'), $=s=>root.querySelector(s), app=$('#app');
const state={user:null,csrf:'',books:[],bid:null,sid:null,pid:null,page:null,dirty:false,saving:null,timer:null,epoch:0};
let preferredLocale='pl';try{preferredLocale=localStorage.getItem('spdnote-locale')||'pl'}catch{}
const lang=()=>state.user?.locale||preferredLocale;
const tr=(pl,en)=>lang()==='en'?en:pl;
const staticStrings=[];
for(const el of app.querySelectorAll('*')){for(const child of el.childNodes){if(child.nodeType===3&&labels[child.textContent.trim()])staticStrings.push([child,'textContent',child.textContent.trim()])}for(const attr of ['aria-label','placeholder','title','data-placeholder'])if(labels[el.getAttribute(attr)])staticStrings.push([el,attr,el.getAttribute(attr)])}
function applyStaticLanguage(){document.documentElement.lang=lang();for(const [el,key,pl] of staticStrings){if(key==='textContent')el.textContent=tr(pl,english(pl));else el.setAttribute(key,tr(pl,english(pl)))} }
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=n=>'<i data-lucide="'+n+'" aria-hidden="true"></i>';
function brandLinksMarkup(version='0.9.5-beta.1'){
 return '<nav class="brand-links"><a href="https://buymeacoffee.com/spdpc" target="_blank" rel="noopener noreferrer">'+icon('coffee')+'Buy me a coffee</a><a href="https://spdpc.pl" target="_blank" rel="noopener noreferrer">Designed by <img src="/spdpc.png" alt="SPD PC" width="16" height="16"></a><a class="footer-github" href="https://github.com/spdpcbuild-dev/spdnote" target="_blank" rel="noopener noreferrer" aria-label="'+tr('SPDnote na GitHubie','SPDnote on GitHub')+'">'+icon('github')+'<span>SPDnote v'+escape(version)+'</span></a></nav>'
}
const icons=()=>window.lucide?.createIcons();
const errorMessages={conflict:'Konflikt zapisu — serwer ma nowszą wersję. Twoja treść pozostała w edytorze.',pin_locked:'Notes zablokowany PIN-em.',forbidden:'Brak uprawnień.',not_found:'Brak dostępu lub element został usunięty.',unauthorized:'Sesja wygasła.',wrong_pin:'Nieprawidłowy PIN.',rate_limited:'Zbyt wiele prób, spróbuj później.',invalid_credentials:'Nieprawidłowe dane logowania.',password_length:'Hasło musi mieć od 10 do 256 znaków.',invalid_invite:'Zaproszenie wygasło lub zostało wykorzystane.',already_setup:'Administrator został już utworzony. Odśwież stronę, aby się zalogować.',invalid_username:'Login może zawierać litery, cyfry, kropki, myślniki i podkreślenia.',invalid_colour:'Wybierz prawidłowy kolor lub wpisz kod #RRGGBB.',invalid_email:'Podaj poprawny adres e-mail.',username_taken:'Ten adres e-mail jest już używany.',invite_email_mismatch:'Zaproszenie dotyczy innego adresu e-mail.',invalid_expiry:'Wybierz prawidłowy czas ważności.',protected_admin:'Nie można usunąć, zablokować ani zdegradować własnego konta administratora.',last_admin:'Musi pozostać co najmniej jeden aktywny Administrator.',confirmation_required:'Wpisz dokładnie adres e-mail lub login usuwanego konta.',invalid_user:'Nieprawidłowa rola lub stan konta.',invite_used:'To zaproszenie zostało już wykorzystane.',protected_template:'Nie można zapisać treści chronionego notesu jako niechronionego szablonu.',csrf:'Sesja wymaga odświeżenia.',body_too_large:'Plik lub dokument jest zbyt duży.'};
const msg=e=>{const x=errorMessages[e.code]||e.message||'Błąd';return tr(x,english(x))};
const status=(s,error=false)=>{$('#status').textContent=s;$('#status').classList.toggle('error',error)};
async function api(path,method='GET',data){
 const headers={};if(state.csrf)headers['x-spdnote-csrf']=state.csrf;
 if(data!==undefined)headers['Content-Type']='application/json';
 let res=await fetch('/api/v1'+path,{method,headers,credentials:'same-origin',...(data!==undefined?{body:JSON.stringify(data)}:{})});
 let v=await res.json().catch(()=>({error:'server_error'}));if(!res.ok)throw Object.assign(new Error(v.error||'server_error'),{code:v.error,status:res.status});return v;
}
const sync=new DraftSync(api);installOffline();
const currentBook=()=>state.books.find(b=>b.id===state.bid),currentSection=()=>currentBook()?.sections?.find(s=>s.id===state.sid),writable=()=>state.page?.permission!=='read';
const bookWritable=()=>currentBook()&&currentBook().permission!=='read'&&!currentBook().locked;
function renderUserMenu(){
 const u=state.user;if(!u)return;
 $('#avatar').textContent=u.name.slice(0,1).toUpperCase();$('#user-name').textContent=u.name;
 $('#user-menu-name').textContent=u.name;$('#user-menu-email').textContent=u.email||u.username;
 $('#user-menu-role').textContent=u.admin?'Administrator':tr("Użytkownik","User");$('#user-menu-admin').hidden=!u.admin;
}
function setUserMenu(open,restoreFocus=false){
 $('#user-menu').hidden=!open;$('#user-menu-toggle').setAttribute('aria-expanded',String(open));
 if(restoreFocus)$('#user-menu-toggle').focus();
}
function activate(user,csrf,version='0.9.5-beta.1'){state.user=user;state.csrf=csrf;preferredLocale=user.locale||preferredLocale;try{localStorage.setItem('spdnote-locale',preferredLocale)}catch{}applyStaticLanguage();root.dataset.theme=user.theme||'dark';renderUserMenu();setUserMenu(false);$('#auth').hidden=true;app.hidden=false;$('#version').textContent=version;$('#brand-version').textContent='SPDnote v'+version;icons()}
let modalSubmit=null;
function modal(title,html,submit){$('#modal-title').textContent=title;$('#modal-body').innerHTML=html;$('#modal-error').textContent='';$('#modal').classList.add('open');modalSubmit=submit;icons();($('#modal-body').querySelector('input:not([type=hidden]),select,button')||$('#modal .dialog-title button'))?.focus()}
function closeModal(){if(!$('#modal').classList.contains('open'))return;$('#modal').classList.remove('open');modalSubmit=null;$('#modal-body').innerHTML=''}
function field(label,name,type='text',extra=''){return '<label class="field">'+escape(label)+'<input name="'+name+'" type="'+type+'" '+extra+' required></label>'}
function form(html,label=tr("Zapisz","Save")){return '<form id="modal-form">'+html+tr("<div class=\"dialog-actions\"><button type=\"button\" data-action=\"modal-close\">Anuluj</button><button class=\"primary\" type=\"submit\">","<div class=\"dialog-actions\"><button type=\"button\" data-action=\"modal-close\">Cancel</button><button class=\"primary\" type=\"submit\">")+label+'</button></div></form>'}
function nameDialog(title,label,fn){modal(title,form(field(label,'title'),tr("Utwórz","Create")),async f=>{await fn(f.title);closeModal()})}
function colourPicker(initial='blue'){
 const value=normalizeNotebookColor(initial)||'blue',hex=notebookColorHex(value);
 return tr("<fieldset class=\"colour-picker\"><legend>Kolor notesu</legend><input type=\"hidden\" name=\"colour\" value=\"","<fieldset class=\"colour-picker\"><legend>Notebook color</legend><input type=\"hidden\" name=\"colour\" value=\"")+value+tr("\"><div class=\"colour-swatches\" role=\"group\" aria-label=\"Gotowe kolory\">","\"><div class=\"colour-swatches\" role=\"group\" aria-label=\"Preset colors\">")+Object.entries(NOTEBOOK_COLORS).map(([id,{hex,label}])=>'<button type="button" class="colour-swatch" data-colour="'+id+'" style="--swatch:'+hex+'" aria-label="'+label+'" title="'+label+'" aria-pressed="'+(value===id)+'"><span aria-hidden="true">✓</span></button>').join('')+'</div>'+
 tr("<div class=\"colour-custom\"><label for=\"notebook-native-colour\">Własny kolor</label><input id=\"notebook-native-colour\" type=\"color\" value=\"","<div class=\"colour-custom\"><label for=\"notebook-native-colour\">Custom color</label><input id=\"notebook-native-colour\" type=\"color\" value=\"")+hex+tr("\" title=\"Otwórz próbnik kolorów\"><label class=\"colour-hex-label\" for=\"notebook-hex\">HEX</label><input id=\"notebook-hex\" type=\"text\" value=\"","\" title=\"Open color picker\"><label class=\"colour-hex-label\" for=\"notebook-hex\">HEX</label><input id=\"notebook-hex\" type=\"text\" value=\"")+hex+'" maxlength="7" pattern="#[0-9a-fA-F]{6}" spellcheck="false" autocapitalize="characters" required></div>'+
 '<div class="colour-preview" style="--note-color:'+hex+tr("\"><span class=\"notebook-dot\"></span><span class=\"colour-preview-text\">Podgląd tła notatki</span><strong class=\"colour-selected\" aria-live=\"polite\"></strong></div></fieldset>","\"><span class=\"notebook-dot\"></span><span class=\"colour-preview-text\">Note background preview</span><strong class=\"colour-selected\" aria-live=\"polite\"></strong></div></fieldset>");
}
function bindColourPicker(){
 const picker=$('#modal-body .colour-picker');if(!picker)return;
 const hidden=picker.querySelector('input[name=colour]'),native=picker.querySelector('input[type=color]'),hex=picker.querySelector('#notebook-hex'),preview=picker.querySelector('.colour-preview'),selected=picker.querySelector('.colour-selected');
 const select=value=>{
  const normalized=normalizeNotebookColor(value);if(!normalized)return;
  hidden.value=normalized;const resolved=notebookColorHex(normalized);
  native.value=resolved;hex.value=resolved;hex.setCustomValidity('');preview.style.setProperty('--note-color',resolved);
  selected.textContent=Object.hasOwn(NOTEBOOK_COLORS,normalized)?NOTEBOOK_COLORS[normalized].label:resolved;
  picker.querySelectorAll('.colour-swatch').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.colour===normalized)));
 };
 picker.querySelectorAll('.colour-swatch').forEach(b=>b.onclick=()=>select(b.dataset.colour));
 native.oninput=()=>select(native.value);native.onchange=()=>select(native.value);
 hex.oninput=()=>{const v=normalizeNotebookColor(hex.value);if(v&&v.startsWith('#'))select(v);else hex.setCustomValidity(tr("Wpisz kolor w formacie #RRGGBB.","Enter a color in #RRGGBB format."))};
 select(hidden.value);
}
function authScreen(boot,invite,invitation=null,authFailure=''){
 const setup=boot.setup,register=!setup&&!!invite&&!!invitation,mode=setup?'setup':register?'register':'login',creating=setup||register;
 const title=setup?tr("Utwórz konto administratora","Create administrator account"):register?tr("Dołącz do SPDnote","Join SPDnote"):tr("Zaloguj się","Sign in");
 const subtitle=setup?tr("Skonfiguruj pierwsze konto na swoim serwerze.","Configure your first server account."):register?tr("Ustaw własne hasło dla zaproszenia na ten adres e-mail.","Set your password for the invitation to this email address."):tr("Otwórz swoje notesy i współdzielone strony.","Open your notebooks and shared pages.");
 const submit=setup?tr("Utwórz konto i rozpocznij","Create account and start"):register?tr("Utwórz konto","Create account"):tr("Zaloguj się","Sign in");
 try{const theme=localStorage.getItem('spdnote-auth-theme');if(theme==='dark'||theme==='light')root.dataset.theme=theme}catch{}
 const a=$('#auth');a.hidden=false;app.hidden=true;
 a.innerHTML=tr("<div class=\"auth-shell\"><header class=\"auth-header\"><a class=\"brand\" href=\"/\" aria-label=\"SPDnote — strona główna\"><span class=\"brand-icon\"><img src=\"/logo.svg\" alt=\"\"></span><span class=\"brand-wordmark\"><strong>SPD</strong><span>note</span></span></a><button id=\"auth-theme\" class=\"auth-theme\" type=\"button\"></button></header>","<div class=\"auth-shell\"><header class=\"auth-header\"><a class=\"brand\" href=\"/\" aria-label=\"SPDnote — home\"><span class=\"brand-icon\"><img src=\"/logo.svg\" alt=\"\"></span><span class=\"brand-wordmark\"><strong>SPD</strong><span>note</span></span></a><button id=\"auth-theme\" class=\"auth-theme\" type=\"button\"></button></header>")+
 tr("<div class=\"auth-main\"><section class=\"auth-intro\" aria-label=\"O SPDnote\"><img class=\"auth-logo\" src=\"/logo.svg\" alt=\"\"><h2>Twój własny notatnik.</h2><p>Notatki, plany i listy w jednym miejscu — na Twoim serwerze.</p><ul class=\"auth-features\"><li>","<div class=\"auth-main\"><section class=\"auth-intro\" aria-label=\"About SPDnote\"><img class=\"auth-logo\" src=\"/logo.svg\" alt=\"\"><h2>Your own notebook.</h2><p>Notes, plans and lists in one place — on your server.</p><ul class=\"auth-features\"><li>")+icon('notebook-pen')+tr("<span><strong>Notesy i sekcje</strong><small>Uporządkuj pomysły, dokumentację i projekty.</small></span></li><li>","<span><strong>Notebooks and sections</strong><small>Organize ideas, documentation and projects.</small></span></li><li>")+icon('list-checks')+tr("<span><strong>Zakupy i checklisty</strong><small>Od codziennych zadań po checklisty testów.</small></span></li><li>","<span><strong>Shopping and checklists</strong><small>From daily tasks to test checklists.</small></span></li><li>")+icon('users')+tr("<span><strong>Prywatnie lub wspólnie</strong><small>Udostępniaj wybrane notesy domownikom.</small></span></li></ul></section>","<span><strong>Private or shared</strong><small>Share selected notebooks with household members.</small></span></li></ul></section>")+
 '<section class="auth-panel" aria-labelledby="auth-title"><h1 id="auth-title">'+title+'</h1><p class="auth-subtitle">'+subtitle+'</p><form id="auth-form">'+
 '<label class="auth-field" for="auth-username"><span>'+(creating?tr("Adres e-mail","Email address"):tr("Adres e-mail lub dotychczasowy login","Email address or legacy username"))+'</span><input id="auth-username" name="email" type="'+(creating?'email':'text')+'" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false" maxlength="254" required '+(register?'readonly value="'+escape(invitation.email)+'"':'placeholder="np. domownik@example.test"')+'></label>'+
 (creating?tr("<label class=\"auth-field\" for=\"auth-name\"><span>Nazwa wyświetlana</span><input id=\"auth-name\" name=\"name\" autocomplete=\"name\" maxlength=\"100\" required placeholder=\"Jak mamy Cię nazywać?\"></label>","<label class=\"auth-field\" for=\"auth-name\"><span>Display name</span><input id=\"auth-name\" name=\"name\" autocomplete=\"name\" maxlength=\"100\" required placeholder=\"What should we call you?\"></label>"):'')+
 tr("<label class=\"auth-field\" for=\"auth-password\"><span>Hasło</span></label><div class=\"auth-password\"><input id=\"auth-password\" name=\"password\" type=\"password\" autocomplete=\"","<label class=\"auth-field\" for=\"auth-password\"><span>Password</span></label><div class=\"auth-password\"><input id=\"auth-password\" name=\"password\" type=\"password\" autocomplete=\"")+(creating?'new-password':'current-password')+'" maxlength="256" '+(creating?'minlength="10" aria-describedby="auth-password-hint" ':'')+tr("required placeholder=\"Wprowadź hasło\"><button id=\"auth-password-toggle\" type=\"button\" aria-controls=\"auth-password\" aria-pressed=\"false\">Pokaż</button></div>","required placeholder=\"Enter password\"><button id=\"auth-password-toggle\" type=\"button\" aria-controls=\"auth-password\" aria-pressed=\"false\">Show</button></div>")+
 (creating?tr("<p class=\"auth-hint\" id=\"auth-password-hint\">Minimum 10 znaków.</p><label class=\"auth-field\" for=\"auth-confirm\"><span>Powtórz hasło</span><input id=\"auth-confirm\" name=\"confirm\" type=\"password\" autocomplete=\"new-password\" maxlength=\"256\" required placeholder=\"Wprowadź hasło ponownie\"></label>","<p class=\"auth-hint\" id=\"auth-password-hint\">At least 10 characters.</p><label class=\"auth-field\" for=\"auth-confirm\"><span>Repeat password</span><input id=\"auth-confirm\" name=\"confirm\" type=\"password\" autocomplete=\"new-password\" maxlength=\"256\" required placeholder=\"Enter password again\"></label>"):'')+
 '<p class="error auth-error" id="auth-error" role="alert" hidden></p><button class="primary auth-submit" type="submit">'+submit+'</button></form>'+
 '<p class="auth-help">'+(setup?tr("To konto będzie zarządzać zaproszeniami do SPDnote.","This account manages SPDnote invitations."):register?tr("Masz już konto? <a href=\"/\">Zaloguj się</a>.","Masz już konto? <a href=\"/\">Sign in</a>."):tr("Nie masz konta? Poproś administratora o link z zaproszeniem.","No account? Ask your administrator for an invitation."))+'</p></section></div>'+
 '<footer class="auth-footer"><span class="auth-status"><i aria-hidden="true"></i>'+tr('Połączono z serwerem','Connected to server')+'</span>'+brandLinksMarkup(boot.version||'0.9.5-beta.1')+'<span>Self-hosted</span></footer></div>';
 const languageBtn=document.createElement('button');languageBtn.type='button';languageBtn.textContent=lang()==='pl'?'EN':'PL';languageBtn.className='auth-theme';languageBtn.onclick=()=>{preferredLocale=preferredLocale==='pl'?'en':'pl';try{localStorage.setItem('spdnote-locale',preferredLocale)}catch{}document.documentElement.lang=preferredLocale;authScreen(boot,invite,invitation,authFailure)};$('#auth-theme').before(languageBtn);const themeBtn=$('#auth-theme'),updateTheme=()=>{const light=root.dataset.theme==='light';themeBtn.innerHTML=icon(light?'moon':'sun')+(light?tr("Ciemny","Dark"):tr("Jasny","Light"));themeBtn.setAttribute('aria-label',light?tr("Włącz ciemny motyw","Enable dark theme"):tr("Włącz jasny motyw","Enable light theme"));icons()};updateTheme();
 themeBtn.onclick=()=>{root.dataset.theme=root.dataset.theme==='light'?'dark':'light';try{localStorage.setItem('spdnote-auth-theme',root.dataset.theme)}catch{}updateTheme()};
 const password=$('#auth-password'),toggle=$('#auth-password-toggle');
 toggle.onclick=()=>{const visible=password.type==='password';password.type=visible?'text':'password';toggle.textContent=visible?tr("Ukryj","Hide"):tr("Pokaż","Show");toggle.setAttribute('aria-pressed',String(visible))};
 const error=$('#auth-error'),showError=message=>{error.textContent=message;error.hidden=!message};if(authFailure)showError(authFailure);
 a.querySelector('form').onsubmit=async e=>{e.preventDefault();const btn=e.target.querySelector('button[type=submit]');const data=Object.fromEntries(new FormData(e.target));showError('');if(creating&&data.password!==data.confirm){showError(tr("Hasła muszą być identyczne.","Passwords must match."));$('#auth-confirm').focus();return}delete data.confirm;if(register)data.invite=invite;btn.disabled=true;btn.textContent=creating?tr("Tworzenie konta…","Creating account…"):tr("Logowanie…","Signing in…");try{const v=await api('/'+mode,'POST',data);if(invite)history.replaceState(null,'','/');activate(v.user,v.csrf,boot.version);await loadTree();if(location.hash==='#capture'){history.replaceState(null,'','/');await knowledge.quickCapture()}}catch(e){showError(msg(e))}finally{btn.disabled=false;btn.textContent=submit}};
}
async function resetPasswordScreen(token){
 const invitation=await api('/password-reset/resolve','POST',{token});
 $('#auth').hidden=false;app.hidden=true;$('#auth').innerHTML='<div class="auth-panel reset-panel"><h1>'+tr('Ustaw nowe hasło','Set a new password')+'</h1><p>'+escape(invitation.email||invitation.username||'')+'</p><form id="reset-form">'+field(tr('Nowe hasło','New password'),'password','password','minlength="10" maxlength="256" autocomplete="new-password"')+field(tr('Powtórz hasło','Repeat password'),'confirm','password','minlength="10" maxlength="256" autocomplete="new-password"')+'<button class="primary" type="submit">'+tr('Zapisz hasło','Save password')+'</button><p class="error" id="reset-error" role="alert"></p></form></div>';
 $('#reset-form').onsubmit=async e=>{e.preventDefault();const v=Object.fromEntries(new FormData(e.target));if(v.password!==v.confirm){$('#reset-error').textContent=tr('Hasła muszą być identyczne.','Passwords must match.');return}try{await api('/password-reset','POST',{token,password:v.password});history.replaceState(null,'','/');authScreen(await api('/bootstrap'),null)}catch(e){$('#reset-error').textContent=msg(e)}}
}
async function boot(){
 const fragment=new URLSearchParams(location.hash.slice(1)),invite=fragment.get('invite')||new URLSearchParams(location.search).get('invite');
 const reset=fragment.get('reset');if(reset){try{return await resetPasswordScreen(reset)}catch(e){history.replaceState(null,'','/');return authScreen(await api('/bootstrap'),null,null,msg(e))}}
 if(invite){
  try{const boot=await api('/bootstrap');if(boot.setup)return authScreen(boot,null);const invitation=await api('/invites/resolve','POST',{token:invite});return authScreen(boot,invite,invitation)}
  catch(e){history.replaceState(null,'','/');try{return authScreen(await api('/bootstrap'),null,null,msg(e))}catch{root.textContent=tr("Serwer SPDnote niedostępny.","SPDnote server unavailable.");return}}
 }
 try{const me=await api('/me');activate(me.user,me.csrf,me.version);if(history.state?.spdnoteHome&&location.pathname==='/'){await refreshTreeOnly();showHome();if(location.hash==='#capture'){history.replaceState(null,'','/');await knowledge.quickCapture()}return}await loadTree();const m=location.pathname.match(/\/pages\/([^/]+)$/);if(m)await findPage(m[1]);if(location.hash==='#capture'){history.replaceState(null,'','/');await knowledge.quickCapture()}}catch(e){try{authScreen(await api('/bootstrap'),null)}catch{root.textContent=tr("Serwer SPDnote niedostępny.","SPDnote server unavailable.")}}
}
function orderedRows(rows){const out=[],seen=new Set();function visit(parent){for(const x of rows.filter(r=>(r.parentId||null)===parent)){if(seen.has(x.id))continue;seen.add(x.id);out.push(x);visit(x.id)}}visit(null);return [...out,...rows.filter(x=>!seen.has(x.id))]}
function depthOf(row,rows){let depth=0,seen=new Set();while(row?.parentId&&depth<8&&!seen.has(row.parentId)){seen.add(row.parentId);row=rows.find(x=>x.id===row.parentId);depth++}return depth}
let sectionGroupOpen=null;
function sectionPath(section,sections){
 const trail=[],seen=new Set();let item=section;
 while(item&&!seen.has(item.id)&&trail.length<16){seen.add(item.id);trail.unshift(item);item=sections.find(x=>x.id===item.parentId)}
 return trail
}
function navMarkup(b){
 const active=b.id===state.bid;
 return '<button type="button" class="navitem notebook-item '+(active?'active':'')+'" data-book="'+escape(b.id)+'" '+(active?'aria-current="true"':'')+'><span class="notebook-marker" style="--note-color:'+notebookColorHex(b.colour)+'">'+icon('book')+'</span><span class="label">'+escape(b.title)+'</span>'+(b.locked?'<span class="notebook-indicator" title="'+tr('Notes zablokowany','Notebook locked')+'">'+icon('lock')+'</span>':active?'<span class="notebook-indicator">'+icon('chevron-down')+'</span>':'')+'</button>'
}
function renderSectionNavigation(){
 const b=currentBook(),s=currentSection(),sections=b?.sections||[],ancestors=sectionPath(s,sections);
 const rootSections=sections.filter(x=>!x.parentId);
 const selectedRoot=ancestors[0]?.id;
 if(!rootSections.some(x=>x.id===sectionGroupOpen&&x.group))sectionGroupOpen=null;
 $('#tabs').innerHTML=rootSections.map(x=>x.group
  ?'<button class="tab section-group-tab '+(selectedRoot===x.id?'active':'')+'" data-section-group="'+escape(x.id)+'" aria-label="'+escape(x.title)+'" aria-expanded="'+String(sectionGroupOpen===x.id)+'" aria-controls="section-group-menu" '+(selectedRoot===x.id?'aria-current="true"':'')+'>'+icon('folder')+'<span>'+escape(x.title)+'</span>'+icon('chevron-down')+'</button>'
  :'<button class="tab '+(s?.id===x.id?'active':'')+'" data-section="'+escape(x.id)+'" '+(s?.id===x.id?'aria-current="true"':'')+'>'+escape(x.title)+'</button>').join('')+(bookWritable()?'<button class="nav-control section-add" data-action="new-section" aria-label="'+tr('Nowa sekcja','New section')+'">'+icon('plus')+'<span>'+tr('Sekcja','Section')+'</span></button>':'');
 const group=sections.find(x=>x.id===sectionGroupOpen),menu=$('#section-group-menu');menu.hidden=!group;
 if(group){
   const descendants=orderedRows(sections).filter(x=>x.id!==group.id&&sectionPath(x,sections).some(a=>a.id===group.id));
   menu.innerHTML='<div class="section-group-head"><b>'+icon('folder')+escape(group.title)+'</b><button type="button" data-section="'+escape(group.id)+'">'+tr('Otwórz grupę','Open group')+'</button><button type="button" data-close-section-group aria-label="'+tr('Zamknij','Close')+'">'+icon('x')+'</button></div><div class="section-group-list">'+descendants.map(x=>'<button type="button" class="section-group-item '+(s?.id===x.id?'active':'')+'" style="--nest:'+Math.max(0,depthOf(x,sections)-1)+'" data-section="'+escape(x.id)+'" '+(s?.id===x.id?'aria-current="true"':'')+'>'+icon(x.group?'folder':'file-text')+'<span>'+escape(x.title)+'</span></button>').join('')+(!descendants.length?'<p class="muted">'+tr('Brak podsekcji','No subsections')+'</p>':'')+'</div>';
 }else menu.replaceChildren();
 icons()
}
function renderNav(){
 const b=currentBook(),s=currentSection(),owned=state.books.filter(x=>x.permission==='owner'),shared=state.books.filter(x=>x.permission!=='owner');
 $('#books').innerHTML='<div class="notebook-group"><div class="section-label">'+tr('Moje notesy','My notebooks')+'</div>'+owned.map(navMarkup).join('')+'</div><div class="notebook-group shared-group"><div class="section-label">'+tr('Współdzielone','Shared')+'</div>'+(shared.map(navMarkup).join('')||'<p class="notebook-empty">'+tr('Brak udostępnionych notesów','No shared notebooks')+'</p>')+'</div>';
 $('#book-title').textContent=b?.title||tr('Notesy','Notebooks');$('#breadcrumb').textContent=s?'/ '+sectionPath(s,b.sections).map(x=>x.title).join(' / '):'';
 $('#book-colour').hidden=!b;if(b)$('#book-colour').style.setProperty('--note-color',notebookColorHex(b.colour));
 $('#share').hidden=!b||b.locked||b.permission!=='owner';
 $('#manage-book').hidden=!b||b.locked||b.permission!=='owner';
 $('#manage-section').hidden=!s||!bookWritable();
 renderSectionNavigation();
 const pages=orderedRows(s?.pages||[]);
 $('#page-count').textContent=String(pages.length);
 $('#pages').innerHTML=pages.map(x=>{
  const active=x.id===state.pid;
  return '<div class="page-list-row '+(active?'active':'')+'" style="--nest:'+Math.min(5,depthOf(x,pages))+'"><button class="page-item" data-page="'+escape(x.id)+'" '+(active?'aria-current="true"':'')+'>'+icon(x.kind==='note'?'file-text':'list-checks')+'<span class="page-copy"><span class="page-title">'+(x.favourite?'★ ':'')+escape(x.title)+'</span><small>'+(x.total?x.completed+'/'+x.total+tr(' wykonane',' completed'):({shopping:tr('Lista zakupów','Shopping list'),test:tr('Checklista testów','Test checklist'),check:tr('Checklista','Checklist')}[x.kind]||tr('Notatka','Note')))+'</small></span></button>'+(active&&state.page?'<button type="button" class="page-row-menu" data-action="manage-page" aria-label="'+escape(tr('Menu strony: ','Page menu: ')+x.title)+'">'+icon('more-horizontal')+'</button>':'')+'</div>'
 }).join('');
 $('#add-page').hidden=!s||s.group||!bookWritable();
 $('#page-actions').hidden=!state.page;
 icons()
}
function closeSectionGroup(focus=false){
 const id=sectionGroupOpen;if(!id)return;sectionGroupOpen=null;renderSectionNavigation();
 if(focus)$('#tabs').querySelector('[data-section-group="'+CSS.escape(id)+'"]')?.focus()
}
const tags=new Set(['p','div','h1','h2','h3','h4','strong','b','em','i','u','s','strike','ul','ol','li','blockquote','pre','code','table','thead','tbody','tfoot','tr','td','th','br','hr','a','span']);
const internalPage=/^\/notebooks\/[0-9a-f-]+\/sections\/[0-9a-f-]+\/pages\/[0-9a-f-]+$/i;
const validLink=href=>/^(https?:\/\/|mailto:)/i.test(href)||internalPage.test(href);
function toAST(node){
 if(node.nodeType===3)return [{t:'text',v:node.textContent}];if(node.nodeType!==1)return [];
 if(node.dataset.transient==='true')return [];if(node.dataset.syntaxToken)return [{t:'text',v:node.textContent}];
 if(node.dataset.attachmentId){const n={t:'attachment',attachmentId:node.dataset.attachmentId,display:node.dataset.display||'file',width:Number(node.dataset.width||480),caption:node.dataset.caption||'',c:[]};return[n]}
 const t=node.tagName.toLowerCase(),c=[...node.childNodes].flatMap(toAST);if(!tags.has(t))return ['script','style','iframe','object'].includes(t)?[]:c;
 let n={t,c};if(t==='a'){const href=node.getAttribute('href')||'';if(!validLink(href))return c;n.href=href}
 if(['td','th'].includes(t))for(const k of ['colspan','rowspan']){let v=Number(node.getAttribute(k));if(v>=1&&v<=20)n[k]=v}
 if(t==='div'&&node.dataset.block==='freeform'){n.block='freeform';n.layout={width:Number(node.dataset.width||480),height:Number(node.dataset.height||120)}}
 if(t==='pre'){n.c=[{t:'text',v:node.innerText}];if(node.dataset.language)n.language=node.dataset.language}
 return [n]
}
function attachmentNode(n){
 const el=document.createElement('figure');el.className='inline-attachment';el.contentEditable='false';el.dataset.attachmentId=n.attachmentId;el.dataset.display=n.display;el.dataset.width=String(n.width||480);el.dataset.caption=n.caption||'';el.style.width=(n.width||480)+'px';
 const f=state.page?.attachments?.find(x=>x.id===n.attachmentId);if(!f){el.textContent=tr('Załącznik niedostępny','Attachment unavailable');return el}
 const url='/api/v1/attachments/'+encodeURIComponent(f.id),link=document.createElement('a');link.href=url;link.target='_blank';link.rel='noopener noreferrer';link.textContent=f.name;
 if(n.display==='image'&&f.mime.startsWith('image/')){const img=document.createElement('img');img.src=url;img.alt=n.caption||f.name;img.loading='lazy';el.append(img)}
 else if(n.display==='pdf'&&f.mime==='application/pdf'){const frame=document.createElement('iframe');frame.src=url;frame.title=f.name;frame.loading='lazy';frame.setAttribute('sandbox','');el.append(frame)}
 const caption=document.createElement('figcaption');caption.textContent=n.caption||'';el.append(link,caption);
 if(writable()){const btn=document.createElement('button');btn.type='button';btn.dataset.inlineEdit=n.attachmentId;btn.textContent=tr('Rozmiar / podpis','Size / caption');el.append(btn);const rm=document.createElement('button');rm.type='button';rm.dataset.inlineRemove=n.attachmentId;rm.textContent=tr('Usuń osadzenie','Remove embed');el.append(rm)}
 return el
}
function fromAST(n){
 if(n.t==='text')return document.createTextNode(n.v);if(n.t==='attachment'&&typeof n.attachmentId==='string')return attachmentNode(n);if(!tags.has(n.t))return document.createTextNode('');
 const el=document.createElement(n.t);if(n.t==='a'&&validLink(n.href)){el.href=n.href;el.target='_blank';el.rel='noopener noreferrer'}for(const k of ['colspan','rowspan'])if(n[k])el.setAttribute(k,n[k]);
 if(n.t==='div'&&n.block==='freeform'){el.dataset.block='freeform';el.dataset.width=String(n.layout?.width||480);el.dataset.height=String(n.layout?.height||120);el.className='freeform-block';el.style.width=el.dataset.width+'px';el.style.minHeight=el.dataset.height+'px'}
 if(n.t==='pre'){el.dataset.language=n.language||'plain';el.className='code-block'}
 for(const x of n.c||[])el.append(fromAST(x));return el
}
let editorRange=null;
document.addEventListener('selectionchange',()=>{let s=getSelection();if(s?.rangeCount&&$('#body').contains(s.anchorNode)&&$('#body').contains(s.focusNode))editorRange=s.getRangeAt(0).cloneRange()});
function selectionForBody(){const body=$('#body'),selection=getSelection();body.focus();if(!selection)return null;if(editorRange&&body.contains(editorRange.commonAncestorContainer)){selection.removeAllRanges();selection.addRange(editorRange.cloneRange())}else{const r=document.createRange();r.selectNodeContents(body);r.collapse(false);selection.removeAllRanges();selection.addRange(r)}return selection}
function insertNode(node){
 if(!state.page||!writable())return;const selection=selectionForBody();if(!selection?.rangeCount)return;const range=selection.getRangeAt(0);range.deleteContents();range.insertNode(node);const after=document.createElement('p');after.append(document.createElement('br'));node.after(after);range.setStart(after,0);range.collapse(true);selection.removeAllRanges();selection.addRange(range);editorRange=range.cloneRange();markDirty()
}
function decorateCode(pre){
 const language=pre.dataset.language;if(!language||language==='plain')return;
 const source=pre.innerText;
 const regex=/(\/\/[^\n]*|#[^\n]*|--[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:const|let|var|function|return|if|else|for|while|class|import|from|def|async|await|true|false|null|None|print|SELECT|FROM|WHERE|INSERT|CREATE|UPDATE|echo|sudo|docker)\b|\b\d+(?:\.\d+)?\b)/g;
 const fragment=document.createDocumentFragment();let end=0;
 for(const m of source.matchAll(regex)){fragment.append(document.createTextNode(source.slice(end,m.index)));const token=document.createElement('span');token.dataset.syntaxToken=/^(\/\/|#|--)/.test(m[0])?'comment':/^['"]/.test(m[0])?'string':/^\d/.test(m[0])?'number':'keyword';token.textContent=m[0];fragment.append(token);end=m.index+m[0].length}
 fragment.append(document.createTextNode(source.slice(end)));pre.replaceChildren(fragment)
}
function codeControls(){for(const old of $('#body').querySelectorAll('[data-transient]'))old.remove();for(const pre of $('#body').querySelectorAll('pre')){pre.classList.add('code-block');if(!pre.dataset.language)pre.dataset.language='plain';decorateCode(pre);pre.addEventListener('blur',()=>decorateCode(pre));const tools=document.createElement('div');tools.dataset.transient='true';tools.contentEditable='false';tools.className='code-actions';const copy=document.createElement('button');copy.type='button';copy.textContent=tr('Kopiuj kod','Copy code');copy.onclick=async()=>{try{await navigator.clipboard.writeText(pre.textContent);status(tr('Kod skopiowany','Code copied'))}catch{const sel=getSelection(),r=document.createRange();r.selectNodeContents(pre);sel.removeAllRanges();sel.addRange(r);status(tr('Kod zaznaczony — skopiuj Ctrl+C','Code selected — copy with Ctrl+C'))}};tools.append(copy);if(writable()){const dropdown=document.createElement('select');dropdown.setAttribute('aria-label',tr('Język kodu','Code language'));for(const lang of ['plain','javascript','typescript','python','bash','yaml','json','sql','html','css']){const op=document.createElement('option');op.value=lang;op.textContent=lang;dropdown.append(op)}dropdown.value=pre.dataset.language;dropdown.onchange=()=>{pre.dataset.language=dropdown.value;decorateCode(pre);markDirty()};tools.append(dropdown)}pre.before(tools)}}
function insertCode(){const pre=document.createElement('pre');pre.dataset.language='plain';pre.append(document.createTextNode(getSelection()?.toString()||''));insertNode(pre);codeControls()}
function drawDialog(){
 modal(tr('Rysunek odręczny','Freehand drawing'),'<canvas id="draw-pad" width="1000" height="600" aria-label="'+tr('Pole rysowania','Drawing surface')+'"></canvas><div class="dialog-actions"><button type="button" id="draw-clear">'+tr('Wyczyść','Clear')+'</button><button type="button" class="primary" id="draw-save">'+tr('Wstaw rysunek','Insert drawing')+'</button></div>');
 const canvas=$('#draw-pad'),ctx=canvas.getContext('2d');ctx.lineWidth=4;ctx.lineCap='round';ctx.strokeStyle='#315f89';let active=false,changed=false;
 const point=e=>{const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)*canvas.width/r.width,(e.clientY-r.top)*canvas.height/r.height]};
 canvas.onpointerdown=e=>{if(e.button!==0)return;active=true;canvas.setPointerCapture(e.pointerId);ctx.beginPath();ctx.moveTo(...point(e));ctx.lineTo(...point(e));ctx.stroke();changed=true};
 canvas.onpointermove=e=>{if(active){ctx.lineTo(...point(e));ctx.stroke()}};canvas.onpointerup=canvas.onpointercancel=()=>{active=false};
 $('#draw-clear').onclick=()=>{ctx.clearRect(0,0,canvas.width,canvas.height);changed=false};
 $('#draw-save').onclick=()=>{if(!changed)return;canvas.toBlob(blob=>{if(blob){closeModal();upload([new File([blob],'drawing-'+Date.now()+'.png',{type:'image/png'})]).catch(e=>status(msg(e),true))}},'image/png')};
}
function pagePayload(){return {title:$('#title').textContent.trim(),doc:[...$('#body').childNodes].flatMap(toAST),kind:state.page.kind,tasks:state.page.tasks,revision:state.page.revision}}
function markDirty(){
 if(!state.page||!writable())return;state.dirty=true;state.epoch++;status(tr('Niezapisane zmiany','Unsaved changes'));
 sync.capture(state.page,pagePayload()).catch(()=>{if(state.dirty)status(tr('Szkic lokalny niedostępny; zachowaj otwarte okno.','Local draft unavailable; keep this window open.'),true)});
 clearTimeout(state.timer);state.timer=setTimeout(()=>void flush(),700)
}
async function clearRevoked(pid,message,uncertain=false){if(state.pid!==pid)return;state.epoch++;state.page=null;state.pid=null;state.dirty=false;state.books=[];clearTimeout(state.timer);editorRange=null;closeModal();$('#presence').textContent='';$('#meta').textContent='';$('#resolve-conflict').hidden=true;renderNav();renderPage();status(message,true);if(uncertain)await sync.forget(pid);else await sync.clear(pid);await refreshTreeOnly().catch(()=>{});}
async function flush(){
 clearTimeout(state.timer);if(!state.dirty)return true;if(state.saving){await state.saving;return !state.dirty?true:flush()}if(!state.page)return false;
 const pid=state.pid,old=state.page,epoch=state.epoch,payload=pagePayload();status(tr('Zapisywanie…','Saving…'));
 state.saving=(async()=>{try{const page=await sync.save(old,payload);if(state.pid!==pid||!state.page||!writable())return;
  if(state.epoch===epoch){state.page=page;state.dirty=false;status(tr('Zapisano','Saved'));const unchanged=['title','doc','kind','tasks'].every(k=>JSON.stringify(payload[k])===JSON.stringify(page[k]));if(!unchanged)renderPage()}
  else{const current=sync.rebase(old,pagePayload(),payload,page);state.page={...state.page,revision:current.revision,updated:page.updated,modifiedName:page.modifiedName};await sync.capture(state.page,current).catch(()=>{});status(tr('Niezapisane zmiany','Unsaved changes'))}
  const row=currentSection()?.pages.find(p=>p.id===pid);if(row){row.title=page.title;row.total=page.tasks.length;row.completed=page.tasks.filter(t=>t.done).length;renderNav()}
 }catch(e){if(e.status===401){await clearRevoked(pid,msg(e));await sync.purge();location.reload();return}if(e.status===423||e.status===404||e.status===403){await clearRevoked(pid,msg(e));return}
  status(msg(e),true);
  if(e.status===409){$('#resolve-conflict').hidden=false}
  else if(state.pid===pid&&state.dirty){clearTimeout(state.timer);state.timer=setTimeout(()=>void flush(),3500)}
 }finally{state.saving=null}})();await state.saving;return !state.dirty
}
async function conflictDialog(){
 if(!state.page||!state.dirty)return;const pid=state.pid,remote=await api('/pages/'+pid);
 modal(tr('Konflikt wersji','Version conflict'),'<p>'+tr('Serwer zapisał równoległą zmianę. Twój szkic nadal jest w edytorze.','The server saved a concurrent change. Your draft is still in the editor.')+'</p><div class="manage-grid"><button id="conflict-copy">'+tr('Kopiuj treść szkicu','Copy draft text')+'</button><button id="conflict-remote">'+tr('Przywróć wersję serwera','Load server version')+'</button><button id="conflict-keep">'+tr('Zachowaj mój szkic jako nową stronę','Keep my draft as a new page')+'</button></div>');
 $('#conflict-copy').onclick=async()=>{try{await navigator.clipboard.writeText($('#body').innerText);status(tr('Szkic skopiowany','Draft copied'))}catch{status(tr('Skopiuj tekst ręcznie','Copy text manually'),true)}};
 $('#conflict-remote').onclick=async()=>{if(state.pid!==pid||!confirm(tr('Porzucić lokalny szkic?','Discard local draft?')))return;await sync.clear(pid);state.page=remote;state.dirty=false;$('#resolve-conflict').hidden=true;closeModal();renderPage()};
 $('#conflict-keep').onclick=async()=>{if(state.pid!==pid)return;const draft=pagePayload();if(draft.doc.some(n=>JSON.stringify(n).includes('"t":"attachment"'))){status(tr('Szkic z załącznikami wymaga ręcznego połączenia.','Draft with attachments requires manual merging.'),true);return}try{const r=await api('/sections/'+state.sid+'/pages','POST',{title:draft.title+' (draft)',doc:draft.doc,kind:draft.kind,tasks:draft.tasks});await sync.clear(pid);state.dirty=false;$('#resolve-conflict').hidden=true;closeModal();await loadTree(state.bid,state.sid,r.id)}catch(e){status(msg(e),true)}};
}
function renderTasks(){
 const p=state.page,el=$('#tasks');if(!p||p.kind==='note'){el.innerHTML='';return}const editable=writable(),n=p.tasks.length,d=p.tasks.filter(t=>t.done).length;
 el.innerHTML='<h2>'+(p.kind==='shopping'?tr("Lista zakupów","Shopping list"):p.kind==='test'?tr("Checklista testów","Test checklist"):tr("Checklista","Checklist"))+'</h2><div class="progress"><div class="track"><div class="bar" style="width:'+(n?d/n*100:0)+'%"></div></div><span>'+d+tr(" z "," of ")+n+tr(" wykonane</span></div><div class=\"tasklist\">"," completed</span></div><div class=\"tasklist\">")+p.tasks.map((t,i)=>'<div class="taskrow '+(t.done?'checked':'')+'"><input type="checkbox" data-task="'+i+'" aria-label="'+escape(t.label)+'" '+(t.done?'checked ':'')+(!editable?'disabled':'')+'><span class="task-name">'+escape(t.label)+'</span><span class="task-extra">'+(p.kind==='shopping'?escape([t.quantity,t.unit].filter(Boolean).join(' ')):p.kind==='test'?'<select data-result="'+i+'" '+(!editable?'disabled':'')+'>'+['pending','ok','nok','skipped'].map(v=>'<option value="'+v+'" '+(t.result===v?'selected':'')+'>'+({pending:tr("Do testu","Pending test"),ok:'OK',nok:'NOK',skipped:tr("Pominięty","Skipped")}[v])+'</option>').join('')+'</select>':'')+(editable?'<button data-task-edit="'+i+tr("\" aria-label=\"Edytuj pozycję\">⋯</button>","\" aria-label=\"Edit item\">⋯</button>"):'')+'</span></div>').join('')+(editable?tr("<form class=\"addtask\" id=\"task-form\"><input name=\"label\" placeholder=\"Dodaj pozycję…\" required><button type=\"submit\">＋</button></form>","<form class=\"addtask\" id=\"task-form\"><input name=\"label\" placeholder=\"Add item…\" required><button type=\"submit\">＋</button></form>"):'')+'</div>';
}
function renderFiles(){const p=state.page;$('#attachments').innerHTML=p?.attachments.length?tr("<h2>Załączniki</h2>","<h2>Attachments</h2>")+p.attachments.map(f=>'<div class="file-row">'+(f.mime.startsWith('image/')?'<img loading="lazy" src="/api/v1/attachments/'+f.id+'" alt="">':'')+'<a href="/api/v1/attachments/'+f.id+'" target="_blank" rel="noopener">'+escape(f.name)+'</a>'+(writable()?'<button data-file-embed="'+f.id+'">'+tr('Wstaw','Insert')+'</button><button data-file-delete="'+f.id+'">×</button>':'')+'</div>').join(''):''}
function renderPage(){
 let p=state.page,b=currentBook(),canEdit=!!p&&writable();
 $('#editor').hidden=!p;$('#empty').hidden=!!p;$('#tools').hidden=!canEdit;$('.workspace').dataset.toolbar=canEdit?'visible':'hidden';
 $('#document').dataset.empty=String(!p);$('#document').style.setProperty('--note-color',notebookColorHex(b?.colour));
 if(!p){
  $('#title').textContent='';$('#body').replaceChildren();$('#tasks').replaceChildren();$('#attachments').replaceChildren();
  const section=currentSection();
  let title,description,buttons='',symbol='notebook-pen';
  if(b?.locked){title=escape(b.title);description=tr("Notes jest chroniony PIN-em.","Notebook is PIN protected.");buttons=tr("<button class=\"primary\" data-action=\"unlock\">Odblokuj PIN-em</button>","<button class=\"primary\" data-action=\"unlock\">Unlock with PIN</button>")}
  else if(!b){title=tr("Twój notatnik","Your notebook");description=state.books.length?tr("Wybierz istniejący notes lub utwórz nowy.","Choose an existing notebook or create a new one."):tr("Utwórz pierwszy notes, aby zacząć porządkować notatki, listy zakupów i checklisty.","Create your first notebook to organize notes, shopping lists and checklists.");buttons='<button class="primary" data-action="new-book">'+icon('plus')+(state.books.length?tr("Utwórz notes","Create notebook"):tr("Utwórz pierwszy notes","Create first notebook"))+'</button>'+(state.books.length?'<button class="empty-secondary mobile-only" data-action="drawer-left">'+icon('panel-left')+'Wybierz notes</button><button class="empty-secondary" data-action="recent">'+icon('clock')+tr("Ostatnie notatki</button>","Recent notes</button>"):'')}
  else if(!section){title=tr("Brak sekcji","No sections");description=bookWritable()?tr("Dodaj sekcję, w której zapiszesz swoje notatki.","Create a section for your notes."):tr("Ten notes nie zawiera jeszcze sekcji.","This notebook has no sections yet.");if(bookWritable())buttons='<button class="primary" data-action="new-section">'+icon('plus')+tr("Nowa sekcja</button>","New section</button>")}
  else if(section.group){title=escape(section.title);description=tr('Grupa sekcji. Dodaj podsekcję, aby tworzyć strony.','Section group. Add a section before creating pages.');if(bookWritable())buttons='<button class="primary" data-action="manage-section">'+tr('Zarządzaj grupą','Manage group')+'</button>'}
  else{title=tr("Zacznij w sekcji „","Start in section “")+escape(section.title)+'”';description=bookWritable()?tr("Dodaj zwykłą notatkę, checklistę lub listę zakupów.","Create a note, checklist or shopping list."):tr("Ta sekcja nie ma jeszcze stron.","This section has no pages yet.");if(bookWritable()&&!section.group)buttons='<button class="primary" data-action="new-page">'+icon('plus')+tr("Nowa notatka</button><button class=\"empty-secondary\" data-action=\"new-page\" data-kind=\"shopping\">","New note</button><button class=\"empty-secondary\" data-action=\"new-page\" data-kind=\"shopping\">")+icon('list-checks')+tr("Lista zakupów</button><button class=\"empty-secondary\" data-action=\"new-page\" data-kind=\"test\">","Shopping list</button><button class=\"empty-secondary\" data-action=\"new-page\" data-kind=\"test\">")+icon('list-checks')+tr("Checklista testów</button>","Test checklist</button>")}
  $('#empty').innerHTML='<div class="empty-content"><div class="empty-symbol">'+(!b?'<img src="/logo.svg" alt="">':icon(symbol))+'</div><h1>'+title+'</h1><p>'+description+'</p><div class="empty-actions">'+buttons+'</div></div>';icons();return
 }
 $('#title').textContent=p.title;editorRange=null;$('#body').replaceChildren(...p.doc.map(fromAST));codeControls();$('#title').contentEditable=$('#body').contentEditable=String(writable());$('#meta').textContent=(p.modifiedName||'')+' · '+new Date(p.updated).toLocaleString('pl-PL')+(writable()?'':' · Tylko odczyt');$('[data-action=favourite]').style.color=p.favourite?'#F3BD70':'var(--muted)';renderTasks();renderFiles();renderNav();
}
async function refreshTreeOnly(){state.books=(await api('/notebooks')).notebooks;renderNav()}
function showHome(){
 clearTimeout(state.timer);sectionGroupOpen=null;state.bid=state.sid=state.pid=null;state.page=null;state.dirty=false;
 delete app.dataset.drawer;delete app.dataset.left;delete app.dataset.right;
 renderNav();renderPage();status(tr("Strona główna","Home"));
}
async function goHome(){if(!await flush())return;history.replaceState({spdnoteHome:true},'','/');showHome()}
async function loadTree(bid=state.bid,sid=state.sid,pid=state.pid){
 if(history.state?.spdnoteHome)history.replaceState(null,'','/');
 await refreshTreeOnly();let b=state.books.find(x=>x.id===bid)||state.books[0];state.bid=b?.id||null;const roots=orderedRows(b?.sections||[]);let s=roots.find(x=>x.id===sid)||roots.find(x=>!x.group&&x.pages?.length)||roots.find(x=>!x.group)||roots[0];state.sid=s?.id||null;let p=s?.pages.find(x=>x.id===pid)||orderedRows(s?.pages||[])[0];state.pid=p?.id||null;state.page=null;state.dirty=false;renderNav();
 if(p){const page=await api('/pages/'+p.id);lastAuthorized=Date.now();try{const recovered=await sync.open(state.user.id,page);state.page=recovered.page;state.dirty=recovered.dirty;state.draftError=recovered.draftError||null}catch{state.page=page;state.draftError=true;status(tr('Odczyt szkicu niedostępny','Draft recovery unavailable'),true)}}renderPage();if(state.dirty){status(tr('Odzyskano lokalny szkic','Local draft recovered'));$('#resolve-conflict').hidden=false;clearTimeout(state.timer);state.timer=setTimeout(()=>void flush(),750)}else{status(state.draftError?tr('Odczyt szkicu lokalnego niedostępny','Local draft recovery unavailable'):tr('Połączono z serwerem','Connected'),!!state.draftError);$('#resolve-conflict').hidden=true}
}
async function select(bid,sid,pid){if(!await flush())return;delete app.dataset.drawer;await loadTree(bid,sid,pid)}
async function findPage(pid){for(const b of state.books)for(const s of b.sections)if(s.pages.some(p=>p.id===pid))return select(b.id,s.id,pid);status(tr("Nie można otworzyć strony.","Unable to open page."),true)}
async function createPage(title,kind='note',templateId){if(!currentSection()||currentSection().group||!await flush())return;const res=await api('/sections/'+state.sid+'/pages','POST',{title,kind,templateId});await loadTree(state.bid,state.sid,res.id);$('#title').focus()}
function listDialog(title,items){modal(title,items.length?items.map(p=>'<button class="page-item" data-open="'+p.id+'"><span>'+escape(p.title)+'</span><small>'+escape(p.notebookTitle+' / '+p.sectionTitle)+'</small></button>').join(''):tr("Brak wyników","No results"))}
async function doSearch(q){return knowledge.search(q)}
async function upload(files,embed=true){
 if(!state.page||!writable()||!await flush())return;const pid=state.pid;
 for(const f of files){if(state.pid!==pid||!state.page||!writable())return;status(tr('Przesyłanie ','Uploading ')+f.name);
  const old=new Set(state.page.attachments.map(x=>x.id)),res=await fetch('/api/v1/pages/'+pid+'/attachments',{method:'POST',headers:{'x-spdnote-csrf':state.csrf,'x-filename':encodeURIComponent(f.name),'x-revision':String(state.page.revision),'Content-Type':'application/octet-stream'},body:f});const v=await res.json();if(!res.ok)throw Object.assign(new Error(v.error),{code:v.error,status:res.status});if(state.pid!==pid||!state.page||!writable())return;
  state.page=v;renderFiles();const added=v.attachments.find(x=>!old.has(x.id));
  if(embed&&added){insertNode(attachmentNode({t:'attachment',attachmentId:added.id,display:added.mime.startsWith('image/')?'image':added.mime==='application/pdf'?'pdf':'file',width:480,caption:'',c:[]}));if(!await flush())return}
  status(tr('Załącznik zapisany','Attachment saved'))
 }
}
async function sharedDialog(){let b=currentBook();const members=(await api('/notebooks/'+b.id+'/members')).members,users=(await api('/users')).users.filter(u=>u.id!==state.user.id);
 modal(tr("Udostępnianie · ","Sharing · ")+b.title,members.map(m=>'<div class="member"><span>'+escape(m.name)+' · '+escape(m.permission==='write'?tr('Edycja','Edit'):tr('Odczyt','Read'))+'</span><button data-revoke="'+m.id+tr("\">Cofnij</button></div>","\">Undo</button></div>")).join('')+form(tr("<label class=\"field\">Użytkownik<select name=\"userId\" required>","<label class=\"field\">User<select name=\"userId\" required>")+users.map(u=>'<option value="'+u.id+'">'+escape(u.name+(u.email?' · '+u.email:''))+'</option>').join('')+tr("</select></label><label class=\"field\">Uprawnienia<select name=\"permission\"><option value=\"read\">Odczyt</option><option value=\"write\">Edycja</option></select></label>","</select></label><label class=\"field\">Permissions<select name=\"permission\"><option value=\"read\">Read</option><option value=\"write\">Edit</option></select></label>"),tr("Udostępnij","Share")),async data=>{await api('/notebooks/'+b.id+'/members','PUT',data);await sharedDialog()})
}
const formatDate=value=>new Date(value).toLocaleString('pl-PL',{dateStyle:'short',timeStyle:'short'});
let managedAccounts=[];
const accountRole=u=>u.admin?'Administrator':tr("Użytkownik","User");
const roleField=(admin=false)=>tr("<label class=\"field\">Rola<select name=\"role\"><option value=\"user\" ","<label class=\"field\">Role<select name=\"role\"><option value=\"user\" ")+(!admin?'selected':'')+tr(">Użytkownik</option><option value=\"admin\" ",">User</option><option value=\"admin\" ")+(admin?'selected':'')+'>Administrator</option></select></label>';
async function accountsDialog(){
 if(!state.user?.admin)return;
 const [{users},{invites}]=await Promise.all([api('/admin/users'),api('/invites')]);
 managedAccounts=users;
 const labels={pending:tr("Oczekujące","Pending"),used:tr("Wykorzystane","Used"),revoked:tr("Cofnięte","Revoked"),expired:tr("Wygasłe","Expired")};
 const rows=users.map(u=>'<div class="account-row"><div class="account-person"><span class="avatar">'+escape(u.name.slice(0,1).toUpperCase())+'</span><div><strong>'+escape(u.name)+(u.id===state.user.id?tr(" (Ty)"," (You)"):'')+'</strong><small>'+escape(u.email||u.username+tr(" (starszy login)"," (legacy username)"))+'</small><small class="account-role">'+accountRole(u)+'</small></div></div><div class="account-right"><span class="account-state '+(u.disabled?'disabled':'active')+'">'+(u.disabled?tr("Zablokowany","Blocked"):tr("Aktywny","Active"))+'</span>'+(u.id!==state.user.id?'<button class="outline" type="button" data-account-role="'+escape(u.id)+tr("\">Zmień rolę</button><button class=\"outline\" type=\"button\" data-account-id=\"","\">Change role</button><button class=\"outline\" type=\"button\" data-account-id=\"")+escape(u.id)+'" data-account-disable="'+String(!u.disabled)+'">'+(u.disabled?tr("Odblokuj","Unlock"):tr("Zablokuj","Block"))+'</button><button class="outline account-danger" type="button" data-account-delete="'+escape(u.id)+tr("\">Usuń</button>","\">Delete</button>"):'')+'</div></div>').join('');
 const pending=invites.map(i=>'<div class="account-row"><div class="account-person"><div><strong>'+escape(i.email)+'</strong><small>'+accountRole(i)+tr(" · Ważność: "," · Expires: ")+escape(formatDate(i.expires))+'</small></div></div><div class="account-right"><span class="account-state '+(i.status==='pending'?'active':'muted')+'">'+labels[i.status]+'</span>'+(i.status==='pending'?'<button class="outline" type="button" data-invite-revoke="'+i.id+tr("\">Cofnij</button>","\">Undo</button>"):'')+'</div></div>').join('');
 modal(tr("Użytkownicy i zaproszenia","Users and invitations"),tr("<div class=\"account-manager\"><div class=\"account-section-head\"><div><h3>Konta użytkowników</h3><span class=\"muted\">","<div class=\"account-manager\"><div class=\"account-section-head\"><div><h3>User accounts</h3><span class=\"muted\">")+users.length+tr(" kont</span></div><button class=\"primary\" data-action=\"invite\">"," accounts</span></div><button class=\"primary\" data-action=\"invite\">")+icon('plus')+tr("Zaproś użytkownika</button></div><div class=\"account-list\">","Invite user</button></div><div class=\"account-list\">")+rows+tr("</div><div class=\"account-section-head\"><h3>Zaproszenia</h3></div><div class=\"account-list\">","</div><div class=\"account-section-head\"><h3>Invitations</h3></div><div class=\"account-list\">")+(pending||tr("<p class=\"account-empty\">Nie utworzono jeszcze zaproszeń.</p>","<p class=\"account-empty\">No invitations yet.</p>"))+tr("</div><p class=\"account-note\">Administrator zarządza kontami i zaproszeniami. Użytkownik nie ma tych uprawnień. Zmiana roli kończy sesje konta; blokada również odwołuje jego klucze API.</p></div>","</div><p class=\"account-note\">Administrators manage accounts and invitations. Users lack these permissions. Changing a role ends sessions; blocking also revokes API keys.</p></div>"));
 for(const row of $('#modal-body').querySelectorAll('[data-account-role]')){const btn=document.createElement('button');btn.type='button';btn.className='outline';btn.dataset.accountReset=row.dataset.accountRole;btn.textContent=tr('Resetuj hasło','Reset password');row.after(btn)}
}
function resetAccountDialog(uid){
 const u=managedAccounts.find(x=>x.id===uid);if(!u||!state.user?.admin)return;
 modal(tr('Resetuj hasło','Reset password'),form('<p>'+tr('Jednorazowy link resetu unieważni sesje użytkownika. Przekaż go prywatnie.','A single-use reset link revokes user sessions. Share it privately.')+'</p>'+field(tr('Potwierdź dokładny e-mail lub login','Confirm exact email or username'),'confirmation','text','autocomplete="off" placeholder="'+escape(u.email||u.username)+'"')+field(tr('Twoje hasło administratora','Your administrator password'),'adminPassword','password','autocomplete="current-password"'),tr('Wygeneruj link','Generate link')),async v=>{const r=await api('/admin/users/'+uid+'/reset-password','POST',v);modal(tr('Link resetowania','Reset link'),'<label class="field">'+tr('Skopiuj i przekaż użytkownikowi','Copy and share with the user')+'<input readonly id="reset-link" value="'+escape(r.resetLink)+'"></label><button type="button" id="reset-copy">'+tr('Kopiuj link','Copy link')+'</button>');$('#reset-copy').onclick=async()=>{const el=$('#reset-link');try{await navigator.clipboard.writeText(el.value)}catch{el.select();document.execCommand('copy')}}})
}
function accountRoleDialog(uid){
 const u=managedAccounts.find(x=>x.id===uid);if(!u||!state.user?.admin)return;
 modal(tr("Zmień rolę","Change role"),form('<p><strong>'+escape(u.name)+'</strong><br>'+escape(u.email||u.username)+'</p>'+roleField(u.admin)+tr("<p class=\"account-note\">Administrator może zapraszać, blokować, usuwać konta i zmieniać role. Użytkownik nie może zarządzać kontami. Zmiana wymaga ponownego logowania tej osoby.</p>","<p class=\"account-note\">Administrators invite, block and delete accounts and change roles. Users cannot manage accounts. The affected user must sign in again.</p>")),async v=>{await api('/admin/users/'+uid,'PATCH',{admin:v.role==='admin'});await accountsDialog()});
}
function deleteAccountDialog(uid){
 const u=managedAccounts.find(x=>x.id===uid);if(!u||!state.user?.admin)return;
 modal(tr("Usuń konto","Delete account"),form('<p><strong>'+escape(u.name)+'</strong> · '+escape(u.email||u.username)+tr("</p><p class=\"account-delete-warning\">Konto zostanie trwale usunięte z listy użytkowników. Jego sesje i klucze API przestaną działać. Własne notesy zostaną zarchiwizowane na dysku bez dostępu w aplikacji (również dla osób, którym je udostępniono). Treści innych użytkowników pozostaną. Nie można cofnąć tej operacji w interfejsie.</p>","</p><p class=\"account-delete-warning\">The account is permanently removed from the user list. Sessions and API keys stop working. Owned notebooks are archived without application access (including shared users). Other users’ content remains. This cannot be undone in the interface.</p>")+field(tr("Potwierdź — wpisz ","Confirm — enter ")+(u.email?tr("adres e-mail","email address"):tr("login","username"))+tr(" konta"," of the account"),'confirmation','text','autocomplete="off" maxlength="254" placeholder="'+escape(u.email||u.username)+'"'),tr("Usuń konto","Delete account")),async v=>{await api('/admin/users/'+uid,'DELETE',{confirmation:v.confirmation});await accountsDialog()});
 $('#modal-form button[type=submit]').classList.add('account-danger-fill');
}
function inviteDialog(){
 modal(tr("Zaproś użytkownika","Invite user"),form(tr("<p class=\"account-note\">Podaj adres e-mail domownika. Wygenerujemy link i kod QR do ręcznego przekazania — poczta nie jest wymagana.</p>","<p class=\"account-note\">Enter a household member email. We'll generate a link and QR code for manual sharing; email delivery is not required.</p>")+field(tr("Adres e-mail","Email address"),'email','email','autocomplete="off" maxlength="254" placeholder="domownik@example.test"')+roleField()+tr("<label class=\"field\">Ważność zaproszenia<select name=\"hours\"><option value=\"1\">1 godzina</option><option value=\"24\" selected>24 godziny</option><option value=\"72\">3 dni</option><option value=\"168\">7 dni</option></select></label><p class=\"account-note\">Nowe zaproszenie dla tego samego adresu unieważni poprzednie niewykorzystane.</p>","<label class=\"field\">Invitation expiry<select name=\"hours\"><option value=\"1\">1 hour</option><option value=\"24\" selected>24 hours</option><option value=\"72\">3 days</option><option value=\"168\">7 days</option></select></label><p class=\"account-note\">A new invitation for this address invalidates any unused previous invitation.</p>"),tr("Wygeneruj zaproszenie","Generate invitation")),async v=>{
  const result=await api('/invites','POST',{email:v.email,hours:Number(v.hours),admin:v.role==='admin'});
  const qr=typeof result.qr==='string'&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(result.qr)?result.qr:'';
  modal(tr("Zaproszenie gotowe","Invitation ready"),tr("<div class=\"invite-result\"><p>Adres: <strong>","<div class=\"invite-result\"><p>Address: <strong>")+escape(result.email)+'</strong><br>Rola: '+accountRole(result)+tr("<br>Ważne do: ","<br>Expires: ")+escape(formatDate(result.expires))+'</p>'+(qr?'<div class="invite-qr"><img src="'+qr+tr("\" alt=\"Kod QR do jednorazowego zaproszenia\"></div>","\" alt=\"Single-use invitation QR code\"></div>"):'')+tr("<label class=\"field\">Link zaproszenia<input id=\"invite-link\" readonly value=\"","<label class=\"field\">Invitation link<input id=\"invite-link\" readonly value=\"")+escape(result.link)+tr("\"></label><button class=\"primary invite-copy\" type=\"button\" id=\"invite-copy\">Kopiuj link</button><p class=\"account-note\" id=\"invite-copy-status\" role=\"status\">Wyślij link lub pokaż kod QR osobie, którą zapraszasz. Adres musi być osiągalny z jej urządzenia (LAN lub VPN). Link działa tylko raz.</p><button class=\"outline\" type=\"button\" data-action=\"accounts\">Wróć do użytkowników</button></div>","\"></label><button class=\"primary invite-copy\" type=\"button\" id=\"invite-copy\">Copy link</button><p class=\"account-note\" id=\"invite-copy-status\" role=\"status\">Send the link or show the QR code. The address must be reachable from their device (LAN or VPN). The link is single-use.</p><button class=\"outline\" type=\"button\" data-action=\"accounts\">Return to users</button></div>"));
  const input=$('#invite-link'),button=$('#invite-copy'),status=$('#invite-copy-status');
  button.onclick=async()=>{try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(input.value);status.textContent=tr("Skopiowano link.","Link copied.");return}}catch{}input.focus();input.select();input.setSelectionRange(0,input.value.length);try{if(document.execCommand('copy')){status.textContent=tr("Skopiowano link.","Link copied.");return}}catch{}status.textContent=tr("Link zaznaczony. Skopiuj go ręcznie.","Link selected. Copy it manually.")};
 });
}
function profileDialog(){
 const u=state.user;
 modal(tr("Moje konto","My account"),form(tr("<p class=\"account-note\">Adres e-mail jest Twoim identyfikatorem logowania. Zmiana wymaga aktualnego hasła.</p>","<p class=\"account-note\">Your email is your login identifier. Changing it requires your current password.</p>")+field(tr("Adres e-mail","Email address"),'email','email','maxlength="254" value="'+escape(u.email||'')+'"')+field(tr("Nazwa wyświetlana","Display name"),'name','text','value="'+escape(u.name)+'" maxlength="100"')+field(tr("Aktualne hasło","Current password"),'password','password','autocomplete="current-password"'),tr("Zapisz konto","Save account")),async v=>{const r=await api('/me/identity','PATCH',v);state.user=r.user;renderUserMenu();closeModal();status(tr("Dane konta zapisane","Account details saved"))});
}
async function templatesDialog(){
 const v=await api('/templates'),writableSection=!!currentSection()&&bookWritable();
 const card=t=>'<button class="template-option" data-template="'+escape(t.id)+'" data-template-title="'+escape(t.name)+'" '+(!writableSection?'disabled':'')+'>'+icon(t.kind==='note'?'notebook-pen':'list-checks')+'<span><strong>'+escape(t.name)+'</strong><small>'+({note:tr("Notatka","Note"),shopping:tr("Lista zakupów","Shopping list"),test:tr("Checklista testów","Test checklist"),check:tr("Lista zadań","Task list")}[t.kind]||tr("Notatka","Note"))+'</small></span></button>';
 modal(tr("Szablony","Templates"),'<div class="templates-panel">'+(!writableSection?tr("<p class=\"account-note\">Najpierw otwórz lub utwórz sekcję, w której masz uprawnienia do edycji.</p>","<p class=\"account-note\">First open or create a section you can edit.</p>"):'<p class="account-note">Nowa strona trafi do sekcji „'+escape(currentSection().title)+'”.</p>')+tr("<h3>Gotowe szablony</h3><div class=\"template-options\">","<h3>Built-in templates</h3><div class=\"template-options\">")+v.templates.filter(t=>t.builtin).map(card).join('')+tr("</div><h3>Moje szablony</h3><div class=\"template-options\">","</div><h3>My templates</h3><div class=\"template-options\">")+(v.templates.filter(t=>!t.builtin).map(card).join('')||tr("<p class=\"account-note\">Nie zapisano własnych szablonów.</p>","<p class=\"account-note\">No custom templates saved.</p>"))+'</div>'+(state.page&&!currentBook()?.protected?tr("<button class=\"primary\" data-action=\"save-template\">Zapisz bieżącą stronę jako szablon</button>","<button class=\"primary\" data-action=\"save-template\">Save this page as a template</button>"):'')+'</div>');
}
// Management operates on the selected object with its current revision and ACL.
function managementDialog(type){
 const b=currentBook(),s=currentSection(),p=state.page,object=type==='notebook'?b:type==='section'?s:p;
 if(!object)return;const editable=type==='notebook'?b.permission==='owner':type==='section'?bookWritable():writable();
 const canExport=type!=='section',title=tr('Zarządzaj','Manage')+' · '+object.title;
 const button=(action,label)=>'<button type="button" data-manage="'+action+'" data-manage-type="'+type+'">'+icon({rename:'settings',up:'arrow-up',down:'arrow-down',move:'move',copy:'copy',group:'folder',child:'plus',delete:'trash-2',export:'file-text',lock:'lock'}[action]||'settings')+escape(label)+'</button>';
 modal(title,'<div class="manage-grid">'+(editable?button('rename',type==='notebook'?tr('Właściwości notesu','Notebook properties'):tr('Zmień nazwę','Rename'))+button('up',tr('Przesuń wyżej','Move up'))+button('down',tr('Przesuń niżej','Move down'))+(type!=='notebook'?button('move',tr('Przenieś','Move'))+button('copy',tr('Kopiuj','Copy')):button('copy',tr('Kopiuj notes','Copy notebook')))+(type==='section'?button('group',tr('Nowa grupa sekcji','New section group'))+(s.group?button('child',tr('Nowa podsekcja','New subsection')):''):type==='page'?button('child',tr('Nowa podstrona','New subpage')):'')+button('delete',tr('Przenieś do kosza','Move to trash')):'')+(canExport?button('export',tr('Eksportuj','Export')):'')+(type==='notebook'&&b.protected?button('lock',tr('Zablokuj teraz','Lock now')):'')+'</div>');
}
async function management(type,cmd){
 const b=currentBook(),s=currentSection(),p=state.page,o=type==='notebook'?b:type==='section'?s:p;
 if(!o)return;const path='/'+({notebook:'notebooks',section:'sections',page:'pages'}[type])+'/'+o.id;
 if(cmd==='child'||cmd==='group'){modal(tr('Utwórz element','Create item'),form(field(tr('Nazwa','Name'),'title')),async v=>{if(!await flush())return;const r=type==='section'?await api('/notebooks/'+b.id+'/sections','POST',{title:v.title,parentId:cmd==='child'?s.id:null,group:cmd==='group'}):await api('/sections/'+s.id+'/pages','POST',{title:v.title,parentId:p.id,kind:'note'});closeModal();await loadTree(b.id,type==='section'?r.id:s.id,type==='page'?r.id:null)});return}
 if(cmd==='export'){closeModal();return action(type==='notebook'?'export-book':'export-page')}
 if(cmd==='lock'){if(!await flush())return;const pid=state.pid;await api(path+'/lock','POST',{});if(pid)await clearRevoked(pid,tr('Notes zablokowany','Notebook locked'));closeModal();return loadTree(b.id)}
 if(cmd==='rename'&&type==='notebook'){closeModal();return action('edit-book')}
 if(cmd==='rename'){modal(tr('Zmień nazwę','Rename'),form(field(tr('Nazwa','Name'),'title','text','value="'+escape(o.title)+'"')),async v=>{if(!await flush())return;if(type==='page'){$('#title').textContent=v.title;markDirty();if(!await flush())return}else await api(path,'PATCH',{title:v.title,revision:o.revision});closeModal();await loadTree(b.id,s?.id,p?.id)});return}
 if(cmd==='delete'){if(!await flush()||!confirm(tr('Przenieść wybrany element do kosza?','Move the selected item to trash?')))return;await api(path,'DELETE');closeModal();return loadTree(type==='notebook'?null:b.id,type==='section'?null:s?.id,type==='page'?null:p?.id)}
 if(cmd==='up'||cmd==='down'){if(!await flush())return;const rows=type==='notebook'?state.books.filter(x=>x.permission==='owner'):type==='section'?b.sections.filter(x=>(x.parentId||null)===(o.parentId||null)):s.pages.filter(x=>(x.parentId||null)===(o.parentId||null));const i=rows.findIndex(x=>x.id===o.id),position=i+(cmd==='up'?-1:1);if(position<0||position>=rows.length){status(tr('Element jest na końcu listy.','Item is at the edge of the list.'));return}await api(path+'/reorder','POST',{position});closeModal();return refreshTreeOnly()}
 if(cmd==='move'||cmd==='copy'){
  if(type==='notebook'){modal(tr('Kopiuj notes','Copy notebook'),form(field(tr('Nowa nazwa','New name'),'title','text','value="'+escape(b.title)+'"')),async v=>{if(!await flush())return;const r=await api(path+'/copy','POST',{title:v.title,confirm:true});closeModal();await loadTree(r.id,null,null)});return}
  const dests=state.books.filter(x=>!x.locked&&x.permission!=='read');
  const choices=type==='section'?dests.flatMap(x=>[[x.id,x.title,null],...x.sections.filter(y=>y.id!==s.id&&y.group).map(y=>[x.id+'|'+y.id,x.title+' / '+y.title,y.id])]).filter(v=>cmd==='copy'||v[0]!==b.id||s.parentId):dests.flatMap(x=>x.sections.filter(y=>!y.group).flatMap(y=>[[y.id,x.title+' / '+y.title,null],...(y.pages||[]).filter(z=>z.id!==p.id).map(z=>[y.id+'|'+z.id,x.title+' / '+y.title+' / '+z.title,z.id])])).filter(v=>cmd==='copy'||v[0]!==s.id||p.parentId);
  modal(cmd==='copy'?tr('Kopiuj','Copy'):tr('Przenieś','Move'),form('<label class="field">'+tr('Miejsce docelowe','Destination')+'<select name="target" required>'+choices.map(([id,label])=>'<option value="'+escape(id)+'">'+escape(label)+'</option>').join('')+'</select></label><p class="account-note">'+tr('Po przeniesieniu lub skopiowaniu mogą zmienić się osoby mające dostęp.','Moving or copying may change who can access the content.')+'</p>',tr('Potwierdź','Confirm')),async v=>{if(!choices.length||!await flush())return;if(!confirm(tr('Potwierdzasz zmianę miejsca i ewentualnej widoczności?','Confirm destination and possible access change?')))return;const [target,parentId]=v.target.split('|');const r=await api(path+'/move','POST',{[type==='section'?'bookId':'sectionId']:target,parentId:parentId||null,copy:cmd==='copy',confirm:true});closeModal();await refreshTreeOnly();if(type==='page'&&r.id)return findPage(r.id);await loadTree(type==='section'?target:b.id,type==='section'?(r.id||o.id):target,type==='page'?r.id:null)});
 }
}
async function trashDialog(){
 if(!await flush())return;
 const v=await api('/trash'),purge=v.purge||{items:[],bulkCount:0,protectedHidden:false};
 const allowed=new Map(purge.items.map(x=>[x.type+':'+x.id,x]));
 const bulk=purge.items.filter(x=>!x.protected);
 const list=v.items.map(x=>{const key=x.type+':'+x.id,canPurge=allowed.has(key);return '<div class="member"><span>'+escape(x.title)+'</span>'+(x.locked?'<button data-trash-unlock="'+escape(x.bookId||x.id)+'">'+tr('Odblokuj PIN-em','Unlock with PIN')+'</button>':'<button data-restore="'+escape(key)+'">'+tr('Przywróć','Restore')+'</button>'+(canPurge?'<button type="button" class="outline account-danger" data-trash-purge="'+escape(key)+'">'+tr('Usuń trwale','Delete permanently')+'</button>':''))+'</div>'}).join('');
 modal(tr('Kosz','Trash'),'<div class="dialog-actions"><button type="button" id="trash-policy-button">'+tr('Ustawienia automatyzacji','Automation settings')+'</button><button type="button" id="trash-empty" class="account-danger-fill" '+(!bulk.length?'disabled':'')+'>'+tr('Opróżnij kosz','Empty trash')+' ('+bulk.length+')</button></div><p class="account-note">'+tr('Trwale usuwać możesz tylko własne elementy. Opróżnianie zbiorcze pomija notesy z PIN-em; usuń je pojedynczo po odblokowaniu.','You can permanently delete only items you own. Bulk emptying skips PIN notebooks; delete individually after unlocking.')+'</p>'+(purge.protectedHidden?'<p class="account-note">'+tr('Chronione elementy pozostają w koszu do odblokowania.','Protected items remain in trash until unlocked.')+'</p>':'')+(list||tr('Kosz pusty.','Trash is empty.')));
 const submit=async(mode,items)=>{if(!confirm(mode==='bulk'?tr('Trwale usunąć wszystkie wskazane własne elementy, ich podstrony, historię i załączniki? Tego nie można cofnąć poza kopią zapasową.','Permanently delete all listed owned items, their descendants, history and attachments? This cannot be undone without a backup.'):tr('Trwale usunąć ten element, jego podstrony, historię i załączniki? Tego nie można cofnąć poza kopią zapasową.','Permanently delete this item, its descendants, history and attachments? This cannot be undone without a backup.')))return;try{const result=await api('/trash/empty','POST',{confirmed:true,mode,items});await trashDialog();status(tr('Trwale usunięto: ','Permanently deleted: ')+result.purged+(result.deferredFiles?tr(' — część plików oczekuje na bezpieczne sprzątanie.',' — some files await safe cleanup.'):'') )}catch(e){$('#modal-error').textContent=msg(e)}};
 $('#trash-empty').onclick=()=>submit('bulk',bulk);$('#trash-policy-button').onclick=()=>trashPolicyDialog().catch(e=>status(msg(e),true));
 for(const btn of $('#modal-body').querySelectorAll('[data-trash-purge]'))btn.onclick=()=>submit('single',[allowed.get(btn.dataset.trashPurge)]);
}
async function trashPolicyDialog(){
 const policy=await api('/trash/policy');
 modal(tr('Automatyczne opróżnianie kosza','Automatic trash emptying'),form('<label class="field"><span><input type="checkbox" name="enabled" '+(policy.enabled?'checked':'')+'> '+tr('Włącz automatyczne opróżnianie','Enable automatic emptying')+'</span></label>'+field(tr('Przechowuj przez (dni, 7–90)','Retain for (days, 7–90)'),'days','number','min="7" max="90" step="1" value="'+policy.days+'"')+'<p class="account-note">'+tr('Wyłączone domyślnie. Serwer sprawdza kosz przy starcie i co godzinę. Usuwa tylko własne elementy w koszu starsze od ustawionego okresu, pomija notesy chronione PIN-em oraz współdzielone. Usunięcia są trwałe i obejmują historię; wcześniejsze kopie zapasowe mogą zachować dane. Po odtworzeniu kopii automatyzacja jest wyłączona.','Off by default. The server checks at startup and hourly. Deletes only your trashed items older than the retention period, skipping PIN-protected and shared notebooks. Deletion is permanent including history; older backups may retain data. Restoring a backup disables automation.')+'</p>',tr('Zapisz','Save')),async v=>{if(v.enabled&&!policy.enabled&&!confirm(tr('Włączyć trwałe automatyczne usuwanie po tym okresie?','Enable permanent automatic deletion after this retention period?')))return;await api('/trash/policy','PUT',{enabled:!!v.enabled,days:Number(v.days)});closeModal();status(tr('Ustawienia kosza zapisane','Trash settings saved'))});
}
async function aboutDialog(){
 const facts=await api('/about');
 const uptime=facts.uptimeSeconds,formatUptime=n=>Math.floor(n/86400)+' '+tr('dni','days')+' '+Math.floor(n%86400/3600)+' h '+Math.floor(n%3600/60)+' min';
 const rows=[[tr('Wersja','Version'),facts.version],[tr('Licencja','License'),facts.license],['Node.js',facts.node],[tr('Architektura','Architecture'),facts.architecture],[tr('Platforma','Platform'),facts.platform],[tr('Czas pracy aplikacji','Application uptime'),formatUptime(uptime)]];
 const link=(href,label)=>'<a href="'+escape(href)+'" target="_blank" rel="noopener noreferrer">'+escape(label)+'</a>';
 modal(tr('O SPDnote','About SPDnote'),'<div class="member"><img src="/logo.svg" width="52" height="52" alt="" /><div><h3>SPDnote v'+escape(facts.version)+'</h3><p class="account-note">'+tr('Prywatny notatnik self-hosted','Private self-hosted notebook')+'</p></div></div><div class="member"><div><strong>'+tr('Aktualizacje','Updates')+'</strong><p id="about-update-state" class="account-note" role="status">'+tr('Sprawdzanie odbywa się tylko na żądanie.','Updates are checked only on request.')+'</p><p id="about-update-link"></p></div><button id="about-check" type="button">'+icon('refresh-cw')+tr('Sprawdź aktualizacje','Check for updates')+'</button></div><h3>'+tr('Informacje o aplikacji','Application information')+'</h3><dl>'+rows.map(([k,v])=>'<div class="member"><dt>'+escape(k)+'</dt><dd>'+escape(v)+'</dd></div>').join('')+'</dl><button id="about-copy" type="button">'+icon('copy')+tr('Kopiuj informacje','Copy information')+'</button><p class="account-note">'+tr('Sprawdzenie pobiera wyłącznie listę publicznych wydań z GitHuba. Nie aktualizuje ani nie pobiera obrazu kontenera.','The check only requests public release information from GitHub. It does not update or download a container image.')+'</p><div class="manage-grid">'+link(facts.links.repository,'GitHub')+link(facts.links.documentation,tr('Dokumentacja i instrukcje','Documentation and instructions'))+link(facts.links.website,tr('Witryna projektu (po publikacji)','Project website (once published)'))+link(facts.links.license,'GPL v3')+link(facts.links.author,tr('Witryna autora','Author website'))+link(facts.links.coffee,'Buy me a coffee')+'</div>');
 const stateEl=$('#about-update-state'),linkEl=$('#about-update-link'),button=$('#about-check');
 const render=result=>{
  if(!stateEl.isConnected)return;
  linkEl.replaceChildren();
  const statusText={update_available:tr('Dostępne nowsze wydanie: ','Newer release available: '),up_to_date:tr('Brak nowszego wydania w tym kanale. Najnowsze: ','No newer release in this channel. Latest: '),rate_limited:tr('GitHub ograniczył liczbę zapytań. Spróbuj później.','GitHub rate limited the request. Try again later.'),unavailable:tr('Nie można pobrać wydań. Repozytorium może być prywatne lub połączenie niedostępne.','Releases unavailable. The repository may be private or the connection unavailable.'),no_release:tr('Brak dostępnych publicznych wydań w tym kanale.','No eligible public releases in this channel.')};
  stateEl.textContent=(statusText[result.state]||statusText.unavailable)+(result.latest||'')+(result.checkedAt?' · '+new Date(result.checkedAt).toLocaleString(lang()==='pl'?'pl-PL':'en-US'):'');
  if(result.state==='update_available'&&typeof result.url==='string'&&result.url.startsWith('https://github.com/spdpcbuild-dev/spdnote/releases/tag/')){const a=document.createElement('a');a.href=result.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=tr('Co nowego','What is new');linkEl.append(a)}
 };
 if(facts.update)render(facts.update);
 button.onclick=async()=>{button.disabled=true;stateEl.textContent=tr('Sprawdzanie…','Checking…');linkEl.replaceChildren();try{render(await api('/about/updates','POST',{}))}catch(e){if(stateEl.isConnected)stateEl.textContent=msg(e)}finally{button.disabled=false}};
 $('#about-copy').onclick=async()=>{const value='SPDnote\n'+rows.map(([k,v])=>k+': '+v).join('\n');let copied=false;try{await navigator.clipboard.writeText(value);copied=true}catch{const area=document.createElement('textarea');area.value=value;$('#modal-body').append(area);area.select();copied=document.execCommand('copy');area.remove()}status(copied?tr('Informacje skopiowane','Information copied'):tr('Kopiowanie niedostępne','Copy unavailable'),!copied)};
}
async function preferenceDialog(key){
 if(!await flush())return;
 const locale=key==='locale',title=locale?tr('Język','Language'):tr('Motyw','Theme');
 const choices=locale?[['pl',tr('Polski','Polish')],['en',tr('Angielski','English')]]:[['dark',tr('Ciemny','Dark')],['light',tr('Jasny','Light')]];
 choices.sort((a,b)=>a[1].localeCompare(b[1],lang()==='pl'?'pl-PL':'en-US'));
 const options=choices.map(([value,label])=>'<option value="'+value+'" '+(state.user[key]===value?'selected':'')+'>'+escape(label)+'</option>').join('');
 modal(title,form('<label class="field">'+title+'<select name="'+key+'">'+options+'</select></label>',tr('Zapisz','Save')),async v=>{
  if(!await flush())return;
  const settings={theme:state.user.theme,locale:state.user.locale,[key]:v[key]};
  const r=await api('/me','PATCH',settings);state.user=r.user;root.dataset.theme=state.user.theme;
  preferredLocale=state.user.locale;try{localStorage.setItem('spdnote-locale',preferredLocale)}catch{}
  closeModal();renderUserMenu();applyStaticLanguage();renderNav();renderPage();
  status(tr('Ustawienia zapisane','Settings saved'));
  $('#app .header-preferences [data-action="'+(locale?'language':'theme')+'"]').focus();
 });
}
async function action(a,kind='note'){
 switch(a){
 case 'knowledge-tags':if(state.page)await knowledge.openTags();break;
 case 'knowledge-links':if(state.page)await knowledge.openLinks();break;
 case 'knowledge-tasks':await knowledge.openTasks();break;
 case 'knowledge-capture':await knowledge.quickCapture();break;
 case 'knowledge-ocr':if(state.page)await knowledge.openOCR();break;
 case 'repeat-checklist':await knowledge.repeatChecklist();break;
 case 'export-page':await portability.openPageExport();break;
 case 'export-book':await portability.openBookExport();break;
 case 'portability':await portability.openPortability();break;
 case 'resolve-conflict':await conflictDialog();break;
 case 'manage-book':managementDialog('notebook');break;
 case 'manage-section':managementDialog('section');break;
 case 'manage-page':managementDialog('page');break;
 case 'new-book':modal(tr("Nowy notes","New notebook"),form(field(tr("Nazwa","Name"),'title')+colourPicker(),tr("Utwórz","Create")),async v=>{if(!await flush())return;const b=await api('/notebooks','POST',{...v,sectionTitle:tr("Ogólne","General")});closeModal();await loadTree(b.id,b.sectionId,null)});bindColourPicker();break;
 case 'edit-book':{const b=currentBook();if(!b||b.permission!=='owner'||b.locked)return;modal(tr("Właściwości notesu","Notebook properties"),form(field(tr("Nazwa","Name"),'title','text','value="'+escape(b.title)+'"')+colourPicker(b.colour)),async v=>{if(!await flush())return;await api('/notebooks/'+b.id,'PATCH',{...v,revision:b.revision});closeModal();await loadTree(b.id,state.sid,state.pid)});bindColourPicker();break;}
 case 'new-section':nameDialog(tr("Nowa sekcja","New section"),tr("Nazwa","Name"),async title=>{if(!await flush())throw Error('Zapisz zmiany');const s=await api('/notebooks/'+state.bid+'/sections','POST',{title,parentId:currentSection()?.group?currentSection().id:null});await loadTree(state.bid,s.id,null)});break;
 case 'new-page':modal(tr("Nowa strona","New page"),form(field(tr("Tytuł","Title"),'title')+tr("<label class=\"field\">Rodzaj<select name=\"kind\"><option value=\"note\" ","<label class=\"field\">Type<select name=\"kind\"><option value=\"note\" ")+(kind==='note'?'selected':'')+tr(">Notatka</option><option value=\"shopping\" ",">Note</option><option value=\"shopping\" ")+(kind==='shopping'?'selected':'')+tr(">Lista zakupów</option><option value=\"test\" ",">Shopping list</option><option value=\"test\" ")+(kind==='test'?'selected':'')+tr(">Checklista testowa</option><option value=\"check\" ",">Test checklist</option><option value=\"check\" ")+(kind==='check'?'selected':'')+tr(">Lista zadań</option></select></label>",">Task list</option></select></label>"),tr("Utwórz","Create")),async v=>{await createPage(v.title,v.kind);closeModal()});break;
 case 'favourites':case 'recent':if(await flush())listDialog(a==='favourites'?tr("Ulubione","Favourites"):tr("Ostatnie","Recent"),(await api('/'+a)).items);break;
 case 'search':modal(tr("Wyszukaj","Search"),form(field(tr("Szukana fraza","Query"),'q'),tr("Szukaj","Search")),async v=>{await doSearch(v.q)});break;
 case 'modal-close':closeModal();break;
 case 'drawer-left':case 'drawer-right':app.dataset.drawer=a.split('-')[1];break;
 case 'drawer-close':delete app.dataset.drawer;break;
 case 'focus':{const v=app.dataset.left==='hidden'?'shown':'hidden';app.dataset.left=app.dataset.right=v;const button=$('[data-action=focus]');button.setAttribute('aria-pressed',String(v==='hidden'));button.title=v==='hidden'?tr('Przywróć widok','Restore view'):tr('Maksymalizuj edytor','Maximize editor');break}
 case 'share':await sharedDialog();break;
 case 'unlock':modal(tr("Odblokuj notes","Unlock notebook"),form(field('PIN','pin','password','inputmode="numeric" minlength="4" maxlength="6"'),tr("Odblokuj","Unlock")),async v=>{await api('/notebooks/'+state.bid+'/unlock','POST',v);closeModal();await loadTree()});break;
 case 'favourite':if(state.page){await api('/pages/'+state.pid+'/preferences','PATCH',{favourite:!state.page.favourite,pinned:state.page.pinned});state.page.favourite=!state.page.favourite;$('[data-action=favourite]').style.color=state.page.favourite?'#F3BD70':'var(--muted)';await refreshTreeOnly()}break;
 case 'delete-page':if(state.page&&await flush()&&confirm(tr("Przenieść stronę do kosza?","Move page to trash?"))){await api('/pages/'+state.pid,'DELETE');await loadTree(state.bid,state.sid,null)}break;
 case 'checklist':if(state.page&&writable()){if(state.page.kind==='note'){state.page.kind='check';markDirty();renderTasks()}$('#task-form input')?.focus()}break;
 case 'draw':if(writable())drawDialog();break;
 case 'free-block':if(writable()){const block=document.createElement('div');block.className='freeform-block';block.dataset.block='freeform';block.dataset.width='480';block.dataset.height='120';block.style.width='480px';block.style.minHeight='120px';block.append(document.createElement('br'));insertNode(block)}break;
 case 'table':selectionForBody();document.execCommand('insertHTML',false,tr("<table><tbody><tr><th>Nazwa</th><th>Wartość</th></tr><tr><td> </td><td> </td></tr></tbody></table><p><br></p>","<table><tbody><tr><th>Name</th><th>Value</th></tr><tr><td> </td><td> </td></tr></tbody></table><p><br></p>"));markDirty();break;
 case 'link':{const href=prompt('Adres https://');if(href&&/^(https?:\/\/|mailto:)/i.test(href)){document.execCommand('createLink',false,href);markDirty()}break}
 case 'attach':$('#file').click();break;
 case 'trash':await trashDialog();break;
 case 'trash-policy':await trashPolicyDialog();break;
 case 'about':await aboutDialog();break;
 case 'history':{if(!await flush())return;const v=await api('/pages/'+state.pid+'/versions');modal(tr("Historia wersji","Version history"),v.versions.map(x=>tr("<div class=\"member\"><span>Wersja ","<div class=\"member\"><span>Version ")+x.revision+' · '+escape(x.author)+'<br>'+escape(new Date(x.created).toLocaleString())+'</span>'+(writable()?'<button data-version="'+x.revision+tr("\">Przywróć</button>","\">Restore</button>"):'')+'</div>').join(''));break}
 case 'templates':await templatesDialog();break;
 case 'save-template':nameDialog(tr("Zapisz jako szablon","Save as template"),tr("Nazwa","Name"),async name=>{if(await flush())await api('/templates','POST',{name,pageId:state.pid});status(tr("Szablon zapisany","Template saved"))});break;
 case 'language':await preferenceDialog('locale');break;
 case 'theme':await preferenceDialog('theme');break;
 case 'settings':modal(tr('Ustawienia','Settings'),'<div class="manage-grid">'+(currentBook()?.permission==='owner'?'<button type="button" data-action="pin-settings">'+icon('lock')+tr('PIN notesu','Notebook PIN')+'</button>':'')+'<button type="button" data-action="trash-policy">'+icon('trash-2')+tr('Automatyczne opróżnianie kosza','Automatic trash emptying')+'</button><button type="button" data-action="about">'+icon('info')+tr('O SPDnote','About SPDnote')+'</button></div>');break;
 case 'invite':if(state.user.admin)inviteDialog();break;
 case 'accounts':await accountsDialog();break;
 case 'profile':profileDialog();break;
 case 'keys':{const v=await api('/api-keys');modal(tr("Klucze API","API keys"),v.keys.map(k=>'<div class="member"><span>'+escape(k.label)+' · '+escape(k.prefix)+'…</span><button data-key-rotate="'+k.id+tr("\">Wymień</button><button data-key-delete=\"","\">Rotate</button><button data-key-delete=\"")+k.id+tr("\">Usuń</button></div>","\">Delete</button></div>")).join('')+form(field(tr("Nazwa klucza","Key name"),'label')+['summary:read','notes:read','tasks:read','status:read'].map(s=>'<label class="field"><span><input type="checkbox" name="scopes" value="'+s+'" checked> '+s+'</span></label>').join(''),tr("Utwórz","Create")),async(v,f)=>{const k=await api('/api-keys','POST',{label:v.label,scopes:new FormData(f).getAll('scopes')});modal(tr("Klucz – skopiuj teraz","Key — copy now"),'<input readonly value="'+escape(k.key)+'" style="width:100%">')});break}
 case 'pin-settings':{const b=currentBook();modal(tr("PIN notesu","Notebook PIN"),form((b.protected?field(tr("Obecny PIN","Current PIN"),'currentPin','password'):'')+tr("<label class=\"field\">Nowy PIN (puste = usuń)<input name=\"pin\" type=\"password\" maxlength=\"6\" inputmode=\"numeric\"></label><label class=\"field\">Minuty bezczynności<select name=\"minutes\"><option>1</option><option selected>5</option><option>10</option><option>15</option><option>30</option></select></label>","<label class=\"field\">New PIN (blank = remove)<input name=\"pin\" type=\"password\" maxlength=\"6\" inputmode=\"numeric\"></label><label class=\"field\">Idle minutes<select name=\"minutes\"><option>1</option><option selected>5</option><option>10</option><option>15</option><option>30</option></select></label>")),async v=>{if(!await flush())return;await api('/notebooks/'+state.bid+'/pin','PUT',v);closeModal();await loadTree()});break}
 case 'logout':if(await flush()){await api('/logout','POST');await sync.purge();location.href='/'}break;
 }
}
root.addEventListener('input',e=>{if(e.target.id==='title'||e.target.id==='body'||e.target.closest?.('#body [contenteditable=true]'))markDirty()});
root.addEventListener('mousedown',e=>{if(e.target.closest('[data-cmd]'))e.preventDefault()});
root.addEventListener('change',e=>{if(e.target.matches('[data-task]')){state.page.tasks[+e.target.dataset.task].done=e.target.checked;markDirty();renderTasks()}if(e.target.matches('[data-result]')){let t=state.page.tasks[+e.target.dataset.result];t.result=e.target.value;markDirty();renderTasks()}});
root.addEventListener('submit',async e=>{if(e.target.id==='modal-form'){e.preventDefault();try{await modalSubmit?.(Object.fromEntries(new FormData(e.target)),e.target)}catch(e){$('#modal-error').textContent=msg(e)}}else if(e.target.id==='task-form'){e.preventDefault();const label=new FormData(e.target).get('label').trim();if(label){state.page.tasks.push({id:crypto.randomUUID?.()||'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>(c==='x'?Math.random()*16|0:8+Math.random()*4|0).toString(16)),label,done:false,result:'pending',quantity:'',unit:'',category:'',note:''});markDirty();renderTasks();$('#task-form input')?.focus()}}});
$('#home-link').addEventListener('click',async e=>{if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button!==0)return;e.preventDefault();try{await goHome()}catch(error){status(msg(error),true)}});
$('#user-menu-toggle').addEventListener('click',e=>{const open=$('#user-menu').hidden;setUserMenu(open);if(open&&e.detail===0)$('#user-menu button')?.focus()});
document.addEventListener('pointerdown',e=>{if(!$('#user-menu').hidden&&!$('#person').contains(e.target))setUserMenu(false)});
document.addEventListener('focusin',e=>{if(!$('#user-menu').hidden&&!$('#person').contains(e.target))setUserMenu(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#user-menu').hidden){e.preventDefault();setUserMenu(false,true)}});
root.addEventListener('click',async e=>{const b=e.target.closest('button,[data-action]');if(!b)return;if(b.closest('#user-menu')&&b.dataset.action)setUserMenu(false);try{
 const d=b.dataset;
 if(d.closeSectionGroup!==undefined){closeSectionGroup(true);return}
 if(d.sectionGroup){const id=d.sectionGroup;sectionGroupOpen=sectionGroupOpen===id?null:id;renderSectionNavigation();$('#tabs').querySelector('[data-section-group="'+CSS.escape(id)+'"]')?.focus();return}
 if(d.book){closeSectionGroup();return await select(d.book,null,null)}if(d.section){closeSectionGroup();return await select(state.bid,d.section,null)}if(d.page)return await select(state.bid,state.sid,d.page);if(d.open){closeModal();return await findPage(d.open)}
 if(d.manage)return await management(d.manageType,d.manage);
 if(d.cmd){if(!writable())return;selectionForBody();if(d.cmd==='formatBlock'&&d.value==='pre'){insertCode();return}document.execCommand(d.cmd,false,d.value||null);markDirty();return}
 if(d.revoke){await api('/notebooks/'+state.bid+'/members','DELETE',{userId:d.revoke});return await sharedDialog()}
 if(d.trashUnlock){modal(tr('Odblokuj notes','Unlock notebook'),form(field('PIN','pin','password','inputmode="numeric" minlength="4" maxlength="6"'),tr('Odblokuj','Unlock')),async v=>{await api('/notebooks/'+d.trashUnlock+'/unlock','POST',v);await action('trash')});return}
 if(d.restore){const [type,id]=d.restore.split(':');await api('/trash/restore','POST',{type,id});closeModal();return await loadTree()}
 if(d.version){if(confirm(tr("Przywrócić wersję? Bieżąca zostanie w historii.","Restore version? Current version will remain in history."))&&await flush()){state.page=await api('/pages/'+state.pid+'/versions/'+d.version,'POST',{revision:state.page.revision});closeModal();renderPage()}return}
 if(d.fileEmbed){const f=state.page?.attachments.find(x=>x.id===d.fileEmbed);if(f)insertNode(attachmentNode({attachmentId:f.id,display:f.mime.startsWith('image/')?'image':f.mime==='application/pdf'?'pdf':'file',width:480,caption:''}));return}
 if(d.inlineEdit){const el=b.closest('[data-attachment-id]');modal(tr('Rozmiar i podpis','Size and caption'),form('<label class="field">'+tr('Szerokość (px)','Width (px)')+'<input name="width" type="number" min="120" max="1200" value="'+el.dataset.width+'" required></label><label class="field">'+tr('Podpis','Caption')+'<input name="caption" maxlength="500" value="'+escape(el.dataset.caption)+'"></label>'),async v=>{el.dataset.width=String(Number(v.width));el.dataset.caption=v.caption;el.style.width=v.width+'px';el.querySelector('figcaption').textContent=v.caption;markDirty();closeModal()});return}
 if(d.inlineRemove){b.closest('[data-attachment-id]').remove();markDirty();return}
 if(d.fileDelete){if(confirm(tr('Usunąć załącznik ze strony?','Delete attachment from page?'))){for(const x of $('#body').querySelectorAll('[data-attachment-id]'))if(x.dataset.attachmentId===d.fileDelete)x.remove();markDirty();if(!await flush())return;state.page=await api('/attachments/'+d.fileDelete,'DELETE',{revision:state.page.revision});renderFiles()}return}
 if(d.keyDelete){await api('/api-keys/'+d.keyDelete,'DELETE');return await action('keys')}
 if(d.keyRotate){const v=await api('/api-keys/'+d.keyRotate+'/rotate','POST',{});return modal(tr("Nowy klucz – skopiuj teraz","New key — copy now"),'<input readonly value="'+escape(v.key)+'" style="width:100%">')}
 if(d.template){if(!currentSection()||!bookWritable())return;modal(tr("Nowa strona z szablonu","New page from template"),form(field(tr("Tytuł","Title"),'title','text','value="'+escape(d.templateTitle)+'"'),tr("Utwórz","Create")),async v=>{await createPage(v.title,'note',d.template);closeModal()});return}
 if(d.accountReset){resetAccountDialog(d.accountReset);return}
 if(d.accountRole){accountRoleDialog(d.accountRole);return}
 if(d.accountDelete){deleteAccountDialog(d.accountDelete);return}
 if(d.accountId){const disabled=d.accountDisable==='true';if(disabled&&!confirm(tr("Zablokować konto? Sesje i klucze API zostaną odwołane.","Block account? Sessions and API keys will be revoked.")))return;await api('/admin/users/'+d.accountId,'PATCH',{disabled});await accountsDialog();return}
 if(d.inviteRevoke){if(!confirm(tr("Cofnąć zaproszenie? Link i kod QR przestaną działać.","Revoke invitation? Link and QR code will stop working.")))return;await api('/invites/'+d.inviteRevoke,'DELETE');await accountsDialog();return}
 if(d.taskEdit!==undefined){const i=+d.taskEdit,t=state.page.tasks[i],kind=state.page.kind;modal(tr("Pozycja","Item"),form(tr("<label class=\"field\">Treść<input name=\"label\" required value=\"","<label class=\"field\">Content<input name=\"label\" required value=\"")+escape(t.label)+'"></label>'+(kind==='shopping'?tr("<label class=\"field\">Ilość<input name=\"quantity\" value=\"","<label class=\"field\">Quantity<input name=\"quantity\" value=\"")+escape(t.quantity)+tr("\"></label><label class=\"field\">Jednostka<input name=\"unit\" value=\"","\"></label><label class=\"field\">Unit<input name=\"unit\" value=\"")+escape(t.unit)+tr("\"></label><label class=\"field\">Kategoria<input name=\"category\" value=\"","\"></label><label class=\"field\">Category<input name=\"category\" value=\"")+escape(t.category)+'"></label>':'')+(kind==='test'||kind==='shopping'?tr("<label class=\"field\">Uwagi<input name=\"note\" value=\"","<label class=\"field\">Notes<input name=\"note\" value=\"")+escape(t.note)+'"></label>':'')+tr("<label><input type=\"checkbox\" name=\"remove\"> Usuń pozycję</label>","<label><input type=\"checkbox\" name=\"remove\">Delete item</label>")),async v=>{if(v.remove)state.page.tasks.splice(i,1);else Object.assign(t,v);markDirty();renderTasks();closeModal()});return}
 if(d.action)await action(d.action,d.kind)
 }catch(e){status(msg(e),true);if($('#modal').classList.contains('open'))$('#modal-error').textContent=msg(e)}});
document.addEventListener('pointerdown',e=>{if(sectionGroupOpen&&!e.target.closest('.section-region'))closeSectionGroup()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&sectionGroupOpen){e.preventDefault();closeSectionGroup(true)}});
async function contextMenuFor(target){
 const d=target.dataset;
 if(d.book){if(state.bid!==d.book)await select(d.book,null,null);if(state.bid===d.book&&!currentBook()?.locked&&currentBook()?.permission==='owner')managementDialog('notebook');return}
 if(d.section||d.sectionGroup){const id=d.section||d.sectionGroup;if(state.sid!==id)await select(state.bid,id,null);if(state.sid===id&&bookWritable())managementDialog('section');return}
 if(d.page){if(state.pid!==d.page)await select(state.bid,state.sid,d.page);if(state.pid===d.page&&state.page)managementDialog('page')}
}
root.addEventListener('contextmenu',e=>{const target=e.target.closest('button[data-book],button[data-section],button[data-section-group],button[data-page]');if(!target)return;e.preventDefault();void contextMenuFor(target).catch(error=>status(msg(error),true))});
root.addEventListener('keydown',e=>{if(e.key!=='ContextMenu'&&!(e.shiftKey&&e.key==='F10'))return;const target=e.target.closest('button[data-book],button[data-section],button[data-section-group],button[data-page]');if(!target)return;e.preventDefault();void contextMenuFor(target).catch(error=>status(msg(error),true))});
$('#search').addEventListener('keydown',e=>{if(e.key==='Enter')doSearch(e.target.value).catch(e=>status(msg(e),true))});
$('#file').addEventListener('change',e=>{upload([...e.target.files]).catch(e=>status(msg(e),true));e.target.value=''});
$('#body').addEventListener('dblclick',e=>{const el=e.target.closest('.freeform-block');if(!el||!writable())return;modal(tr('Rozmiar bloku','Block size'),form('<label class="field">'+tr('Szerokość (px)','Width (px)')+'<input type="number" name="width" min="120" max="1200" value="'+el.dataset.width+'" required></label><label class="field">'+tr('Wysokość (px)','Height (px)')+'<input type="number" name="height" min="60" max="1200" value="'+el.dataset.height+'" required></label>'),async v=>{el.dataset.width=v.width;el.dataset.height=v.height;el.style.width=v.width+'px';el.style.minHeight=v.height+'px';markDirty();closeModal()})});
$('#body').addEventListener('paste' ,e=>{e.preventDefault();const files=[...e.clipboardData.files];if(files.length){upload(files).catch(e=>status(msg(e),true));return}document.execCommand('insertText',false,e.clipboardData.getData('text/plain'));markDirty()});
$('#document').addEventListener('dragover',e=>e.preventDefault());$('#document').addEventListener('drop',e=>{if(e.dataTransfer.files.length){e.preventDefault();upload([...e.dataTransfer.files]).catch(e=>status(msg(e),true))}});
window.addEventListener('beforeunload',e=>{if(state.dirty){e.preventDefault();e.returnValue=''}});
let polling=false,lastAuthorized=Date.now(),lastTouch=0;
window.addEventListener('pageshow',e=>{if(e.persisted){app.hidden=true;closeModal();location.reload()}});
function activity(){if(!state.page?.protected||Date.now()-lastTouch<30000)return;lastTouch=Date.now();const pid=state.pid;api('/notebooks/'+state.bid+'/touch','POST',{}).then(()=>{if(state.pid===pid&&state.page){lastAuthorized=Date.now();state.page.pinExpires=Date.now()+(currentBook()?.pinMinutes||5)*60000}}).catch(e=>{if([403,404,423].includes(e.status))void clearRevoked(pid,msg(e))})}
root.addEventListener('input',activity);root.addEventListener('pointerdown',activity);
setInterval(()=>{const p=state.page;if(!p)return;if((p.protected||p.shared||currentBook()?.shared)&&(Date.now()-lastAuthorized>15000||p.pinExpires&&Date.now()>p.pinExpires))void clearRevoked(state.pid,tr('Ponownie uwierzytelnij dostęp do notesu.','Authenticate notebook access again.'),true)},1000);
setInterval(async()=>{
 if(!state.user||polling)return;polling=true;const pid=state.pid,revision=state.page?.revision;
 try{if(!state.page){const before=currentBook();const books=(await api('/notebooks')).notebooks;state.books=books;const after=currentBook();if(before&&(!after||after.locked&&!before.locked)){closeModal();editorRange=null;renderPage()}renderNav();return}const r=await sync.poll(state.page);if(state.pid!==pid||!state.page)return;lastAuthorized=Date.now();if(r.page)state.page.pinExpires=r.page.pinExpires;
  const names=(r.presence||[]).filter(x=>x.userId!==state.user.id&&x.id!==state.user.id).map(x=>x.name).filter(Boolean);
  $('#presence').textContent=names.length?tr('Obecni: ','Present: ')+names.join(', '):'';
  if(r.page?.permission==='read'&&state.page.permission!=='read'){state.epoch++;state.dirty=false;state.page=r.page;closeModal();$('#resolve-conflict').hidden=true;renderPage();await sync.clear(pid);return}
  if(!state.dirty&&!state.saving&&r.page&&(r.page.revision>state.page.revision||r.page.permission!==state.page.permission)){const changedPermission=r.page.permission!==state.page.permission;state.page=r.page;renderPage();if(changedPermission)await refreshTreeOnly().catch(()=>{})}
 }catch(e){if(e.status===401){await clearRevoked(pid,msg(e));await sync.purge();location.reload()}else if([403,404,423].includes(e.status))await clearRevoked(pid,msg(e));else if(state.page&&(state.page.protected||state.page.shared||currentBook()?.shared)&&(Date.now()-lastAuthorized>15000||state.page.pinExpires&&Date.now()>state.page.pinExpires)){await clearRevoked(pid,tr('Połączenie utracone — ponownie uwierzytelnij dostęp.','Connection lost — authenticate access again.'),true)}}
 finally{polling=false}
},3000);
window.addEventListener('online',()=>{if(state.dirty)void flush()});
const knowledge=createKnowledgeUI({api,modal,closeModal,state,refreshTreeOnly,findPage,flush,markDirty,lang});
const portability=installPortability({api,state,modal,closeModal,flush,refreshTreeOnly,loadTree,lang});
boot();
