/**
 * Tach cau hoi tu doan van (Word, van ban dan) hoac bang Excel, va kiem bo cau hoi.
 *
 * Nguyen tac: khong doan. Khong xac dinh chac chan dap an dung thi de trong (correct = -1) va bao loi,
 * nguoi dung chon lai tren man hinh.
 */
(function (root) {
  'use strict';
  const T = root.TronDe;
  const {
    to_key, new_id, clean_content, text_to_content, content_text, content_key, content_has, content_all_format, content_without_format,
    runs_text, slice_runs,
  } = T.util;

  const SECTION_RE = /^\s*PHẦN\s+(?:[IVXLC]+|\d{1,2}|[A-H])(?![\p{L}\p{N}])/iu;
  // Nhom 2: ghi chu giua so cau va dau cham, vi du "Câu 3 (2 điểm) [Cố định]."
  const QUESTION_RE = /^\s*Câu\s*(?:hỏi\s*)?(\d{1,4})\s*((?:(?:\([^)]{0,40}\)|\[[^\]]{0,60}\])\s*)*)(?:[.:)\-–—]\s*|$|(?<=\]\s*))/iu;
  const QUESTION_LOOSE_RE = /^\s*Câu\s+(\d{1,4})\s+((?:\([^)]{0,40}\)\s*)*)(?=\p{Lu})/u; // thieu dau cham sau so
  const NUMBER_RE = /^\s*(\d{1,4})\s*[.)]\s+/u;
  const ANSWER_RE = /^\s*(?:Đáp\s*án(?:\s*đúng)?|ĐA)\s*[:.\-–]\s*(.*)$/iu;
  const OPTION_RE = /^\s*(\*)?\s*([A-H])\s*[.):]\s*/u;
  const GROUP_START_RE = /^\s*\[\s*(?:nhóm|đoạn dẫn)\s*\]\s*/iu;
  const GROUP_END_RE = /^\s*\[\s*hết(?:\s+nhóm)?\s*\]\s*$/iu;
  const GUIDE_RE = /^\s*(?:Gợi\s*ý(?:\s*(?:chấm|trả\s*lời|đáp\s*án))?|Hướng\s*dẫn\s*chấm|Đáp\s*án(?:\s*(?:gợi\s*ý|mẫu|tham\s*khảo))?|ĐA)\s*[:.\-–]\s*/iu; // chi dung cho cau tu luan
  const ESSAY_SECTION_RE = /tự\s+luận/iu;
  const FILL_NAME = 'điền\\s*(?:từ|khuyết|cụm\\s*từ|(?:vào\\s*)?chỗ\\s*trống)';
  const FILL_SECTION_RE = new RegExp(FILL_NAME, 'iu');
  const TAG_RE = new RegExp(`^\\s*\\[\\s*((?:cố\\s*định|tự\\s*luận|${FILL_NAME}|\\d{1,2}\\s*dòng)[^\\]]*)\\]\\s*`, 'iu');
  const FILL_TAG_RE = new RegExp(`^${FILL_NAME}(?: còn thiếu)?(?: vào chỗ trống)?$`, 'iu');
  const LETTER_RE = /^\s*[A-H]\s*[.)]?\s*$/iu;
  const END_RE = /^[\s\-–—_*.=]*HẾT[\s\-–—_*.=]*$/iu;

  const NOT_WORD_BEFORE = '(?<![\\p{L}\\p{N}])';
  const NOT_WORD_AFTER = '(?![\\p{L}\\p{N}])';
  const LETTER_PAIR_RE = new RegExp(`${NOT_WORD_BEFORE}[A-H]\\s*(?:,|;|&|\\+|và|hoặc|hay)\\s*(?:(?:câu|ý|đáp án)\\s+)?[A-H]${NOT_WORD_AFTER}`, 'u');
  const LETTER_REF_RE = new RegExp(`${NOT_WORD_BEFORE}(?:[Cc]âu|[Ýý]|[Đđ]áp án|[Pp]hương án)\\s+[A-H]${NOT_WORD_AFTER}`, 'u');
  const LOWER_PAIR_RE = new RegExp(`^(?:cả|chỉ|câu|ý|đáp án)\\s+[a-h]\\s*(?:,|;|&|\\+|và|hoặc|hay)\\s*[a-h]${NOT_WORD_AFTER}`, 'iu');
  const ALL_REF_RE = new RegExp([
    '^(?:tất cả|cả (?:hai|ba|bốn|năm|2|3|4|5)|cả)(?:\\s.*)?\\s(?:trên|đúng|sai)$',
    '^(?:không|chẳng)(?: có)? (?:ý|câu|đáp án|phương án)(?: nào)?(?:\\s.*)?$',
    '^(?:các|những|mọi) (?:ý|câu|đáp án|phương án)(?:\\s.*)?\\s(?:trên|đúng|sai)$',
    '^(?:ý|câu|đáp án|phương án) khác$',
  ].join('|'), 'u');

  /** Chuan hoa NFC (tung run) va tach dong theo ky tu xuong dong. */
  function to_lines(paragraphs) {
    const lines = [];
    for (const p of paragraphs) {
      let line = [];
      for (const r of p) {
        if (r.text === undefined) { line.push(r); continue; }
        r.text.normalize('NFC').replace(/\r\n?/g, '\n').split('\n').forEach((text, i) => {
          if (i > 0) { lines.push(line); line = []; }
          if (text !== '') { line.push({ ...r, text }); }
        });
      }
      lines.push(line);
    }
    return lines;
  }

  /** Tach "noi dung  A. ...  B. ..." tren cung dong. Dap an tiep theo chi nhan khi dung thu tu va cach bang Tab / tu 2 dau cach. */
  function split_inline_options(runs, next_index) {
    const text = runs_text(runs);
    const cuts = [];
    let index = next_index;
    const re = /(?:\t[\s\u00a0]*|[ \u00a0]{2,})(\*)?\s*([A-H])\s*[.):]\s*/gu;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (m[2] !== T.LETTERS[index]) { re.lastIndex = m.index + 1; continue; }
      cuts.push({ start: m.index, label: m.index + m[0].lastIndexOf(m[2]), end: m.index + m[0].length, star: !!m[1] });
      index++;
    }
    const head = slice_runs(runs, 0, cuts.length ? cuts[0].start : Infinity);
    const options = cuts.map((c, i) => ({
      star: c.star,
      label: slice_runs(runs, c.label, c.label + 1)[0],
      runs: slice_runs(runs, c.end, i + 1 < cuts.length ? cuts[i + 1].start : Infinity),
    }));
    return { head, options };
  }

  /** "Cố định", "Cố định số 5", "Điền từ", "Tự luận, 6 dòng" -> ghi vao question. @returns {string|null} phan khong hieu */
  function read_tag(text, question) {
    for (const part of text.split(/[,;]/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean)) {
      let m;
      if ((m = part.match(/^cố định(?:(?: (?:ở|là))?(?: (?:câu|số|câu số|vị trí))?\s*:?\s*(\d{1,3}))?$/iu))) {
        question.pin = true;
        if (m[1] !== undefined) { if (Number(m[1]) < 1) { return part; } question.place = Number(m[1]); }
      } else if (FILL_TAG_RE.test(part)) { question.kind = 'fill';
      } else if ((m = part.match(/^(tự luận)?\s*(?:(\d{1,2}) dòng)?$/iu)) && m[0]) {
        if (m[1]) { question.kind = 'essay'; }
        if (m[2] !== undefined) { question.lines = Math.min(T.MAX_LINES, Number(m[2])); }
      } else { return part; }
    }
    return null;
  }

  function raw_all(raw, f) {
    const visible = raw.lines.flat().filter((r) => r.text !== undefined && r.text.trim() !== '');
    return visible.length > 0 && visible.every((r) => r[f]);
  }

  /** Tim dap an dung. @returns {{index, error?}} */
  function detect_answer(q) {
    const starred = q.options.flatMap((o, i) => (o.star ? [i] : []));
    const explicit = new Set(starred);
    if (q.answer_line !== null) {
      const m = q.answer_line.trim().match(/^([A-Ha-h])\s*[.)]?$/u);
      if (!m) { return { index: -1, error: `dòng "Đáp án: ${q.answer_line.trim()}" phải là đúng một chữ cái` }; }
      explicit.add(T.LETTERS.indexOf(m[1].toUpperCase()));
    }
    if (explicit.size > 1) { return { index: -1, error: 'có nhiều hơn một đáp án được đánh dấu đúng' }; }
    if (explicit.size === 1) {
      const [index] = explicit;
      return index < q.options.length ? { index } : { index: -1, error: `đáp án đúng là ${T.LETTERS[index]} nhưng câu không có đáp án ${T.LETTERS[index]}` };
    }
    const found = new Map();
    for (const [f, name] of [['underline', 'gạch chân'], ['highlight', 'tô nền'], ['color', 'chữ màu'], ['bold', 'in đậm']]) {
      const by_label = q.options.flatMap((o, i) => (o.label && o.label[f] ? [i] : []));
      const by_text = q.options.flatMap((o, i) => (raw_all(o, f) ? [i] : []));
      const pick = by_label.length === 1 ? by_label[0] : by_text.length === 1 ? by_text[0] : -1;
      if (pick >= 0) { found.set(pick, name); }
    }
    if (found.size > 1) {
      return { index: -1, error: `dấu hiệu đáp án đúng mâu thuẫn (${[...found].map(([i, n]) => `${T.LETTERS[i]} ${n}`).join(', ')})` };
    }
    if (found.size === 1) { return { index: [...found.keys()][0] }; }
    return { index: -1, error: 'chưa đánh dấu đáp án đúng' };
  }

  /** Dap an dung la dap an duy nhat in dam / gach chan ca cau: de in ra se lo dap an. */
  function leaking_formats(options, correct) {
    return ['bold', 'underline', 'italic'].filter((f) => options[correct] && content_all_format(options[correct], f)
      && options.every((o, i) => i === correct || !content_all_format(o, f)));
  }

  /** Dap an nhac toi dap an khac ("Cả A và B", "Tất cả đều đúng") phai giu cho. */
  function detect_keep(options) {
    let keep = 'none';
    options.forEach((o, i) => {
      const text = content_text(o).normalize('NFC').replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '');
      if (LETTER_PAIR_RE.test(text) || LETTER_REF_RE.test(text) || LOWER_PAIR_RE.test(text)) { keep = 'all'; return; }
      if (ALL_REF_RE.test(text.toLowerCase()) && keep !== 'all') { keep = i === options.length - 1 ? 'last' : 'all'; }
    });
    return keep;
  }

  function strip_marks(content) {
    return content.map((p) => p.map((r) => { const c = { ...r }; delete c.highlight; delete c.color; delete c.auto; return c; }));
  }

  /**
   * @param {Array<Array<run>>} paragraphs
   * Cau hoi co the kem review = {errors, warnings}: ghi nhan luc nhap, xoa khi nguoi dung mo cau ra luu lai.
   * @returns {{questions, groups, notes: string[]}} notes = canh bao chung cua ca file
   */
  function parse_paragraphs(paragraphs) {
    const raw = [];
    const groups = {};
    const notes = [];
    const ignored = [];
    let section = '';
    let group = '';
    let current = null;
    let target = null;   // danh sach dong dang nhan noi dung
    let target_name = '';
    let last_number = 0;
    let by_word = false; // cau dang doc bat dau bang chu "Câu" hay chi bang so

    /** Cau dien tu: ghi [Điền từ], nam trong phan "Điền từ", hoac co dong cham dai kem dong "Đáp án:" la chu. Co dap an A, B... thi la trac nghiem. */
    const is_fill = (q) => {
      if (q.options.length || q.marks.kind === 'essay') { return false; }
      if (q.marks.kind === 'fill') { return true; }
      const text = q.stem.map(runs_text).join('\n'), essay = ESSAY_SECTION_RE.test(q.section);
      if (FILL_SECTION_RE.test(q.section)) { return !essay || text.search(T.blank.MARK_RE) >= 0 || T.blank.long_dots(text).length > 0; }
      return !essay && q.answer_line !== null && !!q.answer_line.trim() && !LETTER_RE.test(q.answer_line) && T.blank.long_dots(text).length > 0;
    };
    /** Cau tu luan: co ghi [Tự luận], hoac nam trong phan "Tự luận" va khong co dap an A, B... */
    const is_essay = (q) => q.marks.kind === 'essay' || (ESSAY_SECTION_RE.test(q.section) && !q.options.length && !is_fill(q));
    const note = (message, level = 'errors') => current.review[level].push(message);
    const ready = () => !current || current.options.length >= 2 || current.answer_line !== null || is_essay(current) || is_fill(current);

    const add_option = (option, letter) => {
      if (current.options.length >= T.MAX_OPTIONS) { note(`có quá ${T.MAX_OPTIONS} đáp án`); return; }
      const expected = T.LETTERS[current.options.length];
      if (letter !== expected) { note(`đáp án đánh chữ ${letter}, đúng thứ tự phải là ${expected}`); }
      const item = { star: option.star, label: option.label, lines: [option.runs] };
      current.options.push(item);
      target = item.lines;
      target_name = `đáp án ${letter}`;
    };
    /** Dua mot doan chu (da bo nhan) vao dich hien tai, tach tiep cac dap an nam cung dong. */
    const feed = (runs, into) => {
      if (current.marks.kind === 'essay') { into(runs); return; }
      const parts = split_inline_options(runs, current.options.length);
      into(parts.head);
      parts.options.forEach((o) => add_option(o, T.LETTERS[current.options.length]));
    };
    const start_question = (runs, number, extras = '') => {
      current = { section, group, stem: [], options: [], answer_line: null, answer_more: [], guide: [], marks: {}, points: '', review: new_review() };
      raw.push(current);
      by_word = extras !== null;
      for (const [whole, round, square] of (extras || '').matchAll(/\(([^)]*)\)|\[([^\]]*)\]/gu)) {
        if (round !== undefined) { current.points += `${whole} `; }
        else if (TAG_RE.test(whole)) { const odd = read_tag(square, current.marks); if (odd) { note(`không hiểu ghi chú "${odd}"`); } }
        else { note(`đã bỏ ghi chú "${whole}" sau số câu`, 'warnings'); }
      }
      for (let m = runs_text(runs).match(TAG_RE); m; m = runs_text(runs).match(TAG_RE)) {
        const odd = read_tag(m[1], current.marks);
        if (odd) { note(`không hiểu ghi chú "${odd}"`); }
        runs = slice_runs(runs, m[0].length);
      }
      if (last_number && number !== last_number + 1 && number !== 1) { note(`số câu nhảy từ ${last_number} sang ${number}`, 'warnings'); }
      last_number = number;
      target = current.stem;
      target_name = 'câu hỏi';
      feed(runs, (head) => current.stem.push(head));
    };

    for (const line of to_lines(paragraphs)) {
      const text = runs_text(line);
      if (text.trim() === '' || text.trimStart().startsWith('#')) { continue; } // # = ghi chu cua nguoi soan
      let m;
      if (END_RE.test(text)) { current = null; target = null; continue; }
      if ((m = text.match(GROUP_START_RE))) {
        group = new_id();
        groups[group] = { lead: [slice_runs(line, m[0].length)] };
        current = null;
        target = groups[group].lead;
        continue;
      }
      if (GROUP_END_RE.test(text)) { group = ''; current = null; target = null; continue; }
      if (SECTION_RE.test(text) && ready()) {
        section = text.replace(/\s+/g, ' ').trim();
        group = '';
        current = null;
        target = null;
        continue;
      }
      m = text.match(QUESTION_RE);
      if (!m && ready()) { m = text.match(QUESTION_LOOSE_RE); }
      if (m) { start_question(slice_runs(line, m[0].length), Number(m[1]), m[2]); continue; }
      if (ready() && !(target && !current) && (m = text.match(NUMBER_RE)) && [1, last_number + 1].includes(Number(m[1]))
        // "1. ..., 2. ..." ben trong cau tu luan, cau dien tu la cac y cua cau do
        && !(current && (is_essay(current) || is_fill(current)) && (by_word || Number(m[1]) === 1))) {
        start_question(slice_runs(line, m[0].length), Number(m[1]), null);
        continue;
      }
      if (current && is_essay(current)) {
        if ((m = text.match(GUIDE_RE))) {
          target = current.guide;
          target.push(slice_runs(line, m[0].length));
          continue;
        }
        if (current.marks.kind === 'essay' || target === current.guide) { target.push(line); continue; }
      }
      if (current && target === current.answer_more) {
        // Duoi "Đáp án:" cua cau dien tu: moi dong mot tu co danh so, hoac ca danh sach xuong dong
        if (/^\s*\(?\d{1,2}[.):]/.test(text) || (!current.answer_line.trim() && !target.length)) { target.push(text); } else { ignored.push(text); }
        continue;
      }
      if (current) {
        if ((m = text.match(ANSWER_RE))) {
          if (current.answer_line !== null) { note('có hai dòng "Đáp án:"'); }
          current.answer_line = m[1];
          target = is_fill(current) ? current.answer_more : null;
          continue;
        }
        if ((m = text.match(OPTION_RE))) {
          const at = m[0].indexOf(m[2]);
          const rest = slice_runs(line, m[0].length);
          const parts = split_inline_options(rest, current.options.length + 1);
          add_option({ star: !!m[1], label: slice_runs(line, at, at + 1)[0], runs: parts.head }, m[2]);
          parts.options.forEach((o) => add_option(o, T.LETTERS[current.options.length]));
          continue;
        }
        if (target) {
          if (current.options.length) { note(`dòng "${shorten(text)}" được nối vào ${target_name}, hãy kiểm tra lại`, 'warnings'); }
          const into = target;
          feed(line, (head) => { if (runs_text(head).trim() !== '') { into.push(head); } });
          continue;
        }
      } else if (target) { target.push(line); continue; }
      ignored.push(text);
    }

    const questions = raw.map((q) => {
      if (is_essay(q)) {
        if (q.points && q.stem.length) { q.stem[0] = [{ text: q.points }, ...q.stem[0]]; }
        const essay = { id: new_id(), section: q.section, group: q.group, stem: clean_content(strip_marks(q.stem)), ...essay_fields(clean_content(strip_marks(q.guide)), q.marks.lines), ...pin_fields(q.marks) };
        return with_review(essay, q.review);
      }
      if (q.marks.lines !== undefined) { q.review.errors.push('số dòng kẻ chỉ dùng cho câu tự luận'); }
      if (is_fill(q)) {
        if (q.points && q.stem.length) { q.stem[0] = [{ text: q.points }, ...q.stem[0]]; }
        const stem = fill_stem(clean_content(strip_marks(q.stem)), [q.answer_line || '', ...q.answer_more].filter((s) => s.trim()).join('\n'), (message, level = 'errors') => q.review[level].push(message));
        return with_review({ id: new_id(), section: q.section, group: q.group, stem, ...fill_fields(), ...pin_fields(q.marks) }, q.review);
      }
      const answer = detect_answer(q);
      const stem = clean_content(strip_marks(q.stem));
      let options = q.options.map((o) => clean_content(strip_marks(o.lines)));
      if (answer.index >= 0) {
        for (const f of leaking_formats(options, answer.index)) {
          options = options.map((o, k) => (k === answer.index ? content_without_format(o, f) : o));
        }
      }
      if (q.options.length < 2 && q.options.some((o) => /[^\s]\s[B-H][.)]\s/u.test(runs_text(o.lines.flat())))) {
        q.review.errors.push('các đáp án trên cùng một dòng phải cách nhau bằng phím Tab');
      }
      if (answer.error && q.options.length >= 2) { q.review.errors.push(answer.error); }
      return with_review({ id: new_id(), section: q.section, group: q.group, stem, options, correct: answer.index, keep: detect_keep(options), ...pin_fields(q.marks) }, q.review);
    });
    const used = new Set(questions.map((q) => q.group).filter(Boolean));
    for (const id of Object.keys(groups)) {
      if (used.has(id)) { groups[id].lead = clean_content(strip_marks(groups[id].lead)); }
      else { delete groups[id]; notes.push('Có một đoạn dẫn [Nhóm] không kèm câu hỏi nào, đã bỏ qua.'); }
    }
    if (ignored.length) {
      notes.push(`Đã bỏ qua ${ignored.length} dòng không thuộc câu hỏi nào, ví dụ: "${shorten(ignored[0])}".`);
    }
    return { questions, groups, notes };
  }

  /** Cau tu luan khong co dap an chon; guide = goi y cham, lines = so dong ke chua cho lam bai. */
  function essay_fields(guide, lines) { return { kind: 'essay', options: [], correct: -1, keep: 'none', guide, lines: lines || 0 }; }

  /** Cau dien tu: dap an nam ngay trong stem, dang [từ]. */
  function fill_fields() { return { kind: 'fill', options: [], correct: -1, keep: 'none' }; }

  function fill_stem(stem, answer_text, note) {
    const marked = T.blank.dots_to_marks(stem);
    if (!answer_text || !T.blank.answers_of(marked).length) { return marked; }
    const { content, error, warning } = T.blank.put_answers(marked, answer_text);
    if (error) { note(error); }
    if (warning) { note(warning, 'warnings'); }
    return content;
  }

  function pin_fields({ pin, place }) { return { ...(pin || place ? { pin: true } : {}), ...(place ? { place } : {}) }; }

  function new_review() { return { errors: [], warnings: [] }; }

  function with_review(question, review) {
    if (review.errors.length || review.warnings.length) { question.review = review; }
    return question;
  }

  function shorten(text) { const s = text.replace(/\s+/g, ' ').trim(); return s.length > 60 ? `${s.slice(0, 57)}...` : s; }

  function parse_text(text) { return parse_paragraphs(String(text).split(/\r?\n/).map((line) => [{ text: line }])); }

  // ---------------------------------------------------------------- Excel

  const COLUMN_NAMES = {
    question: ['cau_hoi', 'noi_dung', 'noi_dung_cau_hoi', 'de_bai', 'question'],
    answer: ['dap_an_dung', 'dap_an', 'da', 'dung', 'ket_qua', 'answer'],
    section: ['phan', 'chuong', 'chu_de', 'bai', 'muc_do'],
    group: ['nhom', 'ma_nhom'],
    lead: ['doan_dan', 'doan_van', 'doan_dan_chung'],
    pin: ['co_dinh', 'cau_co_dinh', 'bat_buoc'],
    kind: ['loai', 'loai_cau', 'dang', 'dang_cau'],
    lines: ['so_dong', 'so_dong_ke', 'dong_ke'],
    guide: ['goi_y', 'goi_y_cham', 'huong_dan_cham'],
  };

  function find_header(rows) {
    for (const row of rows.slice(0, 20)) {
      const columns = { options: [] };
      row.cells.forEach((cell, i) => {
        if (!cell) { return; }
        const key = to_key(runs_text(cell.runs));
        for (const [name, keys] of Object.entries(COLUMN_NAMES)) { if (columns[name] === undefined && keys.includes(key)) { columns[name] = i; } }
        const m = key.match(/^(?:dap_an_|phuong_an_|lua_chon_|cau_)?([a-h])$/);
        if (m) { columns.options['abcdefgh'.indexOf(m[1])] = i; }
      });
      if (columns.question !== undefined && ((columns.options[0] !== undefined && columns.options[1] !== undefined) || columns.kind !== undefined)) { return { row, columns }; }
    }
    return null;
  }

  /** @param sheets ket qua T.xlsx.read_xlsx */
  function parse_sheets(sheets) {
    const questions = [];
    const groups = {};
    let found = false;
    for (const sheet of sheets) {
      const header = find_header(sheet.rows);
      if (!header) { continue; }
      found = true;
      const { columns } = header;
      const group_ids = new Map();
      for (const row of sheet.rows) {
        if (row.number <= header.row.number) { continue; }
        const cell = (i) => (i === undefined ? null : row.cells[i] || null);
        const content = (i) => (cell(i) ? clean_content(to_lines([cell(i).runs])) : []);
        const stem = content(columns.question);
        const option_cells = Array.from(columns.options, (i) => content(i));
        const answer_text = content_text(content(columns.answer)).trim();
        const word = (i) => content_text(content(i)).replace(/\s+/g, ' ').trim();
        if (!stem.length && option_cells.every((o) => !o.length) && !answer_text) { continue; }
        const review = new_review();
        const add = (message, level = 'errors') => review[level].push(`${message} (dòng ${row.number})`);
        [columns.question, columns.answer, columns.section, columns.group, columns.lead, columns.pin, columns.kind, columns.lines, columns.guide, ...columns.options].forEach((i) => { if (cell(i) && cell(i).problem) { add(cell(i).problem); } });
        let count = option_cells.length;
        while (count > 0 && !option_cells[count - 1].length && !(cell(columns.options[count - 1]) || {}).problem) { count--; }
        const options = option_cells.slice(0, count);
        const section = word(columns.section);
        const marks = {};
        const pin_text = word(columns.pin);
        if (/^\d{1,3}$/.test(pin_text) && Number(pin_text) > 0) { marks.place = Number(pin_text); }
        else if (/^(?:x|có|cố định)$/iu.test(pin_text)) { marks.pin = true; }
        else if (pin_text) { add(`cột Cố định ghi "${shorten(pin_text)}", chỉ ghi x hoặc số thứ tự của câu trong đề`); }
        const kind_text = to_key(word(columns.kind));
        const fill_kind = FILL_SECTION_RE.test(word(columns.kind));
        if (kind_text && !fill_kind && !['tu_luan', 'trac_nghiem'].includes(kind_text)) { add(`cột Loại ghi "${shorten(word(columns.kind))}", chỉ ghi Trắc nghiệm, Điền từ hoặc Tự luận`); }
        const essay = kind_text === 'tu_luan' || (!kind_text && !count && ESSAY_SECTION_RE.test(section) && !FILL_SECTION_RE.test(section));
        // Co ghi dap an A, B thi la cau trac nghiem co cho trong, hoc vien van to phieu
        const fill = !essay && !count && (fill_kind || (!kind_text && (FILL_SECTION_RE.test(section) || (!!answer_text && !LETTER_RE.test(answer_text) && T.blank.long_dots(content_text(stem)).length > 0))));
        const lines_text = word(columns.lines);
        if (lines_text && !/^\d{1,2}$/.test(lines_text)) { add(`cột Số dòng ghi "${shorten(lines_text)}", phải là một số`); }
        if (lines_text && !essay) { add('số dòng kẻ chỉ dùng cho câu tự luận'); }
        if (essay && count) { add('câu tự luận nhưng có ghi đáp án A, B; hãy sửa cột Loại hoặc xoá các ô đáp án'); }
        const m = answer_text.normalize('NFC').match(/^(?:đáp án\s*)?([A-Ha-h])\s*[.)]?$/iu);
        let correct = -1;
        if (essay || fill) { /* cau tu luan: o Dap an dung la goi y cham; cau dien tu: la cac tu can dien */ }
        else if (!answer_text) { add('chưa ghi đáp án đúng'); }
        else if (!m) { add(`đáp án đúng ghi "${shorten(answer_text)}", phải là một chữ cái`); }
        else {
          correct = T.LETTERS.indexOf(m[1].toUpperCase());
          if (correct >= options.length) { add(`đáp án đúng là ${m[1].toUpperCase()} nhưng ô đáp án đó đang trống`); correct = -1; }
        }
        const group_name = content_text(content(columns.group)).trim();
        let group = '';
        if (group_name) {
          const key = `${section}\u0000${group_name.toLowerCase()}`;
          if (!group_ids.has(key)) { const id = new_id(); group_ids.set(key, id); groups[id] = { lead: [] }; }
          group = group_ids.get(key);
          const lead = content(columns.lead);
          if (lead.length && !groups[group].lead.length) { groups[group].lead = lead; }
          else if (lead.length && content_key(lead) !== content_key(groups[group].lead)) { add(`nhóm "${group_name}" có hai đoạn dẫn khác nhau, đang dùng đoạn đầu tiên`, 'warnings'); }
        } else if (content(columns.lead).length) { add('có đoạn dẫn nhưng chưa ghi cột Nhóm, đoạn dẫn bị bỏ qua', 'warnings'); }
        const base = { id: new_id(), section, group, stem };
        const body = essay ? essay_fields([...content(columns.answer), ...content(columns.guide)], Math.min(T.MAX_LINES, Number(lines_text) || 0)) : fill ? { ...fill_fields(), stem: fill_stem(stem, answer_text, add) } : { options, correct, keep: detect_keep(options) };
        questions.push(with_review({ ...base, ...body, ...pin_fields(marks) }, review));
      }
    }
    if (!found) { throw new T.UserError('Không thấy dòng tiêu đề. Bảng cần có ít nhất các cột "Câu hỏi", "A", "B" và "Đáp án đúng". Bảng chỉ có câu tự luận thì cần cột "Câu hỏi" và "Loại". Hãy tải file mẫu Excel để đối chiếu.'); }
    return { questions, groups, notes: [] };
  }

  // ---------------------------------------------------------------- Kiem bo cau hoi

  /**
   * Kiem noi dung hien tai (dung cho ca cau nhap file va cau sua tay).
   * @returns {Array<{errors: string[], warnings: string[]}>} cung thu tu voi questions
   */
  function check_questions(questions) {
    const seen = new Map();
    const places = new Map();
    return questions.map((q, i) => {
      const review = q.review || new_review();
      const sentence = (m) => `${m.charAt(0).toUpperCase()}${m.slice(1)}.`;
      const errors = review.errors.map(sentence);
      const warnings = review.warnings.map(sentence);
      if (!q.stem.length) { errors.push('Chưa có nội dung câu hỏi.'); }
      if (q.place) {
        if (places.has(q.place)) { errors.push(`Câu ${places.get(q.place) + 1} cũng đang cố định ở số ${q.place} trong đề.`); } else { places.set(q.place, i); }
      }
      const essay = q.kind === 'essay', choice = !q.kind;
      if (choice && q.options.length < 2) { errors.push(q.options.length ? 'Cần ít nhất 2 đáp án.' : 'Cần ít nhất 2 đáp án. Nếu không phải câu trắc nghiệm, hãy mở câu và chọn loại Tự luận hoặc Điền từ.'); }
      if (q.kind === 'fill' && q.stem.length) {
        const blanks = T.blank.answers_of(q.stem);
        const missing = blanks.flatMap((a, k) => (a ? [] : [k + 1]));
        if (!blanks.length) { errors.push('Chưa có chỗ trống. Đặt từ cần điền trong ngoặc vuông, ví dụ [Bêlem].'); }
        else if (missing.length && !review.errors.length) { warnings.push(blanks.length > 1 ? `Chỗ trống thứ ${missing.join(', ')} chưa ghi đáp án.` : 'Chỗ trống chưa ghi đáp án.'); }
      }
      if (q.options.length > T.MAX_OPTIONS) { errors.push(`Tối đa ${T.MAX_OPTIONS} đáp án.`); }
      const keys = new Map();
      q.options.forEach((o, k) => {
        if (!o.length) { errors.push(`Đáp án ${T.LETTERS[k]} đang trống.`); return; }
        const key = content_key(o);
        if (keys.has(key)) { errors.push(`Đáp án ${T.LETTERS[keys.get(key)]} và ${T.LETTERS[k]} giống nhau.`); } else { keys.set(key, k); }
      });
      if (choice && !(q.correct >= 0 && q.correct < q.options.length) && !review.errors.length) { errors.push('Chưa chọn đáp án đúng.'); }
      for (const c of [q.stem, ...q.options, ...(essay ? [q.guide] : [])]) {
        if (content_has(c, 'unsupported')) {
          const what = c.flat().find((r) => r.unsupported).unsupported;
          errors.push(`Có ${what} chưa đọc được. Hãy sửa lại câu này, thay bằng chữ hoặc ảnh PNG/JPG.`);
          break;
        }
      }
      if (leaking_formats(q.options, q.correct).length) { warnings.push('Chỉ đáp án đúng có định dạng khác các đáp án còn lại, in ra có thể lộ đáp án.'); }
      if (q.keep === 'none' && detect_keep(q.options) !== 'none') { warnings.push('Có đáp án nhắc tới đáp án khác, nên chọn giữ thứ tự.'); }
      const key = content_key(q.stem);
      if (key) {
        const full = q.kind ? `${key}\u0000${q.kind}` : `${key}\u0000${[...keys.keys()].sort().join('\u0000')}`;
        if (seen.has(full)) { warnings.push(`Trùng với câu ${seen.get(full) + 1}.`); } else { seen.set(full, i); }
      }
      return { errors, warnings };
    });
  }

  T.parser = { parse_paragraphs, parse_text, parse_sheets, check_questions, detect_keep, text_to_content };
})(globalThis);
