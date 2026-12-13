const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

test('chat answers render math after inserting untrusted text as text', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const math = fs.readFileSync(path.join(root, 'math-support.js'), 'utf8');
  assert.match(math, /function renderChatAnswer\(element, text\)/);
  assert.match(math, /element\.textContent\s*=\s*text/);
  assert.match(math, /renderMathInElement\(element,/);
  assert.match(app, /StudyCanvasMath\.renderChatAnswer\(answer,\s*data\.answer\)/);
});
