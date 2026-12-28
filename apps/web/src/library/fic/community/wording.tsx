import type { FicWords } from '@rezics/operations/fic-post';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { FicSourceDestination } from '../source-notice';
import type { Entry } from './actions';
import type { Copy } from './copy';

export function Wording({
  words,
  labels,
  subjects,
  disclosure,
}: {
  words: FicWords;
  labels: Copy;
  subjects: Entry['subjects'];
  disclosure?: { viewer: string; postId: string; revisionId: string };
}) {
  const locale = getLocale();
  const suggestion = words.kind === 'recommendation' ? words : null;
  const related = words.kind === 'reply' ? null : words;
  const metadata = [
    related?.fandom,
    suggestion?.relationship,
    suggestion?.language,
    suggestion?.completion && labels[suggestion.completion],
  ].filter(Boolean);
  const subject = (id: string) => {
    const item = subjects.find((row) => row.id === id);
    if (!item) return <span key={id}>{labels.unspecified}</span>;
    return !disclosure ? (
      <bdi key={id}>{item.label}</bdi>
    ) : (
      <a
        key={id}
        href={subjectHref(item, locale).href}
        className="ui-control inline-flex items-center font-medium underline underline-offset-4"
      >
        <bdi>{item.label}</bdi>
      </a>
    );
  };
  return (
    <div className="grid min-w-0 gap-2 wrap-anywhere">
      {suggestion && (
        <h3 dir="auto" className="text-xl font-semibold tracking-tight">
          {suggestion.title}
        </h3>
      )}
      {metadata.length > 0 && (
        <p dir="auto" className="text-sm text-muted-foreground">
          {metadata.join(' · ')}
        </p>
      )}
      {related?.characterIds?.length ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 text-sm">{related.characterIds.map(subject)}</div>
      ) : null}
      {suggestion && (
        <p className="text-sm text-muted-foreground">
          {suggestion.warnings ? (
            <>
              <span className="font-medium">{labels.warnings}</span> · <bdi>{suggestion.warnings}</bdi>
            </>
          ) : (
            labels.unknownWarnings
          )}
        </p>
      )}
      <p dir="auto" className="leading-relaxed whitespace-pre-wrap">
        {words.text}
      </p>
      {suggestion?.subjectId && <div>{subject(suggestion.subjectId)}</div>}
      {suggestion?.source &&
        (disclosure ? (
          <FicSourceDestination source={suggestion.source} {...disclosure} />
        ) : (
          <bdi>{suggestion.source}</bdi>
        ))}
    </div>
  );
}
