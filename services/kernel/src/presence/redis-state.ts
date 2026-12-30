import type { PresenceWrite } from './store.ts';

// Keep a sequence fence beyond the longest lease, even after a tab sends leave.
export const actorLifetimeMs = 180_000;
const activeClients = 8;
const retainedClients = 64;

type Lease = { channel: string; until: number };
type Client = { id: string; sequence: number; keepUntil: number; leases: Lease[] };
type Actor = { version: number; clients: Client[] };

function expirations(clients: readonly Client[]): Map<string, number> {
  const result = new Map<string, number>();
  for (const client of clients) {
    for (const { channel, until } of client.leases) {
      result.set(channel, Math.max(result.get(channel) ?? 0, until));
    }
  }
  return result;
}

/** Replace one client's set, or advance a privacy revision. One Redis member represents all its clients. */
export function nextActor(
  raw: string | null,
  now: number,
  version: number,
  write?: PresenceWrite,
): { serialized: string; changes: Map<string, number> } | undefined {
  const previous: Actor = raw === null ? { version: -1, clients: [] } : JSON.parse(raw);
  if (version < previous.version || (!write && version === previous.version)) return;
  const clients: Client[] = [];
  const recentChannel = write && 'recent:' + write.accountId;
  let recent: Lease | undefined;
  if (previous.version === version) {
    for (const client of previous.clients) {
      if (client.keepUntil <= now) continue;
      if (write && client.id === write.clientId) {
        if (client.sequence >= write.sequence) return;
        recent = client.leases.find(({ channel, until }) => channel === recentChannel && until > now);
        continue;
      }
      clients.push({ ...client, leases: client.leases.filter(({ until }) => until > now) });
    }
  }
  if (write) {
    const leases = write.leases.map(({ channel, ttlMs }) => ({ channel, until: now + ttlMs }));
    // Leaving a page stops current activity, but it cannot take back when this client was last active.
    // A new privacy version discards all earlier clients, including their recent activity.
    if (recent && !leases.some(({ channel }) => channel === recentChannel)) leases.push(recent);
    const active = (lease: Lease) => lease.channel !== recentChannel;
    if (
      clients.length >= retainedClients ||
      (leases.some(active) && clients.filter((client) => client.leases.some(active)).length >= activeClients)
    )
      throw new Error('Presence client limit');
    clients.push({
      id: write.clientId,
      sequence: write.sequence,
      keepUntil: now + actorLifetimeMs,
      leases,
    });
  }
  const changes = expirations(clients);
  for (const [channel, until] of expirations(previous.clients)) {
    if (!changes.has(channel)) changes.set(channel, 0);
    else if (changes.get(channel) === until) changes.delete(channel);
  }
  return { serialized: JSON.stringify({ version, clients }), changes };
}
