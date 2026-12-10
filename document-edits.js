(() => {
  function textRuns(root) {
    const blocks = 'p,div,section,h1,h2,h3,h4,h5,h6,blockquote,li,td,th,caption';
    const runs = [];
    let current = null;
    function walk(node, host) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (!node.length) return;
        if (/\\[\[(]|\$[^$]+\$|\$\$/.test(node.data)) { current = null; return; }
        if (!current || current.host !== host) {
          current = {host, nodes: [], text: ''};
          runs.push(current);
        }
        current.nodes.push(node);
        current.text += node.data;
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.matches('.ai-controls,.katex,.katex-display,.katex-error,br')) { current = null; return; }
        const block = node !== root && node.matches(blocks);
        if (block) current = null;
        for (const child of node.childNodes) walk(child, block ? node : host);
        if (block) current = null;
      }
    }
    walk(root, root);
    return runs.filter(run => run.text.trim());
  }

  function planChanges(edits, runs) {
    if (!Array.isArray(edits) || edits.length > 20) throw new Error('La propuesta no es válida.');
    const spans = new Map();
    return edits.map(({block, before, after, citations}) => {
      const run = runs[block - 1];
      if (!Number.isInteger(block) || !run || typeof before !== 'string' || !before.trim() ||
          typeof after !== 'string' || /[\n\r\0]/.test(after) || before === after) throw new Error('Cambio inválido.');
      const offset = run.text.indexOf(before);
      const limit = offset + before.length;
      const occupied = spans.get(block) || [];
      if (offset < 0 || run.text.indexOf(before, offset + 1) !== -1 || occupied.some(([a, b]) => offset < b && a < limit)) {
        throw new Error('Hay cambios ambiguos o superpuestos.');
      }
      occupied.push([offset, limit]);
      spans.set(block, occupied);
      // Keep unchanged prefix and suffix in their original text nodes and styles.
      const oldChars = [...before], newChars = [...after];
      let first = 0, last = 0;
      while (first < Math.min(oldChars.length, newChars.length) && oldChars[first] === newChars[first]) first++;
      while (last < Math.min(oldChars.length, newChars.length) - first && oldChars.at(-1 - last) === newChars.at(-1 - last)) last++;
      const prefix = oldChars.slice(0, first).join('');
      const suffix = oldChars.slice(oldChars.length - last).join('');
      return {block, run, before, after, prefix, suffix, citations, start: offset + prefix.length, end: limit - suffix.length,
        removed: before.slice(prefix.length, before.length - suffix.length), added: after.slice(prefix.length, after.length - suffix.length)};
    });
  }

  function applyChange({run, start, end, added}) {
    let offset = 0, inserted = false;
    for (let i = 0; i < run.nodes.length; i++) {
      const node = run.nodes[i], until = offset + node.length;
      if (!inserted && (start < until || i === run.nodes.length - 1)) {
        node.replaceData(start - offset, Math.max(0, Math.min(end, until) - start), added);
        inserted = true;
      } else if (inserted && offset < end) {
        node.deleteData(0, Math.min(end, until) - offset);
      }
      if (inserted && until >= end) break;
      offset = until;
    }
  }

  window.setupStudyCanvasEdits = ({shell, body, snapshot, save, afterApply}) => {
    const form = shell.querySelector('#docEditForm');
    const input = shell.querySelector('#docEditPrompt');
    const search = shell.querySelector('#docSearchWeb');
    const submit = shell.querySelector('#docEditAsk');
    const status = shell.querySelector('#docEditStatus');
    const review = shell.querySelector('#docEditReview');
    const changes = shell.querySelector('#docEditChanges');
    let pending = null, request = null;
    const current = () => JSON.stringify(snapshot());

    function clear() {
      if (request) request.abort();
      request = null;
      for (const change of pending?.plan || []) change.run.host.classList.remove('doc-edit-target');
      pending = null;
      changes.replaceChildren();
      review.hidden = true;
      submit.disabled = false;
    }
    function reset() { clear(); input.value = ''; status.textContent = ''; }

    form.addEventListener('submit', async event => {
      event.preventDefault();
      const prompt = input.value.trim();
      if (!prompt || pending || request) return;
      const runs = textRuns(body);
      if (!runs.length) { status.textContent = 'No hay texto editable para revisar.'; return; }
      const baseline = current();
      const controller = request = new AbortController();
      submit.disabled = true;
      const webSearch = search.checked;
      status.textContent = webSearch ? 'Buscando fuentes y preparando cambios…' : 'Preparando cambios…';
      try {
        const response = await fetch('api/document-edits', {
          method: 'POST', headers: {'Content-Type': 'application/json'}, signal: controller.signal,
          body: JSON.stringify({prompt, model: window.StudyCanvas.getConfig().model, blocks: runs.map(run => run.text), web_search: webSearch}),
        });
        const data = await response.json();
        if (request !== controller) return;
        if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
        if (baseline !== current()) throw new Error('El documento cambió. Pedí una nueva propuesta.');
        const plan = planChanges(data.edits, runs);
        const searchNote = !webSearch ? '' : data.web_status === 'unavailable' ? ' La búsqueda web no estuvo disponible.'
          : data.web_status !== 'ok' ? ' La búsqueda no devolvió fuentes.' : '';
        if (!plan.length) { status.textContent = 'No se propusieron cambios.' + searchNote; return; }
        const sources = new Map((data.sources || []).map(source => [source.id, source]));
        pending = {baseline, plan};
        for (const change of plan) {
          change.run.host.classList.add('doc-edit-target');
          const row = document.createElement('li');
          const removed = document.createElement('del');
          const added = document.createElement('ins');
          removed.textContent = change.removed;
          added.textContent = change.added;
          row.append(change.prefix);
          if (change.removed) row.append(removed);
          if (change.added) row.append(added);
          row.append(change.suffix);
          if (webSearch) {
            const refs = document.createElement('small');
            refs.className = 'doc-edit-sources';
            for (const id of Array.isArray(change.citations) ? change.citations : []) {
              const source = sources.get(id);
              if (!source || !/^https?:\/\//i.test(source.url)) continue;
              const link = document.createElement('a');
              link.href = source.url;
              link.textContent = source.title || source.url;
              link.target = '_blank';
              link.rel = 'noopener noreferrer';
              refs.append(refs.childElementCount ? ' · ' : 'Fuentes: ', link);
            }
            if (!refs.childElementCount) refs.textContent = 'Sin fuente citada.';
            row.append(refs);
          }
          changes.append(row);
        }
        review.hidden = false;
        status.textContent = `${plan.length} ${plan.length === 1 ? 'cambio pendiente' : 'cambios pendientes'}. Todavía no se guardó ninguno.` + searchNote;
        review.scrollIntoView({block: 'nearest'});
      } catch (error) {
        if (request === controller) status.textContent = error.message;
      } finally {
        if (request === controller) { request = null; submit.disabled = !!pending; }
      }
    });
    shell.querySelector('#docEditDiscard').addEventListener('click', () => {
      clear(); status.textContent = 'Propuesta descartada. El documento no cambió.';
    });
    shell.querySelector('#docEditAccept').addEventListener('click', () => {
      if (!pending) return;
      const {baseline, plan} = pending;
      const live = textRuns(body);
      if (baseline !== current() || plan.some(({block, run}) => !live[block - 1] ||
          live[block - 1].nodes.length !== run.nodes.length || live[block - 1].nodes.some((node, i) => node !== run.nodes[i]))) {
        clear(); status.textContent = 'El documento cambió. Pedí una nueva propuesta.'; return;
      }
      save();
      for (const change of [...plan].sort((a, b) => b.block - a.block || b.start - a.start)) applyChange(change);
      clear();
      afterApply();
      save();
      input.value = '';
      status.textContent = 'Cambios aplicados. Podés revertirlos con Deshacer.';
    });
    return {reset};
  };
})();
