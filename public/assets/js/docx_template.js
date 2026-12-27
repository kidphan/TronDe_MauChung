/**
 * Phoi de (.docx) voi cac o {{...}}: quet o, dien thong tin, chen cau hoi, chen bang dap an.
 * Sua truc tiep XML cua phoi nen moi dinh dang khac (logo, khung, dau trang, cot) giu nguyen.
 */
(function (root) {
  'use strict';
  const T = root.TronDe;
  const { escape_xml, parse_xml, to_key, content_text } = T.util;

  const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const NS_DECL = `xmlns:w="${W_NS}" xmlns:r="${R_NS}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"`
    + ' xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const FIELD_RE = /\{\{\s*([^{}]{1,80}?)\s*\}\}/g;
  const PART_RE = /^word\/(?:document|header\d*|footer\d*)\.xml$/;
  const TWIPS_PER_PX = 15;
  const EMU_PER_PX = 9525;
  const EMU_PER_MM = 36000;
  const TWIPS_PER_MM = 1440 / 25.4;
  const SHEET_NAME = 'Phieu to';
  const MIN_SHEET_MM = 120; // hep hon thi o to qua nho, dien thoai kho doc
  const BOOKMARK = '_td_c';
  /** Dong co cho trong: gian 1,5 de du cho viet tay; canh trai vi dong cham dai lam chu bi keo gian khi canh deu. */
  const FILL_LINE = { jc: 'left', props: { spacing: '<w:spacing w:before="60" w:after="60" w:line="360" w:lineRule="auto"/>' } };

  /** O web tu dien. Nguoi dung viet co dau hay khong dau deu nhan. */
  const AUTO_FIELDS = {
    ma_de: ['ma_de', 'ma_de_thi', 'de_so', 'ma_so_de'],
    cau_hoi: ['cau_hoi', 'cac_cau_hoi', 'danh_sach_cau_hoi', 'noi_dung_de'],
    so_cau: ['so_cau', 'so_cau_hoi', 'tong_so_cau'],
    so_cau_trac_nghiem: ['so_cau_trac_nghiem'],
    so_cau_dien_tu: ['so_cau_dien_tu'],
    so_cau_tu_luan: ['so_cau_tu_luan'],
    phieu_tra_loi: ['phieu_tra_loi', 'bang_tra_loi'],
    phieu_to: ['phieu_to', 'phieu_to_trac_nghiem', 'phieu_cham'],
    bang_dap_an: ['bang_dap_an', 'dap_an'],
  };
  const AUTO_BY_KEY = new Map(Object.entries(AUTO_FIELDS).flatMap(([name, keys]) => keys.map((k) => [k, name])));
  const BLOCK_FIELDS = new Set(['cau_hoi', 'phieu_tra_loi', 'phieu_to', 'bang_dap_an']);

  /** Nhan de doc cho cac o viet khong dau thuong gap. */
  const KNOWN_LABELS = {
    giao_xu: 'Giáo xứ', giao_phan: 'Giáo phận', giao_hat: 'Giáo hạt', xu_doan: 'Xứ đoàn', ten_ky_thi: 'Tên kỳ thi', ky_thi: 'Kỳ thi', mon: 'Môn', mon_thi: 'Môn thi',
    thoi_gian: 'Thời gian', thoi_gian_lam_bai: 'Thời gian làm bài', ngay_thi: 'Ngày thi', nam_hoc: 'Năm học', nien_hoc: 'Niên học', hoc_ky: 'Học kỳ',
    lop: 'Lớp', khoi: 'Khối', nganh: 'Ngành', cap: 'Cấp', ghi_chu: 'Ghi chú', tieu_de: 'Tiêu đề',
  };

  const PPR_ORDER = ['pStyle', 'keepNext', 'keepLines', 'pageBreakBefore', 'framePr', 'widowControl', 'numPr', 'suppressLineNumbers', 'pBdr', 'shd', 'tabs',
    'suppressAutoHyphens', 'kinsoku', 'wordWrap', 'overflowPunct', 'topLinePunct', 'autoSpaceDE', 'autoSpaceDN', 'bidi', 'adjustRightInd', 'snapToGrid',
    'spacing', 'ind', 'contextualSpacing', 'mirrorIndents', 'suppressOverlap', 'jc', 'textDirection', 'textAlignment', 'textboxTightWrap'];
  const RPR_ORDER = ['rStyle', 'rFonts', 'b', 'bCs', 'i', 'iCs', 'caps', 'smallCaps', 'strike', 'dstrike', 'outline', 'shadow', 'emboss', 'imprint', 'noProof',
    'snapToGrid', 'vanish', 'webHidden', 'color', 'spacing', 'w', 'kern', 'position', 'sz', 'szCs', 'highlight', 'u', 'effect', 'bdr', 'shd', 'fitText', 'vertAlign', 'rtl', 'cs', 'em', 'lang'];

  const child = (node, name) => (node ? Array.from(node.children).find((c) => c.localName === name) || null : null);
  const w_attr = (node, name) => (node ? node.getAttributeNS(W_NS, name) : null);
  const w_all = (node, name) => Array.from(node.getElementsByTagNameNS(W_NS, name));

  function own_texts(p) {
    return w_all(p, 't').filter((t) => {
      let n = t.parentNode;
      while (n && !(n.localName === 'p' && n.namespaceURI === W_NS)) { n = n.parentNode; }
      return n === p;
    });
  }

  function paragraph_text(p) { return own_texts(p).map((t) => t.textContent).join(''); }

  /** Phan tu w: -> chuoi XML gon (bo thuoc tinh ngoai khong gian ten w). */
  function plain_xml(node) {
    const attrs = Array.from(node.attributes).filter((a) => a.namespaceURI === W_NS).map((a) => ` w:${a.localName}="${escape_xml(a.value)}"`).join('');
    const inner = Array.from(node.children).filter((c) => c.namespaceURI === W_NS).map(plain_xml).join('');
    return inner ? `<w:${node.localName}${attrs}>${inner}</w:${node.localName}>` : `<w:${node.localName}${attrs}/>`;
  }

  function props_map(node, skip) {
    const out = {};
    for (const c of node ? node.children : []) { if (c.namespaceURI === W_NS && !skip.includes(c.localName)) { out[c.localName] = plain_xml(c); } }
    return out;
  }

  function ordered(map, order) { return order.filter((k) => map[k]).map((k) => map[k]).join(''); }

  // ---------------------------------------------------------------- Quet phoi

  /**
   * @returns {Promise<{bytes, fields: Array<{key, label}>, auto: string[], errors: string[], warnings: string[]}>}
   */
  async function scan_template(bytes) {
    const zip = T.zip.read_zip(bytes);
    if (!zip.has('word/document.xml')) { throw new T.UserError('Phôi phải là file Word .docx. File .doc cũ cần mở bằng Word rồi lưu lại thành .docx.'); }
    const fields = new Map();
    const auto = new Set();
    const errors = new Set();
    const warnings = new Set();
    for (const [name, entry] of zip) {
      if (!PART_RE.test(name)) { continue; }
      const doc = parse_xml(await T.zip.read_entry(entry), 'Phôi Word');
      if (doc.documentElement.namespaceURI !== W_NS) { throw new T.UserError('Phôi đang lưu ở dạng "Strict Open XML". Hãy mở bằng Word và lưu lại dạng Word Document (.docx).'); }
      for (const p of w_all(doc, 'p')) {
        const text = paragraph_text(p);
        if (!text.includes('{{') && !text.includes('}}')) { continue; }
        for (const m of text.matchAll(FIELD_RE)) {
          const key = to_key(m[1]);
          const auto_name = AUTO_BY_KEY.get(key);
          if (!key) { errors.add(`Ô "${m[0]}" không có tên.`); continue; }
          if (!auto_name) { if (!fields.has(key)) { fields.set(key, m[1] === key ? KNOWN_LABELS[key] || m[1].replace(/_/g, ' ') : m[1].normalize('NFC')); } continue; }
          auto.add(auto_name);
          if (BLOCK_FIELDS.has(auto_name)) {
            if (text.trim() !== m[0]) { errors.add(`Ô ${m[0]} phải đứng một mình trên một dòng, không kèm chữ khác.`); }
            if (name !== 'word/document.xml') { errors.add(`Ô ${m[0]} phải nằm trong thân bài, không đặt ở đầu trang hay chân trang.`); }
            const width = auto_name === 'phieu_to' && name === 'word/document.xml' ? text_area_width(p, doc) : null;
            if (width && width / TWIPS_PER_MM < MIN_SHEET_MM) { warnings.add(`Ô ${m[0]} đang ở chỗ rộng ${Math.round(width / TWIPS_PER_MM / 10)} cm, phiếu tô in ra sẽ nhỏ và khó chấm bằng điện thoại. Nên đặt ở chỗ rộng từ ${MIN_SHEET_MM / 10} cm.`); }
          }
        }
        if (/\{\{|\}\}/.test(text.replace(FIELD_RE, ''))) { errors.add(`Có ô viết thiếu dấu ngoặc ở dòng "${text.trim().slice(0, 60)}".`); }
      }
    }
    if (!auto.has('cau_hoi')) { errors.add('Phôi chưa có ô {{Câu hỏi}} nên không biết chèn câu hỏi vào đâu.'); }
    if (!auto.has('ma_de')) { warnings.add('Phôi chưa có ô {{Mã đề}}: các đề in ra sẽ không phân biệt được với nhau.'); }
    return { bytes, fields: [...fields].map(([key, label]) => ({ key, label })), auto: [...auto], errors: [...errors], warnings: [...warnings] };
  }

  // ---------------------------------------------------------------- Do chu de dan dap an

  let canvas_context = null;
  function text_width_px(text, font) {
    canvas_context = canvas_context || document.createElement('canvas').getContext('2d');
    canvas_context.font = `${font.italic ? 'italic ' : ''}${font.bold ? 'bold ' : ''}${font.size_px}px "${font.name}", "Times New Roman", serif`;
    return canvas_context.measureText(text).width;
  }

  /** Phong chu va co chu thuc te cua o {{Câu hỏi}} (o -> kieu doan -> mac dinh cua van ban). */
  function resolve_font(run_props, style_id, styles_doc, theme_doc) {
    const found = { name: null, size: null };
    const take = (props) => {
      if (!props) { return; }
      const fonts = child(props, 'rFonts');
      if (fonts && !found.name) {
        const theme = w_attr(fonts, 'asciiTheme');
        if (theme && theme_doc) {
          const block = theme_doc.getElementsByTagNameNS('*', theme.startsWith('major') ? 'majorFont' : 'minorFont')[0];
          const latin = child(block, 'latin');
          found.name = latin && latin.getAttribute('typeface');
        } else { found.name = w_attr(fonts, 'ascii') || w_attr(fonts, 'hAnsi'); }
      }
      const size = child(props, 'sz');
      if (size && !found.size) { found.size = Number(w_attr(size, 'val')) / 2; }
    };
    take(run_props);
    if (styles_doc) {
      const styles = w_all(styles_doc, 'style');
      let style = styles.find((s) => (style_id ? w_attr(s, 'styleId') === style_id : w_attr(s, 'type') === 'paragraph' && ['1', 'true'].includes(w_attr(s, 'default'))));
      for (let n = 0; style && n < 20; n++) {
        take(child(style, 'rPr'));
        const parent = w_attr(child(style, 'basedOn'), 'val');
        style = parent ? styles.find((s) => w_attr(s, 'styleId') === parent) : null;
      }
      take(child(w_all(styles_doc, 'rPrDefault')[0], 'rPr'));
    }
    return { name: found.name || 'Times New Roman', size_px: (found.size || 10) * 96 / 72 };
  }

  /** Be rong vung chu (twips) tai doan p; null = khong xac dinh (hop chu, o bang tu gian). */
  function text_area_width(p, doc) {
    for (let n = p.parentNode; n && n.localName !== 'body'; n = n.parentNode) {
      if (n.localName === 'txbxContent') { return null; }
      if (n.localName === 'tc') {
        const width = child(child(n, 'tcPr'), 'tcW');
        return width && w_attr(width, 'type') === 'dxa' ? Number(w_attr(width, 'w')) - 230 : null;
      }
    }
    const section = w_all(doc, 'sectPr').find((s) => p === s.parentNode.parentNode || (p.compareDocumentPosition(s) & 4)); // 4 = dung sau p
    if (!section) { return null; }
    const size = child(section, 'pgSz');
    const margin = child(section, 'pgMar');
    if (!size || !margin) { return null; }
    const num = (node, name) => Number(w_attr(node, name) || 0);
    const total = num(size, 'w') - num(margin, 'left') - num(margin, 'right') - num(margin, 'gutter');
    const cols = child(section, 'cols');
    const first = child(cols, 'col');
    if (first) { return num(first, 'w'); }
    const count = Math.max(1, num(cols, 'num') || 1);
    return Math.floor((total - (count - 1) * Number(w_attr(cols, 'space') || 720)) / count);
  }

  // ---------------------------------------------------------------- Dung XML cau hoi

  function run_xml(run, base, extra) {
    if (run.image) { return run.xml; }
    const map = { ...base };
    if (run.bold || (extra && extra.bold)) { map.b = '<w:b/>'; map.bCs = '<w:bCs/>'; }
    if (run.italic) { map.i = '<w:i/>'; map.iCs = '<w:iCs/>'; }
    if (run.underline) { map.u = '<w:u w:val="single"/>'; }
    if (run.sup || run.sub) { map.vertAlign = `<w:vertAlign w:val="${run.sup ? 'superscript' : 'subscript'}"/>`; }
    const props = ordered(map, RPR_ORDER);
    const body = run.text === '\t' ? '<w:tab/>' : `<w:t xml:space="preserve">${escape_xml(run.text)}</w:t>`;
    return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}${body}</w:r>`;
  }

  function image_xml(image, rel_id, number, max_px) {
    const scale = Math.min(1, max_px / image.width);
    const cx = Math.round(image.width * scale * EMU_PER_PX), cy = Math.round(image.height * scale * EMU_PER_PX);
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${900000 + number}" name="Hinh ${number}"/>`
      + '<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
      + `<pic:pic><pic:nvPicPr><pic:cNvPr id="${900000 + number}" name="Hinh ${number}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rel_id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
      + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }

  /** Phieu to la mot anh PNG kich thuoc co dinh. anchor = {top}: dat giua trang giay, khong phu thuoc le va so cot cua phoi. */
  function sheet_xml(sheet, scale, anchor) {
    const cx = Math.round(sheet.width * scale * EMU_PER_MM), cy = Math.round(sheet.height * scale * EMU_PER_MM), id = 990000;
    const graphic = `<wp:docPr id="${id}" name="${SHEET_NAME}" descr="Phiếu tô trắc nghiệm"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">`
      + `<pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${SHEET_NAME}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${sheet.rel_id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
      + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`;
    const drawing = anchor
      ? `<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="251659264" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="0"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:align>center</wp:align></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>${Math.round(anchor.top * EMU_PER_MM)}</wp:posOffset></wp:positionV><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapTopAndBottom/>${graphic}</wp:anchor>`
      : `<wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/>${graphic}</wp:inline>`;
    return `<w:p><w:pPr>${anchor ? '<w:pageBreakBefore/>' : ''}<w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:left="0" w:right="0" w:firstLine="0"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing>${drawing}</w:drawing></w:r></w:p>`;
  }

  /** Them mot trang rieng o cuoi van ban de in phieu to. */
  function add_sheet_page(doc, sheet) {
    const body = child(doc.documentElement, 'body');
    const section = Array.from(body.children).reverse().find((c) => c.localName === 'sectPr') || null;
    const mm = (node, name, fallback) => (Number(w_attr(node, name)) || fallback) / TWIPS_PER_MM;
    const size = child(section, 'pgSz'), margin = child(section, 'pgMar');
    const page_width = mm(size, 'w', 11906), page_height = mm(size, 'h', 16838), top = Math.max(12, Math.abs(mm(margin, 'top', 850)));
    const holder = doc.createElementNS(W_NS, 'w:p');
    body.insertBefore(holder, section);
    insert_xml(holder, sheet_xml(sheet, Math.min(1, (page_width - 16) / sheet.width, (page_height - top - 15) / sheet.height), { top }));
    holder.remove();
  }

  /**
   * Dung toan bo phan cau hoi thanh chuoi XML.
   * @param ctx {ppr, rpr, left, right, width, font, jc, add_image, max_per_row, show_sections}
   */
  function questions_xml(exam, set, ctx) {
    const out = [];
    let bookmark_id = 900000;
    let number = 0;
    const inner_px = ctx.width ? (ctx.width - ctx.left - ctx.right) / TWIPS_PER_PX : 600;

    const paragraph = (runs, { keep_next = false, left = ctx.left, hanging = 0, tabs = [], jc = ctx.jc, mark = null, props = {} } = {}) => {
      const map = { ...ctx.ppr, keepLines: '<w:keepLines/>', ...props };
      if (keep_next) { map.keepNext = '<w:keepNext/>'; }
      map.ind = `<w:ind w:left="${left + hanging}" w:right="${ctx.right}"${hanging ? ` w:hanging="${hanging}"` : ' w:firstLine="0"'}/>`;
      if (tabs.length) { map.tabs = `<w:tabs>${tabs.map((t) => `<w:tab w:val="left" w:pos="${t}"/>`).join('')}</w:tabs>`; }
      if (jc) { map.jc = `<w:jc w:val="${jc}"/>`; }
      let start = '';
      if (mark !== null) { bookmark_id++; start = `<w:bookmarkStart w:id="${bookmark_id}" w:name="${BOOKMARK}${mark}_${bookmark_id}"/><w:bookmarkEnd w:id="${bookmark_id}"/>`; }
      out.push(`<w:p><w:pPr>${ordered(map, PPR_ORDER)}</w:pPr>${start}${runs.join('')}</w:p>`);
    };
    const text = (value, extra) => run_xml({ text: value }, ctx.rpr, extra);
    const body = (runs, max_px = inner_px) => runs.map((r) => (r.image ? ctx.add_image(r, max_px) : run_xml(r, ctx.rpr)));
    const width_px = (runs) => runs.reduce((sum, r) => sum + (r.image ? r.width : text_width_px(r.text, { ...ctx.font, bold: r.bold, italic: r.italic })), 0);

    /** Dong ke cham de hoc vien viet bai: vien duoi cua doan trong, rong bang vung chu nen dung duoc ca khi phoi chia cot. */
    const add_lines = (count) => {
      const line = (side) => `<w:${side} w:val="dotted" w:sz="4" w:space="0" w:color="808080"/>`;
      const props = { pBdr: `<w:pBdr>${line('bottom')}${line('between')}</w:pBdr>`, spacing: '<w:spacing w:before="0" w:after="0" w:line="440" w:lineRule="exact"/>' };
      for (let i = 0; i < count; i++) { paragraph([], { props, keep_next: i === 0 && count > 1 }); }
    };

    const add_options = (item, mark) => {
      const options = item.order.map((i) => item.question.options[i]);
      const count = options.length;
      const indent = ctx.left + 284;
      const area = inner_px * TWIPS_PER_PX - 284;
      const widest = options.every((o) => o.length === 1)
        ? Math.max(...options.map((o, i) => text_width_px(`${T.LETTERS[i]}. `, { ...ctx.font, bold: true }) + width_px(o[0]))) * TWIPS_PER_PX * 1.05 + 150
        : Infinity;
      const choices = [count, 2, 1].filter((n) => n === 1 || (n <= ctx.max_per_row && n <= count));
      const per_row = ctx.width ? choices.find((n) => n === 1 || widest <= area / n) : 1;
      if (per_row === 1) {
        const hang = Math.max(300, Math.round(text_width_px('D. ', { ...ctx.font, bold: true }) * TWIPS_PER_PX * 1.15));
        options.forEach((o, i) => o.forEach((p, k) => paragraph(
          k === 0 ? [text(`${T.LETTERS[i]}.`, { bold: true }), run_xml({ text: '\t' }, ctx.rpr), ...body(p, inner_px - 45)] : body(p, inner_px - 45),
          { left: k === 0 ? indent : indent + hang, hanging: k === 0 ? hang : 0, keep_next: i < count - 1 || k < o.length - 1, jc: 'left', mark },
        )));
        return;
      }
      const step = Math.floor(area / per_row);
      const tabs = Array.from({ length: per_row - 1 }, (_, i) => indent + step * (i + 1));
      for (let i = 0; i < count; i += per_row) {
        const runs = [];
        for (let k = i; k < Math.min(count, i + per_row); k++) {
          if (k > i) { runs.push(run_xml({ text: '\t' }, ctx.rpr)); }
          runs.push(text(`${T.LETTERS[k]}.`, { bold: true }), text(' '), ...body(options[k][0], step / TWIPS_PER_PX - 25));
        }
        paragraph(runs, { left: indent, tabs, keep_next: i + per_row < count, jc: 'left', mark });
      }
    };

    for (const section of exam.sections) {
      const title = T.mixer.section_title(section, exam.sections);
      if (title && ctx.show_sections) { paragraph([text(title, { bold: true })], { keep_next: true, jc: 'left' }); }
      for (const unit of section.units) {
        const lead = unit.group && set.groups[unit.group] ? set.groups[unit.group].lead : [];
        if (lead.length) {
          const from = number + 1, to = number + unit.items.length;
          lead.forEach((p, i) => paragraph(
            i === 0 ? [text(from === to ? `Dùng cho câu ${from}: ` : `Dùng cho câu ${from} đến câu ${to}: `, { bold: true }), ...body(p)] : body(p), { keep_next: true },
          ));
        }
        for (const item of unit.items) {
          number++;
          const kind = T.mixer.kind_of(item.question), fill = kind === 'fill';
          const stem = fill ? T.blank.printed(item.question.stem) : item.question.stem;
          const lines = kind === 'essay' ? item.question.lines || 0 : 0;
          const more = kind === 'choice' || lines > 0; // con dap an hoac dong ke di lien ben duoi
          stem.forEach((p, i) => paragraph(i === 0 ? [text(`Câu ${number}.`, { bold: true }), text(' '), ...body(p)] : body(p), { keep_next: more || i < stem.length - 1, mark: number, ...(fill ? FILL_LINE : {}) }));
          if (kind === 'choice') { add_options(item, number); } else { add_lines(lines); }
        }
      }
    }
    return out.join('');
  }

  /** Bang so cau / chu cai, moi hang 10 cau. letters = null -> o trong de hoc vien ghi. */
  function answer_table_xml(count, letters, width, rpr) {
    const per_row = Math.min(10, count);
    const head_width = 900;
    const cell_width = Math.floor(((width || 9000) - head_width) / per_row);
    const cell = (value, w, bold) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:keepNext/><w:spacing w:before="40" w:after="40"/><w:ind w:left="0" w:right="0" w:firstLine="0"/><w:jc w:val="center"/></w:pPr>${value === '' ? '' : run_xml({ text: String(value) }, rpr, { bold })}</w:p></w:tc>`;
    const rows = [];
    for (let from = 0; from < count; from += per_row) {
      const cols = Array.from({ length: per_row }, (_, i) => from + i);
      const row = (label, value, bold) => `<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="380" w:hRule="atLeast"/></w:trPr>${cell(label, head_width, true)}${cols.map((i) => cell(i < count ? value(i) : '', cell_width, bold)).join('')}</w:tr>`;
      rows.push(row('Câu', (i) => i + 1, true), row(letters ? 'Đáp án' : 'Trả lời', (i) => (letters ? letters[i] : ''), false));
    }
    const line = (side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`;
    return `<w:tbl><w:tblPr><w:tblW w:w="${head_width + cell_width * per_row}" w:type="dxa"/><w:jc w:val="center"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(line).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr>`
      + `<w:tblGrid><w:gridCol w:w="${head_width}"/>${`<w:gridCol w:w="${cell_width}"/>`.repeat(per_row)}</w:tblGrid>${rows.join('')}</w:tbl>`;
  }

  // ---------------------------------------------------------------- Dien phoi

  /** Thay o {{...}} trong mot doan, giu dinh dang cua run chua dau {{. */
  function fill_paragraph(p, value_of) {
    const nodes = own_texts(p);
    const matches = [...nodes.map((t) => t.textContent).join('').matchAll(FIELD_RE)];
    // Tu cuoi ve dau de vi tri cac o phia truoc khong doi
    for (const m of matches.reverse()) {
      const value = value_of(to_key(m[1]));
      if (value === null) { continue; }
      const start = m.index, end = m.index + m[0].length;
      let pos = 0, first = null, tail = '';
      for (const t of nodes) {
        const len = t.textContent.length;
        const a = Math.max(start, pos), b = Math.min(end, pos + len);
        if (a < b) {
          const s = t.textContent;
          if (!first) { first = t; tail = s.slice(b - pos); t.textContent = s.slice(0, a - pos); }
          else { t.textContent = s.slice(b - pos); }
        }
        pos += len;
      }
      const lines = String(value).split(/\r?\n/);
      first.textContent += lines[0] + (lines.length === 1 ? tail : '');
      let last = first;
      for (let i = 1; i < lines.length; i++) {
        const br = p.ownerDocument.createElementNS(W_NS, 'w:br');
        const t = p.ownerDocument.createElementNS(W_NS, 'w:t');
        t.textContent = lines[i] + (i === lines.length - 1 ? tail : '');
        last.after(br, t);
        last = t;
      }
      for (const t of own_texts(p)) { t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve'); }
    }
  }

  function insert_xml(p, xml) {
    const holder = parse_xml(`<w:body ${NS_DECL}>${xml}</w:body>`, 'Nội dung đề');
    for (const node of Array.from(holder.documentElement.children)) { p.parentNode.insertBefore(p.ownerDocument.importNode(node, true), p); }
  }

  /** Bo doan giu cho sau khi chen; doan mang ngat section, hoac doan cuoi o bang, thi giu lai doan trong. */
  function drop_placeholder(p, after_table) {
    const next = p.nextElementSibling;
    const needs_paragraph = after_table ? !next || next.localName !== 'p' : false;
    if (child(child(p, 'pPr'), 'sectPr') || needs_paragraph) { for (const c of Array.from(p.children)) { if (c.localName !== 'pPr') { c.remove(); } } }
    else { p.remove(); }
  }

  /** Doc phoi mot lan, dung lai cho moi ma de. */
  async function open_template(bytes) {
    const zip = T.zip.read_zip(bytes);
    const parts = new Map();
    for (const [name, entry] of zip) {
      if (PART_RE.test(name) || ['word/styles.xml', 'word/theme/theme1.xml', 'word/_rels/document.xml.rels', '[Content_Types].xml'].includes(name)) {
        parts.set(name, new TextDecoder('utf-8').decode(await T.zip.read_entry(entry)));
      }
    }
    const optional = (name) => (parts.has(name) ? parse_xml(parts.get(name), 'Phôi Word') : null);
    return { zip, parts, styles_doc: optional('word/styles.xml'), theme_doc: optional('word/theme/theme1.xml') };
  }

  function serialize(doc) {
    const xml = new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>\s*/, '');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${xml}`;
  }

  /**
   * @param template ket qua open_template
   * @param job {exam, set, values: {key: text}, options: {max_per_row, show_sections}, sheet?: {bytes, width, height}} sheet = phieu to (mm)
   * @returns {Promise<Uint8Array>} file .docx
   */
  async function render_exam(template, { exam, set, values, options, sheet = null }) {
    // Cau trac nghiem luon dung truoc nen danh so lien tu 1; phieu tra loi va bang dap an chi gom cac cau nay
    const letters = T.mixer.choice_items(exam).map((i) => T.LETTERS[i.answer]);
    const count_of = (test) => String(exam.items.filter((i) => test(i.question)).length);
    const auto = { ma_de: exam.code, so_cau: String(exam.items.length), so_cau_trac_nghiem: String(letters.length), so_cau_dien_tu: count_of(T.mixer.is_fill), so_cau_tu_luan: count_of(T.mixer.is_essay) };
    const value_of = (key) => {
      const name = AUTO_BY_KEY.get(key);
      if (name) { return BLOCK_FIELDS.has(name) ? null : auto[name]; }
      return values[key] === undefined ? '' : values[key];
    };
    const changed = new Map();
    const images = new Map(); // id anh -> {rel_id, path}
    let image_number = 0;
    let sheet_placed = !sheet;
    if (sheet) { sheet = { ...sheet, rel_id: 'rIdTronDePhieu' }; images.set(SHEET_NAME, { rel_id: sheet.rel_id, file: 'media/tron_de_phieu.png', ext: 'png', bytes: sheet.bytes }); }

    for (const [name, source] of template.parts) {
      if (!PART_RE.test(name) || (!source.includes('{') && name !== 'word/document.xml')) { continue; }
      const doc = parse_xml(source, 'Phôi Word');
      const blocks = [];
      for (const p of w_all(doc, 'p')) {
        const text = paragraph_text(p);
        if (!text.includes('{{')) { continue; }
        const m = text.trim().match(/^\{\{\s*([^{}]{1,80}?)\s*\}\}$/);
        const block = m && AUTO_BY_KEY.get(to_key(m[1]));
        if (block && BLOCK_FIELDS.has(block)) { blocks.push({ p, block }); } else { fill_paragraph(p, value_of); }
      }
      for (const { p, block } of blocks) {
        const p_props = child(p, 'pPr');
        const run = own_texts(p)[0].parentNode;
        const run_props = child(run, 'rPr');
        const width = text_area_width(p, doc);
        // Dam / nghieng / to nen cua chinh o {{Câu hỏi}} chi de danh dau cho, khong ap cho ca de
        const rpr = props_map(run_props, ['b', 'bCs', 'i', 'iCs', 'u', 'highlight', 'shd', 'vanish', 'rPrChange']);
        if (block === 'cau_hoi') {
          const ind = child(p_props, 'ind');
          const jc = w_attr(child(p_props, 'jc'), 'val');
          const ctx = {
            ppr: props_map(p_props, ['keepNext', 'keepLines', 'pageBreakBefore', 'framePr', 'numPr', 'tabs', 'ind', 'jc', 'rPr', 'sectPr', 'pPrChange', 'outlineLvl']),
            rpr, width,
            left: Number(w_attr(ind, 'left') || w_attr(ind, 'start') || 0), right: Number(w_attr(ind, 'right') || w_attr(ind, 'end') || 0),
            jc: !jc ? null : jc === 'both' ? 'both' : 'left',
            font: resolve_font(run_props, w_attr(child(p_props, 'pStyle'), 'val'), template.styles_doc, template.theme_doc),
            max_per_row: options.max_per_row, show_sections: options.show_sections,
            add_image: (r, max_px) => {
              if (!images.has(r.image)) {
                const n = images.size + (sheet ? 0 : 1);
                const ext = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/gif': 'gif', 'image/bmp': 'bmp' }[set.images[r.image].mime];
                images.set(r.image, { rel_id: `rIdTronDe${n}`, file: `media/tron_de_${n}.${ext}`, ext });
              }
              image_number++;
              return image_xml(r, images.get(r.image).rel_id, image_number, max_px);
            },
          };
          insert_xml(p, questions_xml(exam, set, ctx));
          drop_placeholder(p, false);
          // O bang phai ket thuc bang mot doan: cau hoi luon la doan nen khong can them
        } else if (block === 'phieu_to') {
          // Moi de mot phieu: chi in o o dau tien
          if (!sheet_placed) { insert_xml(p, sheet_xml(sheet, Math.min(1, width ? width / TWIPS_PER_MM / sheet.width : 1))); sheet_placed = true; drop_placeholder(p, false); } else { drop_placeholder(p, true); }
        } else {
          if (p.previousElementSibling && p.previousElementSibling.localName === 'tbl') { insert_xml(p, '<w:p/>'); }
          if (letters.length) { insert_xml(p, answer_table_xml(letters.length, block === 'bang_dap_an' ? letters : null, width, rpr)); }
          drop_placeholder(p, true);
        }
      }
      if (name === 'word/document.xml' && !sheet_placed) { add_sheet_page(doc, sheet); }
      changed.set(name, serialize(doc));
    }

    if (images.size) {
      const rels = template.parts.get('word/_rels/document.xml.rels') || '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
      const rel_doc = parse_xml(rels, 'Phôi Word');
      const type_doc = parse_xml(template.parts.get('[Content_Types].xml'), 'Phôi Word');
      const known = new Set(Array.from(type_doc.documentElement.children).filter((c) => c.localName === 'Default').map((c) => c.getAttribute('Extension').toLowerCase()));
      for (const { rel_id, file, ext } of images.values()) {
        const rel = rel_doc.createElementNS(rel_doc.documentElement.namespaceURI, 'Relationship');
        rel.setAttribute('Id', rel_id);
        rel.setAttribute('Type', `${R_NS}/image`);
        rel.setAttribute('Target', file);
        rel_doc.documentElement.append(rel);
        if (!known.has(ext)) {
          known.add(ext);
          const def = type_doc.createElementNS(type_doc.documentElement.namespaceURI, 'Default');
          def.setAttribute('Extension', ext);
          def.setAttribute('ContentType', `image/${ext}`);
          type_doc.documentElement.prepend(def);
        }
      }
      changed.set('word/_rels/document.xml.rels', serialize(rel_doc));
      changed.set('[Content_Types].xml', serialize(type_doc));
    }

    const files = [];
    for (const [name, entry] of template.zip) {
      files.push(changed.has(name) ? { name, data: changed.get(name) } : entry);
      changed.delete(name);
    }
    for (const [name, data] of changed) { files.push({ name, data }); }
    for (const [id, { file, bytes }] of images) { files.push({ name: `word/${file}`, data: bytes || T.util.base64_to_bytes(set.images[id].data), store: true }); }
    return T.zip.write_zip(files);
  }

  // ---------------------------------------------------------------- Doc nguoc de doi chieu

  /**
   * Mo lai file vua xuat, doc chu tung cau roi so voi cau goc trong bo cau hoi.
   * Khong dung lai du lieu trung gian cua buoc dung file, nen bat duoc loi o ca khau tron lan khau ghi.
   */
  async function verify_exam(bytes, exam, set, has_code, sheet_key = null) {
    const fail = (message) => { throw new Error(`Đối chiếu file mã đề ${exam.code} không khớp: ${message}`); };
    const squash = (s) => s.normalize('NFC').replace(/[\s\u00a0]+/g, ' ').trim();
    const zip = T.zip.read_zip(bytes);
    const texts = new Map();
    const sheets = [];
    let whole = '';
    for (const [name, entry] of zip) {
      if (!PART_RE.test(name)) { continue; }
      const doc = parse_xml(await T.zip.read_entry(entry), 'File vừa xuất');
      for (const d of w_all(doc, 'drawing')) { if (Array.from(d.getElementsByTagNameNS('*', 'docPr')).some((n) => n.getAttribute('name') === SHEET_NAME)) { sheets.push(d.getElementsByTagNameNS('*', 'blip')[0].getAttributeNS(R_NS, 'embed')); } }
      for (const p of w_all(doc, 'p')) {
        const plain = paragraph_text(p);
        whole += `${plain}\n`;
        if (/\{\{[^{}]+\}\}/.test(plain)) { fail(`còn ô chưa điền "${plain.trim().slice(0, 60)}"`); }
        const mark = Array.from(p.children).find((c) => c.localName === 'bookmarkStart' && (w_attr(c, 'name') || '').startsWith(BOOKMARK));
        if (!mark) { continue; }
        const number = Number(w_attr(mark, 'name').slice(BOOKMARK.length).split('_')[0]);
        let line = '';
        for (const r of w_all(p, 'r')) {
          for (const c of r.children) { line += c.localName === 't' ? c.textContent : c.localName === 'tab' ? ' ' : c.localName === 'drawing' ? '[ảnh]' : ''; }
        }
        texts.set(number, `${texts.get(number) || ''} ${line}`);
      }
    }
    if (texts.size !== exam.items.length) { fail(`có ${texts.size} câu, cần ${exam.items.length} câu`); }
    if (has_code && !whole.includes(exam.code)) { fail('không thấy mã đề trong file'); }
    const originals = new Map(set.questions.map((item) => [item.id, item]));
    exam.items.forEach((item, i) => {
      const original = originals.get(item.question.id);
      const fill = T.mixer.is_fill(original);
      const expected = squash(`Câu ${i + 1}. ${content_text(fill ? T.blank.printed(original.stem) : original.stem)} ${item.order.map((k, j) => `${T.LETTERS[j]}. ${content_text(original.options[k])}`).join(' ')}`);
      const actual = squash(texts.get(i + 1) || '');
      if (actual !== expected) { fail(`câu ${i + 1} khác bản gốc`); }
      if (fill) {
        // Dem lai bang cach khac voi luc in: du so cho trong va khong con dap an trong ngoac
        const blanks = content_text(original.stem).split('[ảnh]').join('').match(/\[[^[\]]*\]/g) || [], clean = actual.split('[ảnh]').join('');
        if (!blanks.length || (clean.match(/\.{20,}/g) || []).length !== blanks.length || blanks.some((b) => clean.includes(b))) { fail(`câu ${i + 1} sai chỗ trống`); }
      }
      if (T.mixer.kind_of(original) !== 'choice') { return; }
      const letter = T.LETTERS[item.answer];
      if (!actual.includes(squash(`${letter}. ${content_text(original.options[original.correct])}`))) { fail(`câu ${i + 1} sai đáp án đúng`); }
    });
    if (sheets.length !== (sheet_key ? 1 : 0)) { fail(`có ${sheets.length} phiếu tô`); }
    if (sheet_key) {
      // Doc chinh anh phieu nam trong file bang bo doc cua trang cham
      const rels = parse_xml(await T.zip.read_entry(zip.get('word/_rels/document.xml.rels')), 'File vừa xuất');
      const target = Array.from(rels.documentElement.children).find((r) => r.getAttribute('Id') === sheets[0]).getAttribute('Target');
      const bitmap = await createImageBitmap(new Blob([await T.zip.read_entry(zip.get(`word/${target}`))], { type: 'image/png' }));
      const canvas = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height });
      canvas.getContext('2d', { willReadFrequently: true }).drawImage(bitmap, 0, 0);
      const read = T.bubble.read_canvas(canvas, sheet_key);
      if (!read.ok || sheet_key.codes[read.index] !== exam.code || read.answers.some((a) => a.state !== 'blank')) { fail('phiếu tô không đọc lại được đúng mã đề'); }
    }
  }

  T.template = { scan_template, open_template, render_exam, verify_exam, AUTO_FIELDS, W_NS };
})(globalThis);
