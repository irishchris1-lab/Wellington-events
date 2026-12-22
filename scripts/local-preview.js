// Only loaded by --preview. No network, Google identity, uploads or production credentials.
// This deliberately implements only the compatibility calls the two pages use.
const firebase = (() => {
  if (!EDITION.preview || !['localhost','127.0.0.1','[::1]'].includes(location.hostname)) {
    throw new Error('Local previews must run on loopback');
  }
  const key = 'guide-preview:' + EDITION.id;
  const read = () => JSON.parse(localStorage.getItem(key) || '{}');
  const listeners = new Set();
  function refresh() { for (const fn of listeners) fn(); }
  window.addEventListener('storage', e => { if (e.key === key) refresh(); });
  function subscribe(get, fn) {
    const notify = () => fn(get());
    listeners.add(notify);
    queueMicrotask(notify);
    return () => listeners.delete(notify);
  }
  function collection(path) {
    const list = () => read()[path] || {};
    const snapshot = id => {
      const data = list()[id];
      return { id, exists: !!data, data: () => data };
    };
    function doc(id = crypto.randomUUID()) {
      if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error('Invalid preview key');
      async function set(data, options = {}) {
        const state = read();
        const bucket = state[path] ||= {};
        const old = bucket[id] || {};
        if (data === null) delete bucket[id];
        else {
          const next = options.merge ? {...old, ...data} : data;
          if (data.weeklyPicks) next.weeklyPicks = {...old.weeklyPicks,...data.weeklyPicks};
          if (data.keys?.union) next.keys = [...new Set([...(old.keys || []), data.keys.union])];
          bucket[id] = next;
        }
        localStorage.setItem(key, JSON.stringify(state));
        refresh();
      }
      return {id, set, get: async () => snapshot(id), delete: () => set(null),
        update: data => set(data,{merge:true}), onSnapshot: fn => subscribe(() => snapshot(id),fn)};
    }
    function query(filter = () => true) {
      const get = () => ({docs:Object.keys(list()).map(snapshot).filter(d => filter(d.data()))});
      return {get:async () => get(), onSnapshot:fn => subscribe(get,fn)};
    }
    return {...query(),doc,where:(field,op,value) => query(data => data[field] === value),
      add:async data => { const ref = doc(); await ref.set(data); return ref; }};
  }
  const firestore = () => ({collection,runTransaction:fn => fn({
    get:ref => ref.get(),set:(ref,data,options) => ref.set(data,options)
  })});
  firestore.FieldValue = {serverTimestamp:Date.now, arrayUnion:union => ({union})};
  const auth = () => ({onAuthStateChanged:fn => queueMicrotask(() => fn({email:'local@example.invalid'}))});
  return {initializeApp(){},auth,firestore,storage:()=>({ref(){throw new Error('Uploads are off in local preview. Use an image URL.');}})};
})();
