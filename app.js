const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], SECTIONS = ['Sauces', 'Veggies', 'Meats', 'Cheese', 'Breakfast', 'Bread', 'Drinks & chips', 'Supplies', 'Other'];
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
const nice = d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const money = n => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const lastDay = ym => { const [y, m] = ym.split('-').map(Number); return `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`; };
const addMonths = (ym, k) => { const [y, m] = ym.split('-').map(Number), d = new Date(y, m - 1 + k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
// The first 5 days of a month, people are usually still counting for the month before.
const defaultMonth = () => { const t = today(); return +t.slice(8) <= 5 ? addMonths(t.slice(0, 7), -1) : t.slice(0, 7); };
// "2", "2.5", "1/2", "1 1/2". Blank = null, anything else = NaN.
const num = s => { s = String(s ?? '').trim().replace(/^\$/, '').replace(/,(?=\d{3}\b)/g, ''); if (!s) return null; const m = s.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/); if (m) return +m[3] ? r3((+m[1] || 0) + m[2] / m[3]) : NaN; return /^(\d+\.?\d*|\.\d+)$/.test(s) ? r3(+s) : NaN; };
const say = t => { $('#live').textContent = t; };

const S = { user: null, store: null, tab: 'count', date: today(), month: defaultMonth(), kind: 'daily', panel: null, flash: '', daily: {} };
const canEdit = () => S.user && !S.user.device;
const TABS = () => [['count', 'Daily count'], ['month', 'Month-end'], ...(canEdit() ? [['setup', 'Items & pars']] : []), ['history', 'History'], ...(S.user.admin ? [['all', 'All stores'], ['prices', 'Month-end prices']] : [])];

async function boot() {
  try {
    S.user = await api.user();
    if (!S.user) return login();
    if (S.user.blocked || !S.user.stores.length) return $('#app').innerHTML = `<main><div class="card pad"><h1>Almost there</h1><p>This login isn't set up for a store yet. Ask Hudi to add your store.</p><button class="btn" data-act="out">Sign out</button></div></main>`;
    const st = new URLSearchParams(location.hash.slice(1));
    S.store = S.user.stores.includes(st.get('store')) ? st.get('store') : S.user.stores[0];
    if (TABS().some(t => t[0] === st.get('tab'))) S.tab = st.get('tab');
    render();
  } catch (e) { fail(e); }
}
const fail = e => { $('#app').innerHTML = `<main><div class="msg">Couldn't load. Check the wifi and try again.<br><small>${esc(e.message)}</small></div><button class="btn" onclick="location.reload()">Try again</button></main>`; };
function login(err = '') {
  $('#app').innerHTML = `<main class="login"><div class="card pad"><h1>Gateway Pars</h1><p class="muted">Use your Gateway workflow login.</p>${err ? `<div class="msg" role="alert">${esc(err)}</div>` : ''}<form id="login"><label class="fld">Email<input name="email" type="email" autocomplete="username" required></label><label class="fld">Password<input name="password" type="password" autocomplete="current-password" required></label><button class="btn pri" style="width:100%">Sign in</button></form></div></main>`;
}
let seq = 0;
async function render() {
  const my = ++seq; history.replaceState(null, '', `#store=${encodeURIComponent(S.store)}&tab=${S.tab}`);
  let body; try { body = await VIEWS[S.tab](); } catch (e) { if (my === seq) fail(e); return; }
  if (my !== seq) return;
  $('#app').innerHTML = `${DEMO ? '<div class="demo">Sample version. Made-up numbers, saved only in this browser. <button data-act="reset">Start over</button></div>' : ''}
  <header><b>Gateway Pars</b>${S.user.stores.length > 1 ? `<select id="store" aria-label="Store">${S.user.stores.map(s => `<option${s === S.store ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select>` : `<span>${esc(S.store)}</span>`}${DEMO ? '' : '<button data-act="out">Sign out</button>'}</header>
  <nav>${TABS().map(([k, l]) => `<button data-tab="${k}"${k === S.tab ? ' aria-current="page"' : ''}>${l}</button>`).join('')}</nav><main>${S.flash ? `<div class="msg ok">${esc(S.flash)}</div>` : ''}${body}</main>`;
  if (S.flash) say(S.flash); S.flash = '';
}
const grouped = (rows, sec) => { const g = new Map(); for (const r of rows) { const s = sec(r); g.has(s) || g.set(s, []); g.get(s).push(r); } return [...g].sort((a, b) => (SECTIONS.indexOf(a[0]) + 99) % 99 - (SECTIONS.indexOf(b[0]) + 99) % 99); };

const FIND = '<input id="find" type="search" placeholder="Find an item" aria-label="Find an item" autocomplete="off" style="width:100%;margin:0 0 14px">';
const finder = i => ` data-find="${esc([i.name, i.supplier_name, i.brand, i.code, i.also].join(' ').toLowerCase())}"`;
const about = i => `${i.unit === 'lb' ? '<span class="tag warn">pounds</span>' : 'cases'} · ${esc([i.brand, i.pack, i.code && '#' + i.code].filter(Boolean).join(' · '))}${i.also ? `<br>Count here too: ${esc(i.also)}` : ''}`;
const asOf = d => d ? 'Price from ' + new Date(d + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
async function countView(kind) {
  const on = kind === 'daily' ? S.date : lastDay(S.month), daily = kind === 'daily';
  const [c, all] = await Promise.all([api.count(S.store, kind, on), daily ? api.storeItems(S.store) : api.monthItems()]);
  const done = c?.status === 'submitted', line = Object.fromEntries((c?.lines || []).map(l => [daily ? l.store_item_id : l.item_id, l]));
  let rows;
  if (daily) { const mine = all.filter(i => i.kind === kind); rows = (done ? mine.filter(i => line[i.id]) : mine.filter(i => i.active)).map(i => ({ ...i, name: i.item.name, section: i.item.section, on_hand: line[i.id]?.on_hand ?? null, unit: done ? line[i.id].unit : i.unit, par: done ? line[i.id].par : i.pars?.[isoDow(on)] ?? null })); }
  else {
    // Something counted keeps the unit and price it was counted at, even if the list changes later.
    const counted = (c?.lines || []).filter(l => l.on_hand != null).map(l => ({ ...l.item, on_hand: l.on_hand, unit: l.unit, price: l.price })), have = new Set(counted.map(i => i.id));
    rows = [...counted, ...(done ? [] : all.filter(i => !have.has(i.id)).map(i => ({ ...i, on_hand: null })))].sort((x, y) => x.sort - y.sort || x.id - y.id);
  }
  S.cur = { kind, on, id: c?.id, rows, done, name: c?.counted_by || '', warn: false };
  const cur = addMonths(today().slice(0, 7), 0);
  const when = daily ? `<label>Day<input type="date" id="date" value="${on}"></label>` : `<label>Month<select id="month">${[...new Set([S.month, ...Array.from({ length: 12 }, (_, k) => addMonths(cur, -k))])].sort().reverse().map(m => `<option value="${m}"${m === S.month ? ' selected' : ''}>${new Date(m + '-15T12:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</option>`).join('')}</select></label>`;
  const top = `<h1>${daily ? 'Daily count' : 'Month-end count'}</h1><p class="muted">${esc(S.store)} · ${daily ? nice(on) + '. Enter what you have on hand and the app works out what to prep.' : 'Count cases, and use pounds for anything marked “pounds”. Part of a case is fine, like 0.5. Leave it blank if you don’t have it. The app adds up what it’s worth.'}</p><div class="bar">${when}${done ? '<span class="tag ok">Submitted</span>' : ''}</div>`;
  if (!rows.length) return top + `<div class="card pad"><h2>${daily ? `${esc(S.store)} has no daily items yet` : 'Nothing to show'}</h2>${daily ? `<p class="muted">${canEdit() ? 'Add the items you count, in the units you use.' : 'Ask your manager to add the items this store counts.'}</p>${canEdit() ? '<button class="btn pri" data-act="goSetup">Set up items</button>' : ''}` : '<p class="muted">No items were counted for this month.</p>'}</div>`;
  const hd = daily ? '<span>Item</span><span class="n">Par</span><span class="c">On hand</span><span class="n">Prep</span>' : '<span>Item</span><span class="n">Price</span><span class="c">Count</span><span class="n">Value</span>';
  return top + (daily ? '' : FIND) + grouped(rows, r => r.section).map(([s, rs]) => `<section class="card"><h2>${esc(s)}</h2><div class="row cnt hd ${daily ? '' : 'me'}">${hd}</div>${rs.map(r => `<div class="row cnt ${daily ? '' : 'me'}"${daily ? '' : finder(r)}><span><b>${esc(r.name)}</b><small>${daily ? esc(r.unit || 'no unit set') : about(r)}</small></span><span class="n">${daily ? r.par ?? '–' : r.price == null ? '–' : money(+r.price)}</span><input inputmode="decimal" autocomplete="off" data-line="${r.id}" aria-label="${esc(r.name)} ${daily ? 'on hand' : r.unit === 'lb' ? 'pounds' : 'cases'}" value="${r.on_hand ?? ''}"${done ? ' disabled' : ''}><span class="n prep" data-out="${r.id}"></span></div>`).join('')}</section>`).join('') +
    `<div class="foot"><span class="grow" id="sum"></span>${done ? `<span>Counted by ${esc(c.counted_by)}</span>${canEdit() ? '<button class="btn" data-act="reopen">Reopen</button>' : ''}` : `<input id="who" placeholder="Your name" aria-label="Who counted" autocomplete="off" value="${esc(S.cur.name)}"><button class="btn pri" data-act="submit">Submit</button>`}</div>`;
}
function totals() {
  const c = S.cur; if (!c || !$('#sum')) return; let sum = 0, prep = 0, left = 0;
  for (const r of c.rows) {
    const o = $(`[data-out="${r.id}"]`); let v = null; if (r.on_hand == null) left++;
    else if (c.kind === 'daily') { if (r.par != null) { v = r3(Math.max(r.par - r.on_hand, 0)); if (v) prep++; } } else if (r.price != null) { v = r3(r.on_hand * r.price); sum += v; }
    o.textContent = v == null ? '' : c.kind === 'daily' ? v : money(v); o.classList.toggle('go', c.kind === 'daily' && v > 0);
  }
  $('#sum').innerHTML = `<b>${c.kind === 'daily' ? `${prep} item${prep === 1 ? '' : 's'} to prep` : money(sum)}</b> <small id="state">${c.done && c.kind !== 'daily' ? `${c.rows.length} items` : left ? `${left} ${c.kind === 'daily' ? 'not counted' : 'blank'}` : 'All counted'}</small>`;
}
let queue = Promise.resolve();
const serial = f => (queue = queue.catch(() => {}).then(f));
const saveLine = (c, r, el) => serial(async () => {
  try {
    if (!c.id) { const x = await api.startCount(S.store, c.kind, c.on); c.id = x.id; }
    await api.saveLines(c.kind, c.id, [r]); r.failed = false; el.classList.remove('err');
  } catch (e) { r.failed = true; el.classList.add('err'); const s = $('#state'); if (s) s.textContent = 'Not saved. Check the wifi, then press Submit to try again.'; say('Not saved'); }
});
async function submit(btn) {
  const c = S.cur, name = $('#who').value.trim(), left = c.rows.filter(r => r.on_hand == null).length;
  if ($('.row input.err') && !c.rows.some(r => r.failed)) { $('#state').textContent = 'Fix the red box first. Use numbers like 2, 1.5 or 1/2.'; return $('.row input.err').focus(); }
  if (left === c.rows.length) return $('#state').textContent = 'Nothing counted yet.';
  if (!name) { $('#state').textContent = 'Add your name first.'; return $('#who').focus(); }
  if (left && !c.warn) { c.warn = true; btn.textContent = 'Submit anyway'; return $('#state').textContent = `${left} item${left === 1 ? ' is' : 's are'} still blank.${c.kind === 'daily' ? '' : ' Blank counts as none.'}`; }
  btn.disabled = true;
  await serial(async () => {
    try {
      if (!c.id) c.id = (await api.startCount(S.store, c.kind, c.on)).id;
      await api.saveLines(c.kind, c.id, c.rows);
      await api.saveCount(c.id, { counted_by: name, status: 'submitted' }); S.flash = 'Count submitted. Thank you!'; render();
    } catch (e) { btn.disabled = false; $('#state').textContent = 'Not submitted: ' + e.message; }
  });
}

async function setupView() {
  const [items, all] = await Promise.all([api.items(S.store), api.storeItems(S.store)]);
  const mine = all.filter(i => i.kind === S.kind && i.active); S.items = items; S.all = all; S.mine = mine;
  const have = new Set(mine.map(i => i.item_id)), free = items.filter(i => !have.has(i.id));
  let panel = '';
  if (S.panel === 'pick') panel = `<div class="card"><h2>Pick the items you count</h2>${grouped(free, i => i.section).map(([s, l]) => `<div class="pick" role="group" aria-label="${esc(s)}"><b style="grid-column:1/-1">${esc(s)}</b>${l.map(i => `<label><input type="checkbox" value="${i.id}">${esc(i.name)}</label>`).join('')}</div>`).join('') || '<p class="pad">You already have every item on the list.</p>'}<div class="pad"><button class="btn pri" data-act="addPicked">Add these</button> <button class="btn" data-act="pickAll">Check all</button> <button class="btn link" data-act="close">Cancel</button></div></div>`;
  if (S.panel === 'own') panel = `<form class="card pad" id="own"><h2>Add your own item</h2><div class="bar"><label>Item name<input name="name" required maxlength="60"></label><label>Section<select name="section">${SECTIONS.map(s => `<option>${s}</option>`).join('')}</select></label><button class="btn pri">Add</button><button type="button" class="btn link" data-act="close">Cancel</button></div><div id="ownErr"></div></form>`;
  if (S.panel === 'import') panel = `<div class="card pad"><h2>Import your list</h2><p class="muted">Copy the rows from your own spreadsheet and paste them here, or choose a CSV file. Columns: <b>Item, Unit, Par</b>, or Item, Unit and seven pars from Mon to Sun.</p><label class="fld">Your rows<textarea id="paste" placeholder="Mayo, jug, 5&#10;Lettuce, pan, 6, 6, 6, 6, 8, 8, 8"></textarea></label><div class="bar"><label>Or a CSV file<input type="file" id="file" accept=".csv,.tsv,.txt"></label><button class="btn pri" data-act="preview">Check it</button><button class="btn link" data-act="close">Cancel</button></div><div id="prev"></div></div>`;
  const row = i => {
    const same = !i.pars || i.pars.every(p => p === i.pars[0]), open = S.daily[i.id] ?? !same, nm = esc(i.item.name);
    const p = open ? `<span class="p week">${DAYS.map((d, k) => `<label>${d}<input inputmode="decimal" data-f="day" value="${i.pars?.[k] ?? ''}" aria-label="${nm} ${d} par"></label>`).join('')}</span>` : `<span class="p same"><input inputmode="decimal" data-f="par" value="${i.pars?.[0] ?? ''}" placeholder="Par" aria-label="${nm} par"><button class="btn link" data-act="week">different by day</button></span>`;
    return `<div class="row set" data-si="${i.id}"><b>${nm}</b><span class="u"><input data-f="unit" list="units" value="${esc(i.unit || '')}" placeholder="Unit" aria-label="${nm} unit" maxlength="30"></span>${p}<button class="x" data-act="remove" aria-label="Remove ${nm}" title="Remove">×</button></div>`;
  };
  return `<h1>Items &amp; pars</h1><p class="muted">${esc(S.store)}. Your store's own list, units and pars for the daily count. Changes save as you go.</p>
  <div class="bar"><button class="btn" data-act="open" data-p="import">Import a list</button><button class="btn" data-act="open" data-p="pick">Pick from starter list</button><button class="btn" data-act="open" data-p="own">Add your own item</button></div><div id="setmsg" role="alert"></div>${panel}
  <datalist id="units">${['bottle', '1/2 bottle', 'jug', 'pan', '1/3 pan', '1/6 pan', '1/9 pan', 'bag', 'sleeve', 'whole', 'can', 'pack', 'each', 'case'].map(u => `<option value="${u}">`).join('')}</datalist>
  ${mine.length ? grouped(mine, i => i.item.section).map(([s, l]) => `<section class="card"><h2>${esc(s)}</h2><div class="row set hd"><span>Item</span><span>Unit</span><span>Par</span><span></span></div>${l.map(row).join('')}</section>`).join('') : S.panel ? '' : '<div class="card pad"><h2>Nothing here yet</h2><p class="muted">Start with whichever is easiest: import a list you already have, or check items off the starter list.</p></div>'}`;
}
const pack = (i, ch = {}) => ({ store: S.store, kind: S.kind, item_id: i.item_id ?? i.id, unit: i.unit ?? null, pars: i.pars ?? null, price: i.price ?? null, sort: i.sort ?? 500, active: true, ...ch });
async function saveSetup(el) {
  const box = el.closest('[data-si]'), i = S.mine.find(x => x.id == box.dataset.si), f = el.dataset.f, ch = {}, say2 = t => { $('#setmsg').innerHTML = t ? `<div class="msg">${esc(t)}</div>` : ''; };
  if (f === 'unit') ch.unit = el.value.trim() || null;
  else {
    const v = num(el.value); if (Number.isNaN(v)) { el.classList.add('err'); return say2(`${i.item.name}: use a number like 2, 1.5 or 1/2.`); } el.classList.remove('err');
    if (f === 'par') ch.pars = v == null ? null : Array(7).fill(v);
    if (f === 'day') { const w = $$('[data-f=day]', box).map(x => num(x.value)); if (w.every(x => x == null)) ch.pars = null; else if (w.some(x => x == null || Number.isNaN(x))) return say2(`${i.item.name}: fill in all seven days to save.`); else ch.pars = w; }
  }
  try { await api.saveStoreItems([pack(i, ch)]); Object.assign(i, ch); say2(''); say('Saved'); } catch (e) { el.classList.add('err'); say2(`${i.item.name} wasn't saved. ${e.message}`); }
}
function parseRows(t) {
  const tab = t.includes('\t'), out = []; let row = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; } else if (c === '"' && !cell.trim()) { q = true; cell = ''; } else if (c === (tab ? '\t' : ',')) { row.push(cell.trim()); cell = ''; } else if (c === '\n') { row.push(cell.trim()); out.push(row); row = []; cell = ''; } else if (c !== '\r' && c !== '\ufeff') cell += c; }
  row.push(cell.trim()); out.push(row); return out.filter(r => r.some(Boolean));
}
const ALIAS = { 'chip mayo': 'chipotle mayo', "b's spicy ranch": 'spicy ranch', "z's sweet tang": 'sweet tang', 'g sweet': "g's sweet sauce", 'gs sweet secret': "g's sweet sauce", hgb: "h's buffalo sauce", horsey: 'horseradish aioli', balsamic: 'balsamic vinaigrette', cucumber: 'cucumbers', egg: 'eggs', croissant: 'croissants', 'buff chick salad': 'buffalo chicken salad', 'buff chicken salad': 'buffalo chicken salad', 'buffalo chick salad': 'buffalo chicken salad', 'e. bagel': 'everything bagels', 'p. bagel': 'plain bagels' };
const key = n => { const k = n.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim(); return ALIAS[k] || k; };
function readImport(text) {
  const rows = parseRows(text); let col = null; const h = (rows[0] || []).map(c => c.toLowerCase());
  const at = (...n) => h.findIndex(c => n.includes(c));
  if (at('item', 'items', 'name', 'item name') >= 0) { const d = DAYS.map(x => h.findIndex(c => c.startsWith(x.toLowerCase()))); col = { name: at('item', 'items', 'name', 'item name'), unit: at('unit', 'units'), sec: at('section', 'category'), one: at('par', 'pars'), days: d.every(x => x >= 0) ? d : null }; rows.shift(); }
  const seen = new Set();
  return rows.map(r => {
    let name, unit = '', sec = '', vals;
    if (col) { name = r[col.name] || ''; unit = r[col.unit] || ''; sec = r[col.sec] || ''; vals = col.days ? col.days.map(k => r[k] ?? '') : col.one >= 0 ? [r[col.one] ?? ''] : []; }
    else { name = r[0]; let rest = r.slice(1); if (rest.length && (rest[0] === '' || Number.isNaN(num(rest[0])))) { unit = rest[0]; rest = rest.slice(1); } while (rest.length && !rest[rest.length - 1]) rest.pop(); vals = rest; }
    const n = vals.map(num), o = { name, unit, sec }; if (!name) return { name: '(blank)', bad: 'No item name' };
    if (seen.has(key(name))) return { ...o, bad: 'Listed twice' }; seen.add(key(name));
    if (n.some(x => Number.isNaN(x))) return { ...o, bad: "Has a number I can't read" };
    const v = n.filter(x => x != null);
    if (v.length && !(n.length === 1 || (n.length === 7 && v.length === 7))) return { ...o, bad: 'Needs 1 par, or 7 for Mon to Sun' }; o.pars = v.length ? (n.length === 1 ? Array(7).fill(v[0]) : v) : null;
    o.item = S.items.find(i => i.store && key(i.name) === key(name)) || S.items.find(i => key(i.name) === key(name)); o.old = o.item && S.all.find(i => i.kind === S.kind && i.item_id === o.item.id); return o;
  });
}
function preview() {
  const rows = S.imp = readImport($('#paste').value), good = rows.filter(r => !r.bad);
  $('#prev').innerHTML = !rows.length ? '<div class="msg">Paste some rows first.</div>' : `<div class="scroll"><table><tr><th>Item</th><th>Unit</th><th>Par</th><th></th></tr>${rows.map(r => `<tr><td>${esc(r.item?.name || r.name)}</td><td>${esc(r.unit || '–')}</td><td>${parText(r.pars)}</td><td>${r.bad ? `<span class="tag warn">Skipped: ${esc(r.bad)}</span>` : r.old?.active ? '<span class="tag">Updates yours</span>' : `<span class="tag ok">${r.item ? 'Adds' : 'New item'}</span>`}</td></tr>`).join('')}</table></div><div class="bar">${good.length ? `<button class="btn pri" data-act="import">Import ${good.length} item${good.length === 1 ? '' : 's'}</button>` : ''}</div>`;
}
const parText = p => !p ? '–' : p.every(x => x === p[0]) ? String(p[0]) : p.join(' ');
async function runImport(btn) {
  btn.disabled = true; const out = [];
  try {
    for (const r of S.imp.filter(r => !r.bad)) {
      if (!r.item) { const s = SECTIONS.find(x => x.toLowerCase() === r.sec.toLowerCase()); r.item = await api.addItem(S.store, r.name, s || 'Other'); }
      out.push(pack({ ...(r.old || {}), item_id: r.item.id, sort: r.old?.sort ?? r.item.sort }, { ...(r.unit ? { unit: r.unit } : {}), ...(r.pars ? { pars: r.pars } : {})}));
    }
    await api.saveStoreItems(out); S.panel = null; S.flash = `Imported ${out.length} item${out.length === 1 ? '' : 's'}.`; render();
  } catch (e) { btn.disabled = false; $('#prev').insertAdjacentHTML('beforeend', `<div class="msg">Import didn't finish. ${esc(e.message)}</div>`); }
}

const VIEWS = {
  count: () => countView('daily'), month: () => countView('month_end'), setup: setupView,
  async history() {
    const [h, log] = await Promise.all([api.history(S.store), canEdit() ? api.parLog(S.store) : []]); S.hist = h;
    return `<h1>History</h1><p class="muted">${esc(S.store)}</p><section class="card"><h2>Counts</h2>${h.map((c, k) => { const v = worth(c); return `<button class="item" data-act="openCount" data-k="${k}"><span><b>${c.kind === 'daily' ? nice(c.count_on) : 'Month-end, ' + new Date(c.count_on + 'T12:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</b><br><small>${c.counted_by ? 'Counted by ' + esc(c.counted_by) : 'Not submitted yet'}${c.kind === 'month_end' && c.lines.length ? ' · ' + money(v) : ''}</small></span><span class="tag ${c.status === 'submitted' ? 'ok' : 'warn'}">${c.status === 'submitted' ? 'Submitted' : 'Started'}</span></button>`; }).join('') || '<p class="pad muted">No counts yet.</p>'}</section>
    ${canEdit() ? `<section class="card"><h2>Par and unit changes</h2>${log.length ? `<div class="scroll"><table><tr><th>When</th><th>Item</th><th>Before</th><th>After</th><th>Who</th></tr>${log.map(l => `<tr><td>${new Date(l.changed_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' })}</td><td>${esc(l.si?.item?.name)}</td><td>${parText(l.old_pars)} ${esc(l.old_unit)}</td><td>${parText(l.new_pars)} ${esc(l.new_unit)}</td><td>${esc(l.who?.name || '')}</td></tr>`).join('')}</table></div>` : '<p class="pad muted">No changes yet.</p>'}</section>` : ''}`;
  },
  async all() {
    const t = today(), me = lastDay(S.month), o = await api.overview(t, me), n = s => o.items.filter(i => i.store === s).length;
    const tag = (s, k, d) => { const c = o.counts.find(x => x.store === s && x.kind === k && x.count_on === d); return k === 'daily' && !n(s) ? '<span class="tag">Not set up</span>' : !c ? '<span class="tag warn">Not started</span>' : c.status === 'submitted' ? `<span class="tag ok">Done, ${esc(c.counted_by)}</span>${k === 'daily' ? '' : ' ' + money(worth(c))}` : '<span class="tag warn">Started</span>'; };
    return `<h1>All stores</h1><p class="muted">${nice(t)}</p><div class="card scroll"><table><tr><th>Store</th><th>Daily items</th><th>Today's count</th><th>${new Date(me + 'T12:00').toLocaleDateString('en-US', { month: 'long' })} month-end</th></tr>${STORES.map(s => `<tr><td><button class="btn link" data-act="goStore" data-s="${s}">${s}</button></td><td>${n(s)}</td><td>${tag(s, 'daily', t)}</td><td>${tag(s, 'month_end', me)}</td></tr>`).join('')}</table></div>`;
  },
  async prices() {
    const [l, log] = await Promise.all([api.monthItems(), api.priceLog()]); S.month_items = l; const secs = [...new Set(l.map(i => i.section))];
    const units = u => `<option value="case"${u === 'case' ? ' selected' : ''}>per case</option><option value="lb"${u === 'lb' ? ' selected' : ''}>per pound</option>`;
    return `<h1>Month-end prices</h1><p class="muted">One list for all six stores. Only admins can change it. Stores just enter counts. A new price applies to counts from now on, and finished counts keep their old price.</p><div class="bar"><button class="btn" data-act="open" data-p="newprice">Add an item</button></div><div id="setmsg" role="alert"></div>
    ${S.panel === 'newprice' ? `<form class="card pad" id="newprice"><h2>Add an item</h2><div class="bar"><label>Item name<input name="name" required maxlength="80"></label><label>Section<select name="section">${secs.map(s => `<option>${esc(s)}</option>`).join('')}</select></label><label>Item number<input name="code" maxlength="20"></label><label>Priced<select name="unit">${units('case')}</select></label><label>Price<input name="price" inputmode="decimal" required></label><button class="btn pri">Add</button><button type="button" class="btn link" data-act="close">Cancel</button></div></form>` : ''}${FIND}
    ${grouped(l, i => i.section).map(([s, rs]) => `<section class="card"><h2>${esc(s)}</h2>${rs.map(i => `<div class="row set me" data-mi="${i.id}"${finder(i)}><span><b>${esc(i.name)}</b><small>${esc([i.brand, i.pack, i.code && '#' + i.code].filter(Boolean).join(' · '))}${i.also ? `<br>Replaces ${esc(i.also)}` : ''}<br><span data-on>${asOf(i.price_on)}</span></small></span><span class="u"><select data-m="unit" aria-label="${esc(i.name)} priced per" style="width:100%">${units(i.unit)}</select></span><span class="p"><input inputmode="decimal" data-m="price" value="${i.price == null ? '' : (+i.price).toFixed(2)}" placeholder="$" aria-label="${esc(i.name)} price"></span><button class="x" data-act="dropPrice" aria-label="Remove ${esc(i.name)}" title="Remove">×</button></div>`).join('')}</section>`).join('')}
    ${log.length ? `<section class="card"><h2>Price changes</h2><div class="scroll"><table><tr><th>When</th><th>Item</th><th>Before</th><th>After</th><th>Who</th></tr>${log.map(x => `<tr><td>${new Date(x.changed_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' })}</td><td>${esc(x.item?.name)}</td><td>${x.old_price == null ? '–' : money(+x.old_price)} / ${x.old_unit}</td><td>${x.new_price == null ? '–' : money(+x.new_price)} / ${x.new_unit}</td><td>${esc(x.who?.name || '')}</td></tr>`).join('')}</table></div></section>` : ''}`;
  }
};
const worth = c => c.lines.reduce((t, l) => t + +(l.value || 0), 0);
async function savePrice(el) {
  const i = S.month_items.find(x => x.id == el.closest('[data-mi]').dataset.mi), ch = {}, tell = t => { $('#setmsg').innerHTML = t ? `<div class="msg">${esc(t)}</div>` : ''; };
  if (el.dataset.m === 'unit') ch.unit = el.value; else { ch.price = num(el.value); if (ch.price == null || Number.isNaN(ch.price)) { el.classList.add('err'); return tell(`${i.name}: enter a price like 24.99.`); } }
  try { Object.assign(i, await api.saveMonthItem(i.id, ch)); el.classList.remove('err'); if (ch.price != null) el.value = (+i.price).toFixed(2); $('[data-on]', el.closest('[data-mi]')).textContent = asOf(i.price_on); tell(''); say('Saved'); } catch (e) { el.classList.add('err'); tell(`${i.name} wasn't saved. ${e.message}`); }
}
const go = async ch => { await queue.catch(() => {}); Object.assign(S, ch); await render(); totals(); };
const ACT = {
  out: async () => { await api.signOut(); S.user = null; login(); }, reset: () => { api.reset(); go({ panel: null, daily: {} }); },
  submit, preview, import: runImport, close: () => go({ panel: null }), open: b => go({ panel: b.dataset.p }),
  reopen: async () => { await api.saveCount(S.cur.id, { status: 'open' }); go({}); },
  goSetup: b => go({ tab: 'setup', panel: null }), goStore: b => go({ store: b.dataset.s, tab: 'count' }),
  openCount: b => { const c = S.hist[b.dataset.k]; go(c.kind === 'daily' ? { tab: 'count', date: c.count_on } : { tab: 'month', month: c.count_on.slice(0, 7) }); },
  week: b => { S.daily[b.closest('[data-si]').dataset.si] = true; go({}); },
  pickAll: () => $$('.pick input').forEach(x => x.checked = true),
  addPicked: async () => { const ids = $$('.pick input:checked').map(x => +x.value); if (!ids.length) return; await api.saveStoreItems(ids.map(id => { const i = S.items.find(x => x.id === id), old = S.all.find(x => x.kind === S.kind && x.item_id === id); return pack({ ...(old || {}), item_id: id, sort: i.sort }); })); go({ panel: null, flash: `Added ${ids.length} item${ids.length === 1 ? '' : 's'}. Now fill in the units and pars.` }); },
  remove: async b => { const i = S.mine.find(x => x.id == b.closest('[data-si]').dataset.si); await api.saveStoreItems([pack(i, { active: false })]); go({ flash: `${i.item.name} removed from your list. Old counts keep it, and you can add it back any time.` }); }
};
ACT.dropPrice = async b => { const i = S.month_items.find(x => x.id == b.closest('[data-mi]').dataset.mi); if (b.dataset.sure) { await api.saveMonthItem(i.id, { active: false }); return go({ flash: `${i.name} removed for all stores. Finished counts keep it.` }); } b.dataset.sure = 1; b.textContent = '✓?'; b.setAttribute('aria-label', `Press again to remove ${i.name} for all stores`); $('#setmsg').innerHTML = ''; say(`Press again to remove ${i.name}`); setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = '×'; b.setAttribute('aria-label', `Remove ${i.name}`); } }, 4000); };
document.addEventListener('input', e => {
  if (e.target.id !== 'find') return; const w = e.target.value.toLowerCase().split(/\s+/).filter(Boolean);
  $$('[data-find]').forEach(x => x.hidden = !w.every(k => x.dataset.find.includes(k))); $$('section.card').forEach(s => { const l = $$('[data-find]', s); if (l.length) s.hidden = l.every(x => x.hidden); });
});
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-tab]'); if (t) return go({ tab: t.dataset.tab, panel: null });
  const b = e.target.closest('[data-act]'); if (!b) return;
  try { await ACT[b.dataset.act](b); } catch (x) { const m = $('main'); m && m.insertAdjacentHTML('afterbegin', `<div class="msg" role="alert">That didn't save. ${esc(x.message)}</div>`); scrollTo(0, 0); }
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'store') return go({ store: t.value, panel: null }); if (t.id === 'date') return t.value && go({ date: t.value });
  if (t.id === 'month') return go({ month: t.value }); 
  if (t.id === 'file' && t.files[0]) { $('#paste').value = await t.files[0].text(); return preview(); }
  if (t.dataset.f) return saveSetup(t); if (t.dataset.m) return savePrice(t);
  if (t.dataset.line) { const c = S.cur, r = c.rows.find(x => x.id == t.dataset.line), v = num(t.value); if (Number.isNaN(v)) { t.classList.add('err'); $('#state').textContent = 'Use a number like 2, 1.5 or 1/2.'; return; } t.classList.remove('err'); r.on_hand = v; if (v != null) t.value = v; totals(); saveLine(c, r, t); }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.line) { const l = $$('[data-line]').filter(x => x.offsetParent), n = l[l.indexOf(e.target) + 1]; n ? (n.focus(), n.select()) : e.target.blur(); } });
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = new FormData(e.target);
  if (e.target.id === 'login') { try { await api.signIn(f.get('email').trim(), f.get('password')); } catch (x) { return login(/invalid/i.test(x.message) ? "That email and password don't match." : x.message); } await boot(); totals(); }
  if (e.target.id === 'newprice') {
    const price = num(f.get('price')), tell = t => { $('#setmsg').innerHTML = `<div class="msg">${esc(t)}</div>`; }; if (price == null || Number.isNaN(price)) return tell('Enter a price like 24.99.');
    try { const i = await api.saveMonthItem(null, { name: f.get('name').trim(), section: f.get('section'), code: f.get('code').trim() || null, unit: f.get('unit'), price }); go({ panel: null, flash: `${i.name} added for all stores.` }); } catch (x) { tell(/duplicate|unique/i.test(x.message) ? 'That item number is already on the list, or was removed from it.' : x.message); }
  }
  if (e.target.id === 'own') {
    const n = f.get('name').trim(), ex = S.items.find(i => key(i.name) === key(n));
    if (!n) return; if (ex && S.mine.some(i => i.item_id === ex.id)) return $('#ownErr').innerHTML = `<div class="msg">${esc(ex.name)} is already on your list.</div>`;
    try { const it = ex || await api.addItem(S.store, n, f.get('section')); await api.saveStoreItems([pack({ item_id: it.id, sort: it.sort })]); go({ panel: null, flash: `${it.name} added.` }); } catch (x) { $('#ownErr').innerHTML = `<div class="msg">${esc(x.message)}</div>`; }
  }
});
boot().then(totals);
