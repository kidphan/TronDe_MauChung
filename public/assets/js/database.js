/** Kho du lieu trong trinh duyet (IndexedDB). Trinh duyet khong cho luu thi giu tam trong bo nho. */
(function (root) {
  'use strict';
  const T = root.TronDe;
  const wrap = (request) => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });

  function make_database(name, stores) {
    let db = null;
    const memory = Object.fromEntries(stores.map((s) => [s, new Map()]));

    /** @returns {Promise<boolean>} false = trinh duyet khong cho luu (cua so an danh...), du lieu mat khi dong trang */
    async function open() {
      try {
        const request = indexedDB.open(name, 1);
        request.onupgradeneeded = () => { for (const s of stores) { request.result.createObjectStore(s, { keyPath: 'id' }); } };
        db = await wrap(request);
        if (navigator.storage && navigator.storage.persist) { navigator.storage.persist().catch(() => {}); }
        return true;
      } catch { db = null; return false; }
    }

    async function all(store) { return db ? wrap(db.transaction(store).objectStore(store).getAll()) : [...memory[store].values()]; }

    async function get(store, id) { return db ? wrap(db.transaction(store).objectStore(store).get(id)) : memory[store].get(id); }

    /** Ghi nhieu muc trong cung mot giao dich: duoc het hoac khong duoc gi. entries = [[store, value], ...] */
    async function put_many(entries) {
      if (!db) { entries.forEach(([store, value]) => memory[store].set(value.id, structuredClone(value))); return; }
      const tx = db.transaction([...new Set(entries.map(([store]) => store))], 'readwrite');
      entries.forEach(([store, value]) => tx.objectStore(store).put(value));
      await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = tx.onabort = () => reject(tx.error); });
    }

    const put = (store, value) => put_many([[store, value]]);

    async function remove(store, id) {
      if (!db) { memory[store].delete(id); return; }
      await wrap(db.transaction(store, 'readwrite').objectStore(store).delete(id));
    }

    return { open, all, get, put, put_many, remove };
  }

  T.make_database = make_database;
})(globalThis);
