// node scripts/make_release.mjs   dong goi public/ thanh mot file ZIP trong dist/ de keo tha len hosting tinh hoac gui cho nguoi khac
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'public');
for (const name of ['core_util.js', 'zip_file.js']) { await import(pathToFileURL(join(source, 'assets/js', name)).href); }

// index.html nam ngay goc ZIP: hosting lay goc nay lam trang chu
const files = readdirSync(source, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => join(f.parentPath, f.name)).sort()
  .map((path) => ({ name: relative(source, path).replaceAll('\\', '/'), data: new Uint8Array(readFileSync(path)) }));
if (!files.some((f) => f.name === 'index.html')) { throw new Error('Thieu index.html'); }
const day = new Date();
const target = join(root, 'dist', `tron_de_${day.getFullYear()}${String(day.getMonth() + 1).padStart(2, '0')}${String(day.getDate()).padStart(2, '0')}.zip`);
mkdirSync(dirname(target), { recursive: true });
const zip = await globalThis.TronDe.zip.write_zip(files);
writeFileSync(target, zip);
console.log(`${relative(root, target)}: ${files.length} file, ${Math.round(zip.length / 1024)} KB`);
