'use strict';
const T = globalThis.TronDe;
const U = T.util;
const tests = [];
let checks = 0;
const test = (name, fn) => tests.push({ name, fn });
const ok = (value, message) => { checks++; if (!value) { throw new Error(message || 'sai'); } };
const eq = (a, b, message = '') => { const x = JSON.stringify(a), y = JSON.stringify(b); ok(x === y, `${message} nhan ${x}, can ${y}`); };
const throws = async (fn, pattern) => { let err = null; try { await fn(); } catch (e) { err = e; } ok(err && pattern.test(err.message), `can loi ${pattern}, nhan ${err ? err.message : 'khong loi'}`); };

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const as_file = (bytes, name) => new File([bytes], name);
const texts = (q) => q.options.map(U.content_text);
const errors_of = (parsed) => T.parser.check_questions(parsed.questions).map((c) => c.errors);
const content = (s) => [[{ text: s }]];
const make_questions = (n, extra = () => ({})) => Array.from({ length: n }, (_, i) => ({
  id: `q${i}`, section: '', group: '', stem: content(`Hỏi ${i}?`), options: ['a', 'b', 'c', 'd'].map((x) => content(`${x}${i}`)), correct: i % 4, keep: 'none', ...extra(i),
}));
const base_config = { seed: 'TEST-0001', codes: ['101', '102', '103', '104'], same_questions: true, shuffle_questions: true, shuffle_options: true };
const make_set = (questions, extra = {}) => ({ name: 'Bộ thử', questions, groups: {}, images: {}, ...extra });
const default_options = { max_per_row: 4, show_sections: true };

async function make_run(set, config = {}, template_bytes = null, values = T.samples.SAMPLE_VALUES, options = default_options) {
  return T.exporter.create_run({ name: 'Đợt thử', set, template: { name: 'phoi.docx', bytes: template_bytes || await T.samples.sample_template_docx() }, values, config: { ...base_config, ...config }, options });
}

/** Cau dien tu, cau tu luan va cau co dinh trong file mau. */
function check_sample_written({ questions }) {
  eq(questions.length, 16);
  eq(questions.slice(12, 14).map((q) => [q.kind, q.section, U.content_text(q.stem), q.options, q.correct]), T.samples.SAMPLE_FILLS.map(([section, stem]) => ['fill', section, stem, [], -1]));
  eq(questions.slice(14).map((q) => [q.kind, q.section, U.content_text(q.stem), U.content_text(q.guide), q.lines, q.options]), T.samples.SAMPLE_ESSAYS.map(([section, stem, guide, lines]) => ['essay', section, stem, guide, lines, []]));
  eq(questions.map((q) => !!q.pin), questions.map((_, i) => i === 3));
}
const fill = (id, extra = {}) => ({ id, section: '', group: '', stem: content(`Điền ${id} là [từ ${id}].`), options: [], correct: -1, keep: 'none', kind: 'fill', ...extra });
const essay = (id, extra = {}) => ({ id, section: '', group: '', stem: content(`Luận ${id}?`), options: [], correct: -1, keep: 'none', kind: 'essay', guide: content(`ý ${id}`), lines: 0, ...extra });

/** Phoi mot doan than tuy y. */
const template_of = (body, parts) => T.samples.make_docx(body, parts);
const para = (text, props = '', ppr = '') => `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
async function part_text(bytes, name) { const zip = T.zip.read_zip(bytes); return new TextDecoder().decode(await T.zip.read_entry(zip.get(name))); }

// ---------------------------------------------------------------- ZIP, Excel
test('zip: ghi roi doc lai, bat file hong', async () => {
  const data = new Uint8Array(70000).map((_, i) => (i * 7) & 255);
  const bytes = await T.zip.write_zip([{ name: 'a/Tiếng Việt.txt', data: 'Xin chào' }, { name: 'b.bin', data }, { name: 'c', data: '', store: true }]);
  const zip = T.zip.read_zip(bytes);
  eq([...zip.keys()], ['a/Tiếng Việt.txt', 'b.bin', 'c']);
  eq(new TextDecoder().decode(await T.zip.read_entry(zip.get('a/Tiếng Việt.txt'))), 'Xin chào');
  eq(U.bytes_to_base64(await T.zip.read_entry(zip.get('b.bin'))), U.bytes_to_base64(data));
  const again = T.zip.read_zip(await T.zip.write_zip([...zip.values()]));
  eq((await T.zip.read_entry(again.get('b.bin'))).length, 70000, 'chep lai nguyen khoi nen');
  await throws(() => T.zip.read_zip(new Uint8Array(100)), /không phải định dạng/);
  const broken = bytes.slice(); broken[60] ^= 255;
  await throws(async () => { for (const e of T.zip.read_zip(broken).values()) { await T.zip.read_entry(e); } }, /hỏng|hợp lệ/);
});

test('excel: file mau doc lai du 16 cau, 25/12 khong bi doi', async () => {
  const parsed = await T.exporter.import_questions(as_file(await T.samples.sample_questions_xlsx(), 'mau.xlsx'));
  check_sample_written(parsed);
  parsed.questions.slice(0, 12).forEach((q, i) => {
    const [section, , stem, options, answer] = T.samples.SAMPLE[i];
    eq([q.section, U.content_text(q.stem), texts(q), T.LETTERS[q.correct]], [section, stem, options, answer]);
  });
  eq(errors_of(parsed).flat(), []);
  eq(parsed.questions[3].options[3], content('25/12'));
  eq(Object.keys(parsed.groups).length, 1);
  ok(parsed.questions[10].group && parsed.questions[10].group === parsed.questions[11].group);
});

test('excel: o ngay thang, o so, dap an sai, thieu tieu de', async () => {
  const sheet = (cells) => `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${cells}</sheetData></worksheet>`;
  const s = (ref, v) => `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`;
  const rows = `<row r="1">${s('B1', 'Nội dung câu hỏi')}${s('C1', 'Đáp án A')}${s('D1', 'Đáp án B')}${s('E1', 'Đáp án C')}${s('F1', 'Đáp án đúng')}</row>`
    + `<row r="2">${s('B2', 'Ngày nào?')}<c r="C2" s="1"><v>46381</v></c>${s('D2', '06/01')}${s('F2', 'B')}</row>`
    + `<row r="4">${s('B4', 'Mấy?')}<c r="C4"><v>7</v></c><c r="D4"><v>0.30000000000000004</v></c><c r="E4"><v>12</v></c>${s('F4', 'a')}</row>`
    + `<row r="5">${s('B5', 'Sai?')}${s('C5', 'x')}${s('D5', 'y')}${s('F5', 'D')}</row>`
    + `<row r="6">${s('B6', 'Hai?')}${s('C6', 'x')}${s('D6', 'y')}${s('F6', 'A, B')}</row>`;
  const base = T.zip.read_zip(await T.xlsx.write_xlsx([{ name: 'S', rows: [['x']] }]));
  const styles = '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm;@"/></numFmts><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="164"/></cellXfs></styleSheet>';
  const build = (r) => T.zip.write_zip([...base.values()].filter((e) => !/sheet1|styles/.test(e.name)).concat([{ name: 'xl/worksheets/sheet1.xml', data: sheet(r) }, { name: 'xl/styles.xml', data: styles }]));
  const parsed = await T.exporter.import_questions(as_file(await build(rows), 'x.xlsx'));
  const errors = errors_of(parsed);
  eq(parsed.questions.length, 4);
  ok(errors[0].some((e) => /C2 đã bị Excel đổi thành kiểu ngày tháng.*dòng 2/.test(e)), errors[0].join());
  eq(texts(parsed.questions[1]), ['7', '0,3', '12']);
  eq([parsed.questions[1].correct, errors[1]], [0, []]);
  ok(errors[2].some((e) => /đáp án đó đang trống \(dòng 5\)/.test(e)));
  ok(errors[3].some((e) => /phải là một chữ cái \(dòng 6\)/.test(e)));
  await throws(async () => T.exporter.import_questions(as_file(await build(`<row r="1">${s('A1', 'abc')}</row>`), 'x.xlsx')), /Không thấy dòng tiêu đề/);
  await throws(() => T.exporter.import_questions(as_file(new Uint8Array(5), 'x.xls')), /định dạng cũ/);
});

// ---------------------------------------------------------------- Tach cau hoi
test('van ban: cac kieu trinh bay thuong gap', () => {
  const parsed = T.parser.parse_text([
    'Đề ôn tập', 'PHẦN I. GIÁO LÝ', 'Câu 1: Một cộng một?', 'A. 1', '*B. 2', 'C. 3',
    'Câu 2 (0,25 điểm). Cùng dòng\tA. một\tB. hai\tC. ba\tD. bốn', 'Đáp án: C',
    'Câu 3. Câu nhiều dòng', 'dòng hai', 'a. không phải đáp án', 'A. x    B. y', 'ĐA: A',
    'Phần thưởng của chúng ta', 'PHẦN II - KINH THÁNH', '1) Đánh số thường?', 'A) p', 'B) q', 'Đáp án đúng: b', '2) Câu kế', 'A) r', '*B) s', '----- HẾT -----', 'Giám thị không giải thích gì thêm',
  ].join('\n'));
  const q = parsed.questions;
  eq(q.length, 5);
  eq(q.map((x) => x.correct), [1, 2, 0, 1, 1]);
  eq(q.map((x) => x.section), ['PHẦN I. GIÁO LÝ', 'PHẦN I. GIÁO LÝ', 'PHẦN I. GIÁO LÝ', 'PHẦN II - KINH THÁNH', 'PHẦN II - KINH THÁNH']);
  eq(texts(q[1]), ['một', 'hai', 'ba', 'bốn']);
  eq(U.content_text(q[1].stem), 'Cùng dòng');
  eq(U.content_text(q[2].stem), 'Câu nhiều dòng\ndòng hai\na. không phải đáp án');
  eq(errors_of(parsed).flat(), []);
  ok(/bỏ qua 3 dòng/.test(parsed.notes.join()), parsed.notes.join());
});

test('van ban: khong doan, bao loi va chan', () => {
  const cases = [
    ['Câu 1. Không đánh dấu\nA. x\nB. y', /chưa đánh dấu đáp án đúng/i],
    ['Câu 1. Hai dấu\n*A. x\n*B. y', /nhiều hơn một đáp án/],
    ['Câu 1. Sao và dòng lệch\n*A. x\nB. y\nĐáp án: B', /nhiều hơn một đáp án/],
    ['Câu 1. Nhảy chữ\nA. x\nB. y\n*D. z', /chữ D, đúng thứ tự phải là C/],
    ['Câu 1. Ngoài bảng\nA. x\nB. y\nĐáp án: D', /không có đáp án D/],
    ['Câu 1. Một dấu cách\nA. x B. y C. z\nĐáp án: A', /phím Tab/],
    ['Câu 1. Trùng\nA. Giống  nhau\n*B. giống nhau.', /A và B giống nhau/],
    ['Câu 1. Trống\nA.\n*B. y', /Đáp án A đang trống/],
    ['Câu 1. Nhiều chữ\nA. x\nB. y\nĐáp án: A và B', /đúng một chữ cái/],
  ];
  for (const [text, pattern] of cases) {
    const e = errors_of(T.parser.parse_text(text)).flat();
    ok(e.some((m) => pattern.test(m)), `${text} => ${e.join(' | ')}`);
  }
  const jump = T.parser.parse_text('Câu 1. a?\n*A. x\nB. y\nCâu 3. b?\n*A. x\nB. y');
  ok(/nhảy từ 1 sang 3/.test(T.parser.check_questions(jump.questions)[1].warnings.join()));
  const glued = T.parser.parse_text('Câu 1. a?\n*A. x\nB. y\nGiám thị coi thi');
  ok(/nối vào đáp án B/.test(T.parser.check_questions(glued.questions)[0].warnings.join()));
  const twin = T.parser.parse_text('Câu 1. Trùng?\n*A. x\nB. y\nCâu 2. trùng\nA. y\n*B. x');
  ok(/Trùng với câu 1/.test(T.parser.check_questions(twin.questions)[1].warnings.join()));
});

test('van ban: chu Viet to hop (NFD) van nhan dung', () => {
  const parsed = T.parser.parse_text('Câu 1. Thánh nào?\nA. Phêrô\nB. Phaolô\nĐáp án: B'.normalize('NFD'));
  eq([parsed.questions.length, parsed.questions[0].correct, texts(parsed.questions[0])], [1, 1, ['Phêrô', 'Phaolô']]);
});

test('van ban: cau co dinh va cau tu luan', () => {
  const parsed = T.parser.parse_text([
    'PHẦN I. TRẮC NGHIỆM', 'Câu 1. [Cố định] Một?', '*A. x', 'B. y', 'Câu 2 [Cố định câu 5]. Hai?', '*A. x', 'B. y', 'Câu 3 (0,5 điểm) [cố định số 7] Ba?', '*A. x', 'B. y',
    'Câu 4. Bốn?', 'A. x', '*B. y', '[Hình 1] thuộc đáp án',
    'PHẦN II. TỰ LUẬN (4 điểm)', 'Câu 5 (2 điểm). Trả lời các ý sau:', '1. Ý thứ nhất', '2. Ý thứ hai', 'A. không phải là đáp án khi có ghi chú',
    'Câu 6 (2 điểm) Kể tên', 'Gợi ý chấm: đủ bảy', 'mỗi ý 0,25', 'Câu 7: [Tự luận; 6 dòng; cố định] Viết', 'A. ý A', 'B. ý B', 'Đáp án: tuỳ bài', 'Câu 8. Vẫn là trắc nghiệm', 'A. p', '*B. q', '--- HẾT ---',
  ].filter((l) => !l.startsWith('A. không')).join('\n'));
  const q = parsed.questions;
  eq(q.length, 8);
  eq(q.map((x) => [x.kind || '', !!x.pin, x.place || 0]), [['', true, 0], ['', true, 5], ['', true, 7], ['', false, 0], ['essay', false, 0], ['essay', false, 0], ['essay', true, 0], ['', false, 0]]);
  eq(q.slice(0, 3).map((x) => U.content_text(x.stem)), ['Một?', 'Hai?', 'Ba?']);
  eq(U.content_text(q[4].stem), '(2 điểm) Trả lời các ý sau:\n1. Ý thứ nhất\n2. Ý thứ hai');
  eq([U.content_text(q[5].stem), U.content_text(q[5].guide), q[5].lines], ['(2 điểm) Kể tên', 'đủ bảy\nmỗi ý 0,25', 0]);
  eq([U.content_text(q[6].stem), U.content_text(q[6].guide), q[6].lines], ['Viết\nA. ý A\nB. ý B', 'tuỳ bài', 6]);
  eq(errors_of(parsed).flat(), []);
  const by_number = T.parser.parse_text('PHẦN II. TỰ LUẬN\n1. Câu một\n2. Câu hai\n1. ý nhỏ\n3. Câu ba');
  eq(by_number.questions.map((x) => U.content_text(x.stem)), ['Câu một', 'Câu hai\n1. ý nhỏ', 'Câu ba']);
  const lined = T.parser.parse_text('PHẦN II. TỰ LUẬN\nCâu 1. [6 dòng] Vì sao?\nCâu 2 (2 điểm) [4 dòng] Kể tên').questions;
  eq(lined.map((x) => [x.kind, x.lines, U.content_text(x.stem)]), [['essay', 6, 'Vì sao?'], ['essay', 4, '(2 điểm) Kể tên']]);
  const bad = (text) => errors_of(T.parser.parse_text(text)).flat().join(' ');
  ok(/chỉ dùng cho câu tự luận/.test(bad('Câu 1. [6 dòng] a?\n*A. x\nB. y')));
  ok(/không hiểu ghi chú "cố định hoài"/i.test(bad('Câu 1. [Cố định hoài] a?\n*A. x\nB. y')));
  ok(/không hiểu ghi chú/i.test(bad('Câu 1. [Cố định số 0] a?\n*A. x\nB. y')));
  ok(/cũng đang cố định ở số 2/.test(bad('Câu 1. [Cố định 2] a?\n*A. x\nB. y\nCâu 2. [Cố định 2] b?\n*A. x\nB. y')));
  ok(/chọn loại Tự luận/.test(bad('Câu 1. Không có đáp án nào?')), 'cau khong dap an ngoai phan tu luan van bi chan');
  const extra = T.parser.parse_text('Câu 1 [NB]. a?\n*A. x\nB. y');
  ok(/đã bỏ ghi chú "\[NB\]"/i.test(T.parser.check_questions(extra.questions)[0].warnings.join()));
});

test('excel: cot Co dinh, Loai, Goi y, So dong va loi thuong gap', async () => {
  const head = ['Câu hỏi', 'A', 'B', 'Đáp án đúng', 'Phần', 'Cố định', 'Loại', 'Gợi ý chấm', 'Số dòng'];
  const read = async (rows, h = head) => T.exporter.import_questions(as_file(await T.xlsx.write_xlsx([{ name: 'S', rows: [h, ...rows] }]), 'x.xlsx'));
  const parsed = await read([
    ['Một?', 'x', 'y', 'A', '', 'x'], ['Hai?', 'x', 'y', 'B', '', 5], ['Kể tên', '', '', 'bảy bí tích', '', '3', 'Tự luận', 'đủ ý', 4], ['Vì sao?', '', '', '', 'PHẦN TỰ LUẬN'],
  ]);
  eq(parsed.questions.map((q) => [q.kind || '', !!q.pin, q.place || 0, q.lines || 0]), [['', true, 0, 0], ['', true, 5, 0], ['essay', true, 3, 4], ['essay', false, 0, 0]]);
  eq(U.content_text(parsed.questions[2].guide), 'bảy bí tích\nđủ ý');
  eq(errors_of(parsed).flat(), []);
  const errors = errors_of(await read([['a?', 'x', 'y', 'A', '', 'hoài'], ['b?', 'x', 'y', 'A', '', '', 'Khác'], ['c?', 'x', 'y', 'A', '', '', 'Tự luận'], ['d?', 'x', 'y', 'A', '', '', '', '', '6'], ['e?', '', '', '', '', '', 'tự luận', '', 'nhiều'], ['g?', '', '', 'A']]));
  [/cột Cố định ghi "hoài"/i, /cột Loại ghi "Khác"/i, /có ghi đáp án A, B/, /chỉ dùng cho câu tự luận/, /cột Số dòng ghi "nhiều"/i, /đang trống/].forEach((re, i) => ok(re.test(errors[i].join()), `${re} - ${errors[i].join()}`));
  eq((await read([['Chỉ tự luận', 'Tự luận']], ['Câu hỏi', 'Loại'])).questions[0].kind, 'essay');
});

test('van ban: cau dien tu, moi cach ghi cho trong va dap an', () => {
  const read = (text) => T.parser.parse_text(text);
  const stems = (parsed) => parsed.questions.map((q) => [q.kind || '', U.content_text(q.stem)]);
  const one = (text) => { const p = read(text); return [p.questions[0].kind || '', U.content_text(p.questions[0].stem), errors_of(p).flat().length]; };
  // Ngoac vuong; dong cham kem dap an; phan "Điền từ"; ghi chu gop
  eq(one('Câu 1. [Điền từ] Chúa Giêsu sinh tại [ Bêlem ].'), ['fill', 'Chúa Giêsu sinh tại [ Bêlem ].', 0]);
  eq(T.blank.answers_of(content('a [ Bêlem ] b [] c [Chúa  Cha]')), ['Bêlem', '', 'Chúa Cha']);
  eq(one('Câu 1. [Điền khuyết, cố định số 2] [Đức Maria] là Mẹ Thiên Chúa.'), ['fill', '[Đức Maria] là Mẹ Thiên Chúa.', 0]);
  eq(one('Câu 1 [Điền từ]. Nhân danh ....... và ______ và …………\nĐáp án: Cha; Con; Thánh Thần.'), ['fill', 'Nhân danh [Cha] và [Con] và [Thánh Thần]', 0]);
  eq(one('Câu 1. [Điền từ vào chỗ trống] Nhân danh . . . . . và …\nĐáp án: 1. Cha 2. Con'), ['fill', 'Nhân danh [] và …', 1], 'dau … ngan canh dong cham dai khong phai cho trong, so tu khong khop');
  eq(one('Câu 1. [Điền từ] Nhân danh (1).... và (2)....\nĐáp án:\n1. Cha\n2. Con'), ['fill', 'Nhân danh (1)[Cha] và (2)[Con]', 0]);
  eq(one('Câu 1. [Điền từ] Ba nhân đức: ....., ....., .....\nĐáp án: tin, cậy, mến'), ['fill', 'Ba nhân đức: [tin], [cậy], [mến]', 0]);
  eq(one('Câu 1. [Điền từ] Chúa sinh tại ...\nĐáp án: Bêlem, xứ Giuđê'), ['fill', 'Chúa sinh tại [Bêlem, xứ Giuđê]', 0]);
  eq(one('Câu 1. [Điền từ] Chúa sinh tại ______. Amen.\nĐáp án: Bêlem'), ['fill', 'Chúa sinh tại [Bêlem]. Amen.', 0], 'dau cham cau sau gach duoi con nguyen');
  eq(one('Câu 1. [Điền từ] Chúa sinh tại ......\nĐáp án: Bêlem; Giuđê')[2], 1, 'mot cho trong ma hai tu: bao loi, khong gop lam mot');
  // Khong can ghi chu khi co dong cham dai va dap an la chu
  eq(one('Câu 1. Chúa Giêsu sinh tại ...........\nĐáp án: Bêlem'), ['fill', 'Chúa Giêsu sinh tại [Bêlem]', 0]);
  // Khong doan: thieu can cu thi van bao loi nhu cu
  eq(one('Câu 1. Chúa Giêsu sinh tại ...........')[0], '');
  eq(one('Câu 1. Theo em... vì sao?\nĐáp án: tuỳ bài')[0], '', 'dau ba cham trong cau van khong bien thanh cho trong');
  eq(one('Câu 1. Chúa sinh tại [Bêlem].')[0], '');
  eq(one('Câu 1. Chúa sinh tại ........\na) Nadarét\nb) Bêlem\nĐáp án: b')[0], '');
  // Co dap an A, B thi la trac nghiem, du nam trong phan "Điền từ" hay co ghi chu
  const choice = read('PHẦN I. ĐIỀN TỪ\nCâu 1. Chúa sinh tại ........\nA. Nadarét\n*B. Bêlem\nCâu 2. [Điền từ] Mẹ Người là ......\tA. Anna\t*B. Maria\nCâu 3. Cha nuôi là [Giuse].');
  eq(choice.questions.map((q) => [q.kind || '', q.options.length, q.correct]), [['', 2, 1], ['', 2, 1], ['fill', 0, -1]]);
  eq([errors_of(choice).flat(), choice.notes], [[], []]);
  // Phan danh so tron; cau co y nho danh so; phan tu luan co dong cham van la tu luan
  const numbered = read('PHẦN II. ĐIỀN VÀO CHỖ TRỐNG\n1. Chúa sinh tại .....\nĐáp án: Bêlem\n2. Mẹ Người là [Maria]\nCâu 3. Điền tiếp:\n1. Chúa [Cha]\n2. Chúa [Con]\nPHẦN III. TỰ LUẬN\nCâu 4. Em hứa sẽ ..........\nĐáp án: tuỳ em');
  eq(stems(numbered), [['fill', 'Chúa sinh tại [Bêlem]'], ['fill', 'Mẹ Người là [Maria]'], ['fill', 'Điền tiếp:\n1. Chúa [Cha]\n2. Chúa [Con]'], ['essay', 'Em hứa sẽ ..........']]);
  eq([errors_of(numbered).flat(), numbered.notes], [[], []]);
  const messages = (text) => { const [c] = T.parser.check_questions(read(text).questions); return [c.errors.join(' '), c.warnings.join(' ')]; };
  ok(/có 2 chỗ trống nhưng đáp án/i.test(messages('Câu 1. [Điền từ] ..... và .....\nĐáp án: Cha; Con; Thánh Thần')[0]));
  ok(/Chưa có chỗ trống/.test(messages('Câu 1. [Điền từ] Không có gì để điền.')[0]));
  ok(/Chỗ trống thứ 2 chưa ghi đáp án/.test(messages('Câu 1. [Điền từ] [Cha] và ......')[1]));
  ok(/dòng đáp án bị bỏ qua/.test(messages('Câu 1. [Điền từ] [Cha] và [Con]\nĐáp án: Cha; Con')[1]));
  ok(/số dòng kẻ chỉ dùng/i.test(messages('Câu 1. [Điền từ, 3 dòng] [Cha]')[0]));
  // Cho trong nam vat qua nhieu dinh dang, giu dinh dang cua chu xung quanh
  const mixed = T.parser.parse_paragraphs([[{ text: 'Câu 1. [Điền từ] ' }, { text: 'Chúa', bold: true }, { text: ' là [Đấng ' }, { text: 'Cứu', italic: true }, { text: ' Thế].' }]]).questions[0];
  eq(T.blank.answers_of(mixed.stem), ['Đấng Cứu Thế']);
  eq(T.blank.printed(mixed.stem, 5), [[{ text: 'Chúa', bold: true }, { text: ' là ......' }]]);
});

test('excel: cau dien tu trong cot Loai, trong phan, va cau trac nghiem co cho trong', async () => {
  const head = ['Câu hỏi', 'A', 'B', 'Đáp án đúng', 'Phần', 'Loại'];
  const parsed = await T.exporter.import_questions(as_file(await T.xlsx.write_xlsx([{ name: 'S', rows: [head,
    ['Sinh tại [Bêlem]', '', '', '', '', 'Điền từ'], ['Nhân danh ..... và .....', '', '', 'Cha; Con', '', 'điền khuyết'], ['Mẹ là ......', '', '', 'Maria', 'PHẦN ĐIỀN TỪ', ''],
    ['Cha nuôi là ........', '', '', 'Giuse', '', ''], ['Sinh tại ......', 'Nadarét', 'Bêlem', 'B', '', 'Điền từ'], ['..... và .....', '', '', 'một', '', 'Điền từ'],
  ] }]), 'x.xlsx'));
  eq(parsed.questions.map((q) => [q.kind || '', U.content_text(q.stem), q.correct]), [['fill', 'Sinh tại [Bêlem]', -1], ['fill', 'Nhân danh [Cha] và [Con]', -1], ['fill', 'Mẹ là [Maria]', -1], ['fill', 'Cha nuôi là [Giuse]', -1], ['', 'Sinh tại ......', 1], ['fill', '[] và []', -1]]);
  eq(errors_of(parsed).map((e) => e.length), [0, 0, 0, 0, 0, 1]);
});

test('giu cho dap an nhac toi dap an khac', () => {
  const keep = (...o) => T.parser.detect_keep(o.map(content));
  eq(keep('x', 'y', 'z', 'Tất cả các ý trên'), 'last');
  eq(keep('x', 'y', 'z', 'Tất cả đều đúng.'), 'last');
  eq(keep('x', 'y', 'z', 'Không có đáp án nào đúng'), 'last');
  eq(keep('x', 'y', 'Cả ba đều sai', 'z'), 'all');
  eq(keep('x', 'y', 'Cả A và B', 'z'), 'all');
  eq(keep('x', 'y', 'A, B đều đúng', 'z'), 'all');
  eq(keep('x', 'y', 'z', 'Câu A đúng'), 'all');
  eq(keep('x', 'y', 'z', 'Cả a, b, c đều đúng'), 'all');
  eq(keep('Anna và Gioakim', 'Bà Êlisabét', 'Câu Kinh Thánh', 'Ý Chúa'), 'none');
  eq(keep('Tin, cậy, mến', 'Đúng', 'Sai', 'Vitamin A'), 'none');
});

test('word: file mau doc lai du, dap an gach chan khong lot vao noi dung', async () => {
  const parsed = await T.exporter.import_questions(as_file(await T.samples.sample_questions_docx(), 'mau.docx'));
  check_sample_written(parsed);
  parsed.questions.slice(0, 12).forEach((q, i) => {
    const [section, , stem, options, answer] = T.samples.SAMPLE[i];
    eq([q.section, U.content_text(q.stem), texts(q), T.LETTERS[q.correct]], [section, stem, options, answer]);
    ok(q.options.flat(2).every((r) => Object.keys(r).join() === 'text'), 'con dinh dang trong dap an');
  });
  eq([errors_of(parsed).flat(), parsed.notes], [[], []]);
  eq([parsed.questions[5].keep, parsed.questions[6].keep], ['last', 'all']);
  eq(Object.values(parsed.groups).length, 1);
});

test('word: danh so tu dong, bang, dam ca cau, dau hieu mau thuan', async () => {
  const numbering = `<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="Câu %1."/></w:lvl><w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="upperLetter"/><w:lvlText w:val="%2."/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;
  const li = (level, text, props = '') => `<w:p><w:pPr><w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t>${text}</w:t></w:r></w:p>`;
  const cell = (inner) => `<w:tc>${inner}</w:tc>`;
  const body = li(0, 'Tự đánh số?') + li(1, 'một') + li(1, 'hai', '<w:b/>') + li(1, 'ba')
    + li(0, 'Trong bảng?') + `<w:tbl><w:tr>${cell(para('A. x'))}${cell(para('B. y', '<w:highlight w:val="yellow"/>'))}</w:tr><w:tr>${cell(para('C. z'))}${cell(para('D. t'))}</w:tr></w:tbl>`
    + li(0, 'Mâu thuẫn?') + li(1, 'p', '<w:u w:val="single"/>') + li(1, 'q', '<w:color w:val="FF0000"/>')
    + li(0, 'Màu đen không phải dấu hiệu?') + li(1, 'p', '<w:color w:val="000000"/>') + li(1, 'q');
  const zip = T.zip.read_zip(await template_of(body));
  const parsed = await T.exporter.import_questions(as_file(await T.zip.write_zip([...zip.values(), { name: 'word/numbering.xml', data: numbering }]), 'a.docx'));
  eq(parsed.questions.length, 4);
  eq(parsed.questions.map((q) => q.correct), [1, 1, -1, -1]);
  eq(texts(parsed.questions[1]), ['x', 'y', 'z', 't']);
  eq(parsed.questions[0].options[1], content('hai'), 'dam phai duoc go de khong lo dap an');
  const errors = errors_of(parsed);
  ok(/mâu thuẫn/.test(errors[2].join()));
  ok(/chưa đánh dấu/i.test(errors[3].join()));
});

test('word: cong thuc va hop chu bi chan, khong mat am tham', async () => {
  const math = '<m:oMath xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><m:r><m:t>x</m:t></m:r></m:oMath>';
  const body = `<w:p><w:r><w:t>Câu 1. Tính </w:t></w:r>${math}</w:p>${para('*A. 1')}${para('B. 2')}`;
  const parsed = await T.exporter.import_questions(as_file(await template_of(body), 'a.docx'));
  ok(/công thức toán chưa đọc được/.test(errors_of(parsed)[0].join()));
  await throws(() => make_run(make_set(parsed.questions)), /Còn 1 câu cần sửa/);
});

// ---------------------------------------------------------------- Tron de
test('tron: lap lai duoc, doi hat giong thi doi', () => {
  const q = make_questions(40);
  const sign = (exams) => exams.map((e) => e.items.map((i) => i.question.id + i.order.join('')).join());
  const a = sign(T.mixer.mix_exams(q, base_config));
  eq(a, sign(T.mixer.mix_exams(q, base_config)));
  ok(a.join() !== sign(T.mixer.mix_exams(q, { ...base_config, seed: 'KHAC' })).join());
  eq(new Set(a).size, 4);
  const more = sign(T.mixer.mix_exams(q, { ...base_config, codes: ['101', '102', '103', '104', '105'] }));
  eq(more.slice(0, 4), a, 'them ma khong lam doi cac ma truoc');
});

test('tron: ket qua chuan co dinh (phat hien thuat toan bi doi ngoai y muon)', () => {
  const [exam] = T.mixer.mix_exams(make_questions(6), { ...base_config, codes: ['101'] });
  const order = exam.items.map((i) => `${i.question.id.slice(1)}${i.order.join('')}`).join(' ');
  const r = T.mixer.make_random('abc');
  const numbers = [r.below(1000), r.below(1000), r.below(1000)].join(' ');
  eq([numbers, order], GOLDEN);
});

test('tron: 300 bo ngau nhien, moi rang buoc deu giu', () => {
  const random = T.mixer.make_random('kiem-thu');
  for (let round = 0; round < 300; round++) {
    const n = 3 + random.below(40);
    const questions = Array.from({ length: n }, (_, i) => {
      const count = 2 + random.below(5);
      const section = ['', 'I', 'II'][random.below(3)];
      return {
        id: `q${i}`, section, group: random.below(4) === 0 ? `g${section}${random.below(3)}` : '', stem: content(`h${i}`),
        options: Array.from({ length: count }, (_, k) => content(`${i}-${k}`)), correct: random.below(count), keep: ['none', 'none', 'none', 'last', 'all'][random.below(5)],
      };
    });
    const codes = Array.from({ length: 1 + random.below(4) }, (_, i) => String(100 + i));
    const config = { ...base_config, seed: `s${round}`, codes, same_questions: random.below(2) === 0 };
    let exams;
    try { exams = T.mixer.mix_exams(questions, config); }
    catch (e) { ok(e instanceof T.UserError && /Chỉ tạo được/.test(e.message), e.message); continue; }
    for (const exam of exams) {
      ok(exam.items.length === n && new Set(exam.items.map((i) => i.question.id)).size === n, 'mat hoac lap cau');
      const original = new Map(questions.map((q) => [q.id, q]));
      exam.items.forEach((item, pos) => {
        const q = original.get(item.question.id);
        ok(U.content_text(q.options[item.order[item.answer]]) === U.content_text(q.options[q.correct]), 'sai dap an');
        const prev = pos && exam.items[pos - 1].question;
        if (q.group) {
          const members = questions.filter((x) => x.group === q.group && x.section === q.section).map((x) => x.id);
          const at = members.indexOf(q.id);
          ok(at === 0 || prev.id === members[at - 1], 'nhom bi tach hoac dao thu tu');
        }
        if (prev && prev.section !== q.section) { ok(!exam.items.slice(pos).some((x) => x.question.section === prev.section), 'cau nhay phan'); }
      });
    }
  }
});

test('tron: rut dung so cau, khong xe nhom, bao loi khi khong ghep duoc', async () => {
  const q = make_questions(20, (i) => ({ section: i < 12 ? 'I' : 'II', group: i < 6 ? (i < 3 ? 'g1' : 'g2') : '' }));
  for (let k = 0; k < 60; k++) {
    const [a, b] = T.mixer.mix_exams(q, { ...base_config, seed: `k${k}`, codes: ['1', '2'], counts: { I: 7, II: 4 }, same_questions: k % 2 === 0 });
    for (const e of [a, b]) {
      eq([e.items.filter((i) => i.question.section === 'I').length, e.items.length], [7, 11]);
      for (const g of ['g1', 'g2']) { ok([0, 3].includes(e.items.filter((i) => i.question.group === g).length), 'xe nhom'); }
    }
    const ids = (e) => e.items.map((i) => i.question.id).sort().join();
    if (k % 2 === 0) { eq(ids(a), ids(b), 'chung tap cau'); }
  }
  const pairs = make_questions(6, (i) => ({ group: `g${Math.floor(i / 2)}` }));
  await throws(() => T.mixer.mix_exams(pairs, { ...base_config, counts: { '': 3 } }), /trọn nhóm/);
  await throws(() => T.mixer.mix_exams(pairs, { ...base_config, counts: { '': 9 } }), /chỉ có 6 câu/);
  await throws(() => T.mixer.mix_exams(pairs, { ...base_config, counts: { '': 0 } }), /đang là 0/);
  await throws(() => T.mixer.mix_exams(q, { ...base_config, codes: ['101', '101'] }), /bị lặp/);
  await throws(() => T.mixer.mix_exams(q, { ...base_config, codes: ['a/b'] }), /chỉ được gồm/);
  await throws(() => T.mixer.mix_exams(make_questions(2), { ...base_config, shuffle_options: false }), /Chỉ tạo được 2 mã đề/);
});

test('tron: 650 bo co cau co dinh, co dinh theo so, nhom, dien tu, tu luan', () => {
  const random = T.mixer.make_random('co-dinh');
  let made = 0, placed = 0;
  const reasons = {};
  for (let round = 0; round < 650; round++) {
    const n = 6 + random.below(30);
    const questions = Array.from({ length: n }, (_, i) => {
      const section = ['', 'I'][random.below(2)];
      const base = { id: `q${i}`, section, group: random.below(4) === 0 ? `g${section}${random.below(3)}` : '' };
      const pin = random.below(8) === 0 ? { pin: true } : random.below(10) === 0 ? { pin: true, place: 1 + random.below(n) } : {};
      const kind = random.below(6);
      return kind < 2 ? [essay, fill][kind](base.id, { ...base, ...pin }) : { ...make_questions(1)[0], ...base, ...pin, stem: content(`h${i}`), correct: random.below(4) };
    });
    const sections = T.mixer.split_sections(questions);
    const counts = {};
    for (const s of sections) { if (random.below(2)) { counts[s.key] = Math.min(s.total, s.pinned + random.below(s.total - s.pinned + 1)); } }
    const config = { ...base_config, seed: `c${round}`, codes: ['1', '2', '3'], counts, same_questions: random.below(2) === 0, shuffle_questions: random.below(5) > 0 };
    let exams;
    try { exams = T.mixer.mix_exams(questions, config); }
    catch (e) {
      const kind = [/trong đề là từ câu/, /cùng cố định ở số/, /không liền nhau/, /chỗ trống quanh/, /trọn nhóm/, /đang là 0/, /Chỉ tạo được/].find((re) => re.test(e.message));
      ok(e instanceof T.UserError && kind, e.message);
      reasons[kind] = (reasons[kind] || 0) + 1;
      continue;
    }
    made++;
    for (const { items } of exams) {
      const ids = items.map((i) => i.question.id);
      ok(new Set(ids).size === ids.length, 'lap cau');
      for (const q of questions) {
        if (q.pin) { ok(ids.includes(q.id), 'thieu cau co dinh'); }
        if (q.place) { placed++; ok(ids[q.place - 1] === q.id, `cau co dinh so ${q.place} sai cho`); }
      }
      const kinds = items.map((i) => ({ essay: 'L', fill: 'D' })[i.question.kind] || 'T').join('');
      ok(/^T*D*L*$/.test(kinds), `thu tu trac nghiem, dien tu, tu luan: ${kinds}`);
      items.forEach((item, at) => {
        const { group, section, kind } = item.question;
        if (item.question.kind) { eq([item.order, item.answer], [[], -1]); } else { ok(item.order[item.answer] === item.question.correct, 'sai dap an'); }
        if (!group) { return; }
        const members = questions.filter((x) => x.group === group && x.section === section && x.kind === kind).map((x) => x.id);
        const k = members.indexOf(item.question.id);
        eq(ids.slice(at - k, at - k + members.length), members, 'nhom bi tach');
      });
      if (!config.shuffle_questions && !questions.some((q) => q.place)) { for (const s of sections) { const order = items.filter((i) => s.units.some((u) => u.questions.includes(i.question))).map((i) => s.units.flatMap((u) => u.questions).indexOf(i.question)); ok(order.every((v, i) => !i || v > order[i - 1]), 'khong dao cau thi giu thu tu goc'); } }
    }
  }
  ok(made > 150 && placed > 100, `qua it bo tron duoc: ${made}, ${placed}`);
});

test('tron: lay 30 trong 100 cau, 5 cau co dinh va 2 cau giu so; phan con lai rut deu', () => {
  const q = make_questions(100, (i) => (i < 5 ? { pin: true } : i === 50 ? { pin: true, place: 1 } : i === 51 ? { pin: true, place: 30 } : {}));
  const hits = new Map(), at = new Map();
  const rounds = 1500;
  for (let k = 0; k < rounds; k++) {
    const [{ items }] = T.mixer.mix_exams(q, { ...base_config, seed: `r${k}`, codes: ['1'], counts: { '': 30 } });
    eq([items.length, items[0].question.id, items[29].question.id], [30, 'q50', 'q51']);
    items.forEach((i, pos) => { hits.set(i.question.id, (hits.get(i.question.id) || 0) + 1); if (i.question.id === 'q0') { at.set(pos, (at.get(pos) || 0) + 1); } });
  }
  for (const id of ['q0', 'q1', 'q2', 'q3', 'q4', 'q50', 'q51']) { eq(hits.get(id), rounds); }
  const rest = q.filter((x) => !x.pin).map((x) => (hits.get(x.id) || 0) / rounds);
  ok(rest.length === 93 && rest.every((v) => Math.abs(v - 23 / 93) < 0.06), `tan suat rut ${Math.min(...rest)} - ${Math.max(...rest)}`);
  ok(at.size === 28 && [...at.values()].every((v) => Math.abs(v / rounds - 1 / 28) < 0.025), 'cau chi co dinh co mat thi vi tri van dao deu');
  const [a, b] = T.mixer.mix_exams(q, { ...base_config, counts: { '': 30 }, same_questions: false });
  ok(a.items.filter((i) => b.items.some((j) => j.question === i.question)).length < 30, 'moi ma rut rieng');
});

test('tron: nhom lot dung cho trong quanh cau co dinh, bao loi ro khi khong the', async () => {
  // Cho trong 3 | cau so 4 | cho trong 5 | cau so 10 | cho trong 2: chi co mot cach dat ba nhom 5, 3, 2
  const sizes = [['a', 5], ['b', 3], ['c', 2]];
  const q = [...sizes.flatMap(([g, n]) => make_questions(n, (i) => ({ id: `${g}${i}`, group: g }))), { ...make_questions(1)[0], id: 'x', pin: true, place: 4 }, { ...make_questions(1)[0], id: 'y', pin: true, place: 10 }];
  for (let k = 0; k < 40; k++) { for (const e of T.mixer.mix_exams(q, { ...base_config, seed: `n${k}` })) { eq(e.items.map((i) => i.question.id).join(' '), 'b0 b1 b2 x a0 a1 a2 a3 a4 y c0 c1'); } }
  const mix = (list, counts) => T.mixer.mix_exams(list, { ...base_config, counts });
  await throws(() => mix([...make_questions(4, (i) => ({ group: 'g', id: `g${i}` })), { ...make_questions(1)[0], id: 'x', pin: true, place: 3 }]), /chỗ trống quanh những câu cố định/);
  await throws(() => mix(make_questions(10, (i) => (i < 4 ? { pin: true } : {})), { '': 3 }), /có 4 câu cố định nhưng đề chỉ lấy 3 câu/);
  await throws(() => mix(make_questions(10, (i) => (i === 0 ? { pin: true, place: 9 } : {})), { '': 5 }), /cố định ở số 9, nhưng phần câu này trong đề là từ câu 1 đến câu 5/);
  await throws(() => mix(make_questions(10, (i) => ({ section: i < 5 ? 'I' : 'II', ...(i === 7 ? { pin: true, place: 2 } : {}) }))), /phần "II" trong đề là từ câu 6 đến câu 10/);
  await throws(() => mix(make_questions(6, (i) => (i < 2 ? { group: 'g', pin: true, place: i ? 5 : 1 } : {}))), /không liền nhau/);
  const [exam] = mix(make_questions(10, (i) => (i === 0 ? { pin: true, place: 2 } : {})));
  const config = { ...base_config, codes: ['101'] };
  const moved = { ...exam, items: [exam.items[1], exam.items[0], ...exam.items.slice(2)] };
  await throws(() => T.mixer.verify_mix(make_questions(10, (i) => (i === 0 ? { pin: true, place: 2 } : {})), [moved], config), /câu cố định số 2 nằm ở số 1/);
});

test('tron: dap an dung chia deu, it trung giua cac ma, khong lech vi tri', () => {
  const exams = T.mixer.mix_exams(make_questions(40), { ...base_config, codes: Array.from({ length: 24 }, (_, i) => String(101 + i)) });
  for (const e of exams) { eq(T.mixer.answer_counts(e), [10, 10, 10, 10]); }
  ok(Math.max(...exams.map((e) => e.overlap)) <= 3, `trung nhieu nhat ${Math.max(...exams.map((e) => e.overlap))}`);
  // Moi dap an goc phai roi vao moi vi tri voi tan suat gan 1/4; moi cau roi vao moi so thu tu gan deu
  const q = make_questions(8);
  const place = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  const first = new Array(8).fill(0);
  const rounds = 4000;
  for (let k = 0; k < rounds; k++) {
    const [e] = T.mixer.mix_exams(q, { ...base_config, seed: `u${k}`, codes: ['1'] });
    const item = e.items.find((i) => i.question.id === 'q0');
    item.order.forEach((from, to) => place[from][to]++);
    first[Number(e.items[0].question.id.slice(1))]++;
  }
  ok(place.flat().every((v) => Math.abs(v / rounds - 0.25) < 0.035), JSON.stringify(place));
  ok(first.every((v) => Math.abs(v / rounds - 0.125) < 0.025), JSON.stringify(first));
});

test('tron: 100 ma x 100 cau duoi 3 giay', () => {
  const start = performance.now();
  const exams = T.mixer.mix_exams(make_questions(100), { ...base_config, codes: Array.from({ length: 100 }, (_, i) => String(1001 + i)) });
  const ms = performance.now() - start;
  eq(exams.length, 100);
  ok(ms < 3000, `${Math.round(ms)} ms`);
});

// ---------------------------------------------------------------- Phoi
test('phoi: quet o, nhan loi thuong gap', async () => {
  const scan = await T.template.scan_template(await T.samples.sample_template_docx());
  eq(scan.fields.map((f) => f.key), ['giao_xu', 'xu_doan', 'ten_ky_thi', 'lop', 'nien_hoc', 'thoi_gian_lam_bai']);
  eq([scan.errors, scan.warnings, scan.auto.sort()], [[], [], ['cau_hoi', 'ma_de', 'so_cau']]);
  const check = async (body, parts) => T.template.scan_template(await template_of(body, parts));
  ok(/chưa có ô \{\{Câu hỏi\}\}/.test((await check(para('abc'))).errors.join()));
  ok(/Mã đề/.test((await check(para('{{cau_hoi}}'))).warnings.join()));
  ok(/đứng một mình/.test((await check(para('Đề: {{cau_hoi}}'))).errors.join()));
  ok(/thân bài/.test((await check(para('x'), { footer: para('{{cau_hoi}}') })).errors.join()));
  ok(/thiếu dấu ngoặc/.test((await check(para('{{cau_hoi}}') + para('Lớp {{lop'))).errors.join()));
  await throws(() => T.template.scan_template(new Uint8Array(50)), /không phải định dạng/);
});

test('phoi: o bi Word cat thanh nhieu run, nhieu o mot dong, xuong dong, ky tu dac biet', async () => {
  const split = '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Kỳ: {</w:t></w:r><w:proofErr w:type="spellStart"/><w:r><w:t>{ten_</w:t></w:r><w:r><w:t>ky_thi}</w:t></w:r><w:r><w:t>} - mã {{ma_de}}, lớp {{lop}}.</w:t></w:r></w:p>';
  const bytes = await template_of(split + para('{{Ghi chú}}!') + para('{{cau_hoi}}'));
  const { run, exams } = await make_run(make_set(make_questions(4)), { codes: ['A1'] }, bytes, { ten_ky_thi: 'Thi <HK1> & "thử" {{lop}}', lop: '$& 6A', ghi_chu: 'dòng 1\ndòng 2' });
  const out = await T.exporter.build_exam(run, exams[0], await T.exporter.open_run_template(run)).catch((e) => e);
  ok(out instanceof Error && /còn ô chưa điền/.test(out.message), 'gia tri chua {{...}} phai bi phat hien');
  run.values.ten_ky_thi = 'Thi <HK1> & "thử"';
  const good = await T.exporter.build_exam(run, exams[0], await T.exporter.open_run_template(run));
  const lines = (await T.docx_reader.read_docx(good)).paragraphs.map((p) => p.map((r) => r.text).join(''));
  eq(lines.slice(0, 2), ['Kỳ: Thi <HK1> & "thử" - mã A1, lớp $& 6A.', 'dòng 1\ndòng 2!']);
});

test('phoi: phieu tra loi, bang dap an, trong o bang, ngat section', async () => {
  const table = `<w:tbl><w:tblPr/><w:tr><w:tc><w:tcPr><w:tcW w:w="5000" w:type="dxa"/></w:tcPr>${para('{{Câu hỏi}}')}</w:tc><w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>${para('{{Bảng đáp án}}')}</w:tc></w:tr></w:tbl>`;
  const bytes = await template_of(`${table}${para('{{Phiếu trả lời}}', '', '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:left="1000" w:right="1000" w:top="1000" w:bottom="1000" w:gutter="0"/></w:sectPr>')}${para('{{ma_de}}')}`);
  const { run, exams } = await make_run(make_set(make_questions(13)), { codes: ['7'] }, bytes);
  const out = await T.exporter.build_exam(run, exams[0], await T.exporter.open_run_template(run));
  const doc = U.parse_xml(await part_text(out, 'word/document.xml'), 'x');
  const cells = Array.from(doc.getElementsByTagName('w:tc'));
  ok(cells.every((c) => c.lastElementChild.localName === 'p'), 'o bang phai ket thuc bang doan');
  eq(doc.getElementsByTagName('w:sectPr').length, 2, 'giu ngat section');
  const letters = cells.map((c) => c.textContent).filter((t) => /^[A-D]$/.test(t));
  eq(letters.length, 13);
  eq(letters.join(''), exams[0].items.map((i) => T.LETTERS[i.answer]).join(''));
  eq(cells.filter((c) => c.textContent === 'Trả lời').length, 2);
});

test('xuat: dap an tu dong 4 / 2 / 1 cot theo do dai', async () => {
  const q = (id, options) => ({ id, section: '', group: '', stem: content(id), options: options.map(content), correct: 0, keep: 'none' });
  const long = 'một đáp án rất dài chiếm gần hết chiều ngang của trang giấy A4 khổ đứng thông thường';
  const set = make_set([q('ngan', ['5', '6', '7', '8']), q('vua', ['Bí tích Rửa Tội là đầu tiên', 'Bí tích Thêm Sức', 'Bí tích Thánh Thể', 'Bí tích Hòa Giải']), q('dai', [long, 'x', 'y', 'z']), q('hai', ['Đúng', 'Sai'])]);
  const { run, exams } = await make_run(set, { codes: ['1'], shuffle_questions: false });
  const out = await T.exporter.build_exam(run, exams[0], await T.exporter.open_run_template(run));
  const lines = (await T.docx_reader.read_docx(out)).paragraphs.map((p) => p.map((r) => r.text).join(''));
  const rows = (from, to) => lines.slice(lines.findIndex((l) => l.startsWith(from)) + 1, to ? lines.findIndex((l) => l.startsWith(to)) : -1).filter((l) => /^[A-H]\./.test(l)).length;
  eq([rows('Câu 1', 'Câu 2'), rows('Câu 2', 'Câu 3'), rows('Câu 3', 'Câu 4'), rows('Câu 4', '--- HẾT')], [1, 2, 4, 1]);
});

test('xuat: cau tu luan nam cuoi, dong ke, phieu tra loi va bang dap an chi gom trac nghiem', async () => {
  const set = make_set([essay('L1', { lines: 5, pin: true }), ...make_questions(6), essay('L2'), essay('L3')]);
  const body = para('{{so_cau}}/{{Số câu trắc nghiệm}}/{{Số câu tự luận}} {{ma_de}}') + para('{{cau_hoi}}') + para('{{Phiếu trả lời}}') + para('{{Bảng đáp án}}');
  const key = T.mixer.split_sections(set.questions)[1].key;
  const { run, exams } = await make_run(set, { codes: ['101', '102'], counts: { [key]: 2 } }, await template_of(body));
  eq(T.mixer.describe_size(exams[0]), '8 câu (6 trắc nghiệm, 2 tự luận)');
  eq(T.mixer.answer_counts(exams[0]).reduce((a, b) => a + b), 6);
  const out = await T.exporter.build_exam(run, exams[0], await T.exporter.open_run_template(run));
  const xml = await part_text(out, 'word/document.xml');
  const doc = U.parse_xml(xml, 'x');
  const lines = Array.from(doc.getElementsByTagName('w:p')).map((p) => p.textContent);
  eq(lines[0], '8/6/2 101');
  ok(lines.findIndex((l) => l.startsWith('Câu 7.')) > lines.findIndex((l) => l === 'TỰ LUẬN') && lines.includes('TỰ LUẬN'));
  ok(lines.filter((l) => /Luận/.test(l)).length === 2 && lines.some((l) => /Luận L1/.test(l)), 'cau tu luan co dinh phai co');
  eq((xml.match(/<w:pBdr>/g) || []).length, 5, 'so dong ke');
  ok(!xml.includes('ý L1'), 'goi y cham khong duoc in ra de');
  const cells = Array.from(doc.getElementsByTagName('w:tc')).map((c) => c.textContent);
  eq([cells.filter((c) => /^\d+$/.test(c)).length, cells.filter((c) => /^[A-D]$/.test(c)).join('')], [12, exams[0].items.slice(0, 6).map((i) => T.LETTERS[i.answer]).join('')]);
  const sheets = await T.xlsx.read_xlsx(await T.exporter.build_answer_key(run, exams));
  const plain = (sheet) => sheet.rows.map((r) => r.cells.map((c) => (c ? c.runs.map((x) => x.text).join('') : '')));
  eq(sheets.map((x) => sheets.length && plain(x).length), [7, 5, 9, 10, plain(sheets[4]).length]);
  eq(plain(sheets[1]).slice(1).map((r) => [r[0], r[1]]), [['101', '7'], ['101', '8'], ['102', '7'], ['102', '8']]);
  ok(plain(sheets[1]).slice(1).every((r) => r[3] === `ý ${r[2].match(/L\d/)[0]}`), 'goi y dung cau');

  const only = await make_run(make_set([essay('L1'), essay('L2'), essay('L3')]), { codes: ['1', '2'] }, await template_of(body));
  const alone = await part_text(await T.exporter.build_exam(only.run, only.exams[0], await T.exporter.open_run_template(only.run)), 'word/document.xml');
  ok(!alone.includes('<w:tbl>') && !alone.includes('TỰ LUẬN'), 'de chi co tu luan: khong co phieu tra loi');
  eq((await T.xlsx.read_xlsx(await T.exporter.build_answer_key(only.run, only.exams))).length, 4);

  const saved = structuredClone(run);
  eq(T.exporter.run_exams(saved).map((e) => e.sections.map((x) => x.kind)), [['choice', 'essay'], ['choice', 'essay']]);
});

test('xuat: cau dien tu in dong cham, khong lo dap an, dap an nam o sheet rieng', async () => {
  const long = 'một cụm từ dài hơn mười sáu chữ';
  const set = make_set([essay('L1'), fill('D1', { stem: [...content('Nhân danh [Cha] và [Con][Thánh Thần].'), ...content('Ý hai: [Amen]')] }), fill('D2', { stem: [[{ text: 'Đậm ', bold: true }, { text: `[${long}] hết` }]] }), ...make_questions(6)]);
  const body = para('{{Số câu}}/{{Số câu trắc nghiệm}}/{{Số câu điền từ}}/{{Số câu tự luận}} {{Mã đề}}') + para('{{Câu hỏi}}') + para('{{Bảng đáp án}}');
  const { run, exams } = await make_run(set, { codes: ['101', '102'] }, await template_of(body));
  eq(T.mixer.describe_size(exams[0]), '9 câu (6 trắc nghiệm, 2 điền từ, 1 tự luận)');
  const template = await T.exporter.open_run_template(run), out = await T.exporter.build_exam(run, exams[0], template);
  const xml = await part_text(out, 'word/document.xml'), doc = U.parse_xml(xml, 'x');
  const lines = Array.from(doc.getElementsByTagName('w:p')).map((p) => p.textContent);
  eq(lines[0], '9/6/2/1 101');
  const at = (text) => lines.findIndex((l) => l === text);
  ok(at('ĐIỀN TỪ') > 0 && at('TỰ LUẬN') > at('ĐIỀN TỪ'), 'hai phan co tieu de rieng, dien tu truoc tu luan');
  const dots = (n) => '.'.repeat(n);
  ok(lines.some((l) => l.endsWith(`Nhân danh ${dots(62)} và ${dots(62)} ${dots(63)}`)) && lines.includes(`Ý hai: ${dots(62)}`), 'moi cho trong mot dong cham dai bang nhau');
  ok(lines.some((l) => l.endsWith(`Đậm ${dots(100)} hết`)), 'dap an dai thi dong cham dai hon');
  ok(!/Cha|Thánh Thần|Amen|cụm từ dài|[[\]]/.test(lines.join('')), 'khong lo dap an');
  eq((xml.match(/w:line="360"/g) || []).length, 3, 'gian dong cho viet tay');
  const sheets = await T.xlsx.read_xlsx(await T.exporter.build_answer_key(run, exams));
  const plain = (sheet) => sheet.rows.map((r) => r.cells.map((c) => (c ? c.runs.map((x) => x.text).join('') : '')));
  eq(plain(sheets[1])[0], ['Mã đề', 'Câu', 'Câu hỏi', 'Từ cần điền']);
  eq(plain(sheets[1]).slice(1).map((r) => [r[0], r[1]]), [['101', '7'], ['101', '8'], ['102', '7'], ['102', '8']]);
  eq(new Set(plain(sheets[1]).slice(1).map((r) => r[3])), new Set(['1. Cha; 2. Con; 3. Thánh Thần; 4. Amen', long]));
  eq(plain(sheets[2])[0][3], 'Gợi ý chấm');
  eq(plain(sheets[4]).slice(1, 4).map((r) => r[3]), ['ý L1', '1. Cha; 2. Con; 3. Thánh Thần; 4. Amen', long]);
  // Doc nguoc bat duoc file con sot dap an hoac thieu cho trong
  const tamper = async (change) => T.zip.write_zip(await Promise.all([...T.zip.read_zip(out)].map(async ([name, e]) => ({ name, data: name === 'word/document.xml' ? change(xml) : await T.zip.read_entry(e) }))));
  await throws(async () => T.template.verify_exam(await tamper((x) => x.replace(dots(100), `[${long}]`)), exams[0], run.set, true), /khác bản gốc/);
  const real = T.blank.printed;
  try { T.blank.printed = (c) => c; await throws(async () => T.exporter.build_exam(run, exams[0], template), /sai chỗ trống/); } finally { T.blank.printed = real; }

  const only = await make_run(make_set([fill('D1'), fill('D2'), fill('D3')]), { codes: ['1', '2'] }, await template_of(body));
  eq(T.mixer.describe_size(only.exams[0]), '3 câu điền từ');
  ok(!(await part_text(await T.exporter.build_exam(only.run, only.exams[0], await T.exporter.open_run_template(only.run)), 'word/document.xml')).includes('ĐIỀN TỪ'), 'de chi co dien tu: khong can tieu de phan');
  eq(T.exporter.sheet_problem_of([fill(1), essay(2)], {}).slice(0, 27), 'Đề không có câu trắc nghiệm');
  const shared = make_set([fill('D1', { section: 'II' }), essay('L1', { section: 'II' }), ...make_questions(2, () => ({ section: 'II' }))]);
  const parts = T.mixer.split_sections(shared.questions);
  eq(parts.map((s) => T.mixer.section_title(s, parts)), ['II', 'II (điền từ)', 'II (tự luận)']);
});

test('luu tru: sao luu va khoi phuc giu cau co dinh, dien tu, tu luan; dot tron cu khong co truong moi van mo duoc', async () => {
  const set = { id: 's1', updated_at: 'x', ...make_set([essay('L1', { lines: 5, pin: true, place: 5 }), fill('D1', { pin: true }), ...make_questions(3, (i) => (i === 1 ? { pin: true } : {}))]) };
  const { run } = await make_run(set, { codes: ['1'] });
  await T.store.put('sets', set);
  await T.store.put('runs', run);
  const text = await T.store.export_backup();
  await T.store.remove('sets', 's1');
  await T.store.remove('runs', run.id);
  await T.store.import_backup(text);
  const [back] = await T.store.all('sets');
  eq(back.questions.map((q) => [q.kind || '', !!q.pin, q.place || 0, q.lines || 0, U.content_text(q.guide)]), set.questions.map((q) => [q.kind || '', !!q.pin, q.place || 0, q.lines || 0, U.content_text(q.guide)]));
  eq(U.content_text(back.questions[1].stem), 'Điền D1 là [từ D1].');
  eq((await T.store.all('runs'))[0].layout, run.layout);
  const old = (await make_run(make_set(make_questions(8, (i) => ({ section: i < 4 ? 'I' : 'II' }))))).run;
  for (const e of old.layout) { for (const s of e.sections) { delete s.kind; } }
  eq(T.exporter.run_exams(old).length, 4);
});

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
test('xuat: anh, dinh dang, chi so tren; doc nguoc khop', async () => {
  const set = make_set([{
    id: 'q', section: '', group: '', correct: 1, keep: 'none',
    stem: [[{ text: 'Xem hình ' }, { image: 'i1', width: 300, height: 200 }], [{ text: 'Chữ ' }, { text: 'nghiêng', italic: true }, { text: ' x' }, { text: '2', sup: true }]],
    options: [content('a'), [[{ image: 'i1', width: 40, height: 40 }]], content('<b>&amp;')],
  }], { images: { i1: { mime: 'image/png', data: PNG }, thua: { mime: 'image/png', data: PNG } } });
  const { run, exams } = await make_run(set, { codes: ['1'] });
  eq(Object.keys(run.set.images), ['i1'], 'bo anh khong dung');
  const out = await T.exporter.build_exam(run, exams[0], await T.exporter.open_run_template(run));
  const zip = T.zip.read_zip(out);
  eq([...zip.keys()].filter((n) => n.includes('media')), ['word/media/tron_de_1.png']);
  ok(/Extension="png"/.test(await part_text(out, '[Content_Types].xml')));
  const back = await T.docx_reader.read_docx(out);
  ok(Object.values(back.images)[0].data === PNG, 'anh bi doi');
  const runs = back.paragraphs.flat();
  ok(runs.some((r) => r.text === 'nghiêng' && r.italic) && runs.some((r) => r.text === '2' && r.sup));
});

test('xuat: doc nguoc bat duoc file sai', async () => {
  const { run, exams } = await make_run(make_set(make_questions(5)), { codes: ['1'] });
  const out = await T.exporter.build_exam(run, exams[0], await T.exporter.open_run_template(run));
  const tamper = async (fn) => { const xml = await part_text(out, 'word/document.xml'); const next = fn(xml); ok(next !== xml, 'khong sua duoc'); return T.zip.write_zip([...T.zip.read_zip(out).values()].map((e) => (e.name === 'word/document.xml' ? { name: e.name, data: next } : e))); };
  const id = exams[0].items[2].question.id.slice(1);
  await throws(async () => T.template.verify_exam(await tamper((x) => x.replace(`>a${id}<`, `>b${id}<`)), exams[0], run.set, true), /câu 3 khác bản gốc/);
  await throws(async () => T.template.verify_exam(await tamper((x) => x.replace(/_td_c5_/g, '_x_')), exams[0], run.set, true), /có 4 câu, cần 5 câu/);
  const swapped = { ...exams[0], items: exams[0].items.map((i, k) => (k === 1 ? { ...i, answer: (i.answer + 1) % 4 } : i)) };
  await throws(() => T.template.verify_exam(out, swapped, run.set, true), /câu 2 sai đáp án đúng/);
});

test('xuat: ZIP tu bo mau, bang dap an khop voi chu trong tung de', async () => {
  const parsed = await T.exporter.import_questions(as_file(await T.samples.sample_questions_docx(), 'mau.docx'));
  const { run, exams } = await make_run(make_set(parsed.questions, { groups: parsed.groups }));
  const zip = T.zip.read_zip((await T.exporter.build_zip(run, exams)).bytes);
  eq([...zip.keys()], ['De_101.docx', 'De_102.docx', 'De_103.docx', 'De_104.docx', 'Dap_an.xlsx']);
  const key = (await T.xlsx.read_xlsx(await T.zip.read_entry(zip.get('Dap_an.xlsx'))))[0].rows.map((r) => r.cells.map((c) => (c ? c.runs.map((x) => x.text).join('') : '')));
  const truth = new Map(T.samples.SAMPLE.map(([, , stem, options, answer]) => [stem, options[T.LETTERS.indexOf(answer)]]));
  for (let c = 1; c < key[0].length; c++) {
    // Doc de bang chinh bo tach cau hoi, tra dap an dung theo noi dung cau trong bo mau goc
    const exam = T.parser.parse_paragraphs((await T.docx_reader.read_docx(await T.zip.read_entry(zip.get(`De_${key[0][c].replace('Mã ', '')}.docx`)))).paragraphs);
    eq([exam.questions.length, exam.questions.filter(T.mixer.is_fill).length, exam.questions.filter(T.mixer.is_essay).length], [16, 2, 2]);
    exam.questions.slice(0, 12).forEach((q, i) => {
      const lines = U.content_text(q.stem).split('\n');
      eq(texts(q)[T.LETTERS.indexOf(key[i + 1][c])].split('\n')[0], truth.get(lines[0]), `ma ${key[0][c]} cau ${i + 1}`);
    });
  }
});

test('dot tron: tai lai ra dung de cu', async () => {
  const { run, exams } = await make_run(make_set(make_questions(15)));
  const saved = structuredClone(run);
  const text = async (r, e) => part_text(await T.exporter.build_exam(r, e, await T.exporter.open_run_template(r)), 'word/document.xml');
  eq(await text(saved, T.exporter.run_exams(saved)[2]), await text(run, exams[2]));
  saved.layout[0].sections[0].units[0].items[0].answer ^= 1;
  await throws(() => T.exporter.run_exams(saved), /sai đáp án đúng/);
});

// ---------------------------------------------------------------- Phieu to, trang cham

const P = globalThis.PhotoSimulator;
const png_canvas = async (bytes) => { const img = await createImageBitmap(new Blob([bytes], { type: 'image/png' })), c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }); c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0); return c; };

test('phieu to: bo cuc khong chong nhau, khong ra khoi khung, moi so cau va so dap an', () => {
  for (let options = 1; options <= T.MAX_OPTIONS; options++) {
    const { max_count } = T.bubble.sheet_layout(1, options);
    ok(max_count >= 50, `${options} dap an: chua duoc ${max_count} cau`);
    for (const count of [1, 7, 20, 40, max_count]) {
      const l = T.bubble.sheet_layout(count, options), spots = [];
      for (let q = 0; q < count; q++) { for (let k = 0; k < options; k++) { spots.push(l.bubble(q, k)); } }
      for (const row of [0, 1]) { for (let d = 0; d < 10; d++) { spots.push(l.digit(row, d)); } }
      ok(spots.every(([x, y]) => x > 6 && x < T.bubble.WIDTH - 5 && y > 15 && y < l.height - 7), `${count} cau, ${options} dap an: nam trong khung`);
      const sorted = spots.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
      ok(sorted.every((p, i) => sorted.slice(i + 1, i + 60).every((s) => Math.hypot(p[0] - s[0], p[1] - s[1]) >= 6.5)), `${count} cau, ${options} dap an: cac o cach nhau`);
      ok(l.height + 2 * T.bubble.PAD <= 235, 'vua mot trang A4');
    }
  }
  eq([T.bubble.sheet_problem(0, 4) !== '', T.bubble.sheet_problem(40, 4), T.bubble.sheet_problem(101, 4)], [true, '', 'Phiếu tô chỉ chứa được 100 câu loại 4 đáp án, đề này có 101 câu.']);
});

test('dap an trong lien ket: goi roi mo ra dung y nguyen, hong mot ky tu la tu choi', async () => {
  const random = P.make_random(77);
  for (let i = 0; i < 60; i++) {
    const key = P.make_key(random, { count: 1 + random.int(50), options: 1 + random.int(T.MAX_OPTIONS), codes: 1 + random.int(100), name: i % 2 ? 'Kỳ thi đặc biệt 😀 '.repeat(12) : 'Giáo lý', essays: random.int(4), fills: random.int(4) });
    const text = T.bubble.pack_key(key), back = T.bubble.unpack_key(text);
    ok(/^[A-Za-z0-9_-]+$/.test(text), 'chi gom ky tu an toan trong dia chi');
    eq([back.codes, back.answers, back.options, back.essays, back.fills, back.tag], [key.codes, key.answers, key.options, key.essays, key.fills, key.tag]);
    eq(U.base64_to_bytes(text.slice(0, 4).replace(/-/g, '+').replace(/_/g, '/'))[0], key.fills ? 2 : 1, 'de khong co cau dien tu: lien ket giong het ban cu');
    ok(key.name.startsWith(back.name) && back.name.length > 5, 'ten ky thi');
    const at = random.int(text.length - 1), broken = text.slice(0, at) + (text[at] === 'A' ? 'B' : 'A') + text.slice(at + 1);
    await throws(() => T.bubble.unpack_key(broken), /thiếu hoặc bị hỏng/);
    await throws(() => T.bubble.unpack_key(text.slice(0, -4)), /thiếu hoặc bị hỏng/);
  }
  for (const bad of ['', 'x', 'main', '<script>alert(1)</script>', 'A'.repeat(9000)]) { await throws(() => T.bubble.unpack_key(bad), /thiếu hoặc bị hỏng/); }
});

test('ma QR: kich thuoc theo chuan, ket qua khong doi (da doi chieu bang OpenCV)', () => {
  const sum = (m) => m.flat().reduce((s, v, i) => (s * 31 + (v ? i % 97 + 1 : 0)) % 1000003, 7);
  const got = ['https://example.org/cham.html#ABC', 'Tiếng Việt', 'x'.repeat(500), 'x'.repeat(2953)].map((s) => { const m = T.qr.make_qr(s); return `${m.length}:${sum(m)}`; });
  eq(got, QR_GOLDEN);
  eq(T.qr.make_qr('x'.repeat(2954)), null);
  const key = P.make_key(P.make_random(1), { count: 40, codes: 24 });
  ok(T.qr.make_qr(`https://ten-mien-kha-dai.example.org/tron-de/cham.html#${T.bubble.pack_key(key)}`).length <= 101, '40 cau x 24 ma: ma QR van de quet');
});

test('phieu to trong file Word: trang rieng hoac o {{Phiếu tô}}, doc nguoc lai dung ma de', async () => {
  const set = make_set([...make_questions(12), essay(13)]);
  const open_doc = async (bytes) => { const zip = T.zip.read_zip(bytes), xml = await part_text(bytes, 'word/document.xml'); return { zip, xml, sheet: zip.has('word/media/tron_de_phieu.png') ? await png_canvas(await T.zip.read_entry(zip.get('word/media/tron_de_phieu.png'))) : null }; };
  const build = async (run, exam) => T.exporter.build_exam(run, exam, await T.exporter.open_run_template(run));
  const with_sheet = (template = null) => make_run(set, {}, template, T.samples.SAMPLE_VALUES, { ...default_options, bubble_sheet: true });
  // Trang rieng
  const a = await with_sheet();
  for (const [i, exam] of a.exams.entries()) {
    const d = await open_doc(await build(a.run, exam)), read = T.bubble.read_canvas(d.sheet, T.bubble.key_of_run(a.run));
    eq([read.ok, read.index, read.digits, new Set(read.answers.map((x) => x.state)).size], [true, i, [-1, -1], 1]);
    ok(/<w:pageBreakBefore/.test(d.xml) && /<wp:anchor/.test(d.xml) && d.xml.lastIndexOf('<w:drawing') < d.xml.lastIndexOf('<w:sectPr'), 'trang rieng o cuoi, truoc sectPr');
  }
  // Khong chon thi khong co, va kiem lai phai bat duoc phieu sai ma
  const b = await make_run(set);
  ok(!(await open_doc(await build(b.run, b.exams[0]))).sheet, 'khong chon: khong co phieu');
  const bytes = await build(a.run, a.exams[0]);
  await throws(() => T.template.verify_exam(bytes, a.exams[0], set, false, null), /có 1 phiếu tô/);
  const other = T.bubble.key_of_run({ ...a.run, layout: [...a.run.layout].reverse() });
  await throws(() => T.template.verify_exam(bytes, a.exams[0], set, false, other), /phiếu tô không đọc lại được/);
  // O trong phoi: dat tai cho, chi mot phieu, khong them trang
  const c = await make_run(set, {}, await template_of(para('Mã {{Mã đề}}') + para('{{Phiếu tô}}') + para('{{Câu hỏi}}') + para('{{Phiếu tô}}')));
  const d = await open_doc(await build(c.run, c.exams[1]));
  ok(/<wp:inline/.test(d.xml) && !/<wp:anchor/.test(d.xml) && !/<w:pageBreakBefore/.test(d.xml) && !/\{\{/.test(d.xml), 'nam dung cho o {{Phiếu tô}}');
  eq([d.xml.split('<w:drawing').length - 1, T.bubble.read_canvas(d.sheet, T.bubble.key_of_run(c.run)).index], [1, 1]);
  ok(d.xml.indexOf('<w:drawing') < d.xml.indexOf('_td_c1_'), 'truoc cau hoi');
  // Qua nhieu cau
  const many = make_set(make_questions(101));
  eq(T.exporter.sheet_problem_of(many.questions, {}).slice(0, 30), 'Phiếu tô chỉ chứa được 100 câu');
  eq(T.exporter.sheet_problem_of([essay(1)], {}).slice(0, 27), 'Đề không có câu trắc nghiệm');
});

test('doc phieu tu anh gia lap: khong bao gio sai ma khong bao', async () => {
  for (const setup of [{ level: 0, n: 2 }, { level: 1, messy: true, n: 3 }, { level: 2, messy: true, n: 2, from: 40 }, { level: 1, messy: true, count: 100, n: 1 }, { level: 1, messy: true, count: 45, options: 5, n: 1 }, { level: 1, count: 50, options: 8, n: 1 }, { level: 1, count: 6, options: 2, n: 1 }]) {
    const r = await P.run_batch(setup);
    eq([r.unread, r.code_wrong, r.student_wrong, r.silent, r.doubt_clear], [0, 0, 0, 0, 0], `${JSON.stringify(setup)} ${r.notes.join('; ')}`);
    ok(r.right / r.questions > 0.85, `${JSON.stringify(setup)}: ${r.right}/${r.questions}`);
  }
});

test('doc phieu: anh khong co phieu, thieu goc, phieu dot khac', () => {
  const random = P.make_random(9), key = P.make_key(random, { count: 20 }), other = P.make_key(random, { count: 20 });
  const sheet = T.bubble.draw_sheet(key, 2), plain = Object.assign(document.createElement('canvas'), { width: 400, height: 300 });
  plain.getContext('2d').fillRect(0, 0, 400, 300);
  eq(T.bubble.read_canvas(plain, key), { ok: false, reason: 'no_sheet' });
  eq(T.bubble.read_canvas(sheet, other), { ok: false, reason: 'other_exam' });
  const g = sheet.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, 0, 160, 160);
  eq(T.bubble.read_canvas(sheet, key), { ok: false, reason: 'no_sheet' });
});

test('so diem: tinh diem, doc diem go tay, danh sach ten', () => {
  const B = T.book, key = T.bubble.make_key({ name: 'x', codes: ['1', '2'], answers: [[0, 1, 2], [3, 3, 3]], options: 4, essays: 0 });
  const paper = (marks, index = 0, points = null) => ({ marks, index, essay: points });
  const settings = { max_choice: 10, max_essay: 0, step: 0.1 };
  eq(B.score_paper(key, settings, paper([0, 1, 2])), { right: 3, choice: 10, total: 10 });
  eq(B.score_paper(key, settings, paper([0, 1, -1])), { right: 2, choice: 6.7, total: 6.7 });
  eq(B.score_paper(key, settings, paper([0, null, null], 1)), { right: 0, choice: 0, total: 0 });
  eq([0.01, 0.1, 0.25, 0.5].map((step) => B.score_paper(key, { ...settings, step }, paper([0, -1, 0])).total), [3.33, 3.3, 3.25, 3.5]);
  const mixed = { ...key, essays: 2 };
  eq([B.score_paper(mixed, { max_choice: 7, max_essay: 3, step: 0.1 }, paper([0, 1, 2])).total, B.score_paper(mixed, { max_choice: 7, max_essay: 3, step: 0.1 }, paper([0, 1, 2], 0, 2.25)).total], [null, 9.25]);
  eq([[0, 0], [2, 0], [0, 2], [1, 1]].map(([essays, fills]) => T.bubble.written_name({ essays, fills })), ['', 'Tự luận', 'Điền từ', 'Phần viết']);
  eq(B.score_paper({ ...key, fills: 1 }, settings, paper([0, 1, 2])).total, null, 'co cau dien tu ma chua nhap diem: chua co tong');
  eq(['8,25', ' 0 ', '10', ''].map((s) => B.read_points(s, 10)), [8.25, 0, 10, null]);
  ok(['10,5', '-1', 'abc', '1,234', '1e1'].every((s) => Number.isNaN(B.read_points(s, 10))), 'diem go sai bi tu choi');
  eq(B.read_students('1. An\n2) Bình\n3\tCúc\n\n'), ['An', 'Bình', 'Cúc']);
  eq(B.read_students('An\n\n  Bình   Văn \n'), ['An', '', 'Bình Văn']);
  eq(B.read_students('An\n2 Bình'), ['An', '2 Bình']);
});

test('anh bai cham: nan thang phieu chup nguoc, ten file', async () => {
  const random = P.make_random(4), key = P.make_key(random, { count: 20 }), truth = P.make_truth(random, key, false);
  const photo = await P.photograph(P.on_page(P.fill_sheet(T.bubble.draw_sheet(key, 1), key, truth, 7, random), random), random, 1);
  const turned = Object.assign(document.createElement('canvas'), { width: photo.width, height: photo.height }), g = turned.getContext('2d', { willReadFrequently: true });
  g.translate(photo.width, photo.height); g.rotate(Math.PI); g.drawImage(photo, 0, 0);
  const read = T.bubble.read_canvas(turned, key);
  eq([read.ok, read.index, read.digits], [true, 1, [0, 7]]);
  const exam = T.book.new_exam(T.bubble.pack_key(key)), draft = T.book.draft_of(exam, read);
  const again = T.bubble.read_canvas(T.book.straighten(turned, key, draft), key);
  eq([again.ok, again.index, again.digits, again.answers.map((a) => a.answer)], [true, 1, [0, 7], read.answers.map((a) => a.answer)]);
  ok(again.frame[0][0] < again.frame[1][0] && again.frame[0][1] < again.frame[3][1], 'anh nan ra dung chieu doc');
  eq(T.book.photo_name(key, exam.settings, { students: ['', '', '', '', '', '', 'Maria Đỗ Thị Ánh'] }, { ...draft, marks: key.answers[1] }), '07_Maria_Do_Thi_Anh_ma_102_10.jpg');
});

const QR_GOLDEN = ['29:794865', '21:776707', '77:714039', '177:825327'];
const GOLDEN = ['178 745 662', '21032 01302 12301 53102 40132 33012'];

globalThis.run_all_tests = async () => {
  const out = [];
  for (const t of tests) {
    checks = 0;
    const start = performance.now();
    try { await t.fn(); out.push({ name: t.name, ok: true, checks, ms: Math.round(performance.now() - start) }); }
    catch (e) { out.push({ name: t.name, ok: false, checks, error: e.stack.split('\n').slice(0, 4).join('\n     ') }); }
  }
  document.getElementById('out').textContent = out.map((t) => `${t.ok ? 'ĐẠT ' : 'HỎNG'} ${t.name}${t.ok ? '' : `: ${t.error}`}`).join('\n');
  return { tests: out };
};

/** File that de mo bang Word / Excel. */
globalThis.build_output_files = async () => {
  const files = { 'mau_cau_hoi.docx': await T.samples.sample_questions_docx(), 'mau_cau_hoi.xlsx': await T.samples.sample_questions_xlsx(), 'mau_phoi_de.docx': await T.samples.sample_template_docx() };
  const parsed = await T.exporter.import_questions(as_file(files['mau_cau_hoi.docx'], 'mau.docx'));
  const canvas = Object.assign(document.createElement('canvas'), { width: 240, height: 120 });
  const g = canvas.getContext('2d'); g.fillStyle = '#0074E4'; g.fillRect(0, 0, 240, 120); g.fillStyle = '#fff'; g.font = '40px sans-serif'; g.fillText('Hình 1', 60, 75);
  parsed.questions[1].stem.push([{ image: 'h1', width: 240, height: 120 }]);
  const set = make_set(parsed.questions, { groups: parsed.groups, images: { h1: { mime: 'image/png', data: canvas.toDataURL().split(',')[1] } } });
  const { run, exams } = await make_run(set, {}, files['mau_phoi_de.docx'], { ...T.samples.SAMPLE_VALUES, lop: 'Ấu 2', nien_hoc: '2026-2027' }, { ...default_options, bubble_sheet: true });
  const template = await T.exporter.open_run_template(run);
  for (const e of exams) { files[T.exporter.exam_file_name(e)] = await T.exporter.build_exam(run, e, template); }
  // Phoi dat phieu to ngay tren dau, va phoi hai cot le hep co phieu o trang rieng
  const inline = await make_run(make_set(make_questions(40)), {}, await template_of(para('Mã đề {{Mã đề}}') + para('{{Phiếu tô}}') + para('{{Câu hỏi}}')));
  files['De_phieu_trong_phoi.docx'] = await T.exporter.build_exam(inline.run, inline.exams[0], await T.exporter.open_run_template(inline.run));
  files['dap_an_phieu.txt'] = new TextEncoder().encode(JSON.stringify({ trang_rieng: T.bubble.pack_key(T.bubble.key_of_run(run)), trong_phoi: T.bubble.pack_key(T.bubble.key_of_run(inline.run)) }));
  files['Dap_an.xlsx'] = await T.exporter.build_answer_key(run, exams);
  return Object.fromEntries(Object.entries(files).map(([k, v]) => [k, U.bytes_to_base64(v)]));
};
