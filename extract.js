/* extract.js — local text extraction. Nothing is uploaded: PDF.js, Mammoth and Tesseract.js run in the browser. */
(function () {
  const RC = (globalThis.RC = globalThis.RC || {});
  let worker = null, onProg = () => {};

  async function ocr(source, label) {
    if (!worker) worker = await Tesseract.createWorker('eng', 1, { logger: (m) => { if (m.status === 'recognizing text') onProg(`OCR ${label}${Math.round(m.progress * 100)}%`); else onProg('Loading OCR engine…'); } });
    const { data } = await worker.recognize(source);
    const low = (data.words || []).filter((w) => w.confidence < 60 && /\w/.test(w.text)).map((w) => w.text);
    return { text: data.text, conf: data.confidence, low };
  }
  const ocrNotes = (conf, low) => {
    const n = [];
    if (conf < 85) n.push(`OCR confidence is ${Math.round(conf)}%; compare the extracted text with the original before downloading.`);
    if (low.length) n.push(`${low.length} word(s) were read with low confidence (e.g. ${low.slice(0, 8).join(', ')}).`);
    return n;
  };

  function pageText(items) {
    const rows = [];
    for (const it of items) {
      if (!it.str) continue;
      const x = it.transform[4], y = it.transform[5];
      let r = rows.find((q) => Math.abs(q.y - y) < 3);
      if (!r) rows.push((r = { y, it: [] }));
      r.it.push({ x, w: it.width, s: it.str });
    }
    rows.sort((a, b) => b.y - a.y);
    return rows.map((r) => {
      r.it.sort((a, b) => a.x - b.x);
      let s = '', end = null;
      for (const i of r.it) {
        if (end !== null) { const gap = i.x - end; if (gap > 18) s += '\t'; else if (gap > 1.5 && !/\s$/.test(s) && !/^\s/.test(i.s)) s += ' '; }
        s += i.s; end = i.x + i.w;
      }
      return s.replace(/[ \u00A0]+$/, '');
    }).join('\n');
  }

  async function fromPdf(file, notes) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const out = []; let scanned = 0;
    for (let p = 1; p <= pdf.numPages; p++) {
      onProg(`Reading page ${p}/${pdf.numPages}`);
      const page = await pdf.getPage(p);
      let t = pageText((await page.getTextContent()).items);
      if (t.replace(/\s/g, '').length < 25) {            // no text layer → scanned page → OCR
        const vp = page.getViewport({ scale: 2.5 }); const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
        await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        const r = await ocr(c, `page ${p}/${pdf.numPages}: `); t = r.text; scanned++; notes.push(...ocrNotes(r.conf, r.low).map((x) => `Page ${p}: ${x}`));
      }
      out.push(t);
    }
    if (scanned) notes.unshift(`${scanned} of ${pdf.numPages} page(s) had no text layer and were read with OCR.`);
    return out.join('\n');
  }

  async function fromDocx(file, notes) {
    const res = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
    const doc = new DOMParser().parseFromString(res.value, 'text/html');
    const lines = [];
    doc.body.querySelectorAll('p,li,tr,h1,h2,h3,h4,h5,h6').forEach((el) => {
      if (el.matches('p,h1,h2,h3,h4,h5,h6') && el.closest('li,td,th')) return;
      if (el.tagName === 'TR') { lines.push([...el.children].map((c) => c.textContent.trim()).join('\t')); return; }
      if (el.tagName === 'LI') { const c = el.cloneNode(true); c.querySelectorAll('ul,ol').forEach((n) => n.remove()); lines.push('• ' + c.textContent.trim()); return; }
      lines.push(el.textContent.trim());
    });
    if (doc.querySelector('table')) notes.push('This DOCX uses tables for layout; check that columns were read in the right order.');
    if (res.messages.length) notes.push('Some DOCX content (e.g. text boxes, headers/footers or images) may not have been read: ' + res.messages.slice(0, 2).map((m) => m.message).join('; '));
    return lines.join('\n');
  }

  RC.extract = async function (file, progress) {
    onProg = progress || (() => {});
    const ext = file.name.split('.').pop().toLowerCase(); const notes = [];
    let text;
    if (ext === 'pdf') text = await fromPdf(file, notes);
    else if (ext === 'docx') text = await fromDocx(file, notes);
    else if (['jpg', 'jpeg', 'png'].includes(ext)) { const r = await ocr(file, ''); text = r.text; notes.push('Image resume read with OCR.', ...ocrNotes(r.conf, r.low)); }
    else throw new Error('Unsupported file type: .' + ext + ' (use PDF, DOCX, JPG or PNG)');
    return { text: text.replace(/\u00A0/g, ' ').replace(/[ ]+\n/g, '\n'), notes };
  };
  RC.stopOcr = async () => { if (worker) { await worker.terminate(); worker = null; } };
})();
