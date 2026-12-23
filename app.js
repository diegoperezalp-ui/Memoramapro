const $ = id => document.getElementById(id);
let data = { sections: [], clients: [] }, active = 'all', editing = null, fieldInputs = {};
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
  const rows = $('rows'); rows.replaceChildren();
  for (const c of filtered) {
    const tr = element('tr'), name = element('td', c.name);
    if (active === 'all') {
      const sub = element('div', data.sections.find(s => s.id === c.section)?.title || '', 'count');
      sub.style.marginTop = '3px'; name.append(sub);
    }
    const st = element('td'); st.append(element('span', c.status, 'pill ' + (c.status === 'Pagado' ? 'paid' : c.status === 'Pendiente' ? 'pending' : 'neutral')));
    const ch = element('td'); ch.append(element('span', labels[c.channel], 'pill ' + (c.channel === 'transferencia' ? 'blue' : 'amber')));
    const who = element('td', c.channel === 'transferencia' ? 'Despacho' : 'Contador');
    const act = element('td'), b = element('button', 'Editar', 'quiet edit');
    b.onclick = () => openEditor(c); act.append(b);
    tr.append(name, st, ch, who, act); rows.append(tr);
  }
  $('count').textContent = filtered.length ? 'Mostrando ' + filtered.length + ' de ' + list.length + ' registros.' : 'No hay registros que coincidan con la búsqueda.';
}
function renderFields(section, client) {
  const s = data.sections.find(x => x.id === section);
  const target = $('fields'); target.replaceChildren(); fieldInputs = {};
  for (const col of s?.columns || []) {
    if (col.key === s.nameColumn) continue;
    const label = element('label', col.label + ' (' + col.key + ')');
    const input = element('input'); input.value = client?.fields?.[col.key] ?? '';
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
