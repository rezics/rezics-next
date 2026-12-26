import { chunkBytes, chunkOverhead, pushLimit, validChunkSize, type Batch } from '@rezics/vault/protocol';
import T, { type TSchema } from 'typebox';
import { Compile } from 'typebox/compile';
import { requireThat } from './store.ts';

const uuid = T.String({ pattern: '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' });
const counter = T.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER });
const closed = { additionalProperties: false } as const;

function bytes(size: number) {
  const padding = (3 - (size % 3)) % 3;
  return T.String({
    pattern: '^[A-Za-z0-9+/]{' + (Math.ceil(size / 3) * 4 - padding) + '}' + '='.repeat(padding) + '$',
  });
}

const key = bytes(32);
const wrappedKey = T.Union([bytes(88), T.Null()]);
const box = bytes(112);
const person = {
  id: uuid,
  publicKey: key,
  signingKey: key,
};
const member = T.Object(
  {
    ...person,
    proof: bytes(64),
    item: T.Union([uuid, T.Null()]),
    write: T.Boolean(),
    history: T.Boolean(),
  },
  closed,
);
const envelopes = {
  head: counter,
  epoch: counter,
  boxes: T.Array(T.Object({ revision: uuid, box }, closed)),
};
const emergencyGrant = T.Object(
  {
    member: T.Object(
      {
        ...person,
        proof: bytes(64),
        emergency: uuid,
        item: T.Null(),
        write: T.Literal(false),
        history: T.Literal(false),
      },
      closed,
    ),
    ...envelopes,
  },
  closed,
);
const revision = T.Object(
  {
    id: uuid,
    item: uuid,
    parents: T.Array(uuid),
    fileVersion: T.Optional(uuid),
    chunks: T.Optional(T.Array(bytes(32), { minItems: 1 })),
    restoredFrom: T.Optional(uuid),
    ciphertext: T.String({ minLength: 56, pattern: '^[A-Za-z0-9+/]+=*$' }),
    keys: T.Array(T.Object({ recipient: uuid, box }, closed), { minItems: 1 }),
  },
  closed,
);
const batch = T.Object(
  {
    id: uuid,
    created: T.String(),
    review: T.Optional(T.Object({ epoch: counter, audience: key, through: T.Optional(counter) }, closed)),
    revisions: T.Array(revision, { minItems: 1 }),
  },
  closed,
);
const destruction = T.Object(
  {
    id: uuid,
    vault: uuid,
    head: counter,
    target: uuid,
    kind: T.Union([T.Literal('vault'), T.Literal('item'), T.Literal('revision')]),
  },
  closed,
);

function validate<S extends TSchema>(schema: S) {
  const check = Compile(schema);
  return (input: unknown) => {
    requireThat(check.Check(input));
    return input;
  };
}

function validateBatch({ created, revisions, review }: Batch) {
  // The exact timestamp is part of the authenticated message.
  const timestamp = new Date(created);
  requireThat(Number.isFinite(timestamp.valueOf()) && timestamp.toISOString() === created);
  requireThat(!!review || revisions.every((row) => !row.restoredFrom));
  for (const { ciphertext, chunks, fileVersion } of revisions) {
    requireThat(!!fileVersion === !!chunks);
    if (chunks) requireThat(chunks.every((digest) => Buffer.from(digest, 'base64').toString('base64') === digest));
    const buffer = Buffer.from(ciphertext, 'base64');
    requireThat(buffer.length >= 40 && buffer.toString('base64') === ciphertext);
  }
}

const chunk = validate(
  T.Object(
    {
      item: uuid,
      parts: counter,
      data: T.String({ minLength: 40, maxLength: Math.ceil((chunkBytes + chunkOverhead) / 3) * 4 }),
    },
    closed,
  ),
);
const commit = validate(T.Object({ epoch: counter, batch }, closed));
const push = validate(
  T.Object({ epoch: counter, batches: T.Array(batch, { minItems: 2, maxItems: pushLimit }) }, closed),
);
export const input = {
  id: validate(uuid),
  count(value: unknown) {
    requireThat(typeof value === 'string' && /^(0|[1-9][0-9]*)$/.test(value) && Number.isSafeInteger(Number(value)));
    return Number(value);
  },
  managed: validate(
    T.Union([
      T.Object({ recipient: bytes(294), destroyKey: key, temporary: T.Literal(false) }, closed),
      T.Object({ recipient: bytes(294), expected: uuid, temporary: T.Boolean() }, closed),
    ]),
  ),
  profile: validate(
    T.Object(
      {
        id: uuid,
        publicKey: key,
        signingKey: key,
        protectionId: uuid,
        wrappedKey,
        recovery: bytes(72),
        recoveryVerifier: key,
      },
      closed,
    ),
  ),
  key: validate(T.Object({ previous: uuid, protectionId: uuid, wrappedKey }, closed)),
  trust: validate(
    T.Object(
      {
        id: uuid,
        device: uuid,
        verifier: key,
        unlock: bytes(72),
        proof: bytes(64),
        recoveryProof: T.Optional(bytes(64)),
      },
      closed,
    ),
  ),
  requestKey: validate(T.Object({ id: uuid, publicKey: key }, closed)),
  deviceApproval: validate(T.Object({ authority: uuid, box, proof: bytes(64), promote: T.Boolean() }, closed)),
  finishUnlock: validate(T.Object({ previous: uuid, temporary: T.Boolean() }, closed)),
  delegation: validate(T.Object({ box, proof: bytes(64) }, closed)),
  replacement: validate(
    T.Object({ previous: uuid, protectionId: uuid, wrappedKey: bytes(88), proof: bytes(64) }, closed),
  ),
  label: validate(
    T.Object(
      {
        ciphertext: T.String({ minLength: 56, maxLength: 4096, pattern: '^[A-Za-z0-9+/]+=*$' }),
        box,
      },
      closed,
    ),
  ),
  vault: validate(T.Object({ destroyKey: key }, closed)),
  chunk(position: number, value: unknown) {
    const { item, parts, data } = chunk(value);
    const bytes = Buffer.from(data, 'base64');
    requireThat(validChunkSize(bytes.length, position, parts) && bytes.toString('base64') === data);
    return { item, parts, bytes, data };
  },
  commit(value: unknown) {
    const result = commit(value);
    validateBatch(result.batch);
    return result;
  },
  push(value: unknown) {
    const result = push(value);
    requireThat(new Set(result.batches.map((b) => b.id)).size === result.batches.length);
    for (const batch of result.batches) validateBatch(batch);
    return result;
  },
  grant: validate(T.Object({ member, ...envelopes }, closed)),
  emergency: validate(
    T.Union([
      T.Object(
        {
          id: uuid,
          action: T.Literal('invite'),
          role: T.Union([T.Literal('read'), T.Literal('takeover')]),
          contact: T.Object(person, closed),
          vault: T.Union([uuid, T.Null()]),
          delay: T.Union([T.Literal(7), T.Literal(14), T.Literal(30)]),
        },
        closed,
      ),
      T.Object(
        {
          id: uuid,
          version: counter,
          action: T.Literal('confirm'),
          grant: T.Optional(emergencyGrant),
          transfer: T.Optional(T.Object({ box, proof: bytes(64) }, closed)),
        },
        closed,
      ),
      T.Object(
        {
          id: uuid,
          version: counter,
          action: T.Union([
            T.Literal('accept'),
            T.Literal('decline'),
            T.Literal('revoke'),
            T.Literal('request'),
            T.Literal('cancel'),
            T.Literal('deny'),
            T.Literal('claim'),
          ]),
        },
        closed,
      ),
    ]),
  ),
  destroy: validate(T.Object({ request: destruction, signature: bytes(64) }, closed)),
};
