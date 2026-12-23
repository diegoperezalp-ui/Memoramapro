import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, resolve } from 'node:path';
import handler from './api/clients.js';
import exportHandler from './api/export.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path === '/api/clients' || path === '/api/export') {
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 4000000) { res.writeHead(413); res.end(); return; }
    }
    try { req.body = body ? JSON.parse(body) : {}; } catch { res.writeHead(400); res.end(); return; }
    res.status = code => { res.statusCode = code; return res; };
    res.json = value => { res.setHeader('Content-Type','application/json; charset=utf-8'); res.end(JSON.stringify(value)); };
    return (path === '/api/export' ? exportHandler : handler)(req, res);
  }
  const filename = path === '/' ? 'index.html' : path.slice(1);
  if (!['index.html','styles.css','app.js','filters.js'].includes(filename)) { res.writeHead(404); res.end(); return; }
  try { res.setHeader('Content-Type', types[extname(filename)]); res.end(await readFile(resolve(root, filename))); }
  catch { res.writeHead(404); res.end(); }
}).listen(process.env.PORT || 3000, '127.0.0.1', () => console.log('Gestor disponible en http://127.0.0.1:' + (process.env.PORT || 3000)));
