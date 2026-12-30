import { canonicalLanguageKey, MAX_LANGUAGE_KEY_LENGTH } from '@rezics/definitions/language';
import {
  checkDocument,
  documentContainsMedia,
  hasDocumentContent,
  parseCanonicalStoredDocument,
  serializeDocument,
  TextSnapshotSchema,
  type DocumentSnapshot,
} from '@rezics/document/snapshot';
import { t } from 'elysia';
import type { PoolClient } from 'pg';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import { memoizedValue } from '../memoized.ts';
import type { Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import selectIntroduction from './collection-introduction.sql';

export function collectionIntroductionSchemas() {
  return memoizedValue(collectionIntroductionSchemas, () => {
    const closed = { additionalProperties: false } as const;
    const post = t.Object(
      {
        postId: t.String({ format: 'uuid' }),
        revisionId: t.String({ format: 'uuid' }),
        language: t.String({ minLength: 1, maxLength: MAX_LANGUAGE_KEY_LENGTH }),
      },
      closed,
    );
    const description = t.Union([t.Unsafe<DocumentSnapshot>(TextSnapshotSchema), t.Null()]);
    const about = t.Union([post, t.Null()]);

    const detail = t.Object({ description, about, aboutUnavailable: t.Optional(t.Literal(true)) }, closed);
    const patch = t.Object(
      { description: t.Optional(description), about: t.Optional(about) },
      { ...closed, minProperties: 1 },
    );

    return { detail, patch };
  });
}

type About = { postId: string; revisionId: string; language: string };
export type CollectionIntroduction = {
  description: DocumentSnapshot | null;
  about: About | null;
  aboutUnavailable?: true;
};
export type IntroductionPatch = Partial<Pick<CollectionIntroduction, 'description' | 'about'>>;
export type StoredIntroductionPatch = { description?: string | null; about?: string | null };
export type CollectionPostCheck = (actor: Actor, target: About, deadline: number) => Promise<boolean>;

function validPost(value: About) {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof value.language === 'string' &&
    canonicalLanguageKey(value.language) === value.language &&
    routeOf(value.postId) !== null &&
    routeOf(value.revisionId) === routeOf(value.postId)
  );
}

/** Capture independent replacements before command admission. Omission must preserve even a withdrawn Post. */
export function introductionPatch(patch: IntroductionPatch) {
  if (!patch || (patch.description === undefined && patch.about === undefined))
    throw new ProblemError('invalid_request');
  const changes: StoredIntroductionPatch = {};
  if (patch.description === null) changes.description = null;
  else if (patch.description !== undefined) {
    const document = patch.description;
    if (
      !checkDocument(document) ||
      document.profile !== 'text' ||
      documentContainsMedia(document.doc) ||
      !hasDocumentContent(document)
    )
      throw new ProblemError('invalid_request');
    const canonical = serializeDocument(document);
    if (Buffer.byteLength(canonical) > 64 * 1024) throw new ProblemError('invalid_request');
    changes.description = canonical;
  }
  let target: About | undefined;
  if (patch.about === null) changes.about = null;
  else if (patch.about !== undefined) {
    if (!validPost(patch.about)) throw new ProblemError('invalid_request');
    const { postId, revisionId, language } = patch.about;
    target = { postId, revisionId, language };
    changes.about = JSON.stringify(target);
  }
  return { changes, target };
}

/** One authorized detail or explicit edit reads the introduction on the same revision as the header. */
export async function readIntroduction(client: Pick<PoolClient, 'query'>, row: { id: string; revision: number }) {
  const value = await nativeSourceQuery(client, selectIntroduction, {
    route: routeOf(row.id)!,
    id: row.id,
    revision: row.revision,
  });
  if (!value) throw new ProblemError('conflict');
  return value;
}

export async function disclosedIntroduction(
  stored: Awaited<ReturnType<typeof readIntroduction>>,
  viewer: Actor,
  editor: boolean,
  check: CollectionPostCheck | undefined,
  deadline: number,
): Promise<CollectionIntroduction | undefined> {
  const description = stored.description === null ? null : parseCanonicalStoredDocument(stored.description);
  if (stored.description !== null && (!description || description.profile !== 'text'))
    throw new ProblemError('dependency_unavailable');
  let about: About | null = null;
  if (stored.about) {
    // A stale or temporarily unreadable Post cannot withhold the curator's independent Description.
    try {
      const target: About = JSON.parse(stored.about);
      if (validPost(target) && check && (await check(viewer, target, deadline))) about = target;
    } catch {
      about = null;
    }
  }
  const aboutUnavailable = !about && !!stored.about && editor;
  if (!description && !about && !aboutUnavailable) return;
  return { description, about, ...(aboutUnavailable ? { aboutUnavailable: true } : {}) };
}
