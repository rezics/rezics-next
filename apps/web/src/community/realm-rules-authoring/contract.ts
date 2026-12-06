import { checkDocument, serializeDocument, type DocumentSnapshot } from '@rezics/document';
import * as v from 'valibot';
import type { WriteFailure } from '../../threads/actions';

const id = v.pipe(v.string(), v.uuid());
const reference = v.strictObject({ postId: id, revisionId: id });
const action = v.strictObject({ state: v.picklist(['allowed', 'denied', 'unavailable', 'stale']) });
const current = v.variant('state', [
  v.strictObject({ state: v.literal('none'), reference: v.null() }),
  v.strictObject({
    state: v.literal('available'),
    reference,
    title: v.nullable(v.pipe(v.string(), v.maxLength(1024))),
    authorId: id,
    threadId: id,
    mediaIds: v.pipe(v.array(id), v.maxLength(32)),
    body: v.unknown(),
    language: v.nullable(v.pipe(v.string(), v.maxLength(128))),
    licence: v.pipe(v.string(), v.maxLength(256)),
    sha256: v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/)),
    currentRevision: v.boolean(),
  }),
  v.strictObject({ state: v.literal('erased'), reference }),
  v.strictObject({ state: v.literal('concealed'), reference }),
  v.strictObject({ state: v.literal('unavailable'), reference: v.nullable(reference) }),
]);

export const rulesAuthoringResponseSchema = v.strictObject({
  realm: v.strictObject({ realmId: id, head: id }),
  current,
  actions: v.strictObject({ attach: action, create: action, edit: action }),
});

export type RulesAuthoringResponse = Omit<v.InferOutput<typeof rulesAuthoringResponseSchema>, 'current'> & {
  current:
    | { state: 'none'; reference: null }
    | {
        state: 'available';
        reference: { postId: string; revisionId: string };
        title: string | null;
        authorId: string;
        threadId: string;
        mediaIds: readonly string[];
        body: DocumentSnapshot;
        language: string | null;
        licence: string;
        sha256: string;
        currentRevision: boolean;
      }
    | { state: 'erased' | 'concealed'; reference: { postId: string; revisionId: string } }
    | { state: 'unavailable'; reference: { postId: string; revisionId: string } | null };
};
export type RulesAuthoringRead =
  | { kind: 'ready'; value: RulesAuthoringResponse }
  | { kind: 'denied' }
  | { kind: 'unavailable' };

export function parseRulesAuthoringResponse(value: unknown): RulesAuthoringResponse {
  const result = v.parse(rulesAuthoringResponseSchema, value);
  if (result.current.state === 'available' && !isRulesDocument(result.current.body))
    throw new TypeError('Invalid native rules document');
  return result as RulesAuthoringResponse;
}

export const rulesLicence = 'LicenseRef-rezics-terms';

export function isRulesDocument(value: unknown): value is DocumentSnapshot {
  return (
    checkDocument(value) &&
    value.profile === 'text' &&
    new TextEncoder().encode(serializeDocument(value)).byteLength <= 65_536
  );
}

export function rulesLanguage(body: DocumentSnapshot): string | null {
  for (const node of body.doc.content ?? []) {
    const value = node.attrs?.lang;
    if (typeof value === 'string') return value;
  }
  return null;
}

export const rulesOpeningSchema = v.strictObject({
  realmId: id,
  expectedHead: id,
  title: v.pipe(
    v.string(),
    v.minLength(1),
    v.maxLength(1024),
    v.check((title) => title.trim().length > 0),
  ),
  body: v.custom<DocumentSnapshot>(isRulesDocument),
  idempotencyKey: id,
});

export type RulesOpeningCommand = v.InferOutput<typeof rulesOpeningSchema>;
export type PublishedRulesRevision = Readonly<{
  postId: string;
  revisionId: string;
  title: string | null;
  authorId: string;
  body: DocumentSnapshot;
  language: string | null;
  licence: string;
  sha256: string;
}>;

export type RulesOpeningResult = { ok: true; value: PublishedRulesRevision } | WriteFailure;
