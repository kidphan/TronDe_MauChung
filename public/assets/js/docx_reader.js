/**
 * Doc .docx thanh danh sach doan van. Giu dam / nghieng / gach chan / mu / anh; nhan tu dong danh so (A. B. Câu 1.)
 * duoc tinh lai tu numbering.xml vi Word khong luu chu do trong van ban.
 * Thu khong ho tro (cong thuc, doi tuong nhung...) duoc danh dau `unsupported`, khong am tham bo qua.
 */
(function (root) {
  'use strict';
  const T = root.TronDe;
  const { parse_xml, text_run, bytes_to_base64, new_id } = T.util;

  const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const EMU_PER_PX = 9525;
  const IMAGE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp' };

  const child = (node, name) => (node ? Array.from(node.children).find((c) => c.localName === name) || null : null);
  const attr = (node, name) => {
    if (!node) { return null; }
    for (const a of node.attributes) { if (a.localName === name) { return a.value; } }
    return null;
  };
  const descendants = (node, name) => Array.from(node.getElementsByTagNameNS('*', name));

  /** Thuoc tinh bat/tat: undefined = khong khai. */
  function toggle(props, name) {
    const e = child(props, name);
    return e ? !['0', 'false', 'off', 'none'].includes(attr(e, 'val') || '1') : undefined;
  }

  function run_props(props) {
    if (!props) { return {}; }
    const out = {};
    const set = (k, v) => { if (v !== undefined) { out[k] = v; } };
    set('bold', toggle(props, 'b'));
    set('italic', toggle(props, 'i'));
    set('underline', toggle(props, 'u'));
    set('hidden', toggle(props, 'vanish'));
    const highlight = child(props, 'highlight');
    const shade = child(props, 'shd');
    if (highlight) { out.highlight = attr(highlight, 'val') !== 'none'; }
    else if (shade) { out.highlight = !['auto', 'FFFFFF', '', null].includes(attr(shade, 'fill')); }
    const color = child(props, 'color');
    if (color) {
      const v = (attr(color, 'val') || 'auto').toUpperCase();
      out.color = attr(color, 'themeColor') ? !/^(text|dark)1$/.test(attr(color, 'themeColor')) : !['AUTO', '000000'].includes(v);
    }
    const align = child(props, 'vertAlign');
    if (align) { out.sup = attr(align, 'val') === 'superscript'; out.sub = attr(align, 'val') === 'subscript'; }
    return out;
  }

  function read_styles(doc) {
    const styles = new Map();
    let default_paragraph = '';
    if (doc) {
      for (const s of descendants(doc, 'style')) {
        const id = attr(s, 'styleId');
        const ppr = child(s, 'pPr');
        styles.set(id, { based_on: attr(child(s, 'basedOn'), 'val'), run: run_props(child(s, 'rPr')), num: child(ppr, 'numPr') });
        if (attr(s, 'type') === 'paragraph' && ['1', 'true'].includes(attr(s, 'default'))) { default_paragraph = id; }
      }
    }
    const chain = (id) => {
      const out = [];
      for (let cur = id, n = 0; cur && styles.has(cur) && n < 20; n++) { out.unshift(styles.get(cur)); cur = styles.get(cur).based_on; }
      return out;
    };
    return {
      default_paragraph,
      run: (id) => Object.assign({}, ...chain(id).map((s) => s.run)),
      num: (id) => chain(id).reduce((found, s) => s.num || found, null),
    };
  }

  function to_roman(n) {
    const table = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
    let s = '';
    for (const [v, r] of table) { while (n >= v) { s += r; n -= v; } }
    return s;
  }

  function format_number(n, format) {
    switch (format) {
      case 'upperLetter': return String.fromCharCode(65 + ((n - 1) % 26)).repeat(Math.floor((n - 1) / 26) + 1);
      case 'lowerLetter': return format_number(n, 'upperLetter').toLowerCase();
      case 'upperRoman': return to_roman(n);
      case 'lowerRoman': return to_roman(n).toLowerCase();
      case 'decimalZero': return String(n).padStart(2, '0');
      case 'none': return '';
      default: return String(n);
    }
  }

  /** Bo dem danh so tu dong. next(numId, level) -> { text, format } hoac null (gach dau dong). */
  function make_numbering(doc) {
    const abstracts = new Map();
    const nums = new Map();
    const read_level = (lvl) => ({
      start: Number(attr(child(lvl, 'start'), 'val') ?? 1), format: attr(child(lvl, 'numFmt'), 'val') || 'decimal',
      text: attr(child(lvl, 'lvlText'), 'val') || '', run: run_props(child(lvl, 'rPr')),
    });
    if (doc) {
      for (const a of descendants(doc, 'abstractNum')) {
        const levels = new Map();
        for (const lvl of a.children) { if (lvl.localName === 'lvl') { levels.set(Number(attr(lvl, 'ilvl')), read_level(lvl)); } }
        abstracts.set(attr(a, 'abstractNumId'), levels);
      }
      for (const n of descendants(doc, 'num')) {
        const abstract_id = attr(child(n, 'abstractNumId'), 'val');
        const levels = new Map(abstracts.get(abstract_id) || []);
        const restarts = new Map();
        for (const o of n.children) {
          if (o.localName !== 'lvlOverride') { continue; }
          const i = Number(attr(o, 'ilvl'));
          if (child(o, 'lvl')) { levels.set(i, read_level(child(o, 'lvl'))); }
          if (child(o, 'startOverride')) { restarts.set(i, Number(attr(child(o, 'startOverride'), 'val'))); }
        }
        nums.set(attr(n, 'numId'), { abstract_id, levels, restarts, used: false });
      }
    }
    // Cac danh sach cung abstractNum dem chung, tru khi num khai startOverride (Word: "bat dau lai tu 1")
    const counters = new Map();
    return function next(num_id, level) {
      const num = nums.get(num_id);
      const def = num && num.levels.get(level);
      if (!def) { return null; }
      if (!counters.has(num.abstract_id)) { counters.set(num.abstract_id, []); }
      const count = counters.get(num.abstract_id);
      if (!num.used) { num.used = true; for (const [i, v] of num.restarts) { count[i] = v - 1; } }
      count[level] = (count[level] === undefined ? def.start - 1 : count[level]) + 1;
      count.length = level + 1; // cap sau bat dau lai
      if (def.format === 'bullet') { return null; }
      const text = def.text.replace(/%([1-9])/g, (_, d) => {
        const i = Number(d) - 1;
        const l = num.levels.get(i);
        return l ? format_number(count[i] === undefined ? l.start : count[i], l.format) : '';
      });
      return { text, run: def.run };
    };
  }

  function rel_target(base_dir, target) {
    if (target.startsWith('/')) { return target.slice(1); }
    const parts = `${base_dir}/${target}`.split('/');
    const out = [];
    for (const p of parts) { if (p === '..') { out.pop(); } else if (p !== '.' && p !== '') { out.push(p); } }
    return out.join('/');
  }

  /**
   * @returns {Promise<{paragraphs: Array<Array<run>>, images: Object, notes: string[]}>}
   *   run co them co dau vet: highlight, color, auto (nhan danh so tu dong)
   */
  async function read_docx(bytes) {
    const zip = T.zip.read_zip(bytes);
    const load = async (name) => (zip.has(name) ? parse_xml(await T.zip.read_entry(zip.get(name)), 'File Word') : null);
    const doc = await load('word/document.xml');
    if (!doc) { throw new T.UserError('File này không phải văn bản Word (.docx).'); }
    const styles = read_styles(await load('word/styles.xml'));
    const next_number = make_numbering(await load('word/numbering.xml'));
    const rels_doc = await load('word/_rels/document.xml.rels');
    const rels = new Map();
    for (const r of rels_doc ? descendants(rels_doc, 'Relationship') : []) {
      rels.set(r.getAttribute('Id'), { target: r.getAttribute('Target') || '', external: r.getAttribute('TargetMode') === 'External' });
    }
    const images = {};
    const image_ids = new Map();
    const paragraphs = [];
    const notes = new Set();

    async function image_run(rel_id, width, height) {
      const rel = rels.get(rel_id);
      if (!rel || rel.external) { return { unsupported: 'ảnh liên kết ngoài' }; }
      const path = rel_target('word', rel.target);
      const mime = IMAGE_TYPES[path.split('.').pop().toLowerCase()];
      if (!mime) { return { unsupported: 'ảnh vẽ (EMF/WMF/SVG)' }; }
      if (!zip.has(path)) { return { unsupported: 'ảnh bị thiếu' }; }
      if (!image_ids.has(path)) {
        const id = new_id();
        images[id] = { mime, data: bytes_to_base64(await T.zip.read_entry(zip.get(path))) };
        image_ids.set(path, id);
      }
      return { image: image_ids.get(path), width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
    }

    async function read_drawing(node, out) {
      const blip = descendants(node, 'blip')[0];
      if (blip) {
        const extent = descendants(node, 'extent')[0];
        out.push(await image_run(blip.getAttributeNS(REL_NS, 'embed'), Number(attr(extent, 'cx') || 0) / EMU_PER_PX || 200, Number(attr(extent, 'cy') || 0) / EMU_PER_PX || 150));
      } else {
        out.push({ unsupported: descendants(node, 'txbxContent').length ? 'hộp chữ' : 'hình vẽ hoặc biểu đồ' });
      }
    }

    async function read_pict(node, out) {
      const data = descendants(node, 'imagedata')[0];
      if (!data) {
        if (descendants(node, 'txbxContent').length) { out.push({ unsupported: 'hộp chữ' }); }
        return;
      }
      const shape = descendants(node, 'shape')[0];
      const style = (shape && shape.getAttribute('style')) || '';
      const size = (name) => { const m = style.match(new RegExp(`(?:^|;)\\s*${name}:\\s*([\\d.]+)(pt|in|cm|px)?`)); return m ? Number(m[1]) * ({ pt: 96 / 72, in: 96, cm: 96 / 2.54 }[m[2]] || 1) : 0; };
      out.push(await image_run(data.getAttributeNS(REL_NS, 'id'), size('width') || 200, size('height') || 150));
    }

    async function read_run(node, base, out) {
      const props = child(node, 'rPr');
      const style_id = attr(child(props, 'rStyle'), 'val');
      const format = { ...base, ...(style_id ? styles.run(style_id) : {}), ...run_props(props) };
      if (format.hidden) { return; }
      const push = (text) => {
        const run = text_run(text, format);
        if (format.highlight) { run.highlight = true; }
        if (format.color) { run.color = true; }
        out.push(run);
      };
      for (const c of node.children) {
        switch (c.localName) {
          case 't': push(c.textContent); break;
          case 'tab': case 'ptab': push('\t'); break;
          case 'br': if (!['page', 'column'].includes(attr(c, 'type'))) { push('\n'); } break;
          case 'cr': push('\n'); break;
          case 'noBreakHyphen': push('-'); break;
          case 'sym': out.push({ unsupported: 'ký hiệu đặc biệt' }); break;
          case 'object': out.push({ unsupported: 'công thức hoặc đối tượng nhúng' }); break;
          case 'drawing': await read_drawing(c, out); break;
          case 'pict': await read_pict(c, out); break;
          case 'AlternateContent': {
            const pick = child(c, 'Choice') || child(c, 'Fallback');
            for (const d of pick ? pick.children : []) {
              if (d.localName === 'drawing') { await read_drawing(d, out); }
              if (d.localName === 'pict') { await read_pict(d, out); }
            }
            break;
          }
          default: break;
        }
      }
    }

    async function read_inline(node, base, out) {
      for (const c of node.children) {
        if (c.localName === 'r') { await read_run(c, base, out); }
        else if (c.localName === 'oMath' || c.localName === 'oMathPara') { out.push({ unsupported: 'công thức toán' }); }
        else if (['hyperlink', 'ins', 'smartTag', 'fldSimple', 'sdt', 'sdtContent', 'moveTo', 'customXml', 'dir', 'bdo'].includes(c.localName)) { await read_inline(c, base, out); }
      }
    }

    async function read_paragraph(p) {
      const props = child(p, 'pPr');
      const style_id = attr(child(props, 'pStyle'), 'val') || styles.default_paragraph;
      const base = styles.run(style_id);
      const runs = [];
      const num = child(props, 'numPr') || styles.num(style_id);
      if (num) {
        const id = attr(child(num, 'numId'), 'val') || attr(child(styles.num(style_id), 'numId'), 'val');
        const label = id && id !== '0' ? next_number(id, Number(attr(child(num, 'ilvl'), 'val') || 0)) : null;
        if (label && label.text) {
          const format = { ...base, ...run_props(child(props, 'rPr')), ...label.run };
          const run = text_run(`${label.text} `, format);
          if (format.highlight) { run.highlight = true; }
          if (format.color) { run.color = true; }
          run.auto = true;
          runs.push(run);
        }
      }
      await read_inline(p, base, runs);
      paragraphs.push(runs);
    }

    async function read_block(node) {
      for (const c of node.children) {
        if (c.localName === 'p') { await read_paragraph(c); }
        else if (c.localName === 'tbl') {
          notes.add('File có bảng: chữ trong bảng được đọc lần lượt theo từng ô, từ trái sang phải.');
          for (const row of c.children) {
            if (row.localName !== 'tr') { continue; }
            for (const cell of row.children) { if (cell.localName === 'tc') { await read_block(cell); } }
          }
        } else if (['sdt', 'sdtContent', 'ins', 'customXml', 'moveTo'].includes(c.localName)) { await read_block(c); }
      }
    }

    await read_block(child(doc.documentElement, 'body'));
    if (descendants(doc, 'del').length || descendants(doc, 'ins').length) {
      notes.add('File đang bật theo dõi sửa đổi (Track Changes): phần đã xoá bị bỏ, phần thêm vào được giữ.');
    }
    return { paragraphs, images, notes: [...notes] };
  }

  T.docx_reader = { read_docx };
})(globalThis);
