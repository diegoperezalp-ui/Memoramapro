import { dateKey, filterClients, groupClients } from './filters.js';
const $ = id => document.getElementById(id);
const labels = { transferencia: 'Transferencia', efectivo: 'Efectivo' };
const statuses = ['Sin revisar', 'Pendiente', 'Pagado'];
const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'), use = document.createElementNS(ns, 'use');
  svg.setAttribute('class', 'icon'); svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', '#i-' + name); svg.append(use); return svg;
}
let data = { sections: [], clients: [] }, active = 'sheet-1', editing = null, fieldInputs = {};
let view, page = 0, loading = false, writing = false, generation = 0, exporting = false;
let toastTimer;
const pageSize = 24, expanded = new Set(), narrow = matchMedia('(max-width: 760px)');
let preferred;
try { preferred = localStorage.getItem('client-view'); } catch {}
view = ['cards','sheet'].includes(preferred) ? preferred : narrow.matches ? 'cards' : 'sheet';
narrow.addEventListener('change', () => {
  if (!preferred) { view = narrow.matches ? 'cards' : 'sheet'; page = 0; render(); }
});
const current = () => data.clients.filter(c => active === 'all' || c.section === active);
const scopeFromUI = () => ({ section: active, status: $('status').value, channel: $('channel').value,
  query: $('search').value, dateField: $('datefield').value, dateFrom: $('datefrom').value, dateTo: $('dateto').value });
const sectionFor = id => data.sections.find(s => s.id === id);
function message(text, error = false) {
  $('notice').textContent = text;
  $('notice').classList.toggle('error', error);
  clearTimeout(toastTimer);
  const toast = $('toast');
  toast.textContent = text; toast.className = error ? 'error' : ''; toast.hidden = !text;
  if (text) toastTimer = setTimeout(() => { toast.hidden = true; }, error ? 7000 : 4000);
}
function connection(state, text) {
  $('connection').className = 'connection ' + state;
  $('connectiontext').textContent = state === 'online' && narrow.matches ? 'En línea' : text;
}
function selectSection(id) {
  if (isQueue()) for (const key of ['status','channel','search']) $(key).value = '';
  active = id; page = 0; expanded.clear(); message(''); render();
}
function isQueue(channel = null) {
  const s = scopeFromUI();
  return s.section === 'all' && s.status === 'Pendiente' && !s.query && ['efectivo','transferencia'].includes(s.channel) && (!channel || channel === s.channel);
}
function selectQueue(channel) {
  active = 'all'; $('status').value = 'Pendiente'; $('channel').value = channel; $('search').value = '';
  $('datefield').value = 'activity'; $('datefrom').value = ''; $('dateto').value = '';
  view = 'cards'; page = 0; expanded.clear(); message(''); render();
  $('listpanel').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}
async function request(action) {
  const res = await fetch('/api/clients', action ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action)
  } : { cache: 'no-store' });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || 'No se pudo completar la operación.');
  return body;
}
async function load(show = false) {
  if (loading || writing) return;
  loading = true; const version = generation; $('refresh').disabled = true;
  try {
    const next = await request();
    if (version !== generation) return;
    const changed = JSON.stringify(next) !== JSON.stringify(data);
    data = next;
    if (!sectionFor(active) && active !== 'all') active = data.sections[0]?.id || 'all';
    if (changed) render();
    connection('online', 'Registro compartido');
    if (show) message('Registro actualizado.');
  } catch (e) {
    connection('offline', 'Sin conexión');
    message('No se pudo cargar el registro. Intenta actualizar. ' + e.message, true);
  } finally { loading = false; $('refresh').disabled = false; }
}
async function change(action) {
  if (writing) throw new Error('Espera a que termine el guardado actual.');
  writing = true; generation++;
  try {
    const next = await request(action);
    data = next; connection('online', 'Registro compartido');
    return next;
  } finally { writing = false; }
}
function styleCell(node, meta) {
  const st = data.workbook?.styles?.[meta?.style];
  if (!st) return;
  if (st.background) node.style.backgroundColor = st.background;
  if (st.color) node.style.color = st.color;
  if (st.bold) node.style.fontWeight = '700';
  if (st.italic) node.style.fontStyle = 'italic';
  if (['left','right','center'].includes(st.align)) node.style.textAlign = st.align;
  if (st.wrap) node.style.whiteSpace = 'pre-wrap';
  if (st.border) node.classList.add('sourceborder');
  if (meta?.formula) node.title = 'Fórmula original: ' + meta.formula;
  if (meta?.comment) node.title += (node.title ? '\n' : '') + meta.comment;
}
function displayValue(value, meta) {
  if (value === '' || value == null || !meta) return String(value ?? '');
  const str = String(value);
  if (['money','decimal'].includes(meta.kind) && Number.isFinite(Number(str))) {
    const n = Number(str);
    if (n === 0) return meta.kind === 'money' ? '$-' : '-';
    return (n < 0 ? '-' : '') + (meta.kind === 'money' ? '$' : '') +
      Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  const date = str.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (date && meta.kind === 'date-mdy') return date[2] + '-' + date[1] + '-' + date[3].slice(2);
  if (date && meta.kind === 'date-dmmm') return Number(date[1]) + '-' + ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'][Number(date[2])-1];
  return str;
}
function editButton(c) {
  const b = el('button', 'Editar', 'quiet edit'); b.type = 'button';
  b.onclick = () => openEditor(c); return b;
}
function appendActions(tr, c) {
  const status = el('td', c.status, 'admincell'), channel = el('td', labels[c.channel], 'admincell');
  const act = el('td', undefined, 'admincell'); act.append(editButton(c)); tr.append(status, channel, act);
}
function renderSheet(filtered) {
  const sheet = data.workbook.sheets[active], head = $('tablehead'), rows = $('rows');
  head.replaceChildren(); rows.replaceChildren(); $('sheettable').className = 'sheetgrid';
  const cols = sheet.columns, letters = el('tr'); letters.append(el('th', ''));
  for (const col of cols) {
    const th = el('th', col.key, 'letter');
    th.style.minWidth = Math.min(330, Math.max(100, (col.width || 14) * 7)) + 'px';
    if (col.hidden) th.title = 'Columna oculta en el Excel original';
    letters.append(th);
  }
  for (const text of ['Estado','Forma de pago','Acción']) letters.append(el('th', text, 'letter'));
  head.append(letters);
  const headers = el('tr'); headers.append(el('th', '1', 'rownum'));
  const merge = sheet.merged.includes('A1:B1');
  for (const col of cols) {
    if (merge && col.key === 'B') continue;
    const meta = sheet.cells[col.key + '1'], th = el('th', meta?.display || '', 'sourcecell');
    styleCell(th, meta); if (merge && col.key === 'A') th.colSpan = 2; headers.append(th);
  }
  for (const text of ['Estado','Forma de pago','Acción']) headers.append(el('th', text, 'adminhead'));
  head.append(headers);
  const hasFilters = Boolean($('search').value || $('status').value || $('channel').value || $('datefrom').value || $('dateto').value);
  const matching = new Set(filtered.map(c => c.id));
  const source = new Map(current().filter(c => c.sourceRow).map(c => [c.sourceRow, c]));
  const addRow = (number, c) => {
    if (hasFilters && (!c || !matching.has(c.id))) return;
    const tr = el('tr'); tr.append(el('th', number, 'rownum'));
    if (c?.status === 'Pagado') tr.classList.add('paidrow');
    for (const col of cols) {
      const meta = sheet.cells[col.key + number], value = c?.fields?.[col.key] ?? '';
      const td = el('td', displayValue(value, meta), 'sourcecell'); styleCell(td, meta); tr.append(td);
    }
    if (c) appendActions(tr, c);
    else for (let i = 0; i < 3; i++) tr.append(el('td', '', 'admincell'));
    rows.append(tr);
  };
  for (let n = 2; n <= sheet.maxRow; n++) addRow(n, source.get(n));
  let n = sheet.maxRow;
  for (const c of current().filter(c => !c.sourceRow)) addRow(++n, c);
}
function renderOverview(filtered) {
  const head = $('tablehead'), rows = $('rows'); $('sheettable').className = '';
  head.replaceChildren(); rows.replaceChildren();
  const hr = el('tr');
  for (const text of ['Cliente','Hoja','Estado','Forma de pago','Acción']) hr.append(el('th', text));
  head.append(hr);
  for (const c of filtered) {
    const tr = el('tr'), act = el('td'); act.append(editButton(c));
    if (c.status === 'Pagado') tr.classList.add('paidrow');
    tr.append(el('td', c.name), el('td', sectionFor(c.section)?.title || ''), el('td', c.status), el('td', labels[c.channel]), act);
    rows.append(tr);
  }
}
function renderCards(filtered) {
  const cards = $('cards'); cards.replaceChildren();
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize)); page = Math.min(page, pages - 1);
  if (!filtered.length) cards.append(el('div', 'No hay registros que coincidan con los filtros.', 'empty'));
  for (const c of filtered.slice(page * pageSize, (page + 1) * pageSize)) {
    const card = el('article', undefined, 'clientcard' + (c.status === 'Pagado' ? ' paidcard' : '')), top = el('div', undefined, 'cardtop');
    const identity = el('div'), meta = sectionFor(c.section)?.title || '';
    identity.append(el('h3', c.name, 'cardname'), el('p', meta + (c.sourceRow ? ' · Fila ' + c.sourceRow : ''), 'cardmeta'));
    top.append(identity, el('span', labels[c.channel], 'pill ' + (c.channel === 'transferencia' ? 'blue' : 'amber')));
    card.append(top);
    const actions = el('div', undefined, 'cardactions'), status = el('select');
    status.setAttribute('aria-label', 'Estado de ' + c.name);
    for (const s of statuses) { const option = el('option', s); option.value = s; status.append(option); }
    status.value = c.status;
    if (c.status === 'Pagado') status.classList.add('paidselect');
    status.onchange = async () => {
      status.disabled = true;
      try { await change({ type: 'save', client: { ...c, status: status.value } }); render(); message('Estado guardado.'); }
      catch (e) { status.value = c.status; message(e.message, true); }
      finally { status.disabled = false; }
    };
    actions.append(status, editButton(c)); card.append(actions);
    const details = el('details'); details.open = expanded.has(c.id);
    details.append(el('summary', 'Ver datos de la hoja'));
    const dl = el('dl', undefined, 'detailgrid'), section = sectionFor(c.section);
    for (const col of section?.columns || []) {
      if (col.key === section.nameColumn || c.fields?.[col.key] == null || c.fields[col.key] === '') continue;
      const cell = c.sourceRow ? data.workbook?.sheets?.[c.section]?.cells?.[col.key + c.sourceRow] : null;
      dl.append(el('dt', col.label + ' (' + col.key + ')'), el('dd', displayValue(c.fields[col.key], cell)));
    }
    if (!dl.childElementCount) dl.append(el('dt', 'Datos'), el('dd', 'Sin datos adicionales.'));
    details.append(dl); details.ontoggle = () => details.open ? expanded.add(c.id) : expanded.delete(c.id);
    card.append(details); cards.append(card);
  }
  $('pager').hidden = pages <= 1;
  $('prev').disabled = page === 0; $('next').disabled = page >= pages - 1;
  $('pageinfo').textContent = 'Página ' + (page + 1) + ' de ' + pages;
}
const historyDate = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
function renderHistory() {
  const list = $('historylist'), changes = (data.recentChanges || []).slice(0, 20);
  list.replaceChildren();
  $('historycount').textContent = changes.length + (changes.length === 1 ? ' cambio' : ' cambios');
  $('historyempty').hidden = changes.length > 0;
  list.hidden = !changes.length;
  for (const change of changes) {
    const item = el('li', undefined, 'historyitem');
    const marker = el('span', undefined, 'historymarker ' + (change.action || 'updated'));
    marker.setAttribute('aria-hidden', 'true');
    const body = el('div', undefined, 'historycontent');
    const first = el('div', undefined, 'historytop');
    first.append(el('strong', change.clientName || 'Cliente'), el('time', historyDate.format(new Date(change.at)), 'historytime'));
    body.append(first, el('p', change.summary || 'Se guardó un cambio', 'historysummary'));
    if (change.sectionTitle) body.append(el('p', change.sectionTitle, 'historysection'));
    if (change.details?.length) {
      const details = el('ul', undefined, 'historydetails');
      for (const detail of change.details.slice(0, 20)) {
        const value = detail.from === undefined ? detail.to : detail.from + ' → ' + detail.to;
        details.append(el('li', detail.label + ': ' + value));
      }
      body.append(details);
    }
    item.append(marker, body); list.append(item);
  }
}
function render() {
  const nav = $('sections'), select = $('sectionselect'); nav.replaceChildren(); select.replaceChildren();
  for (const s of [{ id: 'all', title: 'Todas las hojas' }, ...data.sections]) {
    const count = s.id === 'all' ? data.clients.length : data.clients.filter(c => c.section === s.id).length;
    const b = el('button', undefined, s.id === active ? 'active' : '');
    b.type = 'button'; b.setAttribute('aria-pressed', String(s.id === active));
    b.append(icon(s.id === 'all' ? 'grid' : 'sheet'), el('span', s.title), el('b', count));
    b.onclick = () => selectSection(s.id); nav.append(b);
    const option = el('option', s.title + ' · ' + count); option.value = s.id; select.append(option);
  }
  select.value = active;
  renderHistory();
  for (const [channel, button, counter] of [['efectivo','queuecash','countcash'], ['transferencia','queuetransfer','counttransfer']]) {
    $(counter).textContent = data.clients.filter(c => c.status === 'Pendiente' && c.channel === channel).length;
    $(button).setAttribute('aria-pressed', String(isQueue(channel)));
  }
  const list = current(), stats = $('stats'); stats.replaceChildren();
  const metrics = [
    [list.length, 'Registros', 'grid', '', ''],
    [list.filter(c => c.status === 'Pagado').length, 'Pagados', 'check', 'Pagado', ''],
    [list.filter(c => c.status === 'Pendiente').length, 'Pendientes', 'clock', 'Pendiente', ''],
    [list.filter(c => c.channel === 'transferencia').length, 'Transferencias', 'transfer', '', 'transferencia']
  ];
  for (const [n, label, pict, status, channel] of metrics) {
    const selected = $('status').value === status && $('channel').value === channel && !$('search').value && !$('datefrom').value && !$('dateto').value;
    const b = el('button', undefined, 'stat' + (selected ? ' selected' : '')); b.type = 'button';
    b.setAttribute('aria-pressed', String(selected));
    const symbol = el('div', undefined, 'staticon'); symbol.append(icon(pict));
    b.append(el('strong', n), symbol, el('span', label));
    b.onclick = () => {
      $('status').value = status; $('channel').value = channel; $('search').value = '';
      $('datefield').value = 'activity'; $('datefrom').value = ''; $('dateto').value = '';
      page = 0; render();
    };
    stats.append(b);
  }
  $('listtitle').textContent = sectionFor(active)?.title || 'Todos los clientes';
  const filtered = filterClients(data, scopeFromUI());
  const scope = scopeFromUI(), today = dateKey(new Date());
  for (const chip of document.querySelectorAll('.datechip')) {
    const selected = chip.dataset.paid
      ? scope.dateField === 'payment' && scope.dateFrom === today && scope.dateTo === today &&
        scope.status === 'Pagado' && (chip.dataset.paid === 'all' ? !scope.channel : scope.channel === chip.dataset.paid)
      : scope.dateField === 'activity' && scope.dateFrom === dateForRange(chip.dataset.range).from &&
        scope.dateTo === dateForRange(chip.dataset.range).to;
    chip.setAttribute('aria-pressed', String(selected));
  }
  for (const id of ['pdf','xlsx','copylist']) $(id).disabled = !filtered.length || exporting;
  $('count').textContent = filtered.length + ' de ' + list.length + ' registros';
  $('viewcards').classList.toggle('selected', view === 'cards');
  $('viewsheet').classList.toggle('selected', view === 'sheet');
  $('viewcards').setAttribute('aria-pressed', String(view === 'cards'));
  $('viewsheet').setAttribute('aria-pressed', String(view === 'sheet'));
  $('cards').hidden = view !== 'cards'; $('tablewrap').hidden = view !== 'sheet';
  $('scrollhint').hidden = view !== 'sheet' || !data.workbook?.sheets?.[active];
  $('pager').hidden = view !== 'cards';
  if (view === 'cards') renderCards(filtered);
  else if (data.workbook?.sheets?.[active]) renderSheet(filtered);
  else renderOverview(filtered);
}
function renderFields(section, client) {
  const s = sectionFor(section), target = $('fields'); target.replaceChildren(); fieldInputs = {};
  for (const col of s?.columns || []) {
    if (col.key === s.nameColumn) continue;
    const label = el('label', col.label + ' (' + col.key + ')');
    const value = client?.fields?.[col.key] ?? '';
    const input = el(String(value).includes('\n') || String(value).length > 80 ? 'textarea' : 'input');
    input.value = value; label.append(input); target.append(label); fieldInputs[col.key] = input;
  }
}
function openEditor(c = null) {
  if (!data.sections.length) { message('El registro todavía no tiene hojas.', true); return; }
  editing = c; $('edittitle').textContent = c ? 'Editar cliente' : 'Nuevo cliente';
  $('name').value = c?.name || ''; $('editstatus').value = c?.status || 'Sin revisar';
  $('editchannel').value = c?.channel || 'efectivo'; $('section').replaceChildren();
  for (const s of data.sections) { const o = el('option', s.title); o.value = s.id; $('section').append(o); }
  $('section').value = c?.section || (active !== 'all' ? active : data.sections[0].id);
  $('section').disabled = !!c; renderFields($('section').value, c);
  $('delete').hidden = !c; $('editerror').textContent = ''; $('editor').showModal();
}
$('section').onchange = () => renderFields($('section').value, null);
$('sectionselect').onchange = e => selectSection(e.target.value);
$('add').onclick = () => openEditor();
$('close').onclick = $('cancel').onclick = () => $('editor').close();
$('editform').onsubmit = async e => {
  e.preventDefault();
  const section = $('section').value, s = sectionFor(section), fields = { ...(editing?.fields || {}) };
  for (const [key, input] of Object.entries(fieldInputs)) fields[key] = input.value;
  if (s?.nameColumn) fields[s.nameColumn] = $('name').value;
  const client = { ...(editing || {}), name: $('name').value, section, fields,
    status: $('editstatus').value, channel: $('editchannel').value };
  const submit = e.currentTarget.querySelector('[type="submit"]'); submit.disabled = true;
  try {
    await change({ type: 'save', client }); $('editor').close();
    if (!editing && active !== 'all' && active !== section) active = section;
    page = 0; render(); message('Cambios guardados.');
  } catch (err) { $('editerror').textContent = err.message; }
  finally { submit.disabled = false; }
};
$('delete').onclick = async () => {
  if (!editing || !confirm('¿Eliminar este registro de la hoja?')) return;
  $('delete').disabled = true;
  try {
    await change({ type: 'delete', id: editing.id, revision: editing.revision });
    $('editor').close(); render(); message('Registro eliminado.');
  } catch (err) { $('editerror').textContent = err.message; }
  finally { $('delete').disabled = false; }
};
function setView(next) {
  view = next; preferred = next; page = 0;
  try { localStorage.setItem('client-view', next); } catch {}
  render();
}
$('viewcards').onclick = () => setView('cards');
$('viewsheet').onclick = () => setView('sheet');
$('queuecash').onclick = () => selectQueue('efectivo');
$('queuetransfer').onclick = () => selectQueue('transferencia');
async function downloadList(format) {
  if (exporting || !filterClients(data, scopeFromUI()).length) return;
  const scope = scopeFromUI(), detail = $('exportdetail').value;
  exporting = true; render(); message('Preparando descarga…');
  try {
    const res = await fetch('/api/export', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ format, scope, detail }) });
    if (!res.ok) { const body = await res.json(); throw new Error(body.error || 'No se pudo descargar.'); }
    const blob = await res.blob(), url = URL.createObjectURL(blob), link = el('a');
    link.href = url;
    link.download = (res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/)?.[1] || 'lista-clientes.' + format;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    message('Descarga preparada · ' + res.headers.get('X-Record-Count') + ' registros.');
  } catch (e) { message(e.message || 'No se pudo descargar.', true); }
  finally { exporting = false; render(); }
}
$('pdf').onclick = () => downloadList('pdf');
$('xlsx').onclick = () => downloadList('xlsx');
$('copylist').onclick = async () => {
  const groups = groupClients(data, filterClients(data, scopeFromUI()));
  const text = groups.map(({ section, clients }) => section.title + '\n' +
    clients.map((c, i) => (i + 1) + '. ' + c.name).join('\n')).join('\n\n');
  if (!text) return;
  try { await navigator.clipboard.writeText(text); message('Nombres copiados. Puedes pegarlos en WhatsApp.'); }
  catch {
    $('copytext').value = text; $('copydialog').showModal(); $('copytext').focus(); $('copytext').select();
  }
};
$('closecopy').onclick = () => $('copydialog').close();
function dateForRange(range) {
  const today = dateKey(new Date());
  if (range === 'month') return { from: today.slice(0, 8) + '01', to: today };
  if (range === '7days') {
    const start = new Date(today + 'T12:00:00Z');
    start.setUTCDate(start.getUTCDate() - 6);
    return { from: dateKey(start), to: today };
  }
  return { from: today, to: today };
}
for (const button of document.querySelectorAll('[data-range]')) button.onclick = () => {
  const range = dateForRange(button.dataset.range);
  $('datefield').value = 'activity'; $('datefrom').value = range.from; $('dateto').value = range.to;
  page = 0; render();
};
for (const button of document.querySelectorAll('[data-paid]')) button.onclick = () => {
  const today = dateKey(new Date());
  active = 'all'; $('search').value = ''; $('status').value = 'Pagado';
  $('channel').value = button.dataset.paid === 'all' ? '' : button.dataset.paid;
  $('datefield').value = 'payment'; $('datefrom').value = today; $('dateto').value = today;
  view = 'cards'; page = 0; expanded.clear(); render();
  $('listpanel').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
};
$('cleardates').onclick = () => {
  $('datefield').value = 'activity'; $('datefrom').value = ''; $('dateto').value = '';
  page = 0; render();
};
for (const id of ['search','status','channel','datefield','datefrom','dateto']) $(id).addEventListener('input', () => { page = 0; render(); });
$('clear').onclick = () => {
  for (const id of ['search','status','channel','datefrom','dateto']) $(id).value = '';
  $('datefield').value = 'activity'; page = 0; message(''); render();
};
$('refresh').onclick = () => load(true);
$('prev').onclick = () => { if (page > 0) { page--; render(); } };
$('next').onclick = () => { page++; render(); };
render(); load();
setInterval(() => { if (!$('editor').open && document.visibilityState === 'visible') load(); }, 30000);
