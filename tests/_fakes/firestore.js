/* A small in-memory Firestore: just the calls this site uses. Shared by the
   function tests and by the click-through preview, so both run the real code. */
(function (root, f) { if (typeof module === 'object' && module.exports) module.exports = f(); else root.makeFirestore = f(); })(this, function () {
  const OP = '__op', isOp = v => v && typeof v === 'object' && v[OP], isMap = v => v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date);
  const clone = v => Array.isArray(v) ? v.map(clone) : isMap(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) : v;
  const FieldValue = {
    increment: n => ({ [OP]: 'inc', n }), delete: () => ({ [OP]: 'del' }), serverTimestamp: () => ({ [OP]: 'now' }),
    arrayUnion: (...a) => ({ [OP]: 'add', a }), arrayRemove: (...a) => ({ [OP]: 'rem', a })
  };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function apply(old, v) {
    if (v[OP] === 'inc') return (Number(old) || 0) + v.n;
    if (v[OP] === 'now') return Date.now();
    const list = Array.isArray(old) ? old : [];
    if (v[OP] === 'add') return list.concat(v.a.filter(x => !list.some(y => same(x, y))).map(clone));
    return list.filter(x => !v.a.some(y => same(x, y)));
  }
  function merge(into, from) {
    for (const k of Object.keys(from)) {
      const v = from[k];
      if (v === undefined) throw new Error('Firestore rejects undefined: ' + k);
      if (isOp(v)) { if (v[OP] === 'del') delete into[k]; else into[k] = apply(into[k], v); }
      else if (isMap(v)) into[k] = merge(isMap(into[k]) ? into[k] : {}, v);
      else into[k] = clone(v);
    }
    return into;
  }
  const TEST = { '==': (a, b) => a === b, 'in': (a, b) => b.includes(a), 'array-contains': (a, b) => Array.isArray(a) && a.includes(b), '>': (a, b) => a > b, '<': (a, b) => a < b, '>=': (a, b) => a >= b, '<=': (a, b) => a <= b };
  let n = 0;
  return Object.assign(function makeFirestore(store, opt = {}) {
    const saved = () => opt.onWrite && opt.onWrite();
    const newId = () => 'x' + Date.now().toString(36) + (++n).toString(36) + Math.random().toString(36).slice(2, 6);
    const snap = ref => { const d = (store[ref._col] || {})[ref.id]; return { id: ref.id, ref, exists: !!d, data: () => d ? clone(d) : undefined, get: k => d && clone(d[k]) }; };
    const docRef = (col, id) => {
      if (!id) throw new Error('empty document id');
      const ref = {
        _col: col, id: String(id), path: col + '/' + id,
        async get() { return snap(ref); },
        async set(v, o) { const c = store[col] = store[col] || {}; c[ref.id] = merge(o && o.merge && c[ref.id] ? c[ref.id] : {}, v); saved(); },
        async update(v) { if (!(store[col] || {})[ref.id]) throw new Error('No document to update'); return ref.set(v, { merge: true }); },
        async delete() { if (store[col]) delete store[col][ref.id]; saved(); },
        collection: name => query(col + '/' + ref.id + '/' + name)
      };
      return ref;
    };
    const query = (col, wh = [], lim = Infinity, sel = null) => ({
      where: (f, op, v) => query(col, wh.concat([[f, op, v]]), lim, sel), limit: x => query(col, wh, x, sel), orderBy: () => query(col, wh, lim, sel), select: (...f) => query(col, wh, lim, f),
      doc: id => docRef(col, id === undefined ? newId() : id),
      async add(v) { const r = docRef(col, newId()); await r.set(v); return r; },
      count: () => ({ get: async () => ({ data: () => ({ count: opt.count ? opt.count(col, store) : Object.keys(store[col] || {}).length }) }) }),
      async get() {
        const docs = Object.keys(store[col] || {}).map(id => snap(docRef(col, id))).filter(d => { const x = d.data(); return wh.every(([f, op, v]) => TEST[op](f.split('.').reduce((o, k) => o == null ? o : o[k], x), v)); }).slice(0, lim)
          .map(d => sel ? { ...d, data: () => { const x = d.data(); return Object.fromEntries(sel.filter(k => k in x).map(k => [k, x[k]])); } } : d);
        return { docs, size: docs.length, empty: !docs.length, forEach: fn => docs.forEach(fn) };
      }
    });
    return {
      collection: name => query(name), doc: path => { const i = path.lastIndexOf('/'); return docRef(path.slice(0, i), path.slice(i + 1)); },
      batch() { const ops = []; const b = { set: (r, v, o) => (ops.push(() => r.set(v, o)), b), update: (r, v) => (ops.push(() => r.update(v)), b), delete: r => (ops.push(() => r.delete()), b), commit: async () => { for (const f of ops) await f(); } }; return b; },
      async runTransaction(fn) { const ops = [], out = await fn({ get: r => r.get(), set: (r, v, o) => ops.push(() => r.set(v, o)), update: (r, v) => ops.push(() => r.update(v)), delete: r => ops.push(() => r.delete()) }); for (const f of ops) await f(); return out; }
    };
  }, { FieldValue });
});
