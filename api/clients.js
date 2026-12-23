import { getData, changeData } from '../lib/store.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') return res.status(200).json(await getData());
    if (req.method === 'POST') {
      const action = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      return res.status(200).json(await changeData(action || {}));
    }
    return res.status(405).json({ error: 'Método no permitido.' });
  } catch (e) {
    console.error(e.message);
    return res.status(e.status || 500).json({ error: e.status ? e.message : 'No se pudo guardar o leer el registro.' });
  }
}
