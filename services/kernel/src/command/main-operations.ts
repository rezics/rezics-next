/** The installed Main protocol supports only this direct, own-account journey.
 * An exposure tag alone cannot add a route or authorize a new command. */
type ProgressOperation = readonly [
  id: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH',
  action: 'progress_session:list' | 'progress_session:read' | 'progress_session:create' | 'progress_session:update',
  command?: string,
];

const operations: readonly ProgressOperation[] = [
  ['progress_session.create', 'POST', 'progress_session:create', 'progress_session.start'],
  ['progress_session.record', 'POST', 'progress_session:update', 'progress_session.record'],
  ['progress_session.complete', 'POST', 'progress_session:update', 'progress_session.complete'],
  ['progress_session.abandon', 'POST', 'progress_session:update', 'progress_session.abandon'],
  ['progress_session.reopen', 'POST', 'progress_session:update', 'progress_session.reopen'],
  ['progress_session.retire', 'POST', 'progress_session:update', 'progress_session.retire'],
  ['progress_session.read', 'GET', 'progress_session:read'],
  ['progress_session.list', 'GET', 'progress_session:list'],
  ['progress_session.discovery', 'GET', 'progress_session:list'],
  ['progress_session.units', 'GET', 'progress_session:read'],
  ['progress_session.changes', 'GET', 'progress_session:read'],
  ['progress_session_journal.read', 'GET', 'progress_session:read'],
  ['progress_session_journal.update', 'PATCH', 'progress_session:update', 'progress_session.journal'],
  ['hosted_reading.list', 'GET', 'progress_session:list'],
  ['hosted_reading.get', 'GET', 'progress_session:list'],
  ['hosted_reading.metadata', 'GET', 'progress_session:list'],
  ['hosted_reading.save', 'PUT', 'progress_session:update', 'library.hosted_reading.save'],
  ['hosted_reading.clear', 'POST', 'progress_session:update', 'library.hosted_reading.clear'],
];

const routes = new Map(operations.map((op) => [op[0], op]));
const actions = new Map<string, string>();
for (const [, , action, command] of operations) if (command) actions.set(command, action);

export function mainAction(command: string): string | undefined {
  return actions.get(command);
}

export function mainOperationIds(): string[] {
  return [...routes.keys()];
}

export function mainOperation(method: string, detail: Record<string, unknown> | undefined) {
  if (detail?.['x-exposure'] !== 'gate:reading_progress' || typeof detail.operationId !== 'string') return;
  const operation = routes.get(detail.operationId);
  if (operation && operation[1] === method && operation[2] === detail['x-action'])
    return { command: operation[3] ?? null };
}
