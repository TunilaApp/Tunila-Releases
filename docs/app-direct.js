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

