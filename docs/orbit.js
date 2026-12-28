'use strict';

const repository = 'https://github.com/TunilaApp/Tunila-Releases';
const api = 'https://api.github.com/repos/TunilaApp/Tunila-Releases/releases';
let androidBaseline = 'v0.8.60';
let windowsBaseline = 'v0.7.46-beta.1';
const rows = [...document.querySelectorAll('.build')];
const filters = document.querySelector('.filters');
filters.hidden = false;
filters.addEventListener('click', event => {
  const button = event.target.closest('button[data-filter]');
  if (!button) return;
  for (const choice of filters.querySelectorAll('button')) {
    choice.setAttribute('aria-pressed',String(choice === button));
  }
  for (const group of document.querySelectorAll('[data-platform]')) group.hidden = button.dataset.filter !== 'all' && group.dataset.platform !== button.dataset.filter;
  for (const row of rows) row.hidden = button.dataset.filter !== 'all' && row.dataset.os !== button.dataset.filter;
});

const notice = document.querySelector('#notice');
for (const row of rows) {
  const button = row.querySelector('.copy');
  button.addEventListener('click', async () => {
    const code = row.querySelector('code');
    try {
      await navigator.clipboard.writeText(code.textContent);
      notice.textContent = 'هش فایل '+row.querySelector('h3').textContent+' کپی شد.';
      button.lastChild.textContent = 'کپی شد';
      clearTimeout(button.restore);
      button.restore = setTimeout(() => {button.lastChild.textContent='کپی هش';},2000);
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = getSelection();
      selection.removeAllRanges(); selection.addRange(range);
      notice.textContent = 'هش انتخاب شد. از گزینهٔ کپی دستگاه استفاده کن.';
    }
  });
}

function matches(release, filename) {
  const link = repository+'/releases/download/'+release.tag_name+'/'+filename;
  return release.assets.find(asset => asset.state === 'uploaded' && asset.name === filename &&
    asset.browser_download_url === link && Number.isSafeInteger(asset.size) && asset.size > 0 &&
    /^sha256:[0-9a-f]{64}$/.test(asset.digest));
}
// The mirror and the versioned release have separate GitHub counters.
let mirror, mirrorAt = 0, mirrorRequest;
async function readMirror() {
  if (mirrorRequest) return mirrorRequest;
  if (mirror && Date.now() - mirrorAt < 14500) return;
  mirrorRequest = (async () => {
    try {
      const response = await fetch('https://api.github.com/repos/TunilaApp/Tunila-Releases/releases/tags/last', {cache:'no-cache',signal:AbortSignal.timeout(5500)});
      if (!response.ok) return;
      const data = await response.json();
      if (data.tag_name !== 'last' || data.draft || !Array.isArray(data.assets)) return;
      mirror = data;
      mirrorAt = Date.now();
    } catch { /* The direct links do not require the API. */ }
  })();
  try { await mirrorRequest; } finally { mirrorRequest = null; }
}
function mirrored(row, asset) {
  if (!mirror) return null;
  const name = row.querySelector('.get').href.split('/').pop();
  const copy = matches(mirror, name);
  return copy && copy.digest === asset.digest && copy.size === asset.size && copy.label === row.dataset.tag ? copy : null;
}
function showCount(row, asset) {
  const copy = mirrored(row, asset);
  if (copy) row.querySelector('.proof').hidden = false;
  if (mirror && !copy) {
    row.querySelector('.proof').hidden = true;
    row.querySelector('.count').textContent = '—';
    return;
  }
  if (copy && Number.isSafeInteger(copy.download_count) && copy.download_count >= 0 && Number.isSafeInteger(asset.download_count)) {
    asset = {...asset, download_count:asset.download_count+copy.download_count};
  }
  if (Number.isSafeInteger(asset.download_count) && asset.download_count >= 0) {
    const count = row.querySelector('.count');
    count.textContent = new Intl.NumberFormat('fa-IR').format(asset.download_count);
    count.removeAttribute('aria-label');
  }
}
function fillRow(row, asset) {
  row.dataset.file = asset.name;
  // Keep the shareable URL stable. Show verification data with its exact build.
  const tag = new URL(asset.browser_download_url).pathname.split('/').at(-2);
  row.dataset.tag = tag;
  const proof = row.querySelector('.proof');
  proof.hidden = !mirrored(row, asset);
  const caption = proof.querySelector('code').previousElementSibling;
  caption.textContent = 'SHA-256 · ' + tag;
  row.querySelector('.size').textContent = (asset.size/1048576).toFixed(1)+' MiB';
  showCount(row, asset);
  const hash = asset.digest.slice(7);
  row.querySelector('code').textContent = hash;
  row.querySelector('.vt').href = 'https://www.virustotal.com/gui/file/'+hash;
}
function isCurrentOrNewer(tag) {
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) return false;
  const a = tag.slice(1).split('.').map(Number);
  const b = androidBaseline.slice(1).split('.').map(Number);
  for(let i=0;i<a.length;i++) if(a[i]!==b[i]) return a[i]>b[i];
  return true;
}
async function fetchRelease(endpoint) {
  const response = await fetch(api+'/'+endpoint,{signal:AbortSignal.timeout(6000)});
  if(!response.ok) throw new Error('release unavailable');
  const release = await response.json();
  if(release.draft || !Array.isArray(release.assets)) throw new Error('incomplete release');
  return release;
}
async function androidFiles() {
  // Older builds or incomplete releases must never downgrade the static links.
  let [release] = await Promise.all([fetchRelease('latest'),readMirror()]);
  if(release.prerelease || !isCurrentOrNewer(release.tag_name)) release = await fetchRelease('tags/'+androidBaseline);
  if(release.prerelease || !isCurrentOrNewer(release.tag_name)) return;
  const version = release.tag_name.slice(1);
  const list = rows.filter(row=>row.dataset.os==='android');
  const assets = list.map(row=>matches(release,'Tunila-'+version+'-android-'+row.dataset.kind+'.apk'));
  const checks = matches(release,'Tunila-'+version+'-SHA256SUMS.txt');
  if(assets.some(asset=>!asset) || !checks) return;
  list.forEach((row,i)=>fillRow(row,assets[i]));
  document.querySelector('#checksum-list').href=checks.browser_download_url;
  document.querySelector('#checksum-list').hidden=false;
  const xray=matches(release,'Tunila-'+version+'-Xray-source.zip');
  if (xray) {document.querySelector('#xray-source').href=xray.browser_download_url;document.querySelector('#xray-source').hidden=false;}
  androidBaseline=release.tag_name;
  document.querySelector('#hero-size').textContent=list[0].querySelector('.size').textContent;
  for(const label of document.querySelectorAll('.android-version')) label.textContent=release.tag_name;

}
async function windowsFile() {
  const row = rows.find(item=>item.dataset.kind==='windows');
  let recent=[];
  try {
    const response=await fetch(api+'?per_page=30',{signal:AbortSignal.timeout(6000)});
    if(response.ok) recent=await response.json();
  } catch { /* The known Windows release has its own endpoint. */ }
  const rank=tag=>{
    const parts=/^v(\d{1,4})\.(\d{1,4})\.(\d{1,4})(?:-beta\.(\d{1,3}))?$/.exec(tag);
    return parts ? ((+parts[1]*10000 + +parts[2])*10000 + +parts[3])*1001+(parts[4]?+parts[4]:1000) : -1;
  };
  const candidates=Array.isArray(recent)?recent.filter(r=>!r.draft && Array.isArray(r.assets) && rank(r.tag_name)>=rank(windowsBaseline)).sort((a,b)=>rank(b.tag_name)-rank(a.tag_name)):[];
  if(!candidates.some(r=>r.tag_name===windowsBaseline)) { try { candidates.push(await fetchRelease('tags/'+windowsBaseline)); } catch {} }
  for(const release of candidates) {
    const version=release.tag_name.slice(1);
    const asset=matches(release,'Tunila-Setup-'+version+'-win-x64.exe');
    if(!asset) continue;
    await readMirror();
    fillRow(row,asset);
    windowsBaseline=release.tag_name;
    document.querySelector('#pc-size').textContent=row.querySelector('.size').textContent;
    const beta=release.prerelease || version.includes('-beta');
    document.querySelector('#win-beta').hidden=!beta;
    document.querySelector('#pc-beta').hidden=!beta;
    document.querySelector('#windows-label').textContent=release.prerelease||version.includes('-beta')?'ویندوز بتا':'ویندوز';
    document.querySelector('#windows-version').textContent=release.tag_name;
    document.querySelector('#windows-release').href=repository+'/releases/tag/'+release.tag_name;
    break;
  }
}
// Each platform keeps its verified direct links when GitHub is unavailable.
Promise.allSettled([androidFiles(),windowsFile()]);

// Re-read only release metadata. A click, including a cancelled download,
// never increments a counter in this page.
const lastCheck = new Map();
async function refreshCounts(tag, minInterval) {
  const now = Date.now();
  if (document.hidden || now - (lastCheck.get(tag) || 0) < minInterval) return;
  lastCheck.set(tag, now);
  try {
    const [release] = await Promise.all([fetchRelease('tags/' + encodeURIComponent(tag) + '?stats=' + Math.floor(now / 15000)),readMirror()]);
    for (const row of rows) {
      if (row.dataset.tag!==tag) continue;
      const asset = matches(release,row.dataset.file);
      if (asset) showCount(row, asset);
    }
  } catch { /* Keep the last count when offline or rate limited. */ }
}
function downloadTag(link) {
  return link.closest('.build')?.dataset.tag || (link.id==='pc-download'?windowsBaseline:androidBaseline);
}
const pending = new Map();
document.addEventListener('click', event => {
  const link = event.target.closest('a.get, #main-download, #pc-download');
  if (!link) return;
  const tag = downloadTag(link);
  for (const timer of pending.get(tag) || []) clearTimeout(timer);
  pending.set(tag, [5000, 65000, 180000].map(delay =>
    setTimeout(() => refreshCounts(tag, 15000), delay)));
});
function refreshVisible() {
  const tags = new Set(rows.filter(row => !row.hidden).map(row => downloadTag(row.querySelector('.get'))));
  for (const tag of tags) refreshCounts(tag, 60000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshVisible(); });
window.addEventListener('pageshow', event => { if (event.persisted) refreshVisible(); });


const $=s=>document.querySelector(s);
const $$=s=>Array.from(document.querySelectorAll(s));

const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const light=navigator.hardwareConcurrency<=4 || navigator.deviceMemory<=4 || navigator.connection?.saveData;
const animate=(el,frames,duration=390)=>{
 if(el.animate&&!reduced.matches)el.animate(frames,{duration,easing:'cubic-bezier(.2,.8,.2,1)'});
};
const menu=$('#hamburger');
function toggleMenu(open){
 $('header').classList.toggle('open',open);
 menu.setAttribute('aria-expanded',String(open));
}
menu.onclick=()=>toggleMenu(menu.getAttribute('aria-expanded')!=='true');
document.addEventListener('click',e=>{
 if(!menu.contains(e.target))toggleMenu(false);
 if(!e.target.closest('#selector,#servers'))list(false);
 if(e.target.closest('.star-link'))notice.textContent='در گیت‌هاب روی Star بزنید.';
 const trigger=e.target.closest('.get,.cta');
 if(trigger){
   animate(trigger.querySelector('.download'),[{transform:'translateY(-5px)'},{transform:'translateY(4px)'},{transform:'none'}]);
   notice.textContent='درخواست دانلود به گیت‌هاب ارسال شد.';
 }
});
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape')return;
 if($('header').classList.contains('open')){toggleMenu(false);menu.focus()}
 if(!$('#servers').hidden){list(false);$('#selector').focus()}
});
new MutationObserver(()=>{
 notice.classList.add('show');
 clearTimeout(notice.timer);
 notice.timer=setTimeout(()=>notice.classList.remove('show'),2900);
}).observe(notice,{childList:true});
filters.addEventListener('click',e=>{
 const btn=e.target.closest('button');
 if(!btn)return;
 const key=btn.dataset.filter;
 filters.dataset.active=key;
 const icon=btn.querySelector('svg');
 if(key==='all')Array.from(icon.children).forEach((part,i)=>animate(part,[{transform:'translate(0,0)'},{transform:'translate('+(i%2?3:-3)+'px,'+(i>1?3:-3)+'px)'},{transform:'translate(0,0)'}],450+i*45));
 else animate(icon,key==='android'?[{transform:'translateY(0)'},{transform:'translateY(-4px) rotate(-11deg)'},{transform:'translateY(1px) rotate(5deg)'},{transform:'none'}]:[{transform:'perspective(60px) rotateY(-80deg)'},{transform:'perspective(60px) rotateY(14deg)'},{transform:'none'}],580);
 rows.filter(r=>!r.hidden).forEach((r,i)=>animate(r,[{opacity:.35,transform:'translateY(9px)'},{opacity:1,transform:'none'}],240+i*65));
});
const servers=$$('#servers button'),pings=[128,181,96],power=$('#power'),ping=$('#ping bdi');
let selected=0,connected=false,connecting=false,change,scan,turn=0;
function list(show){
 $('#servers').hidden=!show;
 $('#selector').setAttribute('aria-expanded',String(show));
}
const places=$$('.place'),stage=$('#preview'),panel=$('.console');
const standard=[128,181,96];
function renderPings(){
 ping.textContent=pings[selected]+' ms';
 places.forEach((el,i)=>el.querySelector('b').textContent=pings[i]);
}
function cancelScan(){
 clearTimeout(scan);
 stage.classList.remove('testing');
 $('#rescan').removeAttribute('aria-busy');
 renderPings();
}
$('#selector').onclick=()=>list($('#servers').hidden);
function connect(on){
 clearTimeout(change);
 cancelScan();
 connecting=on;
 connected=false;
 power.setAttribute('aria-busy',String(on));
 power.setAttribute('aria-pressed','false');
 power.setAttribute('aria-label',on?'لغو اتصال آزمایشی':'اتصال آزمایشی');
 $('#connection').textContent=on?'در حال اتصال…':'برای اتصال ضربه بزنید';
 stage.dataset.state=on?'wait':'off';
 if(!on)return;
 change=setTimeout(()=>{
   connecting=false;connected=true;
   stage.dataset.state='on';
   power.setAttribute('aria-pressed','true');
   power.setAttribute('aria-busy','false');
   power.setAttribute('aria-label','قطع اتصال آزمایشی');
   $('#connection').textContent='متصل';
   animate(power.querySelector('svg'),[{transform:'scale(.68)'},{transform:'scale(1.16)'},{transform:'scale(1)'}],530);
 },700);
}
power.onclick=()=>connect(!(connected||connecting));
function select(i,automatic=false){
 cancelScan();
 list(false);
 const reconnect=automatic||(selected!==i&&(connected||connecting));
 selected=i;
 places.forEach((el,n)=>el.setAttribute('aria-pressed',String(i===n)));
 stage.dataset.scene=places[i].dataset.country;
 $('#selector strong').replaceChildren(...Array.from(servers[i].childNodes,n=>n.cloneNode(true)));
 renderPings();
 animate($('#selector strong'),[{opacity:.2,transform:'translateX(17px)'},{opacity:1,transform:'none'}]);
 animate(panel,[{transform:'scale(.974)'},{transform:'none'}],500);
 if(reconnect)connect(true);
}
servers.forEach((btn,i)=>btn.onclick=()=>{select(i);$('#selector').focus({preventScroll:true})});
places.forEach((btn,i)=>btn.onclick=()=>select(i));
function test(all,fast){
 cancelScan();
 stage.classList.add('testing');
 $('#rescan').setAttribute('aria-busy','true');
 ping.textContent='…';
 places.forEach((el,i)=>{if(all||i===selected)el.querySelector('b').textContent='…'});
 animate($('#ping svg'),[{transform:'rotate(-35deg)'},{transform:'rotate(25deg)'},{transform:'none'}],640);
 scan=setTimeout(()=>{
   pings.forEach((_,i)=>{if(all||i===selected)pings[i]=standard[i]+[6,-5,12,-7,0][(turn+i)%5]});
   turn++;
   cancelScan();
   if(fast)select(pings.indexOf(Math.min(...pings)),true);
 },640);
}
$('#ping').onclick=()=>test(false,false);
$('#rescan').onclick=()=>test(true,false);
$('#fast').onclick=()=>{
 animate($('#fast svg'),[{transform:'scale(1)'},{transform:'scale(1.45)',color:'#ffdf85'},{transform:'scale(1)'}],500);
 test(true,true);
};
const star=$('.star-link');
star.addEventListener('pointerenter',()=>star.classList.remove('dismissed'));
star.addEventListener('focus',()=>star.classList.remove('dismissed'));
document.addEventListener('keydown',e=>{if(e.key==='Escape')star.classList.add('dismissed')});
const follows=matchMedia('(hover:hover) and (pointer:fine)');
for(const row of rows){
 let frame;
 row.addEventListener('pointermove',e=>{
   if(!follows.matches||light||reduced.matches||frame)return;
   frame=requestAnimationFrame(()=>{
     frame=0;
     const r=row.getBoundingClientRect();
     row.style.setProperty('--px',e.clientX-r.left+'px');
     row.style.setProperty('--py',e.clientY-r.top+'px');
   });
 });
 row.querySelector('.proof').addEventListener('toggle',e=>{
  if(e.target.open)animate(row.querySelector('.safe'),[{transform:'scale(.75)'},{transform:'scale(1.25)'},{transform:'none'}]);
 });
}


const intro=$('.intro'),demo=$('#demo-list'),demoOpen=$('.demo-toggle'),demoBack=$('.demo-close');
function previewMode(show,focus=true) {
  stage.classList.toggle('demonstrating',show);
  demo.hidden=!show;intro.hidden=show;
  demoOpen.setAttribute('aria-expanded',String(show));
  const active=show?demo:intro;
  animate(active,[{opacity:.2,transform:'translateY(10px)'},{opacity:1,transform:'none'}],460);
  if(focus)(show?demoBack:demoOpen).focus({preventScroll:true});
  if(focus)stage.scrollIntoView({block:'start',behavior:reduced.matches?'instant':'smooth'});
}
demoOpen.onclick=()=>previewMode(true);
demoBack.onclick=()=>previewMode(false);
$('nav a[href="#preview"]').onclick=(e)=>{e.preventDefault();previewMode(true)};
for(const a of $$('a[href="#home"]'))a.addEventListener('click',()=>previewMode(false,false));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!demo.hidden&&!e.target.closest('.console'))previewMode(false)});
if(location.hash==='#preview')previewMode(true,false);
for(const details of $$('.faq details'))details.addEventListener('toggle',()=>{
 if(details.open)animate(details.querySelector('p'),[{opacity:.3,transform:'translateY(-4px)'},{opacity:1,transform:'none'}]);
});
const phone=$('.device');
if(!light&&!reduced.matches&&follows.matches){
 let frame=0;
 phone.addEventListener('pointermove',e=>{
 if(frame)return;
 frame=requestAnimationFrame(()=>{
 frame=0;
 const r=phone.getBoundingClientRect();
 phone.style.setProperty('--ry',((e.clientX-r.left)/r.width-.5)*9+'deg');
 phone.style.setProperty('--rx',((e.clientY-r.top)/r.height-.5)*-7+'deg');
 });
 });
 phone.onpointerleave=()=>{cancelAnimationFrame(frame);frame=0;phone.style.removeProperty('--ry');phone.style.removeProperty('--rx')};
}
const scanBox=$('#scan'),copyLink=$('.take-link');
$('.scan-toggle').onclick=()=>scanBox.showModal();
scanBox.addEventListener('click',e=>{
 if(e.target!==scanBox)return;
 const rect=scanBox.getBoundingClientRect();
 if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)scanBox.close();
});
copyLink.onclick=async()=>{
 try{
  await navigator.clipboard.writeText($('#main-download').href);
  copyLink.textContent='لینک کپی شد';
 }catch{copyLink.textContent='لینک بالای دکمه را کپی کنید'}
 clearTimeout(copyLink.timer);
 copyLink.timer=setTimeout(()=>copyLink.textContent='کپی لینک دانلود',2400);
};


const canvas=$('.planet canvas'),ctx=canvas.getContext('2d');
const points=[[105,125],[175,91],[237,111],[311,81],[361,114],[458,106],[538,142]];
const arcs=[[0,1,61],[1,3,52],[3,5,51],[5,6,48],[2,4,62],[4,5,44],[0,2,42],[2,3,32]];
let raf,last=0,visible=true,phase=0;
const inactive=()=>reduced.matches||!visible||document.hidden;
function glow(x,y,r,a){
 const g=ctx.createRadialGradient(x,y,0,x,y,r);
 g.addColorStop(0,'rgba(128,232,255,'+a+')');g.addColorStop(.25,'rgba(30,145,255,'+a*.8+')');g.addColorStop(1,'rgba(18,82,240,0)');
 ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);
}
function draw(){
 ctx.clearRect(0,0,640,214);
 arcs.forEach(([from,to,height],i)=>{
   const [x,y]=points[from],[ex,ey]=points[to];
   const pos=t=>[x+(ex-x)*t,y+(ey-y)*t-4*height*t*(1-t)];
   const line=(a,b,color,w)=>{
     const [px,py]=pos(a),[qx,qy]=pos(b);
     ctx.beginPath();ctx.moveTo(px,py);
     ctx.quadraticCurveTo((px+qx)/2,(py+qy)/2-2*height*(b-a)**2,qx,qy);
     ctx.lineWidth=w;ctx.strokeStyle=color;ctx.stroke();
   };
   line(0,1,'rgba(36,124,255,.16)',1.8);
   line(0,1,i<4?'rgba(98,186,255,.73)':'rgba(142,173,255,.54)',.48);
   const t=(phase/(4+i*.37)+i*.618+.25)%1;
   const [x1,y1]=pos(t),start=Math.max(.00001,t-.16);
   if(t>start){
    const g=ctx.createLinearGradient(...pos(start),x1,y1);
    g.addColorStop(0,'rgba(102,201,255,0)');g.addColorStop(1,'#deffff');
    line(start,t,g,.86);
   }
   glow(x1,y1,6,.95);ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(x1,y1,1,0,7);ctx.fill();
 });
 points.forEach(([x,y],i)=>{
   glow(x,y,14,.94);
   const t=(phase*.5+i*.33+.4)%1;
   ctx.strokeStyle='rgba(125,217,255,'+(1-t)*.8+')';ctx.lineWidth=.6;
   ctx.beginPath();ctx.arc(x,y,3+8*t,0,7);ctx.stroke();
   ctx.beginPath();ctx.arc(x,y,1.92,0,7);ctx.fillStyle='#eefeff';ctx.fill();
 });
}
function tick(t){
 if(inactive()){

  return;
 }
 if(document.documentElement.classList.contains('launch-pending')){raf=requestAnimationFrame(tick);return}
 if(t-last>=1000/(light?18:36)-1){phase+=Math.min(t-last,75)/1000;last=t;draw()}
 raf=requestAnimationFrame(tick);
}
function layout(){
 cancelAnimationFrame(raf);
 const w=Math.round(canvas.clientWidth*Math.min(devicePixelRatio||1,light?1:1.6));
 canvas.width=Math.min(w,2304);canvas.height=Math.round(canvas.width*214/640);
 ctx.setTransform(canvas.width/640,0,0,canvas.height/214,0,0);draw();
 if(!inactive())raf=requestAnimationFrame(tick);
}
new ResizeObserver(layout).observe(canvas);
new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;layout()}).observe(canvas);
document.addEventListener('visibilitychange',layout);
reduced.addEventListener('change',layout);
layout();
