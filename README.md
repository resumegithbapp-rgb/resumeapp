# Resume Standardiser

Rebuilds uploaded resumes (PDF, DOCX, JPG, PNG, scanned PDF) in the layout of `2025-template_bullet.docx`.
Plain HTML + CSS + JavaScript, no framework, **no backend**.

## Folder structure
```
index.html            app shell
css/styles.css        styling (responsive, light/dark)
js/template-data.js   your template, embedded as base64 (the design specification)
js/extract.js         PDF.js text, Mammoth for DOCX, Tesseract.js OCR
js/mapper.js          text -> sections/entries (rule-based, local, never rewrites wording)
js/docx-builder.js    builds the DOCX from the template package itself
js/pdf-builder.js     PDF export (page render + invisible text layer)
js/app.js             upload queue, statuses, editing, preview, downloads, ZIP
tests/                Node tests + text fixtures
```

## Run locally
Needs any static server (a few scripts are fetched from CDNs, so you must be online on first load):
```
cd resume-standardiser
python3 -m http.server 8080      # or: npm start
# open http://localhost:8080
```
Libraries (pinned, loaded from cdnjs/jsDelivr): pdf.js 3.11.174, mammoth 1.6.0, tesseract.js 5.0.4, JSZip 3.10.1,
docx-preview 0.3.2, html2canvas 1.4.1, jsPDF 2.5.1. To work offline, download them into `js/vendor/` and change the `<script src>` lines.

## Template anatomy (what the generator reproduces)
US Letter, margins 0.42" L/R, 0.5" top, 0.19" bottom (the template's own values); Calibri 11 pt throughout; centred bold name,
1 pt rule, centred contact line joined by " • "; centred bold Heading-1 section titles; bold organisation row with right-aligned
location; bold role row with right-aligned dates; Symbol-font bullets (`ListParagraph`, numId 1); skills as bold label + text.
The output DOCX is the template file with the body replaced, and every paragraph copies the properties of the matching template
paragraph, so styles, numbering, theme and page setup are inherited rather than imitated.
Two deliberate deviations: the rule is a paragraph border (the template's VML line does not render in most viewers), and right-hand
text uses one flush-right tab stop (the template's fixed left tabs wrap on long locations).

## Test cases
Automated (mapper + DOCX builder, Node): `npm install && npm test` writes `tests/out/*.docx` from three fixtures
(multi-page PDF style, different-layout DOCX style, noisy OCR style).
Manual (browser, real files) — drop each in and compare Preview with the original:
1. A text-based multi-page PDF (3+ pages): all pages' content appears, nothing dropped, extra sections flagged.
2. A scanned PDF and a JPG/PNG photo of a resume: status shows "OCR n%"; low-confidence words are listed under "Check".
3. A DOCX with a table/sidebar layout: a "tables used for layout" check appears; fix column order in the text box if needed.
4. A file with no Education/Experience heading: "No … section found" is flagged, nothing invented.
5. Select PDF, download one, then ZIP: open the PDF, select text (invisible text layer), check `conversion-report.txt`.

## Limitations (please read)
- Mapping is heuristic. It handles common headings and "Org / Role / dates / bullets" patterns; unusual layouts need a quick fix in the editable text box, then "Apply edits".
- Multi-column PDFs can interleave columns; text boxes, headers and images inside DOCX files are not read by Mammoth.
- OCR quality depends on scan quality; always review OCR files. English only.
- The PDF is a page image plus an invisible text layer (not a re-typeset PDF), and uses Calibri only if installed. For exact fonts, use the DOCX in Word and "Save as PDF". If you need server-side PDF, the smallest backend is a LibreOffice `soffice --convert-to pdf` endpoint; not included.
- Content with no home in the template (Summary, Projects, Certifications, …) is kept and added as an extra section in the template's style, with a note.
- Privacy: everything runs in the browser; nothing is stored or sent to AI/OCR services. Only library files and the generic OCR language file are fetched from CDNs.
