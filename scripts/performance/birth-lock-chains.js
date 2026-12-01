import { isDeepStrictEqual } from 'node:util';

/** A pg_blocking_pids edge can lead to an earlier waiter. Require an independent granted lock. */
export function classifyBirthLockSample(sample) {
  if (
    typeof sample.database !== 'string' ||
    !/^[1-9]\d*$/.test(sample.database) ||
    !Array.isArray(sample.edges) ||
    !Array.isArray(sample.locks) ||
    !Array.isArray(sample.activity)
  ) {
    throw new TypeError('Expected the two-hop birth-lock sample');
  }
  const activities = new Map(sample.activity.map((row) => [row.pid, row]));
  const requests = (pid) => sample.locks.filter((row) => row.pid === pid && row.granted === false);
  const peers = (pid, tag) => sample.locks.filter((row) => row.pid === pid && isDeepStrictEqual(row.tag, tag));
  const chains = [];
  for (const root of sample.edges.filter((edge) => edge.depth === 1)) {
    const waiter = activities.get(root.pid);
    const birth = requests(root.pid).find(
      ({ tag, mode }) =>
        tag.type === 'advisory' &&
        mode === 'ExclusiveLock' &&
        tag.database === sample.database &&
        tag.classid === '1381646688' &&
        tag.objsubid === 2 &&
        /^(?:[0-9]|[1-5][0-9]|6[0-3])$/.test(tag.objid),
    );
    if (
      !birth ||
      waiter?.app !== 'capacity-http' ||
      waiter.wait_event_type !== 'Lock' ||
      waiter.wait_event !== 'advisory'
    ) {
      chains.push({ waiter: root.pid, observation: 'unresolved waiter' });
      continue;
    }
    const base = { waiter: root.pid, stripe: Number(birth.tag.objid), waitStart: birth.waitstart };
    if (!root.blockers.length) chains.push({ ...base, observation: 'unresolved first edge' });
    for (const pid of new Set(root.blockers)) {
      const holder = activities.get(pid);
      const candidates = peers(pid, birth.tag).filter((lock) => ['ExclusiveLock', 'ShareLock'].includes(lock.mode));
      const row = { ...base, firstPid: pid, firstRole: holder?.app ?? null, firstQuery: holder?.query_id ?? null };
      if (!candidates.some((lock) => lock.granted)) {
        chains.push({
          ...row,
          observation: candidates.some((lock) => !lock.granted) ? 'queued predecessor' : 'unresolved first edge',
        });
        continue;
      }
      const second = sample.edges.find((edge) => edge.depth === 2 && edge.pid === pid);
      const waits = requests(pid);
      if (!second?.blockers.length || !waits.length || holder?.wait_event_type !== 'Lock') {
        const noWait =
          second?.blockers.length === 0 &&
          waits.length === 0 &&
          holder?.state != null &&
          holder.wait_event_type !== 'Lock';
        chains.push({
          ...row,
          observation: noWait
            ? 'granted birth lock; no second heavyweight wait observed'
            : 'granted birth lock; unresolved second edge',
        });
        continue;
      }
      for (const next of new Set(second.blockers)) {
        const downstream = activities.get(next);
        const secondRow = {
          ...row,
          secondPid: next,
          secondRole: downstream?.app ?? null,
          secondQuery: downstream?.query_id ?? null,
        };
        const xid = waits.find(
          (l) =>
            l.tag.type === 'transactionid' &&
            l.tag.xid != null &&
            l.mode === 'ShareLock' &&
            holder.wait_event === 'transactionid' &&
            peers(next, l.tag).some((v) => v.granted && v.mode === 'ExclusiveLock'),
        );
        if (xid) {
          chains.push({
            ...secondRow,
            observation: 'granted birth lock; blocked on granted transaction ID',
            xid: xid.tag.xid,
            relation: null,
          });
          continue;
        }
        const queued = waits.find((lock) => {
          if (!['transactionid', 'advisory'].includes(lock.tag.type)) return false;
          const sameTag = peers(next, lock.tag);
          return (
            !sameTag.some((peer) => peer.granted) &&
            sameTag.some(
              (peer) =>
                (lock.mode === 'ShareLock' && peer.mode === 'ExclusiveLock') ||
                (lock.mode === 'ExclusiveLock' && ['ShareLock', 'ExclusiveLock'].includes(peer.mode)),
            )
          );
        });
        const requested = waits.map((l) => ({ tag: l.tag, mode: l.mode, relation: l.relation_name ?? null }));
        chains.push({
          ...secondRow,
          observation: queued
            ? 'granted birth lock; queued second predecessor'
            : 'granted birth lock; unclassified second edge',
          requested,
        });
      }
    }
  }
  return { start: sample.start, end: sample.end, truncated: sample.truncated, chains };
}
