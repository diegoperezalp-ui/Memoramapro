import { createRequire } from 'node:module';
import { groupClients } from '../filters.js';

const require = createRequire(import.meta.url);
const payment = channel => channel === 'transferencia' ? 'Transferencia' : 'Efectivo';
const owner = channel => channel === 'transferencia' ? 'Despacho' : 'Contador';

export function reportTitle(scope) {
  if (scope.status === 'Pendiente' && scope.channel) return 'Pendientes del ' + owner(scope.channel).toLowerCase();
  return 'Lista de clientes';
}
function dateLabel() {
  return new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: 'America/Mexico_City' }).format(new Date());
}
function fieldsFor(section, client) {
  return (section.columns || []).filter(col => col.key !== section.nameColumn && client.fields?.[col.key] != null && client.fields[col.key] !== '');
}
export async function makePdf(data, clients, scope, detail) {
  const { default: PDFDocument } = await import('pdfkit');
  const doc = new PDFDocument({ size: 'A4', autoFirstPage: false, bufferPages: true,
    margins: { top: 55, bottom: 55, left: 45, right: 45 },
    info: { Title: reportTitle(scope), Author: 'Control de clientes' } });
  doc.registerFont('Noto', require.resolve('@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff'));
  doc.registerFont('NotoBold', require.resolve('@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff'));
  const header = () => {
    const width = doc.page.width - 90;
    doc.font('NotoBold').fontSize(10).fillColor('#176c70').text('CONTROL DE CLIENTES', 45, 25, { width });
    doc.moveTo(45, 43).lineTo(45 + width, 43).strokeColor('#d4e4e3').stroke();
    doc.x = 45; doc.y = 58;
  };
  doc.on('pageAdded', header); doc.addPage();
  const ensure = height => { if (doc.y + height > doc.page.height - 65) doc.addPage(); };
  const line = (text, size, font, color, gap = 5) => {
    doc.font(font).fontSize(size).fillColor(color).text(String(text), 45, doc.y, { width: doc.page.width - 90, lineGap: 2 });
    doc.y += gap;
  };
  line(reportTitle(scope), 22, 'NotoBold', '#173a49', 3);
  line(clients.length + ' registros · ' + dateLabel(), 10, 'Noto', '#586f78', 15);
  for (const { section, clients: group } of groupClients(data, clients)) {
    ensure(65); line(section.title + ' · ' + group.length, 13, 'NotoBold', '#176c70', 6);
    for (let i = 0; i < group.length; i++) {
      const c = group[i]; ensure(detail === 'full' ? 60 : 25);
      line((i + 1) + '. ' + c.name, 10, detail === 'full' ? 'NotoBold' : 'Noto', '#203746', 3);
      if (detail === 'full') {
        line(c.status + ' · ' + payment(c.channel), 9, 'Noto', '#527078', 2);
        for (const col of fieldsFor(section, c))
          line(col.label + ' (' + col.key + '): ' + c.fields[col.key], 9, 'Noto', '#354b54', 2);
        doc.y += 7;
      }
    }
    doc.y += 12;
  }
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(i);
    const bottom = doc.page.margins.bottom; doc.page.margins.bottom = 0;
    doc.font('Noto').fontSize(8).fillColor('#647982').text('Página ' + (i + 1) + ' de ' + range.count,
      45, doc.page.height - 34, { width: doc.page.width - 90, align: 'right', lineBreak: false });
    doc.page.margins.bottom = bottom;
  }
  const chunks = [];
  const complete = new Promise((resolve, reject) => {
    doc.on('data', chunk => chunks.push(chunk)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject);
  });
  doc.end(); return complete;
}

export async function makeExcel(data, clients, scope, detail) {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook(); book.creator = 'Control de clientes'; book.created = new Date();
  const used = new Set();
  for (const { section, clients: group } of groupClients(data, clients)) {
    const base = section.title.replace(/[\\/*?:\[\]]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 31) || 'Hoja';
    let name = base, n = 1;
    while (used.has(name.toLowerCase())) { const suffix = ' ' + (++n); name = base.slice(0, 31 - suffix.length) + suffix; }
    used.add(name.toLowerCase());
    const sheet = book.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
    const cols = detail === 'full' ? section.columns : [];
    const headers = detail === 'full' ? cols.map(col => col.label + ' (' + col.key + ')').concat(['Estado', 'Forma de pago', 'Responsable']) : ['Cliente'];
    sheet.addRow(headers);
    for (const c of group) {
      const values = detail === 'full'
        ? cols.map(col => col.key === section.nameColumn ? c.name : String(c.fields?.[col.key] ?? '')).concat([c.status, payment(c.channel), owner(c.channel)])
        : [c.name];
      sheet.addRow(values);
    }
    sheet.getRow(1).eachCell(cell => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF176C70' } };
      cell.alignment = { vertical: 'middle', wrapText: true };
    });
    sheet.getRow(1).height = 30;
    sheet.columns.forEach((col, i) => {
      const max = Math.max(headers[i]?.length || 0, ...group.map(c => {
        const field = detail === 'full' ? cols[i] : null;
        return String(field ? (field.key === section.nameColumn ? c.name : c.fields?.[field.key] ?? '') : i === 0 ? c.name : '').length;
      }));
      col.width = Math.min(55, Math.max(14, max + 2));
    });
    for (let row = 2; row <= sheet.rowCount; row++) {
      if (row % 2 === 0) sheet.getRow(row).eachCell(cell => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F7F5' } }; });
      sheet.getRow(row).alignment = { vertical: 'top', wrapText: true };
    }
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: sheet.rowCount, column: headers.length } };
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}
