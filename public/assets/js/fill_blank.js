/**
 * Cau dien tu. Trong bo cau hoi, cho trong ghi ngay trong cau bang ngoac vuong: "Chúa Giêsu sinh tại [Bêlem]"; [] = chua co dap an.
 * Khi in, moi cho trong thanh mot dong cham. Loai cau nay khong co dap an A, B, C nen khong nam trong phieu to.
 */
(function (root) {
  'use strict';
  const T = root.TronDe;
  const { runs_text, slice_runs, merge_runs } = T.util;

  const MARK_RE = /\[([^[\]\uFFFC]*)\]/g;
  const DOTS_RE = /_{2,}|[.…]{2,}|…|[._](?: [._]){3,}/g; // "____", "....", "…", ". . . ."
  /** Do dai dong cham theo dap an dai nhat trong cau. Chi ba muc, de do dai khong lo dap an. */
  const DOT_LENGTHS = [[8, 34], [16, 62], [Infinity, 100]];

  const tidy = (s) => s.replace(/\s+/g, ' ').trim();
  const weight = (dots) => [...dots].reduce((n, c) => n + (c === '…' ? 3 : c === ' ' ? 0 : 1), 0);
  const long_dots = (text) => [...text.matchAll(DOTS_RE)].filter((m) => weight(m[0]) >= 4);

  /** Thay tung doan khop trong mot doan van; make(match) tra ve run, hoac null de giu nguyen. */
  function replace_in(runs, matches, make) {
    const out = [];
    let pos = 0;
    for (const m of matches) {
      const run = make(m);
      if (!run) { continue; }
      out.push(...slice_runs(runs, pos, m.index), run);
      pos = m.index + m[0].length;
    }
    return [...out, ...slice_runs(runs, pos)];
  }

  function map_marks(content, make) {
    let index = 0;
    return content.map((p) => merge_runs(replace_in(p, runs_text(p).matchAll(MARK_RE), (m) => make(tidy(m[1]), index++))));
  }

  /** Dap an cua tung cho trong, theo thu tu; '' = chua ghi. */
  function answers_of(content) {
    return (content || []).flatMap((p) => [...runs_text(p).matchAll(MARK_RE)].map((m) => tidy(m[1])));
  }

  /** Doi dong cham nguoi soan go san thanh []. Dau "..." ngan chi la cho trong khi ca cau khong co cho trong nao khac. */
  function dots_to_marks(content) {
    const texts = content.map(runs_text);
    const only_short = !texts.some((t) => t.match(MARK_RE) || long_dots(t).length);
    return content.map((p, i) => merge_runs(replace_in(p, texts[i].matchAll(DOTS_RE), (m) => (weight(m[0]) >= (only_short ? 3 : 4) ? { text: '[]' } : null))));
  }

  /** Tach "Cha; Con", "1. Cha 2. Con" hoac moi dong mot tu thanh dung n dap an. @returns {string[]|null} */
  function split_answers(text, n) {
    const clean = (s) => tidy(s.replace(/[[\]]/g, '')).replace(/\s*\.$/, '');
    const parts = (re) => text.split(re).map(clean).filter(Boolean);
    const numbered = [...text.matchAll(/(?:^|[\s;,|])\(?(\d{1,2})[.):]\s*/g)];
    if (numbered.length && numbered.every((m, i) => Number(m[1]) === i + 1)) {
      if (numbered.length !== n) { return null; }
      return numbered.map((m, i) => clean(text.slice(m.index + m[0].length, i + 1 < n ? numbered[i + 1].index : undefined).replace(/[;,|]\s*$/, '')));
    }
    // Mot cho trong: dau phay co the la mot phan cua dap an, dau cham phay thi chac chan la nhieu tu
    return (n === 1 ? [/[;|\n]/] : [/[;|\n]/, /[,;|\n]/]).map(parts).find((list) => list.length === n) || null;
  }

  /** Dua dong "Đáp án: ..." vao cac cho trong chua co tu. @returns {{content, error?, warning?}} */
  function put_answers(content, text) {
    const empty = answers_of(content).filter((a) => !a).length;
    if (!empty) { return { content, warning: 'từ cần điền đã ghi trong ngoặc vuông nên dòng đáp án bị bỏ qua' }; }
    const list = split_answers(text, empty);
    if (!list || list.some((a) => !a)) { return { content, error: `có ${empty} chỗ trống nhưng đáp án "${tidy(text).slice(0, 60)}" không tách được thành ${empty} từ; các từ cách nhau bằng dấu chấm phẩy` }; }
    let next = 0;
    return { content: map_marks(content, (answer) => ({ text: `[${answer || list[next++]}]` })) };
  }

  /** Noi dung in ra de: moi cho trong thanh dong cham, khong con dap an. */
  function printed(content, length = 0) {
    const longest = Math.max(0, ...answers_of(content).map((a) => a.length));
    const dots = '.'.repeat(length || DOT_LENGTHS.find(([max]) => longest <= max)[1]);
    // Hai cho trong dung sat nhau: them dau cach de khong dinh thanh mot
    const apart = content.map((p) => replace_in(p, runs_text(p).matchAll(/\](?=\[)/g), () => ({ text: '] ' })));
    return map_marks(apart, () => ({ text: dots }));
  }

  /** "Bêlem", hoac "1. Cha; 2. Con" khi cau co nhieu cho trong. */
  function answer_text(content) {
    const list = answers_of(content).map((a) => a || '(chưa ghi)');
    return list.length > 1 ? list.map((a, i) => `${i + 1}. ${a}`).join('; ') : list.join('');
  }

  T.blank = { MARK_RE, answers_of, dots_to_marks, put_answers, printed, answer_text, map_marks, long_dots };
})(globalThis);
