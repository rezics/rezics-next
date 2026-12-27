import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { readAccount } from '../../src/access/account-data.ts';
import { createLifecycleCommands, createLifecycleInternals } from '../../src/access/lifecycle.ts';
import { createManuscriptBook } from '../../src/content/manuscript-commands.ts';
import { readManuscriptDocument } from '../../src/content/manuscript-reads.ts';
import { readManuscriptTitle, writeManuscriptEdit } from '../../src/content/manuscript-editor.ts';
import { ContentNotFoundError } from '../../src/content/reads.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { createNativeContentSystem } from './support/native-system.ts';

const key = () => crypto.randomUUID();
const deadline = () => Date.now() + 10_000;
const context = (idempotencyKey = key()) => ({ idempotencyKey, requestId: key(), deadline: deadline() });

test('a new membership or title grant invalidates old edits on the same private revision', async () => {
  const system = await createNativeContentSystem({ databaseUrl: process.env.DATABASE_URL! });
  try {
    const { pool } = system.database;
    const { access, routeKey, tokenKeys: tokens } = system;
    const deps = { pool, access, routeKey, tokens, clock: () => new Date() };
    const author = system.actors.author.actor;
    const editor = system.actors.other.actor;
    expect(editor.scopes).toContain('manuscript:edit_title');
    const organizationId = newId(routeOf(author.accountId)! ^ 0x8000);
    const internal = createLifecycleInternals({
      pool,
      routeKey,
      provisioningEvidence: async () => null,
      recoveryEvidence: async () => null,
    });
    const lifecycle = createLifecycleCommands({ pool, access });
    const reserve = async (accountId: string) => {
      const held = await internal.reserveCoordination({
        accountId,
        relatedAccountId: organizationId,
        purpose: 'membership',
        key: key(),
      });
      return held.value.reservationId;
    };
    await internal.createOrganization({
      organizationId,
      ownerAccountId: author.accountId,
      ownerReservationId: await reserve(author.accountId),
      key: key(),
    });
    const member = { organizationId, memberAccountId: editor.accountId };
    async function membership(reservationId: string, role: 'member' | null) {
      const account = await readAccount(pool, routeOf(author.accountId)!, author.accountId);
      await lifecycle.setMembership(
        { actor: author, account, deadline: deadline() },
        { ...member, reservationId, role, key: key() },
      );
    }
    const first = await reserve(editor.accountId);
    await membership(first, 'member');
    const opening = { title: 'The bridge', body: fromPlainText('Private text'), licence: 'MIT', subjectIds: [] };
    const { value: book } = await createManuscriptBook(deps, author, opening, context());
    const id = book.catalogueId;
    const team = { kind: 'organization', id: organizationId, role: 'member' } as const;
    const view = () => readManuscriptTitle(deps, editor, id, deadline(), false);
    const assign = async (recipient: typeof team | null) => {
      const { etag } = await readManuscriptTitle(deps, author, id, deadline(), true);
      await writeManuscriptEdit(deps, author, id, etag, 'title', { recipient }, context());
    };
    const edit = (etag: string, request = key()) =>
      writeManuscriptEdit(deps, editor, id, etag, 'title', { title: 'The crossing' }, context(request));

    await assign(team);
    const original = await view();
    await expect(
      readManuscriptDocument(deps, id, id, undefined, { actor: editor, deadline: deadline() }),
    ).rejects.toBeInstanceOf(ContentNotFoundError);
    await membership(first, null);
    await expect(view()).rejects.toBeInstanceOf(ContentNotFoundError);
    await internal.releaseMembershipCoordination({ ...member, reservationId: first, key: key() });
    await membership(await reserve(editor.accountId), 'member');
    const rejoined = await view();
    expect(rejoined.etag).not.toBe(original.etag);
    await expect(edit(original.etag)).rejects.toBeInstanceOf(ContentNotFoundError);

    await assign(null);
    await assign(team);
    const restored = await view();
    expect(restored.etag).not.toBe(rejoined.etag);
    await expect(edit(rejoined.etag)).rejects.toBeInstanceOf(ContentNotFoundError);
    const read = async () =>
      (await readManuscriptDocument(deps, id, id, undefined, { actor: author, deadline: deadline() })).value;
    expect((await read()).headRevisionId).toBe(book.revisionId);

    // A lost response can be retried only while the same authority is live.
    const request = key();
    const saved = await edit(restored.etag, request);
    expect((await edit(restored.etag, request)).replayed).toBe(true);
    expect(await read()).toMatchObject({ title: 'The crossing', headRevisionId: saved.value.revisionId });
    await assign(null);
    await expect(edit(restored.etag, request)).rejects.toBeInstanceOf(ContentNotFoundError);
    await assign(team);
    await expect(edit(restored.etag, request)).rejects.toBeInstanceOf(ContentNotFoundError);
  } finally {
    await system.close();
  }
}, 180_000);
