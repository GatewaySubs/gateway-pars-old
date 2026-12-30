// Where the app reads and saves. ?demo=1 = a sample kept in this browser only; otherwise the real database.
const STORES = ['Kenwood', '4th St', 'Pasadena', 'DT Tampa', 'Channelside', 'Ellenton'];
const DEMO = new URLSearchParams(location.search).has('demo');
const isoDow = d => (new Date(d + 'T12:00:00').getDay() + 6) % 7; // 0 = Monday
const r3 = n => Math.round(n * 1000) / 1000;

function liveData() {
  const sb = window.supabase.createClient(GW_CONFIG.SUPABASE_URL, GW_CONFIG.SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  return {
    async user() {
      const { data: { session } } = await sb.auth.getSession(); if (!session) return null;
      const id = ok(await sb.rpc('me')); if (!id) return { blocked: true, name: session.user.email };
      const [p, dev] = await Promise.all([sb.from('people').select('id,name,role,stores').eq('id', id).single(), sb.from('ps_devices').select('person_id').eq('person_id', id)]);
      const me = ok(p), admin = me.role === 'admin';
      return { name: me.name, admin, stores: admin ? STORES : STORES.filter(s => (me.stores || []).includes(s)), device: ok(dev).length > 0 && !admin };
    },
    async signIn(email, password) { ok(await sb.auth.signInWithPassword({ email, password })); },
    async signOut() { await sb.auth.signOut(); },
    async items(store) { return ok(await sb.from('ps_items').select('*').eq('active', true).order('sort').order('id')).filter(i => !i.store || i.store === store); },
    async storeItems(store) { return ok(await sb.from('ps_store_items').select('*, item:ps_items(name,section,sort)').eq('store', store).order('sort').order('id')); },
    async addItem(store, name, section) { return ok(await sb.from('ps_items').insert({ store, name, section, sort: 900 }).select().single()); },
    async saveStoreItems(rows) { return ok(await sb.from('ps_store_items').upsert(rows, { onConflict: 'store,kind,item_id' }).select()); },
    async count(store, kind, on) { return ok(await sb.from('ps_counts').select('*, lines:ps_count_lines(*)').eq('store', store).eq('kind', kind).eq('count_on', on).maybeSingle()); },
    async startCount(store, kind, on) { ok(await sb.from('ps_counts').upsert({ store, kind, count_on: on }, { onConflict: 'store,kind,count_on', ignoreDuplicates: true })); return this.count(store, kind, on); },
    async saveLines(rows) { ok(await sb.from('ps_count_lines').upsert(rows, { onConflict: 'count_id,store_item_id' })); },
    async saveCount(id, ch) { ok(await sb.from('ps_counts').update(ch).eq('id', id)); },
    async history(store) { return ok(await sb.from('ps_counts').select('*, lines:ps_count_lines(on_hand,price)').eq('store', store).order('count_on', { ascending: false }).limit(60)); },
    async parLog(store) { return ok(await sb.from('ps_par_log').select('*, who:people(name), si:ps_store_items(kind,item:ps_items(name))').eq('store', store).order('changed_at', { ascending: false }).limit(40)); },
    async overview(today, monthEnd) {
      const [si, c] = await Promise.all([sb.from('ps_store_items').select('store,kind').eq('active', true), sb.from('ps_counts').select('store,kind,count_on,status,counted_by').in('count_on', [today, monthEnd])]);
      return { items: ok(si), counts: ok(c) };
    }
  };
}

function demoData() {
  const KEY = 'gw-pars-demo-1';
  const seed = () => {
    const names = { Sauces: 'Ranch,Spicy Mustard,Yellow Mustard,Honey Mustard,Mayo,Hot Honey,Chipotle Mayo,Spicy Ranch,Sweet Tang,G\'s Sweet Sauce,H\'s Buffalo Sauce,Horseradish Aioli,Balsamic Vinaigrette,Sub Sauce,Oil,Vinegar,Caesar', Veggies: 'Lettuce,Lettuce Wraps,Tomato,Onion,Pickles,Banana Peppers,Hot Peppers,Sweet Peppers,Black Olives,Cucumbers,Spinach', Meats: 'Roast Beef,Turkey,Cap,Salami,Pepperoni,Ham,Buffalo Chicken,Bacon,Grilled Chicken,Tuna,Buffalo Chicken Salad', Cheese: 'Provolone,Swiss', Breakfast: 'Avocado,Cream Cheese,Croissants,Eggs,Sausage,Plain Bagels,Everything Bagels' };
    let id = 0; const items = [];
    for (const s in names) for (const n of names[s].split(',')) items.push({ id: ++id, name: n, section: s, store: null, sort: id * 10 });
    const si = [], add = (n, kind, unit, pars, price) => { const it = items.find(i => i.name === n); si.push({ id: si.length + 1, store: 'Kenwood', item_id: it.id, kind, unit, pars, price: price ?? null, sort: it.sort, active: true }); };
    const w = (a, b) => [a, a, a, a, b, b, b];
    [['Ranch', 'bottle', w(1, 1)], ['Mayo', 'jug', w(5, 6)], ['Hot Honey', 'bottle', w(4, 4)], ['Lettuce', 'pan', w(6, 8)], ['Tomato', 'pan', w(2, 3)], ['Turkey', 'whole', w(3, 4)], ['Ham', 'whole', w(3, 4)], ['Provolone', 'sleeve', w(33, 33)]].forEach(([n, u, p]) => add(n, 'daily', u, p));
    [['Mayo', 'jug', 10], ['Turkey', 'whole', 20], ['Provolone', 'sleeve', 5]].forEach(([n, u, p]) => add(n, 'month_end', u, null, p));
    return { items, si, counts: [], lines: [], log: [] };
  };
  let db; try { db = JSON.parse(localStorage.getItem(KEY)) || seed(); } catch { db = seed(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {} };
  const nid = a => a.reduce((m, x) => Math.max(m, x.id), 0) + 1, copy = x => JSON.parse(JSON.stringify(x));
  const withLines = c => c && copy({ ...c, lines: db.lines.filter(l => l.count_id === c.id) });
  return {
    async user() { return { name: 'Sample', admin: true, stores: STORES, device: false }; },
    async signOut() {}, reset() { db = seed(); save(); },
    async items(store) { return copy(db.items.filter(i => !i.store || i.store === store)); },
    async storeItems(store) { return copy(db.si.filter(i => i.store === store).sort((a, b) => a.sort - b.sort || a.id - b.id).map(i => ({ ...i, item: db.items.find(x => x.id === i.item_id) }))); },
    async addItem(store, name, section) { const i = { id: nid(db.items), store, name, section, sort: 900 }; db.items.push(i); save(); return copy(i); },
    async saveStoreItems(rows) {
      return rows.map(r => {
        let x = db.si.find(i => i.store === r.store && i.kind === r.kind && i.item_id === r.item_id); const old = x ? copy(x) : {};
        if (x) Object.assign(x, r); else { x = { id: nid(db.si), unit: null, pars: null, price: null, sort: 500, active: true, ...r }; db.si.push(x); }
        if (!old.id || old.unit !== x.unit || JSON.stringify(old.pars) !== JSON.stringify(x.pars)) db.log.unshift({ store: x.store, old_unit: old.unit, new_unit: x.unit, old_pars: old.pars, new_pars: x.pars, changed_at: new Date().toISOString(), who: { name: 'Sample' }, si: { kind: x.kind, item: { name: db.items.find(i => i.id === x.item_id).name } } });
        save(); return copy(x);
      });
    },
    async count(store, kind, on) { return withLines(db.counts.find(c => c.store === store && c.kind === kind && c.count_on === on)) || null; },
    async startCount(store, kind, on) { if (!db.counts.some(c => c.store === store && c.kind === kind && c.count_on === on)) { db.counts.push({ id: nid(db.counts), store, kind, count_on: on, status: 'open', counted_by: null }); save(); } return this.count(store, kind, on); },
    async saveLines(rows) {
      for (const r of rows) {
        const c = db.counts.find(x => x.id === r.count_id), i = db.si.find(x => x.id === r.store_item_id);
        if (c.status === 'submitted') throw new Error('This count was already submitted.');
        const par = c.kind === 'daily' && i.pars ? i.pars[isoDow(c.count_on)] : null, l = { ...r, par, unit: i.unit, price: i.price, to_prep: par != null && r.on_hand != null ? r3(Math.max(par - r.on_hand, 0)) : null };
        db.lines = db.lines.filter(x => !(x.count_id === r.count_id && x.store_item_id === r.store_item_id)); db.lines.push(l);
      } save();
    },
    async saveCount(id, ch) { const c = db.counts.find(x => x.id === id); Object.assign(c, ch); c.submitted_at = c.status === 'submitted' ? c.submitted_at || new Date().toISOString() : null; save(); },
    async history(store) { return db.counts.filter(c => c.store === store).sort((a, b) => b.count_on.localeCompare(a.count_on)).map(withLines); },
    async parLog(store) { return copy(db.log.filter(l => l.store === store).slice(0, 40)); },
    async overview() { return { items: copy(db.si.filter(i => i.active)), counts: copy(db.counts) }; }
  };
}
const api = DEMO ? demoData() : liveData();
