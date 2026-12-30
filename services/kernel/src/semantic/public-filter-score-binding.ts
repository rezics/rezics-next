import { isDeepStrictEqual } from 'node:util';
import type readBootstrap from './public-filter-source-binding-bootstrap.sql';
import type { PublicSourceBootstrap } from './public-filter-source-binding.ts';
import type { PublicFilterQueriedObservation } from './source-binding-port.ts';

type BootstrapRow = NonNullable<Awaited<ReturnType<typeof readBootstrap.run>>>;

/** A completed independent enrollment has both cursors and a sealed native root. */
export function hasSealedBaseline(row: BootstrapRow) {
  return (
    row.account_after === 4096 &&
    row.coverage_after === 4096 &&
    row.coverage_sealed === true &&
    row.coverage_generation !== null &&
    row.coverage_root !== null
  );
}

/** First cannot finish adoption or substitute the build locator for the
 * observation assigned at EOF. The caller still checks live serving coverage. */
export function ownsScoreDelivery(
  { row, bootstrap }: { row: BootstrapRow; bootstrap: PublicSourceBootstrap },
  retained: { queried: PublicFilterQueriedObservation; covered: PublicSourceBootstrap['covered']; execution: unknown },
) {
  const { snapshot } = retained.queried;
  return (
    row.state === 'adopted' &&
    row.queried === snapshot.observation &&
    row.publication_job === null &&
    (row.coverage_publication !== null ||
      (row.publication_observation === null && row.publication_execution === null && hasSealedBaseline(row))) &&
    snapshot.kind === 'prepared' &&
    snapshot.generation === 1n &&
    snapshot.build === bootstrap.id &&
    retained.execution === null &&
    isDeepStrictEqual(retained.covered, bootstrap.covered)
  );
}
