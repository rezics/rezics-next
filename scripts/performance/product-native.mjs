// The mounted Kernel fixture owns the isolated population. Keep all credentials in memory.
import { cut } from './mixed-create-receipts.mjs';
import { prepareBlock, productCommandKey, readAcrossPublication } from './product-journeys.mjs';
import { audit } from './product-publication.mjs';
import * as consumers from '../../services/kernel/src/search/consumer-name.ts';

export async function nativeProductBlock(pool, prefix, origin, fixture, rate) {
  const block = await prepareBlock(origin, fixture, rate);
  const before = await readCut(pool, fixture.blockId);
  let report;
  const window = await readAcrossPublication(block.openBook, async () => {
    report = await block.run();
    // Keep the foreground measurements even if the separate database or Search probes fail.
    const failures = report.rows.flatMap(({ name, error, dispatchedMs }, index) =>
      error || dispatchedMs === null ? [{ index, name, error: error ?? 'unissued' }] : [],
    );
    console.info(
      'Product arrivals',
      JSON.stringify({
        rate,
        complete: report.complete,
        milestones: report.milestones,
        scopes: report.wikiViews,
        failures,
        wikiFailures: report.wikiVisits.filter(({ index }) => report.rows[index].error).slice(0, 3),
      }),
    );
    // One observation before the 15 s deadline. Never retry a foreground request or missing hit.
    if (report.bookWrite) await Bun.sleep(Math.max(0, report.bookWrite.startedAtMs + 8000 - Date.now()));
    const db = await pool.connect();
    try {
      return await audit(db, before, report, {
        origin,
        prefix,
        consumers,
        key: productCommandKey(fixture.blockId, 'create', 0),
        actorId: fixture.accounts[0].id,
      });
    } finally {
      db.release(true);
    }
  });
  console.info('Product publication', JSON.stringify(window));
  return {
    issued: report.rows.filter((row) => row.dispatchedMs !== null).length,
    correct: report.rows.filter((row) => row.completedMs !== null && row.error === undefined).length,
    timely: Object.values(report.complete).reduce((count, lane) => count + lane.timely, 0),
    published: window.publication.complete,
    continued: window.searchWindow.complete,
  };
}

async function readCut(pool, capture) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const before = await cut(db, capture);
    await db.query('COMMIT');
    return before;
  } finally {
    db.release(true);
  }
}
