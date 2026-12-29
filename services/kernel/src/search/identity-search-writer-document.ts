import { facetProperties, relationFacetProperty } from '@rezics/filter';
import { CommandUnavailableError, type CommandTransaction } from '../command/command.ts';
import { readNativeSearchCollectionCount } from '../library/listing-counts.ts';
import type { Partition } from '../partition/partition.ts';
import { readNativeSearchPublicRating } from '../rating/search-rating-reads.ts';
import { identityErasureRoles } from '../semantic/erasure-producer.ts';
import type { IdentityJobRef, IdentityNativeReceipt } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import type { CanonicalStatementInput } from '../semantic/contract/identity-epoch-ports.ts';
import {
  creditSearchProperties,
  readCanonicalIndexStatements,
  readCanonicalIndexSubject,
  readCanonicalStatementCount,
  readCanonicalStatementPresence,
} from '../semantic/identity-search-document.ts';
import { activeRelease, readRelease } from '../semantic/definition-release-read.ts';
import { withReadTransaction } from '../semantic/read.ts';
import { bookCharacterPostings } from './book-character-index.ts';
import type { CreditSearchIndexProjection } from './credit-search.ts';
import { documentActions, type IndexAction, type SubjectDocument } from './document.ts';
import type { SearchReceivingConfiguration } from './identity-receiving-native.ts';
import { subjectPartition, type IndexedSubject } from './source.ts';

export async function verifyCanonicalIdentityDocumentAtDispatch(
  tx: CommandTransaction,
  document: SubjectDocument,
  configuration: SearchReceivingConfiguration,
  statementInput: CanonicalStatementInput | undefined,
) {
  const { id, partition } = document;
  if (!statementInput && (await readCanonicalStatementPresence(tx, id)).rowCount) return false;
  const rating = await readNativeSearchPublicRating(tx, partition, id);
  const count = await readNativeSearchCollectionCount(tx, partition, id);
  const runtime = await activeRelease(tx, 'native');
  if (!runtime) return false;
  let characters: string[] = [];
  if (statementInput) {
    const header = await readCanonicalIndexSubject(tx, partition, id);
    if (!header || header.currentRelease !== statementInput.release || header.type !== document.type) return false;
    const release =
      runtime.digest === statementInput.release ? runtime.release : await readRelease(tx, statementInput.release);
    if (!release) return false;
    const current = await readCanonicalIndexStatements(
      tx,
      configuration.pool,
      header,
      configuration.routeKey,
      statementInput.keys,
      release,
      runtime,
    );
    if (current?.proof.digest !== statementInput.digest) return false;
    characters = bookCharacterPostings({ type: header.type, statements: current.statements });
  }
  const relations = facetProperties(runtime.release, [document.type]).filter((property) =>
    relationFacetProperty(runtime.release, property),
  );
  return (
    document.rating_score === rating?.score &&
    document.rating_prior_epoch === rating?.priorEpoch &&
    document.public_collection_count === count &&
    JSON.stringify(document.relation_facet_overflow ?? []) === JSON.stringify([...relations, ...characters])
  );
}

type Terms = Pick<IndexedSubject, 'labels' | 'aliases' | 'descriptions'>;
export type PreparedIdentityIndexDocument = Readonly<{
  document: SubjectDocument;
  statementInput?: CanonicalStatementInput;
  roles: Awaited<ReturnType<typeof identityErasureRoles>>;
  compare(tx: CommandTransaction, close: IdentityNativeReceipt): Promise<void>;
}>;

export async function prepareCanonicalIdentityDocument(
  configuration: SearchReceivingConfiguration,
  job: IdentityJobRef,
  subject: string,
  loadTerms: (tx: CommandTransaction) => Promise<Readonly<{ home: Partition; terms: Terms }> | null>,
  deadline: number,
  normalize: (actions: readonly IndexAction[]) => Promise<IndexAction[]>,
): Promise<PreparedIdentityIndexDocument | null> {
  const { pool } = configuration;
  const partition = subjectPartition(subject);
  const input = await withReadTransaction(
    pool,
    async (tx) => {
      const captured = await loadTerms(tx);
      if (!captured || captured.home.partitionNo !== partition) return null;
      const { terms, home } = captured;
      const statementKeys = await readCanonicalStatementCount(tx, subject);
      if (statementKeys === null) return null;

      const header = await readCanonicalIndexSubject(tx, partition, subject);
      if (!header?.currentRelease) return null;
      const runtime = await activeRelease(tx, 'native');
      if (!runtime) return null;
      const release =
        runtime.digest === header.currentRelease ? runtime.release : await readRelease(tx, header.currentRelease);
      if (!release) return null;
      const selected = statementKeys
        ? await readCanonicalIndexStatements(tx, pool, header, configuration.routeKey, statementKeys, release, runtime)
        : null;
      if (statementKeys && !selected) return null;
      const publicRating = await readNativeSearchPublicRating(tx, partition, subject);
      const count = await readNativeSearchCollectionCount(tx, partition, subject);
      const creditProperties = creditSearchProperties(release, header.type, header.currentRelease);
      const credit: CreditSearchIndexProjection =
        selected?.credit ?? (creditProperties.length ? { state: 'complete', names: [] } : { state: 'unsupported' });
      const indexed: IndexedSubject = {
        id: subject,
        type: header.type,
        visibility: 'visible',
        redirect: null,
        securityRevision: Number(header.securityRevision),
        ...terms,
        statements: selected?.statements ?? [],
        relationFacetOverflow: facetProperties(runtime.release, [header.type]).filter((property) =>
          relationFacetProperty(runtime.release, property),
        ),
        ...(publicRating && { publicRating }),
      };
      const position = home.position;
      const actions = documentActions(
        { partition, position, subjects: [indexed], creditSearch: new Map([[subject, credit]]) },
        [subject],
        new Map([[subject, count]]),
      );
      const roles = await identityErasureRoles(pool, job.jobId);
      return { epoch: home.epoch, position, runtime, actions, roles, statementInput: selected?.proof };
    },
    deadline,
  );
  if (!input) return null;
  const [action] = await normalize(input.actions);
  if (action?.op !== 'index' || action.id !== subject)
    throw new TypeError('Canonical Search projection lost its original');
  return {
    document: action.document,
    roles: input.roles,
    ...(input.statementInput && { statementInput: input.statementInput }),
    async compare(tx, close) {
      // A moved component needs a fresh Source snapshot on the next durable Search turn.
      if (close.partition !== partition || close.epoch !== input.epoch || close.position !== input.position + 1n)
        throw new CommandUnavailableError('contention', partition);
      const release = await activeRelease(tx, 'native');
      if (release?.digest !== input.runtime.digest || release.head !== input.runtime.head)
        throw new CommandUnavailableError('contention', partition);
    },
  };
}
