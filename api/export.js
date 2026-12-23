import { getData } from '../lib/store.js';
import { filterClients } from '../filters.js';
import { makePdf, makeExcel } from '../lib/exports.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    if (!['pdf','xlsx'].includes(body.format)) return res.status(400).json({ error: 'Formato inválido.' });
    const scope = body.scope || {}, detail = body.detail === 'full' ? 'full' : 'names';
    const data = await getData(), clients = filterClients(data, scope);
    if (!clients.length) return res.status(400).json({ error: 'No hay registros para descargar.' });
    const bytes = await (body.format === 'pdf' ? makePdf : makeExcel)(data, clients, scope, detail);
    const label = scope.status === 'Pendiente' && scope.channel === 'efectivo' ? 'pendientes-contador'
      : scope.status === 'Pendiente' && scope.channel === 'transferencia' ? 'pendientes-despacho' : 'lista-clientes';
    res.setHeader('Content-Type', body.format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="' + label + '.' + body.format + '"');
    res.setHeader('X-Record-Count', String(clients.length));
    return res.status(200).end(bytes);
  } catch (e) {
    console.error(e.message);
    return res.status(500).json({ error: 'No se pudo preparar la descarga. Intenta de nuevo.' });
  }
}
