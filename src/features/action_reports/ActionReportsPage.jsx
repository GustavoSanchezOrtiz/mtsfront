import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Spinner } from '@heroui/react';
import {
  ClipboardCheck,
  Search,
  Plus,
  ArrowDownToLine,
  Pencil,
  Trash2,
  Eye,
  X,
  CheckCircle2,
  AlertCircle,
  LayoutGrid,
  List,
  ImagePlus,
  ArrowUp,
  ArrowDown,
  MapPin,
  Calendar,
  Building2,
  FileText,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';
import apiClient from '../../lib/axios';
import PartidaRichEditor from '../../components/PartidaRichEditor';
import FormattedPartidaText from '../../components/FormattedPartidaText';
import {
  QuotesGridSkeleton,
  QuotesTableSkeleton,
  MobileCardsSkeleton,
} from '../../components/Skeleton';
import logoMts from '../../assets/logo.svg';
import logoYazakyBlanco from '../../assets/yazakylogoblanco.svg';

const MESES_ES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

const formatFechaCorta = (isoDate) => {
  if (!isoDate) return '—';
  const parts = String(isoDate).split('T')[0].split('-');
  if (parts.length !== 3) return isoDate;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  if (!year || monthIdx < 0 || monthIdx > 11 || !day) return isoDate;
  return `${day} de ${MESES_ES[monthIdx]} de ${year}`;
};

const getTodayIso = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const buildDefaultFinalSections = () => [
  { uid: `sec-mejoras-${Date.now()}-1`, titulo: 'Resumen de mejoras', contenido: '', incluir: true },
  { uid: `sec-obs-${Date.now()}-2`, titulo: 'Observaciones', contenido: '', incluir: true },
];

/**
 * Redimensiona y normaliza en el navegador cualquier foto/imagen (JPG/PNG/WebP/HEIC convertido)
 * a un JPEG nítido de máximo 1400 px para cargas rápidas incluso desde móvil PWA.
 */
const compressImageFileToDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`No se pudo leer el archivo ${file.name}`));
    reader.onload = () => {
      const src = reader.result;
      const img = new Image();
      img.onerror = () => reject(new Error(`El archivo ${file.name} no es una imagen válida.`));
      img.onload = () => {
        const maxSide = 1400;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(src));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.src = String(src);
    };
    reader.readAsDataURL(file);
  });

const ProtectedReportImage = ({ src, archivoUrl, alt, className }) => {
  const [resolvedSrc, setResolvedSrc] = useState(src || null);

  useEffect(() => {
    if (src) {
      setResolvedSrc(src);
      return undefined;
    }
    if (!archivoUrl) {
      setResolvedSrc(null);
      return undefined;
    }

    let cancelled = false;
    let objectUrl = null;
    apiClient
      .get(archivoUrl, { responseType: 'blob' })
      .then((res) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(res.data);
        setResolvedSrc(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setResolvedSrc(null);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src, archivoUrl]);

  if (!resolvedSrc) {
    return (
      <div className="w-full h-full flex items-center justify-center text-[11px] text-zinc-500">
        <Spinner size="sm" color="warning" />
      </div>
    );
  }
  return <img src={resolvedSrc} alt={alt} className={className} />;
};

export const ActionReportsPage = () => {
  const [reports, setReports] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState('grid');
  const [toastMessage, setToastMessage] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);

  // Modal Crear / Editar (Wizard 3 pasos)
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingReportId, setEditingReportId] = useState(null);
  const [currentStep, setCurrentStep] = useState(1);
  const [isSaving, setIsSaving] = useState(false);
  const [saveProgressText, setSaveProgressText] = useState('');
  const [formError, setFormError] = useState(null);
  const [deletedImageIds, setDeletedImageIds] = useState([]);
  const [isProcessingFiles, setIsProcessingFiles] = useState(false);

  const [reportForm, setReportForm] = useState({
    empresa: 'mts',
    ubicacion: '',
    nombre_reporte: '',
    fecha: getTodayIso(),
    imagenes: [],
    secciones_finales: buildDefaultFinalSections(),
  });

  // Modal Detalle
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  const showToast = (msg) => {
    setToastMessage(msg);
    window.setTimeout(() => setToastMessage(null), 3200);
  };

  useEffect(() => {
    if (isModalOpen || selectedDetail) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isModalOpen, selectedDetail]);

  const fetchReports = async () => {
    try {
      setIsLoading(true);
      setError(null);
      const res = await apiClient.get('/reportes-accion/?skip=0&limit=100');
      setReports(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('Error al cargar reportes de acción:', err);
      setError('No se pudo cargar la lista de reportes de acción.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchReports();
  }, []);

  const filteredReports = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return reports;
    return reports.filter(
      (r) =>
        (r.nombre_reporte || '').toLowerCase().includes(q) ||
        (r.ubicacion || '').toLowerCase().includes(q) ||
        (r.empresa || '').toLowerCase().includes(q)
    );
  }, [reports, searchTerm]);

  const handleOpenCreate = () => {
    setEditingReportId(null);
    setDeletedImageIds([]);
    setCurrentStep(1);
    setFormError(null);
    setSaveProgressText('');
    setReportForm({
      empresa: 'mts',
      ubicacion: '',
      nombre_reporte: '',
      fecha: getTodayIso(),
      imagenes: [],
      secciones_finales: buildDefaultFinalSections(),
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = async (reportSummary) => {
    try {
      setSelectedDetail(null);
      setIsLoading(true);
      const res = await apiClient.get(`/reportes-accion/${reportSummary.id}`);
      const full = res.data;

      setEditingReportId(full.id);
      setDeletedImageIds([]);
      setCurrentStep(1);
      setFormError(null);
      setSaveProgressText('');

      const existingSections = Array.isArray(full.secciones_finales)
        ? full.secciones_finales.map((sec, idx) => ({
            uid: `sec-loaded-${idx}-${Date.now()}`,
            titulo: sec.titulo || '',
            contenido: sec.contenido || '',
            incluir: sec.incluir !== false,
          }))
        : [];

      setReportForm({
        empresa: full.empresa || 'mts',
        ubicacion: full.ubicacion || '',
        nombre_reporte: full.nombre_reporte || '',
        fecha: full.fecha ? String(full.fecha).split('T')[0] : getTodayIso(),
        imagenes: Array.isArray(full.imagenes)
          ? full.imagenes.map((im) => ({
              uid: `img-${im.id}`,
              id: im.id,
              archivo_url: im.archivo_url,
              imagen_ruta: im.imagen_ruta,
              descripcion: im.descripcion || '',
              isNew: false,
            }))
          : [],
        secciones_finales: existingSections,
      });
      setIsModalOpen(true);
    } catch (err) {
      console.error('Error al cargar reporte para edición:', err);
      showToast('No se pudo cargar el reporte seleccionado.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenDetail = async (reportSummary) => {
    try {
      setSelectedDetail({ ...reportSummary, imagenes: [] });
      setIsLoadingDetail(true);
      const res = await apiClient.get(`/reportes-accion/${reportSummary.id}`);
      setSelectedDetail(res.data);
    } catch (err) {
      console.error('Error al obtener detalle del reporte:', err);
      showToast('No se pudo cargar el detalle completo del reporte.');
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const handleDownloadPdf = async (reportId, reportName) => {
    try {
      setDownloadingId(reportId);
      const res = await apiClient.get(`/reportes-accion/${reportId}/pdf`, {
        responseType: 'blob',
      });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      const safeName = String(reportName || `Reporte_${reportId}`).replace(
        /[^a-zA-Z0-9_-]/g,
        '_'
      );
      link.href = url;
      link.setAttribute('download', `Reporte_Accion_${safeName}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error al generar PDF de reporte:', err);
      showToast('Error al generar el PDF del reporte.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDeleteReport = async (reportId, reportName) => {
    if (!window.confirm(`¿Eliminar el reporte "${reportName}"?`)) return;
    try {
      await apiClient.delete(`/reportes-accion/${reportId}`);
      if (selectedDetail?.id === reportId) {
        setSelectedDetail(null);
      }
      showToast('Reporte eliminado correctamente.');
      fetchReports();
    } catch (err) {
      console.error('Error al eliminar reporte:', err);
      showToast('No se pudo eliminar el reporte.');
    }
  };

  // Manejo de carga múltiple de imágenes
  const handleSelectImageFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    try {
      setIsProcessingFiles(true);
      setFormError(null);
      const newItems = [];
      for (const file of files) {
        if (!file.type.startsWith('image/')) continue;
        const dataUrl = await compressImageFileToDataUrl(file);
        newItems.push({
          uid: `new-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          id: null,
          imagen_data_url: dataUrl,
          descripcion: '',
          isNew: true,
        });
      }
      if (newItems.length > 0) {
        setReportForm((prev) => ({
          ...prev,
          imagenes: [...prev.imagenes, ...newItems],
        }));
      }
    } catch (err) {
      console.error('Error procesando imágenes:', err);
      setFormError(err.message || 'Ocurrió un error al procesar una de las imágenes.');
    } finally {
      setIsProcessingFiles(false);
    }
  };

  const handleUpdateImageDesc = (idx, value) => {
    setReportForm((prev) => {
      const updated = [...prev.imagenes];
      if (!updated[idx]) return prev;
      updated[idx] = { ...updated[idx], descripcion: value };
      return { ...prev, imagenes: updated };
    });
  };

  const handleMoveImage = (idx, direction) => {
    const target = idx + direction;
    setReportForm((prev) => {
      if (target < 0 || target >= prev.imagenes.length) return prev;
      const updated = [...prev.imagenes];
      const [moved] = updated.splice(idx, 1);
      updated.splice(target, 0, moved);
      return { ...prev, imagenes: updated };
    });
  };

  const handleRemoveImage = (idx) => {
    const target = reportForm.imagenes[idx];
    if (target?.id) {
      setDeletedImageIds((prev) => Array.from(new Set([...prev, target.id])));
    }
    setReportForm((prev) => ({
      ...prev,
      imagenes: prev.imagenes.filter((_, i) => i !== idx),
    }));
  };

  // Manejo de secciones finales editables ("Resumen de mejoras", "Observaciones", etc.)
  const handleAddFinalSection = (presetTitle = '') => {
    setReportForm((prev) => ({
      ...prev,
      secciones_finales: [
        ...prev.secciones_finales,
        {
          uid: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          titulo: presetTitle,
          contenido: '',
          incluir: true,
        },
      ],
    }));
  };

  const handleUpdateFinalSection = (idx, field, value) => {
    setReportForm((prev) => {
      const updated = [...prev.secciones_finales];
      if (!updated[idx]) return prev;
      updated[idx] = { ...updated[idx], [field]: value };
      return { ...prev, secciones_finales: updated };
    });
  };

  const handleRemoveFinalSection = (idx) => {
    setReportForm((prev) => ({
      ...prev,
      secciones_finales: prev.secciones_finales.filter((_, i) => i !== idx),
    }));
  };

  const handleNextStep1 = () => {
    if (!reportForm.ubicacion.trim()) {
      setFormError('Ingresa la ubicación del reporte (ej. Yazaky Planta 1).');
      return;
    }
    if (!reportForm.nombre_reporte.trim()) {
      setFormError('Ingresa el nombre del reporte.');
      return;
    }
    if (!reportForm.fecha) {
      setFormError('Selecciona la fecha del reporte.');
      return;
    }
    setFormError(null);
    setCurrentStep(2);
  };

  const handleSaveReport = async ({ downloadPdfAfter = false } = {}) => {
    if (!reportForm.ubicacion.trim() || !reportForm.nombre_reporte.trim() || !reportForm.fecha) {
      setFormError('Completa la ubicación, nombre del reporte y fecha en el Paso 1.');
      setCurrentStep(1);
      return;
    }

    try {
      setIsSaving(true);
      setFormError(null);
      setSaveProgressText('Guardando datos del reporte...');

      const payload = {
        empresa: reportForm.empresa,
        ubicacion: reportForm.ubicacion.trim(),
        nombre_reporte: reportForm.nombre_reporte.trim(),
        fecha: reportForm.fecha,
        secciones_finales: reportForm.secciones_finales.map((s) => ({
          titulo: (s.titulo || '').trim(),
          contenido: (s.contenido || '').trim(),
          incluir: Boolean(s.incluir),
        })),
      };

      let targetReportId = editingReportId;
      if (editingReportId) {
        await apiClient.put(`/reportes-accion/${editingReportId}`, payload);
        for (const delImgId of deletedImageIds) {
          try {
            await apiClient.delete(`/reportes-accion/${editingReportId}/imagenes/${delImgId}`);
          } catch (err) {
            console.warn(`Error al eliminar imagen ${delImgId}:`, err);
          }
        }
      } else {
        const res = await apiClient.post('/reportes-accion/', payload);
        targetReportId = res.data.id;
      }

      const totalImgs = reportForm.imagenes.length;
      for (let i = 0; i < totalImgs; i++) {
        const img = reportForm.imagenes[i];
        setSaveProgressText(`Sincronizando imagen ${i + 1} de ${totalImgs}...`);
        if (img.id) {
          await apiClient.put(`/reportes-accion/${targetReportId}/imagenes/${img.id}`, {
            descripcion: (img.descripcion || '').trim(),
            orden: i,
          });
        } else {
          await apiClient.post(`/reportes-accion/${targetReportId}/imagenes`, {
            imagen_data_url: img.imagen_data_url,
            descripcion: (img.descripcion || '').trim(),
            orden: i,
          });
        }
      }

      setIsModalOpen(false);
      setEditingReportId(null);
      setDeletedImageIds([]);
      await fetchReports();

      if (downloadPdfAfter) {
        showToast('Reporte guardado. Generando PDF...');
        await handleDownloadPdf(targetReportId, payload.nombre_reporte);
      } else {
        showToast(
          editingReportId
            ? 'Reporte de acción actualizado con éxito.'
            : 'Reporte de acción creado con éxito.'
        );
      }
    } catch (err) {
      console.error('Error al guardar reporte:', err);
      const detail = err.response?.data?.detail;
      setFormError(
        typeof detail === 'string'
          ? detail
          : 'No se pudo guardar el reporte de acción. Verifica los datos.'
      );
    } finally {
      setIsSaving(false);
      setSaveProgressText('');
    }
  };

  const totalPdfSheets = Math.max(1, Math.ceil(reportForm.imagenes.length / 4));

  return (
    <div className="space-y-6 pb-12 font-poppins">
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-[10000] bg-amber-400 text-zinc-950 font-semibold px-4 py-2.5 rounded-xl shadow-2xl text-xs flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-150">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Encabezado Principal */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4 pb-2 border-b border-zinc-800/40">
        <div className="space-y-0.5 sm:space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white flex items-center gap-2.5 font-heading">
            Reportes de Acción
          </h1>
          <p className="hidden sm:block text-xs sm:text-sm text-zinc-400">
            Genera reportes fotográficos estandarizados (4 imágenes por hoja) con encabezado MTS o Yazaky.
          </p>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3 w-full lg:w-auto">
          <div className="relative flex-1 sm:w-80 lg:w-96">
            <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por nombre o ubicación..."
              className="w-full bg-zinc-900/90 border border-zinc-800 focus:border-zinc-700 text-sm sm:text-xs text-zinc-200 placeholder-zinc-500 rounded-xl pl-9 pr-8 py-2.5 sm:py-2 outline-none transition-all"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 p-1"
                title="Limpiar búsqueda"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="hidden sm:flex items-center p-0.5 bg-zinc-900 border border-zinc-800 rounded-xl">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`px-2.5 py-1.5 rounded-lg text-xs transition-colors flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-zinc-800 text-white shadow-sm font-medium'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
              title="Vista en Tarjetas"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="text-[11px] hidden xl:inline">Tarjetas</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-2.5 py-1.5 rounded-lg text-xs transition-colors flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-zinc-800 text-white shadow-sm font-medium'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
              title="Vista en Tabla"
            >
              <List className="w-3.5 h-3.5" />
              <span className="text-[11px] hidden xl:inline">Tabla</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleOpenCreate}
            className="btn-mts-primary h-10 sm:h-9 px-3.5 sm:px-4 text-xs sm:text-[11px] font-semibold flex items-center gap-1.5 rounded-xl shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo Reporte</span>
          </button>
        </div>
      </div>

      {/* Estado de Error */}
      {error && (
        <div className="p-4 rounded-2xl bg-rose-950/30 border border-rose-900/50 text-rose-300 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={fetchReports}
            className="px-3 py-1.5 rounded-lg bg-rose-900/40 hover:bg-rose-900/60 text-white text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reintentar</span>
          </button>
        </div>
      )}

      {/* Listado */}
      {isLoading ? (
        <div className="space-y-4">
          <div className="sm:hidden">
            <MobileCardsSkeleton count={4} />
          </div>
          <div className="hidden sm:block">
            {viewMode === 'grid' ? <QuotesGridSkeleton count={6} /> : <QuotesTableSkeleton rows={6} />}
          </div>
        </div>
      ) : filteredReports.length === 0 ? (
        <div className="p-10 sm:p-16 text-center bg-zinc-900/40 border border-zinc-800/80 rounded-2xl space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center mx-auto text-amber-400">
            <ClipboardCheck className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-white">
              {searchTerm ? 'Sin coincidencias encontradas' : 'Aún no hay reportes de acción'}
            </p>
            <p className="text-xs text-zinc-400 max-w-md mx-auto">
              {searchTerm
                ? 'Intenta buscar con otro nombre de reporte o ubicación.'
                : 'Crea tu primer reporte para subir fotos, redactar mejoras y generar el PDF institucional.'}
            </p>
          </div>
          {!searchTerm && (
            <button
              type="button"
              onClick={handleOpenCreate}
              className="btn-mts-primary h-9 px-4 text-xs font-semibold inline-flex items-center gap-1.5 rounded-xl cursor-pointer mt-2"
            >
              <Plus className="w-4 h-4" />
              <span>Crear Primer Reporte</span>
            </button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
          {filteredReports.map((rep) => {
            const isYazaky = rep.empresa === 'yazaky';
            const isDown = downloadingId === rep.id;
            return (
              <div
                key={rep.id}
                onClick={() => handleOpenDetail(rep)}
                className="group p-4 bg-zinc-900/60 hover:bg-zinc-900/90 border border-zinc-800/80 hover:border-zinc-700 rounded-2xl flex flex-col justify-between gap-3.5 transition-all cursor-pointer shadow-lg"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                        isYazaky
                          ? 'bg-zinc-950 text-white border-zinc-700'
                          : 'bg-amber-400/10 text-amber-300 border-amber-400/25'
                      }`}
                    >
                      <Building2 className="w-3 h-3 text-amber-400" />
                      <span>{isYazaky ? 'MTS + Yazaky' : 'Solo MTS'}</span>
                    </span>
                    <span className="text-[11px] text-zinc-400 flex items-center gap-1 font-inter">
                      <Calendar className="w-3 h-3 text-zinc-500" />
                      <span>{formatFechaCorta(rep.fecha)}</span>
                    </span>
                  </div>

                  <div className="space-y-1">
                    <h3 className="text-sm sm:text-base font-bold text-white leading-snug line-clamp-2 group-hover:text-amber-300 transition-colors">
                      {rep.nombre_reporte}
                    </h3>
                    <p className="text-xs text-zinc-400 flex items-center gap-1.5 font-inter">
                      <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="truncate">{rep.ubicacion}</span>
                    </p>
                  </div>
                </div>

                <div
                  className="pt-3 border-t border-zinc-800/70 flex items-center justify-between gap-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="text-[11px] text-zinc-400 font-inter">
                    <strong className="text-zinc-200">{rep.imagenes_count || 0}</strong>{' '}
                    {rep.imagenes_count === 1 ? 'imagen' : 'imágenes'}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isDown}
                      onClick={() => handleDownloadPdf(rep.id, rep.nombre_reporte)}
                      className="h-8 px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-amber-300 text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                      title="Descargar PDF"
                    >
                      {isDown ? (
                        <Spinner size="sm" color="warning" />
                      ) : (
                        <ArrowDownToLine className="w-3.5 h-3.5" />
                      )}
                      <span>PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(rep)}
                      className="h-8 w-8 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                      title="Editar"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteReport(rep.id, rep.nombre_reporte)}
                      className="h-8 w-8 rounded-lg bg-zinc-900 hover:bg-rose-950/60 border border-zinc-800 hover:border-rose-900/50 text-zinc-400 hover:text-rose-300 flex items-center justify-center transition-colors cursor-pointer"
                      title="Eliminar"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-zinc-900/50 border border-zinc-800/80 rounded-2xl overflow-x-auto custom-scrollbar">
          <table className="w-full text-left text-xs font-poppins">
            <thead className="bg-zinc-900/90 text-[11px] text-zinc-400 border-b border-zinc-800">
              <tr>
                <th className="py-3 px-4">Reporte</th>
                <th className="py-3 px-4">Ubicación</th>
                <th className="py-3 px-4">Empresa</th>
                <th className="py-3 px-4">Fecha</th>
                <th className="py-3 px-4 text-center">Imágenes</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60 text-zinc-200">
              {filteredReports.map((rep) => {
                const isYazaky = rep.empresa === 'yazaky';
                const isDown = downloadingId === rep.id;
                return (
                  <tr
                    key={rep.id}
                    onClick={() => handleOpenDetail(rep)}
                    className="hover:bg-zinc-800/30 cursor-pointer transition-colors"
                  >
                    <td className="py-3.5 px-4 font-semibold text-white max-w-xs truncate">
                      {rep.nombre_reporte}
                    </td>
                    <td className="py-3.5 px-4 text-zinc-300">{rep.ubicacion}</td>
                    <td className="py-3.5 px-4">
                      <span className="px-2 py-0.5 rounded-full text-[11px] bg-zinc-800 text-zinc-200 border border-zinc-700">
                        {isYazaky ? 'MTS + Yazaky' : 'Solo MTS'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-zinc-400 font-inter">
                      {formatFechaCorta(rep.fecha)}
                    </td>
                    <td className="py-3.5 px-4 text-center font-semibold">
                      {rep.imagenes_count || 0}
                    </td>
                    <td
                      className="py-3.5 px-4 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenDetail(rep)}
                          className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
                          title="Ver detalle"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isDown}
                          onClick={() => handleDownloadPdf(rep.id, rep.nombre_reporte)}
                          className="p-1.5 rounded-lg hover:bg-zinc-800 text-amber-400 hover:text-amber-300 cursor-pointer"
                          title="Descargar PDF"
                        >
                          <ArrowDownToLine className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(rep)}
                          className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
                          title="Editar"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteReport(rep.id, rep.nombre_reporte)}
                          className="p-1.5 rounded-lg hover:bg-rose-950/50 text-zinc-400 hover:text-rose-300 cursor-pointer"
                          title="Eliminar"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL WIZARD: CREAR / EDITAR REPORTE DE ACCIÓN                         */}
      {/* ===================================================================== */}
      {isModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-6 overflow-y-auto font-poppins antialiased">
            <div
              className="fixed inset-0 bg-black/85 backdrop-blur-sm -z-10"
              onClick={() => !isSaving && setIsModalOpen(false)}
            />
            <div
              className="relative w-full max-w-5xl 2xl:max-w-6xl bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl p-4 sm:p-7 space-y-4 sm:space-y-5 max-h-[94vh] overflow-y-auto flex flex-col justify-between my-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="space-y-4">
                {/* Cabecera Modal + Stepper */}
                <div className="flex items-start justify-between border-b border-zinc-800/80 pb-3">
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-white tracking-tight flex items-center gap-2 font-heading">
                      <ClipboardCheck className="w-5 h-5 text-amber-400 shrink-0" />
                      <span>
                        {editingReportId ? 'Editar Reporte de Acción' : 'Nuevo Reporte de Acción'}
                      </span>
                    </h3>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {currentStep === 1 && 'Paso 1: Empresa, ubicación, nombre y fecha.'}
                      {currentStep === 2 && 'Paso 2: Sube imágenes con su descripción (4 por hoja en PDF).'}
                      {currentStep === 3 && 'Paso 3: Resumen de mejoras, observaciones y títulos finales.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => setIsModalOpen(false)}
                    className="p-1.5 text-zinc-500 hover:text-zinc-200 rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Stepper */}
                <div className="flex items-center justify-between gap-2 px-0.5">
                  {[
                    { step: 1, label: '1. Datos' },
                    { step: 2, label: `2. Imágenes (${reportForm.imagenes.length})` },
                    { step: 3, label: '3. Resumen final' },
                  ].map((item, idx) => (
                    <React.Fragment key={item.step}>
                      <button
                        type="button"
                        onClick={() => {
                          if (item.step === 1 || reportForm.ubicacion.trim()) {
                            setFormError(null);
                            setCurrentStep(item.step);
                          }
                        }}
                        className={`flex items-center gap-1.5 text-xs transition-all whitespace-nowrap cursor-pointer ${
                          currentStep === item.step
                            ? 'text-white font-bold'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] shrink-0 ${
                            currentStep === item.step
                              ? 'btn-mts-primary font-bold'
                              : 'bg-zinc-800 text-zinc-300 border border-zinc-700'
                          }`}
                        >
                          {item.step}
                        </span>
                        <span>{item.label}</span>
                      </button>
                      {idx < 2 && <div className="flex-1 h-px bg-zinc-800 min-w-[8px] max-w-[80px]" />}
                    </React.Fragment>
                  ))}
                </div>

                {formError && (
                  <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-800/60 text-rose-200 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                {/* ========================================================= */}
                {/* PASO 1: EMPRESA + UBICACIÓN + NOMBRE + FECHA              */}
                {/* ========================================================= */}
                {currentStep === 1 && (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <label className="text-xs font-poppins text-zinc-300 font-semibold block">
                        Empresa del encabezado *
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            setReportForm((prev) => ({ ...prev, empresa: 'mts' }))
                          }
                          className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer space-y-2.5 ${
                            reportForm.empresa === 'mts'
                              ? 'bg-zinc-950 border-amber-400 ring-1 ring-amber-400/40'
                              : 'bg-zinc-950/60 border-zinc-800 hover:border-zinc-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 bg-[#262626] px-3 py-2 rounded-xl border border-zinc-800">
                            <img src={logoMts} alt="MTS" className="h-6 w-auto" />
                            <span className="text-[10px] text-zinc-400 font-inter">
                              Solo decorador y logo MTS
                            </span>
                          </div>
                          <div>
                            <p className="text-xs font-bold text-white">MTS</p>
                            <p className="text-[11px] text-zinc-400 font-inter">
                              Incluye únicamente el decorador y logo MTS en cada página.
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setReportForm((prev) => ({ ...prev, empresa: 'yazaky' }))
                          }
                          className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer space-y-2.5 ${
                            reportForm.empresa === 'yazaky'
                              ? 'bg-zinc-950 border-amber-400 ring-1 ring-amber-400/40'
                              : 'bg-zinc-950/60 border-zinc-800 hover:border-zinc-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 bg-[#262626] px-3 py-2 rounded-xl border border-zinc-800">
                            <img src={logoMts} alt="MTS" className="h-6 w-auto" />
                            <img
                              src={logoYazakyBlanco}
                              alt="Yazaky"
                              className="h-4 w-auto object-contain"
                            />
                          </div>
                          <div>
                            <p className="text-xs font-bold text-white">Yazaky</p>
                            <p className="text-[11px] text-zinc-400 font-inter">
                              Muestra el logo blanco de Yazaky arriba a la derecha en cada página.
                            </p>
                          </div>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="space-y-1.5">
                        <label className="text-xs font-poppins text-zinc-300 font-semibold block">
                          Ubicación del reporte *
                        </label>
                        <input
                          type="text"
                          value={reportForm.ubicacion}
                          onChange={(e) =>
                            setReportForm((prev) => ({ ...prev, ubicacion: e.target.value }))
                          }
                          placeholder="Ej. Yazaky Planta 1"
                          className="w-full h-10 px-3 bg-zinc-950/80 border border-zinc-800 focus:border-amber-400 rounded-xl text-sm sm:text-xs text-zinc-100 placeholder-zinc-500 outline-none transition-colors"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs font-poppins text-zinc-300 font-semibold block">
                          Fecha *
                        </label>
                        <input
                          type="date"
                          value={reportForm.fecha}
                          onChange={(e) =>
                            setReportForm((prev) => ({ ...prev, fecha: e.target.value }))
                          }
                          className="w-full h-10 px-3 bg-zinc-950/80 border border-zinc-800 focus:border-amber-400 rounded-xl text-sm sm:text-xs text-zinc-100 outline-none transition-colors"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-poppins text-zinc-300 font-semibold block">
                        Nombre del reporte *
                      </label>
                      <input
                        type="text"
                        value={reportForm.nombre_reporte}
                        onChange={(e) =>
                          setReportForm((prev) => ({ ...prev, nombre_reporte: e.target.value }))
                        }
                        placeholder="Ej. Mantenimiento preventivo y adecuación de estación 4"
                        className="w-full h-10 px-3 bg-zinc-950/80 border border-zinc-800 focus:border-amber-400 rounded-xl text-sm sm:text-xs text-zinc-100 placeholder-zinc-500 outline-none transition-colors"
                      />
                    </div>
                  </div>
                )}

                {/* ========================================================= */}
                {/* PASO 2: SUBIR IMÁGENES CON DESCRIPCIÓN (4 POR HOJA)       */}
                {/* ========================================================= */}
                {currentStep === 2 && (
                  <div className="space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 bg-zinc-950/80 border border-zinc-800 rounded-2xl">
                      <div className="space-y-0.5">
                        <p className="text-xs font-semibold text-white">
                          Evidencia fotográfica ({reportForm.imagenes.length})
                        </p>
                        <p className="text-[11px] text-zinc-400 font-inter">
                          {reportForm.imagenes.length === 0
                            ? 'Sube imágenes; todas se estandarizarán al mismo tamaño (4 por hoja en el PDF).'
                            : `Distribución estandarizada en ${totalPdfSheets} ${
                                totalPdfSheets === 1 ? 'hoja' : 'hojas'
                              } del PDF (4 imágenes por hoja).`}
                        </p>
                      </div>

                      <label className="btn-mts-primary h-9 px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0">
                        {isProcessingFiles ? (
                          <Spinner size="sm" color="current" />
                        ) : (
                          <ImagePlus className="w-4 h-4" />
                        )}
                        <span>{isProcessingFiles ? 'Procesando...' : 'Subir imágenes'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          onChange={handleSelectImageFiles}
                          className="sr-only"
                        />
                      </label>
                    </div>

                    {reportForm.imagenes.length === 0 ? (
                      <label className="flex flex-col items-center justify-center gap-2 p-10 border-2 border-dashed border-zinc-800 hover:border-amber-400/60 rounded-2xl bg-zinc-950/40 cursor-pointer transition-colors text-center">
                        <ImagePlus className="w-8 h-8 text-amber-400/80" />
                        <span className="text-xs font-semibold text-zinc-200">
                          Haz clic para seleccionar o tomar fotografías
                        </span>
                        <span className="text-[11px] text-zinc-500 font-inter">
                          Puedes subir una o varias a la vez y redactar la descripción de cada una.
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          onChange={handleSelectImageFiles}
                          className="sr-only"
                        />
                      </label>
                    ) : (
                      <div className="space-y-3 max-h-[54vh] overflow-y-auto pr-1 custom-scrollbar">
                        {reportForm.imagenes.map((img, idx) => {
                          const sheetNum = Math.floor(idx / 4) + 1;
                          const slotNum = (idx % 4) + 1;
                          return (
                            <div
                              key={img.uid}
                              className="p-3 sm:p-4 bg-zinc-950/75 border border-zinc-800/90 rounded-2xl space-y-3"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="w-6 h-6 rounded-lg bg-zinc-900 border border-zinc-800 text-amber-400 text-xs font-bold flex items-center justify-center shrink-0">
                                    {idx + 1}
                                  </span>
                                  <span className="text-xs font-semibold text-zinc-200">
                                    Imagen #{idx + 1}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-800 text-[10px] text-zinc-400 font-inter">
                                    Hoja {sheetNum} · Cuadro {slotNum}/4
                                  </span>
                                </div>

                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => handleMoveImage(idx, -1)}
                                    className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-amber-400 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                                    title="Subir imagen"
                                  >
                                    <ArrowUp className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === reportForm.imagenes.length - 1}
                                    onClick={() => handleMoveImage(idx, 1)}
                                    className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-amber-400 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                                    title="Bajar imagen"
                                  >
                                    <ArrowDown className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveImage(idx)}
                                    className="p-1.5 rounded-lg bg-red-950/30 hover:bg-red-950/60 border border-red-900/40 text-red-400 hover:text-red-300 cursor-pointer"
                                    title="Quitar imagen"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                                {/* Vista previa con proporción estandarizada */}
                                <div className="md:col-span-5 aspect-[16/10] w-full rounded-xl bg-zinc-900 border border-zinc-800 overflow-hidden flex items-center justify-center p-1.5">
                                  <ProtectedReportImage
                                    src={img.imagen_data_url}
                                    archivoUrl={img.archivo_url}
                                    alt={`Evidencia ${idx + 1}`}
                                    className="w-full h-full object-contain rounded-lg"
                                  />
                                </div>

                                <div className="md:col-span-7 space-y-1">
                                  <label className="text-[11px] text-zinc-400 font-medium block">
                                    Descripción de la imagen (negritas, listas —, • o 1. 2.)
                                  </label>
                                  <PartidaRichEditor
                                    minHeight={96}
                                    value={img.descripcion}
                                    placeholder="Describe qué muestra esta fotografía o acción realizada..."
                                    ariaLabel={`Descripción de imagen ${idx + 1}`}
                                    onChange={(val) => handleUpdateImageDesc(idx, val)}
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* ========================================================= */}
                {/* PASO 3: APARTADOS FINALES CONFIGURABLES Y EDITABLES       */}
                {/* ========================================================= */}
                {currentStep === 3 && (
                  <div className="space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                      <div>
                        <p className="text-xs font-semibold text-white">
                          Resumen de mejoras, observaciones y apartados finales
                        </p>
                        <p className="text-[11px] text-zinc-400 font-inter">
                          Activa, desactiva, modifica los títulos o agrega nuevos bloques para el cierre del PDF.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleAddFinalSection('Resumen de mejoras')}
                          className="h-8 px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 hover:text-amber-300 text-xs flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5 text-amber-400" />
                          <span>Resumen</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddFinalSection('Observaciones')}
                          className="h-8 px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 hover:text-amber-300 text-xs flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5 text-amber-400" />
                          <span>Observaciones</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddFinalSection('Nuevo apartado')}
                          className="h-8 px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-amber-400 hover:text-amber-300 text-xs flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Título personalizado</span>
                        </button>
                      </div>
                    </div>

                    {reportForm.secciones_finales.length === 0 ? (
                      <div className="p-6 text-center bg-zinc-950/50 border border-dashed border-zinc-800 rounded-2xl text-xs text-zinc-400 space-y-2">
                        <p>No hay apartados finales agregados. El PDF concluirá después de las imágenes.</p>
                        <p className="text-[11px] text-zinc-500">
                          Usa los botones de arriba si deseas incluir Resumen de mejoras, Observaciones o un título personalizado.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3 max-h-[50vh] overflow-y-auto pr-1 custom-scrollbar">
                        {reportForm.secciones_finales.map((sec, idx) => (
                          <div
                            key={sec.uid}
                            className={`p-3 sm:p-4 rounded-2xl border space-y-2.5 transition-all ${
                              sec.incluir
                                ? 'bg-zinc-950/80 border-zinc-800'
                                : 'bg-zinc-950/35 border-zinc-800/50 opacity-65'
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-2 justify-between">
                              <div className="flex-1 min-w-[200px]">
                                <label className="text-[10px] text-zinc-400 block mb-1">
                                  Título del apartado (editable)
                                </label>
                                <input
                                  type="text"
                                  value={sec.titulo}
                                  onChange={(e) =>
                                    handleUpdateFinalSection(idx, 'titulo', e.target.value)
                                  }
                                  placeholder="Ej. Resumen de mejoras u Observaciones (puede quedar vacío)"
                                  className="w-full h-9 px-3 bg-zinc-900 border border-zinc-800 focus:border-amber-400 rounded-xl text-xs font-semibold text-white placeholder-zinc-500 outline-none"
                                />
                              </div>

                              <div className="flex items-center gap-2 pt-4 sm:pt-0">
                                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-300 cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(sec.incluir)}
                                    onChange={(e) =>
                                      handleUpdateFinalSection(idx, 'incluir', e.target.checked)
                                    }
                                    className="accent-amber-400 rounded"
                                  />
                                  <span>{sec.incluir ? 'Incluir en PDF' : 'Omitido'}</span>
                                </label>

                                <button
                                  type="button"
                                  onClick={() => handleRemoveFinalSection(idx)}
                                  className="h-8 px-2.5 rounded-xl bg-red-950/30 hover:bg-red-950/60 border border-red-900/40 text-red-400 hover:text-red-300 text-xs flex items-center gap-1 cursor-pointer"
                                  title="Quitar apartado"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span className="hidden sm:inline text-[11px]">Quitar</span>
                                </button>
                              </div>
                            </div>

                            {sec.incluir && (
                              <PartidaRichEditor
                                minHeight={96}
                                value={sec.contenido}
                                placeholder="Redacta los detalles con negritas, listas con media línea, viñetas o numeración..."
                                ariaLabel={sec.titulo || `Contenido apartado ${idx + 1}`}
                                onChange={(val) =>
                                  handleUpdateFinalSection(idx, 'contenido', val)
                                }
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Pie de Modal (Navegación y Acciones) */}
              <div className="pt-3 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2.5">
                <div>
                  {currentStep > 1 && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => {
                        setFormError(null);
                        setCurrentStep((prev) => prev - 1);
                      }}
                      className="h-9 px-3.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Anterior</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 ml-auto">
                  {saveProgressText && (
                    <span className="text-[11px] text-amber-300 font-inter">
                      {saveProgressText}
                    </span>
                  )}

                  {currentStep === 1 && (
                    <button
                      type="button"
                      onClick={handleNextStep1}
                      className="btn-mts-primary h-9 px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Siguiente: Imágenes</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {currentStep === 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        setFormError(null);
                        setCurrentStep(3);
                      }}
                      className="btn-mts-primary h-9 px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Siguiente: Resumen final</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {currentStep === 3 && (
                    <>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleSaveReport({ downloadPdfAfter: false })}
                        className="h-9 px-3.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        {isSaving && <Spinner size="sm" color="current" />}
                        <span>Guardar Reporte</span>
                      </button>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleSaveReport({ downloadPdfAfter: true })}
                        className="btn-mts-primary h-9 px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Guardar y Generar PDF</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* ===================================================================== */}
      {/* MODAL DETALLE DEL REPORTE                                              */}
      {/* ===================================================================== */}
      {selectedDetail &&
        createPortal(
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-6 overflow-y-auto font-poppins antialiased">
            <div
              className="fixed inset-0 bg-black/85 backdrop-blur-sm -z-10"
              onClick={() => setSelectedDetail(null)}
            />
            <div
              className="relative w-full max-w-4xl bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl p-4 sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto my-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-zinc-800 pb-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-zinc-950 border border-zinc-700 text-amber-300">
                      {selectedDetail.empresa === 'yazaky' ? 'MTS + Yazaky' : 'Solo MTS'}
                    </span>
                    <span className="text-xs text-zinc-400">
                      {formatFechaCorta(selectedDetail.fecha)}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-white leading-snug">
                    {selectedDetail.nombre_reporte}
                  </h3>
                  <p className="text-xs text-zinc-400 flex items-center gap-1.5 font-inter">
                    <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>{selectedDetail.ubicacion}</span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedDetail(null)}
                  className="p-1.5 rounded-lg text-zinc-500 hover:text-white hover:bg-zinc-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isLoadingDetail ? (
                <div className="py-12 flex items-center justify-center">
                  <Spinner color="warning" />
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Imágenes */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-zinc-300">
                      Evidencia fotográfica ({(selectedDetail.imagenes || []).length})
                    </h4>
                    {(selectedDetail.imagenes || []).length === 0 ? (
                      <p className="text-xs text-zinc-500 italic">
                        Este reporte no tiene imágenes registradas.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {selectedDetail.imagenes.map((img, i) => (
                          <div
                            key={img.id}
                            className="p-3 bg-zinc-950/75 border border-zinc-800 rounded-xl space-y-2"
                          >
                            <div className="aspect-[16/10] w-full rounded-lg bg-zinc-900 border border-zinc-800/80 overflow-hidden flex items-center justify-center p-1">
                              <ProtectedReportImage
                                src={img.imagen_data_url}
                                archivoUrl={img.archivo_url}
                                alt={`Evidencia ${i + 1}`}
                                className="w-full h-full object-contain rounded"
                              />
                            </div>
                            <div className="space-y-1 text-xs text-zinc-200">
                              <span className="text-[10px] font-semibold text-amber-400">
                                Evidencia #{i + 1}
                              </span>
                              {img.descripcion ? (
                                <FormattedPartidaText text={img.descripcion} />
                              ) : (
                                <p className="text-[11px] text-zinc-500 italic">Sin descripción</p>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Secciones finales */}
                  {(selectedDetail.secciones_finales || [])
                    .filter((s) => s.incluir !== false && (s.titulo || s.contenido))
                    .map((sec, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 bg-zinc-950/70 border border-zinc-800 rounded-xl space-y-1.5"
                      >
                        {sec.titulo && (
                          <h5 className="text-xs font-bold text-amber-300 border-b border-zinc-800 pb-1">
                            {sec.titulo}
                          </h5>
                        )}
                        {sec.contenido && (
                          <div className="text-xs text-zinc-200">
                            <FormattedPartidaText text={sec.contenido} />
                          </div>
                        )}
                      </div>
                    ))}
                </div>
              )}

              <div className="pt-3 border-t border-zinc-800 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenEdit(selectedDetail)}
                  className="h-9 px-3.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Editar</span>
                </button>
                <button
                  type="button"
                  disabled={downloadingId === selectedDetail.id}
                  onClick={() =>
                    handleDownloadPdf(selectedDetail.id, selectedDetail.nombre_reporte)
                  }
                  className="btn-mts-primary h-9 px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {downloadingId === selectedDetail.id ? (
                    <Spinner size="sm" color="current" />
                  ) : (
                    <ArrowDownToLine className="w-3.5 h-3.5" />
                  )}
                  <span>Descargar PDF</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default ActionReportsPage;
