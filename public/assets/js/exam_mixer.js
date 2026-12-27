/**
 * Tron de. Ham thuan: cung bo cau hoi + cung cau hinh (ke ca hat giong) => cung ket qua tren moi trinh duyet.
 *
 * - Bo sinh so: sfc32, gieo tu chuoi; so nguyen lay bang loai mau (khong lech do chia du).
 * - Dao cau trong tung phan; nhom chung doan dan di lien nhau, giu thu tu ben trong.
 * - Vi tri dap an dung duoc chia deu A/B/C/D; keep = 'last' giu dap an cuoi, 'all' khong dao.
 * - Cau co dinh (pin) luon duoc rut; co them place = N thi luon la cau so N cua de. Thu tu trong de: trac nghiem, dien tu, tu luan.
 * - Moi ma de thu nhieu phuong an, lay phuong an it trung "cung so cau, cung cau, cung chu cai" nhat voi cac ma truoc.
 */
(function (root) {
  'use strict';
  const T = root.TronDe;

  const MAX_CODES = 100;
  const CANDIDATES = 40;
  const MAX_TRIES = 400;

  function make_random(seed_text) {
    // cyrb128: trai chuoi thanh 4 so 32 bit
    let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
    for (let i = 0; i < seed_text.length; i++) {
      const k = seed_text.charCodeAt(i);
      h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
      h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
      h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
      h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
    }
    h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
    h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
    h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
    h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
    let a = (h1 ^ h2 ^ h3 ^ h4) >>> 0, b = (h2 ^ h1) >>> 0, c = (h3 ^ h1) >>> 0, d = (h4 ^ h1) >>> 0;
    const next_uint = () => {
      const t = (((a + b) >>> 0) + d) >>> 0;
      d = (d + 1) >>> 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) >>> 0;
      c = (c << 21) | (c >>> 11);
      c = (c + t) >>> 0;
      return t;
    };
    for (let i = 0; i < 16; i++) { next_uint(); }
    /** So nguyen deu trong [0, n). */
    const below = (n) => {
      const limit = 4294967296 - (4294967296 % n);
      let v;
      do { v = next_uint(); } while (v >= limit);
      return v % n;
    };
    const shuffle = (list) => {
      const out = list.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = below(i + 1);
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    };
    return { below, shuffle };
  }

  /** Hat giong de doc: bo cac ky tu de nham (0 O 1 I L). */
  function new_seed() {
    const chars = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
    const out = [];
    while (out.length < 8) {
      const [b] = crypto.getRandomValues(new Uint8Array(1));
      if (b < 248) { out.push(chars[b % 31]); }
    }
    return `${out.slice(0, 4).join('')}-${out.slice(4).join('')}`;
  }

  /** Loai cau, theo thu tu xep trong de. Chi 'choice' co dap an A, B... va nam trong phieu to. */
  const KINDS = ['choice', 'fill', 'essay'];
  const KIND_NAMES = { choice: 'trắc nghiệm', fill: 'điền từ', essay: 'tự luận' };
  const kind_of = (question) => question.kind || 'choice';
  const is_essay = (question) => question.kind === 'essay';
  const is_fill = (question) => question.kind === 'fill';
  const is_pinned = (question) => !!question.pin || !!question.place;
  const size_of = (unit) => unit.questions.length;
  const short_text = (question) => { const s = T.util.content_text(question.stem).replace(/\s+/g, ' ').trim(); return s.length > 50 ? `${s.slice(0, 47)}...` : s; };

  /**
   * Chia cau theo phan (thu tu xuat hien dau tien), trong phan gom thanh don vi: cau le hoac nhom.
   * Cau dien tu, cau tu luan tach thanh phan rieng, xep sau cac phan trac nghiem. key dung de ghi so cau can lay.
   */
  function split_sections(questions) {
    const sections = new Map();
    for (const question of questions) {
      const name = question.section || '';
      const kind = kind_of(question);
      const key = kind === 'choice' ? name : `\u0000${kind === 'essay' ? 'tu_luan' : 'dien_tu'}\u0000${name}`;
      if (!sections.has(key)) { sections.set(key, { key, name, kind, total: 0, units: [], by_group: new Map() }); }
      const s = sections.get(key);
      s.total++;
      if (question.group) {
        if (!s.by_group.has(question.group)) {
          const unit = { group: question.group, questions: [] };
          s.by_group.set(question.group, unit);
          s.units.push(unit);
        }
        s.by_group.get(question.group).questions.push(question);
      } else {
        s.units.push({ group: '', questions: [question] });
      }
    }
    const list = [...sections.values()].map(({ key, name, kind, total, units }) => ({
      key, name, kind, total, units, pinned: units.filter((u) => u.questions.some(is_pinned)).reduce((n, u) => n + size_of(u), 0),
    }));
    return KINDS.flatMap((kind) => list.filter((s) => s.kind === kind));
  }

  /** Ten phan in ra de va hien tren man hinh. */
  function section_title(section, sections) {
    if (section.kind === 'choice') { return section.name; }
    const others = sections.filter((s) => s.kind !== section.kind), kind_name = KIND_NAMES[section.kind];
    if (!section.name) { return others.length ? kind_name.toUpperCase() : ''; }
    return others.some((s) => s.name === section.name) ? `${section.name} (${kind_name})` : section.name;
  }

  /** So thu tu trong de cua cau dau don vi, theo cac cau co place; 0 = khong co dinh. */
  function start_number(unit) {
    const starts = new Set(unit.questions.flatMap((question, i) => (question.place ? [question.place - i] : [])));
    if (starts.size > 1) { throw new T.UserError(`Các câu chung đoạn dẫn với "${short_text(unit.questions[0])}" đang cố định ở những số không liền nhau. Hãy sửa lại số câu.`); }
    return starts.size ? [...starts][0] : 0;
  }

  /**
   * So cau tung phan va khoang so thu tu cua phan trong de. Bao loi neu so cau hoac cau co dinh khong the thoa.
   * @returns {Array<section & {want, from}>} from = so thu tu cau dau phan
   */
  function plan_exam(sections, counts) {
    let from = 1;
    return sections.map((s) => {
      const want = counts && counts[s.key] !== undefined ? counts[s.key] : s.total;
      const title = section_title(s, sections);
      const label = title ? `Phần "${title}"` : 'Bộ câu hỏi';
      if (!Number.isInteger(want) || want < 0) { throw new T.UserError(`${label}: số câu phải là số nguyên từ 0 trở lên.`); }
      if (want > s.total) { throw new T.UserError(`${label} chỉ có ${s.total} câu, không rút được ${want} câu.`); }
      if (s.pinned > want) { throw new T.UserError(`${label} có ${s.pinned} câu cố định nhưng đề chỉ lấy ${want} câu. Hãy tăng số câu hoặc bỏ bớt câu cố định.`); }
      const taken = new Map();
      for (const unit of s.units) {
        const start = start_number(unit);
        if (!start) { continue; }
        const at = unit.questions.find((question) => question.place);
        if (start < from || start + size_of(unit) > from + want) {
          throw new T.UserError(`Câu "${short_text(at)}" đang cố định ở số ${at.place}, nhưng ${title ? `phần "${title}"` : s.kind !== 'choice' ? `phần ${KIND_NAMES[s.kind]}` : 'phần câu này'} trong đề là từ câu ${from} đến câu ${from + want - 1}${size_of(unit) > 1 ? ` và câu này đi liền nhóm ${size_of(unit)} câu` : ''}.`);
        }
        for (let n = start; n < start + size_of(unit); n++) {
          if (taken.has(n)) { throw new T.UserError(`Hai câu cùng cố định ở số ${n}: "${short_text(taken.get(n))}" và "${short_text(at)}".`); }
          taken.set(n, at);
        }
      }
      const plan = { ...s, want, from };
      from += want;
      return plan;
    });
  }

  /** Rut dung n cau, khong xe nhom. Tra ve cac don vi theo thu tu goc, hoac null neu khong ghep duoc. */
  function pick_units(units, n, random) {
    const order = random.shuffle(units.map((_, i) => i));
    // can[k][s]: tu order[k..] ghep duoc dung s cau
    const can = Array.from({ length: order.length + 1 }, () => new Uint8Array(n + 1));
    can[order.length][0] = 1;
    for (let k = order.length - 1; k >= 0; k--) {
      const size = units[order[k]].questions.length;
      for (let s = 0; s <= n; s++) { can[k][s] = can[k + 1][s] || (s >= size && can[k + 1][s - size]) ? 1 : 0; }
    }
    if (!can[0][n]) { return null; }
    const picked = new Set();
    let left = n;
    for (let k = 0; k < order.length && left > 0; k++) {
      const size = units[order[k]].questions.length;
      if (size <= left && can[k + 1][left - size]) { picked.add(order[k]); left -= size; }
    }
    return units.filter((_, i) => picked.has(i));
  }

  function select_questions(plans, random) {
    return plans.map((s) => {
      if (s.want === s.total) { return s; }
      const must = s.units.filter((u) => u.questions.some(is_pinned));
      const picked = pick_units(must.length ? s.units.filter((u) => !must.includes(u)) : s.units, s.want - s.pinned, random);
      if (!picked) {
        throw new T.UserError(`${s.name ? `Phần "${s.name}"` : 'Bộ câu hỏi'}: không rút được đúng ${s.want} câu vì các nhóm chung đoạn dẫn phải đi trọn nhóm. Hãy đổi số câu.`);
      }
      const chosen = new Set([...must, ...picked]);
      return { ...s, units: s.units.filter((u) => chosen.has(u)) };
    }).filter((s) => s.units.length > 0);
  }

  /**
   * Xep don vi cua mot phan vao cho: don vi co so thu tu co dinh nam dung cho, cac don vi con lai lap cho trong.
   * @param random null = giu thu tu goc
   * @returns {Array|null} null = cac nhom khong lap vua cho trong
   */
  function place_units(units, from, random) {
    const at = new Map(units.flatMap((u) => { const start = start_number(u); return start ? [[start - from, u]] : []; }));
    if (!at.size) { return random ? random.shuffle(units) : units; }
    const free = units.filter((u) => !start_number(u));
    const lay = (order) => {
      const out = [];
      let next = 0;
      for (let pos = 0; out.length < units.length;) {
        const unit = at.get(pos) || order[next++];
        if (!unit) { return null; }
        for (let i = 1; i < size_of(unit); i++) { if (at.has(pos + i)) { return null; } }
        out.push(unit);
        pos += size_of(unit);
      }
      return out;
    };
    // Xep bua roi kiem: moi cach xep hop le co xac suat nhu nhau. Chi khi nhom lon kho lot moi can tim co he thong
    for (let t = 0; t < (random ? 40 : 1); t++) {
      const out = lay(random ? random.shuffle(free) : free);
      if (out) { return out; }
    }
    return lay(fill_gaps(units, free, at, random) || []);
  }

  /** Chia don vi tu do vao cac khoang trong giua nhung cau co dinh; tra ve thu tu lap tu dau de. */
  function fill_gaps(units, free, at, random) {
    const total = units.reduce((n, u) => n + size_of(u), 0);
    const gaps = [];
    for (let pos = 0; pos < total;) {
      if (at.has(pos)) { pos += size_of(at.get(pos)); gaps.push({ room: 0, units: [] }); continue; }
      if (!gaps.length) { gaps.push({ room: 0, units: [] }); }
      gaps[gaps.length - 1].room++;
      pos++;
    }
    const mix = (list) => (random ? random.shuffle(list) : list);
    const big = mix(free.filter((u) => size_of(u) > 1)).sort((a, b) => size_of(b) - size_of(a));
    const dead = new Set();
    const put = (k) => {
      if (k === big.length) { return true; }
      const key = `${k}|${gaps.map((g) => g.room).join()}`;
      if (dead.has(key)) { return false; }
      for (const g of mix(gaps)) {
        if (g.room < size_of(big[k])) { continue; }
        g.room -= size_of(big[k]);
        g.units.push(big[k]);
        if (put(k + 1)) { return true; }
        g.room += size_of(big[k]);
        g.units.pop();
      }
      dead.add(key);
      return false;
    };
    if (!put(0)) { return null; }
    const single = mix(free.filter((u) => size_of(u) === 1));
    for (const g of gaps) { g.units.push(...single.splice(0, g.room)); }
    const rank = new Map(units.map((u, i) => [u, i]));
    return gaps.flatMap((g) => (random ? random.shuffle(g.units) : g.units.sort((a, b) => rank.get(a) - rank.get(b))));
  }

  /** Mot phuong an tron cho mot ma de; null = khong xep duoc cac nhom quanh cau co dinh. */
  function arrange(selected, config, random) {
    const placed = selected.map((s) => place_units(s.units, s.from, config.shuffle_questions ? random : null));
    if (placed.includes(null)) { return null; }
    const sections = selected.map((s, i) => ({
      name: s.name,
      kind: s.kind,
      units: placed[i].map((u) => ({ group: u.group, items: u.questions.map((question) => ({ question, order: [], answer: -1 })) })),
    }));
    const items = sections.flatMap((s) => s.units.flatMap((u) => u.items));
    const used = new Array(T.MAX_OPTIONS).fill(0);
    const free = [];
    for (const item of items.filter((i) => kind_of(i.question) === 'choice')) {
      const { options, correct, keep } = item.question;
      const count = options.length;
      const movable = !config.shuffle_options || keep === 'all' ? 0 : keep === 'last' ? count - 1 : count;
      if (movable < 2) {
        item.order = options.map((_, i) => i);
        item.answer = correct;
        used[correct]++;
      } else if (correct >= movable) {
        item.order = [...random.shuffle(Array.from({ length: movable }, (_, i) => i)), correct];
        item.answer = correct;
        used[correct]++;
      } else {
        free.push({ item, movable });
      }
    }
    // Duyet theo thu tu ngau nhien de viec chia deu khong tao quy luat theo so cau
    for (const { item, movable } of random.shuffle(free)) {
      let best = [];
      for (let p = 0; p < movable; p++) {
        if (!best.length || used[p] < used[best[0]]) { best = [p]; } else if (used[p] === used[best[0]]) { best.push(p); }
      }
      const answer = best[random.below(best.length)];
      const others = random.shuffle(Array.from({ length: movable }, (_, i) => i).filter((i) => i !== item.question.correct));
      others.splice(answer, 0, item.question.correct);
      for (let i = movable; i < item.question.options.length; i++) { others.push(i); }
      item.order = others;
      item.answer = answer;
      used[answer]++;
    }
    return { sections, items };
  }

  function signature(items) { return items.map((i) => `${i.question.id}:${i.order.join('')}`).join('|'); }

  /** Dap an dung lien tiep cung mot chu cai, dai nhat. */
  function longest_run(items) {
    let best = 0, run = 0;
    items.forEach((item, i) => { run = i && item.answer >= 0 && items[i - 1].answer === item.answer ? run + 1 : 1; best = Math.max(best, run); });
    return best;
  }

  /** So cau trac nghiem trung ca so thu tu, noi dung va chu cai dap an giua hai de. */
  function overlap(a, b) {
    let n = 0;
    const len = Math.min(a.length, b.length);
    for (let i = 0; i < len; i++) { if (a[i].answer >= 0 && a[i].question === b[i].question && a[i].answer === b[i].answer) { n++; } }
    return n;
  }

  function normalize_codes(codes) {
    const list = codes.map((c) => String(c).trim()).filter(Boolean);
    if (!list.length) { throw new T.UserError('Chưa có mã đề nào.'); }
    if (list.length > MAX_CODES) { throw new T.UserError(`Mỗi lần trộn tối đa ${MAX_CODES} mã đề.`); }
    const seen = new Set();
    for (const c of list) {
      if (!/^[A-Za-z0-9_-]{1,12}$/.test(c)) { throw new T.UserError(`Mã đề "${c}" chỉ được gồm chữ không dấu, số, gạch nối, tối đa 12 ký tự.`); }
      // Windows khong phan biet hoa thuong trong ten tep
      if (seen.has(c.toLowerCase())) { throw new T.UserError(`Mã đề "${c}" bị lặp.`); }
      seen.add(c.toLowerCase());
    }
    return list;
  }

  const NO_ROOM = 'Không xếp được các nhóm chung đoạn dẫn vào chỗ trống quanh những câu cố định theo số. Hãy đổi số của câu cố định hoặc số câu của đề.';

  /** Tap cau dung chung cho moi ma. Rut lai neu cac nhom rut duoc khong lot vao cho trong quanh cau co dinh. */
  function select_shared(plans, seed) {
    for (let k = 0; k < 50; k++) {
      const selected = select_questions(plans, make_random(`${seed}|chon${k ? `|${k}` : ''}`));
      if (selected.every((s) => place_units(s.units, s.from, null))) { return selected; }
    }
    throw new T.UserError(NO_ROOM);
  }

  /**
   * @param {Array} questions cau hoi da qua kiem (dung mot dap an dung)
   * @param {{seed, codes, counts?, same_questions, shuffle_questions, shuffle_options}} config
   */
  function mix_exams(questions, config) {
    if (!questions.length) { throw new T.UserError('Bộ câu hỏi chưa có câu nào.'); }
    const codes = normalize_codes(config.codes);
    const plans = plan_exam(split_sections(questions), config.counts);
    if (!plans.some((s) => s.want)) { throw new T.UserError('Số câu của đề đang là 0.'); }
    const shared = config.same_questions ? select_shared(plans, config.seed) : null;
    const exams = [];
    const seen = new Set();
    for (const code of codes) {
      let best = null;
      let blocked = false;
      for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
        if (best && attempt >= CANDIDATES) { break; }
        const random = make_random(`${config.seed}|${code}|${attempt}`);
        const exam = arrange(shared || select_questions(plans, random), config, random);
        if (!exam) { blocked = true; continue; }
        blocked = false;
        const sign = signature(exam.items);
        if (seen.has(sign)) { continue; }
        const worst = exams.reduce((m, e) => Math.max(m, overlap(e.items, exam.items)), 0);
        const score = worst * 10 + Math.max(0, longest_run(exam.items) - 3);
        if (!best || score < best.score) { best = { ...exam, sign, score, overlap: worst }; }
        if (best.score === 0) { break; }
      }
      if (!best) {
        if (blocked) { throw new T.UserError(NO_ROOM); }
        throw new T.UserError(`Chỉ tạo được ${exams.length} mã đề khác nhau với cấu hình này. Hãy bật đảo câu, đảo đáp án, thêm câu hỏi hoặc giảm số mã.`);
      }
      seen.add(best.sign);
      exams.push({ code, sections: best.sections, items: best.items, overlap: best.overlap });
    }
    verify_mix(questions, exams, config);
    return exams;
  }

  /** Kiem lai doc lap voi thuat toan tron; sai mot diem la dung, khong xuat file. */
  function verify_mix(questions, exams, config) {
    const by_id = new Map(questions.map((item) => [item.id, item]));
    const fail = (code, message) => { throw new Error(`Kiểm tra mã đề ${code} không đạt: ${message}`); };
    const signs = new Set();
    const sections = split_sections(questions);
    for (const exam of exams) {
      const ids = new Set();
      const per_section = new Map();
      const section_of = new Map(sections.flatMap((s) => s.units.flatMap((u) => u.questions.map((question) => [question.id, s]))));
      let last_kind = 0;
      exam.items.forEach(({ question, order, answer }, i) => {
        const original = by_id.get(question.id);
        if (!original) { fail(exam.code, 'có câu lạ'); }
        if (ids.has(question.id)) { fail(exam.code, 'lặp câu'); }
        ids.add(question.id);
        const key = section_of.get(question.id).key;
        per_section.set(key, (per_section.get(key) || 0) + 1);
        if (original.place && original.place !== i + 1) { fail(exam.code, `câu cố định số ${original.place} nằm ở số ${i + 1}`); }
        const kind = kind_of(original), rank = KINDS.indexOf(kind);
        if (rank < last_kind) { fail(exam.code, `câu ${KIND_NAMES[kind]} nằm sau câu ${KIND_NAMES[KINDS[last_kind]]}`); }
        last_kind = rank;
        if (kind !== 'choice') {
          if (order.length || answer !== -1) { fail(exam.code, `câu ${KIND_NAMES[kind]} có đáp án chọn`); }
          return;
        }
        const count = original.options.length;
        if (order.length !== count || new Set(order).size !== count || order.some((k) => k < 0 || k >= count)) { fail(exam.code, 'thiếu hoặc lặp đáp án'); }
        if (order[answer] !== original.correct) { fail(exam.code, 'sai đáp án đúng'); }
        if (original.keep === 'all' && order.some((v, k) => v !== k)) { fail(exam.code, 'đảo câu phải giữ nguyên'); }
        if (original.keep === 'last' && order[count - 1] !== count - 1) { fail(exam.code, 'đáp án cuối bị dời chỗ'); }
      });
      for (const question of questions) { if (is_pinned(question) && !ids.has(question.id)) { fail(exam.code, 'thiếu câu cố định'); } }
      for (const s of sections) {
        const want = config.counts && config.counts[s.key] !== undefined ? config.counts[s.key] : s.total;
        if ((per_section.get(s.key) || 0) !== want) { fail(exam.code, `phần "${s.name}" sai số câu`); }
      }
      const sign = signature(exam.items);
      if (signs.has(sign)) { fail(exam.code, 'trùng mã khác'); }
      signs.add(sign);
    }
  }

  const choice_items = (exam) => exam.items.filter((i) => i.answer >= 0);

  /** "30 câu", "2 câu tự luận" hoac "30 câu (26 trắc nghiệm, 2 điền từ, 2 tự luận)" */
  function describe_size(exam) {
    const parts = KINDS.map((kind) => [kind, exam.items.filter((i) => kind_of(i.question) === kind).length]).filter(([, n]) => n);
    if (parts.length > 1) { return `${exam.items.length} câu (${parts.map(([kind, n]) => `${n} ${KIND_NAMES[kind]}`).join(', ')})`; }
    return parts[0][0] === 'choice' ? `${parts[0][1]} câu` : `${parts[0][1]} câu ${KIND_NAMES[parts[0][0]]}`;
  }

  /** So lan moi chu cai la dap an dung. */
  function answer_counts(exam) {
    const items = choice_items(exam);
    const out = new Array(Math.max(0, ...items.map((i) => i.question.options.length))).fill(0);
    for (const i of items) { out[i.answer]++; }
    return out;
  }

  T.mixer = {
    MAX_CODES, make_random, new_seed, split_sections, section_title, plan_exam, pick_units, normalize_codes, mix_exams, verify_mix,
    answer_counts, choice_items, describe_size, kind_of, is_essay, is_fill, is_pinned,
  };
})(globalThis);
