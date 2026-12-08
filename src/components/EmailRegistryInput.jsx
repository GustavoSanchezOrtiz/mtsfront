import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Mail,
  ChevronDown,
  BookmarkPlus,
  Trash2,
  Check,
  User,
  Building2,
  Plus,
  X,
} from 'lucide-react';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const EmailRegistryInput = ({
  value = '',
  onChange,
  savedEmails = [],
  clienteId = null,
  contactName = '',
  onSelectSaved,
  onSaveNew,
  onEmailRegistered,
  onDeleteSaved,
  placeholder = 'Nombre de contacto o correo electrónico...',
  required = false,
  disabled = false,
  className = '',
  inputClassName = '',
  ariaLabel = 'Atención a (nombre o correo)',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newEmailInput, setNewEmailInput] = useState('');
  const [addFormError, setAddFormError] = useState(null);
  const [coords, setCoords] = useState({
    top: 0,
    bottom: 'auto',
    left: 0,
    width: 280,
    maxHeight: 320,
    openUp: false,
  });

  const containerRef = useRef(null);
  const dropdownRef = useRef(null);
  const newEmailInputRef = useRef(null);

  const trimmedValue = (value || '').trim();
  const normalizedValue = trimmedValue.toLowerCase();
  const isCurrentValueEmail = EMAIL_RE.test(normalizedValue);
  const parsedClientId = clienteId ? parseInt(clienteId, 10) : null;

  const updatePosition = () => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const vv = window.visualViewport;
    const vpWidth = vv?.width || window.innerWidth;
    const vpHeight = vv?.height || window.innerHeight;
    const vpLeft = vv?.offsetLeft || 0;
    const vpTop = vv?.offsetTop || 0;
    const margin = 10;
    const gap = 6;

    const spaceBelow = vpTop + vpHeight - rect.bottom - margin - gap;
    const spaceAbove = rect.top - vpTop - margin - gap;
    const desiredHeight = showAddForm ? 260 : 300;
    const openUp = spaceBelow < desiredHeight && spaceAbove > spaceBelow;

    const availableSpace = openUp ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(140, Math.min(340, Math.floor(availableSpace)));
    const safeWidth = Math.min(Math.max(rect.width, 250), Math.max(220, vpWidth - margin * 2));
    const safeLeft = Math.max(
      vpLeft + margin,
      Math.min(rect.left, vpLeft + vpWidth - safeWidth - margin)
    );

    setCoords({
      top: openUp ? 'auto' : Math.max(vpTop + margin, rect.bottom + gap),
      bottom: openUp ? Math.max(margin, window.innerHeight - rect.top + gap) : 'auto',
      left: safeLeft,
      width: safeWidth,
      maxHeight,
      openUp,
    });
  };

  useEffect(() => {
    if (!isOpen) return;
    updatePosition();

    const handleOutside = (e) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target) &&
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target)
      ) {
        setIsOpen(false);
        setShowAddForm(false);
        setAddFormError(null);
      }
    };
    const handleReposition = () => updatePosition();
    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        setShowAddForm(false);
        setAddFormError(null);
      }
    };

    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    window.visualViewport?.addEventListener('resize', handleReposition);
    window.visualViewport?.addEventListener('scroll', handleReposition);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
      window.visualViewport?.removeEventListener('resize', handleReposition);
      window.visualViewport?.removeEventListener('scroll', handleReposition);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen, showAddForm]);

  const { clientMatches, otherMatches, exactSaved } = useMemo(() => {
    const exact = savedEmails.find(
      (item) => (item.correo || '').toLowerCase() === normalizedValue
    );

    const filtered = savedEmails.filter((item) => {
      if (!normalizedValue) return true;
      return (
        (item.correo || '').toLowerCase().includes(normalizedValue) ||
        (item.nombre_contacto || '').toLowerCase().includes(normalizedValue) ||
        (item.cliente_nombre || '').toLowerCase().includes(normalizedValue)
      );
    });

    const forClient = [];
    const others = [];
    for (const item of filtered) {
      if (parsedClientId && item.cliente_id === parsedClientId) {
        forClient.push(item);
      } else {
        others.push(item);
      }
    }

    return {
      clientMatches: forClient,
      otherMatches: others,
      exactSaved: exact || null,
    };
  }, [savedEmails, normalizedValue, parsedClientId]);

  const canQuickSave = Boolean(onSaveNew && trimmedValue && !exactSaved);

  const openInlineAddForm = () => {
    setAddFormError(null);
    if (trimmedValue && !exactSaved) {
      setNewEmailInput(isCurrentValueEmail ? normalizedValue : trimmedValue);
    } else {
      setNewEmailInput('');
    }
    setIsOpen(true);
    setShowAddForm(true);
    setTimeout(() => newEmailInputRef.current?.focus(), 0);
  };

  const handleQuickSave = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!canQuickSave || isSaving) return;
    try {
      setIsSaving(true);
      const valueToSave = isCurrentValueEmail ? normalizedValue : trimmedValue;
      const saved = await onSaveNew({
        correo: valueToSave,
        nombre_contacto: isCurrentValueEmail ? contactName?.trim() || null : null,
        cliente_id: parsedClientId || null,
      });
      if (saved) onEmailRegistered?.(saved);
    } finally {
      setIsSaving(false);
    }
  };

  const handleInlineAddSubmit = async (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!onSaveNew || isSaving) return;

    const effectiveValue = newEmailInput.trim();
    if (!effectiveValue) {
      setAddFormError('Ingresa un nombre o correo electrónico.');
      return;
    }

    const isEmailEntry = EMAIL_RE.test(effectiveValue);
    const storedValue = isEmailEntry ? effectiveValue.toLowerCase() : effectiveValue;

    try {
      setIsSaving(true);
      setAddFormError(null);
      const saved = await onSaveNew({
        correo: storedValue,
        nombre_contacto: null,
        cliente_id: parsedClientId || null,
      });
      if (saved) {
        onEmailRegistered?.(saved);
      }
      if (!trimmedValue) {
        onChange?.(saved?.correo || storedValue);
      }
      setShowAddForm(false);
      setNewEmailInput('');
    } catch {
      setAddFormError('No se pudo guardar el registro.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (e, id) => {
    e.preventDefault();
    e.stopPropagation();
    if (!onDeleteSaved || deletingId) return;
    try {
      setDeletingId(id);
      await onDeleteSaved(id);
    } finally {
      setDeletingId(null);
    }
  };

  const handleSelectItem = (item) => {
    onChange?.(item.correo);
    onSelectSaved?.(item);
    setShowAddForm(false);
    setIsOpen(false);
  };

  const renderItem = (item) => {
    const isSelected = (item.correo || '').toLowerCase() === normalizedValue;
    const displayContactName =
      item.nombre_contacto &&
      item.nombre_contacto.trim().toLowerCase() !== (item.correo || '').trim().toLowerCase()
        ? item.nombre_contacto
        : null;
    return (
      <div
        key={item.id}
        role="option"
        aria-selected={isSelected}
        onClick={() => handleSelectItem(item)}
        className={`group flex items-center justify-between gap-2 px-3 py-2 rounded-lg cursor-pointer transition-colors ${
          isSelected
            ? 'bg-amber-500/15 text-amber-200 border border-amber-500/30'
            : 'hover:bg-zinc-800/80 text-zinc-200 border border-transparent'
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            {(item.correo || '').includes('@') ? (
              <Mail className="w-3 h-3 text-zinc-500 shrink-0" />
            ) : (
              <User className="w-3 h-3 text-zinc-500 shrink-0" />
            )}
            <span className="text-xs font-inter font-medium truncate">{item.correo}</span>
            {isSelected && <Check className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
          </div>
          {(displayContactName || item.cliente_nombre) && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-0.5 text-[10px] text-zinc-400 font-inter">
              {displayContactName && (
                <span className="inline-flex items-center gap-1 truncate max-w-[160px]">
                  <User className="w-2.5 h-2.5 text-zinc-500 shrink-0" />
                  <span className="truncate">{displayContactName}</span>
                </span>
              )}
              {item.cliente_nombre && (
                <span className="inline-flex items-center gap-1 truncate max-w-[150px]">
                  <Building2 className="w-2.5 h-2.5 text-zinc-500 shrink-0" />
                  <span className="truncate">{item.cliente_nombre}</span>
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[10px] font-inter text-zinc-500 bg-zinc-900 border border-zinc-800 px-1.5 py-0.5 rounded-md tabular-nums">
            {item.veces_enviado || 1} {item.veces_enviado === 1 ? 'envío' : 'envíos'}
          </span>
          {onDeleteSaved && (
            <button
              type="button"
              onClick={(e) => handleDelete(e, item.id)}
              disabled={deletingId === item.id}
              title="Eliminar del registro de correos"
              aria-label={`Eliminar ${item.correo} del registro`}
              className="p-1 rounded-md text-zinc-500 hover:text-rose-400 hover:bg-rose-950/50 transition-colors cursor-pointer disabled:opacity-40"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
    );
  };

  const hasAnyMatches = clientMatches.length > 0 || otherMatches.length > 0;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <Mail className="w-3.5 h-3.5 text-zinc-500 absolute left-3 pointer-events-none" />
        <input
          type="text"
          required={required}
          value={value}
          disabled={disabled}
          aria-label={ariaLabel}
          placeholder={placeholder}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            onChange?.(e.target.value);
            if (!isOpen) setIsOpen(true);
          }}
          className={`w-full h-9 pl-8 pr-16 bg-zinc-950/70 border border-zinc-800 rounded-xl text-xs font-inter text-zinc-200 placeholder-zinc-600 focus:border-amber-400 outline-none transition-colors disabled:opacity-50 ${inputClassName}`}
        />
        <div className="absolute right-1.5 flex items-center gap-0.5">
          {onSaveNew && (
            <button
              type="button"
              tabIndex={-1}
              disabled={disabled || isSaving}
              onClick={(e) => {
                if (canQuickSave) {
                  handleQuickSave(e);
                } else {
                  openInlineAddForm();
                }
              }}
              aria-label="Agregar correo al registro"
              title="Agregar correo al registro"
              className="p-1.5 rounded-lg text-amber-400 hover:text-amber-300 hover:bg-amber-500/10 transition-colors cursor-pointer disabled:opacity-40"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            onClick={() => setIsOpen((prev) => !prev)}
            aria-label="Mostrar correos enviados anteriormente"
            title="Correos enviados anteriormente"
            className="p-1 text-zinc-500 hover:text-zinc-200 transition-colors cursor-pointer disabled:opacity-40"
          >
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-150 ${isOpen ? 'rotate-180 text-amber-400' : ''}`}
            />
          </button>
        </div>
      </div>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={dropdownRef}
            role="listbox"
            style={{
              position: 'fixed',
              top: coords.top === 'auto' ? 'auto' : `${coords.top}px`,
              bottom: coords.bottom === 'auto' ? 'auto' : `${coords.bottom}px`,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              maxHeight: `${coords.maxHeight}px`,
              zIndex: 10020,
            }}
            className="bg-zinc-950 border border-zinc-800 rounded-xl shadow-2xl overflow-hidden flex flex-col"
          >
            {canQuickSave && (
              <div className="p-1.5 border-b border-zinc-800/80 bg-zinc-900/60 shrink-0">
                <button
                  type="button"
                  onClick={handleQuickSave}
                  disabled={isSaving}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-poppins font-medium transition-colors cursor-pointer disabled:opacity-50"
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <BookmarkPlus className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {isSaving ? 'Guardando...' : `Guardar "${trimmedValue}"`}
                    </span>
                  </span>
                  <span className="text-[10px] text-amber-400/80 shrink-0">Registro</span>
                </button>
              </div>
            )}

            <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-1 custom-scrollbar">
              {clientMatches.length > 0 && (
                <div className="space-y-0.5">
                  <p className="px-2 pt-1 pb-0.5 text-[10px] font-poppins font-semibold text-amber-400/90">
                    Usados con este cliente
                  </p>
                  {clientMatches.map(renderItem)}
                </div>
              )}

              {otherMatches.length > 0 && (
                <div className="space-y-0.5">
                  <p className="px-2 pt-1 pb-0.5 text-[10px] font-poppins font-semibold text-zinc-500">
                    {clientMatches.length > 0
                      ? 'Otros correos enviados anteriormente'
                      : 'Correos enviados anteriormente'}
                  </p>
                  {otherMatches.map(renderItem)}
                </div>
              )}

              {!hasAnyMatches && !canQuickSave && (
                <div className="px-3 py-3 text-center text-xs font-inter text-zinc-500">
                  {savedEmails.length === 0
                    ? 'Aún no hay correos guardados. Usa la opción inferior para registrar uno.'
                    : 'No hay coincidencias con ese nombre o correo en el registro.'}
                </div>
              )}
            </div>

            {onSaveNew && (
              <div className="p-2 border-t border-zinc-800/80 bg-zinc-900/50 shrink-0">
                {!showAddForm ? (
                  <button
                    type="button"
                    onClick={openInlineAddForm}
                    className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-amber-500/40 text-xs font-poppins font-medium text-amber-300 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>Agregar nombre o correo</span>
                  </button>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-poppins font-semibold text-amber-300">
                        Registrar contacto o correo
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAddForm(false);
                          setAddFormError(null);
                        }}
                        aria-label="Cerrar formulario de registro"
                        className="p-0.5 text-zinc-500 hover:text-zinc-200 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <input
                      ref={newEmailInputRef}
                      type="text"
                      value={newEmailInput}
                      onChange={(e) => {
                        setNewEmailInput(e.target.value);
                        if (addFormError) setAddFormError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleInlineAddSubmit();
                        }
                      }}
                      placeholder="Nombre o correo electrónico..."
                      className="w-full h-8 px-2.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs font-inter text-zinc-200 placeholder-zinc-600 focus:border-amber-400 outline-none"
                    />

                    {addFormError && (
                      <p className="text-[11px] font-inter text-rose-400">{addFormError}</p>
                    )}

                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setShowAddForm(false);
                          setAddFormError(null);
                        }}
                        disabled={isSaving}
                        className="h-7 px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] font-inter text-zinc-400 hover:text-zinc-200 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={handleInlineAddSubmit}
                        disabled={isSaving}
                        className="h-7 px-3 rounded-lg btn-mts-primary text-[11px] font-poppins font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {isSaving ? 'Guardando...' : 'Guardar'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};

export default EmailRegistryInput;
