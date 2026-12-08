export const CANTIDAD_UNITS = [
  { value: '', label: 'Solo número', tag: '—' },
  { value: 'piezas', label: 'Piezas', tag: 'pzas' },
  { value: 'metros cuadrados', label: 'Metros cuadrados', tag: 'm²' },
  { value: 'días', label: 'Días', tag: 'días' },
  { value: 'lotes', label: 'Lotes', tag: 'lotes' },
  { value: 'metro lineal', label: 'Metro lineal', tag: 'm.l.' },
];

export const getUnidadSelectOptions = (currentUnidad) => {
  const clean = typeof currentUnidad === 'string' ? currentUnidad.trim() : '';
  if (!clean || CANTIDAD_UNITS.some((u) => u.value === clean)) {
    return CANTIDAD_UNITS;
  }
  return [...CANTIDAD_UNITS, { value: clean, label: clean, tag: 'custom' }];
};

export const formatCantidadWithUnidad = (cantidad, unidad) => {
  const num = Number(cantidad);
  const cantText = Number.isFinite(num) ? String(num) : String(cantidad ?? '');
  const cleanUnit = typeof unidad === 'string' ? unidad.trim() : '';
  return cleanUnit ? `${cantText} ${cleanUnit}` : cantText;
};
