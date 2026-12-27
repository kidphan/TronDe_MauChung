/** Nhap file cau hoi, tao dot tron, xuat DOCX / bang dap an / ZIP. Moi file de deu duoc doc nguoc de doi chieu truoc khi giao. */
(function (root) {
  'use strict';
  const T = root.TronDe;
  const { to_file_name, content_text, next_tick } = T.util;

  const MAX_FILE_BYTES = 30 * 1024 * 1024;

  async function read_file(file) {
    if (file.size > MAX_FILE_BYTES) { throw new T.UserError('File lớn hơn 30 MB.'); }
    return new Uint8Array(await file.arrayBuffer());
  }

  /** @returns {Promise<{questions, groups, images, notes}>} */
  async function import_questions(file) {
    const ext = file.name.split('.').pop().toLowerCase();
    if (ext === 'doc' || ext === 'xls') { throw new T.UserError(`File .${ext} là định dạng cũ. Hãy mở file và lưu lại thành .${ext}x rồi tải lên.`); }
    if (ext !== 'docx' && ext !== 'xlsx') { throw new T.UserError('Chỉ nhận file .docx hoặc .xlsx.'); }
    const bytes = await read_file(file);
    if (ext === 'xlsx') { return { images: {}, ...T.parser.parse_sheets(await T.xlsx.read_xlsx(bytes)) }; }
    const doc = await T.docx_reader.read_docx(bytes);
    const parsed = T.parser.parse_paragraphs(doc.paragraphs);
    return { ...parsed, images: doc.images, notes: [...doc.notes, ...parsed.notes] };
  }

  /** Anh con duoc dung trong bo cau hoi. */
  function used_images(set) {
    const used = {};
    const contents = [...set.questions.flatMap((q) => [q.stem, ...q.options, q.guide || []]), ...Object.values(set.groups).map((g) => g.lead)];
    for (const run of contents.flat(2)) { if (run.image && set.images[run.image]) { used[run.image] = set.images[run.image]; } }
    return used;
  }

  /** Ly do bo cau hoi voi so cau da chon khong in duoc phieu to; '' = in duoc. */
  function sheet_problem_of(questions, counts = {}) {
    const choice = questions.filter((q) => T.mixer.kind_of(q) === 'choice');
    const count = T.mixer.split_sections(questions).filter((s) => s.kind === 'choice').reduce((n, s) => n + (counts[s.key] === undefined ? s.total : counts[s.key] || 0), 0);
    return T.bubble.sheet_problem(count, Math.max(2, ...choice.map((q) => q.options.length)));
  }

  /**
   * Dot tron giu ban chup bo cau hoi, phoi va thong tin da dien, nen tai lai luc nao cung ra dung de cu.
   * Luu ca thu tu da tron (layout), khong tinh lai tu hat giong: thuat toan co doi thi de cu van khong doi.
   */
  function create_run({ name, set, template, values, config, options }) {
    if (options.bubble_sheet) { const problem = sheet_problem_of(set.questions, config.counts); if (problem) { throw new T.UserError(`${problem} Hãy bỏ chọn in phiếu tô.`); } }
    const blocked = T.parser.check_questions(set.questions).filter((c) => c.errors.length).length;
    if (blocked) { throw new T.UserError(`Còn ${blocked} câu cần sửa. Hãy sửa hết ở bước Câu hỏi rồi trộn.`); }
    const run = {
      id: T.util.new_id(), name, created_at: new Date().toISOString(), config, options, values,
      template: { name: template.name, bytes: template.bytes },
      set: structuredClone({ name: set.name, questions: set.questions, groups: set.groups, images: used_images(set) }),
    };
    const exams = T.mixer.mix_exams(run.set.questions, config);
    run.layout = exams.map((e) => ({
      code: e.code, overlap: e.overlap,
      sections: e.sections.map((s) => ({ name: s.name, kind: s.kind, units: s.units.map((u) => ({ group: u.group, items: u.items.map((i) => ({ id: i.question.id, order: i.order, answer: i.answer })) })) })),
    }));
    return { run, exams };
  }

  /** Dung lai cac de tu dot tron da luu, kiem lai truoc khi dung. */
  function run_exams(run) {
    const by_id = new Map(run.set.questions.map((q) => [q.id, q]));
    const exams = run.layout.map((e) => {
      const sections = e.sections.map((s) => ({ name: s.name, kind: s.kind || 'choice', units: s.units.map((u) => ({ group: u.group, items: u.items.map((i) => ({ question: by_id.get(i.id), order: i.order, answer: i.answer })) })) }));
      return { code: e.code, overlap: e.overlap, sections, items: sections.flatMap((s) => s.units.flatMap((u) => u.items)) };
    });
    if (exams.some((e) => e.items.some((i) => !i.question))) { throw new T.UserError('Đợt trộn này bị thiếu dữ liệu, không tạo lại được đề.'); }
    T.mixer.verify_mix(run.set.questions, exams, run.config);
    return exams;
  }

  function exam_file_name(exam) { return `De_${exam.code}.docx`; }

  /** Phieu to in theo tuy chon luc tron, hoac vi phoi co san o {{Phiếu tô}}. */
  function has_sheet(run, template) { return !!(run.options.bubble_sheet || template.has_sheet); }

  async function build_exam(run, exam, template) {
    const key = has_sheet(run, template) ? T.bubble.key_of_run(run) : null;
    if (key) { const problem = T.bubble.sheet_problem(key.count, key.options); if (problem) { throw new T.UserError(`${problem} Hãy bỏ ô {{Phiếu tô}} khỏi phôi.`); } }
    const sheet = key ? await T.bubble.sheet_image(key, run.layout.findIndex((e) => e.code === exam.code)) : null;
    const bytes = await T.template.render_exam(template, { exam, set: run.set, values: run.values, options: run.options, sheet });
    await T.template.verify_exam(bytes, exam, run.set, template.has_code, key);
    return bytes;
  }

  async function open_run_template(run) {
    const scan = await T.template.scan_template(run.template.bytes);
    if (scan.errors.length) { throw new T.UserError(scan.errors[0]); }
    return { ...(await T.template.open_template(run.template.bytes)), has_code: scan.auto.includes('ma_de'), has_sheet: scan.auto.includes('phieu_to') };
  }

  async function build_answer_key(run, exams) {
    const head = (value) => ({ value, style: 'head' });
    const numbers = new Map(run.set.questions.map((q, i) => [q.id, i + 1]));
    const table = (value_of, items_of) => [
      [head('Câu'), ...exams.map((e) => head(`Mã ${e.code}`))],
      ...Array.from({ length: Math.max(...exams.map((e) => items_of(e).length)) }, (_, i) => [{ value: i + 1, style: 'strong' }, ...exams.map((e) => ({ value: items_of(e)[i] ? value_of(items_of(e)[i]) : '', style: 'center' }))]),
    ];
    const widths = [8, ...exams.map(() => 10)];
    const freeze = { row: 1, col: 1 };
    const created = new Date(run.created_at).toLocaleString('vi-VN');
    const { is_essay, is_fill } = T.mixer;
    // Cau dien tu: cot cau hoi in dong cham ngan, dap an nam cot rieng
    const stem_text = (q) => content_text(is_fill(q) ? T.blank.printed(q.stem, 8) : q.stem);
    const answer_of = (q) => (is_fill(q) ? T.blank.answer_text(q.stem) : content_text(is_essay(q) ? q.guide : q.options[q.correct]));
    const written = (test) => exams.flatMap((e) => e.items.flatMap(({ question: q }, i) => (test(q) ? [[{ value: e.code, style: 'strong' }, { value: i + 1, style: 'center' }, { value: stem_text(q), style: 'text' }, { value: answer_of(q), style: 'text' }]] : [])));
    const written_sheet = (name, title, rows) => (rows.length ? [{ name, rows: [['Mã đề', 'Câu', 'Câu hỏi', title].map(head), ...rows], widths: [10, 8, 60, 60], freeze: { row: 1, col: 0 } }] : []);
    const essays = written(is_essay);
    return T.xlsx.write_xlsx([
      ...(T.mixer.choice_items(exams[0]).length ? [{ name: 'Dap an', rows: table((i) => T.LETTERS[i.answer], T.mixer.choice_items), widths, freeze }] : []),
      ...written_sheet('Dien tu', 'Từ cần điền', written(is_fill)),
      ...written_sheet('Tu luan', 'Gợi ý chấm', essays),
      { name: 'So cau goc', rows: table((i) => numbers.get(i.question.id), (e) => e.items), widths, freeze },
      {
        name: 'Bo cau hoi',
        rows: [['STT', 'Phần', 'Câu hỏi', essays.length ? 'Đáp án đúng, gợi ý chấm' : 'Đáp án đúng'].map(head), ...run.set.questions.map((q, i) => [i + 1, q.section, stem_text(q), answer_of(q)].map((value) => ({ value, style: 'text' })))],
        widths: [6, 24, 70, 40], freeze: { row: 1, col: 0 },
      },
      {
        name: 'Thong tin',
        rows: [
          [{ value: run.name, style: 'title' }],
          ['Bộ câu hỏi', run.set.name], ['Phôi', run.template.name], ['Trộn lúc', created], ['Mã đề', exams.map((e) => e.code).join(', ')], ['Số câu mỗi đề', T.mixer.describe_size(exams[0])], ['Mã trộn lại', run.config.seed],
          [{ value: 'Sheet "So cau goc" cho biết mỗi câu trong đề là câu số mấy ở sheet "Bo cau hoi".', style: 'note' }],
        ],
        widths: [60, 60],
      },
    ]);
  }

  function run_file_name(run) { return `${to_file_name(run.name, 'De_thi')}_${run.config.seed}`; }

  /** @returns {Promise<{name, bytes}>} ZIP gom moi de + bang dap an */
  async function build_zip(run, exams, on_progress = () => {}) {
    const template = await open_run_template(run);
    const files = [];
    for (let i = 0; i < exams.length; i++) {
      on_progress(i, exams.length);
      await next_tick();
      files.push({ name: exam_file_name(exams[i]), data: await build_exam(run, exams[i], template), store: true });
    }
    files.push({ name: 'Dap_an.xlsx', data: await build_answer_key(run, exams), store: true });
    on_progress(exams.length, exams.length);
    return { name: `${run_file_name(run)}.zip`, bytes: await T.zip.write_zip(files) };
  }

  T.exporter = { read_file, import_questions, used_images, create_run, run_exams, sheet_problem_of, has_sheet, exam_file_name, build_exam, open_run_template, build_answer_key, build_zip, run_file_name };
})(globalThis);
