/* docx-builder.js — builds the output DOCX *from the master template file itself*.
   The template package (styles, numbering, theme, page setup, fonts) is kept as-is; only the
   body is replaced, and every paragraph is cloned from the matching paragraph of the template
   (its exact pPr: style, spacing, indents, bullets), so formatting is inherited, not imitated. */
(function () {
  const RC = (globalThis.RC = globalThis.RC || {});
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const FONT = '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>';
  const RIGHT_TAB = '<w:tabs><w:tab w:val="right" w:pos="10890"/></w:tabs>'; // flush-right cell (template uses fixed left tabs that wrap on long text)

  const run = (t, b) => `<w:r><w:rPr>${FONT}${b ? '<w:b/>' : ''}</w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
  const TAB = '<w:r><w:tab/></w:r>';

  RC.buildDocx = async function (model) {
    const zip = await JSZip.loadAsync(RC.TEMPLATE_B64, { base64: true });
    const xml = await zip.file('word/document.xml').async('string');
    const bodyAt = xml.indexOf('<w:body>') + 8;
    const head = xml.slice(0, bodyAt);
    const P = xml.slice(bodyAt).match(/<w:p [\s\S]*?<\/w:p>|<w:p>[\s\S]*?<\/w:p>/g);
    // prototype paragraph indices in the template (see README "Template anatomy")
    const pPrOf = (i) => P[i].match(/<w:pPr>[\s\S]*?<\/w:pPr>/)[0];
    const withRightTab = (ppr) => {
      ppr = ppr.replace(/<w:tabs>[\s\S]*?<\/w:tabs>/, '');
      const at = ppr.search(/<w:spacing|<w:ind|<w:jc|<w:rPr>|<\/w:pPr>/);
      return ppr.slice(0, at) + RIGHT_TAB + ppr.slice(at);
    };
    const mk = (i, runs, rt) => `<w:p>${rt ? withRightTab(pPrOf(i)) : pPrOf(i)}${runs}</w:p>`;
    const row = (i, left, right, bold) => mk(i, run(left, bold) + (right ? TAB + run(right) : ''), !!right);

    const o = [];
    o.push(P[0]);                                                       // hairline spacer above the name
    o.push(mk(1, run(model.name, true)));                               // centred bold name
    o.push(P[2], P[3]);
    // the template draws its rule with a VML line; a paragraph bottom border is the same 1pt rule but renders in every viewer
    o.push(`<w:p><w:pPr><w:pStyle w:val="BodyText"/><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="0" w:color="auto"/></w:pBdr><w:spacing w:before="0" w:line="20" w:lineRule="exact"/><w:ind w:left="110" w:right="120"/><w:rPr>${FONT}<w:sz w:val="2"/></w:rPr></w:pPr></w:p>`);
    o.push(P[5]);
    let emailDone = false; const parts = [];
    model.contact.forEach((c, i) => {
      const sep = i ? run(' • ') : '';
      if (!emailDone && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)) { emailDone = true; parts.push(sep + `<w:hyperlink r:id="rId11">${run(c)}</w:hyperlink>`); } else parts.push(sep + run(c));
    });
    o.push(mk(6, parts.join('')));
    o.push(P[7]);

    for (const s of model.sections) {
      o.push(mk(8, run(s.title)));                                      // Heading 1, centred, bold
      if (s.kind === 'edu') s.items.forEach((e) => {
        o.push(row(9, e.inst, e.loc, true));
        if (e.deg || e.date) o.push(row(10, e.deg, e.date, false));
        e.extra.forEach((x) => o.push(mk(11, run(x))));
        e.bullets.forEach((b) => o.push(mk(24, run(b))));
        o.push(P[12]);
      });
      else if (s.kind === 'entries') s.items.forEach((e) => {
        const dateOnRow1 = !e.role && !e.loc && e.date;               // single-line entries keep their own date on the same row
        o.push(row(22, e.org || e.role, dateOnRow1 ? e.date : e.loc, true));
        if (!dateOnRow1 && (e.role || e.date)) o.push(row(30, e.role, e.date, true));
        e.extra.forEach((x) => o.push(mk(11, run(x))));
        e.bullets.forEach((b) => o.push(mk(24, run(b))));
        o.push(P[28]);
      });
      else if (s.kind === 'skills') s.items.forEach((k) => o.push(mk(44, (k.label ? run(k.label + ':', true) + run(' ' + k.text) : run(k.text)))));
      else s.items.forEach((x) => o.push(mk(11, run(x))));
      if (s.kind === 'skills' || s.kind === 'plain') o.push(P[28]);
    }

    const sect = P[20].match(/<w:sectPr[\s\S]*?<\/w:sectPr>/)[0];     // page size + margins of the template's first section
    zip.file('word/document.xml', head + o.join('') + sect + '</w:body></w:document>');
    const email = model.contact.find((c) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c));
    const relsPath = 'word/_rels/document.xml.rels';
    zip.file(relsPath, (await zip.file(relsPath).async('string')).replace(/Target="mailto:[^"]*"/, `Target="mailto:${esc(email || 'none@invalid')}"`));
    const core = await zip.file('docProps/core.xml').async('string');
    zip.file('docProps/core.xml', core.replace(/<dc:creator>[\s\S]*?<\/dc:creator>/, '<dc:creator></dc:creator>').replace(/<cp:lastModifiedBy>[\s\S]*?<\/cp:lastModifiedBy>/, '<cp:lastModifiedBy></cp:lastModifiedBy>'));
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  };

  if (typeof module !== 'undefined') module.exports = RC;
})();
