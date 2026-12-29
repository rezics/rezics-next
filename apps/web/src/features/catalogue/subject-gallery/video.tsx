import { useLocation, useRouter } from '@tanstack/react-router';
import { useContext, useLayoutEffect, useRef } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { Subject } from '../../../subject/read-contract';
import type { Reader } from '../../../subject/reader';
import { subjectHref } from '../../../subject/subject-href';
import { readVideoLink } from '../../../video/links';
import { VideoPostAppearances } from '../../../video/post-appearances';
import { VideoView } from '../../../video/view';
import { pageText } from '../../pages/shared';
import { candidateContext } from '../candidate-context';
import { StatementCorrectionLink } from '../statement-editor-link';
import { ArtworkReaderContext } from '../subject-artwork/session';
import { videoType, watchProperty } from './model';
import { StudioVideoLink } from './contribute';

type Props = {
  subject: Subject;
  locale: string;
  reader: Reader;
  realm?: string | undefined;
};

export function VideoOverview(props: Props) {
  const router = useRouter({ warn: false });
  return router ? <RoutedOverview {...props} /> : <Work {...props} hash="" />;
}

function RoutedOverview(props: Props) {
  const hash = useLocation({ select: (location) => location.hash });
  return <Work {...props} hash={hash} />;
}

function Work({ subject, locale, reader, realm, hash }: Props & { hash: string }) {
  const { incarnation } = useContext(ArtworkReaderContext);
  const root = useRef<HTMLDivElement>(null);
  const link = readVideoLink(subject.id, hash);
  const title = pageText(subject.labels, locale).text;
  const screen = subject.type !== videoType;
  const edit = !screen && !realm && subject.context === candidateContext;
  const address = subjectHref({ id: subject.id, label: title }, locale).href;
  const href = address + (realm ? '?' + new URLSearchParams({ realm }) : '');
  const o = { locale: locale as never };
  useLayoutEffect(() => {
    if (!hash.startsWith('video?')) return;
    const frame = requestAnimationFrame(() => {
      root.current?.scrollIntoView({ block: 'start' });
      root.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [hash]);
  return (
    <div ref={root} tabIndex={-1} data-slot="video-overview" className="min-w-0 scroll-mt-28 space-y-2 empty:hidden">
      {link ? (
        <VideoView
          reference={link.reference}
          requirements={link.sourceId ? { sourceId: link.sourceId } : undefined}
          title={title}
          locale={locale}
          realm={realm}
          context={subject.context}
          screen={screen}
          showPoster={reader.suitability === 'show'}
          spoilerLevel={reader.spoilerLevel}
          incarnation={JSON.stringify([incarnation, subject.release, subject.revision])}
          standaloneHref={realm || subject.context === candidateContext ? href : undefined}
          correction={
            edit
              ? (statement) => (
                  <StatementCorrectionLink
                    id={subject.id}
                    title={title}
                    locale={locale}
                    property={watchProperty}
                    statement={statement}
                    datatype="url"
                  />
                )
              : undefined
          }
        />
      ) : (
        <div role="status" className="flex flex-wrap items-center gap-3 text-sm">
          {m.video_player_cut_missing({}, o)}
          <a href={href} className="ui-control inline-flex items-center text-destination underline underline-offset-4">
            {m.video_player_follow({}, o)}
          </a>
        </div>
      )}
      {edit && (
        <div className="flex flex-wrap items-center gap-x-5 text-sm text-destination">
          <a
            className="ui-control inline-flex items-center hover:underline"
            href={address + '/edit?' + new URLSearchParams({ property: watchProperty })}
          >
            {m.subject_gallery_add_watch({}, o)}
          </a>
          <StudioVideoLink subjectId={subject.id} locale={locale} />
        </div>
      )}
      {edit && (
        <VideoPostAppearances
          key={JSON.stringify([incarnation, subject.revision])}
          subjectId={subject.id}
          locale={locale}
        />
      )}
    </div>
  );
}
