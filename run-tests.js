// Node test: runs mapper + DOCX builder on text fixtures. Usage: npm install && node tests/run-tests.js
const fs = require('fs'), path = require('path');
globalThis.JSZip = require('jszip');
require('../js/template-data.js'); require('../js/mapper.js'); require('../js/docx-builder.js');
const out = path.join(__dirname, 'out'); fs.mkdirSync(out, { recursive: true });
(async () => {
  for (const f of fs.readdirSync(path.join(__dirname, 'fixtures')).filter((x) => x.endsWith('.txt'))) {
    const { model, flags } = RC.mapResume(fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8'));
    const buf = await RC.buildDocx(model);
    fs.writeFileSync(path.join(out, f.replace('.txt', '.docx')), buf);
    console.log(`\n== ${f}: ${model.name} | sections: ${model.sections.map((s) => s.title).join(', ')}`);
    flags.forEach((x) => console.log(`   [${x.level}] ${x.msg}`));
  }
})();
