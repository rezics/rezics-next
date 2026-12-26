import { DAY, RemoteError, retryTime, type Kernel, type Room, type Schedule, type Source } from './model.ts';
import { Store, type Watch } from './store.ts';

export function digestDelay(schedule: Schedule) {
  return schedule === 'daily' ? DAY : schedule === 'weekly' ? 7 * DAY : 0;
}

// An implicit follow from /share or a publication never changes an explicit digest preference.
export function follow(state: Store, room: Room, source: Source, now: number, schedule?: Schedule) {
  const existing = state.one<Watch>(
    'SELECT * FROM watches WHERE chat=? AND topic=? AND kind=? AND source=?',
    room.chat,
    room.topic,
    source.kind,
    source.id,
  );
  if (existing) {
    if (schedule) {
      state.run(
        'UPDATE watches SET language=?,schedule=?,digest=? WHERE id=?',
        room.language ?? 'en',
        schedule,
        existing.schedule === schedule ? existing.digest : now + digestDelay(schedule),
        existing.id,
      );
    }
    return true;
  }
  if (
    state.one('SELECT 1 FROM watches WHERE chat=? LIMIT 1 OFFSET 63', room.chat) ||
    state.one('SELECT 1 FROM watches WHERE chat=? AND topic=? LIMIT 1 OFFSET 11', room.chat, room.topic)
  )
    return false;
  const cadence = schedule ?? 'live';
  state.run(
    'INSERT INTO watches(chat,topic,language,kind,source,schedule,start,since,poll,digest) VALUES(?,?,?,?,?,?,?,?,?,?)',
    room.chat,
    room.topic,
    room.language ?? 'en',
    source.kind,
    source.id,
    cadence,
    now,
    now,
    now,
    now + digestDelay(cadence),
  );
  return true;
}

// Each poll handles one bounded page. Keep the old lower bound through restarts and cursor renewal.
// The short overlap accounts for timestamp ties and commits that raced the first page.
export async function scan(state: Store, api: Kernel, now: number) {
  const watch = state.one<Watch>('SELECT * FROM watches WHERE poll<=? ORDER BY poll,id LIMIT 1', now);
  if (!watch) return false;
  try {
    const result = await api.page({ kind: watch.kind, id: watch.source }, watch.cursor ?? undefined);
    state.atomic(() => {
      let older = false;
      for (const entry of result.items) {
        if (entry.time < watch.since) {
          if (!entry.pinned) older = true;
          continue;
        }
        state.run(
          `INSERT OR IGNORE INTO pending(watch,postId,threadId,parentId,time)
          SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM sent WHERE chat=? AND topic=? AND postId=?)`,
          watch.id,
          entry.postId,
          entry.threadId,
          entry.parentId,
          entry.time,
          watch.chat,
          watch.topic,
          entry.postId,
        );
      }
      const head = watch.scan ?? now;
      if (result.next && !older) {
        state.run(
          'UPDATE watches SET scan=?,cursor=?,poll=?,failures=0 WHERE id=?',
          head,
          result.next,
          now + 250,
          watch.id,
        );
      } else {
        state.run(
          'UPDATE watches SET since=?,scan=NULL,cursor=NULL,poll=?,failures=0 WHERE id=?',
          Math.max(watch.start, head - 120_000),
          now + (watch.schedule === 'live' ? 45_000 : 15 * 60_000),
          watch.id,
        );
      }
    });
  } catch (error) {
    if (!(error instanceof RemoteError)) throw error;
    if (error.status === 400 && watch.cursor) {
      state.run('UPDATE watches SET scan=NULL,cursor=NULL,poll=? WHERE id=?', now + 2_000, watch.id);
    } else if (error.transient || error.status === 401 || error.status === 403) {
      state.run(
        'UPDATE watches SET failures=failures+1,poll=? WHERE id=?',
        retryTime(Date.now(), watch.failures, error),
        watch.id,
      );
    } else {
      state.stopWatch(watch, now);
    }
  }
  return true;
}
