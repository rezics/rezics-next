import type { DocumentSnapshot } from '@rezics/document';
import { isRealmRulesDocument } from '@rezics/document/realm-rules';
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
    body: v.custom<DocumentSnapshot>(isRealmRulesDocument),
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

export type RulesAuthoringResponse = v.InferOutput<typeof rulesAuthoringResponseSchema>;
export type RulesAuthoringRead =
  | { kind: 'ready'; value: RulesAuthoringResponse }
  | { kind: 'denied' }
  | { kind: 'unavailable' };

export const rulesLicence = 'LicenseRef-rezics-terms';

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
  body: v.custom<DocumentSnapshot>(isRealmRulesDocument),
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
