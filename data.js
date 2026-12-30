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
    // Month-end is one shared item and price list; only admins can change it.
    async monthItems() { return ok(await sb.from('ps_month_items').select('*').eq('active', true).order('sort').order('id')); },
    async saveMonthItem(id, ch) { const d = ok(await (id ? sb.from('ps_month_items').update(ch).eq('id', id) : sb.from('ps_month_items').insert(ch)).select()); if (!d.length) throw new Error('Only an admin can change the price list.'); return d[0]; },
    async priceLog() { return ok(await sb.from('ps_price_log').select('*, who:people(name), item:ps_month_items(name)').order('changed_at', { ascending: false }).limit(40)); },
    async count(store, kind, on) { return ok(await sb.from('ps_counts').select(`*, lines:${kind === 'daily' ? 'ps_count_lines(*)' : 'ps_month_lines(*, item:ps_month_items(*))'}`).eq('store', store).eq('kind', kind).eq('count_on', on).maybeSingle()); },
    async startCount(store, kind, on) { ok(await sb.from('ps_counts').upsert({ store, kind, count_on: on }, { onConflict: 'store,kind,count_on', ignoreDuplicates: true })); return this.count(store, kind, on); },
    async saveLines(kind, id, rows) { const [t, f] = kind === 'daily' ? ['ps_count_lines', 'store_item_id'] : ['ps_month_lines', 'item_id']; ok(await sb.from(t).upsert(rows.map(r => ({ count_id: id, [f]: r.id, ...(kind === 'daily' ? { on_hand: r.on_hand } : { cases: r.cases, loose: r.loose }) })), { onConflict: 'count_id,' + f })); },
    async saveCount(id, ch) { ok(await sb.from('ps_counts').update(ch).eq('id', id)); },
    async history(store) { return ok(await sb.from('ps_counts').select('*, lines:ps_month_lines(value)').eq('store', store).order('count_on', { ascending: false }).limit(60)); },
    async parLog(store) { return ok(await sb.from('ps_par_log').select('*, who:people(name), si:ps_store_items(kind,item:ps_items(name))').eq('store', store).order('changed_at', { ascending: false }).limit(40)); },
    async overview(today, monthEnd) {
      const [si, c] = await Promise.all([sb.from('ps_store_items').select('store').eq('kind', 'daily').eq('active', true), sb.from('ps_counts').select('store,kind,count_on,status,counted_by,lines:ps_month_lines(value)').in('count_on', [today, monthEnd])]);
      return { items: ok(si), counts: ok(c) };
    }
  };
}

function demoData() {
  const KEY = 'gw-pars-demo-4';
  const seed = () => {
    const names = { Sauces: 'Ranch,Spicy Mustard,Yellow Mustard,Honey Mustard,Mayo,Hot Honey,Chipotle Mayo,Spicy Ranch,Sweet Tang,G\'s Sweet Sauce,H\'s Buffalo Sauce,Horseradish Aioli,Balsamic Vinaigrette,Sub Sauce,Oil,Vinegar,Caesar', Veggies: 'Lettuce,Lettuce Wraps,Tomato,Onion,Pickles,Banana Peppers,Hot Peppers,Sweet Peppers,Black Olives,Cucumbers,Spinach', Meats: 'Roast Beef,Turkey,Cap,Salami,Pepperoni,Ham,Buffalo Chicken,Bacon,Grilled Chicken,Tuna,Buffalo Chicken Salad', Cheese: 'Provolone,Swiss', Breakfast: 'Avocado,Cream Cheese,Croissants,Eggs,Sausage,Plain Bagels,Everything Bagels' };
    let id = 0; const items = [];
    for (const s in names) for (const n of names[s].split(',')) items.push({ id: ++id, name: n, section: s, store: null, sort: id * 10 });
    const si = [], add = (n, kind, unit, pars, price) => { const it = items.find(i => i.name === n); si.push({ id: si.length + 1, store: 'Kenwood', item_id: it.id, kind, unit, pars, price: price ?? null, sort: it.sort, active: true }); };
    const w = (a, b) => [a, a, a, a, b, b, b];
    [['Ranch', 'bottle', w(1, 1)], ['Mayo', 'jug', w(5, 6)], ['Hot Honey', 'bottle', w(4, 4)], ['Lettuce', 'pan', w(6, 8)], ['Tomato', 'pan', w(2, 3)], ['Turkey', 'whole', w(3, 4)], ['Ham', 'whole', w(3, 4)], ['Provolone', 'sleeve', w(33, 33)]].forEach(([n, u, p]) => add(n, 'daily', u, p));
    const month = [['Meat & cheese', 'Turkey', 'lb', 5, 'Full cases', 'pounds', 16, 16], ['Meat & cheese', 'Provolone', 'lb', 4, 'Full cases', '1.5 lb packs', 8, 12], ['Sauces & pantry', 'Mayo, gallons', 'case', 60, 'Full cases', '1-gallon jugs', 4, null, 'Old Brand #2001'], ['Drinks', 'Bottled water', 'case', 12, 'Full cases', '20 oz bottles', 24], ['Drinks', 'Cola syrup box', 'case', 100, '5-gallon syrup boxes']].map(([section, name, unit, price, full_label, loose_label = null, loose_per_case = null, case_lb = null, also], k) => ({ id: k + 1, section, name, unit, price, full_label, loose_label, loose_per_case, case_lb, also, price_on: '2026-10-29', brand: 'Sample', code: String(1001 + k), sort: k * 10, active: true }));
    return { items, si, month, plog: [], counts: [], lines: [], log: [] };
  };
  let db; try { db = JSON.parse(localStorage.getItem(KEY)) || seed(); } catch { db = seed(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {} };
  const nid = a => a.reduce((m, x) => Math.max(m, x.id), 0) + 1, copy = x => JSON.parse(JSON.stringify(x));
  const withLines = c => c && copy({ ...c, lines: db.lines.filter(l => l.count_id === c.id).map(l => ({ ...l, item: db.month.find(i => i.id === l.item_id), value: Math.round(((l.cases || 0) * (l.case_price || 0) + (l.loose || 0) * (l.loose_price || 0)) * 100) / 100 })) });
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
    async monthItems() { return copy(db.month.filter(i => i.active).sort((a, b) => a.sort - b.sort || a.id - b.id)); },
    async saveMonthItem(id, ch) {
      let x = db.month.find(i => i.id === id); if (!x) db.month.push(x = { id: nid(db.month), sort: 9000, active: true });
      else if (['price', 'unit'].some(k => k in ch && ch[k] !== x[k])) db.plog.unshift({ item: { name: x.name }, old_price: x.price, new_price: ch.price ?? x.price, old_unit: x.unit, new_unit: ch.unit ?? x.unit, changed_at: new Date().toISOString(), who: { name: 'Sample' } });
      if (!id || ('price' in ch && ch.price !== x.price) || ('unit' in ch && ch.unit !== x.unit)) x.price_on = today();
      Object.assign(x, ch); save(); return copy(x);
    },
    async priceLog() { return copy(db.plog.slice(0, 40)); },
    async saveLines(kind, id, rows) {
      const c = db.counts.find(x => x.id === id), f = kind === 'daily' ? 'store_item_id' : 'item_id'; if (c.status === 'submitted') throw new Error('This count was already submitted.');
      for (const r of rows) {
        const i = (kind === 'daily' ? db.si : db.month).find(x => x.id === r.id), old = db.lines.find(x => x.count_id === id && x[f] === r.id), par = kind === 'daily' && i.pars ? i.pars[isoDow(c.count_on)] : null;
        db.lines = db.lines.filter(x => x !== old);
        if (kind === 'daily') db.lines.push({ count_id: id, [f]: r.id, on_hand: r.on_hand, par, unit: i.unit, to_prep: par != null && r.on_hand != null ? r3(Math.max(par - r.on_hand, 0)) : null });
        else { const o = old && (old.cases != null || old.loose != null) ? old : { ...i, case_price: casePrice(i), loose_price: loosePrice(i) }; db.lines.push({ count_id: id, [f]: r.id, cases: r.cases, loose: r.loose, case_price: o.case_price, loose_price: o.loose_price, full_label: o.full_label, loose_label: o.loose_label, loose_per_case: o.loose_per_case }); }
      } save();
    },
    async saveCount(id, ch) { const c = db.counts.find(x => x.id === id); Object.assign(c, ch); c.submitted_at = c.status === 'submitted' ? c.submitted_at || new Date().toISOString() : null; save(); },
    async history(store) { return db.counts.filter(c => c.store === store).sort((a, b) => b.count_on.localeCompare(a.count_on)).map(withLines); },
    async parLog(store) { return copy(db.log.filter(l => l.store === store).slice(0, 40)); },
    async overview() { return { items: copy(db.si.filter(i => i.active && i.kind === 'daily')), counts: db.counts.map(withLines) }; }
  };
}
const api = DEMO ? demoData() : liveData();
