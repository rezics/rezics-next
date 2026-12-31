import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  acquireSource,
  lookupEditionsByIsbn,
  readProposalStatus,
  prepareCitedProposal,
  submitCitedProposal,
  submitImageProposal,
  type ImageProposal,
  type CitedStatementInput,
} from '@rezics/importer/on-demand';
import { bundledRelease } from '@rezics/definitions/bundled';
import { checkStatementInput } from '@rezics/definitions/validate';
import { runOnDemandCli } from '../src/on-demand/cli.ts';

const apiOrigin = 'https://catalogue.test';
const sourceUrl = 'https://publisher.test/api/editions/42';
const citation = 'https://publisher.test/books/42#language';
const edition = '019a1b2c-3d4e-7f00-8a00-ed170e000001';
const alternative = '019a1b2c-3d4e-7f00-8a00-ed170e000002';
const candidate = '019a1b2c-3d4e-7f00-8a00-ed170e000003';
const idempotencyKey = 'citation "42"';
const token = async () => 'account-bearer';
const statement: CitedStatementInput = {
  property: { id: 'schema:inLanguage' },
  value: { type: 'value', content: 'ja' },
};

test('acquires an exact URL record, lists native ISBN choices and submits a cited edit to the selected Subject', async () => {
  const external = '{"id":"edition:42","language":"ja"}\n';
  const writes: { path: string; key: string | null; body: string }[] = [];
  const fetcher = (async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.href === sourceUrl) {
      expect(request.headers.get('accept')).toBe('*/*');
      expect(request.headers.get('authorization')).toBeNull();
      expect(request.headers.get('cookie')).toBeNull();
      expect(init?.credentials).toBe('omit');
      expect(request.redirect).toBe('error');
      return new Response(external);
    }
    if (url.pathname === '/v1/subjects/isbn') {
      expect(url.searchParams.get('isbn')).toBe('9780306406157');
      expect(request.headers.has('authorization')).toBe(false);
      expect(request.cache).toBe('no-store');
      return Response.json({
        complete: true,
        editions: [
          { id: alternative, label: 'Another edition' },
          { id: edition, label: 'Selected edition' },
        ],
      });
    }
    if (url.pathname === `/v1/subjects/${edition}/candidates`) {
      expect(url.origin).toBe(apiOrigin);
      expect(request.method).toBe('POST');
      expect(request.headers.get('authorization')).toBe('Bearer account-bearer');
      writes.push({ path: url.pathname, key: request.headers.get('idempotency-key'), body: await request.text() });
      if (writes.length === 1) throw new Error('Connection lost after delivery');
      return Response.json({ candidate, revision: 2 }, { status: 201 });
    }
    throw new Error('Unexpected request');
  }) as typeof fetch;

  const source = await acquireSource({ url: sourceUrl, citation, recordId: 'edition:42' }, { fetch: fetcher });
  expect(source).toEqual({
    citation,
    recordId: 'edition:42',
    sha256: createHash('sha256').update(external).digest('hex'),
    text: external,
  });
  const choices = await lookupEditionsByIsbn('9780306406157', { apiOrigin, fetch: fetcher });
  expect(choices).toEqual({
    kind: 'editions',
    complete: true,
    editions: [
      { id: alternative, label: 'Another edition' },
      { id: edition, label: 'Selected edition' },
    ],
  });

  const proposal = prepareCitedProposal({
    subjectId: edition,
    citation: source.citation,
    idempotencyKey,
    statement: { ...statement, value: { type: 'value', content: JSON.parse(source.text).language } },
  });
  expect(checkStatementInput(proposal.statement, bundledRelease).violations).toEqual([]);
  const destination = { apiOrigin, token, fetch: fetcher };
  expect((await submitCitedProposal(proposal, destination)).kind).toBe('delivery-unknown');
  expect(writes).toHaveLength(1);
  expect(await submitCitedProposal(proposal, destination)).toEqual({
    kind: 'proposed-awaiting-review',
    subjectId: edition,
    candidate,
    revision: 2,
  });
  expect(writes).toHaveLength(2);
  expect(writes[1]).toEqual(writes[0]!);
  expect(writes[0]?.key).toBe(JSON.stringify(idempotencyKey));
  expect(JSON.parse(writes[0]!.body)).toEqual({
    statement: {
      ...statement,
      references: [{ parts: [{ property: { id: 'schema:url' }, value: { type: 'value', content: citation } }] }],
    },
  });
});

test('reports native refusal and availability without exposing response details or changing the destination Subject', async () => {
  const proposal = prepareCitedProposal({ subjectId: edition, citation, idempotencyKey, statement });
  const outcomes = [
    [401, 'authentication_required', 'not_applied', 'authentication-required'],
    [403, 'forbidden', 'not_applied', 'forbidden'],
    [404, 'not_found', 'not_applied', 'not-found'],
    [409, 'conflict', 'not_applied', 'subject-conflict'],
    [422, 'idempotency_conflict', 'not_applied', 'idempotency-conflict'],
    [503, 'deadline_exceeded', 'not_applied', 'unavailable'],
    [503, 'deadline_exceeded', 'unknown', 'delivery-unknown'],
  ] as const;
  for (const [status, code, effect_status, kind] of outcomes) {
    const fetcher = (async (input) => {
      expect((input as Request).url).toBe(`${apiOrigin}/v1/subjects/${edition}/candidates`);
      return Response.json(
        { code, effect_status, detail: 'provider private detail', redirect: { to: alternative } },
        { status },
      );
    }) as typeof fetch;
    expect(await submitCitedProposal(proposal, { apiOrigin, token, fetch: fetcher })).toEqual({ kind, status });
  }
  const fetcher = (async (_input): Promise<Response> => {
    throw new Error('A malformed artifact must produce no request');
  }) as typeof fetch;
  await expect(
    submitCitedProposal({ ...proposal, citation: sourceUrl }, { apiOrigin, token, fetch: fetcher }),
  ).rejects.toThrow('exact citation');
});

test('a receipt follows only its own proposal and never infers public selection from acceptance', async () => {
  const receipt = { kind: 'proposed-awaiting-review', subjectId: edition, revision: 3, candidate };
  const decision = { head: 1, revision: 5, verdict: 'accept' };
  const change = {
    kind: 'candidate',
    context: '00000000-0000-8000-8000-000000000000',
    candidate,
    property: statement.property.id,
    reading: { decision, selected: false, rank: null },
  };
  const options = {
    apiOrigin,
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      expect(request.url).toBe(`${apiOrigin}/v1/subjects/${edition}/revisions/3`);
      expect(request.headers.has('authorization')).toBe(false);
      return Response.json({
        subject: edition,
        revision: { revision: 3, kind: 'propose', release: 'current' },
        change,
      });
    }) as typeof fetch,
  };
  expect(await readProposalStatus(receipt, options)).toMatchObject({
    kind: 'proposal-status',
    candidate,
    decision,
    selected: false,
    rank: null,
  });
  change.candidate = alternative;
  expect(await readProposalStatus(receipt, options)).toEqual({ kind: 'unavailable' });
});

test('the CLI prepares and sends a local record through the ordinary API, and needs no token to acquire or prepare', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'rezics-on-demand-'));
  try {
    const record = join(directory, 'record.json');
    const draft = join(directory, 'statement.json');
    const prepared = join(directory, 'prepared.json');
    await writeFile(record, '{"language":"ja"}');
    const acquired = await runOnDemandCli(['acquire', '--file', record, '--cite', citation], { env: {} });
    expect(acquired.exitCode).toBe(0);
    expect(JSON.parse(acquired.stdout!)).toMatchObject({ citation, recordId: citation, text: '{"language":"ja"}' });
    await writeFile(draft, JSON.stringify(statement));
    const output = await runOnDemandCli(
      ['prepare', '--subject', edition, '--statement', draft, '--cite', citation, '--key', idempotencyKey],
      { env: {} },
    );
    expect(output.exitCode).toBe(0);
    await writeFile(prepared, output.stdout!);
    const args = ['submit', '--api', apiOrigin, '--proposal', prepared];
    expect(await runOnDemandCli(args, { env: {} })).toEqual({
      exitCode: 2,
      stderr: 'Set REZICS_IMPORTER_TOKEN to an Account bearer token.\n',
    });
    const fetcher = (async (input) => {
      const request = input as Request;
      expect(request.url).toBe(`${apiOrigin}/v1/subjects/${edition}/candidates`);
      expect(request.headers.get('authorization')).toBe('Bearer account-bearer');
      expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(idempotencyKey));
      return Response.json({ code: 'forbidden', detail: 'hidden' }, { status: 403 });
    }) as typeof fetch;
    expect(await runOnDemandCli(args, { env: { REZICS_IMPORTER_TOKEN: 'account-bearer' }, fetch: fetcher })).toEqual({
      exitCode: 1,
      stdout: '{"kind":"forbidden","status":403}\n',
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('acquisition refuses oversized responses and non-regular input without including private locations in errors', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'rezics-on-demand-reject-'));
  try {
    const large = join(directory, 'private-record');
    const link = join(directory, 'linked-record');
    await writeFile(large, Buffer.alloc(1024 * 1024 + 1));
    await symlink(large, link);
    await expect(acquireSource({ file: large, citation })).rejects.toThrow('at most 1 MiB');
    await expect(acquireSource({ file: link, citation })).rejects.toThrow('stable regular file');
    const oversized = (async (_input) => new Response(new Uint8Array(1024 * 1024 + 1))) as typeof fetch;
    await expect(acquireSource({ url: sourceUrl }, { fetch: oversized })).rejects.toThrow('at most 1 MiB');
    const failed = (async (_input): Promise<Response> => {
      throw new Error(`Request failed at ${sourceUrl}?token=private`);
    }) as typeof fetch;
    expect(await runOnDemandCli(['acquire', '--url', sourceUrl], { fetch: failed })).toEqual({
      exitCode: 2,
      stderr: 'Could not retrieve the HTTPS record.\n',
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('an image import keeps each proposed frame on its statement and the original source on its file', async () => {
  const source = {
    source: 'studio',
    external_id: 'lantern',
    field_group: 'cover' as const,
    record_revision: '1',
    converter_revision: '1',
    digest: 'a'.repeat(64),
  };
  const references = [
    { parts: [{ property: { id: 'schema:url' }, value: { type: 'value' as const, content: citation } }] },
  ];
  const input: ImageProposal = {
    property: 'rezics:galleryImage',
    idempotencyKey,
    request: {
      containerId: edition,
      sourceUrl,
      credit: {
        rightsHolder: 'Studio',
        via: { name: 'Publisher', url: citation },
        license: 'CC-BY-4.0',
        obligations: ['cc:Attribution'],
      },
      provenance: { ...source, references },
    },
  };
  const mediaId = '019a1b2c-3d4e-7f00-8a00-ed170e000004';
  const identity = { id: mediaId, containerId: edition, purpose: 'cover' };
  const writes: unknown[] = [];
  const sent: string[] = [];
  let rejected = true;
  let loseReply = false;
  let reservations = 0;
  const fetcher = (async (inputUrl, init) => {
    const request = new Request(inputUrl, init);
    const path = new URL(request.url).pathname;
    if (path === '/v1/media:importFromUrl') {
      reservations++;
      expect(await request.json()).toEqual(input.request);
      return Response.json({ media: { ...identity, state: 'reserved' } }, { status: 202 });
    }
    if (path === '/v1/media/' + mediaId + ':importStatus') {
      const status = rejected
        ? { state: 'rejected', rejection: { code: 'image-rejected' }, byteCount: null, mediaType: null, sha256: null }
        : { state: 'available', byteCount: 100, mediaType: 'image/webp', sha256: 'b'.repeat(64) };
      const { credit, provenance } = input.request;
      return Response.json({ media: { ...identity, ...status, credit, provenance } });
    }
    if (path !== '/v1/subjects:batchWrite') throw new Error('Unexpected request');
    const body = await request.text();
    sent.push(body);
    const batch = JSON.parse(body) as { commands: [{ key: string }] };
    writes.push(batch);
    if (loseReply) throw new Error('Lost candidate receipt');
    return Response.json({ results: [{ key: batch.commands[0].key, status: 201, value: { candidate, revision: 2 } }] });
  }) as typeof fetch;
  const destination = { apiOrigin, token, fetch: fetcher };
  await expect(submitImageProposal({ ...input, role: 'cover' }, destination)).rejects.toThrow('schema:image');
  await expect(
    submitImageProposal({ ...input, property: 'schema:image', aspectRatio: '3:0' }, destination),
  ).rejects.toThrow('rezics:imageAspectRatio');
  expect(reservations).toBe(0);
  expect(await submitImageProposal({ ...input, idempotencyKey: 'rejected' }, destination)).toEqual({
    kind: 'image-rejected',
    mediaId,
  });
  expect(writes).toHaveLength(0);
  rejected = false;
  expect(await submitImageProposal(input, destination)).toEqual({
    kind: 'proposed-awaiting-review',
    subjectId: edition,
    mediaId,
    candidate,
    revision: 2,
  });
  expect(writes).toEqual([
    {
      commands: [
        {
          op: 'propose',
          subject: edition,
          key: idempotencyKey,
          source,
          statement: {
            property: { id: 'rezics:galleryImage' },
            value: { type: 'value', content: mediaId },
            references,
          },
        },
      ],
    },
  ]);
  const banner = {
    ...input,
    property: 'schema:image' as const,
    idempotencyKey: 'lantern-banner',
    role: 'banner',
    aspectRatio: '3:1',
    focusX: '75',
    focusY: '0',
    zoom: '110',
  };
  expect((await submitImageProposal(banner, destination)).kind).toBe('proposed-awaiting-review');
  const proposed = {
    property: { id: 'schema:image' },
    value: { type: 'value', content: mediaId },
    qualifiers: [
      { property: { id: 'rezics:imageRole' }, value: { type: 'value', content: 'banner' } },
      { property: { id: 'rezics:imageAspectRatio' }, value: { type: 'value', content: '3:1' } },
      { property: { id: 'rezics:imageFocusX' }, value: { type: 'value', content: '75' } },
      { property: { id: 'rezics:imageFocusY' }, value: { type: 'value', content: '0' } },
      { property: { id: 'rezics:imageZoom' }, value: { type: 'value', content: '110' } },
    ],
    references,
  };
  expect(writes[1]).toEqual({
    commands: [{ op: 'propose', subject: edition, key: banner.idempotencyKey, source, statement: proposed }],
  });
  expect(checkStatementInput(proposed, bundledRelease).violations).toEqual([]);

  // Fill the actual proposal envelope with grouped citations, leaving the reservation smaller.
  banner.idempotencyKey = 'k'.repeat(255);
  const boundary = {
    commands: [{ op: 'propose', subject: edition, key: banner.idempotencyKey, source, statement: proposed }],
  };
  const part = references[0]!.parts[0]!;
  for (let group = 0; group < 3; group++) {
    references.push({
      parts: Array.from({ length: 16 }, (_, index) => ({
        ...part,
        value: { ...part.value, content: `${citation}-${group}-${index}-雪` },
      })),
    });
  }
  const padding = 65536 - Buffer.byteLength(JSON.stringify(boundary));
  const parts = references.slice(1).flatMap((ref) => ref.parts);
  parts.forEach(({ value }, index) => {
    value.content += 'a'.repeat(Math.floor(padding / parts.length) + Number(index < padding % parts.length));
  });
  const previousReservations = reservations;
  part.value.content += 'x';
  expect(Buffer.byteLength(JSON.stringify(boundary))).toBe(65537);
  expect(Buffer.byteLength(JSON.stringify(banner.request))).toBeLessThanOrEqual(65536);
  await expect(submitImageProposal(banner, destination)).rejects.toThrow('image proposal');
  expect(reservations).toBe(previousReservations);
  expect(sent).toHaveLength(2);

  part.value.content = citation;
  loseReply = true;
  expect((await submitImageProposal(banner, destination)).kind).toBe('delivery-unknown');
  expect(Buffer.byteLength(sent[2]!)).toBe(65536);
  loseReply = false;
  expect(await submitImageProposal(banner, destination)).toMatchObject({ kind: 'proposed-awaiting-review', candidate });
  expect(sent).toHaveLength(4);
  expect(sent[3]).toBe(sent[2]!);
});
