/** Trang cham: nhan dap an tu ma QR, chup phieu, xem lai cau nghi ngo, luu diem va anh. */
(function (root) {
  'use strict';
  const T = root.TronDe;
  const B = T.book;
  const { h, icon, button, icon_button, field, choice, alert_box, toast, dialog, confirm_dialog, pick_files, save_file } = T.ui;
  const { new_id } = T.util;

  const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const NO_SHEET = 'Không thấy đủ bốn góc đen của phiếu. Chụp lại sao cho cả bốn góc nằm trong ảnh, giấy phẳng, đủ sáng.';
  const OTHER_EXAM = 'Phiếu này thuộc đợt trộn khác. Hãy mở đúng kỳ kiểm tra rồi chấm lại.';

  const state = { exams: [], exam: null, key: null, papers: [], busy: false, keep_photo: true };
  const can_stream = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  const current_class = () => state.exam.classes.find((c) => c.id === state.exam.class_id) || state.exam.classes[0];
  const class_papers = () => state.papers.filter((p) => p.class_id === current_class().id).sort((a, b) => a.stt - b.stt);
  const points = B.show_number;
  /** "Ấu Nhi 2" -> "Lớp Ấu Nhi 2"; "Lớp 1" giu nguyen. */
  const class_title = (cls) => (/^lớp\s/i.test(cls.name) ? cls.name : `Lớp ${cls.name}`);

  // ---------------------------------------------------------------- Chay viec, bao loi

  async function guard(fn) {
    try { return await fn(); }
    catch (e) {
      if (!(e instanceof T.UserError)) { console.error(e); }
      const full = e && e.name === 'QuotaExceededError';
      toast(e instanceof T.UserError ? e.message : full ? 'Trình duyệt đã hết chỗ lưu. Hãy tải ảnh về rồi xoá bớt kỳ cũ.' : `Có lỗi: ${e.message}`, { kind: 'danger', time: 9000 });
      return undefined;
    }
  }
  /** Khong bao gio boc hop chon file hay hop thoai trong nay: nguoi dung se khong bam duoc. */
  async function with_busy(fn) {
    if (state.busy) { return undefined; }
    state.busy = true;
    document.body.classList.add('is-busy');
    try { return await fn(); } finally { state.busy = false; document.body.classList.remove('is-busy'); }
  }
  const run_task = (fn) => guard(() => with_busy(fn));
  function progress(text) { const node = document.getElementById('progress'); node.textContent = text || ''; node.hidden = !text; }

  // ---------------------------------------------------------------- Mo ky cham

  async function open_exam(exam) {
    state.exam = exam;
    state.key = T.bubble.unpack_key(exam.id);
    state.papers = (await B.db.all('papers')).filter((p) => p.exam_id === exam.id);
    remember('cham_ky', exam.id);
  }
  function close_exam() { state.exam = null; state.key = null; state.papers = []; remember('cham_ky', ''); }
  const save_exam = () => B.db.put('exams', state.exam);

  function remember(name, value) { try { localStorage.setItem(`tron_de_${name}`, value); } catch { /* khong bat buoc */ } }
  function recall(name) { try { return localStorage.getItem(`tron_de_${name}`) || ''; } catch { return ''; } }

  /** Dap an nam sau dau # cua lien ket. Doc xong thi xoa khoi thanh dia chi. */
  async function take_link() {
    const payload = location.hash.slice(1);
    if (payload.length < 12) { return; }
    history.replaceState(null, '', location.pathname + location.search);
    await guard(async () => {
      let exam = state.exams.find((e) => e.id === payload);
      if (!exam) {
        exam = B.new_exam(payload);
        await B.db.put('exams', exam);
        state.exams.unshift(exam);
        toast(`Đã nhận đáp án kỳ "${exam.name}".`);
      }
      await open_exam(exam);
    });
  }

  async function delete_exam(exam) {
    const papers = (await B.db.all('papers')).filter((p) => p.exam_id === exam.id);
    if (!await confirm_dialog('Xoá kỳ chấm?', `Kỳ "${exam.name}" cùng ${papers.length} bài đã chấm và ảnh sẽ bị xoá khỏi máy này, không lấy lại được. Bảng điểm đã tải về không bị ảnh hưởng.`, 'Xoá kỳ chấm')) { return; }
    for (const p of papers) { await B.db.remove('photos', p.id); await B.db.remove('papers', p.id); }
    await B.db.remove('exams', exam.id);
    state.exams = state.exams.filter((e) => e !== exam);
    if (state.exam === exam) { close_exam(); }
    render();
  }

  // ---------------------------------------------------------------- Man hinh

  function render() {
    const active = document.activeElement && document.activeElement.id;
    document.getElementById('main').replaceChildren(...(state.exam ? view_exam() : view_home()).flat().filter(Boolean));
    if (active && document.getElementById(active)) { document.getElementById(active).focus({ preventScroll: true }); }
  }

  function exam_list(exams) {
    return h('ul', { class: 'run-list' }, exams.map((e) => h('li', null,
      h('div', null, h('strong', null, e.name), h('span', { class: 'hint' }, `Nhận lúc ${new Date(e.created_at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}`)),
      h('div', { class: 'actions' }, button('Mở', { small: true, onclick: () => run_task(async () => { await open_exam(e); render(); scrollTo(0, 0); }) }), icon_button(`Xoá kỳ ${e.name}`, 'trash', { onclick: () => guard(() => delete_exam(e)) })))));
  }

  function view_home() {
    return [
      h('section', { class: 'panel' }, h('h1', { class: 'panel__title' }, 'Bắt đầu chấm'),
        h('ol', { class: 'guide' },
          h('li', null, 'Trên máy tính, trộn đề và để dấu ở ô ', h('strong', null, 'In kèm phiếu tô'), '.'),
          h('li', null, 'Ở kết quả trộn, bấm ', h('strong', null, 'Chấm bằng điện thoại'), ' để hiện mã QR.'),
          h('li', null, 'Mở ứng dụng Camera của điện thoại, quét mã đó. Trang này sẽ mở ra với đáp án có sẵn.')),
        h('p', { class: 'hint' }, 'Đáp án, ảnh và điểm chỉ nằm trên máy đang chấm.'),
        h('div', { class: 'actions' }, h('a', { class: 'btn btn--ghost', href: 'index.html' }, h('span', null, 'Tới trang trộn đề')))),
      state.exams.length ? h('section', { class: 'panel' }, h('h2', { class: 'panel__title' }, 'Các kỳ đã nhận đáp án'), exam_list(state.exams)) : null,
    ];
  }

  function view_exam() {
    const { exam, key } = state, cls = current_class(), papers = class_papers(), others = state.exams.filter((e) => e !== exam);
    const picker = h('select', { class: 'input', id: 'class_picker', onchange: () => guard(async () => { exam.class_id = picker.value; await save_exam(); render(); }) }, exam.classes.map((c) => h('option', { value: c.id }, c.name)));
    picker.value = cls.id;
    const class_field = h('div', { class: 'field grow' }, h('label', { for: 'class_picker' }, 'Đang chấm lớp'), picker);
    return [
      h('section', { class: 'panel' },
        h('div', null, h('h1', { class: 'panel__title' }, exam.name), h('p', { class: 'hint' }, `${key.count} câu trắc nghiệm${key.fills ? `, ${key.fills} câu điền từ` : ''}${key.essays ? `, ${key.essays} câu tự luận` : ''}. Mã đề ${key.codes.join(', ')}.`)),
        h('div', { class: 'inline inline--end' }, class_field, button('Lớp và danh sách tên', { icon: 'edit', onclick: edit_class })),
        h('div', { class: 'actions actions--big' },
          can_stream() ? button('Chấm bằng camera', { icon: 'camera', kind: 'primary', onclick: () => guard(camera_session) }) : null,
          button('Chụp từng phiếu', { icon: 'camera', kind: can_stream() ? 'ghost' : 'primary', onclick: () => guard(async () => grade_files(await pick_files('image/*', { capture: true }))) }),
          button('Chọn ảnh có sẵn', { icon: 'image', onclick: () => guard(async () => grade_files(await pick_files('image/*', { multiple: true }))) })),
        choice('checkbox', 'Lưu ảnh bài chấm', { id: 'keep_photo', checked: state.keep_photo, onchange: (e) => { state.keep_photo = e.target.checked; remember('cham_luu_anh', state.keep_photo ? '1' : '0'); } }, 'Ảnh nằm trên máy này, xem lại từng bài hoặc tải về được. Bỏ chọn thì chỉ lưu điểm.')),
      view_results(exam, key, cls, papers),
      view_settings(exam, key),
      h('section', { class: 'panel' }, h('h2', { class: 'panel__title' }, 'Kỳ khác'), others.length ? exam_list(others) : null,
        h('p', { class: 'hint' }, 'Muốn chấm kỳ khác: quét mã QR của đợt trộn đó.'),
        h('div', { class: 'actions' }, button('Xoá kỳ đang mở', { icon: 'trash', small: true, onclick: () => guard(() => delete_exam(exam)) }))),
    ];
  }

  function view_results(exam, key, cls, papers) {
    const written = T.bubble.written_name(key);
    if (!papers.length) { return h('section', { class: 'panel', id: 'results' }, h('h2', { class: 'panel__title' }, 'Kết quả'), h('p', { class: 'empty-line' }, `${class_title(cls)} chưa có bài nào.`)); }
    const named = cls.students.some(Boolean), done = new Set(papers.map((p) => p.stt));
    const missing = cls.students.flatMap((s, i) => (s && !done.has(i + 1) ? [i + 1] : []));
    const photos = papers.filter((p) => p.photo).length;
    const total_cell = (p) => { const s = B.score_paper(key, exam.settings, p); return s.total === null ? '–' : points(s.total); };
    const row = (p) => {
      const total = h('td', { class: 'num tbl__total' }, total_cell(p)), name = B.student_name(cls, p.stt);
      const essay = written ? h('input', { class: 'input input--cell', id: `tl_${p.id}`, inputmode: 'decimal', autocomplete: 'off', value: p.essay === null ? '' : points(p.essay), 'aria-label': `Điểm ${written.toLowerCase()} số ${p.stt}`, onchange: () => guard(async () => {
        const v = B.read_points(essay.value, exam.settings.max_essay);
        essay.setAttribute('aria-invalid', String(Number.isNaN(v)));
        if (Number.isNaN(v)) { throw new T.UserError(`Điểm ${written.toLowerCase()} số ${p.stt} phải từ 0 đến ${points(exam.settings.max_essay)}.`); }
        p.essay = v;
        await B.db.put('papers', p);
        total.textContent = total_cell(p);
      }) }) : null;
      return h('tr', null, h('th', { scope: 'row', class: 'num' }, String(p.stt)), named && h('td', { class: 'tbl__name' }, name || '–'), total, essay && h('td', { class: 'num' }, essay), h('td', { class: 'num' }, `${B.score_paper(key, exam.settings, p).right}/${key.count}`), h('td', { class: 'num' }, key.codes[p.index]), h('td', null, button('Xem', { small: true, icon: p.photo ? 'image' : 'edit', 'aria-label': `Xem bài số ${p.stt}`, id: `xem_${p.id}`, onclick: () => guard(() => reopen(p)) })));
    };
    const head = (text, num = true) => h('th', { scope: 'col', class: num ? 'num' : null }, text);
    return h('section', { class: 'panel', id: 'results' },
      h('h2', { class: 'panel__title' }, `${class_title(cls)}: ${papers.length} bài`),
      missing.length ? h('p', { class: 'hint' }, `Chưa có bài của ${missing.length} em, số: ${missing.join(', ')}.`) : null,
      h('div', { class: 'table-wrap' }, h('table', { class: 'tbl tbl--score' },
        h('thead', null, h('tr', null, head('STT'), named && head('Tên', false), head('Điểm'), written ? head(written) : null, head('Đúng'), head('Mã đề'), h('td', null))), h('tbody', null, papers.map(row)))),
      h('div', { class: 'actions' },
        button('Tải bảng điểm (.xlsx)', { icon: 'download', kind: 'primary', onclick: () => run_task(async () => save_file(`Bang_diem_${B.file_label(exam, cls)}.xlsx`, await B.build_score_sheet(exam, key, cls, papers), XLSX)) }),
        photos ? button(`Tải ${photos} ảnh bài chấm`, { icon: 'image', onclick: () => guard(() => download_photos(exam, key, cls, papers)) }) : null),
      h('p', { class: 'hint' }, 'Chấm xong hãy tải bảng điểm về ngay. Điện thoại có thể tự xoá dữ liệu của trang lâu ngày không mở.'));
  }

  function view_settings(exam, key) {
    const written = T.bubble.written_name(key);
    const apply = (name, max) => (e) => guard(async () => {
      const v = B.read_points(e.target.value, max), bad = v === null || Number.isNaN(v) || (name === 'max_choice' && v === 0);
      e.target.setAttribute('aria-invalid', String(bad));
      if (bad) { throw new T.UserError(`Điểm tối đa phải là số từ ${name === 'max_choice' ? 'trên ' : ''}0 đến ${max}.`); }
      exam.settings[name] = v;
      await save_exam();
      document.getElementById('results').replaceWith(view_results(exam, key, current_class(), class_papers()));
    });
    const step = h('select', { class: 'input', onchange: () => guard(async () => { exam.settings.step = Number(step.value); await save_exam(); document.getElementById('results').replaceWith(view_results(exam, key, current_class(), class_papers())); }) }, B.STEPS.map((v) => h('option', { value: String(v) }, points(v))));
    step.value = String(exam.settings.step);
    const input = (name, max) => h('input', { class: 'input input--num', inputmode: 'decimal', autocomplete: 'off', value: points(exam.settings[name]), onchange: apply(name, max) });
    return h('section', { class: 'panel' }, h('h2', { class: 'panel__title' }, 'Cách tính điểm'),
      h('div', { class: 'inline' }, field('Trắc nghiệm tối đa', input('max_choice', 100)), written ? field(`${written} tối đa`, input('max_essay', 100)) : null, field('Làm tròn tới', step)),
      h('p', { class: 'hint' }, `Điểm trắc nghiệm = số câu đúng chia ${key.count}, nhân điểm tối đa, rồi làm tròn. Đổi ở đây thì mọi bài được tính lại.`));
  }

  // ---------------------------------------------------------------- Lop, danh sach ten

  async function edit_class() {
    const { exam } = state, cls = current_class();
    const name = h('input', { class: 'input', value: cls.name, maxlength: '60' });
    const list = h('textarea', { class: 'input textarea', rows: '10', spellcheck: 'false' });
    list.value = cls.students.join('\n');
    const errors = h('div', { class: 'form-errors', tabindex: '-1' });
    const count = state.papers.filter((p) => p.class_id === cls.id).length;
    const store = async (target) => {
      const value = name.value.trim(), students = B.read_students(list.value);
      const problem = !value ? 'Chưa ghi tên lớp.' : exam.classes.some((c) => c !== target && c.name.toLowerCase() === value.toLowerCase()) ? 'Đã có lớp trùng tên.' : '';
      if (problem) { errors.replaceChildren(alert_box('danger', problem)); errors.focus(); return false; }
      Object.assign(target, { name: value, students });
      if (!exam.classes.includes(target)) { exam.classes.push(target); }
      exam.class_id = target.id;
      await save_exam();
      return true;
    };
    const result = await dialog({
      title: 'Lớp và danh sách tên',
      body: [errors, field('Tên lớp', name), field('Danh sách tên, mỗi dòng một em (không bắt buộc)', list, 'Dòng thứ 7 là số thứ tự 7. Chép thẳng cột tên từ Excel rồi dán vào đây được.')],
      actions: (close) => [
        exam.classes.length > 1 && !count ? button('Xoá lớp', { icon: 'trash', onclick: () => guard(async () => { exam.classes = exam.classes.filter((c) => c !== cls); exam.class_id = exam.classes[0].id; await save_exam(); close('done'); }) }) : null,
        button('Thêm lớp mới', { icon: 'plus', onclick: () => close('new') }),
        button('Lưu', { kind: 'primary', onclick: () => guard(async () => { if (await store(cls)) { close('done'); } }) }),
      ],
    });
    if (result === 'new') {
      let n = exam.classes.length + 1;
      while (exam.classes.some((c) => c.name === `Lớp ${n}`)) { n++; }
      const added = B.new_class(`Lớp ${n}`);
      exam.classes.push(added);
      exam.class_id = added.id;
      await save_exam();
      render();
      await edit_class();
      return;
    }
    render();
  }

  // ---------------------------------------------------------------- Nhan anh

  const same_stt = (draft) => state.papers.find((p) => p.class_id === draft.class_id && p.stt === draft.stt && p.id !== draft.id);

  /** Doc phieu tren canvas -> {draft, photo} hoac loi cho nguoi dung. */
  async function read_photo(canvas) {
    const read = T.bubble.read_canvas(canvas, state.key);
    if (!read.ok) { throw new T.UserError(read.reason === 'other_exam' ? OTHER_EXAM : NO_SHEET); }
    return { draft: B.draft_of(state.exam, read), photo: await B.to_jpeg(canvas) };
  }

  async function store_paper(draft, photo) {
    const { guesses, ...paper } = draft;
    const old = same_stt(draft), keep = photo && state.keep_photo;
    if (photo) { paper.photo = !!keep; }
    await B.db.put_many([...(keep ? [['photos', { id: paper.id, bytes: photo }]] : []), ['papers', paper]]);
    if (old) { await B.db.remove('photos', old.id); await B.db.remove('papers', old.id); }
    state.papers = [...state.papers.filter((p) => p.id !== paper.id && p !== old), paper];
  }

  async function grade_files(files) {
    if (!files.length) { return; }
    const failed = [], waiting = [];
    let saved = 0;
    await with_busy(async () => {
      try {
        for (let i = 0; i < files.length; i++) {
          if (files.length > 1) { progress(`Đang đọc ảnh ${i + 1}/${files.length}...`); }
          await T.util.next_tick();
          try {
            const item = await read_photo(await B.load_photo(files[i]));
            // Nhieu anh: bai ro rang thi luu luon, bai con nghi ngo moi hoi
            if (files.length > 1 && B.is_clean(item.draft) && !same_stt(item.draft)) { await store_paper(item.draft, item.photo); saved++; } else { waiting.push(item); }
          } catch (e) { if (!(e instanceof T.UserError)) { throw e; } failed.push([files[i].name, e.message]); }
        }
      } finally { progress(''); }
    });
    render();
    if (files.length === 1 && failed.length) { throw new T.UserError(failed[0][1]); }
    let skipped = 0;
    for (const [i, item] of waiting.entries()) { if (await review(item.draft, item.photo, { left: waiting.length - i - 1 })) { saved++; } else { skipped++; } }
    render();
    if (failed.length) {
      await dialog({ title: `${failed.length} ảnh không chấm được`, body: [h('p', null, `Đã lưu ${saved} bài.`), h('ul', { class: 'issues' }, failed.map(([name, message]) => h('li', { class: 'is-error' }, h('strong', null, name), h('div', null, message))))], actions: (close) => [button('Đã hiểu', { kind: 'primary', onclick: () => close() })] });
    } else if (files.length > 1) { toast(`Đã lưu ${saved} bài${skipped ? `, bỏ qua ${skipped} bài` : ''}.`); }
  }

  // ---------------------------------------------------------------- Mot bai

  async function reopen(paper) {
    const saved = paper.photo ? await B.db.get('photos', paper.id) : null;
    await review(structuredClone({ ...paper, guesses: paper.marks.map(() => null) }), saved ? saved.bytes : null, { existing: paper });
    render();
  }

  /** Xem va sua mot bai. @returns {Promise<boolean>} true = da luu */
  async function review(draft, photo, { existing = null, next_label = '', left = 0 } = {}) {
    const { exam, key } = state, cls = exam.classes.find((c) => c.id === draft.class_id) || current_class(), answers = key.answers[draft.index];
    const doubts = draft.marks.flatMap((m, q) => (m === null ? [q] : []));
    const source = photo ? await B.load_photo({ bytes: photo }, Infinity) : null;
    let dirty = !existing;
    const errors = h('div', { class: 'form-errors', tabindex: '-1' });
    const big = h('strong', { class: 'score__value' }), caption = h('span', { class: 'score__label' }), detail = h('span', { class: 'hint' });
    const who = h('span', { class: 'hint', id: 'review_name' });
    const picture = h('div', { class: 'sheet-view' });
    const stt = h('input', { class: 'input input--num', inputmode: 'numeric', autocomplete: 'off', value: draft.stt === null ? '' : String(draft.stt), oninput: () => { dirty = true; read_stt(); } });
    const written = T.bubble.written_name(key).toLowerCase();
    const essay = written ? h('input', { class: 'input input--num', inputmode: 'decimal', autocomplete: 'off', value: draft.essay === null ? '' : points(draft.essay), oninput: () => { dirty = true; const v = B.read_points(essay.value, exam.settings.max_essay); draft.essay = Number.isNaN(v) ? null : v; update(); } }) : null;
    const read_stt = () => {
      const v = /^\d{1,3}$/.test(stt.value.trim()) ? Number(stt.value) : 0;
      draft.stt = v || null;
      const old = v ? same_stt(draft) : null;
      who.textContent = !v ? 'Nhập số thứ tự trong danh sách.' : [B.student_name(cls, v), old ? 'Số này đã có bài.' : ''].filter(Boolean).join('. ');
      return old;
    };
    const update = () => {
      const s = B.score_paper(key, exam.settings, draft), open = draft.marks.filter((m) => m === null).length;
      const blank = draft.marks.flatMap((m, q) => (m === -1 ? [q + 1] : [])), wrong = draft.marks.flatMap((m, q) => (m !== null && m >= 0 && m !== answers[q] ? [q + 1] : []));
      big.textContent = points(s.total === null ? s.choice : s.total);
      caption.textContent = open ? 'Tạm tính' : s.total === null ? 'Điểm trắc nghiệm' : 'Điểm';
      detail.replaceChildren(`Đúng ${s.right}/${key.count}, mã đề ${key.codes[draft.index]}.`, ...(wrong.length ? [h('br', null), `Sai câu ${wrong.join(', ')}.`] : []), ...(blank.length ? [h('br', null), `Bỏ trống câu ${blank.join(', ')}.`] : []));
      if (source) {
        const canvas = h('canvas', { width: source.width, height: source.height });
        canvas.getContext('2d', { willReadFrequently: true }).drawImage(source, 0, 0);
        B.draw_marks(canvas, key, draft);
        const view = B.straighten(canvas, key, draft);
        view.setAttribute('role', 'img');
        view.setAttribute('aria-label', 'Ảnh phiếu đã chấm: vòng xanh là đúng, vòng đỏ là sai, vòng cam đứt nét là đáp án đúng bị bỏ lỡ, khung tím là câu cần chọn lại');
        picture.replaceChildren(view);
      }
    };
    /** Hang nut chon dap an cua mot cau; hai noi cung hien mot cau thi doi theo nhau. */
    const rows = new Map();
    const answer_row = (q, group) => {
      const inputs = [];
      const paint = () => inputs.forEach((n) => { const v = Number(n.value), on = draft.marks[q] === v; n.checked = on; n.parentNode.classList.toggle('is-right', on && v === answers[q]); n.parentNode.classList.toggle('is-wrong', on && v !== answers[q]); });
      const option = (v, label, title) => { const input = h('input', { type: 'radio', name: `${group}_${q}`, value: String(v), 'aria-label': title, onchange: () => { dirty = true; draft.marks[q] = v; rows.get(q).forEach((fn) => fn()); update(); } }); inputs.push(input); return h('label', { class: 'seg' }, input, h('span', null, label)); };
      const node = h('fieldset', { class: 'ans' }, h('legend', null, `Câu ${q + 1}`), h('div', { class: 'ans__row' }, Array.from({ length: key.options }, (_, k) => option(k, T.LETTERS[k], `Chọn ${T.LETTERS[k]}`)), option(-1, 'Trống', 'Bỏ trống hoặc không tính')));
      rows.set(q, [...(rows.get(q) || []), paint]);
      paint();
      return node;
    };
    const check = async () => {
      const open = draft.marks.findIndex((m) => m === null), points_bad = essay && Number.isNaN(B.read_points(essay.value, exam.settings.max_essay));
      const old = read_stt();
      const problems = [draft.stt === null && `Chưa có số thứ tự (từ 1 đến ${B.MAX_STT}).`, open >= 0 && `Còn ${draft.marks.filter((m) => m === null).length} câu chưa chọn, bắt đầu từ câu ${open + 1}.`, points_bad && `Điểm ${written} phải từ 0 đến ${points(exam.settings.max_essay)}.`].filter(Boolean);
      if (problems.length) { errors.replaceChildren(alert_box('danger', problems.map((p) => h('p', null, p)))); errors.focus(); return false; }
      errors.replaceChildren();
      return !old || confirm_dialog('Thay bài đã có?', `Số ${draft.stt}${B.student_name(cls, draft.stt) ? ` (${B.student_name(cls, draft.stt)})` : ''} đã có bài ${B.score_paper(key, exam.settings, old).right}/${key.count} câu đúng. Nếu một em tô nhầm số thì chọn Không rồi sửa lại số thứ tự.`, 'Thay bài cũ');
    };
    read_stt();
    const body = [
      errors,
      h('div', { class: 'score', role: 'status' }, h('div', { class: 'score__main' }, caption, big), detail),
      h('div', { class: 'inline' }, h('div', null, field('Số thứ tự', stt), who), essay && field(`Điểm ${written} (tối đa ${points(exam.settings.max_essay)})`, essay)),
      doubts.length ? h('div', { class: 'doubts' }, alert_box('warn', `${doubts.length} câu tô không rõ, có khung tím trên ảnh. Nhìn phiếu rồi chọn lại.`), doubts.map((q) => h('div', null, answer_row(q, 'nghi'), draft.guesses[q] >= 0 && h('p', { class: 'hint' }, `Đậm nhất là ô ${T.LETTERS[draft.guesses[q]]}.`)))) : null,
      source ? picture : h('p', { class: 'hint' }, 'Bài này không lưu ảnh.'),
      h('details', { class: 'more' }, h('summary', null, 'Sửa đáp án từng câu'), h('div', { class: 'ans-list' }, draft.marks.map((_, q) => answer_row(q, 'sua')))),
    ];
    stt.setAttribute('aria-describedby', who.id);
    update();
    const result = await dialog({
      title: existing ? `Bài số ${existing.stt}` : left ? `Xem lại bài (còn ${left} bài sau)` : 'Kết quả', wide: true, body,
      can_close: async () => !dirty || confirm_dialog(existing ? 'Bỏ thay đổi?' : 'Bỏ bài này?', existing ? 'Bài này có thay đổi chưa lưu.' : 'Điểm và ảnh của bài này chưa được lưu.', existing ? 'Bỏ thay đổi' : 'Bỏ bài này'),
      actions: (close, leave) => [
        existing && button('Xoá bài', { icon: 'trash', onclick: () => guard(async () => { if (await confirm_dialog('Xoá bài này?', `Điểm và ảnh của số ${existing.stt} sẽ bị xoá khỏi máy này.`, 'Xoá bài')) { await B.db.remove('photos', existing.id); await B.db.remove('papers', existing.id); state.papers = state.papers.filter((p) => p !== existing); close('removed'); } }) }),
        existing && existing.photo && button('Tải ảnh', { icon: 'download', onclick: () => guard(() => hand_over([existing], cls)) }),
        !existing && button('Bỏ bài này', { onclick: leave }),
        button(next_label || (left ? 'Lưu, xem bài sau' : 'Lưu'), { kind: 'primary', onclick: () => guard(async () => { if (await check()) { await store_paper(draft, existing ? null : photo); close('saved'); } }) }),
      ],
    });
    return result === 'saved';
  }

  // ---------------------------------------------------------------- Camera truc tiep

  /** Dua phieu vao khung la tu doc. Nhan khi hai lan doc lien tiep giong nhau; con cau nghi ngo thi doi lau hon mot chut. */
  async function camera_session() {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } }); }
    catch (e) {
      const why = { NotAllowedError: 'Trình duyệt chưa được phép dùng camera. Hãy cho phép trong cài đặt trang.', NotFoundError: 'Máy này không có camera.', NotReadableError: 'Camera đang được ứng dụng khác dùng.' }[e.name] || 'Không mở được camera.';
      throw new T.UserError(`${why} Có thể dùng nút "Chụp từng phiếu" thay thế.`);
    }
    const video = h('video', { class: 'camera__video', playsinline: true, autoplay: true });
    video.muted = true;
    video.srcObject = stream;
    const status = h('p', { class: 'camera__status', role: 'status' }, 'Đưa cả bốn góc đen của phiếu vào khung hình.');
    const count = h('span', { class: 'camera__count' });
    const node = h('dialog', { class: 'camera', 'aria-label': 'Chấm bằng camera' }, video, h('div', { class: 'camera__bar' }, count, button('Xong', { onclick: () => node.close() })), status);
    node.addEventListener('close', () => { stream.getTracks().forEach((t) => t.stop()); document.getElementById('toasts').append(...node.querySelectorAll('.toast')); node.remove(); render(); });
    document.body.append(node);
    node.showModal();
    const show_count = () => { count.textContent = `${class_title(current_class())}: ${class_papers().length} bài`; };
    show_count();
    const canvas = document.createElement('canvas'), g = canvas.getContext('2d', { willReadFrequently: true });
    const sign = (read) => [read.index, read.digits, read.answers.map((a) => a.state[0] + a.answer)].join();
    let last = '', streak = 0, tries = 0, gone = 0, done = '';
    const tell = (text) => { if (status.textContent !== text) { status.textContent = text; } };
    while (node.isConnected) {
      await new Promise((resolve) => setTimeout(resolve, 60));
      if (!video.videoWidth || document.hidden) { continue; }
      const scale = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      g.drawImage(video, 0, 0, canvas.width, canvas.height);
      const read = T.bubble.read_canvas(canvas, state.key);
      if (!read.ok) {
        last = ''; streak = 0;
        if (++gone >= 3) { tries = 0; done = ''; }
        if (gone >= 3 || read.reason === 'other_exam') { tell(read.reason === 'other_exam' ? OTHER_EXAM : 'Đưa cả bốn góc đen của phiếu vào khung hình.'); }
        continue;
      }
      gone = 0;
      const mark = sign(read);
      if (mark === done) { tell('Bài này đã lưu. Đổi sang phiếu khác.'); continue; }
      streak = mark === last ? streak + 1 : 1;
      last = mark;
      tries++;
      tell('Đang đọc, giữ yên máy...');
      const clear = !read.digits.includes(-1) && read.answers.every((a) => a.state !== 'doubt');
      if (!(clear && streak >= 2) && !(streak >= 4) && tries < 12) { continue; }
      if (navigator.vibrate) { navigator.vibrate(60); }
      const draft = B.draft_of(state.exam, read);
      await review(draft, await B.to_jpeg(canvas), { next_label: 'Lưu, chấm bài tiếp' });
      done = mark; last = ''; streak = 0; tries = 0;
      show_count();
    }
  }

  // ---------------------------------------------------------------- Lay anh ve

  /** Dien thoai co nut chia se thi mo bang chia se (luu vao Thu vien anh, gui Zalo); khong thi tai xuong. */
  async function hand_over(papers, cls) {
    const { exam, key } = state, files = [];
    for (const p of papers) { const data = await B.export_photo(exam, key, p, true); if (data) { files.push(new File([data], B.photo_name(key, exam.settings, cls, p), { type: 'image/jpeg' })); } }
    if (!files.length) { throw new T.UserError('Không tìm thấy ảnh đã lưu của bài này.'); }
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files })) {
      try { await navigator.share({ files }); return; } catch (e) { if (e.name === 'AbortError') { return; } }
    }
    files.forEach((f) => save_file(f.name, f, 'image/jpeg'));
  }

  async function download_photos(exam, key, cls, papers) {
    const marked = choice('checkbox', 'Vẽ kết quả chấm lên ảnh', { checked: true }, 'Vòng xanh là đúng, vòng đỏ là sai, vòng cam đứt nét là đáp án đúng, điểm ghi vào khung Điểm. Bỏ chọn thì lấy ảnh gốc.');
    const size = papers.filter((p) => p.photo).length;
    const go = await dialog({ title: `Tải ${size} ảnh bài chấm`, body: [h('p', null, 'Các ảnh nằm trong một file .zip, tên file gồm số thứ tự, tên, mã đề và điểm.'), marked], actions: (close) => [button('Thôi', { onclick: () => close(null) }), button('Tải ảnh', { icon: 'download', kind: 'primary', onclick: () => close({ marked: marked.querySelector('input').checked }) })] });
    if (!go) { return; }
    await with_busy(async () => {
      try { save_file(`Anh_bai_${B.file_label(exam, cls)}.zip`, await B.build_photo_zip(exam, key, cls, papers, go.marked, (i, n) => progress(`Đang gom ảnh ${i + 1}/${n}...`)), 'application/zip'); } finally { progress(''); }
    });
  }

  // ---------------------------------------------------------------- Khoi dong

  function apply_theme(theme) { document.documentElement.dataset.theme = theme; }

  async function start() {
    T.ui.show_unit_name();
    let theme = recall('theme');
    apply_theme(theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
    document.getElementById('tools').append(icon_button('Đổi giao diện sáng, tối', 'theme', { onclick: () => { theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; apply_theme(theme); remember('theme', theme); } }));
    if (!('CompressionStream' in root) || !String.prototype.toWellFormed) {
      document.getElementById('main').replaceChildren(alert_box('danger', 'Trình duyệt này quá cũ. Hãy cập nhật Chrome hoặc Safari rồi mở lại.'));
      return;
    }
    const persistent = await B.db.open();
    state.keep_photo = recall('cham_luu_anh') !== '0';
    state.exams = (await B.db.all('exams')).sort((a, b) => b.created_at.localeCompare(a.created_at));
    const last = state.exams.find((e) => e.id === recall('cham_ky'));
    if (last) { await open_exam(last); }
    await take_link();
    addEventListener('hashchange', async () => { if (location.hash.length < 13) { return; } if (document.querySelector('dialog[open]')) { toast('Hãy đóng bài đang xem rồi quét lại mã QR.', { kind: 'danger' }); return; } await take_link(); render(); scrollTo(0, 0); });
    render();
    if (!persistent) { toast('Trình duyệt không cho lưu dữ liệu (có thể đang ở cửa sổ ẩn danh). Đóng trang là mất điểm, hãy tải bảng điểm trước khi đóng.', { kind: 'danger', time: 15000 }); }
  }

  start().catch((e) => { console.error(e); document.getElementById('main').replaceChildren(alert_box('danger', `Không khởi động được: ${e.message}`)); });
})(globalThis);
