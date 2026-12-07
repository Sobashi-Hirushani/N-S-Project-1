import { spawnSync } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { importMetrics } from '../server/imports.mjs';

const formats = ['csv', 'xlsx', 'pdf'];
const tiers = [2, 5, 25, 100];
const [directory, format, input] = process.argv.slice(2);
if (directory === '--sample') {
  const start = process.hrtime.bigint();
  const cpu = process.cpuUsage();
  let result;
  try { result = { accepted: true, rows: (await importMetrics(format, input)).rows }; }
  catch (error) { result = { accepted: false, message: error.message }; }
  const elapsed = process.cpuUsage(cpu);
  console.log(JSON.stringify({ ...result, wallMs: Number(process.hrtime.bigint() - start) / 1e6,
    cpuMs: (elapsed.user + elapsed.system) / 1000, maxRssKiB: process.resourceUsage().maxRSS }));
} else if (directory) {
  for (const mb of tiers) {
    for (const type of formats) {
      const path = join(directory, mb + 'mb.' + type);
      const info = await stat(path).catch(() => null);
      if (!info) {
        console.log(JSON.stringify({ format: type, tierMb: mb, result: 'missing fixture' }));
        continue;
      }
      const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--sample', type, path], { encoding: 'utf8', timeout: 20000 });
      let result;
      try { result = JSON.parse(child.stdout); }
      catch { result = { accepted: false, message: child.error?.message ?? 'Parser process failed.' }; }
      console.log(JSON.stringify({ format: type, tierMb: mb, bytes: info.size, ...result }));
    }
  }
} else {
  console.error('Run node scripts/benchmark-uploads.mjs /path/to/fixtures (2mb.csv, 5mb.xlsx, 25mb.pdf, and equivalent files for each tier and format).');
  process.exitCode = 1;
}
