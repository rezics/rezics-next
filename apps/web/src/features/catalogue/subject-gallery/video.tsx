import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { Ellipsis, ExternalLink } from 'lucide-react';
import { useLocation, useRouter } from '@tanstack/react-router';
import { useContext, useLayoutEffect, useRef, type ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import { studioVideoHref } from '../../../studio/video/address';
import type { Subject } from '../../../subject/read-contract';
import type { Reader } from '../../../subject/reader';
import { subjectHref } from '../../../subject/subject-href';
import { readVideoLink } from '../../../video/links';
import { VideoPostAppearances } from '../../../video/post-appearances';
import { VideoCaption, VideoView } from '../../../video/view';
import { pageText } from '../../pages/shared';
import { candidateContext } from '../candidate-context';
import { StatementCorrectionLink } from '../statement-editor-link';
import { ArtworkReaderContext } from '../subject-artwork/session';
import { videoType, watchProperty } from './model';
import style from './gallery.module.css';

type Props = {
  subject: Subject;
  locale: string;
  reader: Reader;
  realm?: string | undefined;
  caption?: ReactNode;
  description?: ReactNode;
  menu?: ReactNode;
};

function canEdit({ subject, realm }: Props) {
  return !realm && subject.context === candidateContext;
}

export function videoTools(props: Props): MenuEntry[] {
  if (!canEdit(props)) return [];
  const { subject, locale } = props;
  const title = pageText(subject.labels, locale).text;
  const address = subjectHref({ id: subject.id, label: title }, locale).href;
  const o = { locale: locale as never };
  return [
    {
      type: 'link',
      label: m.subject_gallery_add_watch({}, o),
      href: address + '/edit?' + new URLSearchParams({ property: watchProperty }),
    },
    {
      type: 'item',
      label: m.video_player_studio({}, o) + ' · ' + m.catalogue_context_new_tab({}, o),
      icon: <ExternalLink aria-hidden />,
      onSelect: () => window.open(studioVideoHref(locale, subject.id), '_blank', 'noopener,noreferrer'),
    },
  ];
}

export function VideoDiscussion(props: Props) {
  const { incarnation } = useContext(ArtworkReaderContext);
  const { subject, locale } = props;
  return subject.type === videoType && canEdit(props) ? (
    <VideoPostAppearances
      key={JSON.stringify([incarnation, subject.revision])}
      subjectId={subject.id}
      locale={locale}
    />
  ) : null;
}

export function VideoOverview(props: Props) {
  const router = useRouter({ warn: false });
  return router ? <RoutedOverview {...props} /> : <Work {...props} hash="" />;
}

function RoutedOverview(props: Props) {
  const hash = useLocation({ select: (location) => location.hash });
  return <Work {...props} hash={hash} />;
}

function Work(props: Props & { hash: string }) {
  const { subject, locale, reader, realm, hash, caption, menu } = props;
  const { incarnation } = useContext(ArtworkReaderContext);
  const root = useRef<HTMLDivElement>(null);
  const link = readVideoLink(subject.id, hash);
  const title = pageText(subject.labels, locale).text;
  const screen = subject.type !== videoType && !caption;
  const edit = canEdit(props);
  const address = subjectHref({ id: subject.id, label: title }, locale).href;
  const href = address + (realm ? '?' + new URLSearchParams({ realm }) : '');
  const o = { locale: locale as never };
  const actions =
    menu ||
    (edit && !screen && (
      <Menu
        title={m.report_more({}, o)}
        entries={videoTools(props)}
        trigger={
          <Button
            type="button"
            variant="ghost"
            size="icon-lg"
            className="ui-control bg-muted"
            aria-label={m.report_more({}, o)}
          >
            <Ellipsis aria-hidden />
          </Button>
        }
      />
    ));
  useLayoutEffect(() => {
    if (!hash.startsWith('video?')) return;
    const frame = requestAnimationFrame(() => {
      root.current?.scrollIntoView({ block: 'start' });
      root.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [hash]);
  return (
    <div
      ref={root}
      tabIndex={-1}
      data-slot="video-overview"
      className={'min-w-0 scroll-mt-28 space-y-2 empty:hidden ' + (screen ? '' : style.watch)}
    >
      {link ? (
        <VideoView
          reference={link.reference}
          requirements={link.sourceId ? { sourceId: link.sourceId } : undefined}
          title={title}
          caption={caption}
          description={props.description}
          captionAction={actions}
          locale={locale}
          realm={realm}
          context={subject.context}
          screen={screen}
          watch={!screen}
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
          <VideoCaption caption={caption} captionAction={actions} />
          {props.description}
        </div>
      )}
    </div>
  );
}
