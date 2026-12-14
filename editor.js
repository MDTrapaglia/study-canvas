(() => {
  const board = document.getElementById('board');
  const shell = document.createElement('section');
  shell.id = 'fullDocumentEditor';
  shell.className = 'document-editor';
  shell.hidden = true;
  shell.setAttribute('aria-label', 'Editor de material a pantalla completa');
  shell.innerHTML = `
    <header class="doc-toolbar">
      <div class="doc-toolbar-top">
        <button class="doc-back" id="docClose" type="button">← Volver a las notas</button>
        <a id="docPdfSource" class="doc-pdf-source" href="#" target="_blank" rel="noopener noreferrer" hidden>Ver PDF original ↗</a>
        <span id="docSaveStatus" class="doc-save-status" role="status" aria-live="polite">Editor listo</span>
        <button class="doc-back" id="docTheme" type="button" aria-label="Cambiar tema del editor"></button>
      </div>
      <input id="docTitle" class="doc-title-input" aria-label="Título del material" maxlength="300" />
      <div class="doc-tools">
        <div class="doc-format-tools" aria-label="Formato de texto">
          <button type="button" id="docHeading1" title="Título" aria-label="Título">T1</button>
          <button type="button" id="docHeading2" title="Subtítulo" aria-label="Subtítulo">T2</button>
          <button type="button" id="docHeading3" title="Subsección" aria-label="Subsección">T3</button>
          <button type="button" id="docParagraph" title="Párrafo normal" aria-label="Párrafo normal">¶</button>
          <button type="button" id="docBold" title="Negrita" aria-label="Negrita"><strong>B</strong></button>
          <button type="button" id="docItalic" title="Cursiva" aria-label="Cursiva"><em>I</em></button>
          <button type="button" id="docUndo" title="Deshacer el último cambio" aria-label="Deshacer último cambio" disabled>↶ Deshacer</button>
          <button type="button" id="docHighlight" title="Resaltar el texto seleccionado">Resaltar selección</button>
          <button type="button" id="docUseContext" title="Guardar el texto seleccionado como contexto para la IA">Usar como contexto</button>
        </div>
        <div class="doc-ai-tools">
          <input id="docQuestion" type="text" maxlength="1000" placeholder="Tu duda sobre el fragmento o qué querés ampliar…" aria-label="Duda o tema para ampliar" />
          <small class="doc-selection-hint">Seleccioná un fragmento y guardalo como contexto antes de escribir tu duda.</small>
          <div id="docContextQuote" class="doc-context-quote" hidden><span id="docContextText"></span><button id="docClearContext" type="button" aria-label="Quitar contexto seleccionado">Quitar</button></div>
          <button id="docAskAI" class="doc-ai-button" type="button">Aclarar con mi pregunta</button>
          <button id="docExplainSelection" class="doc-ai-button" type="button">Aclarar selección</button>
          <label class="doc-web-option" title="Para aclaraciones y cambios. Al buscador solo se envía lo que escribís en el campo de consulta."><input id="docSearchWeb" type="checkbox"> Buscar en internet y citar <span>(aclaraciones y cambios)</span></label>
        </div>
      </div>
      <details class="doc-edit-tools">
        <summary>Editar documento con IA</summary>
        <form id="docEditForm" class="doc-edit-form">
          <input id="docEditPrompt" type="text" required maxlength="2000" aria-label="Cambios para todo el documento" placeholder="Ej.: corregí la ortografía sin cambiar el sentido">
          <button id="docEditAsk" class="doc-ai-button" type="submit">Proponer cambios</button>
        </form>
        <div id="docEditStatus" role="status"></div>
      </details>
    </header>
    <div class="doc-scroll">
      <section id="docEditReview" class="doc-edit-review" aria-labelledby="docEditReviewTitle" hidden>
        <h2 id="docEditReviewTitle">Cambios pendientes</h2>
        <p><del>Se quita</del> <ins>Se agrega</ins></p>
        <ol id="docEditChanges"></ol>
        <div class="doc-edit-actions">
          <button id="docEditAccept" class="doc-ai-button" type="button">Aceptar cambios</button>
          <button id="docEditDiscard" class="doc-back" type="button">Descartar</button>
        </div>
      </section>
      <article id="docBody" class="document-content" contenteditable="true" role="textbox" aria-multiline="true" spellcheck="true"></article></div>
  `;
  document.body.appendChild(shell);

  const body = shell.querySelector('#docBody');
  const themeButton = shell.querySelector('#docTheme');
  const themeKey = 'study-canvas-editor-theme';
  function setEditorTheme(dark) {
    shell.classList.toggle('dark', dark);
    themeButton.textContent = dark ? '☀ Modo claro' : '☾ Modo oscuro';
    themeButton.setAttribute('aria-pressed', String(dark));
  }
  setEditorTheme((localStorage.getItem(themeKey) || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark');
  themeButton.addEventListener('click', () => {
    const dark = !shell.classList.contains('dark');
    setEditorTheme(dark);
    localStorage.setItem('study-canvas-editor-theme', dark ? 'dark' : 'light');
  });
  const title = shell.querySelector('#docTitle');
  const status = shell.querySelector('#docSaveStatus');
  const askButton = shell.querySelector('#docAskAI');
  const explainButton = shell.querySelector('#docExplainSelection');
  const questionInput = shell.querySelector('#docQuestion');
  const searchWeb = shell.querySelector('#docSearchWeb');
  const undoButton = shell.querySelector('#docUndo');
  let activeCard = null;
  let activeHistory = [];
  let lastSavedSnapshot = null;
  let applyingHistory = false;
  let saveTimer = null;
  let savedContexts = [];
  let pendingSelection = null;
  const contextQuote = shell.querySelector('#docContextQuote');
  const contextText = shell.querySelector('#docContextText');
  const allowed = new Set(['p', 'br', 'h1', 'h2', 'h3', 'h4', 'strong', 'b', 'em', 'i', 'u', 'mark', 'ul', 'ol', 'li', 'blockquote', 'section', 'div', 'span', 'a']);
  const dropped = new Set(['script', 'style', 'iframe', 'object', 'svg', 'math']);
  for (const tag of 'h5 h6 s strike del sub sup table caption thead tbody tfoot tr th td'.split(' ')) allowed.add(tag);
  const colorParser = document.createElement('canvas').getContext('2d');

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  }

  function textAsHTML(value) {
    const text = String(value || '').replace(/\r\n?/g, '\n').replace(/\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|(?<!\$)\$(?!\$)[\s\S]*?(?<!\$)\$(?!\$)/g,
      math => math.replace(/\s*\n\s*/g, ' '));
    if (!text) return '<p><br></p>';
    // Explicit Markdown or LaTeX section markers become editable headings.
    return text.split(/\n{2,}/).map(block => {
      const trimmed = block.trim();
      const md = trimmed.match(/^(#{1,6})\s+([^\n]+?)(?:\s+\{#[\w:.-]+\})?$/);
      const tex = trimmed.match(/^\\(section|subsection|subsubsection)\*?\{([^{}]+)\}$/);
      const level = md ? md[1].length : tex ? ({section:1,subsection:2,subsubsection:3})[tex[1]] : 0;
      if (level) return `<h${level}>${escapeHTML(md ? md[2] : tex[2])}</h${level}>`;
      return `<p>${escapeHTML(block).replace(/\n/g, '<br>')}</p>`;
    }).join('');
  }

  function sourceURL(value) {
    if (typeof value !== 'string' || !/^https?:\/\/[^\s\\\x00-\x1f\x7f]{1,2000}$/i.test(value)) return '';
    try {
      const url = new URL(value);
      return url.hostname && !url.username && !url.password ? value : '';
    } catch { return ''; }
  }

  function normalizeWordLists(root) {
    for (const parent of [root, ...root.querySelectorAll('div, td, th, blockquote')]) {
      let stack = [];
      for (const node of [...parent.childNodes]) {
        if (node.nodeType === Node.COMMENT_NODE || (node.nodeType === Node.TEXT_NODE && !node.textContent.trim())) continue;
        const match = node.matches?.('p') && node.getAttribute('style')?.match(/\bmso-list:\s*([\w]+)\s+level([1-9][0-9]?)\b/i);
        if (!match) { stack = []; continue; }
        const marker = node.querySelector('[style*="mso-list:Ignore" i], [style*="mso-list: Ignore" i]');
        const ordinal = marker?.textContent.trim().match(/^([1-9][0-9]{0,3})[.)]/);
        const tag = ordinal || /^[A-Za-z]{1,5}[.)]/.test(marker?.textContent.trim() || '') ? 'ol' : 'ul';
        const level = Math.min(Number(match[2]), stack.length + 1);
        stack = stack.slice(0, level);
        let entry = stack[level - 1];
        if (!entry || entry.tag !== tag || entry.key !== match[1]) {
          const list = document.createElement(tag);
          if (ordinal && ordinal[1] !== '1') list.setAttribute('start', ordinal[1]);
          if (level > 1) stack[level - 2].list.lastElementChild.append(list);
          else node.before(list);
          entry = stack[level - 1] = {list, tag, key: match[1]};
        }
        marker?.remove();
        const item = document.createElement('li');
        // Keep paragraph-level formatting within the list item.
        item.append(node);
        entry.list.append(item);
      }
    }
  }

  function sanitizeHTML(value, {clipboard = false} = {}) {
    // Template contents stay inert, including elements that could load external resources.
    const parsed = document.createElement('template');
    parsed.innerHTML = String(value || '');
    if (clipboard) normalizeWordLists(parsed.content);
    function cloneSafe(node) {
      if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.nodeValue || '');
      if (node.nodeType !== Node.ELEMENT_NODE) return document.createDocumentFragment();
      const original = node.tagName.toLowerCase();
      if (dropped.has(original) || (clipboard && ['head', 'title', 'xml', 'template'].includes(original))) return document.createDocumentFragment();
      if (clipboard && original === 'o:p' && !node.textContent.trim()) return document.createDocumentFragment();
      const tag = clipboard && original === 'p' && node.classList.contains('MsoTitle') ? 'h1' : original === 'font' ? 'span' : original;
      const aiHeading = node.parentElement?.closest('section.ai-enrichment') && /^h[1-4]$/.test(tag);
      if (aiHeading && /^(versión aclarada(?: y ampliaciones de ia)?|respuestas a mis dudas|sugerencias para expandir)$/i.test(node.textContent.trim())) return document.createDocumentFragment();
      const fragment = document.createDocumentFragment();
      const href = tag === 'a' ? sourceURL(node.getAttribute('href')) : '';
      if (!allowed.has(tag) || (tag === 'a' && !href) ||
          (clipboard && tag === 'div' && /^WordSection\d*$/i.test(node.className))) {
        for (const child of node.childNodes) fragment.append(cloneSafe(child));
        return fragment;
      }
      const clean = document.createElement(tag);
      if (!clipboard && tag === 'section' && node.getAttribute('class') === 'ai-enrichment') {
        clean.className = 'ai-enrichment';
        if (node.dataset.folded === 'true') clean.dataset.folded = 'true';
      }
      if (href) clean.setAttribute('href', href);
      const numericAttrs = ['th', 'td'].includes(tag) ? ['colspan', 'rowspan'] : tag === 'ol' ? ['start'] : [];
      for (const name of numericAttrs) {
        const value = node.getAttribute(name);
        if (/^[1-9][0-9]{0,3}$/.test(value || '')) clean.setAttribute(name, value);
      }
      const style = node.style;
      const formats = [];
      for (const [name, value] of [['color', style?.color || (original === 'font' && node.getAttribute('color'))], ['background-color', style?.backgroundColor]]) {
        if (!value || !CSS.supports('color', value)) continue;
        colorParser.fillStyle = 'rgba(0, 0, 0, 0)';
        colorParser.fillStyle = value;
        if (/^#[0-9a-f]{6}$/.test(colorParser.fillStyle)) formats.push(`${name}:${colorParser.fillStyle}`);
      }
      const align = style?.textAlign || node.getAttribute('align');
      if (['left', 'right', 'center', 'justify'].includes(align)) formats.push(`text-align:${align}`);
      if (formats.length) clean.setAttribute('style', formats.join(';'));
      let inner = clean;
      const decoration = (style?.textDecorationLine || style?.textDecoration || '').split(/\s+/);
      for (const [keep, wrapper] of [
        [style?.fontWeight === 'bold' || /^[6-9]00$/.test(style?.fontWeight), 'strong'],
        [/^(italic|oblique)$/.test(style?.fontStyle), 'em'],
        [decoration.includes('underline'), 'u'], [decoration.includes('line-through'), 's'],
        [style?.verticalAlign === 'super', 'sup'], [style?.verticalAlign === 'sub', 'sub'],
      ]) {
        if (!keep || tag === wrapper || /^(br|div|section|ol|ul|li|table|thead|tbody|tfoot|tr|th|td)$/.test(tag)) continue;
        const next = document.createElement(wrapper);
        inner.append(next);
        inner = next;
      }
      for (const child of node.childNodes) inner.append(cloneSafe(child));
      fragment.append(clean);
      return fragment;
    }
    const clean = document.createElement('div');
    for (const child of parsed.content.childNodes) clean.append(cloneSafe(child));
    return clean.innerHTML;
  }

  const mathOptions = {
    throwOnError: false,
    strict: 'ignore',
    trust: false,
    delimiters: [
      {left: '$$', right: '$$', display: true},
      {left: '\\[', right: '\\]', display: true},
      {left: '\\(', right: '\\)', display: false},
      {left: '$', right: '$', display: false}
    ]
  };

  function mergeDelimitedMathParagraphs(root) {
    const containers = [root, ...root.querySelectorAll('*')];
    const delimiters = [['\[', '\]'], ['$$', '$$']];
    for (const container of containers) {
      const children = [...container.children];
      for (let i = 0; i < children.length; i += 1) {
        const first = children[i];
        if (first.tagName !== 'P') continue;
        const openingText = first.textContent || '';
        const delimiter = delimiters.find(([left, right]) => {
          const start = openingText.indexOf(left);
          return start >= 0 && openingText.indexOf(right, start + left.length) < 0;
        });
        if (!delimiter) continue;
        const [, right] = delimiter;
        const parts = [first];
        let foundClose = false;
        for (let j = i + 1; j < children.length; j += 1) {
          const next = children[j];
          if (next.tagName !== 'P') break;
          parts.push(next);
          if ((next.textContent || '').includes(right)) {
            foundClose = true;
            i = j;
            break;
          }
        }
        if (!foundClose) continue;
        const merged = document.createElement('p');
        merged.textContent = parts.map(part => part.textContent.trim()).join(' ');
        first.replaceWith(merged);
        parts.slice(1).forEach(part => part.remove());
      }
    }
  }

  function wrapBareEquations(root) {
    window.StudyCanvasMath.normalize(root);
    window.StudyCanvasMath.wrapBareLatex(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    const equationStart = /^(?:f\([xz]\)|a[₀-₉ₐ-ₜ]+|L\(s,\s*f\)|Re\(s\))\s*=/;
    for (const node of nodes) {
      if (node.parentElement?.closest('.katex,.ai-delete')) continue;
      const text = node.nodeValue || '';
      const equation = text.trim();
      if (equation.length < 240 && equationStart.test(equation)) {
        const start = text.indexOf(equation);
        node.nodeValue = `${text.slice(0, start)}\\[${equation}\\]${text.slice(start + equation.length)}`;
      }
    }
  }

  function renderMath(root) {
    if (!window.renderMathInElement || !root) return;
    mergeDelimitedMathParagraphs(root);
    wrapBareEquations(root);
    window.renderMathInElement(root, mathOptions);
  }

  function restoreMathSource(root) {
    window.StudyCanvasMath.restore(root);
    const toSource = (element, open, close) => {
      const annotation = element.querySelector('annotation[encoding="application/x-tex"]');
      if (annotation) element.replaceWith(document.createTextNode(`${open}${annotation.textContent}${close}`));
    };
    root.querySelectorAll('.katex-display').forEach(element => toSource(element, '\\[', '\\]'));
    root.querySelectorAll('.katex').forEach(element => {
      if (!element.closest('.katex-display')) toSource(element, '\\(', '\\)');
    });
  }

  function documentSource() {
    const persisted = body.cloneNode(true);
    persisted.querySelectorAll('.ai-controls').forEach(controls => controls.remove());
    persisted.querySelectorAll('.ai-content').forEach(content => content.replaceWith(...content.childNodes));
    restoreMathSource(persisted);
    return persisted;
  }

  function snapshotDocument(persisted = documentSource()) {
    return {title: title.value.trim() || 'Nota libre', rich_html: sanitizeHTML(persisted.innerHTML)};
  }

  function readHistory(card) {
    try {
      const value = JSON.parse(card.dataset.history || '[]');
      return Array.isArray(value) ? value.filter(item => item && typeof item === 'object').slice(-12) : [];
    } catch {
      return [];
    }
  }

  function updateUndoButton() {
    undoButton.disabled = !activeCard || activeHistory.length === 0;
    undoButton.title = activeHistory.length ? `Deshacer; quedan ${activeHistory.length} versiones anteriores` : 'Todavía no hay cambios para deshacer';
  }

  function recordHistory(current) {
    if (applyingHistory) { lastSavedSnapshot = current; return; }
    const unfolded = html => html.replaceAll(' data-folded="true"', '');
    if (!lastSavedSnapshot || (lastSavedSnapshot.title === current.title && unfolded(lastSavedSnapshot.rich_html) === unfolded(current.rich_html))) {
      lastSavedSnapshot = current;
      return;
    }
    activeHistory.push({...lastSavedSnapshot, at: Date.now()});
    if (activeHistory.length > 12) activeHistory.shift();
    activeCard.dataset.history = JSON.stringify(activeHistory);
    lastSavedSnapshot = current;
    updateUndoButton();
  }

  function undoDocument() {
    if (!activeCard) return;
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; saveDocument(true); }
    if (!activeHistory.length) { updateUndoButton(); return; }
    const previous = activeHistory.pop();
    applyingHistory = true;
    try {
      clearContexts();
      title.value = previous.title || 'Nota libre';
      body.innerHTML = sanitizeHTML(previous.rich_html) || '<p><br></p>';
      renderMath(body);
      enhanceClarifications();
      activeCard.dataset.history = JSON.stringify(activeHistory);
      saveDocument(true);
      status.textContent = `Deshecho; quedan ${activeHistory.length} cambios en el historial.`;
    } finally {
      applyingHistory = false;
      updateUndoButton();
    }
  }

  function inlineMarkdown(value) {
    return escapeHTML(value)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
  }

  function answerAsHTML(answer, sources, webStatus = 'off') {
    const links = new Map((sources || []).map(source => [source.id, source]));
    const cited = new Set();
    function format(line) {
      return inlineMarkdown(line).replace(/\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$\$.*?\$\$|\$[^$]+\$|\[(\d+)\]/g, (match, id) => {
        if (!id || webStatus === 'off') return match;
        const href = sourceURL(links.get(Number(id))?.url);
        if (!href) return '';
        cited.add(Number(id));
        return `<a href="${escapeHTML(href)}">[${Number(id)}]</a>`;
      });
    }
    const lines = String(answer || '').replace(/\r\n?/g, '\n').split('\n');
    const out = ['<section class="ai-enrichment">'];
    let list = '';
    const closeList = () => { if (list) { out.push(`</${list}>`); list = ''; } };
    for (const line of lines) {
      const trimmed = line.trim();
      const bullet = trimmed.match(/^[-*]\s+(.+)/);
      const numbered = trimmed.match(/^\d+[.)]\s+(.+)/);
      const heading = trimmed.match(/^#{1,4}\s+(.+)/);
      if (!trimmed) { closeList(); continue; }
      if (heading) { closeList(); out.push(`<h3>${format(heading[1])}</h3>`); continue; }
      if (bullet || numbered) {
        const wanted = bullet ? 'ul' : 'ol';
        if (list !== wanted) { closeList(); list = wanted; out.push(`<${list}>`); }
        out.push(`<li>${format((bullet || numbered)[1])}</li>`);
        continue;
      }
      closeList();
      if (trimmed.startsWith('> ')) out.push(`<blockquote>${format(trimmed.slice(2))}</blockquote>`);
      else out.push(`<p>${format(trimmed)}</p>`);
    }
    closeList();
    if (cited.size) {
      const refs = [...cited].map(id => {
        const source = links.get(id);
        return `<a href="${escapeHTML(sourceURL(source.url))}">[${id}] ${escapeHTML(source.title)}</a>`;
      });
      out.push(`<p>Fuentes: ${refs.join(' · ')}</p>`);
    } else if (webStatus !== 'off') {
      const note = webStatus === 'unavailable' ? 'La búsqueda web no estuvo disponible.' : 'La respuesta no pudo respaldarse con fuentes web.';
      out.push(`<p><em>${note}</em></p>`);
    }
    out.push('</section>');
    return sanitizeHTML(out.join(''));
  }

  function enhanceClarifications(root = body) {
    root.querySelectorAll('section.ai-enrichment').forEach(section => {
      if (section.querySelector(':scope > .ai-controls')) return;
      if (!section.textContent.trim()) { section.remove(); return; }
      const content = document.createElement('div');
      content.className = 'ai-content';
      content.append(...section.childNodes);
      const controls = document.createElement('div');
      controls.className = 'ai-controls';
      controls.contentEditable = 'false';
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'ai-toggle';
      const preview = document.createElement('span');
      preview.className = 'ai-preview';
      const updateToggle = () => {
        const folded = section.dataset.folded === 'true';
        content.hidden = folded;
        toggle.setAttribute('aria-expanded', String(!folded));
        toggle.setAttribute('aria-label', folded ? 'Desplegar aclaración' : 'Plegar aclaración');
        toggle.title = toggle.getAttribute('aria-label');
        toggle.textContent = folded ? '▸' : '▾';
        if (folded) {
          const intro = [...content.childNodes].find(node => !node.matches?.('.ai-enrichment') && node.textContent.trim());
          preview.textContent = (intro?.textContent || 'Aclaración').replace(/\s+/g, ' ').trim().slice(0, 100);
        } else preview.textContent = '';
      };
      toggle.addEventListener('click', () => {
        if (section.dataset.folded === 'true') delete section.dataset.folded;
        else section.dataset.folded = 'true';
        updateToggle();
        saveDocument(true);
      });
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ai-delete';
      button.contentEditable = 'false';
      button.textContent = '×';
      button.setAttribute('aria-label', 'Eliminar esta aclaración y sus subaclaraciones');
      button.title = button.getAttribute('aria-label');
      button.addEventListener('mousedown', event => event.preventDefault());
      button.addEventListener('click', () => {
        savedContexts = savedContexts.filter(item => !section.contains(item.target?.container));
        updateContextQuote();
        section.remove();
        saveDocument(true);
        status.textContent = 'Aclaración eliminada y guardada.';
      });
      controls.append(toggle, preview, button);
      section.append(controls, content);
      updateToggle();
    });
  }

  function updateContextQuote() {
    contextQuote.hidden = !savedContexts.length;
    contextText.textContent = savedContexts.map((item, index) => `${index + 1}. “${item.text.slice(0, 110)}${item.text.length > 110 ? '…' : ''}”`).join(' · ');
    contextQuote.title = savedContexts.map(item => item.text).join('\n\n');
    if (CSS.highlights && window.Highlight) {
      CSS.highlights.delete('study-context');
      if (savedContexts.length) CSS.highlights.set('study-context', new Highlight(...savedContexts.map(item => item.range)));
    }
  }

  function clearContexts() {
    savedContexts = [];
    pendingSelection = null;
    updateContextQuote();
  }

  function saveDocument(immediate = false) {
    if (!activeCard) return;
    clearTimeout(saveTimer);
    const commit = () => {
      saveTimer = null;
      if (!activeCard) return;
      const persisted = documentSource();
      const snapshot = snapshotDocument(persisted);
      recordHistory(snapshot);
      activeCard.querySelector('.card-title').textContent = snapshot.title;
      activeCard.querySelector('textarea').value = persisted.innerText.replace(/\u00a0/g, ' ').trimEnd();
      activeCard.querySelector('.card-preview').textContent = activeCard.querySelector('textarea').value.replace(/\s+/g, ' ').trim().slice(0, 220) || 'Nota vacía · abrila para empezar a escribir';
      activeCard.dataset.richHtml = snapshot.rich_html;
      activeCard.dataset.history = JSON.stringify(activeHistory);
      window.StudyCanvas.save();
      activeHistory = readHistory(activeCard);
      updateUndoButton();
      status.textContent = 'Guardando…';
      setTimeout(() => {
        if (activeCard) status.textContent = document.getElementById('status')?.textContent || 'Guardado';
      }, 800);
    };
    if (immediate) commit();
    else saveTimer = setTimeout(commit, 450);
  }

  const documentEdits = window.setupStudyCanvasEdits({shell, body, snapshot: snapshotDocument,
    save: () => saveDocument(true), afterApply: clearContexts});

  function openDocument(card) {
    documentEdits.reset();
    if (activeCard && activeCard !== card) saveDocument(true);
    activeCard = card;
    clearContexts();
    title.value = card.querySelector('.card-title').textContent;
    const pdfLink = shell.querySelector('#docPdfSource');
    const pdfURL = card.dataset.source || '';
    pdfLink.hidden = !/^https:\/\/[^\s]+\.pdf(?:[?#][^\s]*)?$/i.test(pdfURL);
    if (!pdfLink.hidden) pdfLink.href = pdfURL;
    const stored = card.dataset.richHtml || '';
    body.innerHTML = sanitizeHTML(stored) || textAsHTML(card.querySelector('textarea').value);
    renderMath(body);
    enhanceClarifications();
    activeHistory = readHistory(card);
    lastSavedSnapshot = snapshotDocument();
    updateUndoButton();
    shell.hidden = false;
    document.body.classList.add('document-open');
    status.textContent = 'Editá el texto; los cambios se guardan automáticamente.';
    requestAnimationFrame(() => body.focus({preventScroll: true}));
  }

  function closeDocument() {
    documentEdits.reset();
    clearContexts();
    saveDocument(true);
    activeCard = null;
    activeHistory = [];
    lastSavedSnapshot = null;
    updateUndoButton();
    shell.hidden = true;
    document.body.classList.remove('document-open');
  }

  function enhanceCard(card) {
    if (!(card instanceof HTMLElement) || !card.classList.contains('card') || card.querySelector('.open-document')) return;
    const remove = card.querySelector('.remove');
    if (!remove) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'open-document';
    button.textContent = 'Abrir nota →';
    button.setAttribute('aria-label', 'Abrir material a pantalla completa');
    button.title = 'Abrir en pantalla completa';
    button.addEventListener('click', event => { event.stopPropagation(); openDocument(card); });
    remove.before(button);
    card.addEventListener('click', event => {
      if (!event.target.closest('button')) openDocument(card);
    });
  }

  board.querySelectorAll('.card').forEach(enhanceCard);
  new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) if (node instanceof HTMLElement) {
      if (node.matches('.card')) enhanceCard(node);
      node.querySelectorAll?.('.card').forEach(enhanceCard);
    }
  }).observe(board, {childList: true});

  function getSelectionSnapshot() {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.anchorNode || !selection.focusNode ||
        !body.contains(selection.anchorNode) || !body.contains(selection.focusNode)) return null;
    const range = selection.getRangeAt(0).cloneRange();
    const text = range.toString().trim();
    if (!text) return null;
    const root = range.commonAncestorContainer;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let last = null;
    for (let leaf = root.nodeType === Node.TEXT_NODE ? root : walker.nextNode(); leaf; leaf = walker.nextNode()) {
      if (!range.intersectsNode(leaf) || leaf.parentElement.closest('.ai-controls')) continue;
      const start = leaf === range.startContainer ? range.startOffset : 0;
      const end = leaf === range.endContainer ? range.endOffset : leaf.length;
      if (leaf.data.slice(start, end).trim()) last = leaf;
    }
    return last ? {text, range, target: insertionTarget(last)} : null;
  }

  function insertionTarget(leaf) {
    const boundary = leaf.parentElement.closest('.ai-content, td, th, #docBody');
    const blocks = 'p,h1,h2,h3,h4,h5,h6,blockquote,div,section,ul,ol,table';
    let block = leaf;
    for (let node = leaf.parentElement; node !== boundary; node = node.parentElement) {
      // Insert after a list rather than placing a section among its list items.
      if (node.matches('ul,ol') || (block === leaf && node.matches(blocks))) block = node;
    }
    if (block === leaf) {
      while (block.parentNode !== boundary) block = block.parentNode;
      while (block.nextSibling && !block.nextSibling.matches?.(blocks)) block = block.nextSibling;
    }
    return {container: block.parentNode, block};
  }

  body.addEventListener('input', () => saveDocument());
  function joinSplitMath(root) {
    // Rich clipboard HTML often splits a single TeX expression across formatting spans.
    for (const block of root.querySelectorAll('p,li,h1,h2,h3,h4,blockquote')) {
      if (block.closest('.katex,.ai-controls')) continue;
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      const pieces = [];
      let text = '';
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node.parentElement.closest('.katex,.ai-controls')) continue;
        pieces.push({node, start: text.length, end: text.length + node.length});
        text += node.data;
      }
      const matches = [...text.matchAll(/\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g)];
      for (const match of matches.reverse()) {
        const start = pieces.find(piece => piece.end > match.index);
        const end = pieces.find(piece => piece.end >= match.index + match[0].length);
        if (!start || !end || start === end) continue;
        const range = document.createRange();
        range.setStart(start.node, match.index - start.start);
        range.setEnd(end.node, match.index + match[0].length - end.start);
        range.deleteContents();
        range.insertNode(document.createTextNode(match[0]));
      }
    }
  }
  function renderPastedMath() {
    // Keep the typing position across KaTeX's replacement of text nodes.
    const selection = window.getSelection();
    const marker = document.createElement('span');
    marker.setAttribute('data-paste-caret', '');
    if (selection?.rangeCount && body.contains(selection.anchorNode)) {
      selection.getRangeAt(0).cloneRange().insertNode(marker);
    }
    try {
      joinSplitMath(body);
      renderMath(body);
    } finally {
      if (marker.isConnected) {
        const caret = document.createRange();
        caret.setStartAfter(marker);
        caret.collapse(true);
        selection.removeAllRanges();
        selection.addRange(caret);
        marker.remove();
      }
    }
  }
  body.addEventListener('paste', event => {
    const clipboard = event.clipboardData;
    if (!activeCard || !clipboard) return;
    const selection = window.getSelection();
    if (!selection?.rangeCount || !body.contains(selection.anchorNode) || !body.contains(selection.focusNode)) return;
    event.preventDefault();
    const rich = clipboard.getData('text/html');
    const text = clipboard.getData('text/plain');
    const html = (rich && sanitizeHTML(rich, {clipboard: true}).trim()) || (text && textAsHTML(text));
    if (!html) return;
    if (saveTimer) saveDocument(true);
    // Use the browser editing operation so block insertion splits paragraphs correctly.
    if (document.execCommand('insertHTML', false, html)) {
      renderPastedMath();
      saveDocument(true);
    }
    else status.textContent = 'No se pudo pegar en este punto. Probá dentro de un párrafo editable.';
  });
  body.addEventListener('click', event => {
    const href = sourceURL(event.target.closest('a[href]')?.getAttribute('href'));
    if (!href || !window.getSelection()?.isCollapsed) return;
    event.preventDefault();
    window.open(href, '_blank', 'noopener,noreferrer');
  });
  title.addEventListener('input', () => saveDocument());
  const closeButton = shell.querySelector('#docClose');
  const contextButton = shell.querySelector('#docUseContext');
  const clearContextButton = shell.querySelector('#docClearContext');
  closeButton.addEventListener('click', closeDocument);
  undoButton.addEventListener('mousedown', event => event.preventDefault());
  undoButton.addEventListener('click', undoDocument);
  shell.querySelector('#docBold').addEventListener('mousedown', event => event.preventDefault());
  shell.querySelector('#docItalic').addEventListener('mousedown', event => event.preventDefault());
  shell.querySelector('#docHighlight').addEventListener('mousedown', event => event.preventDefault());
  contextButton.addEventListener('mousedown', event => event.preventDefault());
  explainButton.addEventListener('mousedown', event => event.preventDefault());
  for (const button of [contextButton, askButton, explainButton]) {
    button.addEventListener('pointerdown', () => { pendingSelection = getSelectionSnapshot(); }, {capture: true});
  }
  contextButton.addEventListener('click', () => {
    const snapshot = getSelectionSnapshot() || pendingSelection;
    pendingSelection = null;
    if (!snapshot) {
      status.textContent = 'Seleccioná primero el fragmento que querés usar como contexto.';
      return;
    }
    if (!savedContexts.some(item => item.range.compareBoundaryPoints(Range.START_TO_START, snapshot.range) === 0 &&
        item.range.compareBoundaryPoints(Range.END_TO_END, snapshot.range) === 0)) savedContexts.push(snapshot);
    updateContextQuote();
    window.getSelection()?.removeAllRanges();
    status.textContent = `${savedContexts.length} fragmento(s) guardado(s). Seleccioná otro pasaje o pedí la aclaración.`;
  });
  clearContextButton.addEventListener('click', () => {
    clearContexts();
    if (getSelectionSnapshot()) window.getSelection().removeAllRanges();
    status.textContent = 'Contextos seleccionados quitados.';
  });

  askButton.addEventListener('mousedown', event => event.preventDefault());
  for (const [id, tag] of [['docHeading1','h1'],['docHeading2','h2'],['docHeading3','h3'],['docParagraph','p']]) {
    const button = shell.querySelector(`#${id}`);
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', () => {
      const selection = window.getSelection();
      if (!selection || !body.contains(selection.anchorNode)) {
        status.textContent = 'Ubicá el cursor dentro del documento para aplicar el formato.';
        return;
      }
      document.execCommand('formatBlock', false, tag);
      saveDocument(true);
    });
  }
  shell.querySelector('#docBold').addEventListener('click', () => { document.execCommand('bold'); saveDocument(); });
  shell.querySelector('#docItalic').addEventListener('click', () => { document.execCommand('italic'); saveDocument(); });
  shell.querySelector('#docHighlight').addEventListener('click', () => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !body.contains(selection.anchorNode) || !body.contains(selection.focusNode)) {
      status.textContent = 'Seleccioná primero el texto que querés resaltar.';
      return;
    }
    const range = selection.getRangeAt(0);
    const mark = document.createElement('mark');
    try {
      mark.append(range.extractContents());
      range.insertNode(mark);
      selection.removeAllRanges();
      saveDocument(true);
      status.textContent = 'Resaltado guardado.';
    } catch (error) {
      status.textContent = 'No se pudo resaltar esa selección; probá seleccionar unas palabras.';
    }
  });

  async function requestClarification(direct = false) {
    if (!activeCard) return;
    const material = documentSource().innerText.trim();
    if (!material) { status.textContent = 'Escribí o cargá algo de material primero.'; return; }
    const current = getSelectionSnapshot() || pendingSelection;
    pendingSelection = null;
    const contexts = [...savedContexts];
    if (current && !contexts.some(item => item.range.compareBoundaryPoints(Range.START_TO_START, current.range) === 0 &&
        item.range.compareBoundaryPoints(Range.END_TO_END, current.range) === 0)) contexts.push(current);
    const requestContext = contexts.at(-1);
    if (!requestContext) {
      status.textContent = 'Seleccioná el fragmento que querés aclarar. Para preguntas generales, usá el chat lateral.';
      return;
    }
    const {text: selected, range, target} = requestContext;
    const question = direct ? '' : questionInput.value.trim();
    const searchQuery = searchWeb.checked && (!direct || questionInput.value.trim()) ? questionInput.value.trim().slice(0, 400) : '';
    if (!direct && searchWeb.checked && !searchQuery) {
      status.textContent = 'Escribí la pregunta que querés buscar en internet.';
      questionInput.focus();
      return;
    }
    const requestCard = activeCard;
    const targetIsLive = () => activeCard === requestCard && contexts.every(item =>
      body.contains(item.target.container) && item.target.block.parentNode === item.target.container &&
      body.contains(item.range.commonAncestorContainer) && item.range.toString().trim() === item.text);
    if (!targetIsLive()) {
      clearContexts();
      status.textContent = 'El fragmento cambió; seleccionalo de nuevo.';
      return;
    }
    const config = window.StudyCanvas.getConfig();
    const selections = contexts.map((item, index) => `${index + 1}. ${item.text}`).join('\n\n');
    const selectedText = `\n\nFRAGMENTOS QUE EL ESTUDIANTE QUIERE ENTENDER (en orden):\n<fragmentos_seleccionados>\n${selections}\n</fragmentos_seleccionados>`;
    const focusedContext = `${material}\n\nFRAGMENTOS ELEGIDOS PARA ACLARAR:\n${selections}`;
    const userFocus = question ? `\n\nDuda concreta del estudiante: ${question}` : '';
    const prompt = String.raw`Sos una compañera de estudio. En español, aclará con precisión TODOS los fragmentos seleccionados y sus relaciones. Respondé en uno o dos párrafos sin título y sin repetir el material. Usá LaTeX delimitado: \( ... \) en línea y \[ ... \] para ecuaciones centradas. No inventes citas.` + userFocus + selectedText;
    askButton.disabled = true;
    explainButton.disabled = true;
    closeButton.disabled = true;
    status.textContent = searchQuery ? 'Buscando fuentes y preparando la aclaración…'
      : 'La aclaración se insertará justo después del pasaje seleccionado…';
    try {
      const response = await fetch('api/chat', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({model: config.model, prompt, context: focusedContext, search_query: searchQuery})
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
      if (!targetIsLive()) throw new Error('el fragmento cambió; seleccionalo de nuevo');
      const generated = document.createElement('div');
      generated.innerHTML = answerAsHTML(data.answer, data.sources, data.web_status);
      renderMath(generated);
      const clarification = generated.firstElementChild;
      enhanceClarifications(generated);
      if (!clarification?.textContent.trim()) throw new Error('la respuesta no contiene una aclaración');
      target.block.after(clarification);
      questionInput.value = '';
      saveDocument(true);
      clearContexts();
      if (getSelectionSnapshot()?.text === selected) window.getSelection().removeAllRanges();
      status.textContent = 'Aclaración insertada después del último pasaje señalado.';
    } catch (error) {
      status.textContent = `No se pudo completar la edición: ${error.message}`;
    } finally {
      askButton.disabled = false;
      explainButton.disabled = false;
      closeButton.disabled = false;
    }
  }
  askButton.addEventListener('click', () => requestClarification());
  explainButton.addEventListener('click', () => requestClarification(true));

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !shell.hidden && !closeButton.disabled) closeDocument();
  });
})();
