const $ = id => document.getElementById(id);
let data = { sections: [], clients: [] }, active = 'sheet-1', editing = null, fieldInputs = {};
const labels = { transferencia: 'Transferencia', efectivo: 'Efectivo' };
const element = (tag, text, cls) => {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (cls) el.className = cls;
  return el;
};
const normalize = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const current = () => data.clients.filter(c => active === 'all' || c.section === active);
function message(text) { $('notice').textContent = text; }
function styleCell(el, meta) {
  const st = data.workbook?.styles?.[meta?.style];
  if (!st) return;
  if (st.background) el.style.backgroundColor = st.background;
  if (st.color) el.style.color = st.color;
  if (st.bold) el.style.fontWeight = '700';
  if (st.italic) el.style.fontStyle = 'italic';
  if (['left','right','center'].includes(st.align)) el.style.textAlign = st.align;
  if (st.wrap) el.style.whiteSpace = 'pre-wrap';
  if (st.border) el.classList.add('sourceborder');
  if (meta?.formula) el.title = 'Fórmula original: ' + meta.formula;
  if (meta?.comment) el.title += (el.title ? '\n' : '') + meta.comment;
}
function appendActions(tr, c) {
  const status = element('td', c.status, 'admincell');
  const channel = element('td', labels[c.channel], 'admincell');
  const act = element('td', undefined, 'admincell');
  const b = element('button', 'Editar', 'quiet edit');
  b.onclick = () => openEditor(c); act.append(b); tr.append(status, channel, act);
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
function renderSheet(filtered) {
  const sheet = data.workbook.sheets[active], head = $('tablehead'), rows = $('rows');
  head.replaceChildren(); rows.replaceChildren(); $('sheettable').className = 'sheetgrid';
  const cols = sheet.columns, letters = element('tr');
  letters.append(element('th', ''));
  for (const col of cols) {
    const th = element('th', col.key, 'letter');
    th.style.minWidth = Math.min(330, Math.max(100, (col.width || 14) * 7)) + 'px';
    if (col.hidden) th.title = 'Columna oculta en el Excel original';
    letters.append(th);
  }
  for (const text of ['Estado','Forma de pago','Acción']) letters.append(element('th', text, 'letter'));
  head.append(letters);
  const headers = element('tr');
  headers.append(element('th', '1', 'rownum'));
  const merge = sheet.merged.includes('A1:B1');
  for (const col of cols) {
    if (merge && col.key === 'B') continue;
    const meta = sheet.cells[col.key + '1'], th = element('th', meta?.display || '', 'sourcecell');
    styleCell(th, meta);
    if (merge && col.key === 'A') th.colSpan = 2;
    headers.append(th);
  }
  for (const text of ['Estado','Forma de pago','Acción']) headers.append(element('th', text, 'adminhead'));
  head.append(headers);
  const hasFilters = Boolean($('search').value || $('status').value || $('channel').value);
  const matching = new Set(filtered.map(c => c.id));
  const source = new Map(data.clients.filter(c => c.section === active && c.sourceRow).map(c => [c.sourceRow, c]));
  const addRow = (number, c) => {
    if (hasFilters && (!c || !matching.has(c.id))) return;
    const tr = element('tr');
    tr.append(element('th', number, 'rownum'));
    for (const col of cols) {
      const meta = sheet.cells[col.key + number], value = c?.fields?.[col.key] ?? '';
      const text = displayValue(value, meta);
      const td = element('td', text, 'sourcecell');
      styleCell(td, meta); tr.append(td);
    }
    if (c) appendActions(tr, c);
    else for (let i = 0; i < 3; i++) tr.append(element('td', '', 'admincell'));
    rows.append(tr);
  };
  for (let n = 2; n <= sheet.maxRow; n++) addRow(n, source.get(n));
  let n = sheet.maxRow;
  for (const c of data.clients.filter(c => c.section === active && !c.sourceRow)) addRow(++n, c);
}
function renderOverview(filtered) {
  const head = $('tablehead'), rows = $('rows');
  $('sheettable').className = ''; head.replaceChildren(); rows.replaceChildren();
  const hr = element('tr');
  for (const text of ['Cliente','Apartado','Estado','Forma de pago','Acción']) hr.append(element('th', text));
  head.append(hr);
  for (const c of filtered) {
    const tr = element('tr');
    tr.append(element('td', c.name), element('td', data.sections.find(s => s.id === c.section)?.title || ''), element('td', c.status), element('td', labels[c.channel]));
    const act = element('td'), b = element('button', 'Editar', 'quiet edit');
    b.onclick = () => openEditor(c); act.append(b); tr.append(act); rows.append(tr);
  }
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
  try { data = await request(); render(); if (show) message('Registro actualizado.'); }
  catch (e) { message('No se pudo cargar el registro. ' + e.message); }
}
function render() {
  const nav = $('sections'); nav.replaceChildren();
  for (const s of [{ id: 'all', title: 'Todos los apartados' }, ...data.sections]) {
    const b = element('button', s.title, s.id === active ? 'active' : '');
    b.append(element('b', s.id === 'all' ? data.clients.length : data.clients.filter(c => c.section === s.id).length));
    b.onclick = () => { active = s.id; message(''); render(); };
    nav.append(b);
  }
  const list = current(), stats = $('stats'); stats.replaceChildren();
  for (const [n, label] of [
    [list.length, 'Registros'], [list.filter(c => c.status === 'Pagado').length, 'Pagados'],
    [list.filter(c => c.status === 'Pendiente').length, 'Pendientes'],
    [list.filter(c => c.channel === 'transferencia').length, 'Transferencias']
  ]) {
    const box = element('div', undefined, 'stat');
    box.append(element('strong', n), element('span', label)); stats.append(box);
  }
  $('listtitle').textContent = data.sections.find(s => s.id === active)?.title || 'Todos los clientes';
  const query = normalize($('search').value), status = $('status').value, channel = $('channel').value;
  const filtered = list.filter(c => (!status || c.status === status) && (!channel || c.channel === channel) &&
    (!query || normalize([c.name, ...Object.values(c.fields || {})].join(' ')).includes(query)));
  if (data.workbook?.sheets?.[active]) renderSheet(filtered);
  else renderOverview(filtered);
  $('scrollhint').hidden = !data.workbook?.sheets?.[active];
  $('count').textContent = filtered.length ? 'Mostrando ' + filtered.length + ' de ' + list.length + ' registros.' : 'No hay registros que coincidan con la búsqueda.';
}
function renderFields(section, client) {
  const s = data.sections.find(x => x.id === section);
  const target = $('fields'); target.replaceChildren(); fieldInputs = {};
  for (const col of s?.columns || []) {
    if (col.key === s.nameColumn) continue;
    const label = element('label', col.label + ' (' + col.key + ')');
    const value = client?.fields?.[col.key] ?? '';
    const input = element(String(value).includes('\n') || String(value).length > 80 ? 'textarea' : 'input');
    input.value = value;
    label.append(input); target.append(label); fieldInputs[col.key] = input;
  }
}
function openEditor(c = null) {
  if (!data.sections.length) { message('El registro todavía no tiene apartados.'); return; }
  editing = c;
  $('edittitle').textContent = c ? 'Editar cliente' : 'Nuevo cliente';
  $('name').value = c?.name || '';
  $('editstatus').value = c?.status || 'Sin revisar';
  $('editchannel').value = c?.channel || 'efectivo';
  $('section').replaceChildren();
  for (const s of data.sections) { const o = element('option', s.title); o.value = s.id; $('section').append(o); }
  $('section').value = c?.section || (active !== 'all' ? active : data.sections[0].id);
  $('section').disabled = !!c;
  renderFields($('section').value, c);
  $('delete').hidden = !c; $('editerror').textContent = ''; $('editor').showModal();
}
$('section').onchange = () => renderFields($('section').value, null);
$('add').onclick = () => openEditor();
$('close').onclick = $('cancel').onclick = () => $('editor').close();
$('editform').onsubmit = async e => {
  e.preventDefault();
  const section = $('section').value, s = data.sections.find(x => x.id === section);
  const fields = { ...(editing?.fields || {}) };
  for (const [key, input] of Object.entries(fieldInputs)) fields[key] = input.value;
  if (s?.nameColumn) fields[s.nameColumn] = $('name').value;
  const client = { ...(editing || {}), name: $('name').value, section, fields,
    status: $('editstatus').value, channel: $('editchannel').value };
  try {
    data = await request({ type: 'save', client }); $('editor').close(); render(); message('Cambios guardados.');
  } catch (err) { $('editerror').textContent = err.message; }
};
$('delete').onclick = async () => {
  if (!editing || !confirm('¿Eliminar este registro del apartado?')) return;
  try {
    data = await request({ type: 'delete', id: editing.id, revision: editing.revision });
    $('editor').close(); render(); message('Registro eliminado.');
  } catch (err) { $('editerror').textContent = err.message; }
};
for (const id of ['search','status','channel']) $(id).addEventListener('input', render);
$('refresh').onclick = () => load(true);
load();
setInterval(() => { if (!$('editor').open && document.visibilityState === 'visible') load(); }, 20000);
