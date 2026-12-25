import { expect } from 'bun:test';
import { cookies, password } from '../../access/native-account-bindings-fixture.ts';
import { createListPresentationFixture } from '../../semantic/support/list-presentation-fixture.ts';

/** Ordinary subject, identity, grant and Collection APIs supply every positive value. */
export async function createCollectionListFactsFixture(
  options: { db?: import('../../support/growth.ts').GrowthDatabase } = {},
) {
  const native = await createListPresentationFixture({
    poolMax: 1,
    ...(options.db === undefined ? {} : { db: options.db }),
  });
  try {
    await native.checked('POST', '/v1/platform/exposure/collections:open', {}, 'operator');
    const deps = await native.deps('editor');
    if (deps.actor.kind !== 'account') throw new Error('Native editor must authenticate');
    const clientId = deps.actor.clientId;
    async function credential(scopes: readonly string[]) {
      const signed = await native.auth.request('/signin', {
        account_id: native.accounts.editor,
        password,
        client_id: clientId,
        scope: scopes,
      });
      expect(signed.status).toBe(200);
      const token = await native.auth.request('/token', {}, cookies(signed));
      expect(token.status).toBe(200);
      return ((await token.json()) as { access_token: string }).access_token;
    }
    const bearer = await credential(deps.actor.scopes);
    async function get(id: string, view = 'FULL', selected: string | null = bearer, suffix = '') {
      return native.kernel.handle(
        new Request(`http://kernel.test/v1/collections/${id}/members?view=${view}${suffix}`, {
          headers: selected === null ? {} : { authorization: `Bearer ${selected}` },
        }),
      );
    }
    async function collection(ids: readonly string[], visibility = 'public', presentationKind?: string) {
      const { collection } = await native.checked('POST', '/v1/collections', {
        title: 'Native key fact page',
        visibility,
        ...(presentationKind ? { presentationKind } : {}),
      });
      for (const subjectId of ids)
        await native.checked('POST', `/v1/collections/${collection.id}/members`, {
          target: { family: 'subject', id: subjectId },
        });
      return collection as { id: string; revision: number };
    }
    return { ...native, credential, get, collection };
  } catch (error) {
    await native.close();
    throw error;
  }
}
export type CollectionListFactsFixture = Awaited<ReturnType<typeof createCollectionListFactsFixture>>;
