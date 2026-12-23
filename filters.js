export const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function filterClients(data, scope = {}) {
  const query = normalize(scope.query || '');
  return data.clients.filter(c =>
    (!scope.section || scope.section === 'all' || c.section === scope.section) &&
    (!scope.status || c.status === scope.status) &&
    (!scope.channel || c.channel === scope.channel) &&
    (!query || normalize([c.name, ...Object.values(c.fields || {})].join(' ')).includes(query))
  );
}

export function groupClients(data, clients) {
  return data.sections.map(section => ({
    section, clients: clients.filter(c => c.section === section.id)
  })).filter(group => group.clients.length);
}
