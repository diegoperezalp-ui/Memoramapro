import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, writeFile, readFile, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

async function withFile(bytes, run) {
  const dir = await mkdtemp(join(tmpdir(), 'clientes-'));
  const file = join(dir, 'registro.sqlite');
  try {
    if (bytes) await writeFile(file, bytes);
    return await run(file);
  } finally {
    try { await unlink(file); } catch {}
    try { await rmdir(dir); } catch {}
  }
}

export async function decodeDatabase(bytes) {
  return withFile(bytes, file => {
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      const sections = db.prepare('SELECT data FROM sections ORDER BY sort_order').all().map(r => JSON.parse(r.data));
      const clients = db.prepare('SELECT data FROM clients ORDER BY sort_order').all().map(r => JSON.parse(r.data));
      const result = { sections, clients };
      const workbook = db.prepare("SELECT value FROM metadata WHERE key = 'workbook'").get();
      if (workbook) result.workbook = JSON.parse(workbook.value);
      const recentChanges = db.prepare("SELECT value FROM metadata WHERE key = 'recentChanges'").get();
      result.recentChanges = recentChanges ? JSON.parse(recentChanges.value) : [];
      return result;
    } finally { db.close(); }
  });
}

export async function encodeDatabase(data) {
  return withFile(null, async file => {
    const db = new DatabaseSync(file);
    try {
      db.exec(`
        CREATE TABLE sections (id TEXT PRIMARY KEY, sort_order INTEGER NOT NULL, data TEXT NOT NULL);
        CREATE TABLE clients (
          id TEXT PRIMARY KEY, section_id TEXT NOT NULL, sort_order INTEGER NOT NULL,
          name TEXT NOT NULL, status TEXT NOT NULL, payment_method TEXT NOT NULL,
          fields TEXT NOT NULL, data TEXT NOT NULL
        );
        CREATE INDEX clients_section ON clients(section_id);
        CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        BEGIN;
      `);
      const section = db.prepare('INSERT INTO sections VALUES (?, ?, ?)');
      data.sections.forEach((s, i) => section.run(s.id, i, JSON.stringify(s)));
      const client = db.prepare('INSERT INTO clients VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
      data.clients.forEach((c, i) => client.run(c.id, c.section, i, c.name, c.status, c.channel, JSON.stringify(c.fields || {}), JSON.stringify(c)));
      if (data.workbook) db.prepare('INSERT INTO metadata VALUES (?, ?)').run('workbook', JSON.stringify(data.workbook));
      if (data.recentChanges?.length) db.prepare('INSERT INTO metadata VALUES (?, ?)').run('recentChanges', JSON.stringify(data.recentChanges));
      db.exec('COMMIT');
    } finally { db.close(); }
    return readFile(file);
  });
}
