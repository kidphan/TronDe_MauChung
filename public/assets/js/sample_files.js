/** File mau tai ve (Word, Excel, phoi) va bo cau hoi mau. Noi dung mau nam o mot cho de ba file luon khop nhau. */
(function (root) {
  'use strict';
  const T = root.TronDe;
  const { escape_xml } = T.util;

  const LEAD = 'Một người đi từ Giêrusalem xuống Giêrikhô, bị kẻ cướp đánh trọng thương. Thầy tư tế và thầy Lêvi đi ngang qua đều tránh sang bên kia đường. Một người Samari thấy vậy thì chạnh lòng thương, băng bó vết thương rồi đưa nạn nhân về quán trọ săn sóc.';
  const SECTION_1 = 'PHẦN I. GIÁO LÝ';
  const SECTION_2 = 'PHẦN II. KINH THÁNH';
  /** [phan, nhom, cau hoi, dap an..., chu cai dung] */
  const SAMPLE = [
    [SECTION_1, '', 'Hội Thánh Công Giáo có mấy Bí tích?', ['5', '6', '7', '10'], 'C'],
    [SECTION_1, '', 'Bí tích nào là cửa ngõ dẫn vào các Bí tích khác?', ['Bí tích Rửa Tội', 'Bí tích Thêm Sức', 'Bí tích Thánh Thể', 'Bí tích Hòa Giải'], 'A'],
    [SECTION_1, '', 'Một Thiên Chúa có mấy Ngôi?', ['Một', 'Hai', 'Ba', 'Bốn'], 'C'],
    [SECTION_1, '', 'Lễ Chúa Giáng Sinh được mừng vào ngày nào?', ['06/01', '25/03', '15/08', '25/12'], 'D'],
    [SECTION_1, '', 'Ba nhân đức đối thần là những nhân đức nào?', ['Tin, cậy, mến', 'Khôn ngoan, công bằng, can đảm', 'Khó nghèo, khiết tịnh, vâng phục', 'Hiền lành, khiêm nhường, nhẫn nại'], 'A'],
    [SECTION_1, '', 'Việc nào giúp ta thánh hóa ngày Chúa nhật?', ['Tham dự Thánh lễ', 'Nghỉ ngơi và dành thời giờ cho Chúa', 'Làm việc bác ái', 'Tất cả các ý trên'], 'D'],
    [SECTION_1, '', 'Ngày 29 tháng 6, Hội Thánh mừng kính vị thánh nào?', ['Thánh Phêrô', 'Thánh Phaolô', 'Cả A và B đều đúng', 'Cả A và B đều sai'], 'C'],
    [SECTION_2, '', 'Chúa Giêsu sinh ra tại đâu?', ['Nadarét', 'Bêlem', 'Giêrusalem', 'Caphácnaum'], 'B'],
    [SECTION_2, '', 'Ai đã làm phép rửa cho Chúa Giêsu tại sông Giođan?', ['Thánh Phêrô', 'Thánh Gioan Tẩy Giả', 'Thánh Giuse', 'Thánh Phaolô'], 'B'],
    [SECTION_2, '', 'Chúa Giêsu lập Bí tích Thánh Thể khi nào?', ['Tại tiệc cưới Cana', 'Trong bữa Tiệc Ly', 'Trên núi Tabor', 'Khi Người lên trời'], 'B'],
    [SECTION_2, 'N1', 'Ai đã dừng lại giúp người bị nạn?', ['Thầy tư tế', 'Thầy Lêvi', 'Người Samari', 'Chủ quán trọ'], 'C'],
    [SECTION_2, 'N1', 'Dụ ngôn này nằm trong sách Tin Mừng nào?', ['Tin Mừng Mátthêu', 'Tin Mừng Máccô', 'Tin Mừng Luca', 'Tin Mừng Gioan'], 'C'],
  ];

  const PINNED = 3; // cau minh hoa cach ghi "Cố định"
  const FILL_SECTION = 'PHẦN III. ĐIỀN TỪ VÀO CHỖ TRỐNG';
  /** Tu can dien nam trong ngoac vuong. Cau thu hai ghi bang dong cham kem dong "Đáp án:" de minh hoa cach con lai. */
  const SAMPLE_FILLS = [
    [FILL_SECTION, 'Chúa Giêsu đã chọn mười hai [Tông đồ] để các ông ở với Người và đi rao giảng.'],
    [FILL_SECTION, 'Khi làm dấu Thánh Giá, ta đọc: Nhân danh [Cha] và [Con] và [Thánh Thần]'],
  ];
  const dotted = (stem) => ({ stem: stem.replace(/\[[^\]]*\]/g, '..........'), answers: [...stem.matchAll(/\[([^\]]*)\]/g)].map((m) => m[1]).join('; ') });

  /** [phan, cau hoi, goi y cham, so dong ke] */
  const SAMPLE_ESSAYS = [
    ['PHẦN IV. TỰ LUẬN', 'Em hãy kể tên bảy Bí tích của Hội Thánh.', 'Rửa Tội, Thêm Sức, Thánh Thể, Hòa Giải, Xức Dầu Bệnh Nhân, Truyền Chức Thánh, Hôn Phối.', 4],
    ['PHẦN IV. TỰ LUẬN', 'Dụ ngôn người Samari nhân hậu dạy em điều gì? Hãy nêu một việc em sẽ làm trong tuần này.', 'Yêu thương người gặp khó khăn, không phân biệt quen lạ. Việc làm phải cụ thể.', 6],
  ];

  const p = (runs, props = '') => `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ''}${runs}</w:p>`;
  const r = (text, props = '') => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${escape_xml(text)}</w:t></w:r>`;
  const TAB = '<w:r><w:tab/></w:r>';
  const BOLD = '<w:b/><w:bCs/>';
  const CENTER = '<w:jc w:val="center"/>';

  /** Goi .docx toi thieu, kho A4, Times New Roman 12. */
  async function make_docx(body, { header = '', footer = '' } = {}) {
    const doc_ns = `xmlns:w="${T.template.W_NS}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"`;
    const xml = (s) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${s}`;
    const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const word = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
    const parts = [header && ['header1', 'hdr', 'header', header], footer && ['footer1', 'ftr', 'footer', footer]].filter(Boolean);
    const section = `<w:sectPr>${parts.map(([, , kind], i) => `<w:${kind}Reference w:type="default" r:id="rId${i + 2}"/>`).join('')}<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="851" w:right="851" w:bottom="851" w:left="1134" w:header="454" w:footer="454" w:gutter="0"/><w:cols w:space="708"/></w:sectPr>`;
    return T.zip.write_zip([
      { name: '[Content_Types].xml', data: xml(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${word}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${word}.styles+xml"/>${parts.map(([file, , kind]) => `<Override PartName="/word/${file}.xml" ContentType="${word}.${kind}+xml"/>`).join('')}</Types>`) },
      { name: '_rels/.rels', data: xml(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="word/document.xml"/></Relationships>`) },
      { name: 'word/document.xml', data: xml(`<w:document ${doc_ns}><w:body>${body}${section}</w:body></w:document>`) },
      { name: 'word/_rels/document.xml.rels', data: xml(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/styles" Target="styles.xml"/>${parts.map(([file, , kind], i) => `<Relationship Id="rId${i + 2}" Type="${rel}/${kind}" Target="${file}.xml"/>`).join('')}</Relationships>`) },
      { name: 'word/styles.xml', data: xml(`<w:styles ${doc_ns}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>`) },
      ...parts.map(([file, tag, , inner]) => ({ name: `word/${file}.xml`, data: xml(`<w:${tag} ${doc_ns}>${inner}</w:${tag}>`) })),
    ]);
  }

  async function sample_questions_docx() {
    const guide = [
      '# HƯỚNG DẪN: dòng bắt đầu bằng dấu # là ghi chú, web sẽ bỏ qua.',
      '# 1. Mỗi câu bắt đầu bằng "Câu 1.", "Câu 2."... Đáp án bắt đầu bằng A. B. C. D. (tối đa 8 đáp án).',
      '# 2. Nhiều đáp án trên cùng một dòng thì cách nhau bằng phím Tab.',
      '# 3. Đánh dấu đáp án đúng bằng một trong các cách: gạch chân, tô màu, in đậm chữ cái; đặt dấu * trước chữ cái (*C.); hoặc ghi dòng "Đáp án: C" dưới câu.',
      '# 4. Chia phần bằng dòng "PHẦN I. ...". Các câu chung một đoạn dẫn thì đặt giữa [Nhóm] và [Hết nhóm].',
      '# 5. Câu hỏi và đáp án được chèn ảnh PNG/JPG. Chưa đọc được công thức toán và hộp chữ.',
      '# 6. Câu phải có trong mọi mã đề: ghi [Cố định] sau số câu. Muốn luôn là câu số 5 của đề: ghi [Cố định số 5].',
      '# 7. Câu tự luận: đặt trong phần có chữ "Tự luận", hoặc ghi [Tự luận] sau số câu. Ghi [6 dòng] để chừa 6 dòng kẻ. Dòng "Gợi ý: ..." chỉ in ở file đáp án.',
      '# 8. Câu điền từ: đặt trong phần có chữ "Điền từ", hoặc ghi [Điền từ] sau số câu. Từ cần điền đặt trong ngoặc vuông: Chúa Giêsu sinh tại [Bêlem]. Hoặc để dòng chấm rồi ghi "Đáp án: Cha; Con" ở dòng dưới.',
    ].map((t) => p(r(t, '<w:i/><w:color w:val="5D6B7E"/><w:sz w:val="20"/>')));
    const out = [...guide, p('')];
    let section = '', group = '';
    SAMPLE.forEach(([sec, grp, stem, options, answer], i) => {
      if (group && grp !== group) { out.push(p(r('[Hết nhóm]'))); group = ''; }
      if (sec !== section) { section = sec; out.push(p(r(sec, BOLD), '<w:spacing w:before="160" w:after="60"/>')); }
      if (grp && grp !== group) { group = grp; out.push(p(r(`[Nhóm] ${LEAD}`), '<w:spacing w:before="80"/>')); }
      out.push(p(r(`Câu ${i + 1}. `, BOLD) + r(i === PINNED ? `[Cố định] ${stem}` : stem), '<w:spacing w:before="80"/>'));
      const by_line = i === 7; // mot cau minh hoa cach ghi "Dap an:"
      const label = (k) => r(`${T.LETTERS[k]}.`, T.LETTERS[k] === answer && !by_line ? `${BOLD}<w:color w:val="C00000"/><w:u w:val="single"/>` : BOLD);
      if (options.every((o) => o.length < 14)) {
        out.push(p(options.map((o, k) => (k ? TAB : '') + label(k) + r(` ${o}`)).join(''), '<w:tabs><w:tab w:val="left" w:pos="2600"/><w:tab w:val="left" w:pos="4900"/><w:tab w:val="left" w:pos="7200"/></w:tabs><w:ind w:left="284"/>'));
      } else { options.forEach((o, k) => out.push(p(label(k) + r(` ${o}`), '<w:ind w:left="284"/>'))); }
      if (by_line) { out.push(p(r(`Đáp án: ${answer}`))); }
    });
    out.push(p(r('[Hết nhóm]')));
    const open_section = (sec) => { if (sec !== section) { section = sec; out.push(p(r(sec, BOLD), '<w:spacing w:before="160" w:after="60"/>')); } };
    SAMPLE_FILLS.forEach(([sec, stem], i) => {
      open_section(sec);
      const plain = dotted(stem);
      out.push(p(r(`Câu ${SAMPLE.length + i + 1}. `, BOLD) + r(i ? plain.stem : stem), '<w:spacing w:before="80"/>'));
      if (i) { out.push(p(r(`Đáp án: ${plain.answers}`))); }
    });
    SAMPLE_ESSAYS.forEach(([sec, stem, guide, lines], i) => {
      open_section(sec);
      out.push(p(r(`Câu ${SAMPLE.length + SAMPLE_FILLS.length + i + 1}. `, BOLD) + r(`[Tự luận, ${lines} dòng] ${stem}`), '<w:spacing w:before="80"/>'), p(r(`Gợi ý: ${guide}`)));
    });
    return make_docx(out.join(''));
  }

  async function sample_questions_xlsx() {
    const head = ['STT', 'Phần', 'Câu hỏi', 'A', 'B', 'C', 'D', 'E', 'Đáp án đúng', 'Nhóm', 'Đoạn dẫn', 'Cố định', 'Loại', 'Gợi ý chấm', 'Số dòng'].map((value) => ({ value, style: 'head' }));
    const text = (value) => ({ value, style: 'text' });
    let last_group = '';
    const rows = SAMPLE.map(([sec, grp, stem, options, answer], i) => {
      const lead = grp && grp !== last_group ? LEAD : '';
      last_group = grp;
      return [String(i + 1), sec, stem, ...options, ...new Array(5 - options.length).fill(''), answer, grp, lead, i === PINNED ? 'x' : '', 'Trắc nghiệm', '', ''].map(text);
    });
    SAMPLE_FILLS.forEach(([sec, stem], i) => { const plain = dotted(stem); rows.push([String(SAMPLE.length + i + 1), sec, i ? plain.stem : stem, '', '', '', '', '', i ? plain.answers : '', '', '', '', 'Điền từ', '', ''].map(text)); });
    SAMPLE_ESSAYS.forEach(([sec, stem, guide, lines], i) => rows.push([String(SAMPLE.length + SAMPLE_FILLS.length + i + 1), sec, stem, '', '', '', '', '', '', '', '', '', 'Tự luận', guide, String(lines)].map(text)));
    const guide = [
      [{ value: 'Cách điền', style: 'title' }],
      ...[
        'Mỗi dòng là một câu. Cột bắt buộc: Câu hỏi, A, B, Đáp án đúng (câu điền từ, câu tự luận chỉ cần Câu hỏi và Loại). Ít hơn 5 đáp án thì để trống các cột sau.',
        'Cột Đáp án đúng chỉ ghi một chữ cái A, B, C, D hoặc E.',
        'Cột Phần: các câu ghi cùng tên phần sẽ được trộn trong phần đó. Không chia phần thì để trống.',
        'Cột Nhóm: các câu dùng chung một đoạn dẫn ghi cùng một mã, ví dụ N1. Đoạn dẫn chỉ cần ghi ở câu đầu của nhóm.',
        'Cột Cố định: ghi x nếu câu phải có trong mọi mã đề; ghi một số, ví dụ 5, nếu câu phải luôn là câu số 5 của đề. Để trống thì câu được rút và đảo bình thường.',
        'Câu điền từ: cột Loại chọn Điền từ. Đặt từ cần điền trong ngoặc vuông ngay trong câu, ví dụ: Chúa Giêsu sinh tại [Bêlem]. Hoặc để dòng chấm trong câu rồi ghi các từ ở cột Đáp án đúng, cách nhau bằng dấu chấm phẩy.',
        'Cột Loại: chọn Tự luận cho câu tự luận, các cột A đến E để trống. Cột Gợi ý chấm chỉ in ở file đáp án. Cột Số dòng là số dòng kẻ chừa cho học viên viết.',
        'Các ô đã định dạng Text để Excel không đổi 25/12 thành ngày tháng. Khi dán từ nơi khác, chọn dán giá trị (Paste Values) để giữ định dạng này.',
        'Excel không nhập được ảnh. Câu có ảnh thì dùng file Word hoặc thêm ảnh trên web.',
      ].map((value) => [{ value, style: 'note' }]),
    ];
    return T.xlsx.write_xlsx([
      { name: 'Cau hoi', rows: [head, ...rows], widths: [6, 22, 48, 22, 22, 22, 22, 22, 12, 9, 48, 9, 13, 48, 9], column_style: 'text', freeze: { row: 1, col: 0 }, lists: [{ range: 'I2:I1000', values: ['A', 'B', 'C', 'D', 'E'] }, { range: 'M2:M1000', values: ['Trắc nghiệm', 'Điền từ', 'Tự luận'] }] },
      { name: 'Huong dan', rows: guide, widths: [110] },
    ]);
  }

  async function sample_template_docx() {
    const none = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="nil"/>`).join('');
    const cell = (width, inner) => `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/></w:tcPr>${inner}</w:tc>`;
    const boxed = '<w:pBdr><w:top w:val="single" w:sz="6" w:space="2" w:color="auto"/><w:left w:val="single" w:sz="6" w:space="4" w:color="auto"/><w:bottom w:val="single" w:sz="6" w:space="2" w:color="auto"/><w:right w:val="single" w:sz="6" w:space="4" w:color="auto"/></w:pBdr>';
    const field = (name) => `<w:r><w:rPr><w:sz w:val="20"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:sz w:val="20"/></w:rPr><w:instrText xml:space="preserve"> ${name} </w:instrText></w:r><w:r><w:rPr><w:sz w:val="20"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:sz w:val="20"/></w:rPr><w:t>1</w:t></w:r><w:r><w:rPr><w:sz w:val="20"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>`;
    const body = [
      `<w:tbl><w:tblPr><w:tblW w:w="9921" w:type="dxa"/><w:tblBorders>${none}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="4300"/><w:gridCol w:w="5621"/></w:tblGrid><w:tr>`,
      cell(4300, p(r('GIÁO XỨ {{Giáo xứ}}', '<w:caps/>'), CENTER) + p(r('{{Xứ đoàn}}', BOLD), CENTER) + p(r('Mã đề: {{Mã đề}}', `${BOLD}<w:sz w:val="26"/>`), `${boxed}<w:spacing w:before="160"/><w:ind w:left="900" w:right="900"/>${CENTER}`)),
      cell(5621, p(r('{{Tên kỳ thi}}', `${BOLD}<w:caps/><w:sz w:val="26"/>`), CENTER) + p(r('Lớp: {{Lớp}}    Niên học: {{Niên học}}'), CENTER) + p(r('Thời gian làm bài: {{Thời gian làm bài}}', '<w:i/>'), CENTER) + p(r('(Đề có {{Số câu}} câu)', '<w:i/>'), CENTER)),
      '</w:tr></w:tbl>',
      p(r('Tên thánh, họ và tên: ') + TAB + r(' Lớp: ') + TAB, '<w:tabs><w:tab w:val="left" w:leader="dot" w:pos="7200"/><w:tab w:val="left" w:leader="dot" w:pos="9900"/></w:tabs><w:spacing w:before="240" w:after="120"/>'),
      p(r('Chọn một đáp án đúng nhất cho mỗi câu.', '<w:i/>'), '<w:spacing w:after="60"/>'),
      p(r('{{Câu hỏi}}'), '<w:spacing w:before="50" w:after="20"/>'),
      p(r('--- HẾT ---', BOLD), `<w:spacing w:before="200"/>${CENTER}`),
    ].join('');
    const small = '<w:sz w:val="20"/>';
    const footer = p(r('Mã đề {{Mã đề}}', small) + TAB + r('Trang ', small) + field('PAGE') + r('/', small) + field('NUMPAGES'), '<w:tabs><w:tab w:val="right" w:pos="9921"/></w:tabs>');
    return make_docx(body, { footer });
  }

  const SAMPLE_VALUES = { giao_xu: '', xu_doan: '', ten_ky_thi: '', lop: '', nien_hoc: '', thoi_gian_lam_bai: '', ...T.site.template_values };

  T.samples = { make_docx, sample_questions_docx, sample_questions_xlsx, sample_template_docx, SAMPLE, SAMPLE_FILLS, SAMPLE_ESSAYS, SAMPLE_VALUES };
})(globalThis);
