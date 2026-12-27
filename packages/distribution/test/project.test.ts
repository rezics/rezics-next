import { expect, test } from 'bun:test';
import { catalogueSnapshot, readPackagePlan, type CatalogueRecord } from '../src/catalogue.ts';
import { distributionManifest } from '../src/manifest.ts';
import { auditProject, captureProject, compareProjects, projectCredits, readProject } from '../src/project.ts';

const digest = 'a'.repeat(64);
const files = [{ name: 'quay.wav', size: 24, sha256: digest }];
const license = {
  name: 'Preview',
  terms: 'One seat with credit',
  seats: 1,
  attribution: true,
  commercial: false,
  modify: true,
  redistribute: false,
  training: false,
};
const chime = {
  orderId: 'buyer-1',
  revision: 1,
  downloadable: true,
  status: 'settled',
  ownShare: null,
  transactions: ['buyer-transfer'],
  offer: {
    id: 'chime',
    kind: 'asset',
    productId: 'sound',
    targetId: 'sound-1',
    version: '1.0',
    title: 'Chime',
    requires: [],
    files,
    license,
  },
};
const studio = {
  ...chime,
  orderId: 'buyer-2',
  offer: {
    ...chime.offer,
    id: 'studio',
    license: { ...license, name: 'Studio', commercial: true, seats: 5, terms: 'Five seats with credit' },
  },
};
const kit = {
  ...chime,
  orderId: 'buyer-3',
  offer: {
    ...studio.offer,
    id: 'kit',
    kind: 'bundle',
    title: 'Festival',
    productId: 'lights',
    targetId: 'lights-1',
    requires: ['chime'],
    files: [{ name: 'kit.svg', sha256: 'b'.repeat(64), size: 56 }],
  },
};

test('a same-byte studio purchase cannot replace a refunded exact requirement or spread its commercial terms', async () => {
  const refunded = { ...chime, status: 'refunded', downloadable: false, revision: 2 };
  const page = (orders: unknown[]) => ({ orders, assetId: 'points', next: null });
  const before = await captureProject({ buyerPages: [page([kit, chime, studio])], orderIds: [kit.orderId] });
  expect(before.orders.map((row) => row.offer.id)).toEqual(['chime', 'kit']);
  const use = { commercial: true, seats: 2 };
  const intake = { files: [{ path: 'assets/chime.wav', size: 24, sha256: digest }] };
  const review = auditProject(before, { use, intake });
  expect(review.issues.filter((issue) => issue.ref === 'order:buyer-1').map((issue) => issue.code)).toEqual([
    'restricted-commercial',
    'seat-limit',
    'missing-credit',
  ]);
  expect(review.issues).toContainEqual({ ref: 'order:buyer-3', code: 'missing-local-bytes', related: 'b'.repeat(64) });
  expect(review.files[0]?.paths).toEqual(['assets/chime.wav']);
  const after = await captureProject({
    buyerPages: [{ delivery: page([chime]), receipt: page([refunded, studio, kit]) }],
  });
  const changed = auditProject(after, { use });
  expect(changed.files[0]?.refs).toEqual(['order:buyer-1', 'order:buyer-2']);
  expect(changed.issues).toContainEqual({ ref: 'order:buyer-1', code: 'refunded' });
  expect(changed.issues).toContainEqual({ ref: 'order:buyer-3', code: 'missing-prerequisite', related: 'chime' });
  expect(compareProjects(before, after).updates).toContainEqual({ ref: 'order:buyer-1', fields: ['availability'] });
  expect(JSON.stringify(after)).not.toContain('buyer-transfer');
  await expect(captureProject({ buyerPages: [page([{ ...kit, ownShare: '12' }])] })).rejects.toThrow('buyer');
});

test('a reviewed credit follows one exact selection and never exposes an order ID', async () => {
  const snapshot = await captureProject({ buyerPages: [{ orders: [studio] }] });
  const sheet = { project: snapshot.sha256, credits: [{ ref: 'order:buyer-2', line: 'Chime by North Quay' }] };
  const draft = projectCredits(snapshot, sheet);
  expect(draft).toContain('Chime by North Quay');
  expect(draft).not.toContain('buyer-2');
  expect(auditProject(snapshot, { use: { commercial: true, seats: 5 }, notices: sheet }).issues).toEqual([]);
  const changed = await captureProject({ buyerPages: [{ orders: [{ ...studio, revision: 2, downloadable: false }] }] });
  expect(() => projectCredits(changed, sheet)).toThrow('revision');
  const copy = structuredClone(snapshot);
  copy.orders[0]!.offer.license.commercial = false;
  await expect(readProject(copy)).rejects.toThrow('changed');
  expect((await readProject(JSON.parse(JSON.stringify(snapshot)))).sha256).toBe(snapshot.sha256);
});

test('replaying a package pin still exposes a file and licence change on the same linked Subject', async () => {
  const row = (id: string, type: string): CatalogueRecord => ({
    id,
    label: id,
    type,
    revision: 1,
    release: 'definitions',
    context: 'global',
    statements: {},
  });
  const fact = (id: string, content: unknown) => ({
    id,
    rank: 'normal',
    property: { id },
    value: { type: 'value', content },
  });
  const pkg = row('kit', 'rezics:Package');
  const release = row('kit-2', 'rezics:PackageRelease');
  release.statements = {
    'rezics:releaseOfPackage': [fact('rezics:releaseOfPackage', pkg.id)],
    'rezics:hasFile': [fact('rezics:hasFile', 'file')],
  };
  async function capture(hash: string, terms: string) {
    const file = row('file', 'schema:MediaObject');
    file.statements = {
      'rezics:licenseName': [fact('rezics:licenseName', terms)],
      'schema:contentUrl': [
        {
          ...fact('schema:contentUrl', 'https://example.org/item?token=hidden'),
          qualifiers: [
            fact('schema:sha256', hash),
            fact('wdt:P3575', { amount: '+24', unit: 'http://www.wikidata.org/entity/Q8799' }),
          ],
        },
      ],
    };
    const source = catalogueSnapshot([pkg, release, file], true);
    const plan = await readPackagePlan(source, { ids: [pkg.id] });
    const manifest = await distributionManifest(source, plan);
    return captureProject({ catalogue: { ...plan, manifest } });
  }
  const before = await capture(digest, 'Preview');
  const next = await capture('b'.repeat(64), 'Studio');
  expect(compareProjects(before, next)).toMatchObject({
    releases: [],
    updates: [{ ref: 'subject:file', fields: ['files', 'terms'] }],
  });
  expect(auditProject(next).issues).toContainEqual({ ref: 'subject:file', code: 'review-terms' });
  // A reviewed line can itself contain a prompt. Only missing fields get the host's wording.
  const line = '  North Quay · [Check terms]  ';
  const sheet = { project: next.sha256, credits: [{ ref: 'subject:file', line }] };
  const draft = projectCredits(next, sheet, {
    title: 'Private draft',
    warning: 'Review each entry.',
    missingTerms: '[Verify licence]',
    missingCredit: '[Verify credit]',
  });
  expect(draft).toContain('file\nStudio\n' + line + '\n');
  expect(draft).toContain('kit-2\n[Verify licence]\n[Verify credit]');
  expect(JSON.stringify(before)).not.toContain('token=hidden');
  expect(await readProject(JSON.parse(JSON.stringify(before)))).toEqual(before);
});
