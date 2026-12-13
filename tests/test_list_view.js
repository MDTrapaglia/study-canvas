const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

test('notes render as list rows with previews and no canvas dragging', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  assert.match(app, /class="card-preview"/);
  assert.doesNotMatch(app, /handle\.onpointerdown/);
  assert.match(css, /\.board\s*\{[^}]*display:flex/);
  assert.match(css, /\.card,\.card:nth-child\(2n\)\s*\{[^}]*position:relative/);
});
