import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import type { DiscoveryFilterDocument } from '@rezics/filter';
import { ProblemError } from '../http/problem-error.ts';
import type { DiscoveryUnionHit } from '../search/index.ts';
import { routeOf } from '../route/route.ts';
import type { FeedItem } from './feed-contract.ts';
import { literalText, readTextExpression, type TextNode } from '@rezics/search-text';

/** This input is data. Even a phrase containing operators has no authority to change the query. */
export function readFeedFocus(focus: string): TextNode {
  const phrases = focus.split(',');
  if (
    phrases.length > 8 ||
    new TextEncoder().encode(focus).length > 512 ||
    new Set(phrases).size !== phrases.length ||
    phrases.some(
      (term) =>
        !term ||
        term !== term.trim() ||
        !term.isWellFormed() ||
        Array.from(term).length > 48 ||
        /[，、;；\u0000-\u001f\u007f]/u.test(term),
    )
  )
    throw new ProblemError('invalid_request');
  try {
    const children = phrases.map((term) => literalText(term));
    const text = readTextExpression(children.length === 1 ? children[0] : { kind: 'or', children });
    if (text) return text;
  } catch {
    // Search bounds apply to the combined literal tree as well as individual phrases.
  }
  throw new ProblemError('invalid_request');
}

export function homeDiscoverySelection(kind: string | undefined): {
  filter?: DiscoveryFilterDocument;
  publicCatalogue: boolean;
} {
  return {
    ...(kind !== undefined && { filter: { kind: { in: [kind] } } }),
    // The default Home population has its own admission. Explicit Search scopes keep their existing checks.
    publicCatalogue: kind === undefined || BOOK_CATALOGUE_TYPES.some((type) => type === kind),
  };
}

/** Search owns native summaries and final eligibility. Mapping does no owner reads or refills. */
export function feedDiscoveryItem(hit: DiscoveryUnionHit): Extract<FeedItem, { source: 'discovery' }> {
  const { key, summary } = hit;
  if (routeOf(key.id) !== key.route || key.id !== summary.value.id) throw new ProblemError('dependency_unavailable');
  const owner = summary.kind === 'collection' ? 'commerce' : key.owner;
  const common = {
    id: `discovery:${owner}:${key.id}`,
    source: 'discovery' as const,
    occurredAt: null,
  };
  switch (summary.kind) {
    case 'subject': {
      if (key.owner !== 'semantic' || key.kind !== summary.value.type || key.id !== summary.value.id)
        throw new ProblemError('dependency_unavailable');
      return {
        ...common,
        key: {
          owner: 'semantic',
          kind: key.kind,
          route: key.route,
          id: key.id,
        },
        summary: summary.value,
        destination: {
          kind: 'subject',
          id: key.id,
          title: summary.value.label?.value ?? null,
        },
      };
    }
    case 'account': {
      if (key.owner !== 'accounts' || key.kind !== 'account' || key.id !== summary.value.id)
        throw new ProblemError('dependency_unavailable');
      const { id, accountKind, handle, displayName, automated, operatorId, avatar, verifiedAgent } = summary.value;
      return {
        ...common,
        key: {
          owner: 'accounts',
          kind: 'account',
          route: key.route,
          id: key.id,
        },
        summary: { id, accountKind, handle, displayName, automated, operatorId, avatar, verifiedAgent },
        destination: {
          kind: 'account',
          id: key.id,
          title: summary.value.displayName ?? summary.value.handle,
        },
      };
    }
    case 'collection': {
      if (key.owner !== 'library' || key.kind !== 'collection' || key.id !== summary.value.id)
        throw new ProblemError('dependency_unavailable');
      return {
        ...common,
        key: { owner: 'commerce', kind: 'collection', route: key.route, id: key.id },
        summary: summary.value,
        destination: { kind: 'collection', id: key.id, title: summary.value.title },
      };
    }
    case 'review': {
      if (key.owner !== 'content' || key.kind !== 'review' || key.id !== summary.value.id)
        throw new ProblemError('dependency_unavailable');
      const { id, kind, title, author, excerpt, subject } = summary.value;
      return {
        ...common,
        key: { owner: 'content', kind: 'review', route: key.route, id: key.id },
        summary: {
          id,
          kind,
          title,
          ...(author === undefined ? {} : { author }),
          ...(excerpt === undefined ? {} : { excerpt }),
          ...(subject === undefined ? {} : { subject }),
        },
        destination: { kind: 'thread', id: key.id, title },
      };
    }
    case 'template':
      // The independent template catalogue is searchable, outside Home's closed feed kinds.
      throw new ProblemError('invalid_request');
    case 'realm': {
      if (key.owner !== 'community' || key.kind !== 'realm' || key.id !== summary.value.id)
        throw new ProblemError('dependency_unavailable');
      const { id, title, address, summary: description } = summary.value;
      return {
        ...common,
        key: { owner: 'community', kind: 'realm', route: key.route, id: key.id },
        summary: {
          id,
          title,
          address,
          ...(description === undefined ? {} : { summary: description }),
        },
        destination: {
          kind: 'realm',
          id: key.id,
          title,
          address,
        },
      };
    }
    default:
      // Also refuse unknown runtime input instead of treating it as an Account.
      summary satisfies never;
      throw new ProblemError('dependency_unavailable');
  }
}
