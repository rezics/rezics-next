import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { Pool } from 'pg';
import { newId, routeOf } from '../src/route/route.ts';
import { createWorkspace } from '../src/library/workspace.ts';
import { workspaceChunkSize } from '../src/library/workspace-contract.ts';
import { withThrowawayDatabase } from './derived.ts';

const text = { type: 'string' } as const;
const { values } = parseArgs({ options: { demo: { type: 'boolean' }, catalogue: text, output: text } });
if (process.env.NODE_ENV !== 'development' || !values.demo || !values.output)
  throw new Error('Use --demo --output with a new file on a development host.');
const catalogue = values.catalogue ? await readFile(values.catalogue, 'utf8') : undefined;
const output = values.output;

// No application host, credentials or external storage. This fixture represents a small
// private production team. The organization survives personnel changes inside this demonstration.
await withThrowawayDatabase(
  async (env) => {
    const pool = new Pool({ connectionString: env.DATABASE_URL });
    try {
      const organization = newId(0x6d10),
        lead = newId(0x6d20),
        artist = newId(0x6d30);
      for (const id of [organization, lead, artist]) {
        await pool.query(
          "INSERT INTO access.account (route,account_id,kind,state,transaction_id) VALUES ($1,$2,$3,'active',$2)",
          [routeOf(id), id, id === organization ? 'organization' : 'actor'],
        );
      }
      async function join(id: string) {
        await pool.query(
          `INSERT INTO access.organization_member(route,organization_id,member_account_id,role,valid,transaction_id)
   VALUES($1,$2,$3,$4,tstzrange(clock_timestamp(),NULL,'[)'),$5)`,
          [routeOf(organization), organization, id, id === lead ? 'owner' : 'member', crypto.randomUUID()],
        );
      }
      await join(lead);
      await join(artist);
      const workspace = createWorkspace(pool, 'b');
      const actor = (accountId: string) => ({
        accountId,
        deadline: Date.now() + 10000,
        delegated: false,
        readPurchases: false,
      });
      const key = { ownerId: organization, entryId: crypto.randomUUID() };
      const bytes = Buffer.from('Harbour studio\nPrivate reference for the lantern collection\n');
      const sha256 = createHash('sha256').update(bytes).digest('hex');
      const project = 'Harbour lights';
      const created = await workspace.commit(actor(lead), 'create', {
        op: 'add',
        ...key,
        seatLimit: 1,
        item: {
          title: 'Lantern study',
          kind: 'reference',
          version: '1.0',
          tags: ['lighting'],
          projects: [project, 'Preproduction'],
          notes: 'Studio procurement notes',
          terms: 'Synthetic studio reference for one member.',
          source: 'internal',
          files: [{ name: 'study.txt', size: bytes.length, sha256 }],
        },
        ...(catalogue ? { catalogue } : {}),
      });
      for (let offset = 0; offset < bytes.length; offset += workspaceChunkSize) {
        await workspace.upload(actor(lead), {
          ...key,
          revision: created.revision,
          offset,
          sha256,
          data: bytes.subarray(offset, offset + workspaceChunkSize).toString('base64'),
        });
      }
      const before = await workspace.page(actor(artist), key);
      const assigned = await workspace.commit(actor(lead), 'seat', {
        op: 'assign',
        ...key,
        revision: created.revision,
        project,
        memberId: artist,
        expiresAt: null,
      });
      const team = await workspace.page(actor(lead), key);
      const accessible = await workspace.page(actor(artist), key);
      const delivery = await workspace.file(actor(artist), {
        ...key,
        revision: assigned.revision,
        project,
        sha256,
        offset: 0,
      });
      const verified = createHash('sha256').update(Buffer.from(delivery.data, 'base64')).digest('hex') === sha256;
      await pool.query(
        `UPDATE access.organization_member SET valid=tstzrange(lower(valid),clock_timestamp(),'[)')
   WHERE route=$1 AND organization_id=$2 AND member_account_id=$3 AND upper_inf(valid)`,
        [routeOf(organization), organization, artist],
      );
      const afterExit = await workspace.page(actor(lead), key);
      await join(artist);
      const rejoined = await workspace.page(actor(artist), key);
      const item = accessible.items[0];
      const summary = {
        organization,
        entry: key.entryId,
        beforeAssignment: before.items.length,
        assignedSeats: team.items[0]?.assigned.length,
        visibleProjects: item?.item.projects,
        visibleNotes: item?.item.notes,
        verified,
        privateDrafts: item?.catalogue ? JSON.parse(item.catalogue).records.length : 0,
        seatsAfterExit: afterExit.items[0]?.assigned.length,
        afterRejoining: rejoined.items.length,
      };
      await writeFile(output, JSON.stringify(summary, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      console.log(JSON.stringify(summary, null, 2));
    } finally {
      await pool.end();
    }
  },
  { reuse: false, analysis: false },
);
