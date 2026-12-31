import { expect, test } from 'bun:test';
import { exportJWK, generateKeyPair } from 'jose';
import { Pool } from 'pg';
import { registerCatalogueReview } from '../../../auth/scripts/website-composition.ts';
import { authenticateDuty, preflight } from '../../scripts/catalogue-agent/authority.ts';
import { catalogueReviewClient, profile } from '../../scripts/catalogue-agent/deployment.ts';
import { migratePlatform } from '../../scripts/migrations.ts';
import { withOperatorSession } from '../../scripts/vault-grantor.ts';
import { bootstrapGovernance, PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import installation from '../../src/access/catalogue-review-installation.sql';
import { createPool } from '../../src/database/pool.ts';
import { deadlineFor } from '../../src/request/deadline.ts';
import { cloneAuthDatabase } from '../support/auth-database.ts';
import { closeDatabaseResources } from '../support/drop-test-database.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';
import { actionDeclarations, issuer, nativeFixture, password } from './native-account-bindings-fixture.ts';

test('isolated Platform requires two direct duties, both gates and the current installation client', async () => {
  const empty = new URL(process.env.DATABASE_URL!);
  empty.pathname = '/template0';
  const platform = await openIsolatedDatabase(empty);
  const pool = createPool(platform.url);
  const reader = new Pool({ connectionString: platform.url, options: '-c default_transaction_read_only=on' });
  let fixture: Awaited<ReturnType<typeof nativeFixture>> | undefined;
  try {
    await migratePlatform(platform.url);
    const admin = {
      clientId: 'test-duty-grants',
      scopes: ['access:grant', 'context:accept', 'gate:any', 'gate:platform_agent'],
    };
    const actions = actionDeclarations(admin.scopes);
    actions.set(profile.scope, { anonymous: true });
    const key = await generateKeyPair('ES256', { extractable: true });
    const f = await nativeFixture(pool, undefined, {
      database: await cloneAuthDatabase('catalogue_review'),
      privateKey: { ...(await exportJWK(key.privateKey)), kid: 'catalogue-review' },
      actions,
    });
    fixture = f;
    const governor = await f.person('catalogue_governor');
    const operator = await f.person('catalogue_operator');
    const editor = await f.person('catalogue_editor');
    await bootstrapGovernance(pool, governor.accountId);
    const { service } = f.host;
    const pin = await installation.run(pool, {});
    if (!pin) throw new Error('Expected Platform installation');
    const batch = {
      installation: pin.installation,
      generation: pin.generation,
      operator: operator.accountId,
      editor: editor.accountId,
      targets: [],
    };
    const register = (optIn?: string) => registerCatalogueReview(service, actions, optIn, profile, async () => pin);
    const selected = { clientId: catalogueReviewClient(batch), scopes: [profile.scope] };
    const send = (request: Request) => service.handler(request);
    const signIn = () => withOperatorSession(selected, issuer, batch.operator, password, async () => true, send);
    await register();
    await expect(signIn()).rejects.toThrow();
    await expect(register(pin.installation + '/' + crypto.randomUUID())).rejects.toThrow();
    await register(pin.installation + '/' + pin.generation);
    await preflight(reader, batch);
    await expect(preflight(reader, { ...batch, generation: crypto.randomUUID() })).rejects.toThrow();
    await expect(authenticateDuty(reader, batch, operator.bearer, batch.operator, f.access)).rejects.toThrow();
    await service.internal.registerClient({ ...admin, firstParty: true });
    await withOperatorSession(admin, issuer, governor.accountId, password, async (bearer) => {
      const deadline = deadlineFor(30_000);
      const actor = await f.access.authenticate(bearer, { pool, deadline });
      const context = { pool, actor, deadline };
      const grant = (id: string) => ({
        resource: PLATFORM_RESOURCE,
        subject: { kind: 'account' as const, id },
        valid: '(,)',
        key: crypto.randomUUID(),
      });
      const { grants } = f.bindings;
      await grants.create(context, { ...grant(batch.operator), actions: ['gate:platform_agent'] });
      await grants.createRole(context, { ...grant(batch.operator), role: 'semantic.context.moderator' });
      await grants.create(context, { ...grant(batch.editor), actions: ['gate:any'] });
      await withOperatorSession(selected, issuer, batch.operator, password, async (token) => {
        const read = () => authenticateDuty(reader, batch, token, batch.operator, f.access);
        await expect(read()).rejects.toThrow();
        await grants.createRole(context, { ...grant(batch.editor), role: 'semantic.context.moderator' });
        await expect(read()).rejects.toThrow();
        await grants.create(context, { ...grant(batch.editor), actions: ['gate:platform_agent'] });
        expect(await read()).toBeTruthy();
        await expect(authenticateDuty(reader, batch, token, batch.editor, f.access)).rejects.toThrow();
        await grants.revoke(context, { ...grant(batch.editor), actions: ['gate:platform_agent'] });
        await expect(read()).rejects.toThrow();
      }, send);
    }, send);
  } finally {
    await closeDatabaseResources(() => fixture?.close(), () => reader.end(), () => pool.end(), platform.close);
  }
}, 180_000);
