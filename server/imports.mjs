import { Worker } from 'node:worker_threads';
import { createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export class ImportError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const formats = new Set(['csv', 'xlsx', 'pdf']);
let active = false;
const waiting = [];

async function acquireSlot() {
  if (!active) {
    active = true;
    return;
  }
  if (waiting.length >= 2) throw new ImportError(503, 'Imports are busy. Try again shortly.');
  await new Promise(resolve => waiting.push(resolve));
}

export async function importMetrics(format, path, mapping) {
  if (!formats.has(format) || (mapping !== undefined && format !== 'csv')) {
    throw new ImportError(400, 'Choose a CSV, XLSX or text PDF.');
  }
  await acquireSlot();
  let worker;
  try {
    worker = new Worker(new URL('./import-worker.mjs', import.meta.url), {
      workerData: { format, path, mapping }, resourceLimits: { maxOldGenerationSizeMb: 96 },
    });
    return await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new ImportError(400, 'Report parsing timed out. Try a simpler file.')), 12000);
      worker.once('message', result => {
        clearTimeout(timeout);
        if (result.error) reject(new ImportError(400, result.error));
        else resolve(result.metrics);
      });
      worker.once('error', () => { clearTimeout(timeout); reject(new ImportError(400, 'The report could not be parsed.')); });
      worker.once('exit', () => { clearTimeout(timeout); reject(new ImportError(400, 'The report could not be parsed.')); });
    });
  } finally {
    try { await worker?.terminate(); } finally {
      const next = waiting.shift();
      if (next) next();
      else active = false;
    }
  }
}

export async function streamMetricUpload(req, { format, mapping, megabytes, tempDir }) {
  if (!formats.has(format) || (mapping !== undefined && format !== 'csv')) throw new ImportError(400, 'Choose a CSV, XLSX or text PDF.');
  const maximum = megabytes * 1024 * 1024;
  const sizeError = () => new ImportError(413, 'Choose a file no larger than ' + megabytes + ' MB.');
  if (Number(req.headers?.['content-length']) > maximum) throw sizeError();
  const directory = await mkdtemp(join(tempDir ?? tmpdir(), 'scribeops-upload-'));
  try {
    const path = join(directory, 'report');
    let size = 0;
    const meter = new Transform({
      transform(chunk, _encoding, done) {
        size += chunk.length;
        if (size > maximum) done(sizeError());
        else done(null, chunk);
      },
    });
    const input = Readable.from(req.iterator({ destroyOnReturn: false }));
    try {
      await pipeline(input, meter, createWriteStream(path, { flags: 'wx', mode: 0o600 }), { signal: AbortSignal.timeout(80_000) });
    } catch (error) {
      req.resume();
      throw error;
    }
    if (!size) throw new ImportError(400, 'Choose a report file.');
    return await importMetrics(format, path, mapping);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
