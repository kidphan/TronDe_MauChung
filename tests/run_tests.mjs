// node tests/run_tests.mjs            chay bo kiem thu loi
// node tests/run_tests.mjs --files    ghi them file mau va de xuat ra tests/output de mo bang Word
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { open_browser } from './edge_cdp.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const browser = await open_browser(pathToFileURL(join(here, 'index.html')).href);
let failed = 1;
try {
  const result = await browser.evaluate('run_all_tests()');
  for (const t of result.tests) { console.log(`${t.ok ? 'DAT ' : 'HONG'} ${t.name}${t.ok ? ` (${t.checks} kiem tra, ${t.ms} ms)` : `\n     ${t.error}`}`); }
  const bad = result.tests.filter((t) => !t.ok).length;
  console.log(`\n${result.tests.length - bad}/${result.tests.length} bo dat, ${result.tests.reduce((n, t) => n + t.checks, 0)} kiem tra`);
  failed = bad ? 1 : 0;
  if (process.argv.includes('--files')) {
    const out = join(here, 'output');
    mkdirSync(out, { recursive: true });
    for (const [name, data] of Object.entries(await browser.evaluate('build_output_files()'))) { writeFileSync(join(out, name), Buffer.from(data, 'base64')); console.log(`  ghi ${name}`); }
  }
} finally { await browser.close(); }
process.exit(failed);
