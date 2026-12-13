(() => {
  const bareEquations = new Map([
    ['f(x) = sin(2πx)', String.raw`\[f(x) = \sin(2\pi x)\]`],
    ['f(z) = Σₙ₌₁^∞ aₙ e^(2πinz)', String.raw`\[f(z) = \sum_{n=1}^{\infty} a_n e^{2\pi i n z}\]`],
    ['aₘₙ = aₘ · aₙ', String.raw`\[a_{mn} = a_m \cdot a_n\]`],
    ['L(s,f) = Σₙ₌₁^∞ aₙ / nˢ = ∏ₚ primo (1 − aₚ p⁻ˢ + …)⁻¹', String.raw`\[L(s,f) = \sum_{n=1}^{\infty} \frac{a_n}{n^s} = \prod_{p\ \mathrm{prime}} (1 - a_p p^{-s} + \cdots)^{-1}\]`]
  ]);
  const subscript = {'₀':'0','₁':'1','₂':'2','₃':'3','₄':'4','₅':'5','₆':'6','₇':'7','₈':'8','₉':'9','ₐ':'a','ₑ':'e','ₕ':'h','ᵢ':'i','ⱼ':'j','ₖ':'k','ₗ':'l','ₘ':'m','ₙ':'n','ₒ':'o','ₚ':'p','ᵣ':'r','ₛ':'s','ₜ':'t'};
  const superscript = {'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9','ⁿ':'n','ˢ':'s','⁺':'+','⁻':'-'};

  function normalize(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      if (node.parentElement?.closest('.katex,.ai-delete')) continue;
      const original = node.nodeValue || '';
      const equation = original.trim().replace(/\s+/g, ' ');
      const exact = bareEquations.get(equation);
      if (exact) {
        const start = original.indexOf(original.trim());
        node.nodeValue = `${original.slice(0, start)}${exact}${original.slice(start + original.trim().length)}`;
        continue;
      }
      if (original.includes(String.raw`\(`) || original.includes(String.raw`\[`) || original.includes('$')) continue;
      let converted = original
        .replace(/sin\(2πx\)/g, String.raw`\(\sin(2\pi x)\)`)
        .replace(/Re\(s\)\s*=\s*1\/2/g, String.raw`\(\operatorname{Re}(s)=\frac12\)`)
        .replace(/ζ\(s\)/g, String.raw`\(\zeta(s)\)`);
      converted = converted.replace(/([A-Za-z])([₀-₉ₐ-ₜ]+)/gu, (_, base, index) => String.raw`\(${base}_{${[...index].map(ch => subscript[ch] || ch).join('')}}\)`);
      converted = converted.replace(/([A-Za-z0-9])([⁰¹²³⁴⁵⁶⁷⁸⁹ⁿˢ⁺⁻]+)/gu, (_, base, power) => String.raw`\(${base}^{${[...power].map(ch => superscript[ch] || ch).join('')}}\)`);
      node.nodeValue = converted;
    }
  }

  function wrapBareLatex(root) {
    // KaTeX auto-render ignores commands without math delimiters.
    // Wrap recognizable commands, but leave existing math regions untouched.
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    const wrapped = /\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g;
    const command = /\\(?:(?:mathbb|mathcal|mathfrak|mathbf|mathrm|mathsf|operatorname|text|frac|sqrt)\{[^{}]+\}|(?:to|mapsto|rightarrow|leftarrow|dashrightarrow|cdot|times|leq|geq|neq|infty|alpha|beta|gamma|delta|pi|lambda|sigma|cdots|ldots)\b)(?:[_^](?:\{[^{}]+\}|[A-Za-z0-9*]))?/g;
    for (const node of nodes) {
      if (node.parentElement?.closest('.katex,.ai-delete')) continue;
      const source = node.nodeValue || '';
      if (!source.includes('\\')) continue;
      const protectedSpans = [...source.matchAll(wrapped)].map(match => [match.index, match.index + match[0].length]);
      node.nodeValue = source.replace(command, (formula, offset) => {
        if (protectedSpans.some(([start, end]) => offset >= start && offset < end)) return formula;
        return String.raw`\(${formula}\)`;
      });
    }
  }

  function restore(root) {
    const toSource = (element, left, right) => {
      const annotation = element.querySelector('annotation[encoding="application/x-tex"]');
      if (annotation) element.replaceWith(document.createTextNode(`${left}${annotation.textContent}${right}`));
    };
    root.querySelectorAll('.katex-display').forEach(element => toSource(element, String.raw`\[`, String.raw`\]`));
    root.querySelectorAll('.katex').forEach(element => {
      if (!element.closest('.katex-display')) toSource(element, String.raw`\(`, String.raw`\)`);
    });
  }

  function renderChatAnswer(element, text) {
    // Never treat model output as HTML. KaTeX only processes text nodes.
    element.textContent = text;
    if (window.renderMathInElement) window.renderMathInElement(element, {
      throwOnError: false,
      strict: 'ignore',
      trust: false,
      delimiters: [
        {left: '$$', right: '$$', display: true},
        {left: String.raw`\[`, right: String.raw`\]`, display: true},
        {left: String.raw`\(`, right: String.raw`\)`, display: false},
        {left: '$', right: '$', display: false}
      ]
    });
  }

  window.StudyCanvasMath = {normalize, wrapBareLatex, restore, renderChatAnswer};
})();
