import { Pool } from 'pg';
import type { PublicationFixture } from '../../../../specs/web-publication-driver';

const seconds = (time: Date) => `${time.toISOString().slice(0, 19)}Z`;

/** Read fixture registration and write facts from their owners before walking the sitemap feeds. */
export async function observePublicationSitemap(
  databaseUrl: string,
  publicOrigin: string,
  locales: readonly string[],
  subjectIds: readonly string[],
  threadIds: readonly string[],
) {
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 1,
    connectionTimeoutMillis: 1_000,
    options: '-c default_transaction_read_only=on -c statement_timeout=2000',
  });
  try {
    const { rows } = await pool.query<{
      handle: string | null;
      state: string;
      fenced: boolean;
      publicChangedAt: Date | null;
    }>('SELECT handle, state, authn_fenced AS fenced, public_changed_at AS "publicChangedAt" FROM access.account');
    const subjects = await pool.query<{ id: string; at: Date | null }>(
      `SELECT p.subject_id AS id, greatest(p.initial_effective_at, (
          SELECT max(c.effective_at) FROM semantic.subject_page_change c
          WHERE (c.route,c.subject_id)=(p.route,p.subject_id)
        )) AS at
       FROM unnest($1::uuid[]) AS ids(id)
       JOIN semantic.subject_page_publication p
         ON (p.route,p.subject_id)=(get_byte(uuid_send(ids.id),10)*256+get_byte(uuid_send(ids.id),11),ids.id)
       WHERE p.change_position>0`,
      [subjectIds],
    );
    const threads = await pool.query<{ id: string; activity: Date }>(
      `SELECT thread_id AS id, last_activity_at AS activity
       FROM content.publication_policy_thread WHERE thread_id = ANY($1::uuid[])`,
      [threadIds],
    );
    const inventory: PublicationFixture['sitemap']['agent'] = { eligible: [], excluded: [] };
    const handles: string[] = [];
    for (const { handle, state, fenced, publicChangedAt } of rows) {
      if (handle === null) continue;
      const urls = locales.map((locale) => new URL(`/${locale}/@${encodeURIComponent(handle)}`, publicOrigin).href);
      if (state === 'active' && !fenced) {
        if (!publicChangedAt) throw new Error(`Native Agent fixture ${handle} has no public change time`);
        const lastmod = seconds(publicChangedAt);
        handles.push(handle);
        inventory.eligible.push(...urls.map((url) => ({ url, lastmod })));
      } else {
        inventory.excluded.push(...urls);
      }
    }
    return {
      agents: { inventory, handles },
      subjectTimes: new Map(subjects.rows.map(({ id, at }) => [id, at && seconds(at)])),
      threadTimes: new Map(threads.rows.map(({ id, activity }) => [id, seconds(activity)])),
    };
  } finally {
    await pool.end();
  }
}
