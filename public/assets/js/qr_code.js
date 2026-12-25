/** Tao ma QR (che do byte, muc sua loi L) theo ISO/IEC 18004. Chi tao, khong doc: dien thoai tu quet bang camera. */
(function (root) {
  'use strict';
  const T = root.TronDe;

  const MAX_VERSION = 40;
  const ECC_PER_BLOCK = [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30];
  const BLOCKS = [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25];
  const MASKS = [
    (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
    (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0,
  ];

  // ---------------------------------------------------------------- Reed-Solomon tren GF(256), da thuc 0x11D
  function multiply(a, b) {
    let z = 0;
    for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((b >>> i) & 1) * a; }
    return z;
  }
  function divisor(degree) {
    const out = new Uint8Array(degree);
    out[degree - 1] = 1;
    let power = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < degree; j++) { out[j] = multiply(out[j], power); if (j + 1 < degree) { out[j] ^= out[j + 1]; } }
      power = multiply(power, 2);
    }
    return out;
  }
  function remainder(data, div) {
    const out = new Array(div.length).fill(0);
    for (const b of data) { const factor = b ^ out.shift(); out.push(0); div.forEach((c, i) => { out[i] ^= multiply(c, factor); }); }
    return out;
  }

  function raw_codewords(version) {
    let bits = (16 * version + 128) * version + 64;
    if (version >= 2) { const n = Math.floor(version / 7) + 2; bits -= (25 * n - 10) * n - 55; if (version >= 7) { bits -= 36; } }
    return Math.floor(bits / 8);
  }
  const data_codewords = (version) => raw_codewords(version) - ECC_PER_BLOCK[version] * BLOCKS[version];
  const length_bits = (version) => (version < 10 ? 8 : 16);

  function encode_data(bytes, version) {
    const bits = [];
    const push = (value, n) => { for (let i = n - 1; i >= 0; i--) { bits.push((value >>> i) & 1); } };
    push(4, 4);
    push(bytes.length, length_bits(version));
    bytes.forEach((b) => push(b, 8));
    const capacity = data_codewords(version) * 8;
    push(0, Math.min(4, capacity - bits.length));
    push(0, (8 - bits.length % 8) % 8);
    for (let pad = 0xEC; bits.length < capacity; pad ^= 0xEC ^ 0x11) { push(pad, 8); }
    const out = [];
    for (let i = 0; i < bits.length; i += 8) { out.push(bits.slice(i, i + 8).reduce((v, b) => v * 2 + b, 0)); }
    return out;
  }

  /** Chia khoi, them ma sua loi, xep xen ke. */
  function interleave(data, version) {
    const count = BLOCKS[version], ecc_size = ECC_PER_BLOCK[version], raw = raw_codewords(version);
    const short_count = count - raw % count, short_size = Math.floor(raw / count) - ecc_size;
    const div = divisor(ecc_size);
    const blocks = [];
    for (let i = 0, at = 0; i < count; i++) { const size = short_size + (i < short_count ? 0 : 1); const part = data.slice(at, at + size); at += size; blocks.push({ part, ecc: remainder(part, div) }); }
    const out = [];
    for (let i = 0; i <= short_size; i++) { for (const b of blocks) { if (i < b.part.length) { out.push(b.part[i]); } } }
    for (let i = 0; i < ecc_size; i++) { for (const b of blocks) { out.push(b.ecc[i]); } }
    return out;
  }

  function align_positions(version) {
    if (version === 1) { return []; }
    const n = Math.floor(version / 7) + 2, size = version * 4 + 17;
    const step = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (n * 2 - 2)) * 2;
    const out = [6];
    for (let at = size - 7; out.length < n; at -= step) { out.splice(1, 0, at); }
    return out;
  }

  function penalty(m) {
    const size = m.length;
    let score = 0, dark = 0;
    const finder = [1, 0, 1, 1, 1, 0, 1];
    for (const get of [(a, b) => m[a][b], (a, b) => m[b][a]]) {
      for (let a = 0; a < size; a++) {
        let run = 1;
        for (let b = 1; b <= size; b++) {
          if (b < size && get(a, b) === get(a, b - 1)) { run++; continue; }
          if (run >= 5) { score += run - 2; }
          run = 1;
        }
        const quiet = (from, to) => { for (let b = from; b < to; b++) { if (b >= 0 && b < size && get(a, b)) { return false; } } return true; };
        for (let b = 0; b + 7 <= size; b++) { if (finder.every((v, i) => get(a, b + i) === !!v) && (quiet(b - 4, b) || quiet(b + 7, b + 11))) { score += 40; } }
      }
    }
    for (let y = 0; y < size; y++) { for (let x = 0; x < size; x++) { if (m[y][x]) { dark++; } if (y && x && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) { score += 3; } } }
    return score + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
  }

  /** @returns {boolean[][]|null} ma tran o den (khong gom vien trang); null = qua dai cho mot ma QR */
  function make_qr(text) {
    const bytes = new TextEncoder().encode(text);
    let version = 1;
    while (version <= MAX_VERSION && 4 + length_bits(version) + bytes.length * 8 > data_codewords(version) * 8) { version++; }
    if (version > MAX_VERSION) { return null; }
    const size = version * 4 + 17;
    const grid = Array.from({ length: size }, () => new Array(size).fill(false));
    const fixed = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x, y, dark) => { grid[y][x] = !!dark; fixed[y][x] = true; };
    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
      for (let dy = -4; dy <= 4; dy++) { for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy)); if (x >= 0 && x < size && y >= 0 && y < size) { set(x, y, d !== 2 && d !== 4); } } }
    }
    const align = align_positions(version), last = align.length - 1;
    align.forEach((cx, i) => align.forEach((cy, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) { return; }
      for (let dy = -2; dy <= 2; dy++) { for (let dx = -2; dx <= 2; dx++) { set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); } }
    }));
    const draw_format = (mask) => {
      const data = (1 << 3) | mask; // 01 = muc L
      let rem = data;
      for (let i = 0; i < 10; i++) { rem = (rem << 1) ^ ((rem >>> 9) * 0x537); }
      const bits = ((data << 10) | rem) ^ 0x5412, bit = (i) => (bits >>> i) & 1;
      for (let i = 0; i <= 5; i++) { set(8, i, bit(i)); }
      set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
      for (let i = 9; i < 15; i++) { set(14 - i, 8, bit(i)); }
      for (let i = 0; i < 8; i++) { set(size - 1 - i, 8, bit(i)); }
      for (let i = 8; i < 15; i++) { set(8, size - 15 + i, bit(i)); }
      set(8, size - 8, true);
    };
    draw_format(0);
    if (version >= 7) {
      let rem = version;
      for (let i = 0; i < 12; i++) { rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25); }
      const bits = version * 4096 + rem;
      for (let i = 0; i < 18; i++) { const dark = Math.floor(bits / 2 ** i) % 2, a = size - 11 + i % 3, b = Math.floor(i / 3); set(a, b, dark); set(b, a, dark); }
    }
    const words = interleave(encode_data([...bytes], version), version);
    let at = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) { right = 5; }
      for (let step = 0; step < size; step++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - step : step;
          if (!fixed[y][x] && at < words.length * 8) { grid[y][x] = ((words[at >>> 3] >>> (7 - (at & 7))) & 1) === 1; at++; }
        }
      }
    }
    let best = null;
    MASKS.forEach((mask, i) => {
      draw_format(i);
      const m = grid.map((row, y) => row.map((v, x) => (fixed[y][x] ? v : v !== mask(x, y))));
      const score = penalty(m);
      if (!best || score < best.score) { best = { score, m }; }
    });
    return best.m;
  }

  T.qr = { make_qr };
})(globalThis);
