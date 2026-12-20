import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Image as ImageIcon,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import type { PreviewDocumentItem } from '../utils/mediaUtils';

interface DocumentPreviewModalProps {
  open: boolean;
  documents: PreviewDocumentItem[];
  initialIndex?: number;
  onClose: () => void;
}

function dataUrlToPdfBlobUrl(dataUrl: string): string | null {
  try {
    const match = /^data:([^;]+);base64,(.+)$/i.exec(dataUrl.trim());
    if (!match) return null;
    const binStr = atob(match[2]);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: 'application/pdf' });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

function getCategoryBadgeClasses(category: PreviewDocumentItem['category']): string {
  switch (category) {
    case 'Lampiran User':
      return 'bg-sky-500/20 text-sky-200 border-sky-400/40';
    case 'Bukti Transfer':
      return 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40';
    case 'Dokumen LPJ':
      return 'bg-slate-700/70 text-slate-100 border-slate-500/60';
    case 'Bukti Pengembalian Sisa':
      return 'bg-amber-500/20 text-amber-200 border-amber-400/40';
  }
}

export const DocumentPreviewModal: React.FC<DocumentPreviewModalProps> = ({
  open,
  documents,
  initialIndex = 0,
  onClose
}) => {
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [zoom, setZoom] = useState(100);

  useEffect(() => {
    if (open) {
      const clamped = Math.max(0, Math.min(initialIndex, Math.max(0, documents.length - 1)));
      setActiveIndex(clamped);
      setZoom(100);
    }
  }, [open, initialIndex, documents.length]);

  const activeDoc = open && documents.length > 0 ? documents[Math.min(activeIndex, documents.length - 1)] : null;

  const pdfBlobUrl = useMemo(() => {
    if (!open || !activeDoc?.rawPdfDataUrl) return null;
    return dataUrlToPdfBlobUrl(activeDoc.rawPdfDataUrl);
  }, [open, activeDoc?.rawPdfDataUrl]);

  useEffect(() => {
    return () => {
      if (pdfBlobUrl) {
        URL.revokeObjectURL(pdfBlobUrl);
      }
    };
  }, [pdfBlobUrl]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft' && documents.length > 1) {
        setActiveIndex((prev) => (prev - 1 + documents.length) % documents.length);
      } else if (e.key === 'ArrowRight' && documents.length > 1) {
        setActiveIndex((prev) => (prev + 1) % documents.length);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, documents.length, onClose]);

  if (!open || !activeDoc) return null;

  const renderedImagePages = activeDoc.pages.filter((p) => !p.toLowerCase().startsWith('data:application/pdf'));
  const hasRawPdf = Boolean(pdfBlobUrl);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Pratinjau Dokumen: ${activeDoc.title}`}
      className="fixed inset-0 z-[120] bg-slate-950/85 backdrop-blur-sm flex flex-col"
      onClick={onClose}
    >
      {/* Top Toolbar */}
      <div
        className="shrink-0 px-4 py-3 bg-slate-900/95 border-b border-slate-800 text-white flex flex-wrap items-center justify-between gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-[var(--radius-control)] bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
            {activeDoc.isPdf ? (
              <FileText className="w-4 h-4 text-[#F87171]" />
            ) : (
              <ImageIcon className="w-4 h-4 text-sky-400" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded border text-xs font-semibold ${getCategoryBadgeClasses(activeDoc.category)}`}
              >
                {activeDoc.category}
              </span>
              <h3 className="text-xs sm:text-sm font-bold text-white truncate max-w-[42vw]">
                {activeDoc.title}
              </h3>
              {!hasRawPdf && renderedImagePages.length > 0 && (
                <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-xs font-medium">
                  {renderedImagePages.length} {activeDoc.isPdf ? 'Halaman PDF' : 'Gambar'}
                </span>
              )}
            </div>
            {activeDoc.meta && (
              <p className="text-xs text-slate-400 truncate mt-0.5">{activeDoc.meta}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!hasRawPdf && renderedImagePages.length > 0 && (
            <div className="inline-flex items-center rounded-[var(--radius-control)] bg-slate-800 border border-slate-700 p-0.5 mr-1">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(50, z - 25))}
                title="Perkecil"
                aria-label="Perkecil"
                className="p-1.5 rounded hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 text-xs font-semibold text-slate-200 tabular-nums">
                {zoom}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(200, z + 25))}
                title="Perbesar"
                aria-label="Perbesar"
                className="p-1.5 rounded hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              {zoom !== 100 && (
                <button
                  type="button"
                  onClick={() => setZoom(100)}
                  title="Reset Zoom"
                  aria-label="Reset Zoom"
                  className="p-1.5 rounded hover:bg-slate-700 text-slate-300 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {documents.length > 1 && (
            <div className="inline-flex items-center gap-1 mr-1">
              <button
                type="button"
                onClick={() => setActiveIndex((prev) => (prev - 1 + documents.length) % documents.length)}
                className="px-2.5 py-1.5 rounded-[var(--radius-control)] bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sebelumnya</span>
              </button>
              <span className="px-2 text-xs text-slate-300 tabular-nums">
                {activeIndex + 1}/{documents.length}
              </span>
              <button
                type="button"
                onClick={() => setActiveIndex((prev) => (prev + 1) % documents.length)}
                className="px-2.5 py-1.5 rounded-[var(--radius-control)] bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <span className="hidden sm:inline">Berikutnya</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <a
            href={activeDoc.downloadDataUrl}
            download={activeDoc.fileName}
            className="px-3 py-1.5 rounded-[var(--radius-control)] bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Unduh</span>
          </a>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Pratinjau"
            className="px-3 py-1.5 rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>Tutup</span>
          </button>
        </div>
      </div>

      {/* Document Switcher Strip (if multiple documents exist) */}
      {documents.length > 1 && (
        <div
          className="shrink-0 px-4 py-2 bg-slate-900/80 border-b border-slate-800 flex items-center gap-1.5 overflow-x-auto"
          onClick={(e) => e.stopPropagation()}
        >
          {documents.map((doc, idx) => (
            <button
              key={doc.id}
              type="button"
              onClick={() => setActiveIndex(idx)}
              className={`px-2.5 py-1 rounded-[var(--radius-control)] text-xs font-semibold whitespace-nowrap border transition-colors cursor-pointer ${
                idx === activeIndex
                  ? 'bg-white text-slate-900 border-white'
                  : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-700'
              }`}
            >
              {idx + 1}. {doc.title}
            </button>
          ))}
        </div>
      )}

      {/* Main Preview Canvas */}
      <div
        className="flex-1 overflow-auto p-4 sm:p-6 flex flex-col items-center gap-4"
        onClick={(e) => e.stopPropagation()}
      >
        {hasRawPdf && pdfBlobUrl ? (
          <div className="w-full max-w-5xl flex-1 flex flex-col gap-2">
            <iframe
              src={pdfBlobUrl}
              title={activeDoc.title}
              className="w-full min-h-[75vh] flex-1 rounded-[var(--radius-modal)] border border-slate-700 bg-white shadow-lg"
            />
          </div>
        ) : renderedImagePages.length > 0 ? (
          renderedImagePages.map((pageSrc, pIdx) => (
            <div
              key={`${activeDoc.id}-p-${pIdx}`}
              className="flex flex-col items-center gap-1.5 w-full"
            >
              {renderedImagePages.length > 1 && (
                <div className="px-3 py-1 rounded-[var(--radius-control)] bg-slate-900/90 border border-slate-700 text-xs font-semibold text-slate-200">
                  Halaman {pIdx + 1} dari {renderedImagePages.length}
                </div>
              )}
              <div
                className="bg-white rounded-[var(--radius-modal)] shadow-lg overflow-hidden border border-slate-700/80 transition-all"
                style={{ width: `${Math.min(100, zoom)}%`, maxWidth: `${Math.round((960 * zoom) / 100)}px` }}
              >
                <img
                  src={pageSrc}
                  alt={`${activeDoc.title} - Halaman ${pIdx + 1}`}
                  className="w-full h-auto block select-none"
                />
              </div>
            </div>
          ))
        ) : (
          <div className="p-8 rounded-[var(--radius-modal)] bg-slate-900 border border-slate-700 text-center text-slate-300 text-sm">
            Pratinjau dokumen tidak tersedia untuk file ini. Silakan klik Unduh di pojok kanan atas.
          </div>
        )}
      </div>
    </div>
  );
};
