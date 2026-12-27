/**
 * Ham dung chung va mo hinh noi dung. Moi tep gan vao globalThis.TronDe (script thuong,
 * khong dung ES module, de mo duoc bang file://).
 *
 * Noi dung (content) = danh sach doan; moi doan = danh sach run:
 *   { text, bold?, italic?, underline?, sup?, sub? }  hoac  { image: id, width, height }  hoac  { unsupported: 'ly do' }
 */
(function (root) {
  'use strict';
  const T = (root.TronDe = root.TronDe || {});

  /** Loi co cau chu danh cho nguoi dung. */
  class UserError extends Error {}

  const FORMATS = ['bold', 'italic', 'underline', 'sup', 'sub'];
  const LETTERS = 'ABCDEFGH';
  const MAX_OPTIONS = LETTERS.length;
  const MAX_LINES = 40; // dong ke toi da cho mot cau tu luan
  const OBJECT_CHAR = '\uFFFC'; // thay cho anh khi tim vi tri trong chu
  const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

  function escape_xml(value) {
    return String(value)
      // Ky tu dieu khien khong hop le trong XML 1.0 lam Word bao file hong
      .replace(CONTROL_RE, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function strip_diacritics(value) {
    return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  }

  /** "Mã đề" -> "ma_de" */
  function to_key(value) {
    return strip_diacritics(value).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  }

  function to_file_name(value, fallback) {
    const s = strip_diacritics(value).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
    return s || fallback;
  }

  function new_id() {
    const b = crypto.getRandomValues(new Uint8Array(12));
    return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  }

  function bytes_to_base64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) { s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); }
    return btoa(s);
  }

  function base64_to_bytes(b64) {
    const s = atob(b64);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) { out[i] = s.charCodeAt(i); }
    return out;
  }

  function parse_xml(source, what) {
    const text = typeof source === 'string' ? source : new TextDecoder('utf-8').decode(source);
    if (/<!DOCTYPE/i.test(text.slice(0, 2000))) { throw new UserError(`${what} có khai báo không được phép.`); }
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) { throw new UserError(`${what} bị hỏng, không đọc được.`); }
    return doc;
  }

  function text_run(text, format) {
    const run = { text };
    for (const f of FORMATS) { if (format && format[f]) { run[f] = true; } }
    return run;
  }

  function run_text(run) { return run.text !== undefined ? run.text : OBJECT_CHAR; }
  function runs_text(runs) { return runs.map(run_text).join(''); }

  /** Cat run theo vi tri ky tu; anh / doi tuong tinh la mot ky tu. */
  function slice_runs(runs, start, end = Infinity) {
    const out = [];
    let pos = 0;
    for (const r of runs) {
      const len = run_text(r).length;
      const a = Math.max(start, pos), b = Math.min(end, pos + len);
      if (a < b) { out.push(r.text !== undefined ? { ...r, text: r.text.slice(a - pos, b - pos) } : r); }
      pos += len;
    }
    return out;
  }

  function same_format(a, b) { return FORMATS.every((f) => !!a[f] === !!b[f]); }

  /** Gop run lien ke cung dinh dang, bo run rong. */
  function merge_runs(runs) {
    const out = [];
    for (const r of runs) {
      if (r.text === '') { continue; }
      const last = out[out.length - 1];
      if (last && last.text !== undefined && r.text !== undefined && same_format(last, r)) { last.text += r.text; }
      else { out.push({ ...r }); }
    }
    return out;
  }

  /** Bo khoang trang dau / cuoi doan, gop khoang trang lap (tab cung thanh mot dau cach). */
  function clean_runs(runs) {
    const out = merge_runs(runs.map((r) => (r.text === undefined ? r : { ...r, text: r.text.replace(/[\s\u00a0]+/g, ' ').replace(CONTROL_RE, '').toWellFormed() })));
    let prev_space = true;
    for (const r of out) {
      if (r.text === undefined) { prev_space = false; continue; }
      if (prev_space) { r.text = r.text.replace(/^ /, ''); }
      if (r.text !== '') { prev_space = r.text.endsWith(' '); }
    }
    for (let i = out.length - 1; i >= 0; i--) {
      if (out[i].text === undefined) { break; }
      out[i].text = out[i].text.replace(/ $/, '');
      if (out[i].text !== '') { break; }
    }
    return merge_runs(out);
  }

  function clean_content(content) { return content.map(clean_runs).filter((p) => p.length > 0); }

  function text_to_content(text) {
    return clean_content(String(text).normalize('NFC').split(/\r?\n/).map((line) => [{ text: line }]));
  }

  /** Van ban thuan; anh thanh [ảnh]. */
  function content_text(content) {
    return (content || []).map((p) => p.map((r) => (r.text !== undefined ? r.text : r.image ? '[ảnh]' : `[${r.unsupported}]`)).join('')).join('\n');
  }

  /** Khoa so sanh trung noi dung: khong phan biet hoa thuong, khoang trang, dau cau cuoi. Anh so theo id. */
  function content_key(content) {
    return (content || []).map((p) => p.map((r) => (r.text !== undefined ? r.text : r.image ? `\u0001${r.image}\u0001` : '\u0002')).join('')).join(' ')
      .normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim().replace(/[\s.:?…]+$/u, '');
  }

  function content_has(content, key) { return (content || []).some((p) => p.some((r) => r[key] !== undefined)); }

  /** Moi chu hien thi trong noi dung deu co dinh dang f. */
  function content_all_format(content, f) {
    let seen = false;
    for (const p of content || []) {
      for (const r of p) {
        if (r.text === undefined || r.text.trim() === '') { continue; }
        if (!r[f]) { return false; }
        seen = true;
      }
    }
    return seen;
  }

  function content_without_format(content, f) {
    return content.map((p) => merge_runs(p.map((r) => { const c = { ...r }; delete c[f]; return c; })));
  }

  /** Nhuong luong giao dien giua cac buoc nang. */
  function next_tick() { return new Promise((resolve) => setTimeout(resolve, 0)); }

  /** Phan rieng cua tung don vi (cau_hinh.js). Nguoi khong ranh ma se sua file nay: hong cho nao thi bo cho do, cong cu van chay. */
  function read_site(config) {
    const word = (v) => (typeof v === 'string' ? v.trim() : '');
    const ok = Boolean(config) && typeof config === 'object';
    const values = ok && config.thong_tin_phoi && typeof config.thong_tin_phoi === 'object' ? config.thong_tin_phoi : {};
    return { ok, unit_name: ok ? word(config.ten_don_vi) : '', template_values: Object.fromEntries(Object.entries(values).map(([k, v]) => [to_key(k), word(v)])) };
  }

  T.site = read_site(root.CAU_HINH);
  T.UserError = UserError;
  T.FORMATS = FORMATS;
  T.LETTERS = LETTERS;
  T.MAX_OPTIONS = MAX_OPTIONS;
  T.MAX_LINES = MAX_LINES;
  T.util = {
    escape_xml, strip_diacritics, to_key, to_file_name, new_id, bytes_to_base64, base64_to_bytes, parse_xml,
    text_run, runs_text, slice_runs, same_format, merge_runs, clean_runs, clean_content, text_to_content, content_text, content_key, content_has,
    content_all_format, content_without_format, next_tick,
  };
})(globalThis);
