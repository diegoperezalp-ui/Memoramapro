import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const localFile = fileURLToPath(new URL('../data/clients.json', import.meta.url));
const remote = Boolean(process.env.VERCEL);
const pathname = 'gestion-clientes/registro.json';
const empty = () => ({ sections: [], clients: [] });
let queue = Promise.resolve();

async function read() {
  if (!remote) {
    try { return { data: JSON.parse(await readFile(localFile, 'utf8')) }; }
    catch (e) { if (e.code === 'ENOENT') return { data: empty() }; throw e; }
  }
  const { get, head } = await import('@vercel/blob');
  let metadata;
  try { metadata = await head(pathname); }
  catch (e) { if (e.name === 'BlobNotFoundError') return { data: empty() }; throw e; }
  const result = await get(pathname, { access: 'private', useCache: false });
  if (!result) return { data: empty() };
  if (result.statusCode !== 200) throw new Error('No se pudo leer el registro.');
  return { data: await new Response(result.stream).json(), etag: metadata.etag };
}

async function save(data, etag) {
  const body = JSON.stringify(data);
  if (!remote) {
    await mkdir(new URL('../data/', import.meta.url), { recursive: true });
    const tmp = localFile + '.tmp';
    await writeFile(tmp, body, 'utf8');
    await rename(tmp, localFile);
    return;
  }
  const { put } = await import('@vercel/blob');
  await put(pathname, body, {
    access: 'private', contentType: 'application/json',
    addRandomSuffix: false, ...(etag ? { allowOverwrite: true, ifMatch: etag } : {})
  });
}

export async function getData() { return (await read()).data; }

function apply(data, action) {
  if (action.type === 'import') {
    if (data.clients.length || data.sections.length) throw Object.assign(new Error('El registro ya contiene información.'), { status: 409 });
    if (!Array.isArray(action.data?.sections) || !Array.isArray(action.data?.clients)) throw Object.assign(new Error('Importación inválida.'), { status: 400 });
    data.sections = action.data.sections;
    data.clients = action.data.clients;
  } else if (action.type === 'save') {
    const c = action.client;
    if (!c || !data.sections.some(s => s.id === c.section) || !String(c.name || '').trim())
      throw Object.assign(new Error('Escribe un nombre y selecciona un apartado.'), { status: 400 });
    const existing = data.clients.find(x => x.id === c.id);
    if (existing && c.revision !== existing.revision)
      throw Object.assign(new Error('Otra persona cambió este cliente. Recarga y vuelve a editarlo.'), { status: 409 });
    const next = {
      ...c, id: existing?.id || randomUUID(), name: String(c.name).trim(),
      channel: c.channel === 'transferencia' ? 'transferencia' : 'efectivo',
      status: ['Pagado','Pendiente','Sin revisar'].includes(c.status) ? c.status : 'Sin revisar',
      fields: c.fields && typeof c.fields === 'object' ? c.fields : {},
      revision: randomUUID(), updatedAt: new Date().toISOString()
    };
    if (existing) data.clients[data.clients.indexOf(existing)] = next;
    else data.clients.push(next);
  } else if (action.type === 'delete') {
    const index = data.clients.findIndex(c => c.id === action.id);
    if (index < 0) throw Object.assign(new Error('Cliente no encontrado.'), { status: 404 });
    if (data.clients[index].revision !== action.revision)
      throw Object.assign(new Error('El cliente cambió. Recarga antes de eliminarlo.'), { status: 409 });
    data.clients.splice(index, 1);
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
