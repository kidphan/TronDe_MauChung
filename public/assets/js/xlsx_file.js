/** Doc bang cau hoi tu .xlsx va ghi .xlsx (bang dap an, file mau). */
(function (root) {
  'use strict';
  const T = root.TronDe;
  const { escape_xml, parse_xml, text_run, merge_runs } = T.util;

  const MAX_ROWS = 5000;
  const MAX_COLS = 60;
  const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

  function column_index(ref) {
    let n = 0;
    for (const ch of ref) {
      const c = ch.charCodeAt(0);
      if (c < 65 || c > 90) { break; }
      n = n * 26 + (c - 64);
    }
    return n - 1;
  }

  function column_name(index) {
    let s = '';
    for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) { s = String.fromCharCode(65 + ((n - 1) % 26)) + s; }
    return s;
  }

  const all = (node, name) => Array.from(node.getElementsByTagNameNS('*', name));
  const child = (node, name) => Array.from(node.children).find((c) => c.localName === name) || null;

  /** <si> hoac <is>: chu thuong hoac nhieu run co dinh dang; bo phien am <rPh>. */
  function string_runs(node) {
    const runs = [];
    for (const c of node.children) {
      if (c.localName === 't') { runs.push({ text: c.textContent }); }
      if (c.localName !== 'r') { continue; }
      const pr = child(c, 'rPr');
      const on = (name) => { const e = pr && child(pr, name); return !!e && !['0', 'false', 'none'].includes(e.getAttribute('val') || ''); };
      const align = pr && child(pr, 'vertAlign');
      const t = child(c, 't');
      runs.push(text_run(t ? t.textContent : '', {
        bold: on('b'), italic: on('i'), underline: on('u'),
        sup: align && align.getAttribute('val') === 'superscript', sub: align && align.getAttribute('val') === 'subscript',
      }));
    }
    return merge_runs(runs);
  }

  function is_date_format(code) {
    const plain = code.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '');
    return /[dmyhs]/i.test(plain) && !/general/i.test(plain);
  }

  function date_styles(doc) {
    const custom = new Map(all(doc, 'numFmt').map((n) => [n.getAttribute('numFmtId'), n.getAttribute('formatCode') || '']));
    const xfs = all(doc, 'cellXfs')[0];
    return (xfs ? Array.from(xfs.children) : []).map((xf) => {
      const id = Number(xf.getAttribute('numFmtId') || 0);
      return (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (custom.has(String(id)) && is_date_format(custom.get(String(id))));
    });
  }

  /**
   * @returns {Promise<Array<{name, rows: Array<{number, cells: Array<?{runs, problem?}>}>}>>} bo qua sheet an
   */
  async function read_xlsx(bytes) {
    const zip = T.zip.read_zip(bytes);
    const load = async (name) => (zip.has(name) ? parse_xml(await T.zip.read_entry(zip.get(name)), 'File Excel') : null);
    const book = await load('xl/workbook.xml');
    const rels = await load('xl/_rels/workbook.xml.rels');
    if (!book || !rels) { throw new T.UserError('File này không phải bảng tính Excel (.xlsx).'); }
    const targets = new Map(all(rels, 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target') || '']));
    const shared_doc = await load('xl/sharedStrings.xml');
    const shared = shared_doc ? all(shared_doc, 'si').map(string_runs) : [];
    const style_doc = await load('xl/styles.xml');
    const dates = style_doc ? date_styles(style_doc) : [];
    const sheets = [];
    for (const s of all(book, 'sheet')) {
      if ((s.getAttribute('state') || 'visible') !== 'visible') { continue; }
      const target = targets.get(s.getAttributeNS(REL_NS, 'id')) || '';
      const doc = await load(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
      if (!doc) { continue; }
      const rows = [];
      let number = 0;
      for (const row of all(doc, 'row')) {
        number = Number(row.getAttribute('r')) || number + 1;
        if (rows.length >= MAX_ROWS) { throw new T.UserError(`Sheet "${s.getAttribute('name')}" có hơn ${MAX_ROWS} dòng.`); }
        const cells = [];
        let col = -1;
        for (const c of row.children) {
          if (c.localName !== 'c') { continue; }
          const ref = c.getAttribute('r');
          col = ref ? column_index(ref) : col + 1;
          if (col >= MAX_COLS) { continue; }
          cells[col] = read_cell(c, shared, dates);
        }
        rows.push({ number, cells });
      }
      sheets.push({ name: s.getAttribute('name') || '', rows });
    }
    return sheets;
  }

  function read_cell(c, shared, dates) {
    const type = c.getAttribute('t') || 'n';
    const v = child(c, 'v');
    const value = v ? v.textContent : '';
    if (type === 's') { return { runs: shared[Number(value)] || [] }; }
    if (type === 'inlineStr') { const is = child(c, 'is'); return { runs: is ? string_runs(is) : [] }; }
    if (type === 'str') { return { runs: value === '' ? [] : [{ text: value }] }; }
    if (type === 'b') { return { runs: [{ text: value === '1' ? 'Đúng' : 'Sai' }] }; }
    if (type === 'e') { return { runs: [{ text: value }], problem: `ô ${c.getAttribute('r')} đang báo lỗi công thức ${value}` }; }
    if (value === '') { return null; }
    if (dates[Number(c.getAttribute('s') || 0)]) {
      // "25/12" go vao o thuong bi Excel doi thanh ngay thang: khong doan lai y nguoi soan
      return { runs: [], problem: `ô ${c.getAttribute('r')} đã bị Excel đổi thành kiểu ngày tháng; hãy định dạng ô là Text rồi gõ lại` };
    }
    // Excel luu 0.1+0.2 thanh 0.30000000000000004; 15 chu so co nghia la dung so nguoi dung thay
    const n = Number(value);
    return { runs: [{ text: Number.isFinite(n) ? String(Number(n.toPrecision(15))).replace('.', ',') : value }] };
  }

  // ---------------------------------------------------------------- Ghi

  /** Kieu o co san: ten -> chi so trong cellXfs ben duoi. */
  const STYLES = { normal: 0, text: 1, head: 2, center: 3, strong: 4, note: 5, title: 6 };
  const STYLES_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<fonts count="5"><font><sz val="11"/><name val="Calibri"/></font>'
    + '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>'
    + '<font><b/><sz val="11"/><name val="Calibri"/></font>'
    + '<font><i/><sz val="10"/><color rgb="FF5D6B7E"/><name val="Calibri"/></font>'
    + '<font><b/><sz val="14"/><color rgb="FF003467"/><name val="Calibri"/></font></fonts>'
    + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
    + '<fill><patternFill patternType="solid"><fgColor rgb="FF005CB8"/><bgColor indexed="64"/></patternFill></fill></fills>'
    + '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>'
    + '<border><left style="thin"><color rgb="FFC8D1DC"/></left><right style="thin"><color rgb="FFC8D1DC"/></right>'
    + '<top style="thin"><color rgb="FFC8D1DC"/></top><bottom style="thin"><color rgb="FFC8D1DC"/></bottom><diagonal/></border></borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + '<cellXfs count="7">'
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
    + '<xf numFmtId="49" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>'
    + '<xf numFmtId="49" fontId="1" fillId="2" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>'
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
    + '<xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
    + '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>'
    + '<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
    + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  function cell_xml(ref, cell) {
    if (cell === null || cell === undefined || cell === '') { return ''; }
    const { value, style = 'normal' } = typeof cell === 'object' ? cell : { value: cell };
    const s = STYLES[style];
    if (value === '' || value === null || value === undefined) { return `<c r="${ref}" s="${s}"/>`; }
    if (typeof value === 'number') { return `<c r="${ref}" s="${s}"><v>${value}</v></c>`; }
    return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${escape_xml(value)}</t></is></c>`;
  }

  /**
   * @param {Array<{name, rows, widths?, freeze?: {row, col}, column_style?, lists?: Array<{range, values}>}>} sheets
   */
  async function write_xlsx(sheets) {
    const files = [];
    const sheet_xml = (s) => {
      const cols = (s.widths || []).map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"${s.column_style ? ` style="${STYLES[s.column_style]}"` : ''}/>`).join('');
      const pane = s.freeze
        ? `<pane${s.freeze.col ? ` xSplit="${s.freeze.col}"` : ''}${s.freeze.row ? ` ySplit="${s.freeze.row}"` : ''} topLeftCell="${column_name(s.freeze.col || 0)}${(s.freeze.row || 0) + 1}" activePane="${s.freeze.col && s.freeze.row ? 'bottomRight' : s.freeze.row ? 'bottomLeft' : 'topRight'}" state="frozen"/>`
        : '';
      const rows = s.rows.map((r, i) => `<row r="${i + 1}">${r.map((c, j) => cell_xml(`${column_name(j)}${i + 1}`, c)).join('')}</row>`).join('');
      const list = s.lists
        ? `<dataValidations count="${s.lists.length}">${s.lists.map((l) => `<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="Chưa đúng" error="Chỉ chọn một giá trị trong danh sách." sqref="${l.range}"><formula1>"${l.values.join(',')}"</formula1></dataValidation>`).join('')}</dataValidations>`
        : '';
      return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        + `<sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews>${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${rows}</sheetData>${list}</worksheet>`;
    };
    files.push({
      name: '[Content_Types].xml',
      data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
        + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        + sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
        + '</Types>',
    });
    files.push({
      name: '_rels/.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL_NS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    });
    files.push({
      name: 'xl/workbook.xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL_NS}"><sheets>`
        + sheets.map((s, i) => `<sheet name="${escape_xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>',
    });
    files.push({
      name: 'xl/_rels/workbook.xml.rels',
      data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL_NS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
        + `<Relationship Id="rId${sheets.length + 1}" Type="${REL_NS}/styles" Target="styles.xml"/></Relationships>`,
    });
    files.push({ name: 'xl/styles.xml', data: STYLES_XML });
    sheets.forEach((s, i) => files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheet_xml(s) }));
    return T.zip.write_zip(files);
  }

  T.xlsx = { read_xlsx, write_xlsx, column_name };
})(globalThis);
