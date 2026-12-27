// node tests/run_ui.mjs [ten_phan...]   di het luong nguoi dung tren trinh duyet that, anh chup nam o tests/output
// Cac phan (soan, co_dinh, dien_tu, tron, cham, camera, hosting, office, sao_luu, man_hinh, cau_hinh) doc lap, chay song song; moi phan mot trinh duyet va thu muc tai ve rieng.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { open_browser } from './edge_cdp.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'output');
const page_url = pathToFileURL(join(here, '../public/index.html')).href;
const grade_url = pathToFileURL(join(here, '../public/cham.html')).href;
const tests_url = pathToFileURL(join(here, 'index.html')).href;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const str = JSON.stringify;

/** Do tuong phan chu that tren man hinh. */
const CONTRAST = `(() => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (v) => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); const p = c.getImageData(0, 0, 1, 1).data; return [p[0], p[1], p[2], p[3] / 255]; };
  const lum = (p) => { const [r, g, b] = p.map((x) => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const over = (top, under) => under.map((u, i) => top[i] * top[3] + u * (1 - top[3]));
  const bg = (n) => { const list = []; for (let x = n; x; x = x.parentElement) { list.push(rgba(getComputedStyle(x).backgroundColor)); } return list.reverse().reduce((under, top) => over(top, under), [255, 255, 255]); };
  const bad = []; for (const n of document.querySelectorAll('body *')) { if (![...n.childNodes].some((x) => x.nodeType === 3 && x.data.trim()) || !n.checkVisibility() || n.closest('.sr-only, .skip-link, :disabled')) { continue; }
    const under = bg(n), a = lum(over(rgba(getComputedStyle(n).color), under)), z = lum(under), ratio = (Math.max(a, z) + .05) / (Math.min(a, z) + .05); if (ratio < 4.5) { bad.push(n.className + ' "' + n.textContent.trim().slice(0, 20) + '" ' + ratio.toFixed(2)); } } return [...new Set(bad)].slice(0, 8).join('; '); })()`;

/** Bo dieu khien mot trinh duyet: bam chuot that, go chu, chon file, cho tai ve. */
async function make_driver(part, args = []) {
  const downloads = join(out, 'tai_ve', part);
  rmSync(downloads, { recursive: true, force: true });
  mkdirSync(downloads, { recursive: true });
  const b = await open_browser(page_url, { args });
  await b.send('Page.setInterceptFileChooserDialog', { enabled: true });
  await b.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  const log = [];
  const js = b.evaluate;
  const d = { b, js, log, downloads };
  d.ok = (value, name) => { if (!value) { throw new Error(`HONG ${name}`); } log.push(`DAT  ${name}`); };
  d.until = async (code, name, ms = 8000) => { for (let t = 0; t < ms; t += 50) { if (await js(code)) { return; } await sleep(50); } throw new Error(`HONG cho qua lau: ${name || code}`); };
  d.text_of = (selector) => js(`document.querySelector(${str(selector)})?.innerText || ''`);
  d.questions = (n) => d.until(`document.querySelectorAll('.q').length === ${n}`, `${n} cau`);
  d.closed = () => d.until("!document.querySelector('dialog')", 'dong hop thoai');
  /** Bam bang chuot that (theo chu hien thi), trong hop thoai tren cung neu co. Nut bi che hay bi khoa thi bao hong. */
  d.press = async (label, times = 1) => {
    const at = await js(`(() => { const scope = [...document.querySelectorAll('dialog[open]')].pop() || document; const n = [...scope.querySelectorAll('button, a')].find((x) => (x.innerText.trim() === ${str(label)} || x.getAttribute('aria-label') === ${str(label)}) && !x.disabled); if (!n) { return 'khong thay'; } n.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = n.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const hit = document.elementFromPoint(x, y); return n.contains(hit) ? { x, y } : 'bi che hoac bi khoa: ' + (hit && hit.outerHTML.slice(0, 120)); })()`);
    if (typeof at === 'string') { throw new Error(`HONG nut "${label}" ${at}`); }
    for (let i = 1; i <= times; i++) { for (const type of ['mousePressed', 'mouseReleased']) { await b.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: i }); } }
    await sleep(100);
  };
  d.type_into = async (selector, value, at = 0) => {
    await js(`(() => { const n = document.querySelectorAll(${str(selector)})[${at}]; n.focus(); if (n.select) { n.select(); } else { getSelection().selectAllChildren(n); } })()`);
    await b.send('Input.insertText', { text: value });
  };
  d.esc = async () => { await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(100); };
  d.choose = async (label, ...files) => {
    const from = b.events.length;
    await d.press(label);
    for (let i = 0; i < 100; i++) {
      const e = b.events.slice(from).find((x) => x.method === 'Page.fileChooserOpened');
      if (e) { await b.send('DOM.setFileInputFiles', { files, backendNodeId: e.params.backendNodeId }); return; }
      await sleep(50);
    }
    throw new Error('HONG khong mo hop chon file');
  };
  d.downloaded = async (name) => { for (let i = 0; i < 200; i++) { if (existsSync(join(downloads, name))) { return readFileSync(join(downloads, name)); } await sleep(50); } throw new Error(`HONG khong tai duoc ${name}`); };
  d.size = (width, height, mobile = false) => b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  d.shot = async (name, full = false) => {
    await sleep(300);
    const params = { format: 'png' };
    if (full) { await js('scrollTo(0, 0)'); const { cssContentSize: s } = await b.send('Page.getLayoutMetrics'); params.captureBeyondViewport = true; params.clip = { x: 0, y: 0, width: s.width, height: Math.min(s.height, 4000), scale: 1 }; }
    writeFileSync(join(out, name), Buffer.from((await b.send('Page.captureScreenshot', params)).data, 'base64'));
  };
  d.step = async (name) => { await js(`location.hash = ${str(name)}`); await d.until(`document.querySelector('#step_${name}[aria-current]')`, name); await sleep(100); };
  d.open_sample = async () => { await d.until("document.querySelector('.panel.empty')", 'khoi dong'); await d.press('Mở bộ 16 câu giáo lý mẫu'); await d.questions(16); };
  /** Doc bang textContent: innerText rong khi bang dang thu gon trong <details>. */
  d.read_key = () => js("[...document.querySelectorAll('.tbl--key tbody tr')].map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent).join('')).join('|')");
  await d.until("document.querySelector('#main h1, #main .panel')", 'khoi dong');
  return d;
}

const PARTS = {
  async soan({ b, js, ok, until, text_of, questions, closed, press, type_into, esc, choose, downloaded, downloads, shot, step }) {
    ok((await text_of('#main h1')) === 'Bắt đầu từ bộ câu hỏi', 'mo bang file://, man hinh trong');
    await shot('ui_1_trong.png');
    await press('mẫu Excel');
    ok((await downloaded('mau_cau_hoi.xlsx')).length > 2000, 'tai file mau Excel');
    await press('mẫu Word');
    ok((await downloaded('mau_cau_hoi.docx')).length > 2000, 'tai file mau Word');
    await choose('Nhập từ file Word, Excel', join(downloads, 'mau_cau_hoi.docx'));
    await until("document.querySelector('dialog h2')?.innerText === 'Đọc được 16 câu'", 'xem truoc file Word');
    ok(/đều dùng được: 12 câu trắc nghiệm có đáp án đúng, 2 câu điền từ, 2 câu tự luận/.test(await text_of('dialog')), 'nhap file Word: xem truoc 16 cau, khong loi');
    await press('Nhập 16 câu');
    await questions(16);
    await shot('ui_2_cau_hoi.png');
    await choose('Nhập từ file Word, Excel', join(downloads, 'mau_cau_hoi.xlsx'));
    await until("document.querySelector('dialog h2')?.innerText === 'Đọc được 16 câu'", 'xem truoc file Excel');
    await press('Huỷ'); await closed();
    ok(true, 'nhap file Excel: doc 16 cau, huy thi khong them');

    await press('Dán văn bản');
    await type_into('dialog textarea', 'Câu 1. Quên đánh dấu?\nA. x\nB. y\nCâu 2. Đủ?\n*A. một\nB. hai');
    await press('Đọc câu hỏi');
    await until("document.querySelector('dialog h2')?.innerText === 'Đọc được 2 câu'", 'xem truoc van ban');
    ok(/chưa đánh dấu đáp án đúng/i.test(await text_of('dialog')), 'van ban thieu dap an: bao dung cau');
    await shot('ui_3_xem_truoc.png');
    await press('Nhập 2 câu');
    await questions(1);
    ok(/1 câu cần sửa/.test(await text_of('#steps')), 'nhap xong loc san cau can sua');
    await step('tron');
    ok(/Còn 1 câu cần sửa/.test(await text_of('#main')) && !/Danh sách mã đề/.test(await text_of('#main')), 'con cau loi thi khong cho tron');
    await press('Xem các câu cần sửa');
    await until("document.querySelector('.q--bad')", 've cau loi');

    await press('Sửa câu 17');
    await press('Lưu câu hỏi');
    ok(/Chưa chọn đáp án đúng/.test(await text_of('dialog .form-errors')), 'luu khi chua chon dap an: bao loi, khong dong');
    await js("document.querySelectorAll('dialog input[name=correct]')[1].click()");
    await type_into('dialog .rich', 'Thánh lễ có mấy phần chính?');
    await js("getSelection().selectAllChildren(document.querySelector('dialog .rich'))");
    await press('In nghiêng (Ctrl+I)');
    ok((await text_of('dialog .form-errors')) === '', 'sua xong thi loi cu bien mat');
    await shot('ui_4_sua_cau.png');
    await press('Lưu câu hỏi'); await closed(); await questions(18);
    ok(await js("document.querySelectorAll('.q')[16].querySelector('.q__stem i')?.innerText === 'Thánh lễ có mấy phần chính?'"), 'cau da sua, giu chu nghieng');
    ok(await js("document.activeElement?.id.startsWith('edit_')"), 'dong hop thoai: con tro ve nut cu');

    await press('Sửa câu 1');
    await type_into('dialog .rich', 'đổi thử');
    await esc();
    ok(/thay đổi chưa lưu/.test(await js("[...document.querySelectorAll('dialog[open]')].pop().innerText")), 'Esc khi dang sua: hoi truoc khi bo');
    await press('Bỏ thay đổi'); await closed();
    ok(/có mấy Bí tích/.test(await text_of('.q .q__stem')), 'bo thay doi: cau cu con nguyen');

    await press('Xoá câu 18'); await questions(17);
    await press('Hoàn tác'); await questions(18);
    await press('Xoá câu 18'); await questions(17);
    ok((await js("document.querySelectorAll('.toast').length")) <= 2, 'xoa, hoan tac; toi da hai thong bao cung luc');

    await press('Tự nhập câu hỏi');
    ok(await js("document.activeElement?.classList.contains('rich')"), 'mo hop them cau: con tro o san o cau hoi');
    await type_into('dialog .rich', 'Câu bấm đúp');
    for (let i = 0; i < 4; i++) { await type_into('dialog .opt .rich', `lựa chọn ${i}`, i); }
    for (let i = 0; i < 4; i++) { await esc(); }
    ok((await text_of('dialog .rich')) === 'Câu bấm đúp' && (await js("document.querySelectorAll('dialog[open]').length")) === 1, 'bam Esc lien tiep: khong mat ban nhap');
    await js("document.querySelector('dialog input[name=correct]').click()");
    await press('Lưu câu hỏi', 2); await closed(); await sleep(200);
    ok((await js("document.querySelectorAll('.q').length")) === 18, 'bam dup Luu: chi them mot cau');

    await press('Sửa câu 18');
    const other = await b.open_tab(`${page_url}?khac`);
    for (let i = 0; i < 100 && (await other.evaluate("document.querySelectorAll('.q').length")) !== 18; i++) { await sleep(50); }
    await other.evaluate("document.querySelector('[aria-label=\"Xoá câu 1\"]').click()");
    await sleep(400);
    await b.send('Page.bringToFront');
    await type_into('dialog .rich', 'Câu bấm đúp, đã sửa');
    await press('Lưu câu hỏi'); await closed();
    const both = await js("(async () => { const q = (await TronDe.store.all('sets'))[0].questions; return q.length + '|' + TronDe.util.content_text(q[16].stem); })()");
    ok(both === '17|Câu bấm đúp, đã sửa', `hai cua so cung sua: giu ca hai thay doi (${both})`);
  },

  /** Cau co dinh, co dinh theo so, cau tu luan: tu luc danh dau toi file tai ve. */
  async co_dinh({ js, ok, until, text_of, questions, closed, press, type_into, downloaded, shot, step, open_sample }) {
    await open_sample();
    const tags = () => js("[...document.querySelectorAll('.q')].flatMap((n) => [...n.querySelectorAll('.badge')].map((x) => n.querySelector('.q__no').textContent + ':' + x.textContent)).join('|')");
    ok((await tags()) === '4:Luôn có trong đề|13:Điền từ|14:Điền từ|15:Tự luận|16:Tự luận', `nhan cau co dinh, dien tu va tu luan tu file mau (${await tags()})`);
    await press('Cố định câu 2');
    ok(/2:Luôn có trong đề/.test(await tags()) && await js("document.activeElement?.id.startsWith('pin_')"), 'bam nut ghim: co dinh ngay, con tro o lai nut');
    await js("document.querySelector('#filter_pinned').click()");
    await questions(2);
    await press('Bỏ cố định câu 2'); await questions(1);
    await js("document.querySelector('#filter_all').click()"); await questions(16);
    ok(true, 'loc cau co dinh, bo co dinh');

    const pin_to = async (label, number) => {
      await press(label);
      await js("(() => { const l = [...document.querySelectorAll('dialog label')].find((n) => n.innerText === 'Cố định'); const n = document.getElementById(l.htmlFor); n.value = 'place'; n.dispatchEvent(new Event('change', { bubbles: true })); })()");
      const at = await js("(() => { const l = [...document.querySelectorAll('dialog label')].find((n) => n.innerText === 'Luôn là câu số'); return [...document.querySelectorAll('dialog input')].indexOf(document.getElementById(l.htmlFor)); })()");
      ok(await js("document.activeElement?.type === 'number'"), 'chon giu so thu tu: con tro vao o ghi so');
      if (number !== null) { await type_into('dialog input', String(number), at); }
      await press('Lưu câu hỏi');
    };
    await pin_to('Sửa câu 5', null);
    ok(/luôn là câu số mấy/.test(await text_of('dialog .form-errors')), 'chua ghi so thi khong luu');
    await press('Huỷ'); await press('Bỏ thay đổi'); await closed();
    await pin_to('Sửa câu 5', 1); await closed();
    ok(/5:Luôn là câu 1 trong đề/.test(await tags()), 'co dinh cau 5 o so 1');
    await pin_to('Sửa câu 6', 1);
    ok(/Câu 5 của bộ này cũng đang cố định ở số 1/.test(await text_of('dialog .form-errors')), 'hai cau cung mot so: bao loi');
    await press('Huỷ'); await press('Bỏ thay đổi'); await closed();

    await press('Tự nhập câu hỏi');
    ok(await js("document.querySelectorAll('dialog input[name=kind]')[2].checked && !document.querySelector('dialog .opt').checkVisibility()"), 'them cau sau cau tu luan: san loai Tu luan, an o dap an');
    await type_into('dialog .rich', 'Em hãy viết một lời nguyện ngắn.');
    await shot('ui_13_cau_tu_luan.png');
    await press('Lưu câu hỏi'); await closed(); await questions(17);
    await press('Bỏ cố định câu 5');
    await press('Hoàn tác');
    await until("/Luôn là câu 1 trong đề/.test(document.querySelector('.q-list').textContent)", 'hoan tac giu lai so');
    await shot('ui_14_cau_co_dinh.png', true);

    await step('tron');
    ok(/Số câu trong đề: 17 câu/.test(await text_of('#main')), 'man tron dem ca cau tu luan');
    await type_into('.counts input', '1', 0);
    ok(/có 2 câu cố định nhưng đề chỉ lấy 1 câu/.test(await text_of('.plan')), 'lay it hon so cau co dinh: bao ngay khi go');
    await type_into('.counts input', '4', 0);
    ok((await text_of('.plan')) === '' && /trong 7 câu: 2 cố định, 2 rút ngẫu nhiên/.test(await text_of('.counts')), 'ghi ro bao nhieu cau co dinh, bao nhieu cau rut');
    await type_into('.counts input', '2', 3);
    await shot('ui_15_tron_rut.png', true);
    await press('Trộn đề');
    await until("document.querySelector('#result')", 'ket qua');
    ok(/4 mã đề, mỗi đề 13 câu \(9 trắc nghiệm, 2 điền từ, 2 tự luận\)/.test(await text_of('#result h2')), 'tron 13 cau');
    await press('Tải tất cả (.zip)');
    const seed = await text_of('#result code');
    const zip = await downloaded(`Kiem_tra_Giao_ly_hoc_ky_I_${seed}.zip`);
    const exams = JSON.parse(await js(`(async () => { const zip = TronDe.zip.read_zip(TronDe.util.base64_to_bytes('${zip.toString('base64')}')); const out = [];
      for (const code of [101, 102, 103, 104]) { const q = (await TronDe.exporter.import_questions(new File([await TronDe.zip.read_entry(zip.get('De_' + code + '.docx'))], 'a.docx'))).questions; out.push(q.map((x) => ({ essay: 'L:', fill: 'D:' }[x.kind] || '') + TronDe.util.content_text(x.stem).split('\\n')[0])); } return JSON.stringify(out); })()`));
    ok(exams.every((e) => e.length === 13 && /^Ba nhân đức đối thần/.test(e[0])), 'doc lai 4 file Word: cau co dinh luon la Câu 1');
    ok(exams.every((e) => e.slice(0, 4).some((x) => /^Lễ Chúa Giáng Sinh/.test(x))), 'doc lai 4 file Word: cau luon co trong de deu co');
    ok(exams.every((e) => e.map((x) => (/^[LD]:/.test(x) ? x[0] : 'T')).join('') === 'TTTTTTTTTDDLL'), 'doc lai 4 file Word: dien tu roi tu luan nam cuoi');
  },

  /** Cau dien tu: soan bang nut Tạo chỗ trống, nhin thay dap an tren web nhung khong co trong file de. */
  async dien_tu({ b, js, ok, until, text_of, questions, closed, press, type_into, downloaded, shot, step, open_sample }) {
    await open_sample();
    await js("document.querySelector('#filter_fill').click()"); await questions(2);
    ok((await js("[...document.querySelectorAll('.blank')].map((n) => n.lastChild.data).join('|')")) === 'Tông đồ|Cha|Con|Thánh Thần', 'danh sach cau: thay tu can dien ngay trong cau');
    await js("document.querySelector('#filter_all').click()"); await questions(16);

    await press('Tự nhập câu hỏi');
    await js("document.querySelectorAll('dialog input[name=kind]')[1].click()");
    ok(await js("!document.querySelector('dialog .opt').checkVisibility() && document.querySelector('.fill-preview').checkVisibility() && document.querySelector('dialog input[list]').value === 'PHẦN III. ĐIỀN TỪ VÀO CHỖ TRỐNG'"), 'chon loai Dien tu: an dap an A B C D, tu dua vao phan dien tu');
    await type_into('dialog .rich', 'Chúa Giêsu sinh tại Bêlem trong hang đá');
    await press('Lưu câu hỏi');
    ok(/Chưa có chỗ trống/.test(await text_of('dialog .form-errors')), 'chua co cho trong thi khong luu');
    // Bam dup chuot that vao chu "Bêlem"
    const word = await js("(() => { const t = document.querySelector('dialog .rich').firstChild; const n = t.nodeType === 3 ? t : t.firstChild, i = n.data.indexOf('Bêlem'); const r = document.createRange(); r.setStart(n, i + 1); r.setEnd(n, i + 3); const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()");
    for (const clickCount of [1, 2]) { for (const type of ['mousePressed', 'mouseReleased']) { await b.send('Input.dispatchMouseEvent', { type, ...word, button: 'left', clickCount }); } }
    await press('Tạo chỗ trống');
    ok((await text_of('dialog .rich')) === 'Chúa Giêsu sinh tại [Bêlem] trong hang đá', `chon tu roi bam nut (${await text_of('dialog .rich')})`);
    ok(/Chúa Giêsu sinh tại \.{16} trong hang đá/.test(await text_of('.fill-preview')) && /Đáp án: Bêlem/.test(await text_of('.fill-preview')), 'xem truoc: in ra dong cham, ghi ro dap an');
    await js("(() => { const s = getSelection(); s.selectAllChildren(document.querySelector('dialog .rich')); s.collapseToEnd(); })()");
    await press('Tạo chỗ trống');
    await b.send('Input.insertText', { text: 'nghèo khó' });
    ok((await text_of('dialog .rich')) === 'Chúa Giêsu sinh tại [Bêlem] trong hang đá[nghèo khó]' && /1\. Bêlem; 2\. nghèo khó/.test(await text_of('.fill-preview')), 'khong chon tu nao: chen ngoac trong, con tro nam ben trong');
    await shot('ui_28_cau_dien_tu.png');
    await press('Lưu câu hỏi'); await closed(); await questions(17);
    ok((await js("[...document.querySelectorAll('.q')].pop().querySelector('.badge').textContent")) === 'Điền từ', 'luu cau dien tu');
    await press('Sửa câu 17');
    ok((await text_of('dialog .rich')) === 'Chúa Giêsu sinh tại [Bêlem] trong hang đá[nghèo khó]', 'mo lai cau: con nguyen');
    await press('Huỷ'); await closed();
    await js("document.querySelector('#filter_fill').click()"); await questions(3);
    await shot('ui_29_danh_sach_dien_tu.png');

    await step('tron');
    ok(/PHẦN III. ĐIỀN TỪ VÀO CHỖ TRỐNG/.test(await text_of('.counts')), 'chon duoc so cau dien tu');
    await press('Trộn đề');
    await until("document.querySelector('#result')", 'ket qua');
    await press('Tải đề 101');
    const file = (await downloaded('De_101.docx')).toString('base64');
    const paper = await js(`(async () => (await TronDe.docx_reader.read_docx(TronDe.util.base64_to_bytes('${file}'))).paragraphs.map((p) => p.map((r) => r.text || '').join('')).join('\\n'))()`);
    ok(!/nghèo khó|Tông đồ|\[/.test(paper) && (paper.match(/\.{30,}/g) || []).length === 6, 'file de: 6 dong cham, khong co dap an');
  },

  async tron({ b, js, ok, until, text_of, press, type_into, choose, downloaded, downloads, shot, step, open_sample, read_key }) {
    await open_sample();
    ok(true, 'mo bo cau hoi mau');
    await step('phoi');
    await type_into('.split textarea', 'Tên Thử Nghiệm', 0);
    await sleep(600);
    await press('Tải phôi mẫu về sửa');
    await downloaded('Phoi_mau.docx');
    await choose('Tải phôi của tôi lên', join(downloads, 'Phoi_mau.docx'));
    await until("document.querySelectorAll('.pick').length === 2", 'them phoi');
    ok((await js("[...document.querySelectorAll('.split .panel:nth-child(2) label')].map((l) => l.innerText).join('|')")) === 'Giáo xứ|Xứ đoàn|Tên kỳ thi|Lớp|Niên học|Thời gian làm bài', 'phoi tai len: nhan dung cac o');
    ok((await js("document.querySelector('.split textarea').value")) === 'Tên Thử Nghiệm', 'giu thong tin da dien o phoi truoc');
    await type_into('.split textarea', 'Ấu Nhi 2', 3);
    await sleep(600);
    await shot('ui_5_phoi.png');
    await press('Tiếp: trộn đề');
    await until("/Danh sách mã đề/.test(document.querySelector('#main').innerText)", 'man tron');
    await shot('ui_6_tron.png');
    await press('Trộn đề');
    await until("document.querySelector('#result')", 'ket qua');
    ok(/4 mã đề, mỗi đề 16 câu \(12 trắc nghiệm, 2 điền từ, 2 tự luận\)/.test(await text_of('#result h2')), 'tron 4 ma');
    const key_screen = await read_key();
    ok(/^[A-D|]{59}$/.test(key_screen), 'bang dap an du 12 cau x 4 ma');
    await js("document.querySelector('#result details').open = true");
    await shot('ui_7_ket_qua.png', true);
    const seed = await text_of('#result code');
    await press('Tải đề 102');
    ok((await downloaded('De_102.docx')).length > 3000, 'tai rieng mot de');
    await press('Tải tất cả (.zip)');
    const zip_name = `Kiem_tra_Giao_ly_hoc_ky_I_${seed}.zip`;
    ok((await downloaded(zip_name)).length > 10000, `tai ZIP ${zip_name}`);
    await until("/đối chiếu khớp/.test(document.getElementById('toasts').innerText)", 'thong bao doi chieu');

    await b.go(`${page_url}?1#tron`);
    await until("document.querySelector('.run-list')", 'tai lai trang');
    await press('Mở');
    ok((await read_key()) === key_screen, 'mo lai trang: dot tron cu ra dung bang dap an cu');
    await js(`(() => { document.querySelectorAll('main details').forEach((n) => { n.open = true; }); const l = [...document.querySelectorAll('label')].find((n) => n.innerText === 'Mã trộn lại'); const i = document.getElementById(l.htmlFor); i.value = ${str(seed.toLowerCase())}; i.dispatchEvent(new Event('input')); })()`);
    await press('Trộn đợt mới');
    await until("document.querySelectorAll('.run-list li').length === 2", 'dot thu hai');
    ok((await read_key()) === key_screen, 'nhap lai ma tron: ra dung de cu');
    await press('Xoá đợt Kiểm tra Giáo lý học kỳ I'); await press('Xoá đợt');
    await until("document.querySelectorAll('.run-list li').length === 1", 'xoa dot');
    ok(true, 'xoa mot dot tron');
  },

  /** File do Word, Excel that luu (tests/make_office_files.ps1). De xuat ra duoc ghi vao tests/output de check_office.ps1 mo lai. */
  async office({ js, ok, until, text_of, press, choose, downloaded, step, type_into }) {
    const dir = join(out, 'office');
    if (!existsSync(dir)) { ok(true, 'BO QUA: chua chay tests/make_office_files.ps1'); return; }
    const sample = "[...(await TronDe.exporter.import_questions(new File([await TronDe.samples.sample_questions_docx()], 'a.docx'))).questions]";
    const plain = "((list) => JSON.stringify(list.map((q) => [q.section, TronDe.util.content_text(q.stem), q.options.map((o) => TronDe.util.content_text(o)), q.correct, q.keep, !!q.group, q.kind || '', !!q.pin, q.lines || 0, TronDe.util.content_text(q.guide)])))";
    const expected = await js(`(async () => ${plain}(${sample}))()`);
    const opened = `${plain}((await TronDe.store.all('sets')).find((x) => x.name === document.querySelector('#set_picker').selectedOptions[0].text.replace(/ \\(\\d+ câu\\)$/, '')).questions)`;
    for (const [file, n] of [['cau_hoi_luu_lai.docx', 16], ['cau_hoi_luu_lai.xlsx', 16], ['cau_hoi_danh_so.docx', 2]]) {
      await step('cau-hoi');
      await choose('Nhập từ file Word, Excel', join(dir, file));
      await until(`document.querySelector('dialog h2')?.innerText === 'Đọc được ${n} câu'`, `xem truoc ${file}`);
      ok(/đều (đủ đáp án|dùng được)/.test(await text_of('dialog')), `${file}: doc du ${n} cau, khong loi`);
      if (await js("!!document.querySelector('dialog input[value=add]')")) { await js("document.querySelector('dialog input[value=new]').click()"); }
      await press(`Nhập ${n} câu`);
      await until("!document.querySelector('dialog')", 'nhap');
      const got = await js(`(async () => ${opened})()`);
      if (file.endsWith('.docx') && n === 16) { ok(got === expected, `${file}: noi dung, dap an, phan, doan dan giong het file goc`); }
      if (n === 2) { ok(got === '[["","Two plus two?",["three","four","five","six"],1,"none",false,"",false,0,""],["","Capital of France?",["Rome","Madrid","Paris","London"],2,"none",false,"",false,0,""]]', `${file}: danh so tu dong va gach chan dap an doc dung`); }
    }
    await js("(() => { const n = document.querySelector('#set_picker'); n.value = [...n.options].find((o) => /16 câu/.test(o.text)).value; n.dispatchEvent(new Event('change')); })()");
    await step('phoi');
    await choose('Tải phôi của tôi lên', join(dir, 'phoi_luu_lai.docx'));
    await until("document.querySelectorAll('.pick').length === 2", 'them phoi');
    const labels = await js("[...document.querySelectorAll('.split .panel:nth-child(2) label')].map((l) => l.innerText).join('|')");
    ok(labels === 'Giáo xứ|Xứ đoàn|Tên kỳ thi|Lớp|Niên học|Thời gian làm bài|Ngay thi|Phong', `phoi Word luu lai: nhan dung cac o, ke ca o bi dinh dang nua chung (${labels})`);
    await type_into('.split textarea', '24/12/2026', 6);
    await step('tron');
    await press('Trộn đề');
    await until("document.querySelector('#result')", 'ket qua');
    await press('Tải đề 101');
    writeFileSync(join(out, 'De_101_phoi_word.docx'), await downloaded('De_101.docx'));
    ok(true, 'tron tren phoi Word luu lai, da doi chieu tung cau');
  },

  /** Tron co phieu to -> dap an qua lien ket -> chon loat anh -> xem lai cau nghi ngo -> bang diem, anh. */
  async cham({ b, js, ok, until, text_of, closed, press, type_into, choose, downloaded, downloads, shot, step, size, open_sample, read_key }) {
    await open_sample();
    await step('tron');
    ok(await js("[...document.querySelectorAll('.choice')].find((n) => /In kèm phiếu tô/.test(n.innerText)).querySelector('input').checked"), 'mac dinh in kem phieu to');
    await press('Trộn đề');
    await until("document.querySelector('#result')", 'ket qua');
    const rows = (await read_key()).split('|');
    const seed = await text_of('#result code');
    await press('Tải tất cả (.zip)');
    const zip = await downloaded(`Kiem_tra_Giao_ly_hoc_ky_I_${seed}.zip`);
    await press('Chấm bằng điện thoại');
    ok(/điện thoại chưa vào được/.test(await text_of('dialog')) && !(await js("!!document.querySelector('dialog .qr')")), 'mo tu file: chua co ma QR, noi ro ly do');
    await type_into('dialog input', 'tron-de.example.org/cong-cu/');
    ok(await js("!!document.querySelector('dialog .qr path')"), 'ghi dia chi mang: hien ma QR');
    await shot('ui_16_ma_qr.png');
    const link = await js("[...document.querySelectorAll('dialog a')].find((a) => /Mở trang chấm/.test(a.innerText)).href");
    ok(link.startsWith(`${grade_url}#`), 'nut mo trang cham tren may nay');

    // Anh bai lam: lay dung anh phieu nam trong file Word da tai ve, to bai roi chup gia lap
    const lab = await b.open_tab(tests_url);
    const make_photo = async (file, code, stt, marks, seed_number) => {
      const c = 101 <= code && code <= 104 ? code - 101 : 0;
      const truth = rows.map((r, q) => { const right = 'ABCD'.indexOf(r[c]), m = marks[q + 1]; return m === 'trong' ? { kind: 'blank' } : m === 'hai' ? { kind: 'double', answer: right, other: (right + 1) % 4 } : { kind: 'fill', answer: m === 'sai' ? (right + 1) % 4 : right }; });
      const data = await lab.evaluate(`(async () => { const T = TronDe, P = PhotoSimulator, zip = T.zip.read_zip(T.util.base64_to_bytes(${str(zip.toString('base64'))}));
        const doc = T.zip.read_zip(await T.zip.read_entry(zip.get('De_${code}.docx'))), png = await T.zip.read_entry(doc.get('word/media/tron_de_phieu.png'));
        const img = await createImageBitmap(new Blob([png], { type: 'image/png' })), sheet = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }); sheet.getContext('2d').drawImage(img, 0, 0);
        const random = P.make_random(${seed_number}), key = { count: ${rows.length}, options: 4 };
        return (await P.photograph(P.on_page(P.fill_sheet(sheet, key, ${str(truth)}, ${stt}, random), random), random, 1)).toDataURL('image/jpeg', 0.85); })()`);
      writeFileSync(join(downloads, file), Buffer.from(data.split(',')[1], 'base64'));
      return join(downloads, file);
    };
    const photos = [await make_photo('p1.jpg', 101, 1, {}, 11), await make_photo('p2.jpg', 102, 2, { 3: 'sai', 7: 'sai', 9: 'trong' }, 12), await make_photo('p3.jpg', 103, 3, { 5: 'hai', 6: 'sai' }, 13)];
    const other = await lab.evaluate("(async () => { const P = PhotoSimulator, r = P.make_random(5), k = P.make_key(r, { count: 12 }); return (await P.photograph(P.on_page(P.fill_sheet(TronDe.bubble.draw_sheet(k, 0), k, P.make_truth(r, k), 9, r), r), r, 0)).toDataURL('image/jpeg', 0.8); })()");
    writeFileSync(join(downloads, 'khac_dot.jpg'), Buffer.from(other.split(',')[1], 'base64'));
    const empty = await lab.evaluate("(() => { const c = Object.assign(document.createElement('canvas'), { width: 800, height: 600 }), g = c.getContext('2d'); g.fillStyle = '#ccc'; g.fillRect(0, 0, 800, 600); return c.toDataURL('image/jpeg'); })()");
    writeFileSync(join(downloads, 'khong_phai_phieu.jpg'), Buffer.from(empty.split(',')[1], 'base64'));
    photos.push(join(downloads, 'khac_dot.jpg'), join(downloads, 'khong_phai_phieu.jpg'));

    await b.send('Page.bringToFront');
    await b.go(`${grade_url}#hong_hong_hong_hong`);
    await until("/bị thiếu hoặc bị hỏng/.test(document.getElementById('toasts').innerText)", 'lien ket hong');
    ok((await text_of('#main h1')) === 'Bắt đầu chấm', 'lien ket hong bi tu choi, hien huong dan');
    await shot('ui_17_cham_trong.png');
    await b.go(`${grade_url}?1#${link.split('#')[1]}`);
    await until("document.querySelector('#results')", 'nhan dap an');
    ok((await text_of('#main h1')) === 'Kiểm tra Giáo lý học kỳ I' && /12 câu trắc nghiệm, 2 câu điền từ, 2 câu tự luận. Mã đề 101, 102, 103, 104/.test(await text_of('#main')), 'nhan dung ky, so cau, ma de');
    ok((await js('location.hash')) === '', 'dap an duoc xoa khoi thanh dia chi');
    await press('Lớp và danh sách tên');
    await type_into('dialog input', 'Ấu Nhi 2');
    await type_into('dialog textarea', '1. Maria Nguyễn Thị An\n2. Giuse Trần Văn Bình\n3. Têrêsa Lê Thị Cúc\n4. Phêrô Phạm Văn Dũng');
    await press('Lưu'); await closed();
    ok(/Lớp Ấu Nhi 2 chưa có bài nào/.test(await text_of('#results')), 'dat ten lop, dan danh sach ten');

    await choose('Chọn ảnh có sẵn', ...photos);
    await until("document.querySelector('dialog .score')", 'hien bai can xem lai', 14000);
    ok(/1 câu tô không rõ/.test(await text_of('dialog')) && (await js("document.querySelector('dialog input').value")) === '3', 'chon 5 anh: hai bai ro tu luu, bai to hai o thi hoi');
    await shot('ui_18_xem_lai.png');
    await press('Lưu');
    ok(/Còn 1 câu chưa chọn, bắt đầu từ câu 5/.test(await text_of('dialog .form-errors')), 'chua chon cau nghi ngo thi khong luu');
    await js(`document.querySelector('dialog .doubts input[value="${'ABCD'.indexOf(rows[4][2])}"]').click()`);
    ok(/Đúng 11\/12, mã đề 103/.test(await text_of('dialog .score')), 'chon lai xong: diem tinh lai ngay');
    await press('Lưu');
    await until("/2 ảnh không chấm được/.test(document.querySelector('dialog h2')?.innerText)", 'bao anh hong');
    ok(/khac_dot.jpg[\s\S]*đợt trộn khác[\s\S]*khong_phai_phieu.jpg[\s\S]*bốn góc đen/.test(await text_of('dialog')), 'phieu dot khac va anh khong co phieu: bao dung ly do');
    await press('Đã hiểu'); await closed();
    const table = () => js("[...document.querySelectorAll('.tbl--score tbody tr')].map((r) => [...r.children].slice(0, 6).map((c) => c.querySelector('input') ? c.querySelector('input').value : c.innerText.trim()).join(',')).join('|')");
    ok((await table()) === '1,Maria Nguyễn Thị An,–,,12/12,101|2,Giuse Trần Văn Bình,–,,9/12,102|3,Têrêsa Lê Thị Cúc,–,,11/12,103', `bang ket qua dung (${await table()})`);
    ok(/Chưa có bài của 1 em, số: 4/.test(await text_of('#results')), 'nhac em chua co bai');

    await type_into('.input--cell', '2,5', 0); await type_into('.input--cell', '9', 1);
    await until("/Điểm phần viết số 2 phải từ 0 đến 3/.test(document.getElementById('toasts').innerText) || (document.activeElement.blur(), false)", 'diem tu luan qua lon');
    await type_into('.input--cell', '3', 1); await js('document.activeElement.blur()'); await sleep(150);
    ok((await js("[...document.querySelectorAll('.tbl__total')].map((n) => n.innerText).join('|')")) === '9,5|8,3|–', 'tong diem = trac nghiem (toi da 7) + tu luan');
    await shot('ui_19_bang_diem.png', true);

    await press('Tải bảng điểm (.xlsx)');
    const book = JSON.parse(await lab.evaluate(`(async () => JSON.stringify((await TronDe.xlsx.read_xlsx(TronDe.util.base64_to_bytes('${(await downloaded('Bang_diem_Kiem_tra_Giao_ly_hoc_ky_I_Au_Nhi_2.xlsx')).toString('base64')}'))).slice(0, 2).map((s) => s.rows.map((r) => r.cells.map((c) => (c ? c.runs.map((x) => x.text).join('') : ''))))))()`));
    const lines = book[0].slice(1).map((r) => r.join(';'));
    ok(lines[0] === '1;Maria Nguyễn Thị An;101;12;7;2,5;9,5;' && lines[1] === '2;Giuse Trần Văn Bình;102;9;5,3;3;8,3;' && /^3;.*;103;11;6,4;;;Chưa nhập điểm phần viết$/.test(lines[2]) && /^4;Phêrô Phạm Văn Dũng;.*Chưa có bài$/.test(lines[3]), `bang diem Excel: ${lines.join('|')}`);
    ok(book[1][2][4] === `${'ABCD'[('ABCD'.indexOf(rows[2][1]) + 1) % 4]} (${rows[2][1]})` && book[1][2][10] === `- (${rows[8][1]})`, 'sheet Bai lam: ghi ca dap an sai va dap an dung');
    await press('Tải 3 ảnh bài chấm'); await press('Tải ảnh'); await closed();
    const album = await downloaded('Anh_bai_Kiem_tra_Giao_ly_hoc_ky_I_Au_Nhi_2.zip');
    const names = await lab.evaluate(`(async () => { const zip = TronDe.zip.read_zip(TronDe.util.base64_to_bytes('${album.toString('base64')}')); const out = []; for (const [n, e] of zip) { const i = await createImageBitmap(new Blob([await TronDe.zip.read_entry(e)])); out.push(n + ':' + i.width + 'x' + i.height); } return out.join('|'); })()`);
    ok(names === '01_Maria_Nguyen_Thi_An_ma_101_9.5.jpg:1080x1440|02_Giuse_Tran_Van_Binh_ma_102_8.3.jpg:1080x1440|03_Teresa_Le_Thi_Cuc_ma_103_tn_6.4.jpg:1080x1440', `anh bai cham: ${names}`);

    // Chup lai so 1 bang phieu khac: phai hoi truoc khi thay
    await choose('Chụp từng phiếu', await make_photo('p1b.jpg', 104, 1, { 1: 'sai' }, 14));
    await until("document.querySelector('dialog .score')", 'mot anh thi luon hien ket qua');
    ok(/Số này đã có bài/.test(await text_of('dialog')), 'trung so thu tu: bao ngay');
    await press('Lưu');
    ok(/Số 1 \(Maria Nguyễn Thị An\) đã có bài 12\/12/.test(await js("[...document.querySelectorAll('dialog[open]')].pop().innerText")), 'trung so thu tu: hoi truoc khi thay');
    await press('Không');
    await type_into('dialog input', '4');
    await press('Lưu'); await closed();
    ok((await table()).includes('4,Phêrô Phạm Văn Dũng,–,,11/12,104') && (await table()).startsWith('1,Maria Nguyễn Thị An,9.5,2.5,12/12,101'.replaceAll('.', ',')), 'sua so thu tu: luu thanh bai cua em khac');

    await press('Xem bài số 2');
    ok(await js("!!document.querySelector('dialog .sheet-view canvas')"), 'mo lai bai: con anh da cham');
    await js("document.querySelector('dialog details').open = true");
    await js(`document.querySelectorAll('dialog .ans-list .ans')[2].querySelector('input[value="${'ABCD'.indexOf(rows[2][1])}"]').click()`);
    await shot('ui_20_sua_bai.png');
    await press('Lưu'); await closed();
    ok((await table()).includes('2,Giuse Trần Văn Bình,8,8,3,10/12,102'), 'sua dap an mot cau: diem doi theo');
    await js("document.getElementById('keep_photo').click()");
    await press('Xem bài số 4'); await press('Xoá bài'); await press('Xoá bài'); await closed();
    await choose('Chụp từng phiếu', join(downloads, 'p1b.jpg'));
    await until("document.querySelector('dialog .score')", 'cham lai');
    await type_into('dialog input', '4'); await press('Lưu'); await closed();
    ok(/Tải 3 ảnh/.test(await text_of('#results')) && (await js("(async () => (await TronDe.book.db.all('photos')).length)()")) === 3, 'bo chon luu anh: chi luu diem; xoa bai thi xoa ca anh');

    await b.go(`${grade_url}?2`);
    await until("document.querySelector('.tbl--score')", 'mo lai trang');
    ok((await table()).split('|').length === 4 && !(await js("document.getElementById('keep_photo').checked")), 'dong mo lai trang: con du bai, nho lua chon luu anh');
    for (const [width, height, mobile] of [[375, 780, true], [768, 1024, false], [1440, 900, false]]) {
      await size(width, height, mobile);
      ok((await js('document.documentElement.scrollWidth - document.documentElement.clientWidth')) <= 0, `${width} px: trang cham khong tran ngang`);
      if (!mobile) { continue; }
      ok(await js("(() => { const box = document.querySelector('.tbl--score').parentNode.getBoundingClientRect(); return [...document.querySelectorAll('.tbl__total')].every((n) => n.getBoundingClientRect().right <= box.right); })()"), '375 px: cot Diem nhin thay ngay, khong phai keo ngang');
      await shot('ui_21_dien_thoai_cham.png', true);
      await press('Xem bài số 3'); await shot('ui_22_dien_thoai_bai.png');
      ok((await js("(() => { const n = document.querySelector('dialog .dialog__body'); return n.scrollWidth - n.clientWidth; })()")) <= 0, '375 px: hop ket qua khong tran ngang');
      await press('Đóng'); await closed();
    }
    await size(1280, 900);
    for (const theme of ['sang', 'toi']) {
      if (theme === 'toi') { await press('Đổi giao diện sáng, tối'); await sleep(300); }
      let bad = await js(CONTRAST);
      ok(!bad, `nen ${theme}: trang cham chu du tuong phan${bad ? ` - ${bad}` : ''}`);
      await press('Xem bài số 2');
      await js("document.querySelector('dialog details').open = true");
      bad = await js(CONTRAST);
      ok(!bad, `nen ${theme}: hop ket qua chu du tuong phan${bad ? ` - ${bad}` : ''}`);
      if (theme === 'toi') { await shot('ui_23_nen_toi_bai.png'); }
      await press('Đóng'); await closed();
    }
    await press('Xoá kỳ đang mở'); await press('Xoá kỳ chấm');
    await until("document.querySelector('.guide')", 'xoa ky');
    ok((await js("(async () => (await TronDe.book.db.all('papers')).length + (await TronDe.book.db.all('photos')).length)()")) === 0, 'xoa ky: xoa het bai va anh');
  },

  /** Camera gia phat mot anh phieu: tu doc, khong can bam chup. */
  async camera({ b, js, ok, until, text_of, closed, press, shot, size, setup: video }) {
    await b.go(`${grade_url}#${video.payload}`);
    await until("document.querySelector('#results')", 'nhan dap an');
    await size(412, 860, true);
    await press('Chấm bằng camera');
    await until("document.querySelector('.camera video')?.videoWidth > 0", 'mo camera');
    await until("document.querySelector('dialog .score')", 'tu doc phieu, khong bam chup', 14000);
    ok((await js("document.querySelectorAll('dialog .field input')[0].value")) === '27' && new RegExp(`Đúng ${video.right}/20, mã đề 102`).test(await text_of('dialog .score')), `camera: doc dung so thu tu, ma de, diem (${await text_of('dialog .score')})`);
    await shot('ui_24_camera_ket_qua.png');
    await press('Lưu, chấm bài tiếp');
    await until("/Bài này đã lưu/.test(document.querySelector('.camera__status')?.innerText)", 'khong cham lai cung mot phieu');
    ok(/1 bài/.test(await text_of('.camera__count')), 'camera: dem so bai, khong cham trung');
    await shot('ui_25_camera.png');
    await js('window.track = document.querySelector(".camera video").srcObject.getTracks()[0]');
    await press('Xong'); await closed();
    ok((await js('track.readyState')) === 'ended' && (await js("document.querySelectorAll('.tbl--score tbody tr').length")) === 1, 'dong camera: tat han camera, bai nam trong bang');
  },

  /** Dung file ZIP phat hanh, phuc vu nhu Cloudflare Pages: bo duoi .html, ap _headers. Phai chay duoc ngay, khong can cai dat gi. */
  async hosting({ b, js, ok, until, text_of, closed, press, shot, step, open_sample, setup }) {
    const { origin, seen } = setup;
    await b.go(`${origin}/`);
    await open_sample();
    await step('tron');
    await press('Trộn đề');
    await until("document.querySelector('#result')", 'ket qua');
    await press('Chấm bằng điện thoại');
    ok((await js("document.querySelector('dialog input').value")) === `${origin}/cham.html`, 'mo tu hosting: dia chi trang cham dien san');
    const payload = (await js("[...document.querySelectorAll('dialog a')].find((a) => /Mở trang chấm/.test(a.innerText)).href")).split('#')[1];
    ok(await js(`(() => { const m = TronDe.qr.make_qr(${str(`${origin}/cham.html#`)} + ${str(payload)}); return document.querySelector('dialog .qr path').getAttribute('d') === m.flatMap((r, y) => r.flatMap((v, x) => (v ? ['M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z'] : []))).join(''); })()`), 'ma QR hien ngay, dung dia chi hosting');
    await shot('ui_26_hosting_ma_qr.png');

    // Mo lien ket nhu dien thoai vua quet ma, trong tab khac
    const phone = await b.open_tab(`${origin}/cham.html#${payload}`);
    for (let i = 0; i < 100 && !(await phone.evaluate("!!document.querySelector('#results')")); i++) { await sleep(50); }
    ok((await phone.evaluate("document.querySelector('h1').innerText + '|' + location.pathname + '|' + location.hash")) === 'Kiểm tra Giáo lý học kỳ I|/cham|', 'hosting doi /cham.html thanh /cham: dap an van toi noi');
    await phone.evaluate("[...document.querySelectorAll('button')].find((n) => n.innerText.trim() === 'Chấm bằng camera').click()");
    for (let i = 0; i < 100 && !(await phone.evaluate("document.querySelector('.camera video')?.videoWidth > 0")); i++) { await sleep(50); }
    ok(await phone.evaluate("isSecureContext && document.querySelector('.camera video')?.videoWidth > 0"), 'camera mo duoc khi co _headers');
    await phone.go(`${origin}/cham`);
    ok((await phone.evaluate("document.querySelector('h1').innerText")) === 'Kiểm tra Giáo lý học kỳ I', 'mo lai trang cham: con ky dang cham');
    const problems = phone.events.filter((e) => e.method === 'Runtime.exceptionThrown' || (e.method === 'Log.entryAdded' && e.params.entry.level === 'error')).map((e) => e.params.entry?.text || 'exception');
    ok(!problems.length, `trang cham khong co loi console ${problems.join('; ')}`);
    ok(!seen.some((r) => r.url.includes(payload.slice(0, 16))) && seen.every((r) => r.method === 'GET'), 'may chu khong nhan duoc dap an, khong co yeu cau gui len');
    ok(!seen.some((r) => r.status === 404), `khong thieu file nao ${seen.filter((r) => r.status === 404).map((r) => r.url).join(' ')}`);
    await b.send('Page.bringToFront');
    await press('Đóng'); await closed();
  },

  async cau_hinh({ b, js, ok, until, type_into, shot, step, setup: site }) {
    const heading = () => js("document.title + '|' + document.getElementById('unit_name').textContent");
    const open = async (page) => { await b.go(site.url(page)); await until("document.querySelector('#main h1, #main .panel')", page); };
    const fields = async () => { await step('phoi'); return js("[...document.querySelectorAll('.split textarea')].map((n) => n.value).join('|')"); };
    ok(['index.html', 'cham.html'].every((page) => /<title>[^<-]+<\/title>/.test(readFileSync(join(site.folder, page), 'utf8')) && /<span id="unit_name"><\/span>/.test(readFileSync(join(site.folder, page), 'utf8'))), 'hai trang khong ghi cung ten don vi');

    await js("TronDe.store.remove('templates', TronDe.store.BUILTIN_ID)");
    site.configure({ ten_don_vi: 'Giáo xứ <b>Thử</b>', thong_tin_phoi: { giao_xu: 'Thử Một', ten_ky_thi: "Kỳ thi d'essai" } });
    await open('index.html');
    ok((await heading()) === 'Trộn đề trắc nghiệm - Giáo xứ <b>Thử</b>|Giáo xứ <b>Thử</b>', 'ten don vi hien o trang tron, khong bi hieu la ma HTML');
    ok((await fields()) === "Thử Một||Kỳ thi d'essai|||", 'phoi mau dien san theo cau hinh, thieu truong nao thi de trong');
    await shot('ui_27_cau_hinh.png');
    await open('cham.html');
    ok((await heading()) === 'Chấm trắc nghiệm - Giáo xứ <b>Thử</b>|Giáo xứ <b>Thử</b>', 'ten don vi hien o trang cham');

    site.configure({ ten_don_vi: '', thong_tin_phoi: { giao_xu: 'Thử Hai' } });
    await open('index.html');
    ok((await heading()) === 'Trộn đề trắc nghiệm|', 'ten don vi de trong: tieu de gon, khong du dau gach');
    ok((await fields()) === 'Thử Hai|||||', 'doi cau hinh: phoi mau chua dien rieng thi theo gia tri moi');
    await type_into('.split textarea', 'Tự điền', 0);
    await sleep(600);
    site.configure({ thong_tin_phoi: { giao_xu: 'Thử Ba' } });
    await open('index.html');
    ok((await fields()) === 'Tự điền|||||', 'doi cau hinh: phoi mau da dien rieng thi giu nguyen');

    // File sua hong: mo o tab khac vi trinh duyet bao loi cu phap, dieu nay la dung
    site.write("globalThis.CAU_HINH = { ten_don_vi: 'Giáo xứ' Thử };");
    for (const page of ['index.html', 'cham.html']) {
      const tab = await b.open_tab(site.url(page));
      for (let i = 0; i < 100 && !(await tab.evaluate("!!document.querySelector('#main h1, #main .panel')")); i++) { await sleep(50); }
      ok(await tab.evaluate("!!document.querySelector('#main h1, #main .panel') && /cau_hinh.js bị lỗi/.test(document.querySelector('#toasts').innerText)"), `cau_hinh.js sai cu phap: ${page} van chay va bao ro`);
    }
    await b.send('Page.bringToFront');
  },

  async sao_luu({ b, js, ok, until, text_of, questions, press, choose, downloaded, downloads, step, open_sample }) {
    await open_sample();
    await step('tron');
    await press('Trộn đề');
    await until("document.querySelector('#result')", 'ket qua');
    await press('Sao lưu'); await press('Tải bản sao lưu');
    const t = new Date();
    const name = `sao_luu_tron_de_${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, '0')}${String(t.getDate()).padStart(2, '0')}.json`;
    await downloaded(name);
    await js("(async () => { for (const s of ['sets', 'templates', 'runs']) { for (const v of await TronDe.store.all(s)) { await TronDe.store.remove(s, v.id); } } })()");
    await b.go(`${page_url}?2`);
    await until("document.querySelector('.panel.empty')", 'da xoa sach');
    await press('Sao lưu');
    await choose('Khôi phục từ file', join(downloads, name));
    await questions(16);
    ok(/1 bộ câu hỏi, 0 phôi, 1 đợt trộn; 1 mục đã có sẵn/.test(await text_of('#toasts')), 'khoi phuc tu file sao luu, phoi mau khong bi nhan doi');

    // Phoi mau da dien rieng: may chua dien thi nhan thong tin, may da dien khac thi giu ca hai, nhap lan hai thi bo qua
    const restore = (values, current) => js(`(async () => { const S = TronDe.store, id = S.BUILTIN_ID;
      const base = (await S.all('templates')).find((x) => x.id === id);
      await S.put('templates', { ...base, values: ${str(values)} }); const text = await S.export_backup();
      await S.put('templates', { ...base, values: ${current} });
      const n = await S.import_backup(text), again = await S.import_backup(text), list = await S.all('templates');
      const result = [n.templates, again.templates, list.length, list.find((x) => x.id === id).values.lop].join();
      for (const x of list) { if (x.id !== id) { await S.remove('templates', x.id); } } await S.put('templates', base); return result; })()`);
    const filled = await restore({ lop: 'Lớp của tôi' }, 'TronDe.samples.SAMPLE_VALUES');
    ok(filled === '1,0,1,Lớp của tôi', `khoi phuc: phoi mau chua dien thi nhan thong tin da sao luu (${filled})`);
    const both = await restore({ lop: 'Lớp của tôi' }, "{ lop: 'Lớp khác' }");
    ok(both === '1,0,2,Lớp khác', `khoi phuc: hai ben dien khac nhau thi khong ghi de (${both})`);
    const sets_twice = await js(`(async () => { const S = TronDe.store, set = (await S.all('sets'))[0], text = await S.export_backup();
      await S.put('sets', { ...set, name: 'Đã sửa', updated_at: 'khac' });
      const a = await S.import_backup(text), c = await S.import_backup(text), list = await S.all('sets');
      return [a.sets, c.sets, list.length, list.find((x) => x.id === set.id).name].join(); })()`);
    ok(sets_twice === '1,0,2,Đã sửa', `khoi phuc: bo cau hoi da sua khong bi ghi de, nhap hai lan khong nhan doi (${sets_twice})`);
    writeFileSync(join(downloads, 'hong.json'), '{"format":"thieunhi_tron_de","version":1,"sets":[{"questions":[{"stem":5}]}]}');
    await press('Sao lưu');
    await choose('Khôi phục từ file', join(downloads, 'hong.json'));
    await until("/không đúng cấu trúc/.test(document.querySelector('dialog')?.innerText)", 'file sao luu hong');
    ok(true, 'file sao luu hong bi tu choi');
  },

  async man_hinh({ js, ok, until, press, size, shot, step, open_sample }) {
    await open_sample();
    await step('tron');
    await press('Trộn đề');
    await until("document.querySelector('#result')", 'ket qua');
    const steps = ['cau-hoi', 'phoi', 'tron'];
    for (const [width, height, mobile] of [[375, 780, true], [768, 1024, false], [1440, 900, false]]) {
      await size(width, height, mobile);
      for (const name of steps) { await step(name); ok((await js('document.documentElement.scrollWidth - document.documentElement.clientWidth')) <= 0, `${width} px: man ${name} khong tran ngang`); }
      if (mobile) {
        await shot('ui_8_dien_thoai_tron.png', true);
        await step('cau-hoi'); await shot('ui_9_dien_thoai_cau_hoi.png');
        await press('Sửa câu 6'); await shot('ui_10_dien_thoai_sua.png');
        ok((await js("(() => { const n = document.querySelector('dialog .dialog__body'); return n.scrollWidth - n.clientWidth; })()")) <= 0, '375 px: hop sua cau khong tran ngang');
        await press('Huỷ');
      }
    }
    await size(1280, 900);
    for (const theme of ['sang', 'toi']) {
      if (theme === 'toi') { await press('Đổi giao diện sáng, tối'); }
      await sleep(300);
      for (const name of steps) { await step(name); await js("document.querySelectorAll('main details').forEach((n) => { n.open = true; })"); await sleep(200); const bad = await js(CONTRAST); ok(!bad, `nen ${theme}: man ${name} chu du tuong phan 4,5:1${bad ? ` - ${bad}` : ''}`); }
      if (theme === 'toi') { await shot('ui_12_nen_toi_tron.png', true); await step('cau-hoi'); await shot('ui_11_nen_toi.png'); }
    }
  },
};

/** Ban sao cua public/ de thu nhieu cau_hinh.js khac nhau, khong dung vao file that. */
async function make_site() {
  const folder = join(out, 'cau_hinh');
  cpSync(join(here, '../public'), folder, { recursive: true });
  const write = (text) => writeFileSync(join(folder, 'cau_hinh.js'), text);
  return { folder, write, configure: (config) => write(`globalThis.CAU_HINH = ${str(config)};`), url: (page) => pathToFileURL(join(folder, page)).href, args: [] };
}

/** Edge chi nhan file video gia luc khoi dong, nen phai dung san anh phieu (Y4M mot khung hinh). */
async function make_camera_file() {
  const lab = await open_browser(tests_url);
  try {
    const { gray, ...info } = JSON.parse(await lab.evaluate(`(async () => { const P = PhotoSimulator, r = P.make_random(21), k = P.make_key(r, { count: 20 }), t = P.make_truth(r, k);
      const photo = await P.photograph(P.on_page(P.fill_sheet(TronDe.bubble.draw_sheet(k, 1), k, t, 27, r), r, { height: 150 }), r, 0, { width: 1280, height: 960 });
      const data = photo.getContext('2d').getImageData(0, 0, 1280, 960).data, gray = new Uint8Array(1280 * 960); for (let i = 0; i < gray.length; i++) { gray[i] = data[i * 4]; }
      return JSON.stringify({ gray: TronDe.util.bytes_to_base64(gray), payload: TronDe.bubble.pack_key(k), right: t.filter((x, q) => x.kind !== 'blank' && x.answer === k.answers[1][q]).length }); })()`));
    const file = join(out, 'camera_gia.y4m');
    writeFileSync(file, Buffer.concat([Buffer.from('YUV4MPEG2 W1280 H960 F10:1 Ip A1:1 C420jpeg\nFRAME\n'), Buffer.from(gray, 'base64'), Buffer.alloc(1280 * 960 / 2, 128)]));
    return { ...info, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${file}`] };
  } finally { await lab.close(); }
}

/** May chu tinh giong Cloudflare Pages, doc thang tu file ZIP phat hanh. */
async function make_host() {
  for (const name of ['core_util.js', 'zip_file.js']) { await import(pathToFileURL(join(here, '../public/assets/js', name)).href); }
  const printed = execFileSync(process.execPath, [join(here, '../scripts/make_release.mjs')], { encoding: 'utf8' });
  const entries = globalThis.TronDe.zip.read_zip(new Uint8Array(readFileSync(join(here, '..', printed.split(':')[0])))), files = new Map();
  for (const [name, entry] of entries) { files.set(`/${name}`, Buffer.from(await globalThis.TronDe.zip.read_entry(entry))); }
  const extra = Object.fromEntries(files.get('/_headers').toString().split(/\r?\n/).filter((l) => /^\s+\S/.test(l)).map((l) => { const at = l.indexOf(':'); return [l.slice(0, at).trim(), l.slice(at + 1).trim()]; }));
  const types = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', png: 'image/png' }, seen = [];
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url, 'http://x');
    const answer = (status, headers, body) => { seen.push({ method: request.method, url: request.url, status }); response.writeHead(status, { ...extra, ...headers }).end(body); };
    if (/\.html$/.test(pathname)) { answer(308, { location: pathname.replace(/index\.html$|\.html$/, '') }); return; }
    const name = pathname === '/' ? '/index.html' : files.has(pathname) ? pathname : `${pathname}.html`;
    if (!files.has(name) || name === '/_headers') { answer(404, {}); return; }
    answer(200, { 'content-type': types[name.split('.').pop()] || 'application/octet-stream' }, files.get(name));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://tron-de.test:${server.address().port}`;
  return { origin, seen, close: () => server.close(), args: ['--host-resolver-rules=MAP tron-de.test 127.0.0.1', `--unsafely-treat-insecure-origin-as-secure=${origin}`, '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] };
}
const SETUP = { camera: make_camera_file, hosting: make_host, cau_hinh: make_site };

mkdirSync(out, { recursive: true });
const wanted = process.argv.slice(2).filter((n) => PARTS[n]);
const started = Date.now();
const results = await Promise.all((wanted.length ? wanted : Object.keys(PARTS)).map(async (part) => {
  let d, setup;
  try {
    setup = SETUP[part] ? await SETUP[part]() : null;
    d = await make_driver(part, setup ? setup.args : []);
    await PARTS[part]({ ...d, setup });
    const problems = d.b.events.map((e) => (e.method === 'Runtime.exceptionThrown' ? e.params.exceptionDetails.exception?.description : e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error' ? e.params.args.map((a) => a.description || a.value).join(' ') : e.method === 'Log.entryAdded' && e.params.entry.level === 'error' ? e.params.entry.text : '')).filter(Boolean);
    d.ok(!problems.length, `khong co loi console${problems.length ? `: ${problems.join(' | ')}` : ''}`);
    return { part, log: d.log, ok: true };
  } catch (e) {
    if (d) { await d.shot(`ui_loi_${part}.png`).catch(() => {}); }
    return { part, log: [...(d ? d.log : []), `${e.message}  (anh: tests/output/ui_loi_${part}.png)`], ok: false };
  } finally { if (d) { await d.b.close(); } if (setup && setup.close) { setup.close(); } }
}));
for (const r of results) { console.log(`\n== ${r.part}`); r.log.forEach((l) => console.log(l)); }
console.log(`\n${results.reduce((n, r) => n + r.log.filter((l) => l.startsWith('DAT')).length, 0)} kiem tra dat, ${results.filter((r) => !r.ok).length} phan hong, ${((Date.now() - started) / 1000).toFixed(1)} giay`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
