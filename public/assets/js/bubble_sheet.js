/**
 * Phieu to: bo cuc, ve phieu, dong goi dap an cho trang cham, doc phieu tu anh chup.
 * Toa do tinh bang mm, goc = tam o vuong den tren trai. Bon goc la o vuong den, o duoi trai rong ruot de biet chieu giay.
 * Hang o den nho giua hai goc tren = so thu tu ma de + dau cua dot tron + ma kiem.
 */
(function (root) {
  'use strict';
  const T = root.TronDe;
  const { bytes_to_base64, base64_to_bytes } = T.util;

  const WIDTH = 164, MARK = 7, PAD = 5; // tam goc trai -> tam goc phai; canh o goc; le trang quanh khung
  const BIT_COUNT = 24, BIT_X = 17, BIT_STEP = 5.65, BIT_SIZE = 3.8;
  const R = 2.4, OPTION_STEP = 7.2, ROW_STEP = 6.6, TOP = 42, SIDE = 7, NUMBER = 11;
  const DIGIT_X = 44, DIGIT_STEP = 7.2, DIGIT_Y = [20, 27.6];
  const MAX_ROWS = 25;
  const PX_PER_MM = 12; // 305 dpi

  // ---------------------------------------------------------------- Bo cuc

  /** Phu thuoc so cau va so dap an nhieu nhat, nen moi ma de trong mot dot co chung mot bo cuc. */
  function sheet_layout(count, options) {
    const span = NUMBER + (options - 1) * OPTION_STEP + R, area = WIDTH - 2 * SIDE;
    const cols = Math.max(1, Math.min(5, Math.floor((area + 2.5) / (span + 2.5))));
    const step = cols > 1 ? (area - span) / (cols - 1) : 0;
    const rows = Math.max(5, Math.ceil(count / cols / 5) * 5);
    return {
      count, options, cols, rows, step, height: TOP + (rows - 1) * ROW_STEP + 9, max_count: cols * MAX_ROWS,
      bubble: (q, k) => [SIDE + Math.floor(q / rows) * step + NUMBER + k * OPTION_STEP, TOP + (q % rows) * ROW_STEP],
      digit: (row, d) => [DIGIT_X + d * DIGIT_STEP, DIGIT_Y[row]],
    };
  }

  function crc(bytes, width, poly, init) {
    const top = 2 ** (width - 1), mask = 2 ** width - 1;
    let value = init;
    for (const b of bytes) { value ^= b << (width - 8); for (let i = 0; i < 8; i++) { value = value & top ? ((value << 1) ^ poly) & mask : (value << 1) & mask; } }
    return value;
  }
  const crc16 = (bytes) => crc(bytes, 16, 0x1021, 0xFFFF);

  /** 7 bit thu tu ma de, 9 bit dau cua dot tron, 8 bit kiem. */
  function sheet_bits(index, tag) {
    const a = (index << 1) | (tag >>> 8), b = tag & 255;
    return [a, b, crc([a, b], 8, 0x07, 0x5A)].flatMap((v) => Array.from({ length: 8 }, (_, i) => (v >>> (7 - i)) & 1));
  }

  // ---------------------------------------------------------------- Dap an cho trang cham

  /** key = {name, codes: string[], answers: number[][], options, essays, fills, count, tag}; essays, fills = so cau tu luan, dien tu, cham tay */
  function make_key({ name, codes, answers, options, essays, fills = 0 }) {
    const tag = crc16(new TextEncoder().encode(`${codes.join('|')}#${answers.map((a) => a.join('')).join('|')}`)) & 511;
    return { name, codes, answers, options, essays, fills, count: answers[0].length, tag };
  }

  /** @returns key, hoac null khi de khong co cau trac nghiem */
  function key_of_run(run) {
    const by_id = new Map(run.set.questions.map((q) => [q.id, q]));
    const items = run.layout.map((e) => e.sections.flatMap((s) => s.units.flatMap((u) => u.items)));
    const choice = items.map((list) => list.filter((i) => i.answer >= 0));
    const count_of = (kind) => items[0].filter((i) => T.mixer.kind_of(by_id.get(i.id)) === kind).length;
    if (!choice[0].length) { return null; }
    return make_key({
      name: run.name, codes: run.layout.map((e) => e.code), answers: choice.map((list) => list.map((i) => i.answer)),
      options: Math.max(...choice.flat().map((i) => by_id.get(i.id).options.length)), essays: count_of('essay'), fills: count_of('fill'),
    });
  }

  /** Ly do khong in duoc phieu to; '' = in duoc. */
  function sheet_problem(count, options) {
    if (!count) { return 'Đề không có câu trắc nghiệm nên không cần phiếu tô.'; }
    const { max_count } = sheet_layout(count, options);
    return count > max_count ? `Phiếu tô chỉ chứa được ${max_count} câu loại ${options} đáp án, đề này có ${count} câu.` : '';
  }

  /** Goi dap an thanh chuoi ngan de dat sau dau # cua lien ket: phan nay trinh duyet khong gui len may chu. */
  function pack_key(key) {
    const out = [key.fills ? 2 : 1]; // ban 2 = them so cau dien tu; de khong co cau dien tu giu nguyen ban 1
    const put_text = (s, max) => { let b = new TextEncoder().encode(s); while (b.length > max) { s = s.slice(0, -1); b = new TextEncoder().encode(s); } out.push(b.length, ...b); };
    put_text(key.name.toWellFormed(), 120);
    out.push(key.count, key.options, Math.min(255, key.essays), key.codes.length);
    if (key.fills) { out.push(Math.min(255, key.fills)); }
    key.codes.forEach((c) => put_text(c, 60));
    const width = key.options <= 4 ? 2 : 3;
    let hold = 0, size = 0;
    for (const a of key.answers.flat()) { hold = (hold << width) | a; size += width; while (size >= 8) { size -= 8; out.push((hold >>> size) & 255); hold &= (1 << size) - 1; } }
    if (size) { out.push((hold << (8 - size)) & 255); }
    const check = crc16(out);
    out.push(check >>> 8, check & 255);
    return bytes_to_base64(new Uint8Array(out)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function unpack_key(text) {
    const fail = () => { throw new T.UserError('Liên kết đáp án bị thiếu hoặc bị hỏng. Hãy quét lại mã QR.'); };
    if (!/^[A-Za-z0-9_-]{12,8000}$/.test(text)) { fail(); }
    let bytes;
    try { bytes = [...base64_to_bytes(text.replace(/-/g, '+').replace(/_/g, '/'))]; } catch { fail(); }
    const check = bytes.splice(-2);
    if (![1, 2].includes(bytes[0]) || crc16(bytes) !== check[0] * 256 + check[1]) { fail(); }
    let at = 1;
    const get_text = () => { const n = bytes[at++]; at += n; return new TextDecoder().decode(new Uint8Array(bytes.slice(at - n, at))); };
    const name = get_text();
    const [count, options, essays, exams] = bytes.slice(at, at += 4);
    const fills = bytes[0] === 2 ? bytes[at++] : 0;
    if (!exams || options < 1 || options > T.MAX_OPTIONS || sheet_problem(count, options)) { fail(); }
    const codes = Array.from({ length: exams }, get_text);
    const width = options <= 4 ? 2 : 3;
    if (bytes.length !== at + Math.ceil(count * exams * width / 8)) { fail(); }
    let bit = at * 8;
    const next = () => { let v = 0; for (let i = 0; i < width; i++, bit++) { v = v * 2 + ((bytes[bit >>> 3] >>> (7 - (bit & 7))) & 1); } return v; };
    const answers = codes.map(() => Array.from({ length: count }, next));
    if (answers.flat().some((a) => a >= options)) { fail(); }
    return make_key({ name, codes, answers, options, essays, fills });
  }

  /** Ten phan cham tay tren trang cham; '' = de chi co trac nghiem. */
  function written_name(key) { return key.essays && key.fills ? 'Phần viết' : key.essays ? 'Tự luận' : key.fills ? 'Điền từ' : ''; }

  // ---------------------------------------------------------------- Ve phieu

  function draw_sheet(key, index) {
    const layout = sheet_layout(key.count, key.options), { height } = layout;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round((WIDTH + 2 * PAD) * PX_PER_MM);
    canvas.height = Math.round((height + 2 * PAD) * PX_PER_MM);
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.setTransform(PX_PER_MM, 0, 0, PX_PER_MM, PAD * PX_PER_MM, PAD * PX_PER_MM);
    const box = (x, y, size, color) => { g.fillStyle = color; g.fillRect(x - size / 2, y - size / 2, size, size); };
    const text = (s, x, y, { size = 3.4, bold = false, align = 'left', color = '#000', max } = {}) => { g.font = `${bold ? 'bold ' : ''}${size}px Arial, "Liberation Sans", sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(s, x, y, max); };
    const dots = (from, to, y) => { g.fillStyle = '#555'; for (let x = from; x <= to; x += 1.1) { g.beginPath(); g.arc(x, y, 0.14, 0, 7); g.fill(); } };
    // Chu trong o in nhat de khong lan voi net to
    const ring = (x, y, label) => { g.lineWidth = 0.24; g.strokeStyle = '#333'; g.beginPath(); g.arc(x, y, R, 0, 7); g.stroke(); text(label, x, y + 0.15, { size: 2.9, align: 'center', color: '#808080' }); };

    [[0, 0], [WIDTH, 0], [WIDTH, height], [0, height]].forEach(([x, y]) => box(x, y, MARK, '#000'));
    box(0, height, 3.8, '#fff');
    sheet_bits(index, key.tag).forEach((bit, i) => { if (bit) { box(BIT_X + i * BIT_STEP, 0, BIT_SIZE, '#000'); } });

    text(`Mã đề ${key.codes[index]}`, 6, 10, { size: 5, bold: true, max: 40 });
    text('Tên thánh, họ và tên:', 49, 10);
    dots(84, 136, 11.2);
    text('Lớp:', 138.5, 10);
    dots(147, 159, 11.2);
    text('Số thứ tự', 6, 21.6, { bold: true });
    text('trong danh sách', 6, 26, { size: 3 });
    ['Chục', 'Đơn vị'].forEach((s, row) => { text(s, DIGIT_X - 4, DIGIT_Y[row], { size: 2.7, align: 'right', color: '#444' }); for (let d = 0; d < 10; d++) { ring(...layout.digit(row, d), String(d)); } });
    g.lineWidth = 0.3;
    g.strokeStyle = '#000';
    g.strokeRect(118, 15.2, 41, 16.4);
    text('Điểm', 120, 18.2, { size: 2.9 });
    text('Tô kín một ô cho mỗi câu bằng bút mực hoặc bút chì đậm. Không gạch chéo, không khoanh. Số thứ tự 7 thì tô 0 và 7.', 6, 35.4, { size: 2.7, color: '#333', max: 153 });
    for (let q = 0; q < key.count; q++) {
      const [x, y] = layout.bubble(q, 0);
      text(String(q + 1), x - 4.4, y + 0.1, { size: 3.5, bold: true, align: 'right' });
      for (let k = 0; k < key.options; k++) { ring(...layout.bubble(q, k), T.LETTERS[k]); }
    }
    text(key.name, WIDTH / 2, height, { size: 2.7, align: 'center', color: '#555', max: 130 });
    return canvas;
  }

  /** @returns {Promise<{bytes, width, height}>} PNG va kich thuoc in ra (mm) */
  async function sheet_image(key, index) {
    const canvas = draw_sheet(key, index);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    return { bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width / PX_PER_MM, height: canvas.height / PX_PER_MM };
  }

  // ---------------------------------------------------------------- Doc phieu

  /** Phep chieu tu 4 diem src sang 4 diem dst; null = suy bien. */
  function homography(src, dst) {
    const m = [];
    src.forEach(([x, y], i) => { const [u, v] = dst[i]; m.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); });
    for (let c = 0; c < 8; c++) {
      let p = c;
      for (let r = c + 1; r < 8; r++) { if (Math.abs(m[r][c]) > Math.abs(m[p][c])) { p = r; } }
      if (Math.abs(m[p][c]) < 1e-9) { return null; }
      [m[c], m[p]] = [m[p], m[c]];
      for (let r = 0; r < 8; r++) { if (r !== c) { const f = m[r][c] / m[c][c]; for (let k = c; k < 9; k++) { m[r][k] -= f * m[c][k]; } } }
    }
    const h = m.map((row, i) => row[8] / row[i]);
    return (x, y) => { const w = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w]; };
  }

  function shrink(gray, w, h, f) {
    const nw = Math.floor(w / f), nh = Math.floor(h / f), out = new Float32Array(nw * nh);
    for (let y = 0; y < nh; y++) { for (let x = 0; x < nw; x++) { let s = 0; for (let j = 0; j < f; j++) { const from = (y * f + j) * w + x * f; for (let i = 0; i < f; i++) { s += gray[from + i]; } } out[y * nw + x] = s / (f * f); } }
    return [out, nw, nh];
  }

  /** Cac vung den gan vuong, kich thuoc hop ly. So voi do sang trung binh quanh diem do nen chiu duoc bong do. */
  function find_squares(gray, w, h) {
    const sum = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += gray[y * w + x]; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row; } }
    const long = Math.max(w, h), half = Math.round(long / 18), dark = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const a = Math.max(0, y - half) * (w + 1), b = Math.min(h, y + half + 1) * (w + 1), rows = (b - a) / (w + 1);
      for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - half), x1 = Math.min(w, x + half + 1); const mean = (sum[b + x1] - sum[a + x1] - sum[b + x0] + sum[a + x0]) / ((x1 - x0) * rows); if (gray[y * w + x] < mean * 0.72) { dark[y * w + x] = 1; } }
    }
    const unit = long / 200, out = [], stack = [];
    for (let i = 0; i < dark.length; i++) {
      if (dark[i] !== 1) { continue; }
      dark[i] = 2;
      stack.push(i);
      let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sg = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
      while (stack.length) {
        const p = stack.pop(), x = p % w, y = (p - x) / w;
        n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sg += gray[p];
        if (x < x0) { x0 = x; } if (x > x1) { x1 = x; } if (y < y0) { y0 = y; } if (y > y1) { y1 = y; }
        if (x > 0 && dark[p - 1] === 1) { dark[p - 1] = 2; stack.push(p - 1); }
        if (x < w - 1 && dark[p + 1] === 1) { dark[p + 1] = 2; stack.push(p + 1); }
        if (y > 0 && dark[p - w] === 1) { dark[p - w] = 2; stack.push(p - w); }
        if (y < h - 1 && dark[p + w] === 1) { dark[p + w] = 2; stack.push(p + w); }
      }
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
      if (Math.min(bw, bh) < unit * 1.8 || Math.max(bw, bh) > unit * 16 || bw / bh > 2.2 || bh / bw > 2.2) { continue; }
      const cx = sx / n, cy = sy / n, a = sxx / n - cx * cx, c = syy / n - cy * cy, b = sxy / n - cx * cy;
      const spread = Math.hypot((a - c) / 2, b), l1 = (a + c) / 2 + spread, l2 = (a + c) / 2 - spread;
      if (l2 <= 0 || l1 / l2 > 4) { continue; }
      const solid = n / (12 * Math.sqrt(l1 * l2)); // o vuong dac = 1; o rong ruot nho hon
      if (solid < 0.4 || solid > 1.12) { continue; }
      const hollow = solid < 0.93 && gray[Math.round(cy) * w + Math.round(cx)] > 1.3 * sg / n;
      out.push({ x: cx, y: cy, size: Math.sqrt(n / Math.min(1, solid)), hollow });
    }
    return out;
  }

  function sampler(gray, w, h) {
    return (x, y) => {
      const cx = Math.max(0, Math.min(w - 1.001, x)), cy = Math.max(0, Math.min(h - 1.001, y));
      const x0 = Math.floor(cx), y0 = Math.floor(cy), a = cx - x0, b = cy - y0, p = y0 * w + x0;
      return (gray[p] * (1 - a) + gray[p + 1] * a) * (1 - b) + (gray[p + w] * (1 - a) + gray[p + w + 1] * a) * b;
    };
  }

  const DISC = [];
  for (let y = -4; y <= 4; y++) { for (let x = -4; x <= 4; x++) { if (Math.hypot(x, y) <= 4) { DISC.push([x / 4 * 0.78, y / 4 * 0.78]); } } }
  const CIRCLE = Array.from({ length: 12 }, (_, i) => [Math.cos(i * Math.PI / 6), Math.sin(i * Math.PI / 6)]);

  /** Do den trong hinh tron ban kinh r (mm) so voi giay ngay ben canh: 0 = trang, 1 = den. */
  function darkness(at, map, x, y, r) {
    let s = 0;
    for (const [dx, dy] of DISC) { s += at(...map(x + dx * r, y + dy * r)); }
    const around = CIRCLE.map(([dx, dy]) => at(...map(x + dx * r * 1.42, y + dy * r * 1.42))).sort((a, b) => a - b);
    return 1 - s / DISC.length / Math.max(1, (around[7] + around[8] + around[9]) / 3);
  }

  /** Bon goc phai dung co: den o sat mep trong, trang ngay ngoai mep. Chan truong hop ghep nham o khac thanh goc. */
  const real_corners = (at, map, corners) => corners.every(([x, y]) => at(...map(x - 2.6, y)) + at(...map(x + 2.6, y)) < 0.75 * (at(...map(x - 4.6, y)) + at(...map(x + 4.6, y))));

  /** Tim bon goc va doc hang ma. Thu tung to hop, chi nhan khi ma kiem va dau dot tron deu dung. @returns {found} | {other: true} | null */
  function locate(gray, w, h, height, key) {
    const f = Math.max(1, Math.round(Math.max(w, h) / 1000));
    const [small, sw, sh] = f > 1 ? shrink(gray, w, h, f) : [gray, w, h];
    const squares = find_squares(small, sw, sh).sort((a, b) => b.size - a.size);
    const hollow = squares.filter((s) => s.hollow).slice(0, 6), solid = squares.filter((s) => !s.hollow).slice(0, 24);
    const at = sampler(gray, w, h), src = [[0, height], [0, 0], [WIDTH, 0], [WIDTH, height]]; // tu o rong ruot, theo chieu kim dong ho
    let other = null;
    for (const start of hollow) {
      const near = solid.filter((s) => s.size < start.size * 2 && s.size > start.size / 2);
      for (let i = 0; i < near.length; i++) { for (let j = i + 1; j < near.length; j++) { for (let k = j + 1; k < near.length; k++) {
        const points = [start, near[i], near[j], near[k]];
        const cx = (points[0].x + points[1].x + points[2].x + points[3].x) / 4, cy = (points[0].y + points[1].y + points[2].y + points[3].y) / 4;
        points.sort((p, q) => Math.atan2(p.y - cy, p.x - cx) - Math.atan2(q.y - cy, q.x - cx));
        const first = points.indexOf(start), ring = [0, 1, 2, 3].map((n) => points[(first + n) % 4]);
        let area = 0;
        const convex = ring.every((p, n) => { const q = ring[(n + 1) % 4], r = ring[(n + 2) % 4]; area += (p.x * q.y - q.x * p.y) / 2; return (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x) > 0; });
        if (!convex || area < 25 * start.size * start.size) { continue; }
        // Be ngang phieu gap khoang 23 lan canh o goc
        const span = Math.hypot(ring[2].x - ring[1].x, ring[2].y - ring[1].y) / ((ring[1].size + ring[2].size) / 2);
        if (span < 15 || span > 33) { continue; }
        const map = homography(src, ring.map((p) => [(p.x + 0.5) * f - 0.5, (p.y + 0.5) * f - 0.5]));
        if (!map || !real_corners(at, map, src)) { continue; }
        const bits = Array.from({ length: BIT_COUNT }, (_, n) => darkness(at, map, BIT_X + n * BIT_STEP, 0, BIT_SIZE / 2));
        if (bits.some((v) => v > 0.28 && v < 0.5)) { continue; }
        const value = bits.reduce((v, b) => v * 2 + (b > 0.4 ? 1 : 0), 0), index = Math.floor(value / 2 ** 17), tag = Math.floor(value / 256) % 512;
        if (!sheet_bits(index, tag).every((b, n) => b === (bits[n] > 0.4 ? 1 : 0))) { continue; }
        if (tag === key.tag && index < key.codes.length) { return { map, at, index }; }
        other = { other: true };
      } } }
    }
    return other;
  }

  /** Giay cong lam o lech khoi phep chieu: do vong tron in san de chinh lai tung cum ba hang. */
  function fit_offset(at, map, centers) {
    const score = (dx, dy) => {
      let s = 0;
      for (const [x, y] of centers) { for (const [c, d] of CIRCLE) { s += at(...map(x + dx + c * R * 1.4, y + dy + d * R * 1.4)) - at(...map(x + dx + c * R, y + dy + d * R)); } }
      return s / centers.length / CIRCLE.length;
    };
    let best = [0, 0], top = score(0, 0) * 1.05 + 0.3; // chi doi khi khop hon han
    for (const step of [0.6, 0.25]) {
      const [ox, oy] = best, reach = step === 0.6 ? 3 : 2;
      for (let i = -reach; i <= reach; i++) { for (let j = -reach; j <= reach; j++) { if (i || j) { const v = score(ox + i * step, oy + j * step); if (v > top) { top = v; best = [ox + i * step, oy + j * step]; } } } }
    }
    return best;
  }

  /**
   * @param gray Float32Array / Uint8Array do sang tung diem anh
   * @returns {{ok: false, reason: 'no_sheet'|'other_exam'} | {ok: true, index, digits: number[], answers: Array<{answer, state}>, spots: number[][][], radius, frame}}
   *   state: 'ok' chac chan, 'blank' bo trong, 'doubt' can nguoi xem; spots[q][k] = tam o tren anh; digits -1 = khong ro;
   *   frame = tam bon goc tren anh, tu tren trai theo chieu kim dong ho
   */
  function read_sheet(gray, w, h, key) {
    const layout = sheet_layout(key.count, key.options);
    const found = locate(gray, w, h, layout.height, key);
    if (!found) { return { ok: false, reason: 'no_sheet' }; }
    if (found.other) { return { ok: false, reason: 'other_exam' }; }
    const { map, at, index } = found;
    const ks = Array.from({ length: key.options }, (_, k) => k), ds = Array.from({ length: 10 }, (_, d) => d);
    const spots = [];
    for (let from = 0; from < key.count;) {
      const to = Math.min(key.count, from + 3, (Math.floor(from / layout.rows) + 1) * layout.rows);
      const rows = Array.from({ length: to - from }, (_, i) => ks.map((k) => layout.bubble(from + i, k)));
      const [dx, dy] = fit_offset(at, map, rows.flat());
      spots.push(...rows.map((row) => row.map(([x, y]) => [x + dx, y + dy])));
      from = to;
    }
    const digit_rows = [0, 1].map((row) => ds.map((d) => layout.digit(row, d)));
    const [ddx, ddy] = fit_offset(at, map, digit_rows.flat());
    const measure = (row) => row.map(([x, y]) => darkness(at, map, x, y, R));
    const raw = spots.map(measure), raw_digits = digit_rows.map((row) => measure(row.map(([x, y]) => [x + ddx, y + ddy])));
    // Chu in san trong o co do dam rieng: tru muc nen cua tung cot chu. Chan tren vi co the ca cot deu da to
    const low = (list) => Math.min(0.28, [...list].sort((a, b) => a - b)[Math.floor(list.length / 4)]);
    const base = ks.map((k) => low(raw.map((r) => r[k]))), digit_base = low(raw_digits.flat());
    // Muc dam cua chinh hoc vien nay: trung vi cac o dam nhat moi hang
    const ink = [...raw.map((r) => Math.max(...r)), ...raw_digits.map((r) => Math.max(...r))].filter((v) => v > 0.35).sort((a, b) => a - b);
    const full = ink.length ? Math.max(0.42, ink[Math.floor(ink.length / 2)]) : 0.6;
    const judge = (row, base_of) => {
      const v = row.map((x, k) => Math.max(0, (x - base_of(k)) / Math.max(0.2, full - base_of(k))));
      const order = v.map((_, k) => k).sort((a, b) => v[b] - v[a]), first = v[order[0]], second = v.length > 1 ? v[order[1]] : 0;
      if (first < 0.16) { return { answer: -1, state: 'blank' }; }
      return { answer: order[0], state: first < 0.42 || second > 0.42 || (second > 0.2 && first - second < 0.4) ? 'doubt' : 'ok' };
    };
    const [ax, ay] = map(WIDTH / 2, layout.height / 2), [bx, by] = map(WIDTH / 2 + R, layout.height / 2);
    return {
      ok: true, index, answers: raw.map((r) => judge(r, (k) => base[k])),
      digits: raw_digits.map((r) => { const d = judge(r, () => digit_base); return d.state === 'ok' ? d.answer : -1; }),
      spots: spots.map((row) => row.map(([x, y]) => map(x, y).map(Math.round))), radius: Math.max(4, Math.hypot(bx - ax, by - ay)),
      frame: [[0, 0], [WIDTH, 0], [WIDTH, layout.height], [0, layout.height]].map(([x, y]) => map(x, y)),
    };
  }

  /** Do sang tung diem anh cua canvas. */
  function gray_of(canvas) {
    const { width, height } = canvas, data = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height).data;
    const out = new Uint8Array(width * height);
    for (let i = 0, p = 0; i < out.length; i++, p += 4) { out[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >>> 8; }
    return out;
  }
  const read_canvas = (canvas, key) => read_sheet(gray_of(canvas), canvas.width, canvas.height, key);

  T.bubble = {
    written_name, WIDTH, PAD, sheet_layout, sheet_problem, make_key, key_of_run, pack_key, unpack_key, draw_sheet, sheet_image, homography, read_sheet, read_canvas };
})(globalThis);
