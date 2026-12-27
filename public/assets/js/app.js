/** Man hinh chinh: 1. Câu hỏi  2. Phôi đề  3. Trộn và tải. */
(function (root) {
  'use strict';
  const T = root.TronDe;
  const { h, icon, button, icon_button, field, choice, alert_box, toast, dialog, confirm_dialog, pick_file, save_file, content_nodes, blank_nodes, rich_field, format_bar } = T.ui;
  const { new_id, content_text } = T.util;
  const { is_essay, is_fill, is_pinned, kind_of } = T.mixer;

  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const STEPS = [['cau-hoi', 'Câu hỏi'], ['phoi', 'Phôi đề'], ['tron', 'Trộn và tải']];
  const BUILTIN_ID = T.store.BUILTIN_ID;
  const KEEP_LABELS = { none: 'Đảo tất cả đáp án', last: 'Giữ đáp án cuối ở cuối', all: 'Giữ nguyên thứ tự đáp án' };

  const state = {
    step: 'cau-hoi', sets: [], templates: [], runs: [], set_id: null, template_id: BUILTIN_ID, run_id: null,
    filter: 'all', scans: new Map(), exams: new Map(), busy: false, stale: false,
    config: { count: 4, first: '101', codes: '101, 102, 103, 104', counts: {}, same_questions: true, shuffle_questions: true, shuffle_options: true, show_sections: true, max_per_row: 4, bubble_sheet: true, grade_url: '', seed: '', name: '' },
  };

  const current_set = () => state.sets.find((s) => s.id === state.set_id) || null;
  const current_template = () => state.templates.find((t) => t.id === state.template_id) || state.templates[0];
  const section_names = (set) => [...new Set(set.questions.map((q) => q.section))];

  // ---------------------------------------------------------------- Luu

  const channel = 'BroadcastChannel' in root ? new BroadcastChannel('tron_de') : null;

  function load_prefs() {
    try {
      const p = JSON.parse(localStorage.getItem('tron_de_prefs') || '{}');
      Object.assign(state.config, p.config || {}, { seed: '' });
      state.set_id = p.set_id || null;
      state.template_id = p.template_id || BUILTIN_ID;
    } catch { /* tuy chon hong thi dung mac dinh */ }
  }
  function save_prefs() {
    try { localStorage.setItem('tron_de_prefs', JSON.stringify({ config: state.config, set_id: state.set_id, template_id: state.template_id })); } catch { /* khong bat buoc */ }
  }

  async function save(store, value) {
    try { await T.store.put(store, value); if (channel) { channel.postMessage('changed'); } return true; }
    catch (e) { toast(`Chưa lưu được: ${e && e.name === 'QuotaExceededError' ? 'trình duyệt đã hết chỗ lưu. Hãy xoá bớt đợt trộn cũ.' : 'trình duyệt từ chối ghi.'} Nên tải bản sao lưu ngay.`, { kind: 'danger', time: 10000 }); return false; }
  }

  async function save_set(set) {
    set.updated_at = new Date().toISOString();
    set.images = T.exporter.used_images(set);
    const used = new Set(set.questions.map((q) => q.group));
    for (const id of Object.keys(set.groups)) { if (!used.has(id)) { delete set.groups[id]; } }
    return save('sets', set);
  }

  async function load_all() {
    [state.sets, state.templates, state.runs] = await Promise.all(['sets', 'templates', 'runs'].map(T.store.all));
    state.sets.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    state.runs.sort((a, b) => b.created_at.localeCompare(a.created_at));
    const defaults = T.samples.SAMPLE_VALUES, { same_values } = T.store;
    let builtin = state.templates.find((t) => t.id === BUILTIN_ID);
    if (!builtin) {
      builtin = { id: BUILTIN_ID, name: 'Phôi mẫu', bytes: await T.samples.sample_template_docx(), values: { ...defaults }, defaults: { ...defaults } };
      state.templates.push(builtin);
      await T.store.put('templates', builtin);
    } else if (builtin.defaults && !same_values(builtin.defaults, defaults)) {
      // cau_hinh.js vua doi: phoi mau chua ai dien rieng thi theo gia tri moi
      if (same_values(builtin.values, builtin.defaults)) { builtin.values = { ...defaults }; }
      builtin.defaults = { ...defaults };
      await T.store.put('templates', builtin);
    }
    state.templates.sort((a, b) => (a.id === BUILTIN_ID ? -1 : b.id === BUILTIN_ID ? 1 : a.name.localeCompare(b.name, 'vi')));
    for (const t of state.templates) { if (!state.scans.has(t.id)) { state.scans.set(t.id, await T.template.scan_template(t.bytes)); } }
    if (!current_set()) { state.set_id = state.sets.length ? state.sets[0].id : null; }
    if (!state.templates.some((t) => t.id === state.template_id)) { state.template_id = BUILTIN_ID; }
    if (!state.runs.some((r) => r.id === state.run_id)) { state.run_id = null; }
  }

  /** Bao loi bang loi nguoi doc hieu duoc. */
  async function guard(fn) {
    try { return await fn(); }
    catch (e) {
      if (!(e instanceof T.UserError)) { console.error(e); }
      toast(e instanceof T.UserError ? e.message : `Có lỗi: ${e.message}`, { kind: 'danger', time: 9000 });
      return undefined;
    }
  }
  /** Khoa nut trong luc may tinh toan. Khong bao gio boc hop chon file hay hop thoai: nguoi dung se khong bam duoc. */
  async function with_busy(fn) {
    if (state.busy) { return undefined; }
    state.busy = true;
    document.body.classList.add('is-busy');
    try { return await fn(); } finally { state.busy = false; document.body.classList.remove('is-busy'); }
  }
  const run_task = (fn) => guard(() => with_busy(fn));

  /** Ban moi nhat cua bo cau hoi, ke ca khi cua so khac vua sua trong luc hop thoai o day dang mo. */
  async function live_set(id) {
    if (state.stale) { state.stale = false; await load_all(); }
    return state.sets.find((s) => s.id === id) || null;
  }

  // ---------------------------------------------------------------- Khung

  function render() {
    save_prefs();
    const set = current_set();
    const checks = set ? T.parser.check_questions(set.questions) : [];
    const bad = checks.filter((c) => c.errors.length).length;
    const template = current_template();
    const status = {
      'cau-hoi': !set || !set.questions.length ? 'Chưa có câu nào' : bad ? `${bad} câu cần sửa` : `${set.questions.length} câu`,
      phoi: template.name,
      tron: state.runs.length ? `${state.runs.length} đợt đã trộn` : 'Chưa trộn',
    };
    const active = document.activeElement && document.activeElement.id;
    document.getElementById('steps').replaceChildren(...STEPS.map(([id, label], i) => h('li', null,
      h('a', { href: `#${id}`, id: `step_${id}`, class: 'step', 'aria-current': state.step === id ? 'step' : null },
        h('span', { class: 'step__no', 'aria-hidden': 'true' }, String(i + 1)), h('span', { class: 'step__text' }, h('span', { class: 'step__label' }, label), h('span', { class: `step__status${id === 'cau-hoi' && bad ? ' is-bad' : ''}` }, status[id]))))));
    const main = document.getElementById('main');
    main.replaceChildren(...{ 'cau-hoi': () => view_questions(set, checks, bad), phoi: view_templates, tron: () => view_mix(set, bad) }[state.step]());
    if (active && document.getElementById(active)) { document.getElementById(active).focus({ preventScroll: true }); }
  }

  function go(step) { if (location.hash === `#${step}`) { render(); } else { location.hash = step; } }

  // ---------------------------------------------------------------- 1. Cau hoi

  function view_questions(set, checks, bad) {
    const import_buttons = (kind) => [
      button('Nhập từ file Word, Excel', { icon: 'upload', kind, onclick: import_from_file }),
      button('Dán văn bản', { icon: 'paste', onclick: import_from_text }),
      button('Tự nhập câu hỏi', { icon: 'plus', onclick: () => edit_question(null) }),
    ];
    const samples = h('p', { class: 'sample-line' }, 'File mẫu để điền: ',
      h('button', { type: 'button', class: 'link', onclick: () => run_task(async () => save_file('mau_cau_hoi.docx', await T.samples.sample_questions_docx(), DOCX)) }, 'mẫu Word'), ', ',
      h('button', { type: 'button', class: 'link', onclick: () => run_task(async () => save_file('mau_cau_hoi.xlsx', await T.samples.sample_questions_xlsx(), XLSX)) }, 'mẫu Excel'), '.');
    if (!set) {
      return [h('section', { class: 'panel empty' },
        h('h1', null, 'Bắt đầu từ bộ câu hỏi'),
        h('p', null, 'Nhập một file câu hỏi có sẵn, hoặc tự soạn ngay tại đây. Dữ liệu chỉ lưu trong trình duyệt này, không gửi đi đâu.'),
        h('div', { class: 'actions' }, import_buttons('primary')), samples,
        h('p', { class: 'sample-line' }, 'Muốn xem thử trước? ', h('button', { type: 'button', class: 'link', onclick: add_sample_set }, 'Mở bộ 16 câu giáo lý mẫu'), '.'))];
    }
    const warned = checks.filter((c) => !c.errors.length && c.warnings.length).length;
    const match = {
      all: () => true, bad: ({ check }) => check.errors.length > 0, warn: ({ check }) => !check.errors.length && check.warnings.length > 0,
      pinned: ({ q }) => is_pinned(q), fill: ({ q }) => is_fill(q), essay: ({ q }) => is_essay(q),
    };
    const filters = [['all', 'Tất cả', set.questions.length], ['bad', 'Cần sửa', bad], ['warn', 'Nên xem lại', warned],
      ['pinned', 'Cố định', set.questions.filter(is_pinned).length], ['fill', 'Điền từ', set.questions.filter(is_fill).length], ['essay', 'Tự luận', set.questions.filter(is_essay).length]];
    if (!filters.some(([id, , n]) => id === state.filter && n)) { state.filter = 'all'; }
    const shown = set.questions.map((q, i) => ({ q, i, check: checks[i] })).filter(match[state.filter]);
    const picker = h('select', { class: 'input', id: 'set_picker', 'aria-label': 'Bộ câu hỏi đang mở', value: set.id, onchange: (e) => { state.set_id = e.target.value; state.filter = 'all'; state.config.counts = {}; render(); } },
      state.sets.map((s) => h('option', { value: s.id }, `${s.name} (${s.questions.length} câu)`)));
    const list = [];
    let section = null, group = '';
    for (const { q, i, check } of shown) {
      if (q.section !== section) { section = q.section; group = ''; if (section) { list.push(h('h2', { class: 'q-section' }, section)); } }
      if (q.group !== group) {
        group = q.group;
        if (group && set.groups[group]) { list.push(h('div', { class: 'q-lead' }, h('span', { class: 'badge badge--brand' }, 'Đoạn dẫn chung'), content_nodes(set.groups[group].lead, set.images))); }
      }
      list.push(question_card(set, q, i, check));
    }
    return [
      h('section', { class: 'panel' },
        h('div', { class: 'bar' }, picker,
          button('Đổi tên', { icon: 'edit', onclick: () => rename(set, 'sets') }), button('Bộ mới', { icon: 'plus', onclick: new_set }), button('Xoá bộ', { icon: 'trash', onclick: () => delete_set(set) })),
        h('div', { class: 'actions' }, import_buttons(set.questions.length && !bad ? 'ghost' : 'primary')), samples),
      set.questions.length ? h('div', { class: 'tabs', role: 'group', 'aria-label': 'Lọc câu hỏi' }, filters.filter(([id, , n]) => id === 'all' || n).map(([id, label, n]) => h('button', {
        type: 'button', class: 'tab', id: `filter_${id}`, 'aria-pressed': String(state.filter === id), onclick: () => { state.filter = id; render(); },
      }, label, h('span', { class: 'tab__count' }, String(n))))) : h('p', { class: 'empty-line' }, 'Bộ này chưa có câu nào.'),
      h('div', { class: 'q-list' }, list),
      set.questions.length ? h('div', { class: 'next' }, bad ? alert_box('warn', `Còn ${bad} câu cần sửa trước khi trộn được.`) : button('Tiếp: chọn phôi đề', { kind: 'primary', onclick: () => go('phoi') })) : null,
    ].filter(Boolean);
  }

  function question_card(set, q, i, check) {
    return h('article', { class: `q${check.errors.length ? ' q--bad' : ''}`, 'aria-label': `Câu ${i + 1}` },
      h('div', { class: 'q__no' }, String(i + 1)),
      h('div', { class: 'q__main' },
        (is_pinned(q) || q.kind) && h('p', { class: 'q__tags' }, is_fill(q) && h('span', { class: 'badge' }, 'Điền từ'), is_essay(q) && h('span', { class: 'badge' }, 'Tự luận'), is_pinned(q) && h('span', { class: 'badge badge--brand' }, q.place ? `Luôn là câu ${q.place} trong đề` : 'Luôn có trong đề')),
        h('div', { class: 'q__stem' }, q.stem.length ? (is_fill(q) ? blank_nodes : content_nodes)(q.stem, set.images) : h('em', null, 'Chưa có nội dung')),
        q.options.length > 0 && h('ol', { class: 'q__options' }, q.options.map((o, k) => h('li', { class: k === q.correct ? 'is-correct' : null },
          h('span', { class: 'q__letter' }, `${T.LETTERS[k]}.`), h('div', null, o.length ? content_nodes(o, set.images) : h('em', null, 'trống')), k === q.correct && h('span', { class: 'q__tick' }, icon('check'), h('span', { class: 'sr-only' }, 'đáp án đúng'))))),
        is_essay(q) && q.guide.length > 0 && h('div', { class: 'q__guide' }, h('strong', null, 'Gợi ý chấm'), content_nodes(q.guide, set.images)),
        is_essay(q) && h('p', { class: 'q__note' }, q.lines ? `Chừa ${q.lines} dòng kẻ để làm bài` : 'Không chừa dòng kẻ'),
        q.keep !== 'none' && h('p', { class: 'q__note' }, KEEP_LABELS[q.keep]),
        check.errors.map((m) => h('p', { class: 'q__error' }, icon('alert'), m)),
        check.warnings.map((m) => h('p', { class: 'q__warn' }, icon('info'), m))),
      h('div', { class: 'q__tools' }, icon_button(`${is_pinned(q) ? 'Bỏ cố định' : 'Cố định'} câu ${i + 1}`, 'pin', { id: `pin_${q.id}`, class: `icon-btn${is_pinned(q) ? ' is-on' : ''}`, onclick: () => toggle_pin(set, q) }),
        icon_button(`Sửa câu ${i + 1}`, 'edit', { id: `edit_${q.id}`, onclick: () => edit_question(q) }), icon_button(`Xoá câu ${i + 1}`, 'trash', { onclick: () => delete_question(set, q) })));
  }

  /** Bat / tat "Luôn có trong đề". Cau dang giu so thu tu thi cho hoan tac, vi so do se mat. */
  async function toggle_pin(set, q) {
    const { place } = q;
    if (is_pinned(q)) { delete q.pin; delete q.place; } else { q.pin = true; }
    await save_set(set);
    render();
    if (!place) { return; }
    toast(`Câu ${set.questions.indexOf(q) + 1} không còn cố định ở số ${place}.`, { action: 'Hoàn tác', time: 10000, on_action: async () => {
      const live = await live_set(set.id);
      const again = live && live.questions.find((x) => x.id === q.id);
      if (!again) { return; }
      Object.assign(again, { pin: true, place });
      await save_set(live);
      render();
    } });
  }

  async function add_sample_set() {
    await run_task(async () => {
      const file = new File([await T.samples.sample_questions_docx()], 'mau.docx');
      const { questions, groups, images } = await T.exporter.import_questions(file);
      await create_set('Bộ câu hỏi mẫu', { questions, groups, images });
      render();
    });
  }

  async function create_set(name, { questions = [], groups = {}, images = {} } = {}) {
    const set = { id: new_id(), name, questions, groups, images };
    await save_set(set);
    state.sets.push(set);
    state.sets.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    state.set_id = set.id;
    state.filter = 'all';
    state.config.counts = {};
    return set;
  }

  async function ask_name(title, value, yes) {
    const input = h('input', { class: 'input', value, maxlength: '120', autofocus: '' });
    const error = h('p', { class: 'field-error', role: 'alert' });
    return dialog({
      title, body: [field('Tên', input), error],
      actions: (close) => {
        const done = () => { if (input.value.trim()) { close(input.value.trim()); } else { error.textContent = 'Hãy ghi tên.'; input.focus(); } };
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); done(); } });
        return [button('Huỷ', { onclick: () => close() }), button(yes, { kind: 'primary', onclick: done })];
      },
    });
  }

  async function rename(opened, store) {
    const name = await ask_name('Đổi tên', opened.name, 'Lưu tên');
    if (!name) { return; }
    const item = store === 'sets' ? await live_set(opened.id) : opened;
    if (!item) { return; }
    item.name = name;
    await (store === 'sets' ? save_set(item) : save(store, item));
    render();
  }

  async function new_set() {
    const name = await ask_name('Tạo bộ câu hỏi mới', '', 'Tạo bộ');
    if (name) { await create_set(name); render(); }
  }

  async function delete_set(set) {
    if (!await confirm_dialog('Xoá bộ câu hỏi?', `Bộ "${set.name}" có ${set.questions.length} câu sẽ bị xoá khỏi trình duyệt này và không lấy lại được. Các đợt đã trộn từ bộ này vẫn còn.`, 'Xoá bộ')) { return; }
    await T.store.remove('sets', set.id);
    state.sets = state.sets.filter((s) => s !== set);
    state.set_id = state.sets.length ? state.sets[0].id : null;
    render();
  }

  async function delete_question(set, q) {
    const index = set.questions.indexOf(q);
    const group = q.group && set.groups[q.group] ? structuredClone(set.groups[q.group]) : null;
    const images = { ...set.images };
    set.questions.splice(index, 1);
    await save_set(set);
    render();
    toast(`Đã xoá câu ${index + 1}.`, { action: 'Hoàn tác', time: 10000, on_action: async () => {
      const live = await live_set(set.id);
      if (!live) { return; }
      live.questions.splice(index, 0, q);
      if (group && !live.groups[q.group]) { live.groups[q.group] = group; }
      live.images = { ...images, ...live.images };
      await save_set(live);
      render();
    } });
  }

  // ---- Nhap

  const title_of = (file) => file.name.replace(/\.[^.]+$/, '').replace(/[_\s]+/g, ' ').trim() || file.name;

  function import_from_file() {
    return guard(async () => {
      const file = await pick_file('.docx,.xlsx,.doc,.xls');
      if (!file) { return; }
      const parsed = await with_busy(() => T.exporter.import_questions(file));
      if (parsed) { await review_import(parsed, title_of(file)); }
    });
  }

  async function import_from_text() {
    const area = h('textarea', { class: 'input textarea', rows: '14', spellcheck: 'false', autofocus: '' });
    const text = await dialog({
      title: 'Dán câu hỏi', wide: true,
      body: [field('Nội dung', area, 'Mỗi câu bắt đầu bằng "Câu 1.", đáp án bằng A. B. C. D. Đặt dấu * trước đáp án đúng, hoặc ghi "Đáp án: B" ở dòng dưới.'),
        h('pre', { class: 'example' }, 'Câu 1. Chúa Giêsu sinh ra tại đâu?\nA. Nadarét\n*B. Bêlem\nC. Giêrusalem\nD. Caphácnaum\n\nCâu 2. [Cố định] Câu này có trong mọi mã đề...\nCâu 3. [Cố định số 5] Câu này luôn là câu số 5...\nCâu 4. [Điền từ] Nhân danh [Cha] và [Con] và [Thánh Thần].\nCâu 5. [Tự luận, 6 dòng] Em hãy kể tên bảy Bí tích.\nGợi ý: chỉ in ở file đáp án')],
      actions: (close) => [button('Huỷ', { onclick: () => close() }), button('Đọc câu hỏi', { kind: 'primary', onclick: () => close(area.value) })],
    });
    if (text && text.trim()) { await guard(() => review_import({ images: {}, ...T.parser.parse_text(text) }, 'Bộ câu hỏi mới')); }
  }

  async function review_import(parsed, name) {
    if (!parsed.questions.length) { throw new T.UserError('Không tìm thấy câu hỏi nào. Mỗi câu cần bắt đầu bằng "Câu 1.", "Câu 2."... Hãy tải file mẫu để đối chiếu.'); }
    const set = current_set();
    const checks = T.parser.check_questions(parsed.questions);
    const bad = checks.filter((c) => c.errors.length).length;
    const essays = parsed.questions.filter(is_essay).length, fills = parsed.questions.filter(is_fill).length;
    const sizes = [[parsed.questions.length - essays - fills, 'câu trắc nghiệm có đáp án đúng'], [fills, 'câu điền từ'], [essays, 'câu tự luận']].filter(([n]) => n).map(([n, name]) => `${n} ${name}`).join(', ');
    const name_input = h('input', { class: 'input', value: name, maxlength: '120', 'aria-label': 'Tên bộ mới' });
    const add_to = h('input', { type: 'radio', name: 'import_to', value: 'add', checked: !!set });
    const issues = checks.flatMap((c, i) => [...c.errors.map((m) => [i, m, 'error']), ...c.warnings.map((m) => [i, m, 'warn'])]);
    const target = await dialog({
      title: `Đọc được ${parsed.questions.length} câu`, wide: true,
      body: [
        bad ? alert_box('warn', `${parsed.questions.length - bad} câu dùng được ngay, ${bad} câu cần sửa. Vẫn nhập được, rồi sửa từng câu trên màn hình.`) : alert_box('ok', essays || fills ? `Tất cả các câu đều dùng được: ${sizes}.` : 'Tất cả các câu đều đủ đáp án và có đáp án đúng.'),
        parsed.notes.map((n) => alert_box('info', n)),
        issues.length ? h('ul', { class: 'issues' }, issues.slice(0, 200).map(([i, m, kind]) => h('li', { class: `is-${kind}` }, h('strong', null, `Câu ${i + 1}`), ` ${content_text(parsed.questions[i].stem).replace(/\s+/g, ' ').slice(0, 50)}`, h('br'), m))) : null,
        h('fieldset', { class: 'fieldset' }, h('legend', null, 'Đưa vào đâu?'),
          set && h('label', { class: 'choice' }, add_to, h('span', { class: 'choice__label' }, `Thêm vào bộ đang mở: ${set.name}`)),
          h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'import_to', value: 'new', checked: !set }), h('span', { class: 'choice__label' }, 'Tạo bộ mới, tên:')), name_input),
      ],
      actions: (close) => [button('Huỷ', { onclick: () => close() }), button(`Nhập ${parsed.questions.length} câu`, { kind: 'primary', onclick: () => close(set && add_to.checked ? 'add' : 'new') })],
    });
    if (!target) { return; }
    const live = target === 'add' ? await live_set(set.id) : null;
    if (live) {
      live.questions.push(...parsed.questions);
      Object.assign(live.groups, parsed.groups);
      Object.assign(live.images, parsed.images);
      await save_set(live);
    } else { await create_set(name_input.value.trim() || name, parsed); }
    state.filter = bad ? 'bad' : 'all';
    render();
    toast(`Đã nhập ${parsed.questions.length} câu.`);
  }

  // ---- Sua cau

  async function edit_question(q) {
    const set = current_set() || await create_set('Bộ câu hỏi mới');
    const last = set.questions[set.questions.length - 1];
    const draft = structuredClone(q || { id: new_id(), section: last ? last.section : '', group: '', stem: [], options: [], correct: -1, keep: 'none', ...(last && last.kind ? { kind: last.kind } : {}) });
    const images = { ...set.images };
    let auto_keep = !q; // cau moi: tu dat "giu thu tu" theo noi dung, cho toi khi nguoi dung tu chon

    const stem = rich_field('Nội dung câu hỏi', draft.stem, images);
    if (!q) { stem.setAttribute('autofocus', ''); }
    const options_box = h('div', { class: 'opt-list', role: 'radiogroup', 'aria-label': 'Đáp án, chọn ô tròn ở đáp án đúng' });
    let options = (draft.options.length ? draft.options : [[], [], [], []]).map((o) => rich_field('Đáp án', o, images));
    let correct = draft.correct;
    const draw_options = () => {
      options_box.replaceChildren(...options.map((box, k) => {
        box.setAttribute('aria-label', `Đáp án ${T.LETTERS[k]}`);
        return h('div', { class: 'opt' },
          h('label', { class: 'opt__pick' }, h('input', { type: 'radio', name: 'correct', checked: k === correct, 'aria-label': `${T.LETTERS[k]} là đáp án đúng`, onchange: () => { correct = k; } }), h('span', null, T.LETTERS[k])),
          box, icon_button(`Bỏ đáp án ${T.LETTERS[k]}`, 'close', { disabled: options.length <= 2, onclick: () => { options.splice(k, 1); correct = correct === k ? -1 : correct > k ? correct - 1 : correct; draw_options(); } }));
      }), options.length < T.MAX_OPTIONS ? button('Thêm đáp án', { icon: 'plus', small: true, onclick: () => { options.push(rich_field('Đáp án', [], images)); draw_options(); options[options.length - 1].focus(); } }) : '');
    };
    draw_options();
    const keep = h('select', { class: 'input', value: draft.keep, onchange: () => { auto_keep = false; } }, Object.entries(KEEP_LABELS).map(([v, label]) => h('option', { value: v }, label)));
    options_box.addEventListener('focusout', () => { if (auto_keep) { keep.value = T.parser.detect_keep(options.map((o) => o.get_content())); } });
    const list_id = `s_${draft.id}`;
    const section = h('input', { class: 'input', value: draft.section, list: list_id, maxlength: '200' });
    const group_ids = [...new Set(set.questions.map((x) => x.group).filter(Boolean))];
    const lead = rich_field('Đoạn dẫn chung', draft.group ? set.groups[draft.group].lead : [], images);
    const lead_box = h('div', { class: 'field' }, h('span', { class: 'label' }, 'Đoạn dẫn chung'), lead, h('p', { class: 'hint' }, 'Sửa ở đây sẽ đổi cho mọi câu trong nhóm.'));
    const group = h('select', { class: 'input', value: draft.group, onchange: () => {
      lead_box.hidden = !group.value;
      lead.replaceChildren(...content_nodes(group.value && group.value !== 'new' ? set.groups[group.value].lead : [], images));
    } }, h('option', { value: '' }, 'Không, câu này đứng riêng'), group_ids.map((id) => h('option', { value: id }, content_text(set.groups[id].lead).slice(0, 60) || 'Nhóm chưa có đoạn dẫn')), h('option', { value: 'new' }, 'Tạo đoạn dẫn mới...'));
    lead_box.hidden = !draft.group;
    const errors = h('div', { class: 'form-errors', tabindex: '-1' });

    let kind = kind_of(draft);
    const guide = rich_field('Gợi ý chấm', draft.guide || [], images);
    const lines = h('input', { class: 'input input--num', type: 'number', min: '0', max: String(T.MAX_LINES), inputmode: 'numeric', value: String(draft.lines || 0) });
    const choice_box = h('div', { class: 'form' },
      h('div', { class: 'field' }, h('span', { class: 'label' }, 'Đáp án (chọn ô tròn ở đáp án đúng)'), options_box),
      field('Khi trộn', keep, 'Các đáp án như "Tất cả các ý trên", "Cả A và B" cần giữ chỗ để câu không sai nghĩa.'));
    const essay_box = h('div', { class: 'form' },
      h('div', { class: 'field' }, h('span', { class: 'label' }, 'Gợi ý chấm (không bắt buộc)'), guide, h('p', { class: 'hint' }, 'Chỉ có trong file đáp án, không in ra đề.')),
      field('Số dòng kẻ để làm bài', lines, 'Ghi 0 nếu học viên làm vào giấy riêng.'));
    // Cau dien tu: tu can dien nam trong ngoac vuong ngay trong cau; xem truoc cho thay luc in ra chi con dong cham
    const fill_preview = h('div', { class: 'fill-preview', role: 'status' });
    const fill_content = () => T.blank.dots_to_marks(stem.get_content());
    const draw_preview = () => {
      if (kind !== 'fill') { return; }
      const content = fill_content(), count = T.blank.answers_of(content).length;
      fill_preview.replaceChildren(...(count
        ? [h('p', { class: 'hint' }, 'In ra đề:'), ...content_nodes(T.blank.printed(content, 16), images), h('p', { class: 'hint' }, `Đáp án: ${T.blank.answer_text(content)}`)]
        : [h('p', { class: 'hint' }, 'Chưa có chỗ trống nào.')]));
    };
    let picked = null; // vung chon gan nhat trong o cau hoi, de nut van dung khi dung ban phim
    const keep_range = () => { const at = getSelection(); if (at.rangeCount && stem.contains(at.anchorNode) && stem.contains(at.focusNode)) { picked = at.getRangeAt(0).cloneRange(); } };
    const make_blank = () => {
      keep_range(); // vung chon hien tai, ke ca khi keo chuot roi nha ra ngoai o
      stem.focus();
      const at = getSelection();
      if (picked && stem.contains(picked.startContainer)) { at.removeAllRanges(); at.addRange(picked); } else { at.selectAllChildren(stem); at.collapseToEnd(); }
      const text = at.toString();
      if (/\n/.test(text.trim())) { toast('Chỉ chọn từ trong một dòng.', { kind: 'danger' }); return; }
      const word = text.replace(/[[\]]/g, '').trim();
      // Bam dup tren Windows chon ca dau cach phia sau: de dau cach nam ngoai ngoac
      document.execCommand('insertText', false, word ? `${text.match(/^\s*/)[0]}[${word}]${text.match(/\s*$/)[0]}` : '[]');
      if (!word) { getSelection().modify('move', 'backward', 'character'); }
      keep_range();
      draw_preview();
    };
    const fill_box = h('div', { class: 'form' },
      h('div', { class: 'field' }, h('div', { class: 'actions' }, button('Tạo chỗ trống', { icon: 'edit', small: true, onmousedown: (e) => e.preventDefault(), onclick: make_blank })),
        h('p', { class: 'hint' }, 'Chọn từ cần giấu trong câu rồi bấm nút, hoặc tự gõ từ đó trong ngoặc vuông: Chúa Giêsu sinh tại [Bêlem].')), fill_preview);
    stem.addEventListener('input', draw_preview);
    for (const type of ['keyup', 'mouseup', 'input', 'blur']) { stem.addEventListener(type, keep_range); }
    const show_kind = () => { choice_box.hidden = kind !== 'choice'; fill_box.hidden = kind !== 'fill'; essay_box.hidden = kind !== 'essay'; draw_preview(); };
    const set_kind = (value) => {
      kind = value;
      // Cau moi: dua ve phan cua cac cau cung loai da co
      if (!q) { const same = set.questions.findLast((x) => kind_of(x) === kind); section.value = same ? same.section : ''; }
      show_kind();
    };
    show_kind();
    const pin = h('select', { class: 'input', value: draft.place ? 'place' : draft.pin ? 'in' : '', onchange: () => { place_box.hidden = pin.value !== 'place'; if (pin.value === 'place') { place.focus(); } } },
      h('option', { value: '' }, 'Không, rút và đảo bình thường'), h('option', { value: 'in' }, 'Luôn có trong đề, vị trí vẫn đảo'), h('option', { value: 'place' }, 'Luôn có và đúng một số thứ tự'));
    const place = h('input', { class: 'input input--num', type: 'number', min: '1', max: '999', inputmode: 'numeric', value: draft.place ? String(draft.place) : '' });
    const place_box = field('Luôn là câu số', place, 'Số thứ tự trong đề in ra, tính từ câu đầu tiên của đề.');
    place_box.hidden = pin.value !== 'place';

    const read = () => {
      const next = { ...draft, stem: stem.get_content(), section: section.value.replace(/\s+/g, ' ').trim() };
      for (const key of ['kind', 'guide', 'lines', 'pin', 'place']) { delete next[key]; }
      if (kind === 'fill') { next.stem = fill_content(); }
      Object.assign(next, kind === 'fill' ? { kind: 'fill', options: [], correct: -1, keep: 'none' } : kind === 'essay' ? { kind: 'essay', options: [], correct: -1, keep: 'none', guide: guide.get_content(), lines: Number(lines.value) } : { options: options.map((o) => o.get_content()), correct, keep: keep.value });
      if (pin.value) { next.pin = true; }
      if (pin.value === 'place') { next.place = Number(place.value); }
      return next;
    };
    const snapshot = () => JSON.stringify([read(), group.value, lead.get_content()]);
    const before = snapshot();
    const body = h('div', { class: 'q-form' },
      draft.review && alert_box('warn', h('strong', null, 'Ghi nhận khi nhập file'), [...draft.review.errors, ...draft.review.warnings].map((m) => h('p', null, `${m.charAt(0).toUpperCase()}${m.slice(1)}.`)), h('p', null, 'Kiểm lại câu này rồi bấm Lưu để xác nhận.')),
      h('fieldset', { class: 'fieldset fieldset--row' }, h('legend', null, 'Loại câu'), [['choice', 'Trắc nghiệm'], ['fill', 'Điền từ'], ['essay', 'Tự luận']].map(([id, label]) => choice('radio', label, { name: 'kind', checked: kind === id, onchange: () => set_kind(id) }))),
      h('div', { class: 'field' }, h('span', { class: 'label' }, 'Câu hỏi'), stem),
      choice_box, fill_box, essay_box,
      h('div', { class: 'two' }, field('Cố định', pin, 'Dùng khi đề chỉ lấy một phần của bộ câu hỏi.'), place_box),
      h('div', { class: 'two' }, field('Phần', section, 'Câu chỉ đảo trong cùng phần. Để trống nếu đề không chia phần.'), field('Dùng chung đoạn dẫn', group)),
      h('datalist', { id: list_id }, section_names(set).filter(Boolean).map((s) => h('option', { value: s }))), lead_box, errors);
    body.prepend(format_bar(body, images));
    for (const type of ['input', 'change']) { body.addEventListener(type, () => errors.replaceChildren()); }

    let saving = false; // chan bam dup tao hai cau
    const store = async () => {
      if (saving) { return false; }
      saving = true;
      try { return await store_once(); } finally { saving = false; }
    };
    const fail = (messages) => { errors.replaceChildren(alert_box('danger', messages.map((m) => h('p', null, m)))); errors.focus(); return false; };
    const store_once = async () => {
      const next = read();
      delete next.review;
      const problems = T.parser.check_questions([next])[0].errors;
      if (kind === 'essay' && !(Number.isInteger(next.lines) && next.lines >= 0 && next.lines <= T.MAX_LINES)) { problems.push(`Số dòng kẻ phải là số nguyên từ 0 tới ${T.MAX_LINES}.`); }
      if (pin.value === 'place') {
        const other = set.questions.findIndex((x) => x.id !== next.id && x.place === next.place);
        if (!Number.isInteger(next.place) || next.place < 1) { problems.push('Hãy ghi câu này luôn là câu số mấy trong đề.'); }
        else if (other >= 0) { problems.push(`Câu ${other + 1} của bộ này cũng đang cố định ở số ${next.place}.`); }
      }
      if (group.value && !lead.get_content().length) { problems.push('Đoạn dẫn chung đang trống.'); }
      if (problems.length) { return fail(problems); }
      const live = await live_set(set.id);
      if (!live) { return fail(['Bộ câu hỏi này vừa bị xoá ở cửa sổ khác. Hãy chép nội dung câu ra trước khi đóng.']); }
      if (group.value) {
        next.group = group.value === 'new' ? new_id() : group.value;
        live.groups[next.group] = { lead: lead.get_content() };
      } else { next.group = ''; }
      Object.assign(live.images, images);
      const at = q ? live.questions.findIndex((x) => x.id === q.id) : -1;
      if (at >= 0) { live.questions[at] = next; } else { live.questions.push(next); }
      await save_set(live);
      return true;
    };
    const result = await dialog({
      title: q ? `Sửa câu ${set.questions.indexOf(q) + 1}` : 'Thêm câu hỏi', wide: true, body,
      can_close: async () => snapshot() === before || confirm_dialog('Bỏ thay đổi?', 'Câu này có thay đổi chưa lưu.', 'Bỏ thay đổi'),
      actions: (close, leave) => [
        button('Huỷ', { onclick: leave }),
        !q && button('Lưu và thêm câu nữa', { onclick: async () => { if (await store()) { close('more'); } } }),
        button('Lưu câu hỏi', { kind: 'primary', onclick: async () => { if (await store()) { close('done'); } } }),
      ],
    });
    render();
    if (q) { const again = document.getElementById(`edit_${q.id}`); if (again) { again.focus(); } }
    if (result === 'more') { edit_question(null); }
  }

  // ---------------------------------------------------------------- 2. Phoi

  function view_templates() {
    const template = current_template();
    const scan = state.scans.get(template.id);
    const add = () => guard(async () => {
      const file = await pick_file('.docx');
      if (!file) { return; }
      if (!/\.docx$/i.test(file.name)) { throw new T.UserError('Phôi phải là file Word .docx.'); }
      const bytes = await T.exporter.read_file(file);
      const found = await with_busy(() => T.template.scan_template(bytes));
      if (!found) { return; }
      const old = current_template().values || {};
      // Giu lai thong tin da dien o phoi truoc cho cac o cung ten
      const item = { id: new_id(), name: title_of(file), bytes, values: Object.fromEntries(found.fields.map((f) => [f.key, old[f.key] || ''])) };
      state.scans.set(item.id, found);
      state.templates.push(item);
      state.template_id = item.id;
      await save('templates', item);
      render();
      if (!found.errors.length) { toast(`Đã nhận phôi, có ${found.fields.length} ô thông tin để điền.`); }
    });
    const remove = async () => {
      if (!await confirm_dialog('Xoá phôi?', `Phôi "${template.name}" sẽ bị xoá khỏi trình duyệt này. Các đợt đã trộn vẫn giữ phôi riêng.`, 'Xoá phôi')) { return; }
      await T.store.remove('templates', template.id);
      state.templates = state.templates.filter((t) => t !== template);
      state.template_id = BUILTIN_ID;
      render();
    };
    let timer = null;
    const inputs = scan.fields.map((f) => field(f.label, h('textarea', { class: 'input input--grow', rows: '1', value: template.values[f.key] || '', oninput: (e) => {
      template.values[f.key] = e.target.value;
      clearTimeout(timer);
      timer = setTimeout(() => save('templates', template), 400);
    } })));
    const row = (code, text) => [h('dt', null, h('code', null, code)), h('dd', null, text)];
    return [
      h('div', { class: 'split' },
        h('section', { class: 'panel' },
          h('h1', { class: 'panel__title' }, 'Chọn phôi'),
          h('div', { class: 'pick-list', role: 'radiogroup', 'aria-label': 'Phôi đề' }, state.templates.map((t) => {
            const errors = state.scans.get(t.id).errors.length;
            return h('label', { class: 'pick' }, h('input', { type: 'radio', name: 'template', id: `tpl_${t.id}`, checked: t === template, onchange: () => { state.template_id = t.id; render(); } }),
              icon('file'), h('span', { class: 'pick__name' }, t.name), errors ? h('span', { class: 'badge badge--danger' }, 'Cần sửa') : null);
          })),
          h('div', { class: 'actions' }, button('Tải phôi của tôi lên', { icon: 'upload', kind: 'primary', onclick: add }),
            button(template.id === BUILTIN_ID ? 'Tải phôi mẫu về sửa' : 'Tải phôi này về', { icon: 'download', onclick: () => save_file(`${T.util.to_file_name(template.name, 'phoi')}.docx`, template.bytes, DOCX) })),
          template.id !== BUILTIN_ID ? h('div', { class: 'actions' }, button('Đổi tên', { icon: 'edit', small: true, onclick: () => rename(template, 'templates') }), button('Xoá phôi', { icon: 'trash', small: true, onclick: remove })) : null,
          h('details', { class: 'more' }, h('summary', null, 'Cách tự làm phôi'),
            h('p', null, 'Soạn một file Word như bình thường, có logo, khung, đầu trang tuỳ ý. Chỗ nào cần web điền thì đặt tên ô trong hai dấu ngoặc nhọn:'),
            h('dl', { class: 'codes' },
              row('{{Câu hỏi}}', 'Bắt buộc. Đứng một mình một dòng. Cỡ chữ, phông chữ của dòng này áp cho cả đề.'), row('{{Mã đề}}', 'Nên có, đặt được cả ở chân trang.'), row('{{Số câu}}', 'Số câu của đề.'),
              row('{{Phiếu tô}}', 'Phiếu tô tròn để chấm bằng điện thoại. Đứng một mình một dòng, chỗ rộng từ 12 cm.'),
              row('{{Phiếu trả lời}}', 'Bảng số câu để học viên ghi đáp án.'), row('{{Bảng đáp án}}', 'Bảng đáp án đúng, chỉ dùng cho bản của giáo lý viên.'), row('{{Tên bất kỳ}}', 'Ô tự đặt, ví dụ {{Ngày thi}}. Web sẽ hiện ô để điền ở bên cạnh.')))),
        h('section', { class: 'panel' },
          h('h2', { class: 'panel__title' }, 'Thông tin in trên đề'),
          scan.errors.length ? alert_box('danger', h('strong', null, 'Phôi này chưa dùng được'), scan.errors.map((m) => h('p', null, m)), h('p', null, 'Sửa trong Word rồi tải lên lại.')) : null,
          scan.warnings.map((m) => alert_box('warn', m)),
          inputs.length ? h('div', { class: 'form' }, inputs) : h('p', { class: 'hint' }, 'Phôi này không có ô thông tin nào cần điền.'),
          h('p', { class: 'hint' }, 'Ô để trống sẽ in ra khoảng trắng.'))),
      h('div', { class: 'next' }, scan.errors.length ? null : button('Tiếp: trộn đề', { kind: 'primary', onclick: () => go('tron') })),
    ];
  }

  // ---------------------------------------------------------------- 3. Tron

  function make_codes(first, count) {
    const m = String(first).trim().match(/^(.*?)(\d+)$/);
    if (!m) { return ''; }
    return Array.from({ length: Math.min(T.mixer.MAX_CODES, Math.max(1, count || 1)) }, (_, i) => m[1] + String(Number(m[2]) + i).padStart(m[2].length, '0')).join(', ');
  }

  function view_mix(set, bad) {
    const c = state.config;
    const template = current_template();
    const scan = state.scans.get(template.id);
    const stops = [];
    if (!set || !set.questions.length) { stops.push(['Chưa có câu hỏi nào.', 'cau-hoi', 'Nhập câu hỏi']); }
    else if (bad) { stops.push([`Còn ${bad} câu cần sửa.`, 'cau-hoi', 'Xem các câu cần sửa']); }
    if (scan.errors.length) { stops.push([`Phôi "${template.name}" chưa dùng được.`, 'phoi', 'Xem phôi']); }
    const out = [];
    if (stops.length) {
      out.push(...stops.map(([text, step, label]) => alert_box('warn', h('p', null, `${text} `, h('button', { type: 'button', class: 'link', onclick: () => { if (step === 'cau-hoi' && bad) { state.filter = 'bad'; } go(step); } }, label)))));
    } else { out.push(mix_form(set, template, c)); }
    const run = state.runs.find((r) => r.id === state.run_id);
    if (run) { out.push(run_result(run)); }
    if (state.runs.length) {
      out.push(h('section', { class: 'panel' }, h('h2', { class: 'panel__title' }, 'Các đợt đã trộn'),
        h('ul', { class: 'run-list' }, state.runs.map((r) => h('li', { class: r === run ? 'is-open' : null },
          h('div', null, h('strong', null, r.name), h('span', { class: 'hint' }, `${new Date(r.created_at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}, ${r.layout.length} mã đề, bộ "${r.set.name}"`)),
          h('div', { class: 'actions' }, r !== run && button('Mở', { small: true, onclick: () => { state.run_id = r.id; render(); document.getElementById('result').scrollIntoView({ block: 'start' }); } }),
            button('Tải lại', { small: true, icon: 'download', onclick: () => download_all(r) }), icon_button(`Xoá đợt ${r.name}`, 'trash', { onclick: () => delete_run(r) })))))));
    }
    return out;
  }

  function mix_form(set, template, c) {
    const sections = T.mixer.split_sections(set.questions);
    const total = h('strong', null);
    const count_inputs = sections.map((s) => h('input', { class: 'input input--num', type: 'number', min: '0', max: String(s.total), inputmode: 'numeric', value: String(Math.min(s.total, c.counts[s.key] === undefined ? s.total : c.counts[s.key])), oninput: () => read_counts() }));
    const count_notes = sections.map(() => h('span', { class: 'hint' }));
    const in_template = state.scans.get(template.id).auto.includes('phieu_to');
    const sheet_note = h('span', null);
    const sheet_box = choice('checkbox', 'In kèm phiếu tô để chấm bằng điện thoại', { checked: in_template || c.bubble_sheet, disabled: in_template, onchange: (e) => { c.bubble_sheet = e.target.checked; save_prefs(); } }, sheet_note);
    const plan_box = h('div', { class: 'plan', role: 'status' });
    const subset_box = h('div', null);
    const same = choice('checkbox', 'Các mã đề dùng chung một tập câu hỏi', { checked: c.same_questions, onchange: (e) => { c.same_questions = e.target.checked; save_prefs(); } }, 'Bỏ chọn thì mỗi mã rút câu riêng, học viên ngồi cạnh ít trùng câu nhưng độ khó có thể lệch.');
    const read_counts = () => {
      let n = 0;
      c.counts = {};
      count_inputs.forEach((input, i) => { const s = sections[i], v = input.value === '' ? NaN : Number(input.value);
        if (v !== s.total) { c.counts[s.key] = v; }
        n += v || 0;
        count_notes[i].textContent = !(v < s.total) ? `trong ${s.total} câu` : s.pinned && v >= s.pinned ? `trong ${s.total} câu: ${s.pinned} cố định, ${v - s.pinned} rút ngẫu nhiên` : `rút ngẫu nhiên trong ${s.total} câu`;
      });
      let problem = '';
      try { T.mixer.plan_exam(sections, c.counts); } catch (e) { problem = e.message; }
      plan_box.replaceChildren(problem ? alert_box('warn', problem) : '');
      const no_sheet = T.exporter.sheet_problem_of(set.questions, c.counts);
      sheet_box.querySelector('input').disabled = in_template || !!no_sheet;
      sheet_box.querySelector('input').checked = in_template || (c.bubble_sheet && !no_sheet);
      sheet_note.textContent = no_sheet || (in_template ? 'Phôi này có ô {{Phiếu tô}} nên phiếu nằm đúng chỗ đó.' : 'Phiếu nằm ở một trang riêng cuối đề, mã đề in sẵn. Muốn đặt chỗ khác thì ghi ô {{Phiếu tô}} vào phôi.');
      total.textContent = `${n} câu`;
      subset_box.hidden = n >= set.questions.length;
      save_prefs();
    };
    subset_box.append(same);
    const codes = h('input', { class: 'input', value: c.codes, spellcheck: 'false', onchange: () => { c.codes = codes.value; save_prefs(); } });
    const count = h('input', { class: 'input input--num', type: 'number', min: '1', max: String(T.mixer.MAX_CODES), inputmode: 'numeric', value: String(c.count) });
    const first = h('input', { class: 'input input--num', value: c.first, maxlength: '12' });
    const refresh_codes = () => { c.count = Number(count.value) || 1; c.first = first.value; codes.value = make_codes(first.value, c.count) || codes.value; c.codes = codes.value; save_prefs(); };
    count.addEventListener('input', refresh_codes);
    first.addEventListener('input', refresh_codes);
    const name = h('input', { class: 'input', value: c.name, maxlength: '120', placeholder: template.values.ten_ky_thi || set.name, oninput: () => { c.name = name.value; save_prefs(); } });
    const seed = h('input', { class: 'input', value: c.seed, maxlength: '40', spellcheck: 'false', autocomplete: 'off', oninput: () => { c.seed = seed.value; } });
    const toggle = (key, label, hint) => choice('checkbox', label, { checked: c[key], onchange: (e) => { c[key] = e.target.checked; save_prefs(); } }, hint);
    const columns = h('select', { class: 'input', value: String(c.max_per_row), onchange: () => { c.max_per_row = Number(columns.value); save_prefs(); } },
      h('option', { value: '4' }, 'Tự xếp 4, 2 hoặc 1 đáp án mỗi dòng'), h('option', { value: '2' }, 'Tối đa 2 đáp án mỗi dòng'), h('option', { value: '1' }, 'Mỗi đáp án một dòng'));
    const node = h('section', { class: 'panel' },
      h('h1', { class: 'panel__title' }, 'Trộn đề'),
      h('p', { class: 'summary' }, 'Bộ câu hỏi ', h('strong', null, set.name), ', phôi ', h('strong', null, template.name), '.'),
      h('div', { class: 'form' },
        field('Tên đợt trộn', name),
        h('div', { class: 'inline' }, field('Số mã đề', count), field('Mã đầu tiên', first), h('div', { class: 'grow' }, field('Danh sách mã đề', codes, 'Sửa trực tiếp được, cách nhau bằng dấu phẩy.'))),
        h('fieldset', { class: 'fieldset' }, h('legend', null, 'Số câu trong đề: ', total),
          h('div', { class: 'counts' }, sections.map((s, i) => { const f = field(T.mixer.section_title(s, sections) || (sections.length > 1 ? 'Chưa chia phần' : 'Cả bộ'), count_inputs[i]); f.append(count_notes[i]); return f; })), plan_box, subset_box),
        h('fieldset', { class: 'fieldset' }, h('legend', null, 'Cách trộn'),
          toggle('shuffle_questions', 'Đảo thứ tự câu hỏi', 'Đảo trong từng phần. Câu chung đoạn dẫn luôn đi liền nhau, câu cố định theo số luôn đứng yên, câu điền từ rồi câu tự luận luôn nằm cuối đề.'),
          toggle('shuffle_options', 'Đảo thứ tự đáp án', 'Đáp án đúng được chia đều cho A, B, C, D.')),
        h('fieldset', { class: 'fieldset' }, h('legend', null, 'Chấm bài'), sheet_box),
        h('details', { class: 'more' }, h('summary', null, 'Tuỳ chọn thêm'), h('div', { class: 'form' },
          field('Xếp đáp án', columns), toggle('show_sections', 'In tên phần trong đề'),
          field('Mã trộn lại', seed, 'Để trống để trộn ngẫu nhiên. Nhập mã của đợt cũ, với cùng bộ câu hỏi và cùng cấu hình, sẽ ra lại đúng đề đó.'))),
        h('div', { class: 'actions' }, button(state.run_id ? 'Trộn đợt mới' : 'Trộn đề', { icon: 'shuffle', kind: state.run_id ? 'ghost' : 'primary', onclick: () => run_task(() => mix(set, template)) }))));
    read_counts();
    return node;
  }

  async function mix(set, template) {
    const c = state.config;
    const config = {
      seed: c.seed.trim().toUpperCase() || T.mixer.new_seed(), codes: c.codes.split(/[\s,;]+/).filter(Boolean),
      counts: { ...c.counts }, same_questions: c.same_questions, shuffle_questions: c.shuffle_questions, shuffle_options: c.shuffle_options,
    };
    const { run, exams } = await make_run(set, template, config);
    state.exams.set(run.id, exams);
    state.runs.unshift(run);
    state.run_id = run.id;
    await save('runs', run);
    render();
    document.getElementById('result').scrollIntoView({ block: 'start' });
  }

  async function make_run(set, template, config) {
    const c = state.config;
    const made = T.exporter.create_run({
      name: c.name.trim() || template.values.ten_ky_thi || set.name, set, template, values: { ...template.values }, config, options: { max_per_row: c.max_per_row, show_sections: c.show_sections, bubble_sheet: c.bubble_sheet && !T.exporter.sheet_problem_of(set.questions, config.counts) },
    });
    // Dung thu mot de de phat hien loi phoi ngay luc tron, khong doi toi luc tai
    const opened = await T.exporter.open_run_template(made.run);
    await T.exporter.build_exam(made.run, made.exams[0], opened);
    // Ghi lai ca khi phieu to den tu o {{Phiếu tô}} cua phoi, de man ket qua biet dot nay cham duoc bang dien thoai
    made.run.options.bubble_sheet = T.exporter.has_sheet(made.run, opened);
    return made;
  }

  function exams_of(run) {
    if (!state.exams.has(run.id)) { state.exams.set(run.id, T.exporter.run_exams(run)); }
    return state.exams.get(run.id);
  }

  function run_result(run) {
    let exams;
    try { exams = exams_of(run); } catch (e) { return h('section', { class: 'panel', id: 'result' }, alert_box('danger', `Không mở được đợt trộn này: ${e.message}`)); }
    const key_rows = exams.map(T.mixer.choice_items);
    const letters = Math.max(...exams.map((e) => T.mixer.answer_counts(e).length));
    const one = (exam) => run_task(async () => save_file(T.exporter.exam_file_name(exam), await T.exporter.build_exam(run, exam, await T.exporter.open_run_template(run)), DOCX));
    return h('section', { class: 'panel panel--result', id: 'result' },
      h('h2', { class: 'panel__title' }, `${run.name}: ${exams.length} mã đề, mỗi đề ${T.mixer.describe_size(exams[0])}`),
      h('p', { class: 'hint' }, 'Mã trộn lại: ', h('code', null, run.config.seed)),
      h('div', { class: 'actions' }, button('Tải tất cả (.zip)', { icon: 'download', kind: 'primary', onclick: () => download_all(run) }),
        run.options.bubble_sheet && button('Chấm bằng điện thoại', { icon: 'camera', onclick: () => guard(() => open_grading(run)) }),
        button('Chỉ tải bảng đáp án (.xlsx)', { icon: 'download', onclick: () => run_task(async () => save_file(`Dap_an_${T.exporter.run_file_name(run)}.xlsx`, await T.exporter.build_answer_key(run, exams), XLSX)) })),
      h('p', { class: 'hint' }, 'Cần PDF: mở file đề bằng Word, chọn Lưu thành (Save As) rồi chọn PDF.'),
      h('div', { class: 'table-wrap' }, h('table', { class: 'tbl' },
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Mã đề'), h('th', { scope: 'col' }, 'File đề'), T.LETTERS.slice(0, letters).split('').map((l) => h('th', { scope: 'col', class: 'num' }, `Đúng ở ${l}`)), h('th', { scope: 'col', class: 'num' }, 'Trùng vị trí'))),
        h('tbody', null, exams.map((e, i) => { const n = T.mixer.answer_counts(e); return h('tr', null, h('th', { scope: 'row' }, e.code), h('td', null, button(`Tải đề ${e.code}`, { small: true, icon: 'download', onclick: () => one(e) })), Array.from({ length: letters }, (_, k) => h('td', { class: 'num' }, String(n[k] || 0))), h('td', { class: 'num' }, i ? `${e.overlap} câu` : '–')); })))),
      letters > 0 && h('p', { class: 'hint' }, '"Trùng vị trí" là số câu trắc nghiệm nằm đúng cùng một số thứ tự và cùng chữ cái đáp án với một mã khác đứng trước. Càng ít càng khó chép bài.'),
      letters > 0 && h('details', { class: 'more' }, h('summary', null, 'Xem bảng đáp án trắc nghiệm'),
        h('div', { class: 'table-wrap' }, h('table', { class: 'tbl tbl--key' },
          h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Câu'), exams.map((e) => h('th', { scope: 'col', class: 'num' }, e.code)))),
          h('tbody', null, Array.from({ length: Math.max(...key_rows.map((r) => r.length)) }, (_, i) => h('tr', null, h('th', { scope: 'row' }, String(i + 1)), key_rows.map((r) => h('td', { class: 'num' }, r[i] ? T.LETTERS[r[i].answer] : '')))))))));
  }

  // ---------------------------------------------------------------- Dua dap an sang trang cham

  function qr_picture(matrix) {
    const ns = 'http://www.w3.org/2000/svg', size = matrix.length + 8, svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
    svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
    svg.setAttribute('class', 'qr');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Mã QR mở trang chấm kèm đáp án');
    path.setAttribute('d', matrix.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x + 4} ${y + 4}h1v1h-1z`] : []))).join(''));
    svg.append(path);
    return svg;
  }

  /** Dia chi nguoi dung go -> dia chi trang cham; '' = chua dung. Dia chi trong mang noi bo thuong khong co https. */
  function clean_grade_url(text) {
    const typed = text.trim(), local = /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(typed);
    let url;
    try { url = new URL(/^https?:\/\//i.test(typed) ? typed : `${local ? 'http' : 'https'}://${typed}`); } catch { return ''; }
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes('.')) { return ''; }
    const path = url.pathname.replace(/index\.html$/, '');
    return url.origin + (/\.html$/.test(path) ? path : `${path.replace(/\/*$/, '')}/cham.html`);
  }

  const is_this_machine = (host) => ['localhost', '127.0.0.1', '[::1]', ''].includes(host);

  function open_grading(run) {
    const payload = T.bubble.pack_key(T.bubble.key_of_run(run));
    const hosted = /^https?:$/.test(location.protocol) && !is_this_machine(location.hostname);
    const address = h('input', { class: 'input', type: 'url', inputmode: 'url', spellcheck: 'false', autocomplete: 'off', placeholder: 'https://ten-mien/tron-de/', value: state.config.grade_url || (hosted ? new URL('cham.html', location.href).href : '') });
    const box = h('div', { class: 'qr-box', role: 'status' });
    const show = () => {
      state.config.grade_url = address.value.trim();
      save_prefs();
      const base = clean_grade_url(address.value);
      if (!base) {
        box.replaceChildren(alert_box('info', h('p', null, address.value.trim() ? 'Địa chỉ này chưa đúng.' : 'Công cụ đang mở từ file trên máy tính nên điện thoại chưa vào được.'), h('p', null, 'Đưa công cụ lên hosting, rồi ghi địa chỉ thư mục đó vào ô trên để hiện mã QR.')));
        return;
      }
      const link = `${base}#${payload}`, matrix = T.qr.make_qr(link);
      box.replaceChildren(
        matrix ? qr_picture(matrix) : alert_box('warn', 'Đợt này có quá nhiều mã đề nên đáp án không vừa một mã QR. Hãy gửi liên kết sang điện thoại.'),
        matrix ? h('p', { class: 'hint' }, 'Mở ứng dụng Camera của điện thoại và đưa vào mã này.') : '',
        button('Chép liên kết', { icon: 'copy', small: true, onclick: () => guard(async () => { try { await navigator.clipboard.writeText(link); } catch { throw new T.UserError('Trình duyệt không cho chép. Hãy quét mã QR.'); } toast('Đã chép liên kết. Gửi qua Zalo cho người cùng chấm.'); }) }));
    };
    address.addEventListener('input', show);
    show();
    return dialog({
      title: 'Chấm bằng điện thoại',
      body: [alert_box('warn', 'Mã QR và liên kết có chứa đáp án. Đừng để học viên quét.'), field('Địa chỉ của công cụ trên mạng', address), box,
        h('div', { class: 'more' }, h('p', null, h('strong', null, 'Chấm ngay trên máy tính này')), h('p', { class: 'hint' }, 'Chụp các phiếu bằng điện thoại, chép ảnh sang máy tính rồi chọn cả loạt.'),
          h('a', { class: 'btn btn--ghost', href: `cham.html#${payload}`, target: '_blank', rel: 'noopener' }, icon('image'), h('span', null, 'Mở trang chấm')))],
      actions: (close) => [button('Đóng', { onclick: () => close() })],
    });
  }

  function download_all(run) {
    return run_task(async () => {
      const status = document.getElementById('progress');
      try {
        const { name, bytes } = await T.exporter.build_zip(run, exams_of(run), (done, all) => { status.textContent = `Đang tạo và đối chiếu ${Math.min(done + 1, all)}/${all} đề...`; status.hidden = false; });
        save_file(name, bytes, 'application/zip');
        toast(`Đã tạo ${run.layout.length} đề và bảng đáp án. Nội dung từng đề đã đối chiếu khớp với bộ câu hỏi.`);
      } finally { status.hidden = true; }
    });
  }

  async function delete_run(run) {
    if (!await confirm_dialog('Xoá đợt trộn?', `Đợt "${run.name}" gồm ${run.layout.length} mã đề sẽ bị xoá khỏi trình duyệt này. File đã tải về không bị ảnh hưởng.`, 'Xoá đợt')) { return; }
    await T.store.remove('runs', run.id);
    state.runs = state.runs.filter((r) => r !== run);
    if (state.run_id === run.id) { state.run_id = null; }
    render();
  }

  // ---------------------------------------------------------------- Sao luu, giao dien sang toi

  function open_backup() {
    return dialog({
      title: 'Sao lưu dữ liệu',
      body: [h('p', null, 'Câu hỏi, phôi và các đợt trộn chỉ nằm trong trình duyệt này. Xoá dữ liệu duyệt web hoặc đổi máy là mất, nên hãy tải bản sao lưu sau mỗi lần soạn.'), h('p', null, 'Dùng file sao lưu để chuyển sang máy khác hoặc gửi cho giáo lý viên khác. File có cả đáp án nên hãy giữ kín.')],
      actions: (close) => [
        button('Khôi phục từ file', { icon: 'upload', onclick: () => guard(async () => {
          const file = await pick_file('.json');
          if (!file) { return; }
          const text = await file.text();
          const n = await with_busy(() => T.store.import_backup(text));
          if (!n) { return; }
          state.scans.clear();
          state.exams.clear();
          await load_all();
          close();
          render();
          toast(`Đã khôi phục ${n.sets} bộ câu hỏi, ${n.templates} phôi, ${n.runs} đợt trộn${n.same ? `; ${n.same} mục đã có sẵn nên bỏ qua` : ''}.`, { time: 8000 });
        }) }),
        button('Tải bản sao lưu', { icon: 'download', kind: 'primary', onclick: () => run_task(async () => {
          const d = new Date();
          save_file(`sao_luu_tron_de_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`, await T.store.export_backup(), 'application/json');
          close();
        }) }),
      ],
    });
  }

  function apply_theme(theme) { document.documentElement.dataset.theme = theme; }
  function toggle_theme() {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    apply_theme(next);
    try { localStorage.setItem('tron_de_theme', next); } catch { /* khong bat buoc */ }
  }

  async function start() {
    T.ui.show_unit_name();
    let theme = null;
    try { theme = localStorage.getItem('tron_de_theme'); } catch { /* khong bat buoc */ }
    apply_theme(theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
    document.getElementById('tools').append(button('Sao lưu', { icon: 'archive', small: true, onclick: open_backup }), icon_button('Đổi giao diện sáng, tối', 'theme', { onclick: toggle_theme }));
    const missing = ['CompressionStream', 'DecompressionStream', 'structuredClone'].filter((k) => !(k in root));
    if (missing.length || !String.prototype.toWellFormed) {
      document.getElementById('main').replaceChildren(alert_box('danger', 'Trình duyệt này quá cũ. Hãy dùng Chrome, Edge, Firefox hoặc Safari bản mới.'));
      return;
    }
    const persistent = await T.store.open();
    load_prefs();
    await load_all();
    const read_hash = () => { const id = location.hash.slice(1); state.step = STEPS.some(([s]) => s === id) ? id : 'cau-hoi'; };
    read_hash();
    addEventListener('hashchange', () => { read_hash(); render(); scrollTo(0, 0); });
    if (channel) { channel.onmessage = async () => { if (document.querySelector('dialog[open]') || state.busy) { state.stale = true; } else { await load_all(); render(); } }; }
    render();
    if (!persistent) { toast('Trình duyệt không cho lưu dữ liệu (có thể đang ở cửa sổ ẩn danh). Đóng trang là mất, hãy tải bản sao lưu trước khi đóng.', { kind: 'danger', time: 15000 }); }
  }

  start().catch((e) => { console.error(e); document.getElementById('main').replaceChildren(alert_box('danger', `Không khởi động được: ${e.message}`)); });
})(globalThis);
