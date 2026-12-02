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
        <button class="doc-back" id="docClose" type="button">← Volver al canvas</button>
        <span id="docSaveStatus" class="doc-save-status" role="status" aria-live="polite">Editor listo</span>
      </div>
      <input id="docTitle" class="doc-title-input" aria-label="Título del material" maxlength="300" />
      <div class="doc-tools">
        <div class="doc-format-tools" aria-label="Formato de texto">
          <button type="button" id="docBold" title="Negrita" aria-label="Negrita"><strong>B</strong></button>
          <button type="button" id="docItalic" title="Cursiva" aria-label="Cursiva"><em>I</em></button>
          <button type="button" id="docHighlight" title="Resaltar el texto seleccionado">Resaltar selección</button>
          <button type="button" id="docUseContext" title="Guardar el texto seleccionado como contexto para la IA">Usar como contexto</button>
        </div>
        <div class="doc-ai-tools">
          <input id="docQuestion" type="text" maxlength="1000" placeholder="Tu duda sobre el fragmento o qué querés ampliar…" aria-label="Duda o tema para ampliar" />
          <small class="doc-selection-hint">Seleccioná un fragmento y guardalo como contexto antes de escribir tu duda.</small>
          <div id="docContextQuote" class="doc-context-quote" hidden><span id="docContextText"></span><button id="docClearContext" type="button" aria-label="Quitar contexto seleccionado">Quitar</button></div>
          <button id="docAskAI" class="doc-ai-button" type="button">Aclarar en este punto</button>
        </div>
      </div>
    </header>
    <div class="doc-scroll"><article id="docBody" class="document-content" contenteditable="true" role="textbox" aria-multiline="true" spellcheck="true"></article></div>
  `;
  document.body.appendChild(shell);

  const body = shell.querySelector('#docBody');
  const title = shell.querySelector('#docTitle');
  const status = shell.querySelector('#docSaveStatus');
  const askButton = shell.querySelector('#docAskAI');
  let activeCard = null;
  let saveTimer = null;
  let selectionAtAsk = null;
  let selectionAtContext = null;
  let savedContext = null;
  const contextQuote = shell.querySelector('#docContextQuote');
  const contextText = shell.querySelector('#docContextText');
  const allowed = new Set(['p', 'br', 'h1', 'h2', 'h3', 'h4', 'strong', 'b', 'em', 'i', 'u', 'mark', 'ul', 'ol', 'li', 'blockquote', 'section', 'div', 'span']);
  const dropped = new Set(['script', 'style', 'iframe', 'object', 'svg', 'math']);

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  }

  function textAsHTML(value) {
    const text = String(value || '').replace(/\r\n?/g, '\n');
    if (!text) return '<p><br></p>';
    return text.split(/\n{2,}/).map(block => `<p>${escapeHTML(block).replace(/\n/g, '<br>')}</p>`).join('');
  }

  function sanitizeHTML(value) {
    const parsed = new DOMParser().parseFromString(String(value || ''), 'text/html');
    function cloneSafe(node) {
      if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.nodeValue || '');
      if (node.nodeType !== Node.ELEMENT_NODE) return document.createDocumentFragment();
      const tag = node.tagName.toLowerCase();
      if (dropped.has(tag)) return document.createDocumentFragment();
      const fragment = document.createDocumentFragment();
      if (!allowed.has(tag)) {
        for (const child of node.childNodes) fragment.append(cloneSafe(child));
        return fragment;
      }
      const clean = document.createElement(tag);
      if (tag === 'section' && node.getAttribute('class') === 'ai-enrichment') clean.className = 'ai-enrichment';
      for (const child of node.childNodes) clean.append(cloneSafe(child));
      fragment.append(clean);
      return fragment;
    }
    const clean = document.createElement('div');
    for (const child of parsed.body.childNodes) clean.append(cloneSafe(child));
    return clean.innerHTML;
  }

  function inlineMarkdown(value) {
    return escapeHTML(value)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
  }

  function answerAsHTML(answer) {
    const lines = String(answer || '').replace(/\r\n?/g, '\n').split('\n');
    const out = ['<section class="ai-enrichment"><h2>Versión aclarada y ampliaciones de IA</h2>'];
    let list = '';
    const closeList = () => { if (list) { out.push(`</${list}>`); list = ''; } };
    for (const line of lines) {
      const trimmed = line.trim();
      const bullet = trimmed.match(/^[-*]\s+(.+)/);
      const numbered = trimmed.match(/^\d+[.)]\s+(.+)/);
      const heading = trimmed.match(/^#{1,4}\s+(.+)/);
      if (!trimmed) { closeList(); continue; }
      if (heading) { closeList(); out.push(`<h3>${inlineMarkdown(heading[1])}</h3>`); continue; }
      if (bullet || numbered) {
        const wanted = bullet ? 'ul' : 'ol';
        if (list !== wanted) { closeList(); list = wanted; out.push(`<${list}>`); }
        out.push(`<li>${inlineMarkdown((bullet || numbered)[1])}</li>`);
        continue;
      }
      closeList();
      if (trimmed.startsWith('> ')) out.push(`<blockquote>${inlineMarkdown(trimmed.slice(2))}</blockquote>`);
      else out.push(`<p>${inlineMarkdown(trimmed)}</p>`);
    }
    closeList();
    out.push('</section>');
    return sanitizeHTML(out.join(''));
  }

  function enhanceClarifications(root = body) {
    root.querySelectorAll('.ai-enrichment').forEach(section => {
      if (section.querySelector('.ai-delete')) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ai-delete';
      button.contentEditable = 'false';
      button.textContent = 'Eliminar aclaración';
      button.setAttribute('aria-label', 'Eliminar esta aclaración de IA');
      button.addEventListener('mousedown', event => event.preventDefault());
      button.addEventListener('click', () => {
        section.remove();
        saveDocument(true);
        status.textContent = 'Aclaración eliminada y guardada.';
      });
      section.append(button);
    });
  }

  function updateContextQuote() {
    contextQuote.hidden = !savedContext;
    contextText.textContent = savedContext ? `Contexto seleccionado: “${savedContext.text.slice(0, 180)}${savedContext.text.length > 180 ? '…' : ''}”` : '';
    contextQuote.title = savedContext?.text || '';
  }

  function saveDocument(immediate = false) {
    if (!activeCard) return;
    clearTimeout(saveTimer);
    const commit = () => {
      if (!activeCard) return;
      const persisted = body.cloneNode(true);
      persisted.querySelectorAll('.ai-delete').forEach(button => button.remove());
      activeCard.querySelector('.card-title').textContent = title.value.trim() || 'Nota libre';
      activeCard.querySelector('textarea').value = persisted.innerText.replace(/\u00a0/g, ' ').trimEnd();
      activeCard.dataset.richHtml = sanitizeHTML(persisted.innerHTML);
      window.StudyCanvas.save();
      status.textContent = 'Guardando…';
      setTimeout(() => {
        if (activeCard) status.textContent = document.getElementById('status')?.textContent || 'Guardado';
      }, 800);
    };
    if (immediate) commit();
    else saveTimer = setTimeout(commit, 450);
  }

  function openDocument(card) {
    if (activeCard && activeCard !== card) saveDocument(true);
    activeCard = card;
    savedContext = null;
    selectionAtAsk = null;
    selectionAtContext = null;
    updateContextQuote();
    title.value = card.querySelector('.card-title').textContent;
    const stored = card.dataset.richHtml || '';
    body.innerHTML = sanitizeHTML(stored) || textAsHTML(card.querySelector('textarea').value);
    enhanceClarifications();
    shell.hidden = false;
    document.body.classList.add('document-open');
    status.textContent = 'Editá el texto; los cambios se guardan automáticamente.';
    requestAnimationFrame(() => body.focus({preventScroll: true}));
  }

  function closeDocument() {
    saveDocument(true);
    activeCard = null;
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
    button.textContent = 'Pantalla completa';
    button.setAttribute('aria-label', 'Abrir material a pantalla completa');
    button.title = 'Abrir en pantalla completa';
    button.addEventListener('click', event => { event.stopPropagation(); openDocument(card); });
    remove.before(button);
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
    const text = selection.toString().trim();
    return text ? {text, range: selection.getRangeAt(0).cloneRange()} : null;
  }

  function insertionBlock(range) {
    if (!range || !body.contains(range.startContainer)) return null;
    let node = range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer : range.startContainer.parentElement;
    while (node && node !== body) {
      if (node.matches('li')) return node.closest('ul,ol') || node;
      if (node.matches('p,h1,h2,h3,h4,blockquote')) return node;
      node = node.parentElement;
    }
    return null;
  }

  body.addEventListener('input', () => saveDocument());
  title.addEventListener('input', () => saveDocument());
  const closeButton = shell.querySelector('#docClose');
  const contextButton = shell.querySelector('#docUseContext');
  const clearContextButton = shell.querySelector('#docClearContext');
  closeButton.addEventListener('click', closeDocument);
  shell.querySelector('#docBold').addEventListener('mousedown', event => event.preventDefault());
  shell.querySelector('#docItalic').addEventListener('mousedown', event => event.preventDefault());
  shell.querySelector('#docHighlight').addEventListener('mousedown', event => event.preventDefault());
  contextButton.addEventListener('pointerdown', () => { selectionAtContext = getSelectionSnapshot(); }, {capture: true});
  contextButton.addEventListener('mousedown', event => event.preventDefault());
  contextButton.addEventListener('click', () => {
    savedContext = selectionAtContext || getSelectionSnapshot();
    selectionAtContext = null;
    if (!savedContext) {
      status.textContent = 'Seleccioná primero el fragmento que querés usar como contexto.';
      return;
    }
    updateContextQuote();
    status.textContent = 'Fragmento guardado como contexto. Ahora podés escribir tu duda y pedir una aclaración en ese punto.';
  });
  clearContextButton.addEventListener('click', () => {
    savedContext = null;
    updateContextQuote();
    status.textContent = 'Contexto seleccionado quitado.';
  });
  askButton.addEventListener('pointerdown', () => { selectionAtAsk = getSelectionSnapshot(); }, {capture: true});
  askButton.addEventListener('mousedown', event => event.preventDefault());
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

  askButton.addEventListener('click', async () => {
    if (!activeCard) return;
    const material = body.innerText.trim();
    if (!material) { status.textContent = 'Escribí o cargá algo de material primero.'; return; }
    const requestContext = savedContext || selectionAtAsk || getSelectionSnapshot();
    selectionAtAsk = null;
    const selected = requestContext?.text || '';
    const insertionRange = requestContext?.range?.cloneRange() || null;
    const question = shell.querySelector('#docQuestion').value.trim();
    const config = window.StudyCanvas.getConfig();
    const selectedText = selected ? `\n\nFRAGMENTO QUE EL ESTUDIANTE SEÑALÓ COMO SU DUDA PRINCIPAL:\n<fragmento_seleccionado>\n${selected}\n</fragmento_seleccionado>` : '';
    const focusedContext = selected ? `${material}\n\nFRAGMENTO ELEGIDO PARA ACLARAR:\n${selected}` : material;
    const userFocus = question ? `\n\nDuda concreta del estudiante: ${question}` : '';
    const prompt = `Sos una compañera de estudio. En español, aclará el material con precisión y sin inventar. El fragmento señalado es el punto exacto que el estudiante no entiende: explicá ese pasaje de forma clara, apoyándote en el contexto alrededor, y amplialo con la información necesaria. No repitas ni reescribas todo el documento. Si hay una selección, devolvé una aclaración breve y directamente aplicable a ese punto; podés agregar una sugerencia para expandir solo si aporta. Si no hay selección, aclará el documento completo y proponé qué expandir. La aclaración se insertará junto al pasaje seleccionado, no al final del documento.\n${userFocus}${selectedText}`;
    askButton.disabled = true;
    closeButton.disabled = true;
    status.textContent = selected
      ? `Contexto guardado (${selected.length} caracteres). La aclaración se insertará junto a ese pasaje…`
      : 'La compañera está revisando el documento completo…';
    try {
      const response = await fetch('api/chat', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({provider: config.provider, model: config.model, key: config.key, baseUrl: config.baseUrl, prompt, context: focusedContext})
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
      const generated = document.createElement('div');
      generated.innerHTML = answerAsHTML(data.answer);
      const clarification = generated.firstElementChild;
      enhanceClarifications(generated);
      const anchor = insertionBlock(insertionRange);
      if (anchor?.parentNode) anchor.after(clarification);
      else body.append(clarification);
      shell.querySelector('#docQuestion').value = '';
      saveDocument(true);
      savedContext = null;
      updateContextQuote();
      status.textContent = selected
        ? 'Aclaración insertada junto al pasaje señalado; podés editarla o eliminarla.'
        : 'Aclaración añadida al documento; podés editarla o eliminarla.';
    } catch (error) {
      status.textContent = `No se pudo completar la edición: ${error.message}`;
    } finally {
      askButton.disabled = false;
      closeButton.disabled = false;
    }
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !shell.hidden) closeDocument();
  });
})();
