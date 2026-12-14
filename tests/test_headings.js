const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const editor = fs.readFileSync(path.join(__dirname, '../editor.js'), 'utf8');

test('plain text headings and multiline summations become editable blocks', () => {
  const start = editor.indexOf('  function escapeHTML(value) {');
  const end = editor.indexOf('  function sourceURL(value)', start);
  const toHTML = vm.runInNewContext(`${editor.slice(start, end)}\ntextAsHTML`);
  assert.equal(toHTML('# Title\n\n## Subtitle\n\n### Section'), '<h1>Title</h1><h2>Subtitle</h2><h3>Section</h3>');
  assert.equal(toHTML('\\section{Intro}\n\nBody'), '<h1>Intro</h1><p>Body</p>');
  assert.equal(toHTML('$$\n\\sum_{i=1}^n x_i\n$$'), '<p>$$ \\sum_{i=1}^n x_i $$</p>');
  assert.equal(toHTML('###### Appendix {#appendix}'), '<h6>Appendix</h6>');
});

test('editor exposes persistent heading formatting controls', () => {
  for (const name of ['docHeading1', 'docHeading2', 'docHeading3', 'docParagraph']) {
    assert.ok(editor.includes(`id="${name}"`), name);
  }
  assert.match(editor, /execCommand\('formatBlock'/);
});
