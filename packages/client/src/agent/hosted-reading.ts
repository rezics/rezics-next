import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import type { KernelClient } from '../index.ts';
import { bookmarkTools } from './hosted-bookmarks.ts';
import {
  chapterTools,
  checkAddress,
  checkTarget,
  hostedAddress,
  hostedId,
  readText,
  sameSource,
  textPosition,
} from './hosted-chapters.ts';
import { checkPage, confirmed, invalid, page, readBack, uncertain, unexpected } from './library-requests.ts';
import { closed, command, result, tool, type AgentContext } from './runtime.ts';

const savedRevision = t.String({ pattern: '^[1-9][0-9]{0,18}$' });
const observedRevision = t.Union([savedRevision, t.Literal('0')]);
const subject = { subjectId: hostedId };
const saved = { ...subject, expectedRevision: savedRevision };
type Address = Static<typeof hostedAddress>;
type Metadata = NonNullable<Awaited<ReturnType<KernelClient['libraryHostedReading']['metadata']['get']>>['data']>;
type Saved = Extract<Metadata, { state: 'saved' }>;

function validRevision(value: string, empty = false) {
  return Value.Check(empty ? observedRevision : savedRevision, value) && BigInt(value) <= 9_223_372_036_854_775_807n;
}

function sameAddress(a: Address, b: Address) {
  return (
    sameSource(a, b) &&
    a.documentPosition?.blockId === b.documentPosition?.blockId &&
    a.documentPosition?.offset === b.documentPosition?.offset
  );
}

// Metadata pages must never forward a body or a withheld title, even on a malformed response.
function describe(address: Address, metadata: Saved['metadata']) {
  const { availability, occurrenceId, kind } = metadata;
  if (!checkAddress(address) || occurrenceId !== address.occurrenceId) unexpected();
  if (availability === 'unavailable') return { availability, occurrenceId, kind };
  if (
    availability !== 'available' ||
    kind !== 'chapter' ||
    !Number.isSafeInteger(metadata.position) ||
    metadata.position < 0
  )
    unexpected();
  checkTarget(address, occurrenceId, metadata.target, metadata.bodyLanguage);
  const { title, parentId, position, bodyLanguage } = metadata;
  return { availability, occurrenceId, kind, title, parentId, position, ...(bodyLanguage && { bodyLanguage }) };
}

function describeSave({ subjectId, revision, address, metadata }: Omit<Saved, 'state'>) {
  if (!Value.Check(hostedId, subjectId) || !validRevision(revision)) unexpected();
  return { subjectId, revision, address, metadata: describe(address, metadata) };
}

export function hostedReadingTools(context: AgentContext) {
  const endpoint = () => context.kernel().libraryHostedReading;
  async function metadata(subjectId: string) {
    const row = result(await endpoint().metadata.get({ query: { subjectId } }));
    if (row.subjectId !== subjectId || !validRevision(row.revision, row.state === 'none')) unexpected();
    if (row.state === 'none') return { state: row.state, subjectId, revision: row.revision };
    if (row.state !== 'saved') unexpected();
    return { state: row.state, ...describeSave(row) };
  }

  return [
    ...chapterTools(context),
    ...bookmarkTools(context),
    tool(
      'library_hosted_list',
      'Page private saved checkpoints in activity order, without chapter bytes. Keep the address and string revision of each save. Follow next as cursor with the same limit.',
      t.Object(page, closed),
      async ({ limit = 6, ...rest }) => {
        const query = { ...rest, limit };
        const data = result(await endpoint().checkpoints.get({ query }));
        checkPage(data.items, data.nextCursor, query);
        return {
          items: data.items.map((row) => ({ ...describeSave(row), activityAt: row.activityAt })),
          next: data.nextCursor,
        };
      },
      { access: 'private', operations: ['hosted_reading.list'] },
    ),
    tool(
      'library_hosted_metadata',
      'Check one private checkpoint without opening its text. Keep revision as a string even for none. Unavailable metadata preserves the saved address. Never substitute a newer release.',
      t.Object(subject, closed),
      ({ subjectId }) => metadata(subjectId),
      { access: 'private', operations: ['hosted_reading.metadata'] },
    ),
    tool(
      'library_hosted_resume',
      'Resume only the reviewed checkpoint using its exact address and string expectedRevision. Read from the saved block or chapter start. Repeat with next as position. Stop on a changed or cleared save, withheld chapter or missing block. No progress is written.',
      t.Object({ ...saved, address: hostedAddress, position: textPosition }, closed),
      async ({ subjectId, expectedRevision, address, position }) => {
        if (!validRevision(expectedRevision) || !checkAddress(address)) invalid('Choose one exact saved checkpoint.');
        const row = result(await endpoint().get({ query: { subjectId } }));
        if (row.subjectId !== subjectId || !validRevision(row.revision, row.state === 'none')) unexpected();
        const { revision } = row;
        if (row.state === 'none') return { state: 'none', subjectId, revision, next: null };
        if (row.state !== 'saved' || !checkAddress(row.address)) unexpected();
        if (revision !== expectedRevision || !sameAddress(row.address, address))
          return { state: 'changed', subjectId, revision, next: null };
        const { resume } = row;
        const metadata = describe(address, resume);
        const selection = { state: row.state, subjectId, revision, address, metadata };
        if (resume.availability === 'unavailable') return { ...selection, next: null };
        const { documentPosition, ...source } = address;
        return { ...selection, ...(await readText(source, resume.document, documentPosition, position)) };
      },
      { access: 'private', operations: ['hosted_reading.get'] },
    ),
    tool(
      'library_hosted_save',
      'Confirm one exact chapter address with documentPosition set to a reviewed block and offset, or null for chapter start. Use the observed string expectedRevision, including after a clear. Verify against current metadata. A receipt alone can be old.',
      t.Object({ ...subject, ...confirmed, expectedRevision: observedRevision, address: hostedAddress }, closed),
      async ({ subjectId, key, expectedRevision, address }) => {
        if (!validRevision(expectedRevision, true) || !checkAddress(address))
          invalid('Review the checkpoint revision and address.');
        const receipt = result(await endpoint().put({ ...address, subjectId, expectedRevision }, command(key)));
        if (
          receipt.subjectId !== subjectId ||
          !validRevision(receipt.revision) ||
          receipt.revision === expectedRevision ||
          !checkAddress(receipt.address) ||
          !sameAddress(receipt.address, address)
        )
          uncertain();
        const saved = { subjectId, revision: receipt.revision, address };
        return readBack(
          saved,
          () => metadata(subjectId),
          (current) =>
            current.state === 'saved' && current.revision === receipt.revision && sameAddress(current.address, address),
        );
      },
      { access: 'draft', operations: ['hosted_reading.save', 'hosted_reading.metadata'] },
      'replace',
    ),
    tool(
      'library_hosted_clear',
      'Confirm clearing the exact saved revision for this Subject. Preserve the returned empty revision for future saves. To restore a retained address, review it and make a new confirmed save. Sessions and bookmarks survive.',
      t.Object({ ...saved, ...confirmed }, closed),
      async ({ key, subjectId, expectedRevision }) => {
        if (!validRevision(expectedRevision)) invalid('Use the saved checkpoint revision.');
        const receipt = result(await endpoint().$clear.post({ subjectId, expectedRevision }, command(key)));
        if (receipt.subjectId !== subjectId || receipt.cleared !== true) uncertain();
        // Clear returns no new revision. Only the subsequent point read supplies the next write guard.
        return readBack(
          { subjectId, cleared: true },
          () => metadata(subjectId),
          (current) => current.state === 'none' && current.revision !== '0' && current.revision !== expectedRevision,
        );
      },
      { access: 'discard', operations: ['hosted_reading.clear', 'hosted_reading.metadata'] },
    ),
  ];
}
