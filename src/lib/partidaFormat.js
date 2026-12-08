const DASH_LINE_RE = /^(?:[-–—])\s+(.*)$/;
const BULLET_LINE_RE = /^(?:[•*])\s+(.*)$/;
const ORDERED_LINE_RE = /^(\d+)\.\s+(.*)$/;

export const escapeHtml = (str = '') =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/**
 * Divide una línea en segmentos de texto normal y negrita (**texto**).
 */
export const parseInlineRuns = (line = '') => {
  const tokens = [];
  const source = String(line);
  const regex = /\*\*(.+?)\*\*/g;
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(source)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ text: source.slice(lastIndex, match.index), bold: false });
    }
    if (match[1]) {
      tokens.push({ text: match[1], bold: true });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < source.length) {
    tokens.push({ text: source.slice(lastIndex), bold: false });
  }

  if (tokens.length === 0) {
    tokens.push({ text: '', bold: false });
  }
  return tokens;
};

/**
 * Parsea la descripción de una partida en bloques estructurados:
 * - paragraph
 * - dash-list (líneas con '-' / '—' / '–')
 * - bullet-list (líneas con '•' / '*')
 * - ordered-list (líneas con '1. ', '2. ', etc.)
 */
export const parsePartidaBlocks = (text = '') => {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];

  for (const rawLine of lines) {
    const trimmedStart = rawLine.replace(/^\s+/, '');
    let m;

    if ((m = trimmedStart.match(DASH_LINE_RE))) {
      const last = blocks[blocks.length - 1];
      if (last && last.type === 'dash-list') {
        last.items.push(parseInlineRuns(m[1]));
      } else {
        blocks.push({ type: 'dash-list', items: [parseInlineRuns(m[1])] });
      }
      continue;
    }

    if ((m = trimmedStart.match(BULLET_LINE_RE))) {
      const last = blocks[blocks.length - 1];
      if (last && last.type === 'bullet-list') {
        last.items.push(parseInlineRuns(m[1]));
      } else {
        blocks.push({ type: 'bullet-list', items: [parseInlineRuns(m[1])] });
      }
      continue;
    }

    if ((m = trimmedStart.match(ORDERED_LINE_RE))) {
      const startNum = parseInt(m[1], 10) || 1;
      const last = blocks[blocks.length - 1];
      if (last && last.type === 'ordered-list') {
        last.items.push(parseInlineRuns(m[2]));
      } else {
        blocks.push({ type: 'ordered-list', start: startNum, items: [parseInlineRuns(m[2])] });
      }
      continue;
    }

    blocks.push({ type: 'paragraph', runs: parseInlineRuns(rawLine) });
  }

  return blocks;
};

const runsToSafeHtml = (runs) => {
  const html = runs
    .map((r) => (r.bold ? `<strong>${escapeHtml(r.text)}</strong>` : escapeHtml(r.text)))
    .join('');
  return html || '<br>';
};

/**
 * Convierte texto formateado de partida a HTML seguro para el editor contentEditable.
 */
export const partidaTextToEditorHtml = (text = '') => {
  if (!text) return '<div><br></div>';
  const blocks = parsePartidaBlocks(text);

  return blocks
    .map((block) => {
      if (block.type === 'dash-list') {
        const lis = block.items.map((runs) => `<li>${runsToSafeHtml(runs)}</li>`).join('');
        return `<ul data-list-type="dash">${lis}</ul>`;
      }
      if (block.type === 'bullet-list') {
        const lis = block.items.map((runs) => `<li>${runsToSafeHtml(runs)}</li>`).join('');
        return `<ul data-list-type="bullet">${lis}</ul>`;
      }
      if (block.type === 'ordered-list') {
        const lis = block.items.map((runs) => `<li>${runsToSafeHtml(runs)}</li>`).join('');
        const startAttr = block.start && block.start !== 1 ? ` start="${block.start}"` : '';
        return `<ol${startAttr}>${lis}</ol>`;
      }
      return `<div>${runsToSafeHtml(block.runs)}</div>`;
    })
    .join('');
};

const isBoldElement = (el) => {
  if (!el || el.nodeType !== 1) return false;
  const tag = el.tagName.toUpperCase();
  if (tag === 'STRONG' || tag === 'B') return true;
  const weight = el.style?.fontWeight;
  if (weight === 'bold' || weight === 'bolder' || parseInt(weight, 10) >= 600) {
    return true;
  }
  return false;
};

const serializeInlineNodes = (node, activeBold = false) => {
  if (!node) return '';
  if (node.nodeType === 3) {
    const val = (node.nodeValue || '').replace(/\u200B/g, '');
    if (!val) return '';
    return activeBold ? `**${val}**` : val;
  }
  if (node.nodeType !== 1) return '';

  const tag = node.tagName.toUpperCase();
  if (tag === 'BR') return '';

  const nextBold = activeBold || isBoldElement(node);
  let inner = '';
  for (const child of node.childNodes) {
    inner += serializeInlineNodes(child, nextBold);
  }
  return inner.replace(/\*\*\*\*/g, '');
};

const cleanInlineMarkdown = (raw) =>
  raw
    .replace(/\u00A0/g, ' ')
    .replace(/\*\*\s*\*\*/g, '')
    .replace(/\*\*([^*]+)\*\*\s*\*\*([^*]+)\*\*/g, '**$1 $2**')
    .replace(/\*\*\*\*/g, '');

/**
 * Serializa el DOM del editor contentEditable al formato estructurado de Partida.
 */
export const editorRootToPartidaText = (rootEl) => {
  if (!rootEl) return '';

  const outLines = [];

  const pushParagraphFromNode = (node) => {
    const line = cleanInlineMarkdown(serializeInlineNodes(node)).replace(/\s+$/g, '');
    outLines.push(line);
  };

  for (const child of rootEl.childNodes) {
    if (child.nodeType === 3) {
      const txt = (child.nodeValue || '').replace(/\u200B/g, '').trimEnd();
      if (txt) outLines.push(txt);
      continue;
    }
    if (child.nodeType !== 1) continue;

    const tag = child.tagName.toUpperCase();

    if (tag === 'UL') {
      const listType = child.getAttribute('data-list-type') === 'dash' ? 'dash' : 'bullet';
      const prefix = listType === 'dash' ? '- ' : '• ';
      const items = child.querySelectorAll(':scope > li');
      items.forEach((li) => {
        const text = cleanInlineMarkdown(serializeInlineNodes(li)).trim();
        outLines.push(`${prefix}${text}`);
      });
      continue;
    }

    if (tag === 'OL') {
      const startAttr = parseInt(child.getAttribute('start') || '1', 10) || 1;
      const items = child.querySelectorAll(':scope > li');
      items.forEach((li, index) => {
        const text = cleanInlineMarkdown(serializeInlineNodes(li)).trim();
        outLines.push(`${startAttr + index}. ${text}`);
      });
      continue;
    }

    if (tag === 'BR') {
      outLines.push('');
      continue;
    }

    // Bloques <div> o <p>: soportar múltiples <br> internos si el navegador los insertó
    const hasNestedBlocks = Array.from(child.childNodes).some(
      (n) => n.nodeType === 1 && ['DIV', 'P', 'UL', 'OL'].includes(n.tagName.toUpperCase())
    );
    if (hasNestedBlocks) {
      outLines.push(editorRootToPartidaText(child));
    } else {
      const rawHtml = child.innerHTML || '';
      if (rawHtml.includes('<br') && child.childNodes.length > 1) {
        let current = '';
        for (const sub of child.childNodes) {
          if (sub.nodeType === 1 && sub.tagName.toUpperCase() === 'BR') {
            outLines.push(cleanInlineMarkdown(current).replace(/\s+$/g, ''));
            current = '';
          } else {
            current += serializeInlineNodes(sub);
          }
        }
        if (current) {
          outLines.push(cleanInlineMarkdown(current).replace(/\s+$/g, ''));
        }
      } else {
        pushParagraphFromNode(child);
      }
    }
  }

  // Quitar líneas vacías sobrantes al final para mantener descripción limpia
  while (outLines.length > 0 && outLines[outLines.length - 1] === '') {
    outLines.pop();
  }

  return outLines.join('\n');
};

export const stripPartidaFormatting = (text = '') =>
  String(text || '').replace(/\*\*(.+?)\*\*/g, '$1');
