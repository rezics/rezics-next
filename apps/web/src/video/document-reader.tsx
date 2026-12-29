import type { VideoPostOccurrence } from '@rezics/definitions/video';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { videoInterval, type VideoReference } from '@rezics/document/snapshot';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Clapperboard } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserSessionOwner } from '../reader/lifetime/index';
import { lookupSubjectPreviews } from '../subject/preview-lookup';
import { subjectHref } from '../subject/subject-href';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { videoHref, videoParameters } from './links';
import { videoSource } from './passage';

const Player = lazy(() => import('./view').then(({ VideoView }) => ({ default: VideoView })));

export function citeVideoHref(locale: string, reference: VideoReference) {
  const query = new URLSearchParams({ source: reference.subjectId });
  for (const [key, value] of videoParameters(reference)) query.set(key, value);
  return `/${locale}/cite?${query}`;
}

type CitationProps = { reference: VideoReference; post?: VideoPostOccurrence | undefined };

/** Open one independently disclosed work. A hidden, stale or redirected identity cannot supply this citation. */
function VideoVisit({ reference, locale, post }: CitationProps & { locale: string }) {
  const o = { locale: locale as never };
  const { subjectId } = reference;
  const [attempt, retry] = useState(0);
  const [read, setRead] = useState<{ title: string } | 'missing' | 'error'>();
  useEffect(() => {
    const controller = new AbortController();
    setRead(undefined);
    void lookupSubjectPreviews([subjectId], controller.signal).then(
      (records) => {
        if (controller.signal.aborted) return;
        const work = records.get(subjectId);
        setRead(work?.id === subjectId && work.types.some(videoSource) ? { title: work.title } : 'missing');
      },
      () => {
        if (!controller.signal.aborted) setRead('error');
      },
    );
    return () => controller.abort();
  }, [subjectId, attempt]);
  const loading = <p role="status">{m.subject_gallery_loading({}, o)}</p>;
  if (!read) return loading;
  if (read === 'missing') return <p role="status">{m.document_video_unavailable({}, o)}</p>;
  if (read === 'error')
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span role="alert">{m.document_video_read_failed({}, o)}</span>
        <Button type="button" variant="outline" className="ui-control" onClick={() => retry(attempt + 1)}>
          {m.asset_model_retry({}, o)}
        </Button>
      </div>
    );
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <a
          href={videoHref(subjectHref({ id: subjectId, label: read.title }, locale).href, reference)}
          target="_blank"
          rel="noopener noreferrer"
          className="ui-touch-target inline-flex items-center font-semibold underline underline-offset-4 wrap-anywhere"
        >
          <bdi>{read.title}</bdi>
          <span className="sr-only"> · {m.catalogue_context_new_tab({}, o)}</span>
        </a>
        <a
          href={citeVideoHref(locale, reference)}
          target="_blank"
          rel="noopener noreferrer"
          className="ui-touch-target inline-flex items-center text-sm underline underline-offset-4"
        >
          {m.knowledge_reference_cite({}, o)}
          <span className="sr-only"> · {m.catalogue_context_new_tab({}, o)}</span>
        </a>
      </div>
      <Suspense fallback={loading}>
        <Player
          reference={reference}
          {...(post && { post })}
          title={read.title}
          locale={locale}
          context={PAGE_GLOBAL_CONTEXT}
          embed
          incarnation={read}
        />
      </Suspense>
    </div>
  );
}

/** No source, preview, or provider request is made until the reader selects this occurrence. */
export function VideoCitation({ reference, locale = getLocale(), post }: CitationProps & { locale?: string }) {
  const o = { locale: locale as never };
  const trigger = useRef<HTMLButtonElement>(null);
  const [visit, setVisit] = useState<number | 'closing'>();
  const owner = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const open = visit !== undefined && visit === owner.revision;
  const time = [
    videoInterval(reference),
    reference.sourceId && m.video_player_fixed({}, o) + ' ' + shortenIdentifier(reference.sourceId),
  ]
    .filter(Boolean)
    .join(' · ');
  const name = m.document_video_open({}, o);
  const back = m.document_video_return({}, o);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        ref={trigger}
        aria-haspopup="dialog"
        data-video-post-id={post?.postId}
        data-video-node-id={post?.nodeId}
        data-video-revision={post?.revisionId}
        className="ui-control w-fit max-w-full flex-wrap tabular-nums"
        onClick={() => setVisit(owner.revision)}
      >
        <Clapperboard aria-hidden />
        {name}
        {time && <bdi dir="ltr">{time}</bdi>}
      </Button>
      {visit !== undefined && (
        <ResponsiveDialog
          open={open}
          onOpenChange={(next) => {
            if (!next) setVisit('closing');
          }}
          onOpenChangeComplete={(next) => {
            if (!next) setVisit(undefined);
          }}
          title={[m.subject_gallery_video({}, o), time].filter(Boolean).join(' · ')}
          description={null}
          closeLabel={back}
          finalFocus={() => trigger.current ?? false}
          className="sm:max-w-3xl"
        >
          {open && <VideoVisit reference={reference} locale={locale} post={post} />}
        </ResponsiveDialog>
      )}
    </>
  );
}
