import { createHash } from 'node:crypto';

export function workflowId(operation: string, parts: readonly string[]): string {
  const digest = createHash('sha256').update(parts.join('\0')).digest('hex').slice(0, 32);
  return `${operation}:${digest}`;
}

export function managerRemovalWorkflow(operationId: string) {
  return workflowId('realm:remove-member', [operationId]);
}
