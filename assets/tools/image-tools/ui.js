import { FORMATS, targetSize, formatBytes, reductionPercent, outputName, makeZip } from '../lib/image-tools.js';

const $ = (s) => document.querySelector(s);
const entries = []; // {id, file, bitmapW, bitmapH, result:{blob,url,w,h,name}|null, error}
let seq = 0;
let gen = 0;
let notice = ''; // 파일 추가 시의 안내(이미지 아님·열 수 없음)

const settings = () => ({
  fmt: document.querySelector('input[name=fmt]:checked').value,
  quality: Number($('#quality').value),
  maxW: Number($('#maxw').value) || 0,
  maxH: Number($('#maxh').value) || 0
});

async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file); } catch (e) { /* fallback */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { URL.revokeObjectURL(url); }
}

const toBlob = (canvas, mime, q) => new Promise((ok) => canvas.toBlob(ok, mime, q));

async function convert(entry, s) {
  const src = entry.src;
  const w = src.width, h = src.height;
  const { width, height } = targetSize(w, h, s.maxW, s.maxH);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (s.fmt === 'jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height); }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, width, height);
  const mime = FORMATS[s.fmt].mime;
  const blob = await toBlob(canvas, mime, s.quality);
  if (!blob) throw new Error('이미지를 변환하지 못했어요.');
  return { blob, w: width, h: height, fallback: blob.type !== mime };
}

async function processAll() {
  const my = ++gen;
  const s = settings();
  let fallbackMsg = '';
  for (const e of entries) {
    if (my !== gen) return;
    try {
      const r = await convert(e, s);
      if (my !== gen) return;
      if (e.result) URL.revokeObjectURL(e.result.url);
      const used = new Set(entries.filter((x) => x !== e && x.result).map((x) => x.result.name));
      e.result = { ...r, url: URL.createObjectURL(r.blob), name: outputName(e.file.name, s.fmt, used) };
      e.error = '';
      if (r.fallback) fallbackMsg = `이 브라우저는 ${FORMATS[s.fmt].label} 저장을 지원하지 않아 PNG로 저장됩니다. JPEG를 선택해 보세요.`;
    } catch (err) {
      e.result = null;
      e.error = String(err.message || err);
    }
  }
  $('#err').textContent = fallbackMsg || notice;
  render();
}

let timer;
const schedule = () => { clearTimeout(timer); timer = setTimeout(processAll, 120); };

function render() {
  $('#out').hidden = entries.length === 0;
  const list = $('#items');
  list.innerHTML = '';
  let orig = 0, out = 0, done = 0;
  for (const e of entries) {
    const li = document.createElement('li');
    li.className = 'item';
    li.dataset.id = String(e.id);
    const r = e.result;
    orig += e.file.size;
    if (r) { out += r.blob.size; done++; }
    const cut = r ? reductionPercent(e.file.size, r.blob.size) : 0;
    li.innerHTML = `<img alt="${r ? '변환 결과 미리보기' : '미리보기 없음'}" ${r ? `src="${r.url}"` : ''}>
      <div class="meta"><b></b>
        <span>원본 ${formatBytes(e.file.size)} · ${e.src.width}×${e.src.height}px</span><br>
        ${r ? `<span data-k="out">결과 ${formatBytes(r.blob.size)} · ${r.w}×${r.h}px</span><br><span class="cut${cut < 0 ? ' neg' : ''}" data-k="cut">${cut >= 0 ? '−' + cut : '+' + Math.abs(cut)}%</span>` : `<span class="err">${e.error || '변환 중…'}</span>`}
      </div>
      <div class="row"><button type="button" class="btn" data-dl ${r ? '' : 'disabled'}>다운로드</button><button type="button" class="btn ghost" data-rm>삭제</button></div>`;
    li.querySelector('b').textContent = e.file.name;
    list.appendChild(li);
  }
  $('#t-count').textContent = String(entries.length);
  $('#t-orig').textContent = formatBytes(orig);
  $('#t-out').textContent = done ? formatBytes(out) : '-';
  const total = done ? reductionPercent(orig, out) : 0;
  $('#t-cut').textContent = done ? `${total >= 0 ? '−' : '+'}${Math.abs(total)}%` : '-';
  $('#zip').hidden = done < 2;
}

function save(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

async function addFiles(files) {
  const imgs = Array.from(files).filter((f) => f.type.startsWith('image/'));
  notice = imgs.length < files.length ? '이미지가 아닌 파일은 제외했어요.' : '';
  $('#err').textContent = notice;
  for (const f of imgs) {
    try {
      const src = await decode(f);
      entries.push({ id: ++seq, file: f, src, result: null, error: '' });
    } catch (e) {
      notice = `${f.name}: 이 브라우저에서 열 수 없는 이미지예요.`;
    }
  }
  render();
  await processAll();
}

$('#pick').addEventListener('click', () => $('#file').click());
$('#file').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
const drop = $('#drop');
for (const ev of ['dragenter', 'dragover']) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); });
for (const ev of ['dragleave', 'drop']) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); });
drop.addEventListener('drop', (e) => { if (e.dataTransfer && e.dataTransfer.files.length) addFiles(e.dataTransfer.files); });
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => e.preventDefault());

$('#opts').addEventListener('input', () => {
  $('#q-val').textContent = Number($('#quality').value).toFixed(2);
  const f = settings().fmt;
  $('#quality').disabled = !FORMATS[f].lossy;
  $('#fmt-hint').textContent = f === 'webp' ? 'WebP: 같은 화질에서 JPEG보다 보통 용량이 작아요.' : f === 'jpeg' ? 'JPEG: 어디서나 열리는 사진용 형식이에요. 투명 배경은 흰색이 됩니다.' : 'PNG: 무손실(품질 슬라이더 무시). 로고·캡처 화면에 적합하지만 사진은 용량이 커질 수 있어요.';
  schedule();
});

$('#items').addEventListener('click', (ev) => {
  const li = ev.target.closest('.item');
  if (!li) return;
  const idx = entries.findIndex((x) => String(x.id) === li.dataset.id);
  if (idx < 0) return;
  if (ev.target.closest('[data-dl]') && entries[idx].result) save(entries[idx].result.blob, entries[idx].result.name);
  if (ev.target.closest('[data-rm]')) {
    if (entries[idx].result) URL.revokeObjectURL(entries[idx].result.url);
    entries.splice(idx, 1);
    render();
  }
});
$('#clear').addEventListener('click', () => {
  for (const e of entries) if (e.result) URL.revokeObjectURL(e.result.url);
  entries.length = 0;
  notice = '';
  $('#err').textContent = '';
  render();
});
$('#zip').addEventListener('click', async () => {
  const files = [];
  for (const e of entries) if (e.result) files.push({ name: e.result.name, data: new Uint8Array(await e.result.blob.arrayBuffer()) });
  save(new Blob([makeZip(files)], { type: 'application/zip' }), 'images-min.zip');
});
render();
