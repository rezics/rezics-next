import { GalleryVideoPlayer, galleryVideoAddresses } from '@rezics/ui/gallery';
import { AnchoredDisclosure } from '../../anchored-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { ExternalLink, Play, X } from 'lucide-react';
import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { Subject } from '../../../subject/read-contract';
import type { Reader } from '../../../subject/reader';
import { subjectHref } from '../../../subject/subject-href';
import { pageText } from '../../pages/shared';
import { candidateContext } from '../candidate-context';
import { StatementCorrectionLink } from '../statement-editor-link';
import { ArtworkReaderContext } from '../subject-artwork/session';
import { galleryCopy } from './copy';
import { publishedVideo, watchChoices, type WatchChoice } from './delivery';
import { watchProperty, videoType } from './model';

type PlaybackProps = {
  id: string;
  title: string;
  locale: string;
  choices: WatchChoice[];
  cue?: { seconds: number };
  overview?: boolean;
  edit?: boolean;
};

/** One selected work. Neither the provider iframe nor a local file is opened by landing on the page. */
export function VideoPlayback({ id, title, locale, choices, cue, overview, edit }: PlaybackProps) {
  const o = { locale: locale as never };
  const labels = galleryCopy(locale);
  const [embed, setEmbed] = useState<WatchChoice>();
  const [device, setDevice] = useState<File>();
  const [failed, setFailed] = useState(false);
  const player = useRef<HTMLVideoElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const hosted = publishedVideo(id);
  const direct = !embed && (device || hosted);
  useLayoutEffect(() => {
    const leave = () => {
      setDevice(undefined);
      setEmbed(undefined);
      setFailed(false);
      if (input.current) input.current.value = '';
    };
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, []);
  useLayoutEffect(() => {
    const element = player.current;
    if (!direct || !element) return;
    const file = typeof direct !== 'string';
    element.src = file ? URL.createObjectURL(direct) : direct;
    const url = element.src;
    const pause = () => {
      if (document.hidden) element.pause();
    };
    function clear() {
      if (!element?.hasAttribute('src')) return;
      element.pause();
      element.removeAttribute('src');
      element.load();
      if (file) URL.revokeObjectURL(url);
    }
    function restore() {
      if (!file && element && !element.hasAttribute('src')) element.src = url;
    }
    window.addEventListener('pageshow', restore);
    document.addEventListener('visibilitychange', pause);
    window.addEventListener('pagehide', clear);
    return () => {
      document.removeEventListener('visibilitychange', pause);
      window.removeEventListener('pagehide', clear);
      window.removeEventListener('pageshow', restore);
      clear();
    };
  }, [direct]);
  const hostCounts = new Map<string, number>();
  const destinations = choices.map((choice) => {
    const { source } = choice;
    const host = source.provider === 'youtube' ? 'youtube.com' : new URL(source.href).hostname;
    const ordinal = (hostCounts.get(host) ?? 0) + 1;
    hostCounts.set(host, ordinal);
    return { choice, host, ordinal };
  });
  function choose(file?: File) {
    setDevice(file);
    setEmbed(undefined);
    setFailed(false);
  }
  return (
    <div data-slot="video-playback" className="min-w-0 space-y-2">
      {direct && (
        <video
          ref={player}
          className="aspect-video max-h-[65vh] w-full rounded-xl bg-black"
          aria-label={title}
          controls
          playsInline
          preload="none"
          onError={() => setFailed(true)}
        />
      )}
      {direct && failed && <p role="status">{labels.videoUnavailable}</p>}
      {embed && (
        <GalleryVideoPlayer
          key={embed.statement}
          source={embed.source}
          title={title}
          messages={labels}
          {...(cue ? { cue } : {})}
        />
      )}
      {!direct && !embed && !choices.length && (
        <p className="text-sm text-muted-foreground">{m.subject_gallery_no_playback({}, o)}</p>
      )}
      {embed && (hosted || device) && (
        <Button variant="outline" type="button" size="sm" className="ui-control-sm" onClick={() => choose(device)}>
          {device ? m.subject_gallery_local({}, o) : labels.play + ' · REZICS'}
        </Button>
      )}
      {choices.length > 0 && (
        <ul className="min-w-0 divide-y">
          {destinations.map(({ choice, host, ordinal }) => {
            const { source, statement } = choice;
            const url = source.provider === 'youtube' ? galleryVideoAddresses(source)?.watch : source.href;
            if (!url) return null;
            const name = source.provider === 'youtube' ? labels.watchOnYouTube : labels.watchOnSource(host);
            const suffix = (hostCounts.get(host) ?? 0) > 1 ? ' · ' + ordinal : '';
            return (
              <li key={statement} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
                {source.provider === 'youtube' && embed?.statement !== statement && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="ui-control-sm"
                    onClick={() => setEmbed(choice)}
                  >
                    <Play aria-hidden className="size-4" />
                    {labels.play} · YouTube{suffix}
                  </Button>
                )}
                {embed?.statement !== statement && (
                  <a
                    className="ui-control inline-flex min-w-0 items-center gap-1.5 text-sm text-destination wrap-anywhere hover:underline"
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {name}
                    {suffix}
                    <ExternalLink className="size-4 shrink-0" aria-hidden />
                  </a>
                )}
                {edit && (
                  <StatementCorrectionLink
                    id={id}
                    title={title}
                    locale={locale}
                    property={watchProperty}
                    statement={statement}
                    datatype="url"
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {overview && (
        <div className="relative flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <AnchoredDisclosure label={m.subject_gallery_local({}, o)}>
            <p className="mb-2 max-w-prose text-sm text-muted-foreground">{m.subject_gallery_local_notice({}, o)}</p>
            <div className="flex min-w-0 items-center gap-1">
              <input
                ref={input}
                type="file"
                accept="video/*"
                aria-label={m.subject_gallery_local({}, o)}
                className="min-h-10 w-full min-w-0 file:me-2 file:min-h-10 file:cursor-pointer file:rounded-md file:bg-muted file:px-3"
                onChange={(event) => choose(event.currentTarget.files?.[0])}
              />
              {device && (
                <Button
                  type="button"
                  variant="ghost"
                  className="size-10"
                  aria-label={m.subject_gallery_remove({}, o)}
                  onClick={() => {
                    if (input.current) {
                      input.current.value = '';
                      input.current.focus();
                    }
                    choose();
                  }}
                >
                  <X aria-hidden />
                </Button>
              )}
            </div>
          </AnchoredDisclosure>
          {edit && (
            <a
              className="ui-control inline-flex items-center text-sm text-destination hover:underline"
              href={
                subjectHref({ id, label: title }, locale).href +
                '/edit?' +
                new URLSearchParams({ property: watchProperty })
              }
            >
              {m.subject_gallery_add_watch({}, o)}
            </a>
          )}
        </div>
      )}
    </div>
  );
}

export function VideoOverview({
  subject,
  locale,
  reader,
  realm,
}: {
  subject: Subject;
  locale: string;
  reader: Reader;
  realm?: string | undefined;
}) {
  const { incarnation } = useContext(ArtworkReaderContext);
  if (subject.type !== videoType) return null;
  const title = pageText(subject.labels, locale).text;
  const choices = watchChoices(subject, reader.spoilerLevel);
  return (
    <VideoPlayback
      key={JSON.stringify([
        incarnation,
        subject.id,
        subject.context,
        subject.revision,
        subject.release,
        realm,
        reader,
        choices,
      ])}
      id={subject.id}
      locale={locale}
      title={title}
      choices={choices}
      edit={!realm && subject.context === candidateContext}
      overview
    />
  );
}
