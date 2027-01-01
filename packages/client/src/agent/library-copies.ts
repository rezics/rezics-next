import { parseJournalDateText } from '@rezics/progress';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { COPY_CONDITION_VALUES } from '../copy-contracts.ts';
import type { KernelClient } from '../index.ts';
import {
  checkPage,
  confirmed,
  invalid,
  page,
  readBack,
  revision,
  uncertain,
  unexpected,
  vocabulary,
} from './library-requests.ts';
import { closed, command, id, result, tool, type AgentContext } from './runtime.ts';

const date = t.String({ pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' });
const text = t.String({ minLength: 1, maxLength: 200 });
const condition = t.Enum(COPY_CONDITION_VALUES);
const details = {
  location: t.Optional(text),
  source: t.Optional(text),
  note: t.Optional(t.String({ minLength: 1, maxLength: 1000 })),
  acquiredOn: t.Optional(date),
  disposedOn: t.Optional(date),
  mediaCondition: t.Optional(condition),
  packagingCondition: t.Optional(condition),
  externalItemId: t.Optional(text),
  platformAccount: t.Optional(text),
};
const edits = { ...details, status: t.Optional(vocabulary) };
const fields = t.Object(edits, { ...closed, minProperties: 1 });
const selection = t.Object(
  {
    ...page,
    subjectId: t.Optional(id),
    kind: t.Optional(vocabulary),
    status: t.Optional(vocabulary),
    platformId: t.Optional(id),
    location: t.Optional(t.Union([t.String({ maxLength: 200 }), t.Null()])),
  },
  closed,
);
const reviewed = { ...confirmed, copyId: id, revision };
const clear = t.Optional(t.Null());
const clears = t.Object(
  {
    location: clear,
    source: clear,
    note: clear,
    acquiredOn: clear,
    disposedOn: clear,
    mediaCondition: clear,
    packagingCondition: clear,
    externalItemId: clear,
    platformAccount: clear,
    platformId: clear,
  },
  { ...closed, minProperties: 1 },
);
type Copies = KernelClient['copies'];
type Copy = NonNullable<Awaited<ReturnType<Copies['post']>>['data']>['copy'];
type Patch = Parameters<ReturnType<Copies>['patch']>[0];

function matches(copy: Copy, filters: Static<typeof selection>) {
  const { subjectId, kind, status, location, platformId } = filters;
  return (
    Value.Check(id, copy.id) &&
    Value.Check(id, copy.subjectId) &&
    Value.Check(revision, copy.revision) &&
    (subjectId === undefined || copy.subjectId === subjectId) &&
    (kind === undefined || copy.kind === kind) &&
    (status === undefined || copy.status === status) &&
    (platformId === undefined || copy.platformId === platformId) &&
    (location === undefined || copy.location === location)
  );
}

function validateDates(input: Patch) {
  for (const day of [input.acquiredOn, input.disposedOn])
    if (day && !parseJournalDateText(day)) invalid('Use a full Gregorian calendar date.');
}

export function copyTools(context: AgentContext) {
  const point = (copyId: string) => context.kernel().copies({ copyId });
  async function get(copyId: string) {
    const { copy } = result(await point(copyId).get({ query: { view: 'FULL', presentation: 'FULL' } }));
    if (copy.id !== copyId || !matches(copy, {})) unexpected();
    const { subject, ...holding } = copy;
    return {
      ...holding,
      subject: subject?.id === copy.subjectId ? { id: subject.id, type: subject.type, label: subject.label } : null,
    };
  }

  // A successful receipt can predate a move or deletion on another device. Keep notes on the explicit detail read.
  async function verify(copy: Copy, copyId: string, previous: number) {
    if (copy.id !== copyId || copy.revision !== previous + 1 || !matches(copy, {})) uncertain();
    const { subjectId, kind, status, revision } = copy;
    return readBack(
      { copyId, subjectId, kind, status, revision },
      async () => {
        const { copy: latest } = result(await point(copyId).get({ query: { view: 'BASIC' } }));
        if (latest.id !== copyId || !matches(latest, { subjectId, kind })) unexpected();
        return { revision: latest.revision, status: latest.status };
      },
      (current) => current.revision === revision && current.status === status,
    );
  }

  async function update(copyId: string, revision: number, key: string, fields: Patch) {
    validateDates(fields);
    const { copy } = result(await point(copyId).patch({ ...fields, revision }, command(key)));
    return verify(copy, copyId, revision);
  }

  return [
    tool(
      'library_copies',
      'Read one private inventory page across holding statuses. Filter by exact Subject, kind, status, platform or location. Use null for unassigned. Keep filters and follow next as cursor even after empty pages. Open individual copies for notes and editing choices.',
      selection,
      async ({ limit = 6, location, ...filters }) => {
        const query = {
          ...filters,
          limit,
          view: 'FULL' as const,
          ...(location === null
            ? { locationState: 'unassigned' as const }
            : location === undefined
              ? {}
              : { location }),
        };
        const data = result(await context.kernel().copies.get({ query }));
        checkPage(data.copies, data.next, query);
        const copies = data.copies.map((copy) => {
          if (!matches(copy, { ...filters, ...(location !== undefined && { location }) })) unexpected();
          const {
            id,
            revision,
            subjectId,
            subject,
            kind,
            status,
            location: shelf,
            purchase,
            acquiredOn,
            disposedOn,
            platformId,
            platformLabel,
          } = copy;
          return {
            id,
            revision,
            subjectId,
            subjectType: subject?.id === subjectId ? subject.type : null,
            label: subject?.id === subjectId ? subject.label : null,
            kind,
            status,
            location: shelf,
            purchase,
            acquiredOn,
            disposedOn,
            platformId,
            platformLabel,
          };
        });
        return { copies, filterOptions: data.filterOptions, next: data.next };
      },
      { access: 'private', operations: ['copy.list'] },
    ),
    tool(
      'library_copy_get',
      'Inspect one exact Copy including private notes, source, platform references, historical meaning, status and condition editing choices. Confirm disclosure before reading.',
      t.Object({ copyId: id }, closed),
      ({ copyId }) => get(copyId),
      { access: 'private', operations: ['copy.get'] },
    ),
    tool(
      'library_copy_create',
      'Confirm the exact Subject, Copy kind and status from library_profile. Include only facts supplied by the owner. Each new key adds a separate holding. Check identityChanged before further edits.',
      t.Object(
        {
          ...confirmed,
          subjectId: id,
          kind: vocabulary,
          status: vocabulary,
          ...details,
          platformId: t.Optional(id),
          purchase: t.Optional(t.Union([t.Literal('purchased'), t.Literal('other')])),
        },
        closed,
      ),
      async ({ key, confirmed: _, ...body }) => {
        validateDates(body);
        if ((body.externalItemId || body.platformAccount) && !body.platformId)
          invalid('Include the platform for its references.');
        const { copy } = result(await context.kernel().copies.post(body, command(key)));
        if (copy.kind !== body.kind || copy.status !== body.status) uncertain();
        return { ...(await verify(copy, copy.id, 0)), identityChanged: copy.subjectId !== body.subjectId };
      },
      { access: 'draft', operations: ['copy.create', 'copy.get'] },
    ),
    tool(
      'library_copy_update',
      'Confirm just the listed changes for one Copy at the reviewed revision. Omission preserves other fields. Use supported status and condition choices. Use library_copy_purchase for the owner’s purchase answer.',
      t.Object({ ...reviewed, fields }, closed),
      ({ key, copyId, revision, fields }) => update(copyId, revision, key, fields),
      { access: 'draft', operations: ['copy.update', 'copy.get'] },
      'replace',
    ),
    tool(
      'library_copy_platform',
      'Confirm binding this Copy to a platform and explicitly review both private references. A different platform replaces the old references. Use null for each absent reference.',
      t.Object(
        {
          ...reviewed,
          platformId: id,
          externalItemId: t.Union([text, t.Null()]),
          platformAccount: t.Union([text, t.Null()]),
        },
        closed,
      ),
      ({ key, confirmed: _, copyId, revision, ...platform }) => update(copyId, revision, key, platform),
      { access: 'discard', operations: ['copy.update', 'copy.get'] },
    ),
    tool(
      'library_copy_clear',
      'Explicitly confirm erasure of the named Copy fields with null. Clearing platformId also removes its item and account references. Use library_copy_purchase_clear for the purchase answer.',
      t.Object({ ...reviewed, fields: clears }, closed),
      ({ key, copyId, revision, fields }) => update(copyId, revision, key, fields),
      { access: 'discard', operations: ['copy.update', 'copy.get'] },
    ),
    tool(
      'library_copy_delete',
      'Confirm deletion of one reviewed Copy. An open loan can block removal. Keep the returned deletionId and deletion revision private for a possible restore. Retry a missing receipt with the original key.',
      t.Object(reviewed, closed),
      async ({ key, copyId, revision }) => {
        const reply = await point(copyId).delete(undefined, { query: { revision }, ...command(key) });
        if (reply.status !== 204 || reply.error) {
          result(reply);
          uncertain();
        }
        const headers = reply.response.headers;
        const deletionId = headers.get('Library-Copy-Deletion-Id');
        const deleted = headers.get('Library-Copy-Deletion-Revision');
        if (!Value.Check(id, deletionId) || deleted !== String(revision + 1)) uncertain();
        return { receipt: { copyId, deletionId, revision: revision + 1 } };
      },
      { access: 'discard', operations: ['copy.delete'] },
    ),
    tool(
      'library_copy_restore',
      'Confirm restoring the same retained Copy using copyId, deletionId and revision from one deletion receipt. Use a fresh key. Stop on expired, stale or occupied instead of creating a replacement.',
      t.Object({ ...reviewed, deletionId: id }, closed),
      async ({ key, copyId, revision, deletionId }) => {
        const { copy } = result(await point(copyId).$restore.post({ deletionId, revision }, command(key)));
        return verify(copy, copyId, revision);
      },
      { access: 'draft', operations: ['copy.restore', 'copy.get'] },
    ),
  ];
}
