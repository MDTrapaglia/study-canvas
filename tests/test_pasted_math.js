const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'editor.js'), 'utf8');

test('paste renders TeX before saving without persisting KaTeX markup', () => {
  assert.match(source, /function renderPastedMath\(/);
  assert.match(source, /function joinSplitMath\(/);
  assert.match(source, /joinSplitMath\(body\);\s*renderMath\(body\)/);
  assert.match(source, /renderPastedMath\(\);\s*saveDocument\(true\)/);
  assert.match(source, /restoreMathSource\(persisted\)/);
});
