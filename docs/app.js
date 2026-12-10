'use strict';

const repository = 'https://github.com/TunilaApp/Tunila-Releases';
const api = 'https://api.github.com/repos/TunilaApp/Tunila-Releases/releases';
const androidBaseline = 'v0.7.151';
const windowsBaseline = 'v0.7.46-beta.1';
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
function fillRow(row, asset) {
  row.dataset.file = asset.name;
  row.querySelector('.get').href = asset.browser_download_url;
  row.querySelector('.size').textContent = (asset.size/1048576).toFixed(1)+' MiB';
  if (Number.isSafeInteger(asset.download_count) && asset.download_count >= 0) {
    const count = row.querySelector('.count');
    count.textContent = new Intl.NumberFormat('fa-IR').format(asset.download_count);
    count.removeAttribute('aria-label');
  }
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
  let release = await fetchRelease('latest');
  if(release.prerelease || !isCurrentOrNewer(release.tag_name)) release = await fetchRelease('tags/'+androidBaseline);
  if(release.prerelease || !isCurrentOrNewer(release.tag_name)) return;
  const version = release.tag_name.slice(1);
  const list = rows.filter(row=>row.dataset.os==='android');
  const assets = list.map(row=>matches(release,'Tunila-'+version+'-android-'+row.dataset.kind+'.apk'));
  const checks = matches(release,'Tunila-'+version+'-SHA256SUMS.txt');
  if(assets.some(asset=>!asset) || !checks) return;
  list.forEach((row,i)=>fillRow(row,assets[i]));
  document.querySelector('#checksum-list').href=checks.browser_download_url;
  document.querySelector('#main-download').href=assets[0].browser_download_url;
  document.querySelector('#hero-size').textContent=list[0].querySelector('.size').textContent;
  for(const label of document.querySelectorAll('.android-version')) label.textContent=release.tag_name;
  document.querySelector('.release-mark').href=repository+'/releases/tag/'+release.tag_name;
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
  if(!candidates.some(r=>r.tag_name===windowsBaseline)) candidates.push(await fetchRelease('tags/'+windowsBaseline));
  for(const release of candidates) {
    const version=release.tag_name.slice(1);
    const asset=matches(release,'Tunila-Setup-'+version+'-win-x64.exe');
    if(!asset) continue;
    fillRow(row,asset);
    document.querySelector('#windows-label').textContent=release.prerelease||version.includes('-beta')?'ویندوز بتا':'ویندوز';
    document.querySelector('#windows-version').textContent=release.tag_name;
    document.querySelector('#windows-release').href=repository+'/releases/tag/'+release.tag_name;
    break;
  }
}
// Each platform keeps its verified direct links when GitHub is unavailable.
Promise.allSettled([androidFiles(),windowsFile()]);

