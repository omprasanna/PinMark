import { jsPDF } from 'jspdf';
import {
  ALL_METADATA_KEYS,
  METADATA_FIELD_LABELS,
  type PinAnnotation,
  type PinMarkSession,
  type Severity,
} from '../types/pinmark';
import {
  generatePinThumbnailDataUrl,
  renderAnnotatedCanvas,
} from './canvasRenderer';
import { slugifyFilename } from './markdownExporter';

const SEVERITY_COLORS: Record<Severity, { bg: [number, number, number]; text: [number, number, number]; label: string }> = {
  critical: { bg: [254, 226, 226], text: [185, 28, 28], label: 'CRITICAL' },
  major: { bg: [255, 237, 213], text: [194, 65, 12], label: 'MAJOR' },
  minor: { bg: [254, 249, 195], text: [161, 98, 7], label: 'MINOR' },
  suggestion: { bg: [219, 234, 254], text: [29, 78, 216], label: 'SUGGESTION' },
};

export interface PdfExportOptions {
  includePinThumbnails?: boolean;
}

/**
 * Normalizes Unicode text to WinAnsi/Latin-1 safe characters so jsPDF's built-in Helvetica font
 * never renders garbled mojibake for smart punctuation, arrows, or emojis.
 */
export function sanitizePdfText(input: string): string {
  return String(input ?? '')
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u00D7/g, 'x')
    .replace(/\u00B7/g, '|')
    .replace(/[^\x20-\x7E\xA0-\xFF\r\n\t]/g, '');
}

/**
 * Generates and downloads a multi-page PDF bug report 100% client-side via bundled jsPDF.
 */
export async function exportPdfReport(
  session: PinMarkSession,
  baseImage: HTMLImageElement,
  options: PdfExportOptions = {},
): Promise<string> {
  const includeThumbnails = options.includePinThumbnails ?? true;

  // Render full-resolution annotated canvas once for thumbnails & full-page screenshot pages
  const annotatedCanvas = document.createElement('canvas');
  annotatedCanvas.width = baseImage.naturalWidth;
  annotatedCanvas.height = baseImage.naturalHeight;
  const ctx = annotatedCanvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize offscreen canvas for PDF export.');
  renderAnnotatedCanvas(ctx, baseImage, session.annotations, { showSelectionHandles: false });

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 36;
  const contentWidth = pageWidth - margin * 2;
  let cursorY = margin;

  const ensureSpace = (neededHeight: number) => {
    if (cursorY + neededHeight > pageHeight - margin) {
      doc.addPage();
      cursorY = margin;
    }
  };

  // Top Header Banner
  doc.setFillColor(79, 70, 229);
  doc.roundedRect(margin, cursorY, contentWidth, 44, 6, 6, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('PinMark Visual Bug Report', margin + 14, cursorY + 27);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const dateText = sanitizePdfText(
    session.metadata.timestampLocal || new Date(session.createdAt).toLocaleString(),
  );
  doc.text(dateText, pageWidth - margin - 14, cursorY + 27, { align: 'right' });
  cursorY += 60;

  // Report Title
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  const titleLines = doc.splitTextToSize(
    sanitizePdfText(session.title.trim() || 'Untitled Bug Report'),
    contentWidth,
  );
  doc.text(titleLines, margin, cursorY);
  cursorY += titleLines.length * 22 + 4;

  // Clickable URL (if included & valid HTTP/HTTPS)
  if (session.includedMetadataKeys.url !== false && session.metadata.url) {
    const rawUrl = session.metadata.url;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(37, 99, 235);
    const cleanDisplayUrl = sanitizePdfText(
      rawUrl.length > 105 ? rawUrl.slice(0, 102) + '...' : rawUrl,
    );
    if (/^https?:\/\//i.test(rawUrl)) {
      doc.textWithLink(cleanDisplayUrl, margin, cursorY, { url: rawUrl });
    } else {
      doc.setTextColor(71, 85, 105);
      doc.text(cleanDisplayUrl, margin, cursorY);
    }
    cursorY += 18;
  }

  // Summary Notes
  if (session.summary.trim()) {
    doc.setTextColor(51, 65, 85);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    const summaryLines = doc.splitTextToSize(sanitizePdfText(session.summary.trim()), contentWidth);
    ensureSpace(summaryLines.length * 14 + 10);
    doc.text(summaryLines, margin, cursorY);
    cursorY += summaryLines.length * 14 + 12;
  }

  // Environment Metadata Table
  const includedMeta = ALL_METADATA_KEYS.filter(
    (k) => session.includedMetadataKeys[k] !== false && session.metadata[k]?.trim(),
  );

  if (includedMeta.length > 0) {
    ensureSpace(40);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('Environment Metadata', margin, cursorY);
    cursorY += 12;

    const labelColW = 148;
    const valColW = contentWidth - labelColW;

    includedMeta.forEach((key, idx) => {
      const label = METADATA_FIELD_LABELS[key];
      const value = sanitizePdfText(session.metadata[key]);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      const valLines = doc.splitTextToSize(value, valColW - 14);
      const rowH = Math.max(20, valLines.length * 11 + 10);

      ensureSpace(rowH + 2);
      if (idx % 2 === 0) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, cursorY, contentWidth, rowH, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.5);
      doc.rect(margin, cursorY, contentWidth, rowH, 'S');

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(71, 85, 105);
      doc.text(label, margin + 8, cursorY + 13);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(15, 23, 42);
      doc.text(valLines, margin + labelColW + 6, cursorY + 13);

      cursorY += rowH;
    });
    cursorY += 20;
  }

  // Numbered Pinned Issues List
  const pins = session.annotations
    .filter((a): a is PinAnnotation => a.type === 'pin')
    .sort((a, b) => a.number - b.number);

  ensureSpace(36);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`Pinned Issues (${pins.length})`, margin, cursorY);
  cursorY += 14;

  if (pins.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text('No numbered issue pins were placed on this screenshot.', margin, cursorY + 4);
    cursorY += 20;
  } else {
    for (const pin of pins) {
      const sevStyle = SEVERITY_COLORS[pin.severity];
      const thumbSize = includeThumbnails ? 64 : 0;
      const textStartX = margin + 35;
      const badgeW = 66;
      const rightEdge = pageWidth - margin - (thumbSize ? thumbSize + 16 : 12);
      const badgeX = rightEdge - badgeW;
      const titleWidth = Math.max(80, badgeX - 10 - textStartX);
      const descWidth = Math.max(120, rightEdge - textStartX);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      const pinTitleLines = doc.splitTextToSize(
        sanitizePdfText(pin.title.trim() || `Pinned Issue #${pin.number}`),
        titleWidth,
      );

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      const descLines = pin.description.trim()
        ? doc.splitTextToSize(sanitizePdfText(pin.description.trim()), descWidth)
        : [];

      const textHeight = pinTitleLines.length * 13 + (descLines.length > 0 ? descLines.length * 12 + 8 : 4);
      const cardHeight = Math.max(thumbSize + 16, textHeight + 22);

      ensureSpace(cardHeight + 10);

      // Card container
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(margin, cursorY, contentWidth, cardHeight, 5, 5, 'FD');

      // Pin number circle
      doc.setFillColor(79, 70, 229);
      doc.circle(margin + 18, cursorY + 18, 9, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text(String(pin.number), margin + 18, cursorY + 21.5, { align: 'center' });

      // Title
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.text(pinTitleLines, textStartX, cursorY + 21);

      // Severity badge pill
      doc.setFillColor(...sevStyle.bg);
      doc.roundedRect(badgeX, cursorY + 10, badgeW, 16, 4, 4, 'F');
      doc.setTextColor(...sevStyle.text);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.text(sevStyle.label, badgeX + badgeW / 2, cursorY + 20.5, { align: 'center' });

      // Description
      if (descLines.length > 0) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(71, 85, 105);
        doc.text(descLines, textStartX, cursorY + 21 + pinTitleLines.length * 13 + 4);
      }

      // Optional cropped pin thumbnail preview
      if (includeThumbnails) {
        const thumbData = generatePinThumbnailDataUrl(annotatedCanvas, pin, 220, 140);
        if (thumbData) {
          const tx = pageWidth - margin - thumbSize - 8;
          const ty = cursorY + 8;
          doc.addImage(thumbData, 'JPEG', tx, ty, thumbSize, thumbSize);
          doc.setDrawColor(203, 213, 225);
          doc.rect(tx, ty, thumbSize, thumbSize, 'S');
        }
      }

      cursorY += cardHeight + 8;
    }
  }

  // Annotated Screenshot Pages (clean vertical slicing for tall full-page screenshots)
  const imgW = annotatedCanvas.width;
  const imgH = annotatedCanvas.height;
  const printableW = contentWidth;
  const headerOffset = 22;
  const printableH = pageHeight - margin * 2 - headerOffset;
  const scaleFactor = printableW / imgW;
  const maxSlicePxH = Math.max(100, Math.floor(printableH / scaleFactor));

  let srcY = 0;
  let sliceNum = 1;
  const totalSlices = Math.max(1, Math.ceil(imgH / maxSlicePxH));

  while (srcY < imgH) {
    doc.addPage();
    const slicePxH = Math.min(maxSlicePxH, imgH - srcY);
    const sliceCanvas = document.createElement('canvas');
    sliceCanvas.width = imgW;
    sliceCanvas.height = slicePxH;
    const sctx = sliceCanvas.getContext('2d');
    if (sctx) {
      sctx.drawImage(annotatedCanvas, 0, srcY, imgW, slicePxH, 0, 0, imgW, slicePxH);
      const dataUrl = sliceCanvas.toDataURL('image/png');
      const renderH = slicePxH * scaleFactor;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(71, 85, 105);
      doc.text(
        totalSlices > 1
          ? `Annotated Screenshot (${sliceNum} / ${totalSlices})`
          : 'Annotated Screenshot',
        margin,
        margin + 10,
      );

      doc.addImage(dataUrl, 'PNG', margin, margin + headerOffset, printableW, renderH);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.5);
      doc.rect(margin, margin + headerOffset, printableW, renderH, 'S');
    }

    srcY += slicePxH;
    sliceNum += 1;
  }

  // Add subtle page numbers in footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `PinMark | Page ${p} of ${totalPages}`,
      pageWidth / 2,
      pageHeight - 16,
      { align: 'center' },
    );
  }

  const filename = `${slugifyFilename(session.title)}-report.pdf`;
  doc.save(filename);
  return filename;
}
