import JSZip from 'jszip';
import type { Expense, FinanceSlaSettings, UploadedFileEntry } from '../types/expense';
import {
  buildExportTabularMatrix,
  calculateExpenseTotals,
  exportExpensesCSVContent,
  formatDateID,
  formatIDR,
  getExpenseItemNumbers,
  getLocalTodayDateStr,
  terbilang
} from './expenseLogic';
import { generateXlsxBytes } from './xlsxBuilder';

export const FIRESTORE_DOC_SAFE_BYTES = 900 * 1024;

export function escHtml(v: unknown): string {
  return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
}

export function isSafeDataUrl(str: string): boolean {
  return /^data:(image\/[a-z0-9.+-]+|application\/pdf);base64,[A-Za-z0-9+/=]*$/i.test(str);
}

export function estimateDocBytes(obj: unknown): number {
  try {
    return new Blob([JSON.stringify(obj)]).size;
  } catch {
    return 0;
  }
}

export function hydrateExpense(exp: Expense): Expense {
  if (!exp) return exp;
  const copy = { ...exp };
  if (!copy.attachmentDataUrl && Array.isArray(copy.attachmentPages) && copy.attachmentPages.length) {
    copy.attachmentDataUrl = copy.attachmentPages[0];
  }
  if (!copy.transferProofDataUrl && Array.isArray(copy.transferProofPages) && copy.transferProofPages.length) {
    copy.transferProofDataUrl = copy.transferProofPages[0];
  }
  if (!copy.lpjDataUrl && Array.isArray(copy.lpjPages) && copy.lpjPages.length) {
    copy.lpjDataUrl = copy.lpjPages[0];
  }
  if (!copy.lpjRefundProofDataUrl && Array.isArray(copy.lpjRefundProofPages) && copy.lpjRefundProofPages.length) {
    copy.lpjRefundProofDataUrl = copy.lpjRefundProofPages[0];
  }
  if (Array.isArray(copy.disbursementLogs)) {
    copy.disbursementLogs = copy.disbursementLogs.map((l) => ({
      ...l,
      proofDataUrl: l.proofDataUrl || (Array.isArray(l.proofPages) && l.proofPages.length ? l.proofPages[0] : undefined)
    }));
  }
  if (Array.isArray(copy.attachmentFiles)) {
    copy.attachmentFiles = copy.attachmentFiles.map((f) => ({
      ...f,
      dataUrl: f.dataUrl || (Array.isArray(f.pages) && f.pages.length ? f.pages[0] : '')
    }));
  }
  if (Array.isArray(copy.lpjFiles)) {
    copy.lpjFiles = copy.lpjFiles.map((f) => ({
      ...f,
      dataUrl: f.dataUrl || (Array.isArray(f.pages) && f.pages.length ? f.pages[0] : '')
    }));
  }
  return copy;
}

export function slimExpenseForCloud(exp: Expense): Expense {
  const c: Expense = {
    ...exp,
    disbursementLogs: (exp.disbursementLogs || []).map((l) => ({ ...l })),
    attachmentFiles: exp.attachmentFiles ? exp.attachmentFiles.map((f) => ({ ...f })) : undefined,
    lpjFiles: exp.lpjFiles ? exp.lpjFiles.map((f) => ({ ...f })) : undefined,
    procurementLpjBatches: exp.procurementLpjBatches
      ? exp.procurementLpjBatches.map((b) => ({ ...b, files: b.files ? b.files.map((f) => ({ ...f })) : undefined }))
      : undefined
  };
  if (Array.isArray(c.attachmentPages) && c.attachmentPages.length && c.attachmentDataUrl === c.attachmentPages[0]) {
    delete c.attachmentDataUrl;
  }
  if (Array.isArray(c.transferProofPages) && c.transferProofPages.length && c.transferProofDataUrl === c.transferProofPages[0]) {
    delete c.transferProofDataUrl;
  }
  if (Array.isArray(c.lpjPages) && c.lpjPages.length && c.lpjDataUrl === c.lpjPages[0]) {
    delete c.lpjDataUrl;
  }
  if (
    Array.isArray(c.lpjRefundProofPages) &&
    c.lpjRefundProofPages.length &&
    c.lpjRefundProofDataUrl === c.lpjRefundProofPages[0]
  ) {
    delete c.lpjRefundProofDataUrl;
  }
  c.disbursementLogs?.forEach((l) => {
    if (Array.isArray(l.proofPages) && l.proofPages.length && l.proofDataUrl === l.proofPages[0]) {
      delete l.proofDataUrl;
    }
  });
  c.attachmentFiles?.forEach((f) => {
    if (Array.isArray(f.pages) && f.pages.length && f.dataUrl === f.pages[0]) {
      f.dataUrl = '';
    }
  });
  c.lpjFiles?.forEach((f) => {
    if (Array.isArray(f.pages) && f.pages.length && f.dataUrl === f.pages[0]) {
      f.dataUrl = '';
    }
  });
  return c;
}

export function compressImageDataUrl(dataUrl: string, maxWidth = 1200, quality = 0.78): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = function () {
      let w = img.width;
      let h = img.height;
      if (w > maxWidth) {
        h = Math.round((h * maxWidth) / w);
        w = maxWidth;
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(img, 0, 0, w, h);
      const out = canvas.toDataURL('image/jpeg', quality);
      resolve(out.length < dataUrl.length ? out : dataUrl);
    };
    img.onerror = function () {
      resolve(dataUrl);
    };
    img.src = dataUrl;
  });
}

export async function renderPdfFileToPageImages(arrayBuffer: ArrayBuffer, maxPages = 6): Promise<string[]> {
  try {
    const pdfjsLib = await import('pdfjs-dist');
    try {
      const workerMod = await import('pdfjs-dist/build/pdf.worker.min.mjs');
      if (workerMod && (workerMod as { WorkerMessageHandler?: unknown }).WorkerMessageHandler) {
        (globalThis as unknown as { pdfjsWorker?: unknown }).pdfjsWorker = workerMod;
      }
    } catch {
      // ignore if inline worker module cannot be preloaded
    }
    if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjsLib.version || '5.4.149'}/build/pdf.worker.min.mjs`;
    }
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const totalPages = Math.min(pdf.numPages, maxPages);
    const pages: string[] = [];
    for (let p = 1; p <= totalPages; p++) {
      const page = await pdf.getPage(p);
      const viewport = page.getViewport({ scale: 1.4 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
        pages.push(canvas.toDataURL('image/jpeg', 0.76));
      }
    }
    return pages;
  } catch (err) {
    console.warn('PDF render fallback:', err);
    return [];
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((res) => {
    const r = new FileReader();
    r.onload = (ev) => res(String(ev.target?.result || ''));
    r.onerror = () => res('');
    r.readAsDataURL(file);
  });
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function processUploadedFile(
  file: File,
  maxPages = 6
): Promise<{ fileName: string; fileType: string; fileSize: number; dataUrl: string; pages: string[] }> {
  let pages: string[] = [];
  let dataUrl = '';
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    const buf = await file.arrayBuffer();
    pages = await renderPdfFileToPageImages(buf, maxPages);
    dataUrl = pages[0] || '';
    if (!dataUrl && file.size <= 700 * 1024) {
      const rawPdf = await readFileAsDataUrl(file);
      if (rawPdf) {
        dataUrl = rawPdf;
        pages = [rawPdf];
      }
    }
  } else if (file.type.startsWith('image/')) {
    const rawUrl = await readFileAsDataUrl(file);
    const comp = await compressImageDataUrl(rawUrl, 1200, 0.78);
    pages = [comp];
    dataUrl = comp;
  }
  return {
    fileName: file.name,
    fileType: file.type || '',
    fileSize: file.size || 0,
    dataUrl,
    pages
  };
}

export async function processMultipleUploadedFiles(
  fileList: FileList | File[],
  maxPagesPerPdf = 6
): Promise<UploadedFileEntry[]> {
  const files = Array.from(fileList || []);
  const results: UploadedFileEntry[] = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const processed = await processUploadedFile(f, maxPagesPerPdf);
    results.push({
      id: `FILE-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
      fileName: processed.fileName,
      fileType: processed.fileType,
      fileSize: processed.fileSize,
      dataUrl: processed.dataUrl,
      pages: processed.pages
    });
  }
  return results;
}

export async function fitExpenseForCloud(exp: Expense): Promise<boolean> {
  if (estimateDocBytes(slimExpenseForCloud(exp)) <= FIRESTORE_DOC_SAFE_BYTES) return true;
  const levels: [number, number][] = [
    [1100, 0.66],
    [1000, 0.58],
    [900, 0.52],
    [800, 0.46],
    [700, 0.42],
    [600, 0.38],
    [500, 0.34]
  ];
  for (const [w, q] of levels) {
    const pageGroups: { pages?: string[]; setFirst: (v: string) => void }[] = [
      { pages: exp.attachmentPages, setFirst: (v) => (exp.attachmentDataUrl = v) },
      { pages: exp.transferProofPages, setFirst: (v) => (exp.transferProofDataUrl = v) },
      { pages: exp.lpjPages, setFirst: (v) => (exp.lpjDataUrl = v) },
      { pages: exp.lpjRefundProofPages, setFirst: (v) => (exp.lpjRefundProofDataUrl = v) },
      ...(exp.attachmentFiles || []).map((f) => ({
        pages: f.pages,
        setFirst: (v: string) => {
          f.dataUrl = v;
        }
      })),
      ...(exp.lpjFiles || []).map((f) => ({
        pages: f.pages,
        setFirst: (v: string) => {
          f.dataUrl = v;
        }
      })),
      ...(exp.procurementLpjBatches || []).flatMap((b) => [
        {
          pages: b.lpjPages,
          setFirst: (v: string) => {
            b.lpjDataUrl = v;
          }
        },
        ...(b.files || []).map((f) => ({
          pages: f.pages,
          setFirst: (v: string) => {
            f.dataUrl = v;
          }
        }))
      ]),
      ...(exp.disbursementLogs || []).map((l) => ({
        pages: l.proofPages,
        setFirst: (v: string) => {
          l.proofDataUrl = v;
        }
      }))
    ];
    for (const grp of pageGroups) {
      if (!Array.isArray(grp.pages)) continue;
      for (let i = 0; i < grp.pages.length; i++) {
        if (typeof grp.pages[i] === 'string' && grp.pages[i].startsWith('data:image/')) {
          grp.pages[i] = await compressImageDataUrl(grp.pages[i], w, q);
        }
      }
      if (grp.pages.length) grp.setFirst(grp.pages[0]);
    }
    if (estimateDocBytes(slimExpenseForCloud(exp)) <= FIRESTORE_DOC_SAFE_BYTES) return true;
  }
  return false;
}

export function openPrintExpenseVoucher(exp: Expense): boolean {
  const totals = calculateExpenseTotals(exp);
  const printWin = window.open('', '_blank', 'width=920,height=760');
  if (!printWin) return false;

  const itemsHTML = (exp.items || [])
    .map((it, idx) => {
      const num = getExpenseItemNumbers(it);
      const isPendingNominal = Boolean(it.noNominalFinance && !num.hasRealizedNominal);
      return `
        <tr>
          <td style="padding:7px 8px; border:1px solid #cbd5e1; text-align:center;">${idx + 1}</td>
          <td style="padding:7px 8px; border:1px solid #cbd5e1;">${escHtml(it.desc)}${
            it.noNominalFinance
              ? ` <span style="display:inline-block; background:#eff6ff; color:#1d4ed8; font-size:9px; font-weight:bold; padding:1px 6px; border-radius:4px; margin-left:4px;">Tanpa nominal${it.financeBookingCategory ? ` · ${escHtml(it.financeBookingCategory)}` : ''}</span>`
              : ''
          }</td>
          <td style="padding:7px 8px; border:1px solid #cbd5e1; text-align:right;">${escHtml(it.qty)}</td>
          <td style="padding:7px 8px; border:1px solid #cbd5e1; text-align:right;">${isPendingNominal ? '—' : escHtml(formatIDR(num.unitPrice))}</td>
          <td style="padding:7px 8px; border:1px solid #cbd5e1; text-align:right; font-weight:bold;">${isPendingNominal ? '—' : escHtml(formatIDR(num.subtotal))}</td>
        </tr>
      `;
    })
    .join('');

  const approvalBoxesHTML = (exp.approvalChain || [])
    .map(
      (step) => `
      <div style="flex:1; min-width:170px; border:1px solid #cbd5e1; border-radius:8px; padding:10px; background:#f8fafc;">
        <div style="font-size:10px; font-weight:bold; color:#64748b; text-transform:uppercase;">Layer ${escHtml(step.layer)} — ${escHtml(step.role)}</div>
        <div style="font-size:12px; font-weight:bold; margin-top:6px; color:${step.status === 'Approved' ? '#047857' : step.status === 'Rejected' ? '#be123c' : '#b45309'};">${escHtml(step.status.toUpperCase())}</div>
        <div style="font-size:11px; color:#1e293b; margin-top:4px;">${escHtml(step.approver || (step.assignedUserName ? `Target: ${step.assignedUserName}` : 'Menunggu Otorisasi'))}</div>
        <div style="font-size:10px; color:#64748b; margin-top:2px;">${escHtml(step.timestamp || '-')}</div>
      </div>
    `
    )
    .join('');

  const snackTableHTML =
    exp.snackParticipants && exp.snackParticipants.length
      ? `
      <div style="margin-top:16px;">
        <div style="font-size:11px; font-weight:bold; margin-bottom:6px; text-transform:uppercase; color:#475569;">Daftar Hadir Peserta Meeting</div>
        <table style="width:100%; border-collapse:collapse; font-size:11px;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="padding:6px; border:1px solid #cbd5e1; width:40px;">No</th>
              <th style="padding:6px; border:1px solid #cbd5e1; text-align:left;">Nama Peserta</th>
              <th style="padding:6px; border:1px solid #cbd5e1; text-align:left;">Divisi</th>
              <th style="padding:6px; border:1px solid #cbd5e1; text-align:left;">Paraf / TTD</th>
            </tr>
          </thead>
          <tbody>
            ${exp.snackParticipants
              .map(
                (p, i) => `
              <tr>
                <td style="padding:6px; border:1px solid #cbd5e1; text-align:center;">${i + 1}</td>
                <td style="padding:6px; border:1px solid #cbd5e1;">${escHtml(p.name)}</td>
                <td style="padding:6px; border:1px solid #cbd5e1;">${escHtml(p.division)}</td>
                <td style="padding:6px; border:1px solid #cbd5e1;">${escHtml(p.signature)}</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `
      : '';

  const filePagesFromAttachments = (exp.attachmentFiles || []).flatMap((f) => {
    const ps = Array.isArray(f.pages) && f.pages.length > 0 ? f.pages : f.dataUrl ? [f.dataUrl] : [];
    return ps.filter(isSafeDataUrl);
  });
  const renderedPageList = (
    filePagesFromAttachments.length > 0
      ? filePagesFromAttachments
      : Array.isArray(exp.attachmentPages) && exp.attachmentPages.length > 0
        ? exp.attachmentPages
        : exp.attachmentDataUrl && isSafeDataUrl(exp.attachmentDataUrl)
          ? [exp.attachmentDataUrl]
          : []
  ).filter(isSafeDataUrl);

  const hasAttachmentFile = Boolean(exp.attachment || renderedPageList.length > 0);
  const attachmentSectionHTML = hasAttachmentFile
    ? `
      <div style="page-break-before: always; margin-top: 26px; padding-top: 18px; border-top: 2px dashed #cbd5e1;">
        <div style="margin-bottom:12px;">
          <div style="font-size:13px; font-weight:800; color:#991b1b; text-transform:uppercase;">Lampiran Pendukung Pengajuan</div>
          <div style="font-size:11px; color:#475569;">No. Form: <b>${escHtml(exp.formNumber)}</b> • Nama File: <b>${escHtml(exp.attachment)}</b></div>
        </div>
        ${
          renderedPageList.length > 0
            ? renderedPageList
                .map(
                  (imgSrc, pIdx) => `
            <div style="${pIdx > 0 ? 'page-break-before: always; margin-top: 16px;' : ''} border:1px solid #cbd5e1; border-radius:8px; padding:10px; text-align:center; background:#ffffff;">
              <div style="font-size:10px; font-weight:bold; color:#64748b; margin-bottom:6px; text-align:right;">Halaman Lampiran ${pIdx + 1} dari ${renderedPageList.length}</div>
              <img src="${imgSrc}" alt="Lampiran ${pIdx + 1}" style="max-width:100%; max-height:800px; object-fit:contain; border-radius:4px;" />
            </div>
          `
                )
                .join('')
            : `<div style="border:1px solid #cbd5e1; border-radius:8px; padding:16px; background:#f8fafc; font-size:12px; color:#334155;">Dokumen lampiran: <b>${escHtml(exp.attachment)}</b>.</div>`
        }
      </div>
    `
    : '';

  const transferPages: { src: string; label: string }[] = [];
  if (Array.isArray(exp.transferProofPages) && exp.transferProofPages.length > 0) {
    exp.transferProofPages.filter(isSafeDataUrl).forEach((src, i) => transferPages.push({ src, label: `${escHtml(exp.transferProofFile || 'Bukti Transfer')} (Hal ${i + 1})` }));
  } else if (exp.transferProofDataUrl && isSafeDataUrl(exp.transferProofDataUrl)) {
    transferPages.push({ src: exp.transferProofDataUrl, label: escHtml(exp.transferProofFile || 'Bukti Transfer') });
  }
  (exp.disbursementLogs || []).forEach((lg, bIdx) => {
    if (Array.isArray(lg.proofPages) && lg.proofPages.length > 0) {
      lg.proofPages.filter(isSafeDataUrl).forEach((src, pIdx) =>
        transferPages.push({ src, label: `Batch #${bIdx + 1}${lg.ref ? ` (${escHtml(lg.ref)})` : ''} - ${escHtml(lg.proofFile || 'Bukti TF')} Hal ${pIdx + 1}` })
      );
    } else if (lg.proofDataUrl && isSafeDataUrl(lg.proofDataUrl)) {
      transferPages.push({ src: lg.proofDataUrl, label: `Batch #${bIdx + 1}${lg.ref ? ` (${escHtml(lg.ref)})` : ''} - ${escHtml(lg.proofFile || 'Bukti TF')}` });
    }
  });

  const hasTransferSection = Boolean(exp.disburseRef || exp.transferProofFile || exp.disbursedDate || (exp.disbursementLogs && exp.disbursementLogs.length > 0));
  const legacyRefs = [exp.disburseRef, ...(exp.disbursementLogs || []).map((l) => l.ref)].filter(Boolean).join(', ');
  const transferProofSectionHTML = hasTransferSection
    ? `
      <div style="page-break-before: always; margin-top: 26px; padding-top: 18px; border-top: 2px dashed #0d9488;">
        <div style="margin-bottom:12px;">
          <div style="font-size:13px; font-weight:800; color:#0f766e; text-transform:uppercase;">Bukti Pencairan & Transfer Dana (Finance)</div>
          <div style="font-size:11px; color:#475569;">No. Form: <b>${escHtml(exp.formNumber)}</b>${legacyRefs ? ` • Ref: <b>${escHtml(legacyRefs)}</b>` : ''}</div>
        </div>
        ${
          transferPages.length > 0
            ? transferPages
                .map(
                  (item, idx) => `
            <div style="${idx > 0 ? 'page-break-before: always; margin-top: 14px;' : ''} border:1px solid #99f6e4; border-radius:8px; padding:10px; text-align:center; background:#f0fdfa;">
              <div style="font-size:10px; font-weight:bold; color:#0f766e; margin-bottom:6px; text-align:right;">${item.label}</div>
              <img src="${item.src}" alt="${item.label}" style="max-width:100%; max-height:800px; object-fit:contain; border-radius:4px;" />
            </div>
          `
                )
                .join('')
            : `<div style="border:1px solid #99f6e4; border-radius:8px; padding:14px; background:#f0fdfa; font-size:12px; color:#115e59;">Pencairan dicatat oleh Finance pada <b>${escHtml(formatDateID(exp.disbursedDate || exp.date))}</b>.</div>`
        }
      </div>
    `
    : '';

  const filePagesFromLpj = (exp.lpjFiles || []).flatMap((f) => {
    const ps = Array.isArray(f.pages) && f.pages.length > 0 ? f.pages : f.dataUrl ? [f.dataUrl] : [];
    return ps.filter(isSafeDataUrl);
  });
  const lpjPagesList = (
    filePagesFromLpj.length > 0
      ? filePagesFromLpj
      : Array.isArray(exp.lpjPages) && exp.lpjPages.length > 0
        ? exp.lpjPages
        : exp.lpjDataUrl && isSafeDataUrl(exp.lpjDataUrl)
          ? [exp.lpjDataUrl]
          : []
  ).filter(isSafeDataUrl);

  const lpjRefundPagesList = (
    Array.isArray(exp.lpjRefundProofPages) && exp.lpjRefundProofPages.length > 0
      ? exp.lpjRefundProofPages
      : exp.lpjRefundProofDataUrl && isSafeDataUrl(exp.lpjRefundProofDataUrl)
        ? [exp.lpjRefundProofDataUrl]
        : []
  ).filter(isSafeDataUrl);

  const lpjRefundSectionHTML =
    exp.lpjRefundProofFile || (exp.lpjRefundAmount || 0) > 0
      ? `
      <div style="margin-top: 16px; border:1px solid #fde68a; border-radius:8px; padding:12px; background:#fffbeb;">
        <div style="font-size:12px; font-weight:800; color:#b45309; text-transform:uppercase;">Bukti Pengembalian Sisa Dana LPJ ke Perusahaan</div>
        <div style="font-size:11px; color:#78350f; margin-top:4px;">Sisa Dikembalikan: <b>${escHtml(formatIDR(exp.lpjRefundAmount || 0))}</b> • File: <b>${escHtml(exp.lpjRefundProofFile || '-')}</b>${exp.lpjRefundRef ? ` • Ref: <b>${escHtml(exp.lpjRefundRef)}</b>` : ''}</div>
        ${
          lpjRefundPagesList.length > 0
            ? lpjRefundPagesList
                .map(
                  (imgSrc, pIdx) => `
            <div style="margin-top:10px; border:1px solid #fcd34d; border-radius:6px; padding:8px; text-align:center; background:#ffffff;">
              <img src="${imgSrc}" alt="Bukti Pengembalian ${pIdx + 1}" style="max-width:100%; max-height:600px; object-fit:contain; border-radius:4px;" />
            </div>`
                )
                .join('')
            : ''
        }
      </div>
    `
      : '';

  const lpjPdfSectionHTML = exp.lpjFile
    ? `
      <div style="page-break-before: always; margin-top: 26px; padding-top: 18px; border-top: 2px dashed #4f46e5;">
        <div style="margin-bottom:12px;">
          <div style="font-size:13px; font-weight:800; color:#3730a3; text-transform:uppercase;">Dokumen Laporan Pertanggungjawaban (LPJ)</div>
          <div style="font-size:11px; color:#475569;">No. Form: <b>${escHtml(exp.formNumber)}</b> • File LPJ: <b>${escHtml(exp.lpjFile)}</b> • Status LPJ: <b>${escHtml(exp.lpjStatus || '-')}</b></div>
        </div>
        ${
          lpjPagesList.length > 0
            ? lpjPagesList
                .map(
                  (imgSrc, pIdx) => `
            <div style="${pIdx > 0 ? 'page-break-before: always; margin-top: 14px;' : ''} border:1px solid #c7d2fe; border-radius:8px; padding:10px; text-align:center; background:#eef2ff;">
              <div style="font-size:10px; font-weight:bold; color:#3730a3; margin-bottom:6px; text-align:right;">Halaman LPJ ${pIdx + 1} dari ${lpjPagesList.length}</div>
              <img src="${imgSrc}" alt="LPJ Hal ${pIdx + 1}" style="max-width:100%; max-height:800px; object-fit:contain; border-radius:4px;" />
            </div>
          `
                )
                .join('')
            : `<div style="border:1px solid #c7d2fe; border-radius:8px; padding:14px; background:#eef2ff; font-size:12px; color:#312e81;">Dokumen LPJ terlampir: <b>${escHtml(exp.lpjFile)}</b>.</div>`
        }
        ${lpjRefundSectionHTML}
      </div>
    `
    : lpjRefundSectionHTML;

  printWin.document.write(`
    <!DOCTYPE html>
    <html lang="id">
    <head>
      <meta charset="UTF-8">
      <title>Voucher Pengajuan - ${escHtml(exp.formNumber)}</title>
      <style>
        body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; padding: 28px; margin: 0; }
        @media print { .no-print { display: none !important; } body { padding: 12px; } }
      </style>
    </head>
    <body>
      <div class="no-print" style="background:#fef2f2; border:1px solid #fecaca; padding:10px 14px; border-radius:8px; margin-bottom:18px; display:flex; justify-content:space-between; align-items:center;">
        <span style="font-size:12px; color:#991b1b; font-weight:bold;">Pratinjau Dokumen PDF — Pilih "Save as PDF" pada tujuan printer.</span>
        <button onclick="window.print()" style="background:#dc2626; color:#fff; border:none; padding:8px 16px; border-radius:6px; font-size:12px; font-weight:bold; cursor:pointer;">Cetak / Simpan PDF</button>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:flex-start; border-bottom:3px solid #dc2626; padding-bottom:14px; margin-bottom:18px;">
        <div>
          <div style="font-size:18px; font-weight:800; color:#991b1b;">PT RAJA RASA KULINER</div>
          <div style="font-size:11px; color:#475569; margin-top:2px;">Formulir Resmi Pengajuan & Pertanggungjawaban Dana Operasional</div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:14px; font-weight:800; font-family:monospace;">${escHtml(exp.formNumber)}</div>
          <div style="font-size:11px; color:#475569; margin-top:2px;">Status: <b>${escHtml(exp.status)}</b></div>
        </div>
      </div>
      <table style="width:100%; font-size:12px; margin-bottom:16px; border-collapse:collapse;">
        <tr>
          <td style="padding:4px 0; width:160px; color:#64748b;">Unit Pengajuan</td>
          <td style="padding:4px 0; font-weight:bold;">: ${escHtml(exp.type)}</td>
          <td style="padding:4px 0; width:150px; color:#64748b;">Tanggal & Jam</td>
          <td style="padding:4px 0; font-weight:bold;">: ${escHtml(formatDateID(exp.date))} (${escHtml(exp.time || '09:00')} WIB)</td>
        </tr>
        <tr>
          <td style="padding:4px 0; color:#64748b;">Nama Pemohon</td>
          <td style="padding:4px 0; font-weight:bold;">: ${escHtml(exp.requester)}</td>
          <td style="padding:4px 0; color:#64748b;">Divisi & Regional</td>
          <td style="padding:4px 0; font-weight:bold;">: ${escHtml(exp.division)}${exp.subDivision ? ` (${escHtml(exp.subDivision)})` : ''}${exp.regional ? ` — ${escHtml(exp.regional)}` : ''}</td>
        </tr>
        <tr>
          <td style="padding:4px 0; color:#64748b;">Keperluan / Judul</td>
          <td colspan="3" style="padding:4px 0; font-weight:bold;">: ${escHtml(exp.title)}</td>
        </tr>
        <tr>
          <td style="padding:4px 0; color:#64748b;">Metode Pencairan</td>
          <td colspan="3" style="padding:4px 0;">: <b>${escHtml(exp.disburseMethod)}</b> — ${
            exp.disburseMethod === 'Transfer'
              ? `${escHtml(exp.bank || '-')} ${escHtml(exp.accountNumber || '(Multi-Vendor)')} a.n. ${escHtml(exp.accountName || '-')}`
              : `${escHtml(exp.cashLocation || '-')} (Penerima: ${escHtml(exp.cashReceiver || '-')})`
          }</td>
        </tr>
        ${
          exp.supplierName || exp.supplierPaymentType || exp.supplierPoNumber
            ? `<tr>
                <td style="padding:4px 0; color:#64748b;">Pemasok &amp; Termin</td>
                <td colspan="3" style="padding:4px 0;">: <b>${escHtml(exp.supplierName || '-')}</b>${
                  exp.supplierPoNumber ? ` • No. PO: <b>${escHtml(exp.supplierPoNumber)}</b>` : ''
                }${
                  exp.supplierPaymentType
                    ? ` — Jenis: <b>${escHtml(exp.supplierPaymentType)}</b>${
                        totals.isPercentageMode ? ` (<b>${totals.paymentPercentage}%</b> dari Kontrak)` : ''
                      }`
                    : ''
                }${
                  exp.supplierPaymentType === 'Pembayaran Dimuka (CBD)' && exp.supplierCbdEstimatedDeliveryDate
                    ? `<div style="margin-top:3px; color:#b45309; font-size:11px;">Estimasi Kirim Barang (CBD): <b>${escHtml(formatDateID(exp.supplierCbdEstimatedDeliveryDate))}</b>${
                        exp.supplierCbdDeliveryNote ? ` (${escHtml(exp.supplierCbdDeliveryNote)})` : ''
                      }</div>`
                    : ''
                }</td>
              </tr>`
            : ''
        }
      </table>
      <table style="width:100%; border-collapse:collapse; font-size:11px; margin-bottom:14px;">
        <thead>
          <tr style="background:#f1f5f9;">
            <th style="padding:8px; border:1px solid #cbd5e1; width:36px;">No</th>
            <th style="padding:8px; border:1px solid #cbd5e1; text-align:left;">Deskripsi Item / Keperluan</th>
            <th style="padding:8px; border:1px solid #cbd5e1; text-align:right; width:55px;">Qty</th>
            <th style="padding:8px; border:1px solid #cbd5e1; text-align:right; width:115px;">Harga Satuan</th>
            <th style="padding:8px; border:1px solid #cbd5e1; text-align:right; width:125px;">Subtotal</th>
          </tr>
        </thead>
        <tbody>${itemsHTML}</tbody>
      </table>
      ${snackTableHTML}
      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:16px; margin-bottom:22px;">
        <div style="flex:1; background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:10px; font-size:11px;">
          <div style="color:#64748b; font-weight:bold;">Terbilang:</div>
          <div style="font-style:italic; font-weight:bold; color:#0f172a; margin-top:4px;"># ${escHtml(terbilang(totals.net))} #</div>
          <div style="color:#64748b; margin-top:8px;">Lampiran Pendukung: <b>${escHtml(exp.attachment || '-')}</b></div>
        </div>
        <table style="width:310px; font-size:12px; border-collapse:collapse;">
          <tr><td style="padding:4px 8px; color:#475569;">Subtotal DPP</td><td style="padding:4px 8px; text-align:right; font-weight:bold;">${escHtml(formatIDR(totals.dpp))}</td></tr>
          <tr><td style="padding:4px 8px; color:#475569;">PPN (11%)</td><td style="padding:4px 8px; text-align:right;">+ ${escHtml(formatIDR(totals.ppn))}</td></tr>
          <tr><td style="padding:4px 8px; color:#475569;">${escHtml(exp.pphLabel || 'Potongan PPh')}</td><td style="padding:4px 8px; text-align:right;">- ${escHtml(formatIDR(totals.pph))}</td></tr>
          ${
            totals.additionalFeesTotal > 0
              ? `<tr><td style="padding:4px 8px; color:#0369a1;">Biaya Lainnya (${escHtml((exp.supplierAdditionalFees || []).map((f) => f.label).join(', '))})</td><td style="padding:4px 8px; text-align:right; color:#0369a1;">+ ${escHtml(formatIDR(totals.additionalFeesTotal))}</td></tr>`
              : ''
          }
          ${
            totals.deductionsTotal > 0
              ? `<tr><td style="padding:4px 8px; color:#b45309;">Potongan (${escHtml((exp.supplierDeductions || []).map((d) => d.label).join(', '))})</td><td style="padding:4px 8px; text-align:right; color:#b45309;">- ${escHtml(formatIDR(totals.deductionsTotal))}</td></tr>`
              : ''
          }
          ${
            totals.isPercentageMode && totals.paymentPercentage < 100
              ? `<tr style="border-top:1px dashed #cbd5e1;"><td style="padding:4px 8px; color:#475569;">Total Tagihan Kontrak (100%)</td><td style="padding:4px 8px; text-align:right; font-weight:bold;">${escHtml(formatIDR(totals.contractTotal))}</td></tr>
                 <tr><td style="padding:4px 8px; color:#4338ca; font-weight:bold;">Skema Persentase (${totals.paymentPercentage}%)</td><td style="padding:4px 8px; text-align:right; color:#4338ca; font-weight:bold;">× ${totals.paymentPercentage}%</td></tr>`
              : ''
          }
          <tr style="background:#fef2f2; border-top:2px solid #dc2626;"><td style="padding:8px; font-weight:800; color:#991b1b;">TOTAL BERSIH</td><td style="padding:8px; text-align:right; font-weight:800; font-size:14px; color:#991b1b;">${escHtml(formatIDR(totals.net))}</td></tr>
        </table>
      </div>
      <div style="font-size:11px; font-weight:bold; text-transform:uppercase; color:#475569; margin-bottom:8px;">Lembar Otorisasi & Persetujuan</div>
      <div style="display:flex; flex-wrap:wrap; gap:10px;">${approvalBoxesHTML}</div>
      ${attachmentSectionHTML}
      ${transferProofSectionHTML}
      ${lpjPdfSectionHTML}
      <script>
        window.onload = function() {
          const imgs = Array.from(document.images || []);
          Promise.all(imgs.map(img => img.complete ? Promise.resolve() : new Promise(res => { img.onload = res; img.onerror = res; })))
            .then(() => setTimeout(() => window.print(), 350));
        };
      <\/script>
    </body>
    </html>
  `);
  printWin.document.close();
  return true;
}

function sanitizeZipSegment(str: string, fallback = 'file'): string {
  const cleaned = String(str || '')
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function decodeDataUrlBinary(dataUrl: string): { bytes: Uint8Array; ext: string } | null {
  const match = /^data:([^;]+);base64,(.+)$/i.exec(String(dataUrl || ''));
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const b64 = match[2];
  const ext = mime.includes('png')
    ? 'png'
    : mime.includes('webp')
      ? 'webp'
      : mime.includes('pdf')
        ? 'pdf'
        : mime.includes('gif')
          ? 'gif'
          : 'jpg';
  const binStr = atob(b64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return { bytes, ext };
}

export interface CollectedExpenseMedia {
  attachments: { label: string; src: string; fileName: string }[];
  transferProofs: { label: string; src: string; fileName: string }[];
  lpjDocs: { label: string; src: string; fileName: string }[];
  lpjRefundProofs: { label: string; src: string; fileName: string }[];
}

export function collectExpenseMedia(exp: Expense): CollectedExpenseMedia {
  const formTag = sanitizeZipSegment(exp.formNumber || exp.id, 'FORM');

  const attachments: { label: string; src: string; fileName: string }[] = [];
  if (Array.isArray(exp.attachmentFiles) && exp.attachmentFiles.length > 0) {
    exp.attachmentFiles.forEach((f, fIdx) => {
      const fPages = (
        Array.isArray(f.pages) && f.pages.length > 0
          ? f.pages
          : f.dataUrl && isSafeDataUrl(f.dataUrl)
            ? [f.dataUrl]
            : []
      ).filter(isSafeDataUrl);
      const base = sanitizeZipSegment((f.fileName || `Lampiran_${fIdx + 1}`).replace(/\.[^.]+$/, ''), `Lampiran_${fIdx + 1}`);
      fPages.forEach((src, pIdx) => {
        const ext = decodeDataUrlBinary(src)?.ext || 'jpg';
        const suffix = fPages.length > 1 ? `_hal${pIdx + 1}` : '';
        attachments.push({
          label: `${f.fileName}${fPages.length > 1 ? ` (Hal ${pIdx + 1})` : ''}`,
          src,
          fileName: `${formTag}_F${fIdx + 1}_${base}${suffix}.${ext}`
        });
      });
    });
  } else {
    const attPages = (
      Array.isArray(exp.attachmentPages) && exp.attachmentPages.length > 0
        ? exp.attachmentPages
        : exp.attachmentDataUrl && isSafeDataUrl(exp.attachmentDataUrl)
          ? [exp.attachmentDataUrl]
          : []
    ).filter(isSafeDataUrl);
    const attBase = sanitizeZipSegment((exp.attachment || 'Lampiran').replace(/\.[^.]+$/, ''), 'Lampiran');
    attPages.forEach((src, i) => {
      const ext = decodeDataUrlBinary(src)?.ext || 'jpg';
      const suffix = attPages.length > 1 ? `_hal${i + 1}` : '';
      attachments.push({
        label: `${exp.attachment || 'Lampiran'}${attPages.length > 1 ? ` (Hal ${i + 1})` : ''}`,
        src,
        fileName: `${formTag}_${attBase}${suffix}.${ext}`
      });
    });
  }

  const transferProofs: { label: string; src: string; fileName: string }[] = [];
  const tfPages = (
    Array.isArray(exp.transferProofPages) && exp.transferProofPages.length > 0
      ? exp.transferProofPages
      : exp.transferProofDataUrl && isSafeDataUrl(exp.transferProofDataUrl)
        ? [exp.transferProofDataUrl]
        : []
  ).filter(isSafeDataUrl);
  const tfBase = sanitizeZipSegment((exp.transferProofFile || 'Bukti_Transfer').replace(/\.[^.]+$/, ''), 'Bukti_Transfer');
  tfPages.forEach((src, i) => {
    const ext = decodeDataUrlBinary(src)?.ext || 'jpg';
    const suffix = tfPages.length > 1 ? `_hal${i + 1}` : '';
    transferProofs.push({
      label: `${exp.transferProofFile || 'Bukti Transfer'}${tfPages.length > 1 ? ` (Hal ${i + 1})` : ''}`,
      src,
      fileName: `${formTag}_${tfBase}${suffix}.${ext}`
    });
  });

  (exp.disbursementLogs || []).forEach((lg, bIdx) => {
    const bPages = (
      Array.isArray(lg.proofPages) && lg.proofPages.length > 0
        ? lg.proofPages
        : lg.proofDataUrl && isSafeDataUrl(lg.proofDataUrl)
          ? [lg.proofDataUrl]
          : []
    ).filter(isSafeDataUrl);
    const bBase = sanitizeZipSegment((lg.proofFile || `Batch${bIdx + 1}_${lg.ref || 'BuktiTF'}`).replace(/\.[^.]+$/, ''), `Batch${bIdx + 1}`);
    bPages.forEach((src, pIdx) => {
      const ext = decodeDataUrlBinary(src)?.ext || 'jpg';
      const suffix = bPages.length > 1 ? `_hal${pIdx + 1}` : '';
      transferProofs.push({
        label: `Batch #${bIdx + 1}${lg.ref ? ` (${lg.ref})` : ''} - ${lg.proofFile || 'Bukti TF'}${bPages.length > 1 ? ` Hal ${pIdx + 1}` : ''}`,
        src,
        fileName: `${formTag}_Batch${bIdx + 1}_${bBase}${suffix}.${ext}`
      });
    });
  });

  const lpjDocs: { label: string; src: string; fileName: string }[] = [];
  if (Array.isArray(exp.lpjFiles) && exp.lpjFiles.length > 0) {
    exp.lpjFiles.forEach((f, fIdx) => {
      const fPages = (
        Array.isArray(f.pages) && f.pages.length > 0
          ? f.pages
          : f.dataUrl && isSafeDataUrl(f.dataUrl)
            ? [f.dataUrl]
            : []
      ).filter(isSafeDataUrl);
      const base = sanitizeZipSegment((f.fileName || `LPJ_${fIdx + 1}`).replace(/\.[^.]+$/, ''), `LPJ_${fIdx + 1}`);
      fPages.forEach((src, pIdx) => {
        const ext = decodeDataUrlBinary(src)?.ext || 'jpg';
        const suffix = fPages.length > 1 ? `_hal${pIdx + 1}` : '';
        lpjDocs.push({
          label: `${f.fileName}${fPages.length > 1 ? ` (Hal ${pIdx + 1})` : ''}`,
          src,
          fileName: `${formTag}_LPJ_F${fIdx + 1}_${base}${suffix}.${ext}`
        });
      });
    });
  } else {
    const lpjPages = (
      Array.isArray(exp.lpjPages) && exp.lpjPages.length > 0
        ? exp.lpjPages
        : exp.lpjDataUrl && isSafeDataUrl(exp.lpjDataUrl)
          ? [exp.lpjDataUrl]
          : []
    ).filter(isSafeDataUrl);
    const lpjBase = sanitizeZipSegment((exp.lpjFile || 'Dokumen_LPJ').replace(/\.[^.]+$/, ''), 'Dokumen_LPJ');
    lpjPages.forEach((src, i) => {
      const ext = decodeDataUrlBinary(src)?.ext || 'jpg';
      const suffix = lpjPages.length > 1 ? `_hal${i + 1}` : '';
      lpjDocs.push({
        label: `${exp.lpjFile || 'Dokumen LPJ'}${lpjPages.length > 1 ? ` (Hal ${i + 1})` : ''}`,
        src,
        fileName: `${formTag}_${lpjBase}${suffix}.${ext}`
      });
    });
  }

  const lpjRefundPages = (
    Array.isArray(exp.lpjRefundProofPages) && exp.lpjRefundProofPages.length > 0
      ? exp.lpjRefundProofPages
      : exp.lpjRefundProofDataUrl && isSafeDataUrl(exp.lpjRefundProofDataUrl)
        ? [exp.lpjRefundProofDataUrl]
        : []
  ).filter(isSafeDataUrl);
  const lpjRefundBase = sanitizeZipSegment((exp.lpjRefundProofFile || 'Bukti_Pengembalian_Sisa_LPJ').replace(/\.[^.]+$/, ''), 'Bukti_Pengembalian_Sisa_LPJ');
  const lpjRefundProofs = lpjRefundPages.map((src, i) => {
    const ext = decodeDataUrlBinary(src)?.ext || 'jpg';
    const suffix = lpjRefundPages.length > 1 ? `_hal${i + 1}` : '';
    return {
      label: `${exp.lpjRefundProofFile || 'Bukti Pengembalian Sisa'}${lpjRefundPages.length > 1 ? ` (Hal ${i + 1})` : ''}`,
      src,
      fileName: `${formTag}_${lpjRefundBase}${suffix}.${ext}`
    };
  });

  return { attachments, transferProofs, lpjDocs, lpjRefundProofs };
}

export type PreviewDocumentCategory =
  | 'Lampiran User'
  | 'Bukti Transfer'
  | 'Dokumen LPJ'
  | 'Bukti Pengembalian Sisa';

export interface PreviewDocumentItem {
  id: string;
  category: PreviewDocumentCategory;
  title: string;
  fileName: string;
  pages: string[];
  rawPdfDataUrl?: string;
  downloadDataUrl: string;
  isPdf: boolean;
  meta?: string;
}

function normalizeSafePages(pages?: string[], fallbackDataUrl?: string): string[] {
  const raw =
    Array.isArray(pages) && pages.length > 0
      ? pages
      : fallbackDataUrl && isSafeDataUrl(fallbackDataUrl)
        ? [fallbackDataUrl]
        : [];
  return raw.filter((p) => typeof p === 'string' && isSafeDataUrl(p));
}

function buildDocItem(params: {
  id: string;
  category: PreviewDocumentCategory;
  title: string;
  fileName: string;
  pages: string[];
  meta?: string;
}): PreviewDocumentItem | null {
  const { id, category, title, fileName, pages, meta } = params;
  if (pages.length === 0) return null;
  const rawPdf = pages.find((p) => p.toLowerCase().startsWith('data:application/pdf'));
  const isPdf = Boolean(rawPdf) || /\.pdf$/i.test(fileName.trim()) || /\.pdf$/i.test(title.trim());
  const firstSrc = pages[0];
  return {
    id,
    category,
    title: title || fileName || 'Dokumen',
    fileName: fileName || title || 'dokumen',
    pages,
    rawPdfDataUrl: rawPdf,
    downloadDataUrl: rawPdf || firstSrc,
    isPdf,
    meta
  };
}

export function buildPreviewDocumentFromUploadedEntry(
  entry: UploadedFileEntry,
  category: PreviewDocumentCategory = 'Lampiran User',
  idx = 0,
  meta?: string
): PreviewDocumentItem | null {
  const pages = normalizeSafePages(entry.pages, entry.dataUrl);
  return buildDocItem({
    id: entry.id || `${category}-${idx}-${entry.fileName}`,
    category,
    title: entry.fileName || `Dokumen ${idx + 1}`,
    fileName: entry.fileName || `Dokumen_${idx + 1}`,
    pages,
    meta
  });
}

export function collectPreviewDocuments(exp: Expense): PreviewDocumentItem[] {
  const docs: PreviewDocumentItem[] = [];
  const formTag = sanitizeZipSegment(exp.formNumber || exp.id, 'FORM');

  // 1. Lampiran User
  if (Array.isArray(exp.attachmentFiles) && exp.attachmentFiles.length > 0) {
    exp.attachmentFiles.forEach((f, idx) => {
      const doc = buildPreviewDocumentFromUploadedEntry(f, 'Lampiran User', idx);
      if (doc) {
        docs.push({ ...doc, id: `att-file-${idx}` });
      }
    });
  } else {
    const attPages = normalizeSafePages(exp.attachmentPages, exp.attachmentDataUrl);
    const doc = buildDocItem({
      id: 'att-legacy',
      category: 'Lampiran User',
      title: exp.attachment || 'Lampiran Dokumen',
      fileName: exp.attachment || `${formTag}_Lampiran`,
      pages: attPages
    });
    if (doc) docs.push(doc);
  }

  // 2. Bukti Transfer / Pencairan Finance (Full & Partial Batches)
  const tfPages = normalizeSafePages(exp.transferProofPages, exp.transferProofDataUrl);
  const fullTfDoc = buildDocItem({
    id: 'tf-full',
    category: 'Bukti Transfer',
    title: exp.transferProofFile || 'Bukti Transfer Pencairan',
    fileName: exp.transferProofFile || `${formTag}_Bukti_Transfer`,
    pages: tfPages,
    meta: exp.disbursedDate ? `Dicairkan: ${formatDateID(exp.disbursedDate)}` : undefined
  });
  if (fullTfDoc) docs.push(fullTfDoc);

  (exp.disbursementLogs || []).forEach((lg, bIdx) => {
    const bPages = normalizeSafePages(lg.proofPages, lg.proofDataUrl);
    const bDoc = buildDocItem({
      id: `tf-batch-${bIdx}`,
      category: 'Bukti Transfer',
      title: lg.proofFile || `Bukti Pencairan Batch #${bIdx + 1}`,
      fileName: lg.proofFile || `${formTag}_Batch${bIdx + 1}`,
      pages: bPages,
      meta: `${formatDateID(lg.date)} · ${lg.itemsSummary}`
    });
    if (bDoc) docs.push(bDoc);
  });

  // 3. Dokumen LPJ (Multi-file, legacy single file, and Procurement Finance LPJ batches)
  if (Array.isArray(exp.lpjFiles) && exp.lpjFiles.length > 0) {
    exp.lpjFiles.forEach((f, idx) => {
      const doc = buildPreviewDocumentFromUploadedEntry(
        f,
        'Dokumen LPJ',
        idx,
        exp.lpjSubmittedDate ? `Dikirim: ${exp.lpjSubmittedDate}` : undefined
      );
      if (doc) {
        docs.push({ ...doc, id: `lpj-file-${idx}` });
      }
    });
  } else {
    const lpjPages = normalizeSafePages(exp.lpjPages, exp.lpjDataUrl);
    const lpjDoc = buildDocItem({
      id: 'lpj-legacy',
      category: 'Dokumen LPJ',
      title: exp.lpjFile || 'Dokumen LPJ',
      fileName: exp.lpjFile || `${formTag}_Dokumen_LPJ`,
      pages: lpjPages,
      meta: exp.lpjSubmittedDate ? `Dikirim: ${exp.lpjSubmittedDate}` : undefined
    });
    if (lpjDoc) docs.push(lpjDoc);
  }

  (exp.procurementLpjBatches || []).forEach((b, bIdx) => {
    const batchMeta = `${b.mode}: ${b.batchLabel} · ${b.submittedAt}`;
    if (Array.isArray(b.files) && b.files.length > 0) {
      b.files.forEach((f, fIdx) => {
        const doc = buildPreviewDocumentFromUploadedEntry(f, 'Dokumen LPJ', fIdx, batchMeta);
        if (doc) {
          docs.push({ ...doc, id: `proc-lpj-${b.id}-file-${fIdx}` });
        }
      });
    } else {
      const bPages = normalizeSafePages(b.lpjPages, b.lpjDataUrl);
      const doc = buildDocItem({
        id: `proc-lpj-${b.id}-single-${bIdx}`,
        category: 'Dokumen LPJ',
        title: b.lpjFile || b.batchLabel || `LPJ Pengadaan #${bIdx + 1}`,
        fileName: b.lpjFile || `${formTag}_LPJ_Batch_${bIdx + 1}`,
        pages: bPages,
        meta: batchMeta
      });
      if (doc) docs.push(doc);
    }
  });

  // 4. Bukti Pengembalian Sisa Dana LPJ
  const refundPages = normalizeSafePages(exp.lpjRefundProofPages, exp.lpjRefundProofDataUrl);
  const refundDoc = buildDocItem({
    id: 'lpj-refund',
    category: 'Bukti Pengembalian Sisa',
    title: exp.lpjRefundProofFile || 'Bukti Transfer Pengembalian Sisa Dana',
    fileName: exp.lpjRefundProofFile || `${formTag}_Bukti_Pengembalian_Sisa`,
    pages: refundPages,
    meta: exp.lpjRefundAmount ? `Nominal Sisa: ${formatIDR(exp.lpjRefundAmount)}` : undefined
  });
  if (refundDoc) docs.push(refundDoc);

  return docs;
}

export function buildInteractiveReportHTML(expenses: Expense[], unitLabel = 'Semua Unit'): string {
  const active = expenses.filter((e) => e.status !== 'Dibatalkan' && e.status !== 'Ditolak');
  const totalNet = active.reduce((s, e) => s + calculateExpenseTotals(e).net, 0);
  const pendingCount = active.filter((e) => e.status === 'Menunggu Approval').length;
  const readyCount = active.filter((e) => e.status === 'Siap Dicairkan' || e.status === 'Dicairkan Parsial').length;
  const disbursedCount = active.filter((e) => e.status === 'Dicairkan').length;

  const renderMediaGroup = (title: string, items: { label: string; src: string; fileName: string }[], emptyText?: string) => {
    if (items.length === 0) {
      return emptyText
        ? `<div class="media-box"><div class="media-title">${escHtml(title)}</div><div class="muted">${escHtml(emptyText)}</div></div>`
        : '';
    }
    return `
      <div class="media-box">
        <div class="media-title">${escHtml(title)} (${items.length})</div>
        <div class="media-grid">
          ${items
            .map((m) =>
              m.src.startsWith('data:application/pdf')
                ? `<div class="media-item"><div class="muted" style="margin-bottom:6px;">${escHtml(m.label)}</div><a class="dl-btn" href="${m.src}" download="${escHtml(m.fileName)}">Unduh PDF</a></div>`
                : `<div class="media-item"><div class="muted" style="margin-bottom:6px;">${escHtml(m.label)}</div><img src="${m.src}" alt="${escHtml(m.label)}" /><div style="margin-top:6px;"><a class="dl-btn" href="${m.src}" download="${escHtml(m.fileName)}">Unduh File</a></div></div>`
            )
            .join('')}
        </div>
      </div>`;
  };

  const rowsHtml = expenses
    .map((e) => {
      const t = calculateExpenseTotals(e);
      const media = collectExpenseMedia(e);
      const hasAnyDoc =
        media.attachments.length > 0 ||
        media.transferProofs.length > 0 ||
        media.lpjDocs.length > 0 ||
        media.lpjRefundProofs.length > 0 ||
        Boolean(e.attachment || e.transferProofFile || e.lpjFile || e.lpjRefundProofFile || e.disburseRef);

      const docsBadgeHtml = [
        e.attachment || media.attachments.length ? `<span class="doc-pill doc-att">Lampiran${media.attachments.length ? ` (${media.attachments.length})` : ''}</span>` : '',
        e.transferProofFile || e.disburseRef || media.transferProofs.length ? `<span class="doc-pill doc-tf">Bukti TF${media.transferProofs.length ? ` (${media.transferProofs.length})` : ''}</span>` : '',
        e.lpjFile || media.lpjDocs.length ? `<span class="doc-pill doc-lpj">LPJ${media.lpjDocs.length ? ` (${media.lpjDocs.length})` : ''}</span>` : '',
        e.lpjRefundProofFile || media.lpjRefundProofs.length ? `<span class="doc-pill doc-tf">Refund Sisa${media.lpjRefundProofs.length ? ` (${media.lpjRefundProofs.length})` : ''}</span>` : ''
      ]
        .filter(Boolean)
        .join(' ');

      const detailSectionHtml = hasAnyDoc
        ? `<div class="media-stack">
            ${renderMediaGroup('Lampiran User', media.attachments, e.attachment ? `File tercatat: ${e.attachment}` : 'Tidak ada lampiran')}
            ${renderMediaGroup('Bukti Transfer / Pencairan Finance', media.transferProofs, e.transferProofFile ? `File tercatat: ${e.transferProofFile}` : e.disbursedDate ? `Dicairkan: ${formatDateID(e.disbursedDate)}` : 'Belum ada bukti transfer')}
            ${renderMediaGroup('Dokumen LPJ', media.lpjDocs, e.lpjFile ? `File LPJ: ${e.lpjFile} (${e.lpjStatus || '-'})` : `Status LPJ: ${e.lpjStatus || 'Belum Dikirim'}`)}
            ${
              media.lpjRefundProofs.length > 0 || e.lpjRefundProofFile || (e.lpjRefundAmount || 0) > 0
                ? renderMediaGroup(
                    'Bukti Pengembalian Sisa LPJ',
                    media.lpjRefundProofs,
                    `Sisa: ${formatIDR(e.lpjRefundAmount || 0)} · File: ${e.lpjRefundProofFile || '-'}`
                  )
                : ''
            }
          </div>`
        : '<div class="muted">Belum ada lampiran, bukti transfer, maupun dokumen LPJ.</div>';

      return `
        <tr data-status="${escHtml(e.status)}" data-search="${escHtml(`${e.formNumber} ${e.title} ${e.requester} ${e.division} ${e.subDivision || ''}`.toLowerCase())}">
          <td class="mono">${escHtml(e.formNumber)}</td>
          <td>${escHtml(formatDateID(e.date))} <span class="muted">${escHtml(e.time || '09:00')} WIB</span></td>
          <td>
            <strong>${escHtml(e.title)}</strong>
            <div class="muted">${escHtml(e.type)} · ${escHtml(e.requester)}</div>
            ${docsBadgeHtml ? `<div style="margin-top:6px; display:flex; flex-wrap:wrap; gap:4px;">${docsBadgeHtml}</div>` : ''}
            <details style="margin-top:8px;">
              <summary style="cursor:pointer; font-size:11px; font-weight:700; color:var(--accent);">Lihat Lampiran, Bukti TF &amp; LPJ</summary>
              <div style="margin-top:8px;">${detailSectionHtml}</div>
            </details>
          </td>
          <td>${escHtml(e.division)}${e.subDivision ? `<div class="muted">${escHtml(e.subDivision)}</div>` : ''}</td>
          <td class="right mono"><strong>${escHtml(formatIDR(t.net))}</strong></td>
          <td><span class="badge badge-${escHtml(e.status.toLowerCase().replace(/\s+/g, '-'))}">${escHtml(e.status)}</span><div class="muted" style="margin-top:4px;">LPJ: ${escHtml(e.lpjStatus || 'Belum Dikirim')}</div></td>
        </tr>`;
    })
    .join('');

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Laporan Pengajuan Dana — PT Raja Rasa Kuliner</title>
  <style>
    :root { --bg:#f1f5f9; --card:#ffffff; --text:#0f172a; --muted:#64748b; --border:#e2e8f0; --accent:#dc2626; }
    .dark { --bg:#020617; --card:#0f172a; --text:#f1f5f9; --muted:#94a3b8; --border:#1e293b; --accent:#ef4444; }
    * { box-sizing:border-box; }
    body { margin:0; font-family:'Plus Jakarta Sans', system-ui, -apple-system, sans-serif; background:var(--bg); color:var(--text); transition:background .2s,color .2s; padding:24px; }
    .wrap { max-width:1240px; margin:0 auto; }
    .top { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; margin-bottom:20px; }
    .brand { display:flex; align-items:center; gap:12px; }
    .logo { width:40px; height:40px; border-radius:10px; background:#dc2626; color:#fff; display:flex; align-items:center; justify-content:center; font-weight:800; }
    h1 { margin:0; font-size:20px; }
    .muted { color:var(--muted); font-size:12px; }
    .kpis { display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:12px; margin-bottom:18px; }
    .card { background:var(--card); border:1px solid var(--border); border-radius:14px; padding:16px; }
    .kpi-val { font-size:22px; font-weight:800; margin-top:6px; font-variant-numeric:tabular-nums; }
    .toolbar { display:flex; flex-wrap:wrap; gap:10px; margin-bottom:12px; align-items:center; justify-content:space-between; }
    input, select, button { font:inherit; font-size:13px; border-radius:8px; border:1px solid var(--border); background:var(--card); color:var(--text); padding:8px 12px; }
    button { cursor:pointer; font-weight:600; }
    button.primary { background:var(--accent); color:#fff; border-color:var(--accent); }
    table { width:100%; border-collapse:collapse; font-size:13px; }
    th, td { padding:11px 12px; border-bottom:1px solid var(--border); text-align:left; vertical-align:top; }
    th { font-size:11px; text-transform:uppercase; color:var(--muted); }
    .right { text-align:right; }
    .mono { font-family:ui-monospace, SFMono-Regular, monospace; font-variant-numeric:tabular-nums; }
    .badge { display:inline-block; padding:3px 9px; border-radius:6px; font-size:11px; font-weight:700; background:#e2e8f0; color:#334155; }
    .badge-menunggu-approval { background:#fef3c7; color:#92400e; }
    .badge-siap-dicairkan { background:#dbeafe; color:#1e40af; }
    .badge-dicairkan-parsial { background:#ccfbf1; color:#115e59; }
    .badge-dicairkan { background:#d1fae5; color:#065f46; }
    .badge-ditolak { background:#ffe4e6; color:#9f1239; }
    .doc-pill { display:inline-block; padding:2px 7px; border-radius:6px; font-size:10px; font-weight:700; }
    .doc-att { background:#e0e7ff; color:#3730a3; }
    .doc-tf { background:#ccfbf1; color:#0f766e; }
    .doc-lpj { background:#f3e8ff; color:#6b21a8; }
    .media-stack { display:flex; flex-direction:column; gap:10px; }
    .media-box { border:1px solid var(--border); border-radius:10px; padding:10px; background:rgba(148,163,184,0.06); }
    .media-title { font-size:11px; font-weight:800; text-transform:uppercase; margin-bottom:8px; }
    .media-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:10px; }
    .media-item { border:1px solid var(--border); border-radius:8px; padding:8px; background:var(--card); text-align:center; }
    .media-item img { max-width:100%; max-height:260px; object-fit:contain; border-radius:6px; }
    .dl-btn { display:inline-block; padding:4px 10px; border-radius:6px; background:#dc2626; color:#fff; font-size:11px; font-weight:700; text-decoration:none; }
    @media print { .no-print { display:none !important; } body { background:#fff; color:#000; padding:0; } details { open:true; } }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="top">
      <div class="brand">
        <div class="logo">RR</div>
        <div>
          <h1>Laporan Pengajuan Dana &amp; Lampiran — PT Raja Rasa Kuliner</h1>
          <div class="muted">Unit: ${escHtml(unitLabel)} · Total ${expenses.length} Dokumen · Diekspor ${escHtml(new Date().toLocaleString('id-ID'))}</div>
        </div>
      </div>
      <div class="no-print" style="display:flex; gap:8px;">
        <button onclick="document.querySelectorAll('details').forEach(d => d.open = !d.open)">Buka / Tutup Semua Lampiran</button>
        <button onclick="document.documentElement.classList.toggle('dark')">Mode Gelap / Terang</button>
        <button class="primary" onclick="window.print()">Cetak / PDF</button>
      </div>
    </div>
    <div class="kpis">
      <div class="card"><div class="muted">Total Pengajuan Aktif</div><div class="kpi-val">${escHtml(formatIDR(totalNet))}</div><div class="muted">${active.length} Dokumen</div></div>
      <div class="card"><div class="muted">Menunggu Approval</div><div class="kpi-val" style="color:#d97706;">${pendingCount} Dok</div></div>
      <div class="card"><div class="muted">Siap Dicairkan</div><div class="kpi-val" style="color:#2563eb;">${readyCount} Dok</div></div>
      <div class="card"><div class="muted">Sudah Dicairkan</div><div class="kpi-val" style="color:#059669;">${disbursedCount} Dok</div></div>
    </div>
    <div class="card" style="overflow-x:auto;">
      <div class="toolbar no-print">
        <input id="q" type="search" placeholder="Cari no form, judul, pemohon..." oninput="filterRows()" style="min-width:260px;" />
        <select id="st" onchange="filterRows()">
          <option value="">Semua Status</option>
          <option value="Menunggu Approval">Menunggu Approval</option>
          <option value="Siap Dicairkan">Siap Dicairkan</option>
          <option value="Dicairkan Parsial">Dicairkan Parsial</option>
          <option value="Hold Finance">Hold Finance</option>
          <option value="Dicairkan">Dicairkan</option>
          <option value="Ditolak">Ditolak</option>
          <option value="Dibatalkan">Dibatalkan</option>
        </select>
      </div>
      <table>
        <thead><tr><th>No. Form</th><th>Tanggal</th><th>Keperluan, Pemohon &amp; Lampiran</th><th>Departemen</th><th class="right">Total Bersih</th><th>Status</th></tr></thead>
        <tbody id="rows">${rowsHtml}</tbody>
      </table>
    </div>
  </div>
  <script>
    function filterRows(){
      var q = (document.getElementById('q').value || '').toLowerCase();
      var st = document.getElementById('st').value;
      document.querySelectorAll('#rows tr').forEach(function(tr){
        var matchQ = !q || (tr.dataset.search || '').indexOf(q) !== -1;
        var matchS = !st || tr.dataset.status === st;
        tr.style.display = (matchQ && matchS) ? '' : 'none';
      });
    }
  <\/script>
</body>
</html>`;
}

export function downloadInteractiveReportHTML(expenses: Expense[], unitLabel = 'Semua Unit', dateStr = ''): void {
  const html = buildInteractiveReportHTML(expenses, unitLabel);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `RajaRasa_Laporan_Pengajuan_${dateStr || getLocalTodayDateStr()}.html`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function buildExpensesXlsxBuffer(
  expenses: Expense[],
  filterSummary = '',
  slaSettings?: Partial<FinanceSlaSettings> | null
): Promise<Uint8Array> {
  const matrix = buildExportTabularMatrix(expenses, slaSettings);
  const nowStr = new Date().toLocaleString('id-ID');
  const titleRows: (string | number)[][] = [
    ['PT RAJA RASA KULINER — REKAP LAPORAN PENGAJUAN & PENCAIRAN DANA'],
    [
      `Tanggal Unduh: ${nowStr}`,
      `Total Dokumen: ${expenses.length}`,
      filterSummary ? `Filter Aktif: ${filterSummary}` : 'Filter Aktif: Semua Data'
    ],
    []
  ];

  const rekapRows: (string | number)[][] = [
    ...titleRows,
    matrix.headers,
    ...matrix.rows,
    [],
    matrix.totalsRow
  ];

  const detailRows: (string | number)[][] = [
    ['PT RAJA RASA KULINER — RINCIAN PER ITEM PENGAJUAN'],
    [`Total Item: ${matrix.itemDetailRows.length}`, filterSummary ? `Filter Aktif: ${filterSummary}` : ''],
    [],
    matrix.itemDetailHeaders,
    ...matrix.itemDetailRows
  ];

  return generateXlsxBytes([
    { name: 'Rekap Pengajuan', rows: rekapRows, headerRowIndex: 3 },
    { name: 'Rincian Per Item', rows: detailRows, headerRowIndex: 3 }
  ]);
}

export async function exportExpensesXlsxFile(
  expenses: Expense[],
  filterSummary = '',
  customFileName?: string,
  slaSettings?: Partial<FinanceSlaSettings> | null
): Promise<{ fileName: string; rowCount: number }> {
  const xlsxBytes = await buildExpensesXlsxBuffer(expenses, filterSummary, slaSettings);
  const blob = new Blob([xlsxBytes as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const fileName = customFileName || `RajaRasa_Export_Pengajuan_${getLocalTodayDateStr()}.xlsx`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
  return { fileName, rowCount: expenses.length };
}

export async function exportExpensesPackageZip(
  expenses: Expense[],
  unitLabel = 'Semua Unit',
  customFileName?: string,
  filterSummary = '',
  slaSettings?: Partial<FinanceSlaSettings> | null
): Promise<{ fileName: string; fileCount: number }> {
  const zip = new JSZip();
  const summaryText = filterSummary || unitLabel;
  const csvContent = exportExpensesCSVContent(expenses, new Date().toLocaleString('id-ID'), summaryText, slaSettings);
  const xlsxBytes = await buildExpensesXlsxBuffer(expenses, summaryText, slaSettings);
  zip.file('Rekap_Pengajuan.xlsx', xlsxBytes);
  zip.file('Rekap_Pengajuan.csv', csvContent);
  zip.file('Laporan_Lengkap_Lampiran.html', buildInteractiveReportHTML(expenses, summaryText));

  let mediaCount = 0;
  const attFolder = zip.folder('1_Lampiran_User');
  const tfFolder = zip.folder('2_Bukti_Transfer');
  const lpjFolder = zip.folder('3_Dokumen_LPJ');
  const refundFolder = zip.folder('4_Bukti_Pengembalian_Sisa_LPJ');

  expenses.forEach((exp) => {
    const media = collectExpenseMedia(exp);
    media.attachments.forEach((item) => {
      const bin = decodeDataUrlBinary(item.src);
      if (bin && attFolder) {
        attFolder.file(item.fileName, bin.bytes);
        mediaCount += 1;
      }
    });
    media.transferProofs.forEach((item) => {
      const bin = decodeDataUrlBinary(item.src);
      if (bin && tfFolder) {
        tfFolder.file(item.fileName, bin.bytes);
        mediaCount += 1;
      }
    });
    media.lpjDocs.forEach((item) => {
      const bin = decodeDataUrlBinary(item.src);
      if (bin && lpjFolder) {
        lpjFolder.file(item.fileName, bin.bytes);
        mediaCount += 1;
      }
    });
    media.lpjRefundProofs.forEach((item) => {
      const bin = decodeDataUrlBinary(item.src);
      if (bin && refundFolder) {
        refundFolder.file(item.fileName, bin.bytes);
        mediaCount += 1;
      }
    });
  });

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  const fileName = customFileName || `RajaRasa_Pengajuan_Lengkap_${getLocalTodayDateStr()}.zip`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);

  return { fileName, fileCount: mediaCount };
}

