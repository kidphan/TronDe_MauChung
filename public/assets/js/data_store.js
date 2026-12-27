/** Luu bo cau hoi, phoi, dot tron trong IndexedDB cua trinh duyet; sao luu / khoi phuc bang file .json. */
(function (root) {
  'use strict';
  const T = root.TronDe;
  const { bytes_to_base64, base64_to_bytes, clean_runs, text_run, new_id } = T.util;

  const DB_NAME = 'thieunhi_tron_de';
  const STORES = ['sets', 'templates', 'runs'];
  const BACKUP_FORMAT = 'thieunhi_tron_de';
  const BUILTIN_ID = 'phoi_mau';
  const IMAGE_MIMES = ['image/png', 'image/jpeg', 'image/gif', 'image/bmp'];

  const { open, all, put, remove } = T.make_database(DB_NAME, STORES);

  // ---------------------------------------------------------------- Sao luu

  async function export_backup() {
    const pack = (t) => ({ ...t, bytes: bytes_to_base64(t.bytes) });
    const [sets, templates, runs] = await Promise.all(STORES.map(all));
    return JSON.stringify({
      format: BACKUP_FORMAT, version: 1, created_at: new Date().toISOString(),
      sets, templates: templates.map(pack), runs: runs.map((r) => ({ ...r, template: pack(r.template) })),
    });
  }

  const str = (v, max = 500) => (typeof v === 'string' ? v.slice(0, max) : '');
  const need = (value) => { if (!value) { throw new T.UserError('File sao lưu không đúng cấu trúc.'); } return value; };

  /** Dung lai noi dung tung truong mot, khong tin cau truc cua file. */
  function read_content(value, images) {
    return need(Array.isArray(value) && value).map((p) => clean_runs(need(Array.isArray(p) && p).map((r) => {
      if (typeof r.text === 'string') { return text_run(r.text, r); }
      if (typeof r.image === 'string' && images[r.image]) { return { image: r.image, width: Math.max(1, Number(r.width) || 200), height: Math.max(1, Number(r.height) || 150) }; }
      return { unsupported: str(r.unsupported, 60) || 'ảnh bị thiếu' };
    })));
  }

  function read_set(value) {
    need(value && typeof value === 'object' && Array.isArray(value.questions));
    const images = {};
    for (const [id, image] of Object.entries(value.images || {})) {
      if (image && IMAGE_MIMES.includes(image.mime) && /^[A-Za-z0-9+/=]+$/.test(image.data || '')) { images[id] = { mime: image.mime, data: image.data }; }
    }
    const groups = {};
    for (const [id, group] of Object.entries(value.groups || {})) { groups[id] = { lead: read_content(group.lead, images) }; }
    const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').map((x) => x.slice(0, 300)) : []);
    return {
      id: str(value.id, 60) || new_id(), name: str(value.name, 120) || 'Bộ câu hỏi', updated_at: str(value.updated_at, 40),
      questions: value.questions.map((q) => {
        const out = {
          id: str(q.id, 60) || new_id(), section: str(q.section, 200), group: groups[q.group] ? q.group : '', stem: read_content(q.stem, images),
          options: need(Array.isArray(q.options) && q.options).slice(0, T.MAX_OPTIONS).map((o) => read_content(o, images)),
          correct: Number.isInteger(q.correct) ? q.correct : -1, keep: ['none', 'last', 'all'].includes(q.keep) ? q.keep : 'none',
        };
        if (q.kind === 'essay') {
          Object.assign(out, { kind: 'essay', options: [], correct: -1, keep: 'none', guide: read_content(q.guide || [], images), lines: Number.isInteger(q.lines) ? Math.min(T.MAX_LINES, Math.max(0, q.lines)) : 0 });
        }
        if (q.kind === 'fill') { Object.assign(out, { kind: 'fill', options: [], correct: -1, keep: 'none' }); }
        if (Number.isInteger(q.place) && q.place > 0) { out.place = q.place; }
        if (q.pin === true || out.place) { out.pin = true; }
        if (q.review) { out.review = { errors: list(q.review.errors), warnings: list(q.review.warnings) }; }
        return out;
      }),
      groups, images,
    };
  }

  const same_values = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => (a[k] || '') === (b[k] || ''));

  /** 'same' = da co san, 'fill' = cung phoi nhung may nay chua dien gi rieng, 'new' = khac, phai giu ca hai */
  function compare_template(old, value) {
    // Phoi mau duoc tao lai tren moi may (khac dau gio trong ZIP) nen nhan theo id
    if (value.id !== BUILTIN_ID && bytes_to_base64(old.bytes) !== bytes_to_base64(value.bytes)) { return 'new'; }
    if (same_values(old.values, value.values)) { return 'same'; }
    const untouched = same_values(old.values, value.id === BUILTIN_ID ? T.samples.SAMPLE_VALUES : {});
    return untouched ? 'fill' : 'new';
  }

  /** Ban "(khôi phục)" tao tu lan truoc, chua ai sua: khong tao them ban nua. */
  const is_copy = (store, copy, value) => (store === 'sets' ? copy.updated_at === value.updated_at : bytes_to_base64(copy.bytes) === bytes_to_base64(value.bytes) && same_values(copy.values, value.values));

  /** Them vao du lieu dang co. Trung id nhung khac noi dung thi tao ban moi, khong ghi de. */
  async function import_backup(text) {
    let data;
    try { data = JSON.parse(text); } catch { throw new T.UserError('File sao lưu bị hỏng hoặc không đúng loại.'); }
    if (!data || data.format !== BACKUP_FORMAT || data.version !== 1) { throw new T.UserError('Đây không phải file sao lưu của công cụ Trộn đề.'); }
    const values = (v) => Object.fromEntries(Object.entries(v || {}).map(([k, x]) => [str(k, 80), str(x, 2000)]));
    const read_template = (t) => ({ ...t, id: str(t.id, 60) || new_id(), name: str(t.name, 120) || 'Phôi', bytes: base64_to_bytes(need(typeof t.bytes === 'string' && t.bytes)), values: values(t.values) });
    let incoming;
    try {
      incoming = {
        sets: (data.sets || []).map(read_set),
        templates: (data.templates || []).map(read_template),
        runs: (data.runs || []).map((r) => ({ ...r, id: str(r.id, 60) || new_id(), name: str(r.name, 120), values: values(r.values), template: read_template(r.template), set: read_set({ ...r.set, id: 'x' }) })),
      };
      // Dot tron phai dung lai duoc tron ven moi nhan
      incoming.runs.forEach((r) => T.exporter.run_exams(r));
      for (const t of incoming.templates) { await T.template.scan_template(t.bytes); }
    } catch (e) { throw e instanceof T.UserError ? e : new T.UserError('File sao lưu không đúng cấu trúc.'); }
    const count = { sets: 0, templates: 0, runs: 0, same: 0 };
    for (const store of STORES) {
      const existing = new Map((await all(store)).map((v) => [v.id, v]));
      for (const value of incoming[store]) {
        const old = existing.get(value.id);
        if (old) {
          const kind = store === 'templates' ? compare_template(old, value) : store === 'runs' || old.updated_at === value.updated_at ? 'same' : 'new';
          if (kind === 'same') { count.same++; continue; }
          if (kind === 'fill') { value.bytes = old.bytes; value.name = old.name; value.defaults = old.defaults; }
          else if ([...existing.values()].some((v) => v.origin === value.id && is_copy(store, v, value))) { count.same++; continue; }
          else { value.origin = value.id; value.id = new_id(); value.name = `${value.name} (khôi phục)`; }
        }
        await put(store, value);
        count[store]++;
      }
    }
    return count;
  }

  T.store = { BUILTIN_ID, same_values, open, all, put, remove, export_backup, import_backup };
})(globalThis);
