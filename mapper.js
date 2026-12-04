/* mapper.js — turns raw resume text into a structured model for the template.
   Rule-based and fully local. It only MOVES text (e.g. a date to the right-hand cell);
   it never rewrites or invents wording. Anything it cannot place is flagged. */
(function () {
  const RC = (globalThis.RC = globalThis.RC || {});

  const BUL = /^\s*(?:[•●▪■◦○·∙‣▸►➢➤✓✔*\u2022\u25CF\u25AA\uF0B7\uF0A7\uF076]|[-–—](?=\s))\s*/;
  const MON = '\\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?';
  const D1 = `(?:${MON}\\s*,?\\s*\\d{4}|\\b\\d{1,2}/\\d{4}|\\b(?:19|20)\\d{2}\\b)`;
  const DATE = new RegExp(`(?:\\b(?:Expected|Anticipated)\\s+)?${D1}(?:\\s*(?:–|—|-|to)\\s*(?:${D1}|Present|Current|Ongoing|Till date|\\b\\d{2}\\b))?`, 'i');
  const INST = /(universit|college|institute|school|academy|polytechnic|vidyalaya|campus|iit\b|iim\b|nit\b)/i;
  const ORG = /(universit|college|institute|school|academy|ltd|limited|inc\b|pvt|llp|llc|bank|corp|technolog|solutions|capital|partners|consult)/i;
  const ROLE = /(manager|engineer|analyst|developer|intern\b|lead\b|head\b|officer|associate|consultant|director|executive|president|member|captain|secretary|coordinator)/i;
  const CATS = [
    ['summary', /\b(summary|objective|profile|about me)\b/],
    ['projects', /\bprojects?\b/],
    ['education', /\b(education|academics?|qualifications?|scholastic)\b/],
    ['leadership', /\b(leadership|activities|extra ?curriculars?|co ?curriculars?|responsibilit(y|ies)|volunteer(ing)?|community|social work)\b/],
    ['experience', /\b(experience|employment|internships?|work history|career history|industrial training)\b/],
    ['skills', /\b(skills?|competenc(y|ies)|expertise|proficienc(y|ies)|tools|technologies)\b/],
    ['languages', /^languages?( known| proficiency)?$/],
    ['interests', /\b(interests?|hobbies)\b/],
    ['achievements', /\b(achievements?|awards?|honou?rs?|accomplishments?|certifications?|scholarships?|courses?|publications?|licen[cs]es?|workshops?|training|competitions?)\b/],
    ['personal', /\b(personal (details|information|profile)|declaration|references?)\b/],
  ];
  const TITLES = { education: 'Education', experience: 'Experience', leadership: 'Leadership & Activities', skills: 'Skills & Interests' };

  const titleCase = (t) => (t === t.toUpperCase() ? t.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : t);

  function headingOf(l) {
    if (l.length > 48 || BUL.test(l) || /\t/.test(l) || /:\s*\S/.test(l)) return null;
    const t = l.replace(/[:：\-–—_=*#|\s]+$/g, '').replace(/^[-–—_=*#|\s]+/, '').trim();
    const words = t.split(/\s+/);
    if (!t || words.length > 6 || /\d{3}/.test(t) || /@/.test(t) || ROLE.test(t)) return null;
    const k = t.toLowerCase().replace(/[^a-z& ]/g, ' ').replace(/\s+/g, ' ').trim();
    for (const [key, re] of CATS) if (words.length <= 5 && re.test(k)) return { key, title: titleCase(t) };
    if (words.length <= 4 && /^[A-Z&, ]{3,40}$/.test(t) && !ORG.test(t)) return { key: 'other', title: titleCase(t) };
    return null;
  }

  function splitDate(s) {
    const m = s.match(DATE);
    if (!m) return { rest: s.trim(), date: '' };
    const rest = (s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length))
      .replace(/\(\s*\)/g, '').replace(/[\s,|–—-]+$/, '').replace(/^[\s,|–—-]+/, '').replace(/\s{2,}/g, ' ').trim();
    return { rest, date: m[0].trim() };
  }
  function splitRight(s) {
    const p = s.split(/\t+|\s{3,}|\s\|\s/).map((x) => x.trim()).filter(Boolean);
    return p.length < 2 ? { left: s.trim(), right: '' } : { left: p.slice(0, -1).join(' | '), right: p[p.length - 1] };
  }

  /* ---- entry grouping for Experience / Leadership / Projects style sections ---- */
  function entriesOf(lines) {
    const out = []; let e = null;
    const mk = () => ({ head: [], bullets: [], gap: false });
    for (const raw of lines) {
      const l = raw.trim();
      if (!l) { if (e) e.gap = true; continue; }
      if (BUL.test(l)) { e = e || mk(); e.bullets.push(l.replace(BUL, '')); e.gap = false; continue; }
      if (e && e.bullets.length) {
        const prev = e.bullets[e.bullets.length - 1];
        const cont = !e.gap && !DATE.test(l) && !/\t/.test(l) && !ORG.test(l) && (/^[a-z0-9(,;&)]/.test(l) || (prev.length >= 80 && l.split(/\s+/).length <= 14 && !/[.!?]$/.test(prev)));
        if (cont) { e.bullets[e.bullets.length - 1] += ' ' + l; continue; }
        out.push(e); e = mk();
      } else if (e && e.gap && e.head.length >= 2) { out.push(e); e = mk(); }
      e = e || mk(); e.head.push(l); e.gap = false;
    }
    if (e) out.push(e);
    return out;
  }
  function expEntry(e, flags, sec, quiet) {
    let date = '';
    const lines = e.head.map((h) => { if (!date) { const s = splitDate(h); if (s.date) { date = s.date; return s.rest; } } return h; }).filter(Boolean);
    const a = splitRight(lines[0] || '');
    const r = lines[1] ? splitRight(lines[1]) : { left: '', right: '' };
    const role = r.right ? `${r.left}, ${r.right}` : r.left;
    if (!quiet && lines.length === 1) flags.push({ level: 'info', msg: `${sec}: "${a.left}" has no separate position/role line; shown as one header line.` });
    if (!quiet && !date && lines.length) flags.push({ level: 'info', msg: `${sec}: no dates found for "${a.left || lines[0]}".` });
    return { kind: 'exp', org: a.left, loc: a.right, role, date, extra: lines.slice(2), bullets: e.bullets };
  }

  /* ---- Education ---- */
  function eduEntries(lines, flags) {
    const groups = []; let e = null;
    const mk = () => ({ lines: [], bullets: [], gap: false, inst: false });
    for (const raw of lines) {
      const l = raw.trim();
      if (!l) { if (e) e.gap = true; continue; }
      if (BUL.test(l)) { e = e || mk(); e.bullets.push(l.replace(BUL, '')); continue; }
      const isInst = INST.test(l);
      if (!e || (isInst && e.inst) || (e.gap && isInst)) { if (e) groups.push(e); e = mk(); }
      e.gap = false; if (isInst) e.inst = true; e.lines.push(l);
    }
    if (e) groups.push(e);
    return groups.map((g) => {
      let i = g.lines.findIndex((l) => INST.test(l)); if (i < 0) { i = 0; flags.push({ level: 'info', msg: `Education: institution not recognised in "${g.lines[0]}"; check the header row.` }); }
      const instLine = g.lines[i]; const rest = g.lines.filter((_, k) => k !== i);
      let date = ''; const pick = (s) => { if (date) return s; const d = splitDate(s); if (d.date) { date = d.date; return d.rest; } return s; };
      const il = pick(instLine); const r = rest.map(pick).filter(Boolean);
      const a = splitRight(il);
      return { kind: 'edu', inst: a.left, loc: a.right, deg: r[0] || '', date, extra: r.slice(1), bullets: g.bullets };
    });
  }

  /* ---- Skills / Interests / Languages ---- */
  function skillLines(lines, label) {
    const out = []; const loose = [];
    for (const raw of lines) {
      const l = raw.trim(); if (!l) continue;
      const m = l.replace(BUL, '').match(/^([A-Za-z][A-Za-z &/+.\-]{1,34}):\s*(.*)$/);
      if (m) out.push({ label: m[1], text: m[2] }); else loose.push(l.replace(BUL, ''));
    }
    if (loose.length) {
      if (label) out.push({ label, text: loose.join(BUL.test(lines.find((x) => x.trim()) || '') ? ', ' : ' ') });
      else loose.forEach((t) => out.push({ label: '', text: t }));
    }
    return out;
  }

  RC.mapResume = function (text) {
    const flags = [];
    const L = String(text).replace(/\r/g, '').split('\n');
    const secs = []; let cur = { key: 'header', title: '', lines: [] };
    for (const raw of L) {
      const l = raw.trim();
      const h = l ? headingOf(l) : null;
      if (h && !(cur.key === 'header' && cur.lines.filter((x) => x.trim()).length === 0)) { secs.push(cur); cur = { key: h.key, title: h.title, lines: [] }; } else cur.lines.push(raw);
    }
    secs.push(cur);

    /* header: name + contact fragments */
    const hl = secs[0].lines.map((x) => x.trim()).filter(Boolean);
    let name = ''; const contact = []; const summary = [];
    hl.forEach((line, i) => {
      const frags = line.split(/\s*[|•·▪]\s*|\t+|\s{3,}/).map((x) => x.trim()).filter(Boolean);
      frags.forEach((f, j) => {
        const isContact = /@|\+?\d[\d\s\-()]{7,}|https?:|www\.|linkedin|github|\.com/i.test(f);
        if (!name && !isContact && i < 3 && f.split(/\s+/).length <= 5) name = f;
        else if ((f.length > 90 || f.split(/\s+/).length >= 8 || /^(objective|summary|profile|about)\b/i.test(f)) && /\s/.test(f)) summary.push(f);
        else contact.push(f);
      });
    });
    if (!name) { flags.push({ level: 'warn', msg: 'Candidate name could not be identified; please add it as the first line.' }); name = '[Name not found]'; }
    if (!contact.some((c) => /@/.test(c))) flags.push({ level: 'warn', msg: 'No email address found in the header.' });
    if (!contact.some((c) => /\d{8,}|\d[\d\s\-()]{8,}/.test(c))) flags.push({ level: 'warn', msg: 'No phone number found in the header.' });

    /* merge duplicate sections */
    const byKey = {}; const order = [];
    secs.slice(1).forEach((s) => {
      const k = s.key === 'other' ? 'other:' + s.title : s.key;
      if (!byKey[k]) { byKey[k] = { key: s.key, title: s.title, lines: [] }; order.push(k); } else byKey[k].lines.push('');
      byKey[k].lines.push(...s.lines);
    });
    const get = (k) => byKey[k];
    const sections = [];
    const extraPlain = (title, lines) => ({ title, kind: 'plain', items: lines.map((x) => x.trim()).filter(Boolean) });
    const extraEntries = (s, why) => {
      flags.push({ level: 'info', msg: `"${s.title}" has no equivalent in the template; added as an extra section using the template's entry style. ${why || ''}`.trim() });
      const es = [];
      entriesOf(s.lines).forEach((e) => { if (!e.bullets.length && e.head.length > 1) e.head.forEach((h) => es.push({ head: [h], bullets: [] })); else es.push(e); });
      return { title: s.title, kind: 'entries', items: es.map((e) => expEntry(e, flags, s.title, true)) };
    };

    if (summary.length || get('summary')) {
      const lines = [...summary, ...(get('summary') ? get('summary').lines : [])];
      flags.push({ level: 'info', msg: 'Summary/Objective is not part of the template; added as an extra section.' });
      sections.push(extraPlain(get('summary') ? get('summary').title : 'Summary', lines));
    }
    if (get('education')) sections.push({ title: TITLES.education, kind: 'edu', items: eduEntries(get('education').lines, flags) });
    else flags.push({ level: 'warn', msg: 'No Education section found; the section was not generated.' });
    if (get('experience')) sections.push({ title: TITLES.experience, kind: 'entries', items: entriesOf(get('experience').lines).map((e) => expEntry(e, flags, 'Experience')) });
    else flags.push({ level: 'warn', msg: 'No Experience section found; the section was not generated.' });
    if (get('projects')) sections.push(extraEntries(get('projects')));
    if (get('leadership')) sections.push({ title: TITLES.leadership, kind: 'entries', items: entriesOf(get('leadership').lines).map((e) => expEntry(e, flags, 'Leadership')) });
    order.filter((k) => ['achievements', 'personal'].includes(k) || k.startsWith('other:')).forEach((k) => {
      const s = byKey[k];
      if (s.key === 'personal') { flags.push({ level: 'info', msg: `"${s.title}" has no equivalent in the template; added as plain text.` }); sections.push(extraPlain(s.title, s.lines)); }
      else sections.push(extraEntries(s));
    });
    const sk = [];
    ['skills', 'languages', 'interests'].forEach((k) => { if (get(k)) sk.push(...skillLines(get(k).lines, k === 'skills' ? '' : titleCase(get(k).title))); });
    if (sk.length) sections.push({ title: TITLES.skills, kind: 'skills', items: sk });
    else flags.push({ level: 'info', msg: 'No Skills/Interests found (optional in the template); section omitted.' });

    const empty = sections.filter((s) => !s.items.length);
    empty.forEach((s) => flags.push({ level: 'warn', msg: `Section "${s.title}" was recognised but has no content.` }));
    if (secs[0].lines.length && !hl.length) flags.push({ level: 'warn', msg: 'No header block found.' });
    return { model: { name, contact, sections: sections.filter((s) => s.items.length) }, flags };
  };

  if (typeof module !== 'undefined') module.exports = RC;
})();
