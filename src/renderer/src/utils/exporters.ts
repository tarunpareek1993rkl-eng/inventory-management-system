import * as XLSX from 'xlsx';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { ReportColumn } from '@shared/types';
import { api } from '../api/client';
import { formatDate, formatMoney } from './format';

/**
 * Export pipeline.
 *
 * Workbooks and PDFs are generated in the renderer and handed to the main
 * process as base64, which then shows the native save dialog. Nothing is
 * written to disk without the user choosing a location.
 */

export interface ExportPayload {
  title: string;
  subtitle?: string;
  columns: ReportColumn[];
  rows: Record<string, unknown>[];
  totals?: Record<string, number>;
  company?: string;
  generatedAt?: string;
  orientation?: 'portrait' | 'landscape';
}

function cellValue(row: Record<string, unknown>, column: ReportColumn): string | number {
  const raw = row[column.key];
  if (raw === null || raw === undefined) return '';
  if (column.type === 'currency' || column.type === 'number') {
    const num = Number(raw);
    return Number.isFinite(num) ? num : String(raw);
  }
  if (column.type === 'date') return formatDate(String(raw));
  return String(raw);
}

function displayValue(row: Record<string, unknown>, column: ReportColumn): string {
  const raw = cellValue(row, column);
  if (column.type === 'currency') return formatMoney(Number(raw));
  if (column.type === 'number') return String(raw);
  return String(raw);
}

function safeName(title: string, extension: string): string {
  const stamp = new Date().toISOString().slice(0, 10);
  return `${title.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')}-${stamp}.${extension}`;
}

/* ------------------------------------------------------------------ Excel */

export async function exportToExcel(payload: ExportPayload): Promise<boolean> {
  const header = payload.columns.map((column) => column.title);
  const body = payload.rows.map((row) => payload.columns.map((column) => cellValue(row, column)));

  const aoa: (string | number)[][] = [
    [payload.company ?? payload.title],
    [payload.title],
    [payload.subtitle ?? ''],
    [`Generated: ${payload.generatedAt ?? new Date().toLocaleString()}`],
    [],
    header,
    ...body
  ];

  if (payload.totals && Object.keys(payload.totals).length > 0) {
    aoa.push(
      payload.columns.map((column, index) => {
        if (index === 0) return 'TOTAL';
        const total = payload.totals?.[column.key];
        return total === undefined ? '' : Number(total);
      })
    );
  }

  const sheet = XLSX.utils.aoa_to_sheet(aoa);
  sheet['!cols'] = payload.columns.map((column) => ({ wch: Math.max(10, Math.round((column.width ?? 110) / 7)) }));
  sheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: Math.max(0, header.length - 1) } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: Math.max(0, header.length - 1) } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: Math.max(0, header.length - 1) } }
  ];
  sheet['!freeze'] = { xSplit: 0, ySplit: 6 };

  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, payload.title.slice(0, 28) || 'Report');
  const base64 = XLSX.write(book, { bookType: 'xlsx', type: 'base64' }) as string;

  const result = await api.files.save({
    defaultName: safeName(payload.title, 'xlsx'),
    data: base64,
    filters: [{ name: 'Excel workbook', extensions: ['xlsx'] }],
    openAfterSave: true
  });
  return result.saved;
}

/* -------------------------------------------------------------------- PDF */

/** The standard PDF fonts are Latin-1 only, so unsupported glyphs are mapped. */
function pdfSafe(value: string): string {
  return value
    .replace(/₹/g, 'Rs.')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    // eslint-disable-next-line no-control-regex
    .replace(/[^\x00-\xFF]/g, '?');
}

function fit(text: string, font: PDFFont, size: number, maxWidth: number): string {
  const safe = pdfSafe(text);
  if (font.widthOfTextAtSize(safe, size) <= maxWidth) return safe;
  let low = 0;
  let high = safe.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (font.widthOfTextAtSize(`${safe.slice(0, mid)}...`, size) <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return `${safe.slice(0, low)}...`;
}

export async function buildPdf(payload: ExportPayload): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const landscape = (payload.orientation ?? 'landscape') === 'landscape';
  const pageWidth = landscape ? 842 : 595;
  const pageHeight = landscape ? 595 : 842;
  const margin = 28;
  const usableWidth = pageWidth - margin * 2;

  // Distribute the declared column widths across the printable area.
  const declared = payload.columns.map((column) => column.width ?? 90);
  const declaredTotal = declared.reduce((acc, width) => acc + width, 0) || 1;
  const widths = declared.map((width) => (width / declaredTotal) * usableWidth);

  const headerSize = 8;
  const bodySize = 7.6;
  const rowHeight = 15;

  let page: PDFPage = doc.addPage([pageWidth, pageHeight]);
  let cursorY = pageHeight - margin;
  let pageNumber = 1;

  const drawDocumentHeader = (): void => {
    page.drawText(pdfSafe(payload.company ?? ''), {
      x: margin,
      y: cursorY - 10,
      size: 13,
      font: bold,
      color: rgb(0.06, 0.12, 0.26)
    });
    page.drawText(pdfSafe(payload.title), { x: margin, y: cursorY - 26, size: 11, font: bold });
    if (payload.subtitle) {
      page.drawText(fit(payload.subtitle, font, 8.5, usableWidth - 180), {
        x: margin,
        y: cursorY - 38,
        size: 8.5,
        font,
        color: rgb(0.35, 0.4, 0.5)
      });
    }
    const stamp = `Generated: ${payload.generatedAt ?? new Date().toLocaleString()}`;
    page.drawText(pdfSafe(stamp), {
      x: pageWidth - margin - font.widthOfTextAtSize(pdfSafe(stamp), 8),
      y: cursorY - 10,
      size: 8,
      font,
      color: rgb(0.4, 0.45, 0.55)
    });
    page.drawLine({
      start: { x: margin, y: cursorY - 46 },
      end: { x: pageWidth - margin, y: cursorY - 46 },
      thickness: 1,
      color: rgb(0.1, 0.2, 0.4)
    });
    cursorY -= 54;
  };

  const drawTableHeader = (): void => {
    page.drawRectangle({
      x: margin,
      y: cursorY - rowHeight + 3,
      width: usableWidth,
      height: rowHeight,
      color: rgb(0.91, 0.94, 0.98)
    });
    let x = margin;
    payload.columns.forEach((column, index) => {
      const width = widths[index];
      const text = fit(column.title, bold, headerSize, width - 6);
      const offset =
        column.align === 'right' ? width - 4 - bold.widthOfTextAtSize(text, headerSize) : 3;
      page.drawText(text, { x: x + offset, y: cursorY - rowHeight + 8, size: headerSize, font: bold });
      x += width;
    });
    cursorY -= rowHeight;
  };

  const newPage = (): void => {
    page = doc.addPage([pageWidth, pageHeight]);
    pageNumber += 1;
    cursorY = pageHeight - margin;
    drawDocumentHeader();
    drawTableHeader();
  };

  drawDocumentHeader();
  drawTableHeader();

  for (const row of payload.rows) {
    if (cursorY - rowHeight < margin + 24) newPage();

    let x = margin;
    payload.columns.forEach((column, index) => {
      const width = widths[index];
      const text = fit(displayValue(row, column), font, bodySize, width - 6);
      const offset = column.align === 'right' ? width - 4 - font.widthOfTextAtSize(text, bodySize) : 3;
      page.drawText(text, { x: x + offset, y: cursorY - rowHeight + 8, size: bodySize, font });
      x += width;
    });

    page.drawLine({
      start: { x: margin, y: cursorY - rowHeight + 2 },
      end: { x: pageWidth - margin, y: cursorY - rowHeight + 2 },
      thickness: 0.4,
      color: rgb(0.82, 0.85, 0.9)
    });
    cursorY -= rowHeight;
  }

  if (payload.totals && Object.keys(payload.totals).length > 0) {
    if (cursorY - rowHeight < margin + 24) newPage();
    page.drawRectangle({
      x: margin,
      y: cursorY - rowHeight + 3,
      width: usableWidth,
      height: rowHeight,
      color: rgb(0.94, 0.96, 0.99)
    });
    let x = margin;
    payload.columns.forEach((column, index) => {
      const width = widths[index];
      const total = payload.totals?.[column.key];
      const text =
        index === 0 ? 'TOTAL' : total === undefined ? '' : formatMoney(total, column.type === 'number' ? 0 : 2);
      const drawn = fit(text, bold, bodySize, width - 6);
      const offset = index === 0 ? 3 : width - 4 - bold.widthOfTextAtSize(drawn, bodySize);
      page.drawText(drawn, { x: x + offset, y: cursorY - rowHeight + 8, size: bodySize, font: bold });
      x += width;
    });
    cursorY -= rowHeight;
  }

  // Footer with page numbers, added once the total is known.
  const pages = doc.getPages();
  pages.forEach((current, index) => {
    const label = pdfSafe(`Page ${index + 1} of ${pages.length}`);
    current.drawText(label, {
      x: pageWidth - margin - font.widthOfTextAtSize(label, 7.5),
      y: margin - 12,
      size: 7.5,
      font,
      color: rgb(0.45, 0.5, 0.6)
    });
    current.drawText(pdfSafe(`${payload.rows.length} record(s)`), {
      x: margin,
      y: margin - 12,
      size: 7.5,
      font,
      color: rgb(0.45, 0.5, 0.6)
    });
  });

  return doc.save();
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function exportToPdf(payload: ExportPayload): Promise<boolean> {
  const bytes = await buildPdf(payload);
  const result = await api.files.save({
    defaultName: safeName(payload.title, 'pdf'),
    data: toBase64(bytes),
    filters: [{ name: 'PDF document', extensions: ['pdf'] }],
    openAfterSave: true
  });
  return result.saved;
}

/** Saves an already-rendered PDF (used by the salary slip generator). */
export async function savePdfBytes(bytes: Uint8Array, title: string): Promise<boolean> {
  const result = await api.files.save({
    defaultName: safeName(title, 'pdf'),
    data: toBase64(bytes),
    filters: [{ name: 'PDF document', extensions: ['pdf'] }],
    openAfterSave: true
  });
  return result.saved;
}

/* ------------------------------------------------------------------ print */

/**
 * Prints arbitrary HTML through a hidden iframe so the application window is
 * never disturbed and the print stylesheet stays independent of the screen one.
 */
export function printHtml(title: string, bodyHtml: string, orientation: 'portrait' | 'landscape' = 'portrait'): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.position = 'fixed';
  frame.style.right = '0';
  frame.style.bottom = '0';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  document.body.appendChild(frame);

  const styles = `
    @page { size: A4 ${orientation}; margin: 12mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #111; font-size: 12px; margin: 0; }
    .doc-head { display: flex; gap: 14px; align-items: center; border-bottom: 2px solid #111; padding-bottom: 8px; margin-bottom: 12px; }
    .doc-head img { height: 52px; }
    .company { font-size: 17px; font-weight: 700; }
    .company small { display: block; font-size: 10.5px; font-weight: 400; color: #555; }
    .doc-title { margin-left: auto; text-align: right; }
    .doc-title h2 { font-size: 15px; margin: 0; }
    .doc-title .sub { font-size: 10.5px; color: #555; }
    table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
    th, td { border: 1px solid #9aa3ad; padding: 4px 6px; }
    th { background: #eceff3; text-align: left; }
    td.num, th.num { text-align: right; }
    tfoot td { font-weight: 700; background: #f4f6f9; }
    .kv { display: grid; grid-template-columns: repeat(2, 1fr); gap: 4px 24px; margin-bottom: 12px; }
    .kv div { display: flex; justify-content: space-between; border-bottom: 1px dotted #bbb; padding: 3px 0; }
    .kv span:first-child { color: #555; }
    .sign-row { display: flex; justify-content: space-between; margin-top: 46px; font-size: 11px; }
    .sign-row div { border-top: 1px solid #333; padding-top: 4px; width: 30%; text-align: center; }
    .foot-note { margin-top: 10px; font-size: 9.5px; color: #666; text-align: center; }
    .page-break { page-break-after: always; }
  `;

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>${styles}</style></head><body>${bodyHtml}</body></html>`;

  const win = frame.contentWindow;
  if (!win) {
    document.body.removeChild(frame);
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();

  const cleanup = (): void => {
    window.setTimeout(() => frame.remove(), 800);
  };
  frame.onload = () => {
    win.focus();
    win.print();
    cleanup();
  };
  // Some Chromium builds fire load before the document is written.
  window.setTimeout(() => {
    if (frame.isConnected) {
      try {
        win.focus();
        win.print();
      } catch {
        /* the onload path already printed */
      }
      cleanup();
    }
  }, 350);
}

/** Shared document header used by every printed layout. */
export function printHeader(
  company: { name: string; address?: string; phone?: string; logo?: string | null },
  title: string,
  subtitle?: string
): string {
  const logo = company.logo ? `<img src="${company.logo}" alt="" />` : '';
  return `
    <div class="doc-head">
      ${logo}
      <div class="company">${escapeHtml(company.name)}
        <small>${escapeHtml(company.address ?? '')}${company.phone ? ` | ${escapeHtml(company.phone)}` : ''}</small>
      </div>
      <div class="doc-title">
        <h2>${escapeHtml(title)}</h2>
        <div class="sub">${escapeHtml(subtitle ?? '')}</div>
      </div>
    </div>`;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Renders a report payload as a printable HTML table. */
export function reportToHtml(payload: ExportPayload, companyLogo?: string | null): string {
  const head = printHeader(
    { name: payload.company ?? 'Company', logo: companyLogo ?? null },
    payload.title,
    payload.subtitle
  );
  const header = payload.columns
    .map((column) => `<th class="${column.align === 'right' ? 'num' : ''}">${escapeHtml(column.title)}</th>`)
    .join('');
  const body = payload.rows
    .map(
      (row) =>
        `<tr>${payload.columns
          .map(
            (column) =>
              `<td class="${column.align === 'right' ? 'num' : ''}">${escapeHtml(displayValue(row, column))}</td>`
          )
          .join('')}</tr>`
    )
    .join('');
  const footer =
    payload.totals && Object.keys(payload.totals).length
      ? `<tfoot><tr>${payload.columns
          .map((column, index) => {
            if (index === 0) return '<td>TOTAL</td>';
            const total = payload.totals?.[column.key];
            return `<td class="num">${total === undefined ? '' : escapeHtml(formatMoney(total))}</td>`;
          })
          .join('')}</tr></tfoot>`
      : '';

  return `${head}<table><thead><tr>${header}</tr></thead><tbody>${body}</tbody>${footer}</table>
    <div class="foot-note">${payload.rows.length} record(s) | Generated ${escapeHtml(
      payload.generatedAt ?? new Date().toLocaleString()
    )}</div>`;
}
