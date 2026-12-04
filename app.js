/* app.js — UI, queue, editing, preview and downloads. No data is stored: everything lives in memory until the tab is closed. */
(function () {
  const $ = (s) => document.querySelector(s);
  const MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const OK = ['pdf', 'docx', 'jpg', 'jpeg', 'png'];
  const items = []; let selected = null, uid = 0, busy = false;

  const fmt = () => document.querySelector('input[name=fmt]:checked').value;
  const base = (it) => it.file.name.replace(/\.[^.]+$/, '').replace(/[^\w\-. ]+/g, '_') + '_standardised';
  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props || {}); kids.flat().forEach((k) => e.append(k)); return e; };
  const cls = (s) => ({ Queued: 'q', Ready: 'ok', 'Needs review': 'rev', Failed: 'bad' }[s] || 'work');

  function toast(msg) { $('#toast').textContent = msg; }
  function addFiles(list) {
    [...list].forEach((file) => {
      const ext = file.name.split('.').pop().toLowerCase();
      const it = { id: ++uid, file, status: OK.includes(ext) ? 'Queued' : 'Failed', error: OK.includes(ext) ? '' : `Unsupported file type .${ext}`, flags: [], notes: [], text: '', orig: '', docx: null };
      items.push(it);
    });
    render(); pump();
  }
  async function pump() {
    if (busy) return; busy = true;
    for (const it of items) if (it.status === 'Queued') await run(it);
    busy = false; render();
  }
  function set(it, s) { it.status = s; renderList(); }
  async function run(it) {
    try {
      set(it, 'Extracting…');
      const r = await RC.extract(it.file, (m) => set(it, m));
      if (!r.text.trim()) throw new Error('No readable text found in this file.');
      it.text = it.orig = r.text; it.notes = r.notes;
      await remap(it);
    } catch (e) { it.status = 'Failed'; it.error = (e && e.message) || String(e); }
    if (!selected && it.status !== 'Failed') selected = it.id;
    render();
  }
  async function remap(it) {
    set(it, 'Mapping…');
    const m = RC.mapResume(it.text);
    it.model = m.model;
    it.flags = [...it.notes.map((n) => ({ level: 'warn', msg: n })), ...m.flags];
    it.docx = new Blob([await RC.buildDocx(it.model)], { type: MIME });
    it.status = it.flags.some((f) => f.level === 'warn') ? 'Needs review' : 'Ready';
  }
  async function output(it) {
    const f = fmt();
    return f === 'docx' ? { blob: it.docx, name: base(it) + '.docx' } : { blob: await RC.buildPdf(it.docx), name: base(it) + '.pdf' };
  }
  function save(blob, name) {
    const a = el('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  async function downloadOne(it) {
    try { toast(`Preparing ${fmt().toUpperCase()}…`); const o = await output(it); save(o.blob, o.name); toast('Downloaded ' + o.name); } catch (e) { toast('Download failed: ' + e.message); }
  }
  async function downloadZip() {
    const ready = items.filter((i) => i.docx);
    if (!ready.length) return toast('Nothing to download yet.');
    try {
      const zip = new JSZip(); const report = [`Resume conversion report — ${new Date().toISOString()} — output: ${fmt().toUpperCase()}`, ''];
      for (let n = 0; n < ready.length; n++) {
        toast(`Building ${n + 1}/${ready.length}…`);
        const o = await output(ready[n]); zip.file(o.name, o.blob);
        report.push(`${ready[n].file.name} -> ${o.name} [${ready[n].status}]`, ...ready[n].flags.map((f) => `   ${f.level === 'warn' ? 'CHECK' : 'note '}: ${f.msg}`), '');
      }
      items.filter((i) => i.status === 'Failed').forEach((i) => report.push(`${i.file.name} -> FAILED: ${i.error}`));
      zip.file('conversion-report.txt', report.join('\n'));
      save(await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }), 'standardised-resumes.zip'); toast('ZIP downloaded.');
    } catch (e) { toast('ZIP failed: ' + e.message); }
  }

  async function showPreview(it) {
    const box = $('#preview'); box.textContent = '';
    if (!it || !it.docx) return;
    try { await docx.renderAsync(it.docx, box, null, { className: 'docx', inWrapper: true, breakPages: true }); } catch (e) { box.textContent = 'Preview failed: ' + e.message; }
  }

  function renderList() {
    const list = $('#list'); list.textContent = '';
    items.forEach((it) => {
      const card = el('li', { className: 'item' + (it.id === selected ? ' sel' : '') });
      const bar = it.status.startsWith('OCR') ? ' ' + it.status : '';
      card.append(el('div', { className: 'row' }, el('strong', { textContent: it.file.name }), el('span', { className: 'badge ' + cls(it.status), textContent: it.status })));
      if (it.error) card.append(el('p', { className: 'err', textContent: it.error }));
      if (it.flags.length) { const w = it.flags.filter((f) => f.level === 'warn').length; card.append(el('p', { className: 'meta', textContent: `${w} item(s) to check, ${it.flags.length - w} note(s)` })); }
      const btns = el('div', { className: 'row btns' });
      if (it.docx) {
        btns.append(el('button', { textContent: 'Review / edit', onclick: () => { selected = it.id; render(); } }), el('button', { className: 'pri', textContent: 'Download ' + fmt().toUpperCase(), onclick: () => downloadOne(it) }));
      }
      btns.append(el('button', { className: 'ghost', textContent: 'Remove', onclick: () => { items.splice(items.indexOf(it), 1); if (selected === it.id) selected = null; render(); } }));
      card.append(btns); list.append(card);
    });
    $('#zip').disabled = !items.some((i) => i.docx);
    $('#clear').disabled = !items.length;
  }
  async function renderPanel() {
    const it = items.find((i) => i.id === selected);
    $('#panel').hidden = !it || !it.docx;
    if (!it || !it.docx) return;
    $('#pname').textContent = it.file.name;
    $('#edit').value = it.text;
    const fl = $('#flags'); fl.textContent = '';
    if (!it.flags.length) fl.append(el('li', { className: 'note', textContent: 'No issues detected.' }));
    it.flags.forEach((f) => fl.append(el('li', { className: f.level, textContent: (f.level === 'warn' ? 'Check: ' : 'Note: ') + f.msg })));
    await showPreview(it);
  }
  function render() { renderList(); renderPanel(); }

  /* wiring */
  const dz = $('#drop'), inp = $('#file');
  dz.addEventListener('click', () => inp.click());
  dz.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.click(); } });
  inp.addEventListener('change', () => { addFiles(inp.files); inp.value = ''; });
  ['dragenter', 'dragover'].forEach((t) => dz.addEventListener(t, (e) => { e.preventDefault(); dz.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((t) => dz.addEventListener(t, (e) => { e.preventDefault(); dz.classList.remove('over'); }));
  dz.addEventListener('drop', (e) => addFiles(e.dataTransfer.files));
  document.querySelectorAll('input[name=fmt]').forEach((r) => r.addEventListener('change', renderList));
  $('#zip').addEventListener('click', downloadZip);
  $('#clear').addEventListener('click', async () => { items.length = 0; selected = null; await RC.stopOcr(); $('#preview').textContent = ''; render(); toast('All files removed from memory.'); });
  $('#apply').addEventListener('click', async () => {
    const it = items.find((i) => i.id === selected); if (!it) return;
    it.text = $('#edit').value; try { await remap(it); } catch (e) { it.status = 'Failed'; it.error = e.message; } render(); toast('Preview updated from your edits.');
  });
  $('#reset').addEventListener('click', async () => { const it = items.find((i) => i.id === selected); if (!it) return; it.text = it.orig; await remap(it); render(); toast('Restored the originally extracted text.'); });
  render();
})();
