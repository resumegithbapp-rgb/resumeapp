/* pdf-builder.js — PDF output. The generated DOCX is rendered with docx-preview (same layout as the DOCX),
   each page is captured as an image so the layout is identical everywhere, and an invisible text layer
   is laid over it so the PDF stays searchable / copyable / ATS-readable. */
(function () {
  const RC = (globalThis.RC = globalThis.RC || {});

  RC.buildPdf = async function (docxBlob) {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-20000px;top:0;width:900px;background:#fff';
    document.body.appendChild(host);
    try {
      await docx.renderAsync(docxBlob, host, null, { className: 'docx', inWrapper: false, breakPages: true });
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const pages = [...host.querySelectorAll('section.docx')];
      if (!pages.length) throw new Error('Could not render pages for PDF');
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ unit: 'pt', format: 'letter', compress: true });
      for (let i = 0; i < pages.length; i++) {
        if (i) pdf.addPage();
        const pg = pages[i];
        const canvas = await html2canvas(pg, { scale: 2, backgroundColor: '#ffffff', useCORS: false });
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.93), 'JPEG', 0, 0, 612, 792);
        const box = pg.getBoundingClientRect(), k = 612 / box.width;
        const walker = document.createTreeWalker(pg, NodeFilter.SHOW_TEXT);
        for (let n; (n = walker.nextNode());) {
          const re = /\S+/g; let m;
          while ((m = re.exec(n.nodeValue))) {
            const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
            const b = r.getBoundingClientRect(); if (!b.width) continue;
            try { pdf.setFontSize(Math.max(4, b.height * k * 0.8)); pdf.text(m[0].replace(/[^\x20-\xFF]/g, '?'), (b.left - box.left) * k, (b.bottom - box.top) * k - b.height * k * 0.22, { renderingMode: 'invisible' }); } catch (e) { /* text layer is best-effort */ }
          }
        }
      }
      return pdf.output('blob');
    } finally { host.remove(); }
  };
})();
