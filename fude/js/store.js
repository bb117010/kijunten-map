/* 保存係。
   サイトとして開いたとき： artifactのデータベース（ほかの端末からも同じ内容が見える）
   つながらないとき： このブラウザの中（IndexedDB） */
const Store = (() => {
  const S = { mode: 'wait' };
  let db = null,
    idb = null,
    onState = () => {};
  const known = new Set(),
    q = new Map(),
    mem = new Map(),
    subs = new Set();
  let busy = 0,
    bad = false;
  const tell = () => onState(S.mode === 'wait' ? 'wait' : bad ? 'ng' : busy ? 'saving' : S.mode === 'db' ? 'ok' : 'local');
  /* ---- このブラウザの中の保存 ---- */
  const open = () =>
    (idb ||= new Promise(ok => {
      try {
        const r = indexedDB.open('fude', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => ok(r.result);
        r.onerror = () => ok(null);
      } catch {
        ok(null);
      }
    }));
  const kv = async (mode, fn) => {
    const d = await open();
    if (!d) return fn(null);
    return new Promise((ok, ng) => {
      const t = d.transaction('kv', mode),
        r = fn(t.objectStore('kv'));
      t.oncomplete = () => ok(r?.result);
      t.onerror = () => ng(t.error);
    });
  };
  /** 見るだけで開いた現場（IDが v_ で始まるもの）は、端末に残さず、画面を閉じるまでの間だけ持っておく */
  const tmp = k => /\/v_/.test(k);
  S.kv = {
    get: async k => {
      const d = tmp(k) ? null : await open();
      if (!d) return mem.get(k);
      return new Promise(ok => {
        const r = d.transaction('kv').objectStore('kv').get(k);
        r.onsuccess = () => ok(r.result);
        r.onerror = () => ok(undefined);
      });
    },
    set: async (k, v) => (tmp(k) ? void mem.set(k, v) : kv('readwrite', s => (s ? s.put(v, k) : void mem.set(k, v)))),
    del: async k => (tmp(k) ? void mem.delete(k) : kv('readwrite', s => (s ? s.delete(k) : void mem.delete(k)))),
    list: async p => {
      const d = tmp(p) ? null : await open(),
        o = new Map();
      for (const [k, v] of mem) if (k.startsWith(p) && !k.slice(p.length).includes('/')) o.set(k.slice(p.length), v);
      if (!d) return o;
      return new Promise(ok => {
        const r = d
          .transaction('kv')
          .objectStore('kv')
          .openCursor(IDBKeyRange.bound(p, p + '\uffff'));
        r.onsuccess = () => {
          const c = r.result;
          if (!c) return ok(o);
          const k = c.key.slice(p.length);
          if (!k.includes('/')) o.set(k, c.value);
          c.continue();
        };
        r.onerror = () => ok(o);
      });
    }
  };
  /** 名前だけを調べる（中身の大きい写真を、読まずに数えるため） */
  S.kv.keys = async p => {
    const o = [...mem.keys()].filter(k => k.startsWith(p)),
      d = tmp(p) ? null : await open();
    if (!d) return o;
    return new Promise(ok => {
      const r = d
        .transaction('kv')
        .objectStore('kv')
        .getAllKeys(IDBKeyRange.bound(p, p + '\uffff'));
      r.onsuccess = () => ok([...o, ...r.result]);
      r.onerror = () => ok(o);
    });
  };
  const ping = p => {
    for (const s of subs) if (s.p === p.slice(0, p.lastIndexOf('/')) || s.p === p) s.run();
  };
  /* ---- はじめる ---- */
  S.init = async cb => {
    onState = cb;
    tell();
    try {
      db = window.claude?.use ? await window.claude.use('db') : null;
    } catch {
      db = null;
    }
    S.mode = db ? 'db' : 'local';
    tell();
  };
  /** 集まりを見張る。 cb(Map id→内容, 確かな内容か) */
  S.col = (path, cb, ng) => {
    if (db)
      return db.collection(path).onSnapshot(
        s => {
          const m = new Map();
          for (const d of s.docs) {
            known.add(path + '/' + d.id);
            m.set(d.id, d.data());
          }
          for (const c of s.docChanges()) if (c.type === 'removed') known.delete(path + '/' + c.doc.id);
          cb(m, !s.metadata.fromCache);
        },
        e => {
          bad = true;
          tell();
          ng?.(e);
        }
      );
    const s = { p: path, run: async () => cb(await S.kv.list(path + '/'), true) };
    subs.add(s);
    s.run();
    return () => subs.delete(s);
  };
  S.get = async path => {
    if (db) {
      const d = await db.doc(path).get();
      if (d.exists) known.add(path);
      return d.exists ? d.data() : null;
    }
    return (await S.kv.get(path)) ?? null;
  };
  S.list = async path => {
    if (db) {
      const r = await db.collection(path).get();
      return new Map(r.docs.map(d => [d.id, d.data()]));
    }
    return S.kv.list(path + '/');
  };
  /** 書き込む。同じ場所へは1つずつ、続けて来たぶんはまとめる。full=丸ごと入れかえ */
  S.save = (path, patch, full = false) => {
    S.onSave?.(path);
    const e = q.get(path) || { run: null, next: null };
    q.set(path, e);
    e.next = full || !e.next ? { d: { ...patch }, full: full || !!e.next?.full } : { d: { ...e.next.d, ...patch }, full: e.next.full };
    return (e.run ||= pump(path, e));
  };
  const pump = async (path, e) => {
    busy++;
    tell();
    try {
      while (e.next) {
        const { d, full } = e.next;
        e.next = null;
        for (let t = 0; ; t++) {
          try {
            if (!db) {
              const o = full ? {} : (await S.kv.get(path)) || {};
              await S.kv.set(path, { ...o, ...d });
              ping(path);
            } else {
              const r = db.doc(path);
              if (full || !known.has(path)) await r.set(d);
              else await r.update(d);
              known.add(path);
            }
            bad = false;
            break;
          } catch (x) {
            if (x?.code === 'invalid_argument' && known.has(path) && t < 2) {
              known.delete(path);
              continue;
            }
            if ((x?.code === 'unavailable' || x?.code === 'resource_exhausted') && t < 3) {
              await new Promise(r => setTimeout(r, 700 * (t + 1) + Math.random() * 500));
              continue;
            }
            bad = true;
            throw x;
          }
        }
      }
    } finally {
      e.run = null;
      busy--;
      tell();
    }
  };
  S.del = async path => {
    S.onSave?.(path);
    if (db) {
      await db.doc(path).delete();
      known.delete(path);
    } else {
      await S.kv.del(path);
      ping(path);
    }
  };
  /* ---- 大きいデータを小さくたたむ ---- */
  S.zip = o => {
    const b = fflate.gzipSync(new TextEncoder().encode(JSON.stringify(o)), { level: 9 });
    let s = '';
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    return btoa(s);
  };
  S.unzip = t => {
    const s = atob(t),
      b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return JSON.parse(new TextDecoder().decode(fflate.gunzipSync(b)));
  };
  /* ---- この端末だけの好み ---- */
  S.pref = (k, v) => {
    try {
      if (v === undefined) return JSON.parse(localStorage.getItem('fude.' + k));
      localStorage.setItem('fude.' + k, JSON.stringify(v));
    } catch {
      return null;
    }
  };
  return S;
})();
