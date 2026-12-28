import type { Pool } from 'pg';
import { BenchmarkProviderError, type Reserve } from '../../benchmarks/provider.ts';
import { partitionOf, routeOf } from '../../route/route.ts';
import { GLOBAL_CONTEXT_RESOURCE as sponsor } from '../../semantic/contract/global-context.ts';
import { lockAccountAuthority } from '../access-port.ts';
import { query } from '../benchmark-shared/model.ts';
import { withWritableNoticeRoute } from '../notices.ts';
import { settleCall } from './usage.ts';
import placement from './sponsor-placement.sql';
import reserve from './sponsor-reserve.sql';
import hold from './sponsor-hold.sql';

type Claim = { version_id: string; id: string; route: number; owner_id: string; author_id: string };
export type Leg = 'target' | 'opponent' | 'judge';

// A reservation is a single-use dispatch permit. If its COMMIT acknowledgement
// is lost the adapter never sees a permit, and any committed hold stays visible.
export function sponsorship(pool: Pool, claim: Claim, leg: Leg): Reserve {
  return async (quote) => {
    if (claim.author_id !== quote.accountId || quote.accountId === sponsor.id)
      throw new BenchmarkProviderError('forbidden');
    const id = quote.requestId;
    const maximum = quote.maximumPicoUsd.toString();
    await withWritableNoticeRoute(
      pool,
      sponsor.route,
      async (db) => {
        const author = routeOf(claim.author_id);
        if (author === null || routeOf(claim.owner_id) !== claim.route) throw new BenchmarkProviderError('forbidden');
        const homes = await query<Record<string, unknown>>(db)(placement, {
          sponsor: partitionOf(sponsor.route),
          author: partitionOf(author),
          version: partitionOf(claim.route),
        });
        if (homes.rowCount !== 1) throw new BenchmarkProviderError('unavailable');
        for (const account of new Set([claim.author_id, claim.owner_id])) {
          const state = await lockAccountAuthority(db, routeOf(account)!, account);
          if (state?.kind !== 'actor' || state.state !== 'active' || state.fenced)
            throw new BenchmarkProviderError('forbidden');
        }
        const call = (
          await query<{ day: string }>(db)(reserve, {
            id,
            leg,
            entry: claim.id,
            version: claim.version_id,
            author: claim.author_id,
            route: claim.route,
            owner: claim.owner_id,
            release: quote.releaseId,
            provider: quote.provider,
            model: quote.model,
            output_type: quote.outputType,
            max_input: quote.maxInput,
            max_output: quote.maxOutput,
            input_price: quote.inputPicoUsd?.toString() ?? null,
            output_price: quote.outputPicoUsd?.toString() ?? null,
            maximum,
          })
        ).rows[0];
        if (!call) throw new BenchmarkProviderError('unavailable');
        for (const [scope, limit] of [
          [sponsor.id, quote.dailyPicoUsd],
          [claim.author_id, quote.accountDailyPicoUsd],
        ] as const) {
          const result = await query<Record<string, unknown>>(db)(hold, {
            scope,
            day: call.day,
            maximum,
            cap: limit?.toString() ?? null,
          });
          if (result.rowCount !== 1) throw new BenchmarkProviderError('budget_exceeded');
        }
      },
      Date.now() + 5000,
    );
    return async (usage) => {
      await withWritableNoticeRoute(pool, sponsor.route, (db) => settleCall(db, id, usage), Date.now() + 5000);
    };
  };
}
