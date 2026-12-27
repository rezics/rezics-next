import { CircleHelp } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import type { Stmt } from '../pages/shared';

const WEIGHT = 'rezics:sourceTagWeight';
const METRIC = 'rezics:sourceTagWeightMetric';
export const SOURCE_TAG_WEIGHT_PROPERTIES = new Set([WEIGHT, METRIC]);
const SNAPSHOT = 'rezics:sourceSnapshot';
const SOURCE_TAG_ID = 'rezics:sourceTagId';
const VNDB_DOCS = 'https://api.vndb.org/kana#post-vn';
const RECORD_URL = /^https:\/\/vndb\.org\/v[1-9][0-9]{0,9}$/u;
const SNAPSHOT_ID = /^unversioned:sha256:[0-9a-f]{64}$/u;
const TAG_ID = /^g[1-9][0-9]{0,9}$/u;

type Reading =
  | { state: 'absent' }
  | { state: 'empty' | 'unavailable' | 'unsupported' }
  | { state: 'available'; amount: string; recordUrl: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function reading(statement: Stmt): Reading {
  const weights = statement.qualifiers.filter((item) => item.property.id === WEIGHT);
  const metrics = statement.qualifiers.filter((item) => item.property.id === METRIC);
  if (!weights.length && !metrics.length) return { state: 'absent' };
  if (metrics.length !== 1) return { state: 'unavailable' };
  const metric = metrics[0]!.value;
  if (metric.type !== 'value' || typeof metric.content !== 'string') return { state: 'unavailable' };
  if (metric.content !== 'vndbTagsRating') return { state: 'unsupported' };
  if (weights.length !== 1) return { state: 'unavailable' };

  const weight = weights[0]!.value;
  if (weight.type === 'novalue') return { state: 'empty' };
  if (weight.type !== 'value' || !isRecord(weight.content)) return { state: 'unavailable' };
  const content = weight.content;
  if (
    typeof content.amount !== 'string' ||
    !/^\+?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/u.test(content.amount) ||
    content.unit !== '1' ||
    'lowerBound' in content ||
    'upperBound' in content
  )
    return { state: 'unavailable' };
  if (content.amount.length > 127) return { state: 'unavailable' };
  const amount = content.amount.replace(/^\+/u, '');
  const [integer, fraction = ''] = amount.split('.');
  // Compare the supplied decimal token without rounding evidence at either endpoint.
  if (
    !['0', '1', '2', '3'].includes(integer!) ||
    (integer === '0' && !/[1-9]/u.test(fraction)) ||
    (integer === '3' && /[1-9]/u.test(fraction))
  )
    return { state: 'unavailable' };

  const source = statement.references.flatMap((reference) => {
    const recordUrls = reference.parts.flatMap((part) =>
      part.property.id === 'schema:url' && part.value.type === 'value' && typeof part.value.content === 'string'
        ? [part.value.content]
        : [],
    );
    const revisions = reference.parts.flatMap((part) =>
      part.property.id === SNAPSHOT && part.value.type === 'value' && typeof part.value.content === 'string'
        ? [part.value.content]
        : [],
    );
    const tagIds = reference.parts.flatMap((part) =>
      part.property.id === SOURCE_TAG_ID && part.value.type === 'value' && typeof part.value.content === 'string'
        ? [part.value.content]
        : [],
    );
    const recordUrl = recordUrls.find((url) => RECORD_URL.test(url));
    return recordUrl &&
      revisions.length === 1 &&
      tagIds.length === 1 &&
      SNAPSHOT_ID.test(revisions[0]!) &&
      TAG_ID.test(tagIds[0]!)
      ? [recordUrl]
      : [];
  });
  const documentation = statement.references.some((reference) =>
    reference.parts.some(
      (part) => part.property.id === 'schema:url' && part.value.type === 'value' && part.value.content === VNDB_DOCS,
    ),
  );
  if (source.length !== 1 || !documentation) return { state: 'unavailable' };
  return { state: 'available', amount, recordUrl: source[0]! };
}

/** A source metric adapter. Its evidence stays on this exact association, outside viewer actions. */
export function SourceTagWeight({
  statement,
  locale,
  tag,
  descriptionId,
}: {
  statement: Stmt;
  locale: string;
  tag?: string;
  descriptionId?: string;
}) {
  const result = reading(statement);
  const options = { locale: locale as never };
  if (result.state === 'absent') return null;
  if (result.state !== 'available') {
    const status =
      result.state === 'unsupported'
        ? m.subject_source_tag_weight_unsupported({}, options)
        : result.state === 'empty'
          ? m.subject_source_tag_weight_empty({}, options)
          : m.subject_source_tag_weight_unavailable({}, options);
    return (
      <span
        id={descriptionId}
        data-slot="source-tag-weight"
        data-state={result.state}
        className="text-xs text-muted-foreground"
      >
        {status}
      </span>
    );
  }
  const weight = m.subject_source_tag_weight_value({ value: result.amount }, options);
  const help = m.subject_source_tag_weight_source({}, options);
  return (
    <span
      data-slot="source-tag-weight"
      data-state="available"
      className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-x-2 text-xs text-muted-foreground"
    >
      <a
        className="ui-touch-target inline-flex items-center underline underline-offset-4 [overflow-wrap:anywhere] focus-visible:outline-ring"
        aria-label={tag ? weight + ' · ' + tag : undefined}
        title={m.subject_source_tag_weight_record({}, options)}
        href={result.recordUrl}
        data-source-citation={result.recordUrl}
        rel="noopener noreferrer nofollow"
      >
        <span id={descriptionId}>{weight}</span>
      </a>
      <a
        className="ui-touch-target inline-flex min-h-7 min-w-7 items-center justify-center rounded-sm hover:text-foreground focus-visible:outline-ring"
        href={VNDB_DOCS}
        data-source-citation={VNDB_DOCS}
        aria-label={tag ? help + ' · ' + tag : help}
        title={help}
        rel="noopener noreferrer nofollow"
      >
        <CircleHelp aria-hidden="true" className="size-4" />
      </a>
    </span>
  );
}
