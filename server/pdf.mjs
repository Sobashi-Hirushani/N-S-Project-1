import PDFDocument from 'pdfkit';
import { fileURLToPath } from 'node:url';

const font = fileURLToPath(import.meta.resolve(
  '@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2',
));

function stripInlineMarkdown(text) {
  return String(text ?? '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(^|\s)\*([^*]+)\*(?=\s|$|[.,;:!?])/g, '$1$2')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)');
}

function splitTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split('|').map((cell) => stripInlineMarkdown(cell.trim()));
}

function parseMarkdownTable(lines) {
  if (lines.length < 2 || !lines[0].includes('|')) return null;
  if (!/^\|?(?:\s*:?-{2,}:?\s*\|)+\s*(?::?-{2,}:?\s*\|?)?$/.test(lines[1].trim())) return null;
  const headers = splitTableRow(lines[0]);
  if (!headers.length) return null;
  const rows = lines.slice(2).map((line) => {
    const cells = splitTableRow(line);
    while (cells.length < headers.length) cells.push('');
    return cells.slice(0, headers.length);
  });
  return { headers, rows };
}

function ensureSpace(pdf, neededHeight) {
  const bottomLimit = pdf.page.height - pdf.page.margins.bottom;
  if (pdf.y + neededHeight > bottomLimit) {
    pdf.addPage();
  }
}

function drawTable(pdf, table, accentColor) {
  const startX = pdf.page.margins.left;
  const usableWidth = pdf.page.width - pdf.page.margins.left - pdf.page.margins.right;
  const colCount = table.headers.length;
  const colWidth = usableWidth / colCount;
  const padX = 6;
  const padY = 5;

  const drawRow = (cells, isHeader) => {
    pdf.font(font).fontSize(isHeader ? 9.5 : 9);
    let maxHeight = 20;
    for (const cell of cells) {
      const h = pdf.heightOfString(cell || ' ', { width: colWidth - padX * 2 });
      if (h + padY * 2 > maxHeight) maxHeight = h + padY * 2;
    }
    ensureSpace(pdf, maxHeight + 2);
    const rowY = pdf.y;

    for (let c = 0; c < colCount; c++) {
      const x = startX + c * colWidth;
      if (isHeader) {
        pdf.save().rect(x, rowY, colWidth, maxHeight).fill('#f1f5f9').restore();
      }
      pdf.save()
        .lineWidth(0.5)
        .strokeColor(isHeader ? accentColor : '#cbd5e1')
        .rect(x, rowY, colWidth, maxHeight)
        .stroke()
        .restore();

      pdf.fillColor(isHeader ? '#0f172a' : '#1e293b')
        .font(font)
        .fontSize(isHeader ? 9.5 : 9)
        .text(cells[c] || '', x + padX, rowY + padY, {
          width: colWidth - padX * 2,
          lineGap: 2,
        });
    }
    pdf.y = rowY + maxHeight;
    pdf.x = startX;
  };

  drawRow(table.headers, true);
  for (const row of table.rows) {
    drawRow(row, false);
  }
  pdf.moveDown(0.5);
}

export function buildPdf(document, workspaceName, color = '#3730a3', logo, { trial = false } = {}) {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({
      size: 'A4',
      margin: 50,
      bufferPages: document.kind === 'report',
      info: { Title: document.title, Author: workspaceName },
    });
    const chunks = [];
    pdf.on('data', (chunk) => chunks.push(chunk));
    pdf.on('error', reject);
    pdf.on('end', () => resolve(Buffer.concat(chunks)));

    const startX = pdf.page.margins.left;
    const usableWidth = pdf.page.width - pdf.page.margins.left - pdf.page.margins.right;

    if (logo) {
      pdf.image(logo, pdf.x, pdf.y, { fit: [110, 50] });
      pdf.y += 58;
    }

    pdf.font(font).fontSize(11).fillColor(color).text(workspaceName);
    if (trial) pdf.fontSize(9).fillColor('#475569').text('Made with ScribeOps');

    pdf.moveDown(0.4);
    pdf.fillColor('#0f172a').fontSize(21).text(document.title);
    pdf.moveDown(0.3);
    pdf.save()
      .lineWidth(1.5)
      .strokeColor(color)
      .moveTo(startX, pdf.y)
      .lineTo(startX + usableWidth, pdf.y)
      .stroke()
      .restore();
    pdf.moveDown(0.6);

    if (document.kind === 'report') {
      pdf.fontSize(12).fillColor('#334155').text('Client report');
      pdf.addPage();
    }

    const blocks = String(document.content ?? '').split(/\n{2,}/);
    let skippedTopTitle = false;

    for (const rawBlock of blocks) {
      const block = rawBlock.trim();
      if (!block) continue;

      if (block === '---' || block === '***') {
        ensureSpace(pdf, 12);
        pdf.moveDown(0.2);
        pdf.save()
          .lineWidth(0.5)
          .strokeColor('#cbd5e1')
          .moveTo(startX, pdf.y)
          .lineTo(startX + usableWidth, pdf.y)
          .stroke()
          .restore();
        pdf.moveDown(0.4);
        continue;
      }

      const lines = block.split('\n').map((l) => l.trimEnd()).filter(Boolean);
      if (!lines.length) continue;

      if (!skippedTopTitle && lines.length === 1 && lines[0].startsWith('# ')) {
        const headingText = stripInlineMarkdown(lines[0].slice(2).trim());
        skippedTopTitle = true;
        if (headingText.toLowerCase() === String(document.title ?? '').trim().toLowerCase()) {
          continue;
        }
      }

      const table = parseMarkdownTable(lines);
      if (table) {
        drawTable(pdf, table, color);
        continue;
      }

      // Metadata block (**Key:** Value)
      const isMetaBlock = lines.every((line) => /^(\*\*[^*]+:\*\*|[A-Za-z][A-Za-z\s]{1,28}:)\s*.+$/.test(line) && !line.includes('|'));
      if (isMetaBlock && lines.length >= 2) {
        const metaLines = lines.map((line) => stripInlineMarkdown(line));
        pdf.font(font).fontSize(9.5);
        const textHeight = metaLines.reduce((acc, line) => acc + pdf.heightOfString(line, { width: usableWidth - 20 }) + 3, 0);
        const boxHeight = textHeight + 14;
        ensureSpace(pdf, boxHeight + 6);
        const boxY = pdf.y;
        pdf.save()
          .fillColor('#f8fafc')
          .strokeColor('#e2e8f0')
          .lineWidth(0.75)
          .roundedRect(startX, boxY, usableWidth, boxHeight, 4)
          .fillAndStroke()
          .restore();
        pdf.y = boxY + 8;
        for (const metaLine of metaLines) {
          pdf.fillColor('#1e293b').font(font).fontSize(9.5).text(metaLine, startX + 10, pdf.y, { width: usableWidth - 20, lineGap: 2 });
        }
        pdf.y = boxY + boxHeight + 8;
        pdf.x = startX;
        continue;
      }

      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('#### ')) {
          ensureSpace(pdf, 20);
          pdf.moveDown(0.2).font(font).fontSize(11).fillColor('#0f172a').text(stripInlineMarkdown(trimmed.slice(5)), { lineGap: 3 });
        } else if (trimmed.startsWith('### ')) {
          ensureSpace(pdf, 22);
          pdf.moveDown(0.3).font(font).fontSize(12).fillColor(color).text(stripInlineMarkdown(trimmed.slice(4)), { lineGap: 3 });
        } else if (trimmed.startsWith('## ')) {
          ensureSpace(pdf, 28);
          pdf.moveDown(0.5).font(font).fontSize(14).fillColor('#0f172a').text(stripInlineMarkdown(trimmed.slice(3)), { lineGap: 3 });
          pdf.save()
            .lineWidth(0.5)
            .strokeColor('#e2e8f0')
            .moveTo(startX, pdf.y + 2)
            .lineTo(startX + usableWidth, pdf.y + 2)
            .stroke()
            .restore();
          pdf.moveDown(0.25);
        } else if (trimmed.startsWith('# ')) {
          ensureSpace(pdf, 30);
          pdf.moveDown(0.4).font(font).fontSize(16).fillColor('#0f172a').text(stripInlineMarkdown(trimmed.slice(2)), { lineGap: 3 });
        } else if (/^[-*•]\s+\[( |x|X)\]\s+/.test(trimmed)) {
          const checked = /^[-*•]\s+\[(x|X)\]/.test(trimmed);
          const itemText = stripInlineMarkdown(trimmed.replace(/^[-*•]\s+\[( |x|X)\]\s+/, ''));
          const h = pdf.font(font).fontSize(10.5).heightOfString(itemText, { width: usableWidth - 22 });
          ensureSpace(pdf, h + 6);
          const boxY = pdf.y + 2;
          pdf.save().lineWidth(0.8).strokeColor(color).rect(startX + 4, boxY, 8, 8).stroke().restore();
          if (checked) {
            pdf.save().fillColor(color).rect(startX + 6, boxY + 2, 4, 4).fill().restore();
          }
          pdf.fillColor('#1e293b').font(font).fontSize(10.5).text(itemText, startX + 18, pdf.y, {
            width: usableWidth - 18,
            lineGap: 3,
          });
          pdf.x = startX;
        } else if (/^[-*•]\s+/.test(trimmed)) {
          const itemText = stripInlineMarkdown(trimmed.replace(/^[-*•]\s+/, ''));
          ensureSpace(pdf, 18);
          pdf.fillColor('#1e293b').font(font).fontSize(10.5).text('•  ' + itemText, startX + 8, pdf.y, {
            width: usableWidth - 8,
            lineGap: 3,
          });
          pdf.x = startX;
        } else if (/^\d+[.)]\s+/.test(trimmed)) {
          ensureSpace(pdf, 18);
          pdf.fillColor('#1e293b').font(font).fontSize(10.5).text(stripInlineMarkdown(trimmed), startX + 6, pdf.y, {
            width: usableWidth - 6,
            lineGap: 3,
          });
          pdf.x = startX;
        } else {
          ensureSpace(pdf, 18);
          pdf.fillColor('#1e293b').font(font).fontSize(10.5).text(stripInlineMarkdown(trimmed), { lineGap: 4 });
        }
      }
      pdf.moveDown(0.4);
    }

    if (document.kind === 'report') {
      const { count } = pdf.bufferedPageRange();
      for (let page = 0; page < count; page++) {
        pdf.switchToPage(page);
        pdf.fillColor('#475569').fontSize(9).text(`Page ${page + 1} of ${count}`, 50, pdf.page.height - 33, { lineBreak: false });
      }
    }
    pdf.end();
  });
}
