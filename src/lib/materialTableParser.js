const SUMMARY_ROW_RE = /^(total|subtotal|sub-total|iva|i\.v\.a\.|gran\s+total|importe\s+total|suma)\b/i;
const NUMERIC_TOKEN_RE = /^\$?\s*([\d,]+(?:\.\d+)?)\s*(?:pzas?|pz)?$/i;

const parseNumericCell = (cell) => {
  const raw = String(cell || '').trim();
  if (!raw) return null;
  if (/["'′″×/]|kg\/m/i.test(raw)) return null;
  const match = raw.match(NUMERIC_TOKEN_RE);
  if (!match) return null;
  const num = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(num)) return null;
  return {
    value: num,
    hasCurrency: raw.includes('$'),
  };
};

const splitRowColumns = (line) => {
  if (line.includes('\t')) {
    return line
      .split('\t')
      .map((c) => c.trim())
      .filter((c) => c.length > 0);
  }

  const multiSpace = line
    .split(/\s{2,}/)
    .map((c) => c.trim())
    .filter((c) => c.length > 0);
  if (multiSpace.length >= 2) {
    return multiSpace;
  }

  // Fallback para texto pegado con un solo espacio antes de columnas numéricas finales
  const trailingMatch = line.match(
    /^(.+?)\s+((?:\$?\s*[\d,]+(?:\.\d+)?)(?:\s+\$?\s*[\d,]+(?:\.\d+)?){0,3})$/
  );
  if (trailingMatch) {
    const desc = trailingMatch[1].trim();
    const nums = trailingMatch[2].trim().split(/\s+/);
    return [desc, ...nums];
  }

  return [line.trim()];
};

/**
 * Parsea texto tabular de materiales (Excel, Google Sheets, tablas web) de forma determinista sin IA.
 * @param {string} rawText
 * @param {'auto'|'div_total'|'col3'} priceMode
 */
export const parseMaterialTable = (rawText = '', priceMode = 'auto') => {
  const lines = String(rawText || '').replace(/\r\n?/g, '\n').split('\n');
  const items = [];
  const skippedLines = [];
  let inferredColumnMeaning = 'col3'; // 'col3' | 'div_total'

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    if (SUMMARY_ROW_RE.test(trimmed)) {
      skippedLines.push({ line: trimmed, reason: 'summary' });
      continue;
    }

    const cols = splitRowColumns(rawLine);
    if (cols.length < 2) {
      skippedLines.push({ line: trimmed, reason: 'no_columns' });
      continue;
    }

    // Extraer tokens numéricos desde el final hacia la izquierda
    const trailingNums = [];
    for (let i = cols.length - 1; i >= 1; i--) {
      const parsed = parseNumericCell(cols[i]);
      if (!parsed) break;
      trailingNums.unshift(parsed);
    }

    if (trailingNums.length === 0) {
      skippedLines.push({ line: trimmed, reason: 'header_or_text' });
      continue;
    }

    const descCols = cols.slice(0, cols.length - trailingNums.length);
    const descripcion = descCols.join(' ').trim();
    if (!descripcion || SUMMARY_ROW_RE.test(descripcion)) {
      skippedLines.push({ line: trimmed, reason: 'summary_or_empty_desc' });
      continue;
    }

    let cantidad = 1;
    let precioUnitario = 0;
    let col3Value = null;
    let col4Value = null;

    if (trailingNums.length === 1) {
      if (trailingNums[0].hasCurrency) {
        cantidad = 1;
        precioUnitario = trailingNums[0].value;
      } else {
        cantidad = trailingNums[0].value > 0 ? trailingNums[0].value : 1;
        precioUnitario = 0;
      }
    } else if (trailingNums.length === 2) {
      cantidad = trailingNums[0].value > 0 ? trailingNums[0].value : 1;
      precioUnitario = trailingNums[1].value;
      col3Value = trailingNums[1].value;
    } else {
      cantidad = trailingNums[0].value > 0 ? trailingNums[0].value : 1;
      col3Value = trailingNums[1].value;
      col4Value = trailingNums[trailingNums.length - 1].value;

      const looksLikeDirectPU =
        Math.abs(cantidad * col3Value - col4Value) <= Math.max(1, col4Value * 0.02);

      if (priceMode === 'col3') {
        precioUnitario = col3Value;
      } else if (priceMode === 'div_total') {
        precioUnitario = col4Value / cantidad;
        inferredColumnMeaning = 'div_total';
      } else if (looksLikeDirectPU) {
        precioUnitario = col3Value;
      } else {
        precioUnitario = col4Value / cantidad;
        inferredColumnMeaning = 'div_total';
      }
    }

    items.push({
      descripcion,
      cantidad: Number(cantidad.toFixed(2)),
      precio_unitario: Number(precioUnitario.toFixed(2)),
      rawCol3: col3Value,
      rawCol4: col4Value,
    });
  }

  return {
    items,
    skippedLines,
    inferredColumnMeaning,
  };
};

export const looksLikeMaterialTablePaste = (text = '') => {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return false;
  const { items } = parseMaterialTable(text);
  return items.length >= 2;
};
