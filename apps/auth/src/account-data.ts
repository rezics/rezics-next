import { securityActivityKinds, securityResponseLimits as limits } from '@rezics/auth-contract';
import { authPostBounded } from './api';
import { isDeveloperInventory } from './developer-apps';
import { parseInventoryPage } from './security-inventory';

export type DataCategory = 'activity' | 'connections' | 'apps';
export type DataRequest = { account_id: string; category: DataCategory; cursor?: string };
type DataResponse =
  | { kind: 'ready'; json: string; next: string | null }
  | { kind: 'signed-out' | 'denied' | 'changed' | 'limited' | 'expired' | 'failed' };
export type DataSource = (input: DataRequest, signal: AbortSignal) => Promise<DataResponse>;

function record(value: unknown, count: number): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === count;
}

function utc(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length === 24 &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value
  );
}

function validItems({ category, account_id }: DataRequest, items: unknown): boolean {
  if (!Array.isArray(items)) return false;
  if (category === 'apps') {
    return isDeveloperInventory({ account_id, apps: items }) && items.every((row) => record(row, 9));
  }
  if (items.length > limits.selectedPage) return false;
  if (category === 'activity') {
    return items.every(
      (row, index) =>
        record(row, 2) &&
        utc(row.at) &&
        securityActivityKinds.some((kind) => kind === row.kind) &&
        (!index || row.at <= items[index - 1].at),
    );
  }
  const page = parseInventoryPage('consents', { consents: items, next: null });
  return (
    page.kind === 'ready' &&
    items.every((row) => record(row, 6) && typeof row.status === 'string') &&
    page.rows.every(
      (row) =>
        row.client_id.length <= limits.id &&
        (row.display_name === null || row.display_name.length <= limits.displayName) &&
        row.granted.every((scope) => scope.length <= limits.scope && /^[\x21\x23-\x5b\x5d-\x7e]+$/.test(scope)),
    )
  );
}

// A download must contain exactly the requested projection. Reject unexpected data even on nested rows.
export function parseAccountData(input: DataRequest, body: unknown): DataResponse {
  const failure = { kind: 'failed' } as const;
  if (!record(body, 2) || !record(body.file, 7)) return failure;
  const { file, next } = body;
  if (file.account_id !== input.account_id) return { kind: 'changed' };
  if (
    file.format !== 'rezics-auth' ||
    file.version !== 1 ||
    file.category !== input.category ||
    !utc(file.exported_at) ||
    file.has_more !== (next !== null) ||
    (next !== null &&
      (input.category !== 'connections' ||
        typeof next !== 'string' ||
        next === input.cursor ||
        next.length > limits.cursor ||
        !/^[A-Za-z0-9_-]{40,}$/.test(next))) ||
    !validItems(input, file.items)
  )
    return failure;
  return { kind: 'ready', json: JSON.stringify(file), next };
}

export const requestAccountData: DataSource = async (input, signal) => {
  const result = await authPostBounded('/account-data', input, 4 * 1024 * 1024, signal);
  if (result.ok) return parseAccountData(input, result.body);
  if (result.status === 401) return { kind: 'signed-out' };
  if (result.status === 403) return { kind: 'denied' };
  if (result.status === 409) return { kind: 'changed' };
  if (result.status === 429) return { kind: 'limited' };
  if (input.cursor && (result.status === 400 || result.status === 410)) return { kind: 'expired' };
  return { kind: 'failed' };
};

// A browser may silently block the request. The page never reports that a file was saved.
export function downloadAccountData(json: string, filename: string): boolean {
  const link = document.createElement('a');
  if (!('download' in link)) return false;
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  try {
    link.href = url;
    link.download = filename;
    link.hidden = true;
    document.body.appendChild(link);
    link.click();
    return true;
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
