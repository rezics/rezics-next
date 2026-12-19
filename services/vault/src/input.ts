import { pushLimit, type Batch } from '@rezics/vault/protocol';
import T from 'typebox';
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
const wrappedKey = bytes(88);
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

function validate<V>(check: { Check(value: unknown): value is V }) {
  return (input: unknown) => {
    requireThat(check.Check(input));
    return input;
  };
}

function validateBatch({ created, revisions }: Batch) {
  // The exact timestamp is part of the authenticated message.
  const timestamp = new Date(created);
  requireThat(Number.isFinite(timestamp.valueOf()) && timestamp.toISOString() === created);
  for (const { ciphertext } of revisions) {
    const buffer = Buffer.from(ciphertext, 'base64');
    requireThat(buffer.length >= 40 && buffer.toString('base64') === ciphertext);
  }
}

const commit = validate(Compile(T.Object({ epoch: counter, batch }, closed)));
const push = validate(
  Compile(T.Object({ epoch: counter, batches: T.Array(batch, { minItems: 2, maxItems: pushLimit }) }, closed)),
);
export const input = {
  id: validate(Compile(uuid)),
  count(value: unknown) {
    requireThat(typeof value === 'string' && /^(0|[1-9][0-9]*)$/.test(value) && Number.isSafeInteger(Number(value)));
    return Number(value);
  },
  profile: validate(
    Compile(T.Object({ id: uuid, publicKey: key, signingKey: key, wrappedKey, recovery: bytes(72) }, closed)),
  ),
  key: validate(Compile(T.Object({ previous: wrappedKey, wrappedKey }, closed))),
  trust: validate(
    Compile(T.Object({ id: uuid, device: uuid, verifier: key, unlock: bytes(72), proof: bytes(64) }, closed)),
  ),
  requestKey: validate(Compile(T.Object({ id: uuid, publicKey: key }, closed))),
  deviceApproval: validate(Compile(T.Object({ authority: uuid, box, proof: bytes(64) }, closed))),
  delegation: validate(Compile(T.Object({ box, proof: bytes(64) }, closed))),
  replacement: validate(Compile(T.Object({ previous: wrappedKey, wrappedKey, proof: bytes(64) }, closed))),
  label: validate(
    Compile(
      T.Object(
        {
          ciphertext: T.String({ minLength: 56, maxLength: 4096, pattern: '^[A-Za-z0-9+/]+=*$' }),
          box,
        },
        closed,
      ),
    ),
  ),
  vault: validate(Compile(T.Object({ destroyKey: key }, closed))),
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
  grant: validate(Compile(T.Object({ member, ...envelopes }, closed))),
  emergency: validate(
    Compile(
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
  ),
  destroy: validate(Compile(T.Object({ request: destruction, signature: bytes(64) }, closed))),
};
