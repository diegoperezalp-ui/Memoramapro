import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { decodeDatabase, encodeDatabase } from './database.js';

const localFile = fileURLToPath(new URL('../data/registro.sqlite', import.meta.url));
const legacyFile = fileURLToPath(new URL('../data/clients.json', import.meta.url));
const remote = Boolean(process.env.VERCEL);
const pathname = 'gestion-clientes/registro.sqlite';
const legacyPath = 'gestion-clientes/registro.json';
const empty = () => ({ sections: [], clients: [] });
const historyLimit = 200;
let queue = Promise.resolve();

async function read() {
  if (!remote) {
    try { return { data: await decodeDatabase(await readFile(localFile)) }; }
    catch (e) {
      if (e.code !== 'ENOENT') throw e;
      try { return { data: JSON.parse(await readFile(legacyFile, 'utf8')) }; }
      catch (legacy) { if (legacy.code === 'ENOENT') return { data: empty() }; throw legacy; }
    }
  }
  const { get, head } = await import('@vercel/blob');
  const found = await get(pathname, { access: 'private', useCache: false });
  if (!found) {
    const legacy = await get(legacyPath, { access: 'private', useCache: false });
    return { data: legacy?.statusCode === 200 ? await new Response(legacy.stream).json() : empty() };
  }
  await found.stream?.cancel();
  const metadata = await head(pathname);
  const result = await get(pathname, { access: 'private', useCache: false });
  if (!result) return { data: empty() };
  if (result.statusCode !== 200) throw new Error('No se pudo leer el registro.');
  return { data: await decodeDatabase(new Uint8Array(await new Response(result.stream).arrayBuffer())), etag: metadata.etag };
}

async function save(data, etag) {
  const body = await encodeDatabase(data);
  if (!remote) {
    await mkdir(new URL('../data/', import.meta.url), { recursive: true });
    const tmp = localFile + '.tmp';
    await writeFile(tmp, body);
    await rename(tmp, localFile);
    return;
  }
  const { put } = await import('@vercel/blob');
  await put(pathname, body, {
    access: 'private', contentType: 'application/vnd.sqlite3',
    addRandomSuffix: false, ...(etag ? { allowOverwrite: true, ifMatch: etag } : {})
  });
}

export async function getData() { return (await read()).data; }

function addChange(data, entry) {
  data.recentChanges = [entry, ...(data.recentChanges || [])].slice(0, historyLimit);
}
function printable(value) {
  if (value == null || value === '') return 'Vacío';
  return String(value).trim().slice(0, 240);
}
function recordChange(data, before, after, action) {
  const section = data.sections.find(s => s.id === (after || before).section);
  let details = [];
  if (action === 'updated') {
    const compare = (label, oldValue, newValue) => {
      if (String(oldValue ?? '') !== String(newValue ?? ''))
        details.push({ label, from: printable(oldValue), to: printable(newValue) });
    };
    compare('Nombre', before.name, after.name);
    compare('Estado', before.status, after.status);
    compare('Forma de pago', before.channel === 'transferencia' ? 'Transferencia' : 'Efectivo',
      after.channel === 'transferencia' ? 'Transferencia' : 'Efectivo');
    const keys = new Set([...Object.keys(before.fields || {}), ...Object.keys(after.fields || {})]);
    for (const key of keys) {
      const label = section?.columns?.find(col => col.key === key)?.label || key;
      compare(label, before.fields?.[key], after.fields?.[key]);
    }
    if (!details.length) return;
  } else if (action === 'created') {
    details = [
      { label: 'Estado inicial', to: after.status },
      { label: 'Forma de pago', to: after.channel === 'transferencia' ? 'Transferencia' : 'Efectivo' }
    ];
  }
  const summary = action === 'created' ? 'Se agregó el cliente'
    : action === 'deleted' ? 'Se eliminó el registro'
      : 'Se actualizaron ' + details.length + (details.length === 1 ? ' dato' : ' datos');
  addChange(data, {
    id: randomUUID(), at: new Date().toISOString(), action,
    clientName: (after || before).name, sectionTitle: section?.title || '',
    summary, details
  });
}

function apply(data, action) {
  if (action.type === 'import') {
    if (data.clients.length || data.sections.length) throw Object.assign(new Error('El registro ya contiene información.'), { status: 409 });
    if (!Array.isArray(action.data?.sections) || !Array.isArray(action.data?.clients)) throw Object.assign(new Error('Importación inválida.'), { status: 400 });
    data.sections = action.data.sections;
    data.clients = action.data.clients;
  } else if (action.type === 'workbook') {
    if (!action.workbook?.sheets || !action.workbook?.styles)
      throw Object.assign(new Error('Información de hojas inválida.'), { status: 400 });
    for (const section of data.sections) {
      const sheet = action.workbook.sheets[section.id];
      if (!sheet || !Array.isArray(sheet.columns)) continue;
      section.columns = sheet.columns.map(({ key, label }) => ({ key, label }));
    }
    data.workbook = action.workbook;
  } else if (action.type === 'save') {
    const c = action.client;
    if (!c || !data.sections.some(s => s.id === c.section) || !String(c.name || '').trim())
      throw Object.assign(new Error('Escribe un nombre y selecciona un apartado.'), { status: 400 });
    const existing = data.clients.find(x => x.id === c.id);
    if (existing && c.revision !== existing.revision)
      throw Object.assign(new Error('Otra persona cambió este cliente. Recarga y vuelve a editarlo.'), { status: 409 });
    const now = new Date().toISOString();
    const status = ['Pagado','Pendiente','Sin revisar'].includes(c.status) ? c.status : 'Sin revisar';
    const next = {
      ...c, id: existing?.id || randomUUID(), name: String(c.name).trim(),
      channel: c.channel === 'transferencia' ? 'transferencia' : 'efectivo',
      status,
      fields: c.fields && typeof c.fields === 'object' ? c.fields : {},
      revision: randomUUID(), createdAt: existing?.createdAt || now,
      paidAt: status === 'Pagado'
        ? (existing?.status === 'Pagado' ? existing.paidAt : now)
        : undefined,
      updatedAt: now
    };
    if (existing) data.clients[data.clients.indexOf(existing)] = next;
    else data.clients.push(next);
    recordChange(data, existing || null, next, existing ? 'updated' : 'created');
  } else if (action.type === 'delete') {
    const index = data.clients.findIndex(c => c.id === action.id);
    if (index < 0) throw Object.assign(new Error('Cliente no encontrado.'), { status: 404 });
    if (data.clients[index].revision !== action.revision)
      throw Object.assign(new Error('El cliente cambió. Recarga antes de eliminarlo.'), { status: 409 });
    const [removed] = data.clients.splice(index, 1);
    recordChange(data, removed, null, 'deleted');
  } else throw Object.assign(new Error('Acción inválida.'), { status: 400 });
  return data;
}

export async function changeData(action) {
  const work = async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const { data, etag } = await read();
      const next = apply(data, action);
      try { await save(next, etag); return next; }
      catch (e) {
        if (remote && (e.name === 'BlobPreconditionFailedError' || e.name === 'BlobAlreadyExistsError') && attempt < 4) continue;
        throw e;
      }
    }
  };
  if (remote) return work();
  const pending = queue.then(work);
  queue = pending.catch(() => {});
  return pending;
}
