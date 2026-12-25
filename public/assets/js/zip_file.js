/** Doc / ghi ZIP bang CompressionStream co san cua trinh duyet (khong thu vien ngoai). */
(function (root) {
  'use strict';
  const T = root.TronDe;

  const MAX_ENTRIES = 4000;
  const MAX_UNZIPPED = 200 * 1024 * 1024;

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) { c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; }
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) { c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8); }
    return (c ^ 0xffffffff) >>> 0;
  }

  async function pipe(bytes, stream, limit) {
    const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) { break; }
      size += value.length;
      // Chan bom nen: dung ngay khi vuot kich thuoc da khai trong muc luc
      if (limit !== undefined && size > limit) { await reader.cancel(); throw new T.UserError('File nén không hợp lệ.'); }
      chunks.push(value);
    }
    const out = new Uint8Array(size);
    let pos = 0;
    for (const c of chunks) { out.set(c, pos); pos += c.length; }
    return out;
  }

  /**
   * @returns {Map<string, {name, method, crc, size, raw}>} raw = du lieu con nen, chep lai nguyen khi ghi
   */
  function read_zip(bytes) {
    const bad = () => new T.UserError('File không phải định dạng .docx / .xlsx hợp lệ, hoặc đã bị hỏng.');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) { throw bad(); }
    const count = view.getUint16(eocd + 10, true);
    let pos = view.getUint32(eocd + 16, true);
    if (count > MAX_ENTRIES) { throw new T.UserError('File có quá nhiều thành phần.'); }
    const entries = new Map();
    let total = 0;
    for (let i = 0; i < count; i++) {
      if (pos + 46 > bytes.length || view.getUint32(pos, true) !== 0x02014b50) { throw bad(); }
      const flags = view.getUint16(pos + 8, true);
      const method = view.getUint16(pos + 10, true);
      const crc = view.getUint32(pos + 16, true);
      const csize = view.getUint32(pos + 20, true);
      const size = view.getUint32(pos + 24, true);
      const name_len = view.getUint16(pos + 28, true);
      const skip = view.getUint16(pos + 30, true) + view.getUint16(pos + 32, true);
      const local = view.getUint32(pos + 42, true);
      const name = new TextDecoder('utf-8').decode(bytes.subarray(pos + 46, pos + 46 + name_len));
      pos += 46 + name_len + skip;
      if (flags & 1) { throw new T.UserError('File đang đặt mật khẩu. Hãy bỏ mật khẩu rồi tải lại.'); }
      if (method !== 0 && method !== 8) { throw bad(); }
      total += size;
      if (total > MAX_UNZIPPED) { throw new T.UserError('File quá lớn sau khi giải nén.'); }
      if (name.endsWith('/')) { continue; }
      if (local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50) { throw bad(); }
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      if (start + csize > bytes.length) { throw bad(); }
      entries.set(name, { name, method, crc, size, raw: bytes.subarray(start, start + csize) });
    }
    return entries;
  }

  async function read_entry(entry) {
    if (entry.method === 0) { return entry.raw; }
    let out;
    try { out = await pipe(entry.raw, new DecompressionStream('deflate-raw'), entry.size); }
    catch (err) { throw err instanceof T.UserError ? err : new T.UserError(`File bị hỏng ở phần "${entry.name}".`); }
    if (out.length !== entry.size || crc32(out) !== entry.crc) { throw new T.UserError(`File bị hỏng ở phần "${entry.name}".`); }
    return out;
  }

  /**
   * @param {Array<{name, data: Uint8Array|string, store?: boolean} | {name, method, crc, size, raw}>} files
   */
  async function write_zip(files) {
    const encoder = new TextEncoder();
    const now = new Date();
    const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const parts = [];
    const central = [];
    let offset = 0;
    for (const f of files) {
      let { method, crc, size, raw } = f;
      if (raw === undefined) {
        const data = typeof f.data === 'string' ? encoder.encode(f.data) : f.data;
        crc = crc32(data);
        size = data.length;
        method = f.store ? 0 : 8;
        raw = f.store ? data : await pipe(data, new CompressionStream('deflate-raw'));
      }
      const name = encoder.encode(f.name);
      const head = new DataView(new ArrayBuffer(30));
      head.setUint32(0, 0x04034b50, true);
      head.setUint16(4, 20, true);
      head.setUint16(6, 0x0800, true); // ten tep UTF-8
      head.setUint16(8, method, true);
      head.setUint16(10, time, true);
      head.setUint16(12, date, true);
      head.setUint32(14, crc, true);
      head.setUint32(18, raw.length, true);
      head.setUint32(22, size, true);
      head.setUint16(26, name.length, true);
      parts.push(new Uint8Array(head.buffer), name, raw);
      const dir = new DataView(new ArrayBuffer(46));
      dir.setUint32(0, 0x02014b50, true);
      dir.setUint16(4, 20, true);
      dir.setUint16(6, 20, true);
      dir.setUint16(8, 0x0800, true);
      dir.setUint16(10, method, true);
      dir.setUint16(12, time, true);
      dir.setUint16(14, date, true);
      dir.setUint32(16, crc, true);
      dir.setUint32(20, raw.length, true);
      dir.setUint32(24, size, true);
      dir.setUint16(28, name.length, true);
      dir.setUint32(42, offset, true);
      central.push(new Uint8Array(dir.buffer), name);
      offset += 30 + name.length + raw.length;
    }
    const dir_size = central.reduce((n, p) => n + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, dir_size, true);
    end.setUint32(16, offset, true);
    const all = [...parts, ...central, new Uint8Array(end.buffer)];
    const out = new Uint8Array(offset + dir_size + 22);
    let pos = 0;
    for (const p of all) { out.set(p, pos); pos += p.length; }
    return out;
  }

  T.zip = { read_zip, read_entry, write_zip, crc32 };
})(globalThis);
