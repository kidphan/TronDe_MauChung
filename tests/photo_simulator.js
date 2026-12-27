'use strict';
/** Gia lap bai lam va anh chup dien thoai cua phieu to: nghieng, xoay, giay cong, bong do, mo, nhieu, nen JPEG. */
globalThis.PhotoSimulator = (() => {
  const T = globalThis.TronDe;

  function make_random(seed) {
    let s = seed >>> 0;
    const next = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    next.range = (a, b) => a + (b - a) * next();
    next.int = (n) => Math.floor(next() * n);
    next.gauss = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
    return next;
  }

  /** kind: fill (to kin), light (to nhat), erased (tay roi to o khac), cross (gach cheo), double (to hai o), blank (bo trong) */
  function make_truth(random, key, messy) {
    return Array.from({ length: key.count }, () => {
      const answer = random.int(key.options), other = (answer + 1 + random.int(key.options - 1)) % key.options, r = random();
      const kind = !messy ? (r < 0.03 ? 'blank' : 'fill') : r < 0.04 ? 'blank' : r < 0.09 ? 'light' : r < 0.15 ? 'erased' : r < 0.18 ? 'cross' : r < 0.2 ? 'double' : 'fill';
      return { answer, other, kind };
    });
  }

  /** To bai len canvas phieu (T.bubble.draw_sheet). */
  function fill_sheet(canvas, key, truth, student, random) {
    const layout = T.bubble.sheet_layout(key.count, key.options), R = 2.4, g = canvas.getContext('2d');
    g.setTransform(12, 0, 0, 12, 60, 60); // cung he toa do mm voi draw_sheet
    const pencil = (x, y, shade, cover) => {
      const n = Math.round(13 * cover), tilt = random.range(-0.9, 0.9), c = Math.cos(tilt), s = Math.sin(tilt);
      g.lineCap = 'round'; g.lineWidth = 0.55; g.strokeStyle = `rgba(${shade},${shade},${shade + 6},0.86)`;
      for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n * 2 - 1) * R * 0.95, half = Math.sqrt(Math.max(0, R * R - t * t)) * random.range(0.8, 1.08); g.beginPath(); g.moveTo(x - c * half - s * t, y - s * half + c * t); g.lineTo(x + c * half - s * t, y + s * half + c * t); g.stroke(); }
    };
    const shade = random.int(75) + 30;
    truth.forEach((t, q) => {
      if (t.kind === 'blank') { return; }
      const [x, y] = layout.bubble(q, t.answer), jx = random.range(-0.35, 0.35), jy = random.range(-0.35, 0.35);
      if (t.kind === 'light') { pencil(x + jx, y + jy, 135, 0.8); return; }
      if (t.kind === 'cross') { g.strokeStyle = `rgb(${shade},${shade},${shade})`; g.lineWidth = 0.6; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - 2, y - 2); g.lineTo(x + 2, y + 2); g.moveTo(x + 2, y - 2); g.lineTo(x - 2, y + 2); g.stroke(); return; }
      pencil(x + jx, y + jy, shade + random.int(20), 1);
      if (t.kind === 'double') { pencil(...layout.bubble(q, t.other), shade, 1); }
      if (t.kind === 'erased') { const [u, v] = layout.bubble(q, t.other); g.fillStyle = `rgba(150,150,150,${random.range(0.12, 0.3)})`; g.beginPath(); g.arc(u, v, R * 1.1, 0, 7); g.fill(); }
    });
    [Math.floor(student / 10), student % 10].forEach((d, row) => pencil(...layout.digit(row, d), shade, 1));
    return canvas;
  }

  /** Dat phieu len mot trang giay trang, co chu xung quanh. */
  function on_page(sheet, random, { width = 210, height = 297, px = 7 } = {}) {
    const page = Object.assign(document.createElement('canvas'), { width: width * px, height: height * px }), g = page.getContext('2d', { willReadFrequently: true });
    const w = sheet.width / 12 * px, h = sheet.height / 12 * px, left = (page.width - w) / 2, top = Math.min(15 * px, page.height - h);
    g.fillStyle = '#fff'; g.fillRect(0, 0, page.width, page.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(sheet, left, top, w, h);
    g.fillStyle = '#111'; g.font = `${4.2 * px}px "Times New Roman"`;
    for (let y = top + h + 9 * px; y < page.height - 12 * px; y += 7 * px) { g.fillText('Câu hỏi giáo lý in ngay dưới phiếu, có chữ đậm nhạt khác nhau.'.slice(0, 20 + random.int(45)), 20 * px, y); }
    return page;
  }

  function blur(gray, w, h, sigma) {
    const r = Math.ceil(sigma * 2.5), k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma))), sum = k.reduce((a, b) => a + b);
    const pass = (from, step, size, along) => { const to = new Float32Array(from.length); for (let p = 0; p < from.length; p++) { const at = along(p); let s = 0; for (let i = -r; i <= r; i++) { s += k[i + r] * from[p + (Math.min(size - 1, Math.max(0, at + i)) - at) * step]; } to[p] = s / sum; } return to; };
    return pass(pass(gray, 1, w, (p) => p % w), w, h, (p) => Math.floor(p / w));
  }

  /** Chup trang giay. level: 0 ngay ngan, 1 kho, 2 rat kho (giay cong nhieu). @returns canvas */
  async function photograph(page, random, level, { width = 1080, height = 1440, quality = 0.72 } = {}) {
    const hard = level > 0, pw = page.width, ph = page.height, reach = Math.max(pw, ph), pixels = T.bubble.homography && page.getContext('2d').getImageData(0, 0, pw, ph).data;
    const tilt_x = random.range(-1, 1) * (hard ? 0.45 : 0.25), tilt_y = random.range(-1, 1) * (hard ? 0.45 : 0.25), turn = random();
    const spin = random.range(-1, 1) * (hard ? 0.3 : 0.1) + (hard && turn < 0.12 ? Math.PI : hard && turn < 0.24 ? Math.PI / 2 : 0), distance = 2.6 * reach;
    const project = (x, y) => { const u = x - pw / 2, v = y - ph / 2, a = u * Math.cos(spin) - v * Math.sin(spin), b = u * Math.sin(spin) + v * Math.cos(spin), s = distance / (distance + a * Math.sin(tilt_y) + b * Math.sin(tilt_x)); return [a * Math.cos(tilt_y) * s, b * Math.cos(tilt_x) * s]; };
    const corners = [[0, 0], [pw, 0], [pw, ph], [0, ph]], seen = corners.map((p) => project(...p)), xs = seen.map((p) => p[0]), ys = seen.map((p) => p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), bw = Math.max(...xs) - x0, bh = Math.max(...ys) - y0, scale = random.range(0.85, 0.98) * Math.min(width / bw, height / bh);
    const ox = random() * (width - bw * scale), oy = random() * (height - bh * scale), back = T.bubble.homography(seen.map(([x, y]) => [(x - x0) * scale + ox, (y - y0) * scale + oy]), corners);
    const curl = [random.range(0, 3), random.range(0, 9), random.range(9, 16)][level], phase = random.range(0, 6), light = random.range(150, 235), slope = random.range(0, hard ? 0.45 : 0.2), gx = random.range(-1, 1), gy = random.range(-1, 1), desk = random.range(40, 200);
    const shadow = hard && random() < 0.6 ? { a: random.range(0, 6.28), d: random.range(-0.3, 0.3), k: random.range(0.5, 0.8) } : null;
    const lum = (x, y) => pixels[(y * pw + x) * 4 + 1];
    let out = new Float32Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let [u, v] = back(x, y);
        v += curl * Math.sin(u / pw * 3.1 + phase); u += curl * 0.5 * Math.sin(v / ph * 3.1 + phase);
        let value = desk + 18 * Math.sin(x / 7 + Math.sin(y / 40) * 3) + 10 * Math.sin(y / 90);
        if (u >= 0 && v >= 0 && u < pw - 1 && v < ph - 1) { const a = Math.floor(u), b = Math.floor(v), s = u - a, t = v - b; value = ((lum(a, b) * (1 - s) + lum(a + 1, b) * s) * (1 - t) + (lum(a, b + 1) * (1 - s) + lum(a + 1, b + 1) * s) * t) / 255 * light; }
        const nx = x / width - 0.5, ny = y / height - 0.5;
        value *= 1 + slope * (gx * nx + gy * ny) - 0.18 * (nx * nx + ny * ny);
        if (shadow) { value *= shadow.k + (1 - shadow.k) / (1 + Math.exp((nx * Math.cos(shadow.a) + ny * Math.sin(shadow.a) - shadow.d) * 26)); }
        out[y * width + x] = value;
      }
    }
    out = blur(out, width, height, hard ? random.range(0.7, 1.7) : random.range(0.4, 1));
    const noise = hard ? random.range(3, 9) : random.range(1.5, 4), photo = Object.assign(document.createElement('canvas'), { width, height }), g = photo.getContext('2d', { willReadFrequently: true }), image = g.createImageData(width, height);
    for (let i = 0; i < out.length; i++) { const v = out[i] + random.gauss() * noise; image.data.set([v, v, v, 255], i * 4); }
    g.putImageData(image, 0, 0);
    const img = new Image();
    img.src = photo.toDataURL('image/jpeg', quality);
    await img.decode();
    g.drawImage(img, 0, 0);
    return photo;
  }

  function make_key(random, { count = 40, options = 4, codes = 4, name = 'Kiểm tra Giáo lý học kỳ I', essays = 0, fills = 0 } = {}) {
    return T.bubble.make_key({ name, options, essays, fills, codes: Array.from({ length: codes }, (_, i) => String(101 + i)), answers: Array.from({ length: codes }, () => Array.from({ length: count }, () => random.int(options))) });
  }

  /** Chup va doc `n` phieu, dem ket qua. silent = doc sai ma khong bao: phai luon bang 0. */
  async function run_batch({ from = 0, n = 3, level = 0, messy = false, count = 40, options = 4, size }) {
    const total = { sheets: 0, unread: 0, code_wrong: 0, student_wrong: 0, student_unread: 0, questions: 0, right: 0, doubt: 0, doubt_clear: 0, silent: 0, ms: 0, notes: [] };
    for (let i = from; i < from + n; i++) {
      const random = make_random(1000 + i * 7919 + level * 5e6 + (messy ? 9e6 : 0) + count * 131 + options), key = make_key(random, { count, options }), index = random.int(4), student = random.int(100), truth = make_truth(random, key, messy);
      const photo = await photograph(on_page(fill_sheet(T.bubble.draw_sheet(key, index), key, truth, student, random), random), random, level, size);
      const start = performance.now(), read = T.bubble.read_canvas(photo, key);
      total.ms += performance.now() - start; total.sheets++;
      if (!read.ok) { total.unread++; total.notes.push(`${i}: ${read.reason}`); continue; }
      if (read.index !== index) { total.code_wrong++; }
      if (read.digits.includes(-1)) { total.student_unread++; } else if (read.digits[0] * 10 + read.digits[1] !== student) { total.student_wrong++; }
      truth.forEach((t, q) => {
        const a = read.answers[q];
        total.questions++;
        if (t.kind === 'blank' ? a.state === 'blank' : t.kind !== 'double' && a.state === 'ok' && a.answer === t.answer) { total.right++; }
        else if (a.state === 'doubt') { total.doubt++; if (t.kind === 'fill') { total.doubt_clear++; } }
        else { total.silent++; total.notes.push(`${i} cau ${q + 1}: ${t.kind} ${t.answer} -> ${a.state} ${a.answer}`); }
      });
    }
    return total;
  }

  /** Khung hinh day chu va o vuong nhung khong co phieu: do thoi gian doc cham nhat, va khong duoc nhan nham. */
  async function run_no_sheet(n) {
    const random = make_random(5), key = make_key(random), out = { slowest: 0, found: 0, wrong_reason: 0 };
    for (let i = 0; i < n; i++) {
      const page = Object.assign(document.createElement('canvas'), { width: 1470, height: 2079 }), g = page.getContext('2d', { willReadFrequently: true });
      g.fillStyle = '#fff'; g.fillRect(0, 0, page.width, page.height); g.fillStyle = '#111'; g.font = 'bold 34px Arial';
      for (let y = 80; y < 2000; y += 60) { g.fillText('Câu hỏi giáo lý, chọn một đáp án đúng nhất trong bốn đáp án sau'.slice(random.int(20)), 80, y); }
      for (let k = 0; k < 40; k++) { const x = 60 + random.int(1300), y = 60 + random.int(1900), s = 30 + random.int(30); g.fillStyle = '#000'; g.fillRect(x, y, s, s); if (k % 4 === 0) { g.fillStyle = '#fff'; g.fillRect(x + s * 0.23, y + s * 0.23, s * 0.54, s * 0.54); } }
      const photo = await photograph(page, random, 1), start = performance.now(), read = T.bubble.read_canvas(photo, key);
      out.slowest = Math.max(out.slowest, performance.now() - start);
      if (read.ok) { out.found++; } else if (read.reason !== 'no_sheet') { out.wrong_reason++; }
    }
    return out;
  }

  return { run_no_sheet, make_random, make_key, make_truth, fill_sheet, on_page, photograph, run_batch };
})();
