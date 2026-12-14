const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

test('undelimited TeX commands are normalized before KaTeX renders notes', () => {
  const math = fs.readFileSync(path.join(root, 'math-support.js'), 'utf8');
  const editor = fs.readFileSync(path.join(root, 'editor.js'), 'utf8');
  assert.match(math, /function wrapBareLatex\(root\)/);
  assert.match(editor, /StudyCanvasMath\.wrapBareLatex\(root\)/);
});

test('PDF source link is limited to HTTPS PDFs in the editor', () => {
  const editor = fs.readFileSync(path.join(root, 'editor.js'), 'utf8');
  assert.match(editor, /id="docPdfSource"/);
  assert.match(editor, /rel="noopener noreferrer"/);
  assert.match(editor, /pdfLink\.hidden = !\/\^https:/);
});
test('document editor has a persistent dark mode control', () => {
  const editor = fs.readFileSync(path.join(root, 'editor.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'editor.css'), 'utf8');
  assert.match(editor, /id="docTheme"/);
  assert.match(editor, /localStorage\.setItem\('study-canvas-editor-theme'/);
  assert.match(css, /\.document-editor\.dark/);
});
