/** Phan tu giao dien dung chung: tao the, bieu tuong, hop thoai, thong bao, o soan co dinh dang. */
(function (root) {
  'use strict';
  const T = root.TronDe;
  const { text_run, clean_content, bytes_to_base64, new_id } = T.util;

  /** Tao phan tu. on* = su kien; thuoc tinh true/false = co/khong. Noi dung luon la text, khong chen HTML. */
  function h(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) { continue; }
      if (k.startsWith('on')) { node.addEventListener(k.slice(2), v); }
      else if (k === 'value') { continue; } // gan sau khi co <option>
      else if (k === 'checked') { node.checked = true; }
      else { node.setAttribute(k, v === true ? '' : v); }
    }
    node.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
    if (attrs && attrs.value !== undefined && attrs.value !== null) { node.value = attrs.value; }
    return node;
  }

  const ICONS = {
    upload: 'M12 16V4m0 0 5 5m-5-5L7 9M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3',
    download: 'M12 4v12m0 0 5-5m-5 5-5-5M4 19h16',
    paste: 'M9 4h6v3H9zM15 5h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h3M9 12h6M9 16h4',
    plus: 'M12 5v14M5 12h14',
    edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
    check: 'm5 12 5 5 9-10',
    alert: 'M12 4 2.8 20h18.4zM12 10v4M12 17h.01',
    info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01',
    file: 'M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M9 13h6M9 17h6',
    shuffle: 'M3 7h4l10 10h4m0 0-3-3m3 3-3 3M3 17h4l3-3M14 10l3-3h4m0 0-3-3m3 3-3 3',
    theme: 'M12 3a9 9 0 1 0 0 18zM12 21a9 9 0 0 0 0-18',
    close: 'M6 6l12 12M18 6 6 18',
    image: 'M4 5h16v14H4zM4 16l4-4 4 4 3-3 5 5M15 9h.01',
    pin: 'M9 4h6l-1 6 3 3v2H7v-2l3-3zM12 15v6',
    camera: 'M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
    archive: 'M4 4h16v4H4zM5 8v12h14V8M10 12h4',
  };

  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', ICONS[name]);
    svg.append(path);
    return svg;
  }

  function button(label, { icon: name, kind = 'ghost', small, ...attrs } = {}) {
    return h('button', { type: 'button', class: `btn btn--${kind}${small ? ' btn--sm' : ''}`, ...attrs }, name && icon(name), h('span', null, label));
  }

  function icon_button(label, name, attrs) { return h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, title: label, ...attrs }, icon(name)); }

  function field(label, input, hint) {
    const id = `f_${new_id().slice(0, 8)}`;
    input.id = id;
    const hint_node = hint ? h('p', { class: 'hint', id: `${id}_h` }, hint) : null;
    if (hint_node) { input.setAttribute('aria-describedby', hint_node.id); }
    return h('div', { class: 'field' }, h('label', { for: id }, label), input, hint_node);
  }

  function choice(type, label, attrs, hint) {
    return h('label', { class: 'choice' }, h('input', { type, ...attrs }), h('span', null, h('span', { class: 'choice__label' }, label), hint && h('span', { class: 'hint' }, hint)));
  }

  function alert_box(kind, ...children) {
    return h('div', { class: `alert alert--${kind}`, role: kind === 'danger' ? 'alert' : null }, icon(kind === 'info' ? 'info' : kind === 'ok' ? 'check' : 'alert'), h('div', { class: 'alert__body' }, ...children));
  }

  // ---------------------------------------------------------------- Thong bao, hop thoai

  function toast(message, { action, on_action, kind = 'ok', time = 5000 } = {}) {
    const area = document.getElementById('toasts');
    // Moi luc toi da hai thong bao de khong che man hinh; cai co nut Hoan tac duoc giu lai lau hon
    const old = [...document.querySelectorAll('.toast')];
    old.filter((n, i) => !n.querySelector('.toast__action') || i < old.length - 1).forEach((n) => n.remove());
    const close = () => node.remove();
    const node = h('div', { class: `toast toast--${kind}` }, icon(kind === 'ok' ? 'check' : 'alert'), h('span', null, message),
      action && h('button', { type: 'button', class: 'toast__action', onclick: () => { close(); on_action(); } }, action),
      icon_button('Đóng thông báo', 'close', { onclick: close }));
    // Hop thoai <dialog> nam tren cung: dua thong bao vao trong de van thay duoc
    (document.querySelector('dialog[open]:last-of-type') || area).append(node);
    setTimeout(close, action ? time * 1.6 : time);
  }

  /**
   * @param {{title, body, actions: (close) => Node[], wide?, can_close?: () => boolean|Promise<boolean>}} options
   * @returns {Promise<any>} gia tri truyen vao close()
   */
  function dialog({ title, body, actions, wide, can_close }) {
    return new Promise((resolve) => {
      let result;
      const close = (value) => { result = value; node.close(); };
      const leave = async () => { if (!can_close || await can_close()) { close(undefined); } };
      const title_id = `d_${new_id().slice(0, 8)}`;
      const node = h('dialog', { class: `dialog${wide ? ' dialog--wide' : ''}`, 'aria-labelledby': title_id },
        h('div', { class: 'dialog__head' }, h('h2', { id: title_id }, title), icon_button('Đóng', 'close', { onclick: leave })),
        h('div', { class: 'dialog__body' }, body),
        h('div', { class: 'dialog__foot' }, actions(close, leave)));
      node.addEventListener('cancel', (e) => { e.preventDefault(); leave(); });
      // Trinh duyet co the bo qua 'cancel' khi bam Esc lien tiep, nen tu xu ly phim
      node.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); leave(); } });
      node.addEventListener('close', () => { document.getElementById('toasts').append(...node.querySelectorAll('.toast')); node.remove(); resolve(result); });
      document.body.append(node);
      node.showModal();
    });
  }

  function confirm_dialog(title, message, yes, kind = 'danger') {
    return dialog({ title, body: h('p', null, message), actions: (close) => [button('Không', { onclick: () => close(false) }), button(yes, { kind, onclick: () => close(true) })] });
  }

  /** capture = mo thang camera sau cua dien thoai. @returns {Promise<File[]>} */
  function pick_files(accept, { multiple = false, capture = false } = {}) {
    return new Promise((resolve) => {
      const input = h('input', { type: 'file', accept, multiple, capture: capture ? 'environment' : null, class: 'sr-only' });
      input.addEventListener('change', () => { resolve([...input.files]); input.remove(); });
      input.addEventListener('cancel', () => { resolve([]); input.remove(); });
      document.body.append(input);
      input.click();
    });
  }

  async function pick_file(accept) { return (await pick_files(accept))[0] || null; }

  function save_file(name, data, type) {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const a = h('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  // ---------------------------------------------------------------- Noi dung co dinh dang

  const TAGS = { bold: 'b', italic: 'i', underline: 'u', sup: 'sup', sub: 'sub' };

  function run_node(run, images) {
    if (run.image) {
      const image = images[run.image];
      if (!image) { return document.createTextNode('[ảnh bị thiếu]'); }
      const node = h('img', { src: `data:${image.mime};base64,${image.data}`, width: run.width, height: run.height, alt: 'Ảnh trong câu hỏi', class: 'q-image' });
      node.dataset.image = run.image;
      return node;
    }
    if (run.unsupported) { return h('span', { class: 'badge badge--danger', 'data-unsupported': run.unsupported, contenteditable: 'false' }, `Không đọc được: ${run.unsupported}`); }
    let node = document.createTextNode(run.text);
    for (const f of T.FORMATS) { if (run[f]) { node = h(TAGS[f], null, node); } }
    return node;
  }

  function content_nodes(content, images) { return content.map((p) => h('div', null, p.map((r) => run_node(r, images)))); }

  /** Noi dung cau dien tu: cho trong hien thanh o co san dap an ben trong. */
  function blank_nodes(content, images) {
    const answers = T.blank.answers_of(content);
    const nodes = content_nodes(T.blank.map_marks(content, (_, i) => ({ text: `[${i}]` })), images);
    const walk = (node) => {
      for (const c of [...node.childNodes]) {
        if (c.nodeType !== Node.TEXT_NODE) { walk(c); continue; }
        const parts = c.data.split(/\[(\d+)\]/);
        if (parts.length > 1) { c.replaceWith(...parts.map((s, i) => (i % 2 ? h('span', { class: `blank${answers[s] ? '' : ' blank--empty'}` }, h('span', { class: 'sr-only' }, 'chỗ trống: '), answers[s] || 'chưa ghi') : s))); }
      }
    };
    nodes.forEach(walk);
    return nodes;
  }

  /** Doc lai noi dung tu o contenteditable. Chi nhan the dinh dang da biet. */
  function read_editable(node) {
    const paragraphs = [[]];
    const walk = (parent, format) => {
      for (const c of parent.childNodes) {
        if (c.nodeType === Node.TEXT_NODE) { paragraphs[paragraphs.length - 1].push(text_run(c.data.normalize('NFC'), format)); continue; }
        if (c.nodeType !== Node.ELEMENT_NODE) { continue; }
        if (c.dataset.unsupported) { paragraphs[paragraphs.length - 1].push({ unsupported: c.dataset.unsupported }); continue; }
        if (c.tagName === 'IMG') { if (c.dataset.image) { paragraphs[paragraphs.length - 1].push({ image: c.dataset.image, width: Number(c.getAttribute('width')), height: Number(c.getAttribute('height')) }); } continue; }
        if (c.tagName === 'BR') { paragraphs.push([]); continue; }
        const block = c.tagName === 'DIV' || c.tagName === 'P';
        if (block) { paragraphs.push([]); }
        const next = { ...format };
        if (['B', 'STRONG'].includes(c.tagName)) { next.bold = true; }
        if (['I', 'EM'].includes(c.tagName)) { next.italic = true; }
        if (c.tagName === 'U') { next.underline = true; }
        if (c.tagName === 'SUP') { next.sup = true; }
        if (c.tagName === 'SUB') { next.sub = true; }
        walk(c, next);
        if (block) { paragraphs.push([]); }
      }
    };
    walk(node, {});
    return clean_content(paragraphs);
  }

  /** O soan nhieu dong. node.get_content() tra noi dung. */
  function rich_field(label, content, images) {
    const box = h('div', { class: 'rich', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': label, spellcheck: 'false' }, content_nodes(content, images));
    box.addEventListener('paste', (e) => {
      e.preventDefault();
      document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
    });
    box.addEventListener('drop', (e) => e.preventDefault());
    box.get_content = () => read_editable(box);
    return box;
  }

  const IMAGE_SIZES = [['Nhỏ', 160], ['Vừa', 280], ['Lớn', 460]];

  /** Chuyen anh chon tu may thanh PNG/JPG toi da 1600 px. */
  async function load_image(file) {
    if (file.size > 15 * 1024 * 1024) { throw new T.UserError('Ảnh lớn hơn 15 MB.'); }
    let bitmap;
    try { bitmap = await createImageBitmap(file); } catch { throw new T.UserError('Không đọc được ảnh này. Hãy dùng PNG hoặc JPG.'); }
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale)), height = Math.max(1, Math.round(bitmap.height * scale));
    const mime = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
    const canvas = h('canvas', { width, height });
    canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, mime, 0.9));
    return { image: { mime, data: bytes_to_base64(new Uint8Array(await blob.arrayBuffer())) }, width, height };
  }

  /** Thanh dinh dang dung chung cho moi o .rich trong `scope`; anh moi ghi vao `images`. */
  function format_bar(scope, images) {
    let current = null;
    let picked = null;
    const size = h('select', { class: 'input input--sm', 'aria-label': 'Cỡ ảnh đang chọn', disabled: true, onchange: () => {
      const ratio = Number(picked.getAttribute('height')) / Number(picked.getAttribute('width'));
      picked.setAttribute('width', size.value);
      picked.setAttribute('height', Math.max(1, Math.round(size.value * ratio)));
    } }, h('option', { value: '' }, 'Cỡ ảnh'), IMAGE_SIZES.map(([name, w]) => h('option', { value: String(w) }, `${name} (${w} px)`)));
    const pick = (img) => { if (picked) { picked.classList.remove('is-picked'); } picked = img; size.disabled = !img; size.value = ''; if (img) { img.classList.add('is-picked'); } };
    scope.addEventListener('focusin', (e) => { const box = e.target.closest('.rich'); if (box) { current = box; } });
    scope.addEventListener('click', (e) => { if (e.target.matches('.rich img')) { pick(e.target); } else if (e.target.closest('.rich')) { pick(null); } });
    const command = (label, name, text) => h('button', { type: 'button', class: 'fmt', 'aria-label': label, title: label, onmousedown: (e) => e.preventDefault(), onclick: () => { if (current) { current.focus(); document.execCommand(name); } } }, h('span', null, text));
    const add_image = async () => {
      const target = current || scope.querySelector('.rich');
      const file = await pick_file('image/png,image/jpeg,image/webp,image/gif');
      if (!file) { return; }
      try {
        const loaded = await load_image(file);
        const id = new_id();
        images[id] = loaded.image;
        const width = Math.min(loaded.width, 280);
        target.append(h('div', null, run_node({ image: id, width, height: Math.max(1, Math.round(loaded.height * width / loaded.width)) }, images)));
      } catch (e) { toast(e instanceof T.UserError ? e.message : 'Không chèn được ảnh.', { kind: 'danger' }); }
    };
    return h('div', { class: 'fmt-bar', role: 'toolbar', 'aria-label': 'Định dạng chữ' },
      command('In đậm (Ctrl+B)', 'bold', h('b', null, 'B')), command('In nghiêng (Ctrl+I)', 'italic', h('i', null, 'I')), command('Gạch chân (Ctrl+U)', 'underline', h('u', null, 'U')),
      command('Chỉ số trên', 'superscript', ['x', h('sup', null, '2')]), command('Chỉ số dưới', 'subscript', ['x', h('sub', null, '2')]),
      h('button', { type: 'button', class: 'fmt fmt--wide', onmousedown: (e) => e.preventDefault(), onclick: add_image }, icon('image'), 'Chèn ảnh'), size);
  }

  /** Ten don vi tren dau trang va tieu de cua so, lay tu cau_hinh.js. */
  function show_unit_name() {
    const { ok, unit_name } = T.site;
    document.getElementById('unit_name').textContent = unit_name;
    if (unit_name) { document.title += ` - ${unit_name}`; }
    if (!ok) { toast('File cau_hinh.js bị lỗi nên không hiện được tên đơn vị. Kiểm tra lại dấu nháy và dấu phẩy trong file. Công cụ vẫn dùng được bình thường.', { kind: 'danger', time: 15000 }); }
  }

  T.ui = { show_unit_name, h, icon, button, icon_button, field, choice, alert_box, toast, dialog, confirm_dialog, pick_file, pick_files, save_file, content_nodes, blank_nodes, rich_field, read_editable, format_bar };
})(globalThis);
