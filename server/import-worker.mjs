import { parentPort, workerData } from 'node:worker_threads';
import { createReadStream } from 'node:fs';
import { open as openFile, readFile, stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { open as openZip } from 'yauzl';
import * as XLSX from '@e965/xlsx';
import { PDFParse } from 'pdf-parse';
import { PDFDataRangeTransport, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { parse } from 'csv-parse';
import { summarizeMetricRows, summarizeMetrics } from './reporting.mjs';
import { mapGoogleSummary } from './client-reports.mjs';

const { format, path, mapping } = workerData;
const csvError = 'Use valid CSV with metric,value or metric,value,type,unit columns.';
const metricBytes = 64 * 1024;
const maxParserBytes = 12 * 1024 * 1024;
const quote = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';

async function streamCsv() {
  const rows = [];
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const utf8 = new Transform({
    transform(chunk, _encoding, done) {
      try { done(null, decoder.decode(chunk, { stream: true })); }
      catch (error) { done(error); }
    },
    flush(done) {
      try { done(null, decoder.decode()); }
      catch (error) { done(error); }
    },
  });
  try {
    await pipeline(createReadStream(path), utf8, parse({ bom: true, skip_empty_lines: true, trim: true, max_record_size: 512 }), async records => {
      for await (const row of records) {
        if (rows.length >= 1001) throw new Error('Use no more than 1,000 metric rows.');
        rows.push(row);
      }
    });
  } catch (error) {
    throw new Error(error.message === 'Use no more than 1,000 metric rows.' ? error.message : csvError, { cause: error });
  }
  return summarizeMetricRows(rows);
}

async function workbook() {
  const archive = XLSX.CFB.utils.cfb_new();
  const zip = await new Promise((resolve, reject) => {
    openZip(path, { lazyEntries: true }, (error, result) => error ? reject(error) : resolve(result));
  });
  let expanded = 0;
  try {
    if (zip.entryCount > 200) throw new Error('Spreadsheet is too complex.');
    await new Promise((resolve, reject) => {
      zip.once('error', reject);
      zip.once('end', resolve);
      zip.on('entry', async entry => {
        try {
          const name = entry.fileName;
          if (/vbaProject|externalLinks/i.test(name)) throw new Error('Use a values-only workbook without external links.');
          // Select workbook metadata and worksheets, ignoring unrelated media and embedded objects.
          if (name === '[Content_Types].xml' || /^(?:_rels\/|xl\/|docProps\/).+\.(?:xml|rels)$/i.test(name)) {
            expanded += entry.uncompressedSize;
            if (expanded > maxParserBytes) throw new Error('Workbook data is too complex for this importer.');
            const stream = await new Promise((resolveEntry, rejectEntry) => {
              zip.openReadStream(entry, (error, result) => error ? rejectEntry(error) : resolveEntry(result));
            });
            const chunks = [];
            for await (const chunk of stream) chunks.push(chunk);
            XLSX.CFB.utils.cfb_add(archive, name, Buffer.concat(chunks));
          }
          zip.readEntry();
        } catch (error) { reject(error); }
      });
      zip.readEntry();
    });
  } finally { zip.close(); }
  const data = XLSX.CFB.write(archive, { type: 'buffer', fileType: 'zip' });
  const parsed = XLSX.read(data, { type: 'buffer', sheetRows: 1002, cellFormula: true, bookVBA: false });
  const sheet = parsed.Sheets[parsed.SheetNames[0]];
  if (!sheet || Object.values(sheet).some(cell => cell?.f || cell?.F)) throw new Error('Use a values-only worksheet.');
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, blankrows: false });
  return rows.map(row => row.map(quote).join(',')).join('\n');
}

async function pdf(file, length) {
  let bytesRead = 0;
  let loading;
  const range = new PDFDataRangeTransport(length, new Uint8Array());
  range.requestDataRange = (begin, end) => {
    bytesRead += end - begin;
    if (bytesRead > maxParserBytes || begin < 0 || end > length) {
      void loading.destroy().catch(() => {});
      return;
    }
    const data = new Uint8Array(end - begin);
    void file.read(data, 0, data.length, begin).then(result => {
      if (result.bytesRead === data.length) range.onDataRange(begin, data);
      else void loading.destroy().catch(() => {});
    }).catch(() => loading.destroy().catch(() => {}));
  };
  const standardFontDataUrl = fileURLToPath(new URL('../../standard_fonts/', import.meta.resolve('pdfjs-dist/legacy/build/pdf.mjs')));
  const options = { range, length, disableStream: true, disableAutoFetch: true, isEvalSupported: false, disableFontFace: true, standardFontDataUrl };
  loading = getDocument(options);
  try {
    const parsed = new PDFParse(options);
    // Reuse the existing text-layout rules without starting another PDF load.
    parsed.doc = await loading.promise;
    if (parsed.doc.numPages > 10) throw new Error('Use a PDF of up to ten pages.');
    const result = await parsed.getText();
    return result.pages.flatMap(page => page.text.split(/\r?\n/))
      .map(line => line.trim()).filter(line => line && !/^-{2,}\s*\d+\s*of\s*\d+\s*-{2,}$/i.test(line)).join('\n');
  } finally { await loading.destroy(); }
}

async function convert() {
  const { size } = await stat(path);
  if (!size) throw new Error('Choose a report file.');
  if (format === 'csv' && mapping !== undefined) {
    if (size > metricBytes) throw new Error('Use a supported Google CSV under 64 KB.');
    return mapGoogleSummary(new TextDecoder('utf-8', { fatal: true }).decode(await readFile(path)), mapping);
  }
  if (format === 'csv') return streamCsv();
  const file = await openFile(path, 'r');
  try {
    const { buffer } = await file.read(Buffer.alloc(5), 0, 5, 0);
    if ((format === 'xlsx' && buffer.subarray(0, 2).toString() !== 'PK') ||
        (format === 'pdf' && buffer.toString() !== '%PDF-')) throw new Error('File format did not match.');
    return summarizeMetrics(format === 'xlsx' ? await workbook() : await pdf(file, size));
  } finally { await file.close(); }
}

try {
  parentPort.postMessage({ metrics: await convert() });
} catch (error) {
  const known = /^(?:Use |Choose |Provide |Rates, |Repeated |File format|Workbook data|Spreadsheet is)/;
  parentPort.postMessage({ error: known.test(error.message) ? error.message : 'Use a values-only workbook or text PDF containing supported metric rows.' });
}
