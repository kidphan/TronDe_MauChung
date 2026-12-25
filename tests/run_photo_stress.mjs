// node tests/run_photo_stress.mjs [so_phieu_moi_muc]   do do chinh xac cua bo doc phieu tren nhieu anh gia lap
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { open_browser } from './edge_cdp.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const each = Number(process.argv[2]) || 24, STEP = 2;
const CASES = [
  ['de: ngay ngan, to ro, 40 cau', { level: 0, count: 40 }],
  ['vua: ngay ngan, to au, 40 cau', { level: 0, messy: true, count: 40 }],
  ['kho: nghieng, bong, mo, to au, 40 cau', { level: 1, messy: true, count: 40 }],
  ['rat kho: giay cong nhieu, to au, 40 cau', { level: 2, messy: true, count: 40 }],
  ['kho, 12 cau', { level: 1, messy: true, count: 12 }],
  ['kho, 100 cau', { level: 1, messy: true, count: 100 }],
  ['kho, 45 cau 5 dap an', { level: 1, messy: true, count: 45, options: 5 }],
];
const browsers = await Promise.all(Array.from({ length: 4 }, () => open_browser(pathToFileURL(join(here, 'index.html')).href)));
let silent = 0;
try {
  const totals = CASES.map(() => ({ notes: [] }));
  const jobs = CASES.flatMap((_, c) => Array.from({ length: Math.ceil(each / STEP) }, (_x, i) => [c, i * STEP]));
  await Promise.all(browsers.map(async (b) => {
    while (jobs.length) {
      const [c, from] = jobs.shift();
      const r = await b.evaluate(`PhotoSimulator.run_batch(${JSON.stringify({ ...CASES[c][1], from, n: STEP })})`);
      for (const [k, v] of Object.entries(r)) { if (k === 'notes') { totals[c].notes.push(...v); } else { totals[c][k] = (totals[c][k] || 0) + v; } }
    }
  }));
  CASES.forEach(([name], c) => {
    const t = totals[c];
    silent += t.silent + t.code_wrong + t.student_wrong;
    console.log(`${name}\n   ${t.sheets} phieu, khong doc duoc ${t.unread}, sai ma ${t.code_wrong}, STT sai ${t.student_wrong}, STT khong ro ${t.student_unread}\n   ${t.questions} cau: dung ${t.right}, bao xem lai ${t.doubt} (trong do ${t.doubt_clear} cau to ro), sai ma khong bao ${t.silent}; ${Math.round(t.ms / t.sheets)} ms/phieu${t.notes.length ? `\n   ${t.notes.slice(0, 8).join('; ')}` : ''}`);
  });
  const empty = await browsers[0].evaluate('PhotoSimulator.run_no_sheet(8)');
  silent += empty.found;
  console.log(`khong co phieu, day chu va o vuong\n   nhan nham ${empty.found}, tu choi nhung ghi sai ly do ${empty.wrong_reason}/8, cham nhat ${Math.round(empty.slowest)} ms`);
} finally { await Promise.all(browsers.map((b) => b.close())); }
process.exit(silent ? 1 : 0);
