import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bold, List, ListOrdered, Minus } from 'lucide-react';
import WarmTooltip, { WarmTooltipGroup } from './WarmTooltip';
import {
  editorRootToPartidaText,
  partidaTextToEditorHtml,
} from '../lib/partidaFormat';
import './PartidaRichEditor.css';

const findClosestBlock = (node, root) => {
  let curr = node;
  while (curr && curr !== root) {
    if (
      curr.nodeType === 1 &&
      ['LI', 'DIV', 'P'].includes(curr.tagName.toUpperCase())
    ) {
      return curr;
    }
    curr = curr.parentNode;
  }
  return null;
};

const getActiveListType = (node, root) => {
  let curr = node;
  while (curr && curr !== root) {
    if (curr.nodeType === 1) {
      const tag = curr.tagName.toUpperCase();
      if (tag === 'OL') return 'ordered';
      if (tag === 'UL') {
        return curr.getAttribute('data-list-type') === 'dash' ? 'dash' : 'bullet';
      }
    }
    curr = curr.parentNode;
  }
  return null;
};

const createListElement = (listType) => {
  if (listType === 'ordered') {
    return document.createElement('ol');
  }
  const ul = document.createElement('ul');
  ul.setAttribute('data-list-type', listType === 'dash' ? 'dash' : 'bullet');
  return ul;
};

const placeCaretAtEnd = (el) => {
  if (!el) return;
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  sel.removeAllRanges();
  sel.addRange(range);
};

export const PartidaRichEditor = ({
  value = '',
  onChange,
  onPasteText,
  placeholder = 'Descripción técnica de la partida...',
  ariaLabel = 'Descripción técnica de la partida',
  className = '',
  minHeight = 76,
}) => {
  const editorRef = useRef(null);
  const lastSerializedRef = useRef(value || '');
  const [isEmpty, setIsEmpty] = useState(!(value || '').trim());
  const [activeState, setActiveState] = useState({
    bold: false,
    list: null,
  });

  // Sincronizar cambios externos en `value` (carga inicial, editar otra partida, reset)
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const normalized = value || '';
    if (normalized !== lastSerializedRef.current || el.innerHTML === '') {
      el.innerHTML = partidaTextToEditorHtml(normalized);
      lastSerializedRef.current = normalized;
      setIsEmpty(!normalized.trim());
    }
  }, [value]);

  const updateToolbarState = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) {
      return;
    }

    let bold = false;
    try {
      bold = document.queryCommandState('bold');
    } catch {
      bold = false;
    }
    const list = getActiveListType(sel.anchorNode, el);
    setActiveState({ bold, list });
  }, []);

  useEffect(() => {
    const onSelectionChange = () => updateToolbarState();
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, [updateToolbarState]);

  const emitChange = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const serialized = editorRootToPartidaText(el);
    lastSerializedRef.current = serialized;
    setIsEmpty(!serialized.trim());
    onChange?.(serialized);
    updateToolbarState();
  }, [onChange, updateToolbarState]);

  const ensureValidBlockStructure = () => {
    const el = editorRef.current;
    if (!el) return;
    if (!el.firstChild) {
      const div = document.createElement('div');
      div.innerHTML = '<br>';
      el.appendChild(div);
      placeCaretAtEnd(div);
    }
  };

  const toggleBold = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    ensureValidBlockStructure();
    try {
      document.execCommand('bold', false, null);
    } catch {
      // Ignorar en entornos sin execCommand
    }
    emitChange();
  };

  const toggleList = (targetType) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    ensureValidBlockStructure();

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    let anchorBlock = findClosestBlock(range.startContainer, el);

    // Si hay texto suelto directamente dentro del root, envolverlo en un <div>
    if (!anchorBlock) {
      const div = document.createElement('div');
      if (range.startContainer.nodeType === 3 && range.startContainer.parentNode === el) {
        const textNode = range.startContainer;
        el.replaceChild(div, textNode);
        div.appendChild(textNode);
      } else {
        div.innerHTML = el.innerHTML || '<br>';
        el.innerHTML = '';
        el.appendChild(div);
      }
      anchorBlock = div;
      placeCaretAtEnd(div);
    }

    const parentList = anchorBlock.closest('ul, ol');
    const currentType = parentList
      ? parentList.tagName.toUpperCase() === 'OL'
        ? 'ordered'
        : parentList.getAttribute('data-list-type') === 'dash'
          ? 'dash'
          : 'bullet'
      : null;

    if (currentType === targetType && parentList) {
      // Desactivar lista: convertir el <li> actual en <div> (dividiendo la lista si tiene hermanos)
      const items = Array.from(parentList.children).filter(
        (n) => n.tagName?.toUpperCase() === 'LI'
      );
      const idx = items.indexOf(anchorBlock);
      const before = items.slice(0, idx);
      const after = items.slice(idx + 1);

      const newDiv = document.createElement('div');
      newDiv.innerHTML = anchorBlock.innerHTML || '<br>';

      const frag = document.createDocumentFragment();
      if (before.length > 0) {
        const beforeList = createListElement(currentType);
        before.forEach((li) => beforeList.appendChild(li));
        frag.appendChild(beforeList);
      }
      frag.appendChild(newDiv);
      if (after.length > 0) {
        const afterList = createListElement(currentType);
        after.forEach((li) => afterList.appendChild(li));
        frag.appendChild(afterList);
      }

      parentList.replaceWith(frag);
      placeCaretAtEnd(newDiv);
      emitChange();
      return;
    }

    if (currentType && parentList && currentType !== targetType) {
      // Cambiar tipo de lista directamente sobre el contenedor actual
      const replacementList = createListElement(targetType);
      while (parentList.firstChild) {
        replacementList.appendChild(parentList.firstChild);
      }
      parentList.replaceWith(replacementList);
      placeCaretAtEnd(anchorBlock);
      emitChange();
      return;
    }

    // Convertir bloques seleccionados (o el bloque actual) a la lista destino
    const topBlocks = [];
    const childList = Array.from(el.childNodes);
    for (const child of childList) {
      if (child.nodeType !== 1 && child.nodeType !== 3) continue;
      if (range.intersectsNode(child)) {
        topBlocks.push(child);
      }
    }
    const blocksToConvert = topBlocks.length > 0 ? topBlocks : [anchorBlock];
    const newList = createListElement(targetType);
    let focusTargetLi = null;

    const firstNode = blocksToConvert[0];
    el.insertBefore(newList, firstNode);

    for (const blk of blocksToConvert) {
      if (blk.nodeType === 1 && ['UL', 'OL'].includes(blk.tagName.toUpperCase())) {
        const lis = Array.from(blk.querySelectorAll(':scope > li'));
        lis.forEach((li) => {
          newList.appendChild(li);
          focusTargetLi = li;
        });
        blk.remove();
      } else {
        const li = document.createElement('li');
        if (blk.nodeType === 3) {
          li.textContent = blk.nodeValue || '';
        } else {
          li.innerHTML = blk.innerHTML || '<br>';
        }
        newList.appendChild(li);
        focusTargetLi = li;
        blk.remove();
      }
    }

    if (focusTargetLi) {
      placeCaretAtEnd(focusTargetLi);
    }
    emitChange();
  };

  const handleKeyDown = (e) => {
    const isMod = e.metaKey || e.ctrlKey;

    if (isMod && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      toggleBold();
      return;
    }
    if (isMod && e.shiftKey && e.key === '8') {
      e.preventDefault();
      toggleList('bullet');
      return;
    }
    if (isMod && e.shiftKey && e.key === '7') {
      e.preventDefault();
      toggleList('ordered');
      return;
    }

    // Atajos naturales al inicio de línea al presionar Espacio: "-", "•", "1."
    if (e.key === ' ') {
      const el = editorRef.current;
      const sel = window.getSelection();
      if (el && sel && sel.isCollapsed && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        const block = findClosestBlock(range.startContainer, el);
        if (block && block.tagName.toUpperCase() !== 'LI') {
          const textBefore = (block.textContent || '').trim();
          if (textBefore === '-' || textBefore === '—') {
            e.preventDefault();
            block.innerHTML = '<br>';
            placeCaretAtEnd(block);
            toggleList('dash');
            return;
          }
          if (textBefore === '*' || textBefore === '•') {
            e.preventDefault();
            block.innerHTML = '<br>';
            placeCaretAtEnd(block);
            toggleList('bullet');
            return;
          }
          if (textBefore === '1.') {
            e.preventDefault();
            block.innerHTML = '<br>';
            placeCaretAtEnd(block);
            toggleList('ordered');
            return;
          }
        }
      }
    }
  };

  const handlePaste = (e) => {
    const plain = e.clipboardData?.getData('text/plain') || '';
    if (!plain) return;
    e.preventDefault();
    if (onPasteText && onPasteText(plain) === true) {
      return;
    }
    try {
      document.execCommand('insertText', false, plain);
    } catch {
      const el = editorRef.current;
      if (el) el.textContent += plain;
    }
    emitChange();
  };

  const btnClass = (isActive) =>
    `h-7 px-2 rounded-lg text-xs font-poppins font-medium inline-flex items-center justify-center gap-1 transition-all cursor-pointer select-none border ${
      isActive
        ? 'bg-amber-500/20 text-amber-300 border-amber-500/45 shadow-sm'
        : 'bg-zinc-900/90 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 border-zinc-800/90'
    }`;

  return (
    <div
      className={`rounded-xl border border-zinc-800 focus-within:border-amber-400 bg-zinc-900/60 transition-colors overflow-hidden ${className}`}
    >
      {/* Barra de formato con WarmTooltipGroup de React Bits */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 border-b border-zinc-800/80 bg-zinc-950/60">
        <WarmTooltipGroup delay={320} warmWindow={280} travel={280} lean={2}>
          <div className="flex items-center gap-1 flex-wrap" role="toolbar" aria-label="Formato de partida">
            <WarmTooltip
              content="Negritas"
              shortcut="⌘B"
              side="top"
              surfaceColor="#f4f4f5"
              inkColor="#18181b"
              size="sm"
            >
              <button
                type="button"
                aria-label="Negritas"
                aria-pressed={activeState.bold}
                onMouseDown={(e) => e.preventDefault()}
                onClick={toggleBold}
                className={btnClass(activeState.bold)}
              >
                <Bold className="w-3.5 h-3.5" />
              </button>
            </WarmTooltip>

            <span className="w-px h-4 bg-zinc-800 mx-0.5" aria-hidden="true" />

            <WarmTooltip
              content="Lista media línea"
              shortcut="—"
              side="top"
              surfaceColor="#f4f4f5"
              inkColor="#18181b"
              size="sm"
            >
              <button
                type="button"
                aria-label="Lista con media línea"
                aria-pressed={activeState.list === 'dash'}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => toggleList('dash')}
                className={btnClass(activeState.list === 'dash')}
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
            </WarmTooltip>

            <WarmTooltip
              content="Lista con puntos"
              shortcut="•"
              side="top"
              surfaceColor="#f4f4f5"
              inkColor="#18181b"
              size="sm"
            >
              <button
                type="button"
                aria-label="Lista con puntos"
                aria-pressed={activeState.list === 'bullet'}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => toggleList('bullet')}
                className={btnClass(activeState.list === 'bullet')}
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </WarmTooltip>

            <WarmTooltip
              content="Lista numerada"
              shortcut="1. 2."
              side="top"
              surfaceColor="#f4f4f5"
              inkColor="#18181b"
              size="sm"
            >
              <button
                type="button"
                aria-label="Lista numerada 1. 2."
                aria-pressed={activeState.list === 'ordered'}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => toggleList('ordered')}
                className={btnClass(activeState.list === 'ordered')}
              >
                <ListOrdered className="w-3.5 h-3.5" />
              </button>
            </WarmTooltip>
          </div>
        </WarmTooltipGroup>

        <span className="text-[10px] font-inter text-zinc-500 hidden sm:inline">
          Se adapta al PDF
        </span>
      </div>

      {/* Área editable auto-adaptable al contenido y modelo */}
      <div className="relative">
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label={ariaLabel}
          data-empty={isEmpty ? 'true' : 'false'}
          data-placeholder={placeholder}
          style={{ minHeight: `${minHeight}px` }}
          onInput={emitChange}
          onBlur={emitChange}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          className="partida-editor-surface w-full p-2.5 sm:p-3 text-xs font-poppins text-zinc-200 leading-relaxed max-h-[320px] overflow-y-auto custom-scrollbar"
        />
      </div>
    </div>
  );
};

export default PartidaRichEditor;
