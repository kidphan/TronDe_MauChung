/**
 * So diem cua trang cham: luu ky cham, bai, anh; tinh diem; ve ket qua len anh; xuat Excel va ZIP anh.
 * exam  = {id: goi dap an, name, created_at, settings: {max_choice, max_essay, step}, classes: [{id, name, students: string[]}], class_id}
 * paper = {id, exam_id, class_id, stt, index, marks: number[] (-1 = khong tinh), essay: number|null, spots, radius, frame, photo: boolean, created_at}
 */
(function (root) {
  'use strict';
  const T = root.TronDe;
  const { new_id, to_file_name } = T.util;

  const MAX_STT = 999;
  const STEPS = [0.01, 0.1, 0.25, 0.5];
  const db = T.make_database('thieunhi_cham_diem', ['exams', 'papers', 'photos']);

  function new_class(name) { return { id: new_id(), name, students: [] }; }

  function new_exam(payload) {
    const key = T.bubble.unpack_key(payload), first = new_class('Lớp 1');
    return { id: payload, name: key.name, created_at: new Date().toISOString(), settings: { max_choice: T.bubble.written_name(key) ? 7 : 10, max_essay: T.bubble.written_name(key) ? 3 : 0, step: 0.1 }, classes: [first], class_id: first.id };
  }

  // ---------------------------------------------------------------- Diem

  const round_to = (value, step) => Number((Math.round(value / step + 1e-9) * step).toFixed(2));
  const show_number = (value) => String(value).replace('.', ',');

  /** total = null khi de co phan viet (dien tu, tu luan) ma chua nhap diem phan do. */
  function score_paper(key, settings, paper) {
    const right = paper.marks.filter((m, q) => m !== null && m === key.answers[paper.index][q]).length;
    const choice = round_to(right / key.count * settings.max_choice, settings.step);
    const has_essay = paper.essay !== null && paper.essay !== undefined;
    return { right, choice, total: T.bubble.written_name(key) && !has_essay ? null : round_to(choice + (has_essay ? paper.essay : 0), 0.01) };
  }

  /** "8,25" -> 8.25; rong -> null; sai -> NaN */
  function read_points(text, max) {
    const s = String(text).trim().replace(',', '.');
    if (s === '') { return null; }
    const v = /^\d{1,3}(\.\d{1,2})?$/.test(s) ? Number(s) : NaN;
    return v <= max ? v : NaN;
  }

  /** Danh sach dan tu Excel, Word: moi dong mot ten; bo so thu tu o dau dong neu cac dong deu co. */
  function read_students(text) {
    const lines = String(text).normalize('NFC').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim());
    while (lines.length && !lines[lines.length - 1]) { lines.pop(); }
    const filled = lines.filter(Boolean), numbered = /^\d{1,3}\s*[.)\-:]?\s+(?=\D)/;
    const strip = filled.length > 0 && filled.every((l) => numbered.test(l));
    return lines.slice(0, MAX_STT).map((l) => (strip ? l.replace(numbered, '') : l).slice(0, 120));
  }

  // ---------------------------------------------------------------- Doc anh thanh bai nhap

  /** marks[q] = null: may khong chac, nguoi cham phai chon. */
  function draft_of(exam, read) {
    const stt = read.digits.includes(-1) ? 0 : read.digits[0] * 10 + read.digits[1];
    return {
      id: new_id(), exam_id: exam.id, class_id: exam.class_id, stt: stt || null, index: read.index,
      marks: read.answers.map((a) => (a.state === 'doubt' ? null : a.answer)), guesses: read.answers.map((a) => (a.state === 'doubt' ? a.answer : null)),
      essay: null, spots: read.spots, radius: read.radius, frame: read.frame, photo: false, created_at: new Date().toISOString(),
    };
  }

  const is_clean = (draft) => draft.stt !== null && draft.marks.every((m) => m !== null);

  // ---------------------------------------------------------------- Anh

  const COLORS = { right: '#0A9D58', wrong: '#D92D20', missed: '#E07A00', doubt: '#7A1FD1' };

  /** Ve ket qua cham len anh goc: vong xanh = dung, vong do = sai, vong cam dut = dap an dung bi bo lo, khung tim = cau dang cho nguoi cham chon. */
  function draw_marks(canvas, key, paper, label) {
    const g = canvas.getContext('2d', { willReadFrequently: true }), r = paper.radius;
    const ring = ([x, y], color, dash) => { g.strokeStyle = color; g.lineWidth = Math.max(2, r * 0.28); g.setLineDash(dash ? [r * 0.7, r * 0.5] : []); g.beginPath(); g.arc(x, y, r * 1.45, 0, 7); g.stroke(); };
    paper.marks.forEach((m, q) => {
      const answer = key.answers[paper.index][q], spots = paper.spots[q];
      if (m === answer) { ring(spots[m], COLORS.right); return; }
      if (m === null) {
        const [ax, ay] = spots[0], [bx, by] = spots[spots.length - 1], long = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / long * r * 1.7, uy = (by - ay) / long * r * 1.7;
        g.setLineDash([]); g.strokeStyle = COLORS.doubt; g.lineWidth = Math.max(2, r * 0.32);
        g.beginPath(); g.moveTo(ax - ux + uy, ay - uy - ux); g.lineTo(bx + ux + uy, by + uy - ux); g.lineTo(bx + ux - uy, by + uy + ux); g.lineTo(ax - ux - uy, ay - uy + ux); g.closePath(); g.stroke();
        return;
      }
      if (m >= 0) { ring(spots[m], COLORS.wrong); }
      ring(spots[answer], COLORS.missed, true);
    });
    g.setLineDash([]);
    if (label) {
      // Ghi vao dung khung "Điểm" cua phieu, nghieng theo to giay
      const map = frame_map(key, paper), [x, y] = map(138.5, 25), [ex, ey] = map(148.5, 25);
      g.save();
      g.translate(x, y);
      g.rotate(Math.atan2(ey - y, ex - x));
      g.fillStyle = COLORS.wrong;
      g.font = `bold ${Math.hypot(ex - x, ey - y) * 0.95}px Arial, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(label, 0, 0, Math.hypot(ex - x, ey - y) * 3.8);
      g.restore();
    }
  }

  function frame_map(key, paper) {
    const { height } = T.bubble.sheet_layout(key.count, key.options), { WIDTH } = T.bubble;
    return T.bubble.homography([[0, 0], [WIDTH, 0], [WIDTH, height], [0, height]], paper.frame);
  }

  /** Nan anh thanh phieu thang dung, nhin de du chup nghieng hay nguoc. */
  function straighten(photo, key, paper, px_per_mm = 5.5) {
    const { height } = T.bubble.sheet_layout(key.count, key.options), { WIDTH, PAD } = T.bubble, map = frame_map(key, paper);
    const out = document.createElement('canvas');
    out.width = Math.round((WIDTH + 2 * PAD) * px_per_mm);
    out.height = Math.round((height + 2 * PAD) * px_per_mm);
    const w = photo.width, h = photo.height, from = new Uint32Array(photo.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data.buffer);
    const g = out.getContext('2d'), image = g.createImageData(out.width, out.height), to = new Uint32Array(image.data.buffer);
    for (let y = 0, p = 0; y < out.height; y++) { for (let x = 0; x < out.width; x++, p++) { const [u, v] = map(x / px_per_mm - PAD, y / px_per_mm - PAD), a = Math.round(u), b = Math.round(v); to[p] = a >= 0 && b >= 0 && a < w && b < h ? from[b * w + a] : 0xFFFFFFFF; } }
    g.putImageData(image, 0, 0);
    return out;
  }

  async function to_jpeg(canvas, quality = 0.8) {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) { throw new T.UserError('Trình duyệt không lưu được ảnh này.'); }
    return new Uint8Array(await blob.arrayBuffer());
  }

  /** @param source File hoac {bytes} -> canvas, canh dai toi da max_side */
  async function load_photo(source, max_side = 1600) {
    const url = URL.createObjectURL(source instanceof Blob ? source : new Blob([source.bytes], { type: 'image/jpeg' }));
    try {
      const img = new Image();
      img.src = url;
      try { await img.decode(); } catch { throw new T.UserError('Không đọc được ảnh này. Hãy dùng ảnh JPG hoặc PNG.'); }
      const scale = Math.min(1, max_side / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const g = canvas.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas;
    } finally { URL.revokeObjectURL(url); }
  }

  // ---------------------------------------------------------------- Xuat

  const student_name = (cls, stt) => cls.students[stt - 1] || '';
  const file_label = (exam, cls) => `${to_file_name(exam.name, 'Ky_thi')}_${to_file_name(cls.name, 'Lop')}`;

  /** Ca hoc vien chua co bai cung co dong, de nguoi ghi diem khong bo sot. */
  async function build_score_sheet(exam, key, cls, papers) {
    const head = (value) => ({ value, style: 'head' }), center = (value) => ({ value, style: 'center' }), text = (value) => ({ value, style: 'text' });
    const by_stt = new Map(papers.map((p) => [p.stt, p]));
    const numbers = [...new Set([...cls.students.flatMap((s, i) => (s ? [i + 1] : [])), ...by_stt.keys()])].sort((a, b) => a - b);
    const written = T.bubble.written_name(key);
    const rows = numbers.map((stt) => {
      const paper = by_stt.get(stt), name = text(student_name(cls, stt));
      if (!paper) { return [center(stt), name, center(''), center(''), ...(written ? [center(''), center('')] : []), center(''), text('Chưa có bài')]; }
      const s = score_paper(key, exam.settings, paper);
      return [center(stt), name, center(key.codes[paper.index]), center(s.right), ...(written ? [center(s.choice), center(paper.essay === null ? '' : paper.essay)] : []), { value: s.total === null ? '' : s.total, style: 'strong' }, text(s.total === null ? `Chưa nhập điểm ${written.toLowerCase()}` : '')];
    });
    const letter = (m) => (m >= 0 ? T.LETTERS[m] : '-');
    const sorted = [...papers].sort((a, b) => a.stt - b.stt);
    return T.xlsx.write_xlsx([
      { name: 'Bang diem', rows: [['STT', 'Tên thánh, họ và tên', 'Mã đề', `Số câu đúng (trên ${key.count})`, ...(written ? ['Trắc nghiệm', written] : []), 'Điểm', 'Ghi chú'].map(head), ...rows], widths: [7, 34, 9, 14, ...(written ? [13, 11] : []), 10, 26], freeze: { row: 1, col: 0 } },
      { name: 'Bai lam', rows: [['STT', 'Mã đề', ...Array.from({ length: key.count }, (_, q) => `Câu ${q + 1}`)].map(head), ...sorted.map((p) => [center(p.stt), center(key.codes[p.index]), ...p.marks.map((m, q) => (m === key.answers[p.index][q] ? center(letter(m)) : center(`${letter(m)} (${T.LETTERS[key.answers[p.index][q]]})`)))])], widths: [7, 9, ...Array.from({ length: key.count }, () => 8)], freeze: { row: 1, col: 2 } },
      { name: 'Thong tin', rows: [[{ value: exam.name, style: 'title' }], ['Lớp', cls.name], ['Số bài đã chấm', papers.length], ['Điểm tối đa trắc nghiệm', exam.settings.max_choice], ...(written ? [[`Điểm tối đa ${written.toLowerCase()}`, exam.settings.max_essay]] : []), ['Làm tròn điểm trắc nghiệm tới', exam.settings.step], ['Xuất lúc', new Date().toLocaleString('vi-VN')], [{ value: 'Sheet "Bai lam": chữ đứng một mình là câu đúng; "B (C)" là chọn B, đáp án đúng là C; dấu - là bỏ trống hoặc không tính.', style: 'note' }]], widths: [44, 40] },
    ]);
  }

  function photo_name(key, settings, cls, paper) {
    const s = score_paper(key, settings, paper), name = student_name(cls, paper.stt);
    return `${String(paper.stt).padStart(2, '0')}${name ? `_${to_file_name(name, '')}` : ''}_ma_${to_file_name(key.codes[paper.index], 'de')}_${s.total === null ? `tn_${s.choice}` : s.total}.jpg`;
  }

  /** Anh goc, hoac anh da ve vong dung sai va diem. */
  async function export_photo(exam, key, paper, marked) {
    const saved = await db.get('photos', paper.id);
    if (!saved) { return null; }
    if (!marked) { return saved.bytes; }
    const canvas = await load_photo(saved, Infinity), s = score_paper(key, exam.settings, paper);
    draw_marks(canvas, key, paper, show_number(s.total === null ? s.choice : s.total));
    return to_jpeg(canvas);
  }

  async function build_photo_zip(exam, key, cls, papers, marked, on_progress = () => {}) {
    const files = [], used = new Set(), list = papers.filter((p) => p.photo).sort((a, b) => a.stt - b.stt);
    for (let i = 0; i < list.length; i++) {
      on_progress(i, list.length);
      await T.util.next_tick();
      const data = await export_photo(exam, key, list[i], marked);
      let name = photo_name(key, exam.settings, cls, list[i]);
      while (used.has(name)) { name = `_${name}`; }
      used.add(name);
      if (data) { files.push({ name, data, store: true }); }
    }
    return T.zip.write_zip(files);
  }

  T.book = { db, MAX_STT, STEPS, new_exam, new_class, score_paper, show_number, read_points, read_students, draft_of, is_clean, draw_marks, straighten, to_jpeg, load_photo, student_name, file_label, build_score_sheet, photo_name, export_photo, build_photo_zip };
})(globalThis);
