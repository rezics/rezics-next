import { createPool } from '../../src/database/pool.ts';
import { requireEvidence } from './evidence.ts';

export function input(key: string) {
  const value = process.env[key];
  requireEvidence(value);
  return value;
}

export function connect(key: string, readonly = false) {
  const url = new URL(input(key));
  requireEvidence(
    (url.protocol === 'postgresql:' || url.protocol === 'postgres:') &&
      url.pathname.length > 1 &&
      (url.hostname || url.searchParams.get('host')) &&
      !url.searchParams.has('options'),
  );
  url.searchParams.set(
    'options',
    '-c timezone=UTC -c datestyle=ISO,YMD -c statement_timeout=5000 -c lock_timeout=500 -c idle_in_transaction_session_timeout=5000' +
      (readonly ? ' -c default_transaction_read_only=on' : ''),
  );
  return createPool(url.toString(), { max: 4, connectionTimeoutMillis: 3000 });
}
