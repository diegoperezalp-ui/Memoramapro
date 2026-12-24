export const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function dateKey(value) {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return values.year + '-' + values.month + '-' + values.day;
}

export function filterClients(data, scope = {}) {
  const query = normalize(scope.query || '');
  return data.clients.filter(c =>
    (!scope.section || scope.section === 'all' || c.section === scope.section) &&
    (!scope.status || c.status === scope.status) &&
    (!scope.channel || c.channel === scope.channel) &&
    (!scope.dateFrom && !scope.dateTo || (() => {
      const date = scope.dateField === 'payment' ? c.paidAt : c.updatedAt || c.createdAt;
      const key = dateKey(date);
      return Boolean(key) && (!scope.dateFrom || key >= scope.dateFrom) && (!scope.dateTo || key <= scope.dateTo);
    })()) &&
    (!query || normalize([c.name, ...Object.values(c.fields || {})].join(' ')).includes(query))
  );
}

export function groupClients(data, clients) {
  return data.sections.map(section => ({
    section, clients: clients.filter(c => c.section === section.id)
  })).filter(group => group.clients.length);
}
