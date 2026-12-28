const REPO='https://github.com/spdpcbuild-dev/spdnote';
const RELEASES='https://api.github.com/repos/spdpcbuild-dev/spdnote/releases?per_page=100';
const links={repository:REPO,documentation:REPO+'#readme',website:'https://spdpcbuild-dev.github.io/spdnote/',author:'https://spdpc.pl',license:'https://www.gnu.org/licenses/gpl-3.0.html',coffee:'https://buymeacoffee.com/spdpc'};
export function versionParts(value){
 if(typeof value!=='string'||value.length>100)return null;
 const match=/^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(value);
 if(!match)return null;const core=match.slice(1,4).map(Number),pre=match[4]?.split('.')||[];
 if(core.some(n=>!Number.isSafeInteger(n))||pre.some(p=>/^\d+$/.test(p)&&(/^0\d/.test(p)||!Number.isSafeInteger(Number(p)))))return null;
 return {core,pre,tag:value};
}
export function compareVersion(a,b){
 for(let i=0;i<3;i++)if(a.core[i]!==b.core[i])return Math.sign(a.core[i]-b.core[i]);
 if(!a.pre.length||!b.pre.length)return Number(!a.pre.length)-Number(!b.pre.length);
 for(let i=0;i<Math.max(a.pre.length,b.pre.length);i++){
  if(i>=a.pre.length)return -1;if(i>=b.pre.length)return 1;
  const x=a.pre[i],y=b.pre[i];if(x===y)continue;const nx=/^\d+$/.test(x),ny=/^\d+$/.test(y);
  if(nx&&ny)return Math.sign(Number(x)-Number(y));if(nx!==ny)return nx?-1:1;
  return x<y?-1:1;
 }return 0;
}
const phase=v=>v.pre.length?(/^(alpha|beta|rc)(?:[0-9]+)?$/i.exec(v.pre[0])?.[1]?.toLowerCase()||'dev'):'stable';
const progression=['dev','alpha','beta','rc','stable'];
export function selectRelease(currentVersion,releases){
 const current=versionParts(currentVersion);if(!current||!Array.isArray(releases))return null;
 const phaseIndex=progression.indexOf(phase(current));
 const eligible=releases.flatMap(r=>{
  if(!r||r.draft!==false||typeof r.prerelease!=='boolean')return [];
  const v=versionParts(r.tag_name);
  if(!v||r.prerelease!==Boolean(v.pre.length)||progression.indexOf(phase(v))<phaseIndex)return [];
  return [{...v,url:REPO+'/releases/tag/'+encodeURIComponent(v.tag)}];
 }).sort((a,b)=>compareVersion(b,a));
 if(!eligible.length)return null;
 const best=eligible[0];return {state:compareVersion(best,current)>0?'update_available':'up_to_date',latest:best.tag,url:best.url,checkedAt:new Date().toISOString()};
}
async function boundedJSON(response){
 if(!response.body)throw Error('missing_body');
 const reader=response.body.getReader(),pieces=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>2*1024*1024)throw Error('release_response_too_large');pieces.push(Buffer.from(value))}return JSON.parse(Buffer.concat(pieces,total).toString('utf8'))}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
}
export function createAbout(version,{releaseFetch=globalThis.fetch}={}){
 let lastSuccess=null,inflight=null;
 const facts=()=>({version,license:'GPL-3.0-only',node:process.version,architecture:process.arch,platform:process.platform,uptimeSeconds:Math.floor(process.uptime()),links:{...links},update:lastSuccess});
 async function check(){
  // Coalesce requests and throttle successful repeat checks; no startup/background Internet activity.
  if(inflight)return inflight;
  if(lastSuccess&&Date.now()-Date.parse(lastSuccess.checkedAt)<60000)return lastSuccess;
  inflight=Promise.resolve().then(async()=>{
   try{
    const response=await releaseFetch(RELEASES,{method:'GET',redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000),headers:{Accept:'application/vnd.github+json','User-Agent':'SPDnote-update-check'}});
    if(response.status===404){await response.body?.cancel().catch(()=>{});return {state:'unavailable'}}
    if([403,429].includes(response.status)){await response.body?.cancel().catch(()=>{});return {state:'rate_limited'}}
    if(!response.ok){await response.body?.cancel().catch(()=>{});return {state:'unavailable'}}
    const releases=await boundedJSON(response),result=selectRelease(version,releases);
    if(!result)return {state:'no_release'};
    lastSuccess=result;return result;
   }catch{return {state:'unavailable'}}
  }).finally(()=>{inflight=null});return inflight;
 }
 return {facts,check};
}
