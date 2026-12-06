import { memoizedValue } from '../memoized.ts';
import { DocumentSnapshotSchema, type DocumentSnapshot } from '@rezics/document';
import { t } from 'elysia';
import type { Static } from 'typebox';
import type { Actor } from '../request/access.ts';
import { accessCheck, deadlineClient, readExactPublishedRulesForAuthoring, within } from './domain-ports.ts';
import { routeOf } from '../route/route.ts';
import type { ReadContext } from '../content/model.ts';
import { readRealmSettingsPage, type RealmSettingsPage } from './settings-page.ts';
import type { CommunityAmbient } from './ambient.ts';
import type { RealmDependencies } from './realm.ts';

const closed = { additionalProperties: false } as const;
const id = t.String({ format: 'uuid' });
const reference = t.Object({ postId: id, revisionId: id }, closed);
const actionState = t.Union([
  t.Object({ state: t.Literal('allowed') }, closed),
  t.Object({ state: t.Literal('denied') }, closed),
  t.Object({ state: t.Literal('unavailable') }, closed),
  t.Object({ state: t.Literal('stale') }, closed),
]);

export const RulesAuthoringQuerySchema = t.Object({}, closed);

export function RulesAuthoringPageSchema() {
  return memoizedValue(RulesAuthoringPageSchema, () =>
    t.Object(
      {
        realm: t.Object({ realmId: id, head: id }, closed),
        current: t.Union([
          t.Object({ state: t.Literal('none'), reference: t.Null() }, closed),
          t.Object(
            {
              state: t.Literal('available'),
              reference,
              title: t.Union([t.String({ maxLength: 1024 }), t.Null()]),
              authorId: id,
              threadId: id,
              mediaIds: t.Array(id, { maxItems: 32 }),
              body: DocumentSnapshotSchema,
              language: t.Union([t.String({ maxLength: 128 }), t.Null()]),
              licence: t.String({ maxLength: 256 }),
              sha256: t.String({ pattern: '^[0-9a-f]{64}$' }),
              currentRevision: t.Boolean(),
            },
            closed,
          ),
          t.Object({ state: t.Literal('erased'), reference }, closed),
          t.Object({ state: t.Literal('concealed'), reference }, closed),
          t.Object({ state: t.Literal('unavailable'), reference: t.Union([reference, t.Null()]) }, closed),
        ]),
        actions: t.Object({ attach: actionState, create: actionState, edit: actionState }, closed),
      },
      closed,
    ),
  );
}
export type RulesAuthoringPage = Static<ReturnType<typeof RulesAuthoringPageSchema>>;
export type RulesAuthoringDependencies = Pick<RealmDependencies, 'pool' | 'access' | 'clock'> & CommunityAmbient;

function languageOf(body: DocumentSnapshot): string | null {
  for (const node of body.doc.content ?? []) {
    const language = node.attrs?.lang;
    if (typeof language === 'string') return language;
  }
  return null;
}

function action(state: 'allowed' | 'denied' | 'unavailable' | 'stale') {
  return { state } as const;
}

export async function readRealmRulesAuthoringPage(
  deps: RulesAuthoringDependencies,
  actor: Actor,
  realmId: string,
  context: ReadContext,
): Promise<RulesAuthoringPage> {
  const initial = await readRealmSettingsPage(deps, actor, realmId, {
    deadline: context.deadline,
  });
  const referenceValue = initial.snapshot.presentation.rules;

  const settings: RealmSettingsPage = await readRealmSettingsPage(deps, actor, realmId, {
    deadline: context.deadline,
  });
  const sameReference =
    settings.snapshot.head === initial.snapshot.head &&
    settings.snapshot.presentation.rules?.postId === referenceValue?.postId &&
    settings.snapshot.presentation.rules?.revisionId === referenceValue?.revisionId;
  let current: RulesAuthoringPage['current'] = { state: 'none', reference: null };
  let edit = action('denied');
  if (!sameReference) {
    const latestReference = settings.snapshot.presentation.rules;
    current = {
      state: 'unavailable',
      reference: latestReference ? { postId: latestReference.postId, revisionId: latestReference.revisionId } : null,
    };
    edit = action('unavailable');
  } else if (referenceValue) {
    const referenceKey = { postId: referenceValue.postId, revisionId: referenceValue.revisionId };
    try {
      const details = await readExactPublishedRulesForAuthoring(deps, [{ ...referenceKey, realmId }], context);
      const item = details.get(`${realmId}/${referenceKey.postId}/${referenceKey.revisionId}`);
      if (item?.state === 'available') {
        current = {
          state: 'available',
          reference: referenceKey,
          title: item.title,
          authorId: item.authorId,
          threadId: item.threadId,
          mediaIds: [...item.mediaIds],
          body: item.rules.body,
          language: languageOf(item.rules.body),
          licence: item.rules.licence,
          sha256: item.rules.sha256,
          currentRevision: item.currentRevision,
        };
        edit = item.currentRevision ? action(item.revisionAction) : action('stale');
      } else if (item?.state === 'erased') {
        current = { state: 'erased', reference: referenceKey };
        edit = action('denied');
      } else if (!item || item.state === 'concealed') {
        current = { state: 'concealed', reference: referenceKey };
        edit = action('denied');
      }
    } catch {
      current = { state: 'unavailable', reference: referenceKey };
      edit = action('unavailable');
    }
  }
  const attach = settings.operations.update.available ? action('allowed') : action('denied');
  let create = action(sameReference ? 'denied' : 'stale');
  if (sameReference && settings.operations.update.available) {
    try {
      const resource = { route: routeOf(realmId)!, id: realmId };
      const check = await accessCheck(deps.access, actor, 'thread:create', resource, {
        pool: deps.pool,
        deadline: context.deadline,
      });
      create = action(
        (await within(context.deadline, () => check(deadlineClient(deps.pool, context.deadline))))
          ? 'allowed'
          : 'denied',
      );
    } catch {
      create = action('unavailable');
    }
  }

  return {
    realm: { realmId, head: settings.snapshot.head },
    current,
    actions: { attach, create, edit },
  } as RulesAuthoringPage;
}
