import PDFDocument from 'pdfkit';
import { fileURLToPath } from 'node:url';

const font = fileURLToPath(import.meta.resolve(
  '@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2',
));

export function buildPdf(document, workspaceName, color = '#3730a3', logo, { trial = false } = {}) {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({
      size: 'A4', margin: 50, bufferPages: document.kind === 'report', info: { Title: document.title, Author: workspaceName },
    });
    const chunks = [];
    pdf.on('data', (chunk) => chunks.push(chunk));
    pdf.on('error', reject);
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    if (logo) { pdf.image(logo, pdf.x, pdf.y, { fit: [110, 50] }); pdf.y += 58; }
    pdf.font(font).fontSize(11).fillColor(color).text(workspaceName);
    if (trial) pdf.fontSize(9).text('Made with ScribeOps');
    pdf.moveDown().fillColor('#0f172a').fontSize(21).text(document.title);
    if (document.kind === 'report') {
      pdf.moveDown().fontSize(12).text('Client report');
      pdf.addPage();
    }
    pdf.moveDown().fontSize(11).text(document.content, { lineGap: 4 });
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
