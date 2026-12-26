import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { sourceLabel, type FeedDefinition } from './model';

/** Only the open editor has a current, authorized collection title. Saved lists need no extra reads. */
export function SourceSummary({
  sources,
  collectionSources = [],
  collectionId,
  collectionTitle,
  keepDraft,
}: Pick<FeedDefinition, 'sources' | 'collectionSources' | 'collectionId'> & {
  collectionTitle?: string | undefined;
  keepDraft?: boolean;
}) {
  const following = sources.filter((source) => !collectionSources.some((member) => member === source));
  const names = collectionSources.map(sourceLabel).join(' · ');
  const label = collectionTitle
    ? m.feeds_origin_named({ sources: names, collection: '\u2068' + collectionTitle + '\u2069' })
    : m.feeds_from_collection({ sources: names });
  return (
    <>
      {following.length > 0 && (
        <span>{m.feeds_origin_following({ sources: following.map(sourceLabel).join(' · ') })}</span>
      )}
      {following.length > 0 && collectionSources.length > 0 && ' + '}
      {collectionSources.length > 0 &&
        (collectionId ? (
          <a
            className="underline underline-offset-2 wrap-anywhere"
            href={'/' + getLocale() + '/collections/' + collectionId}
            {...(keepDraft && { target: '_blank', rel: 'noreferrer' })}
          >
            {label}
          </a>
        ) : (
          label
        ))}
    </>
  );
}
