import { lazy, Suspense } from 'react';
import { Search } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { markerCopy } from '../features/catalogue/cite/marker-copy';
import type { ProjectMarker } from '../features/catalogue/cite/project-review';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { findCopy } from './manuscript-find-copy';

const ProjectReview = lazy(() =>
  import('../features/catalogue/cite/project-review').then(({ ProjectReview }) => ({ default: ProjectReview })),
);

export function MarkerComparison({
  locale,
  citation,
  back,
  choose,
}: {
  locale: Locale;
  citation: ProjectMarker | undefined;
  back: () => void;
  choose: (item: ProjectMarker, same: boolean) => void;
}) {
  const title = findCopy[locale].title;
  return (
    <div
      className="min-w-0"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          back();
        }
      }}
    >
      <Suspense fallback={<p role="status">{m.candidate_loading({}, { locale })}</p>}>
        <ProjectReview
          locale={locale}
          close={back}
          locate={{
            back: title,
            current: citation,
            action: (item) => {
              const marker = item.original.marker.text;
              if (marker.length > 256) return <p className="studio-help">{markerCopy[locale].long}</p>;
              const same =
                !!citation &&
                item.before === citation.before &&
                item.after === citation.after &&
                item.original.position === citation.original.position;
              return (
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control mt-1 h-auto whitespace-normal aria-current:bg-muted"
                  aria-current={same || undefined}
                  onClick={() => choose(item, same)}
                >
                  <Search aria-hidden />
                  {title}
                  <span className="sr-only">
                    {' '}
                    · {marker} · {item.original.id}
                  </span>
                </Button>
              );
            },
          }}
        />
      </Suspense>
    </div>
  );
}

/** The paired passage and the new owner of a number are independent. */
export function MarkerContext({
  citation: { original, revised, redirected },
  locale,
  compact,
}: {
  citation: ProjectMarker;
  locale: Locale;
  compact?: boolean;
}) {
  const o = { locale };
  const from = m.collection_review_before({}, o);
  const to = m.collection_review_after({}, o);
  const label = redirected ? m.cite_history_redirected({}, o) : markerCopy[locale].title;
  const content = (
    <div className="grid min-w-0 gap-1 text-sm wrap-anywhere">
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-semibold">{m.subject_source({}, o)}</span>
        <code dir="ltr" className="text-xs select-all">
          {original.id}
        </code>
      </p>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-muted-foreground">{from}</span>
        <bdi dir="ltr" className="font-semibold whitespace-pre-wrap">
          {original.marker.text}
        </bdi>
        {m.changes_revision({ revision: String(original.revision) }, o)}
        {original.review && <span>{m.reporter_status_pending({}, o)}</span>}
      </p>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-muted-foreground">{to}</span>
        {revised ? (
          <>
            {original.location !== revised.location && m.cite_history_location({}, o)}
            <bdi dir="ltr" className="font-semibold whitespace-pre-wrap">
              {revised.marker?.text ??
                [m.cite_draft_unused({}, o), revised.location || m.cite_inline_whole({}, o)].join(' · ')}
            </bdi>
            {m.changes_revision({ revision: String(revised.revision) }, o)}
            {revised.review && <span>{m.reporter_status_pending({}, o)}</span>}
          </>
        ) : (
          m.package_project_removed({}, o)
        )}
      </p>
      {redirected && (
        <p className="flex flex-wrap items-baseline gap-x-2">
          <strong>{label}</strong>
          <bdi dir="ltr" className="font-semibold">
            [{original.marker.number}]
          </bdi>
          <code dir="ltr" className="text-xs select-all">
            {redirected}
          </code>
        </p>
      )}
      <p className="text-muted-foreground">{markerCopy[locale].hint}</p>
    </div>
  );
  if (!compact) return content;
  return (
    <NativeDisclosure
      className="min-w-0 text-sm wrap-anywhere"
      label={
        <>
          {label} · <bdi dir="ltr">{original.marker.text}</bdi>
        </>
      }
    >
      {content}
    </NativeDisclosure>
  );
}
