import type { Pool } from 'pg';
import type { Query } from './store.ts';

const address = process.env.VAULT_ALERT_URL;
const token = process.env.VAULT_ALERT_SECRET;
let wake: (() => void) | undefined;

// The same transaction that changes entitlement replaces its queued notices.
// An external service can only notify the owner's account. It has no decision API.
export async function queueAlerts(tx: Query, id: string, kind: 'request' | 'claim' | 'takeover' | 'deny' | 'cancel') {
  await tx.rows('DELETE FROM vault_emergency_alerts WHERE emergency=$1', id);
  if (!address || kind === 'deny' || kind === 'cancel') return;
  await tx.rows('INSERT INTO vault_emergency_alerts(emergency,kind,due) VALUES ($1,$2,clock_timestamp())', id, kind);
  if (kind === 'request')
    await tx.rows(
      `INSERT INTO vault_emergency_alerts(emergency,kind,due)
    SELECT id,'reminder',deadline-interval '24 hours' FROM vault_emergency WHERE id=$1`,
      id,
    );
}

export function alertAfterCommit() {
  wake?.();
}

type Alert = { id: string; account: string; kind: string; role: string; deadline: Date };

export function startAlerts(pool: Pool) {
  if (!address && !token) return;
  if (!address || !token || token.length < 43) throw Error('Configure both Vault alert settings.');
  const url = new URL(address);
  const local = url.protocol === 'http:' && ['127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !local) || url.username || url.password || url.search || url.hash)
    throw Error('Use a private HTTPS notification endpoint.');

  async function deliver(row: Alert) {
    let sent = false;
    try {
      const response = await fetch(url, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, 'Idempotency-Key': row.id },
        body: JSON.stringify(row),
      });
      sent = response.ok;
      await response.body?.cancel();
    } catch {
      // Log neither the address nor the provider's response.
    }
    if (sent) await pool.query('DELETE FROM vault_emergency_alerts WHERE id=$1', [row.id]);
    else {
      await pool.query(
        `UPDATE vault_emergency_alerts SET attempts=attempts+1,
        due=clock_timestamp()+interval '30 seconds'*power(2,least(attempts,6)) WHERE id=$1`,
        [row.id],
      );
      console.error('Vault emergency alert delivery failed. Retrying.');
    }
  }

  // The service's single-writer lease admits one dispatcher. Never keep a
  // database transaction open during network delivery or block the owner's decision.
  let running: Promise<void> | undefined;
  const unavailable = () => console.error('Vault emergency alert queue unavailable. Retrying.');
  async function processQueue() {
    try {
      const { rows } =
        await pool.query<Alert>(`SELECT a.id,p.account,a.kind,e.role,e.deadline FROM vault_emergency_alerts a
        JOIN vault_emergency e ON e.id=a.emergency JOIN vault_profiles p ON p.id=e.owner
        WHERE a.due<=clock_timestamp() ORDER BY a.due LIMIT 10`);
      await Promise.all(rows.map((row) => deliver(row).catch(unavailable)));
    } catch {
      unavailable();
    } finally {
      running = undefined;
    }
  }
  wake = () => {
    running ??= processQueue();
  };
  const timer = setInterval(wake, 30000).unref();
  wake();
  return async () => {
    clearInterval(timer);
    wake = undefined;
    await running;
  };
}
