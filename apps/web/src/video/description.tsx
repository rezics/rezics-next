import type { VideoSource } from '@rezics/definitions/video';
import { ExpandableContent } from '@rezics/ui/expandable-content';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronRight } from 'lucide-react';
import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { languageName } from '../subject/language';
import { Chapters } from './chapters';
import { videoTime } from './links';
import { NavigationContext } from './watch-navigation';
import styles from './description.module.css';

const ExcerptContext = createContext<((text: string) => void) | undefined>(undefined);

/** The formatted passage owns edition selection, spoiler checks and access to the document. */
export function useVideoExcerpt(text: string) {
  const publish = useContext(ExcerptContext);
  useLayoutEffect(() => {
    if (!publish) return;
    publish(text);
    return () => publish('');
  }, [publish, text]);
}

type Props = {
  text: string;
  language: string | undefined;
  locale: string;
  metadata: ReactNode;
  summary?: ReactNode;
  details?: ReactNode;
};

function videoFacts(source: VideoSource | undefined, locale: string) {
  if (!source) return [];
  const o = { locale: locale as never };
  const languages = (kind: 'audio' | 'subtitle') => {
    const names = new Set<string>();
    for (const track of source.tracks) {
      if (track.kind !== kind && !(kind === 'audio' && track.kind === 'muxed')) continue;
      const name = track.language
        ? (languageName(track.language, locale) ?? track.label ?? track.language)
        : track.label;
      if (name) names.add(name);
    }
    return new Intl.ListFormat(locale).format(names);
  };
  return [
    [m.video_player_duration({}, o), videoTime(Math.floor(source.durationMs / 1000) * 1000)],
    [m.video_player_audio({}, o), languages('audio')],
    [m.video_player_subtitles({}, o), languages('subtitle')],
  ].filter(([, value]) => value);
}

export function VideoDescription({ text, language, locale, metadata, summary, details }: Props) {
  const o = { locale: locale as never };
  const navigation = useContext(NavigationContext);
  const { chapters, panel, media } = navigation ?? {};
  const [body, setBody] = useState('');
  const facts = useMemo(() => videoFacts(media?.source, locale), [media?.source, locale]);
  const short = text.trim();
  const opening = body.trim();
  const lead = opening.startsWith(short) ? '' : short;
  const preview = [lead, lead.startsWith(opening) ? '' : opening, ...facts.map((row) => row.join(' '))]
    .filter(Boolean)
    .join('\n');
  if (!preview && !summary && !details)
    return metadata ? <div className="text-sm text-muted-foreground">{metadata}</div> : null;
  return (
    <div data-slot="video-description" className={styles.description}>
      <ExpandableContent
        text={lead}
        preview={preview}
        lines={3}
        language={language}
        fallback={!preview && metadata}
        moreLabel={preview ? m.home_card_expand({}, o) : m.subject_details({}, o)}
        lessLabel={m.disclosure_show_less({}, o)}
        toggleRef={navigation?.toggle}
      >
        {summary && <ExcerptContext value={setBody}>{summary}</ExcerptContext>}
        {navigation && !!chapters?.length && (
          <section className={styles.chapters}>
            <div className={styles.heading}>
              <h2>{m.video_player_chapters({}, o)}</h2>
              <button
                className="ui-control"
                type="button"
                aria-expanded={panel?.tab === 'chapters'}
                aria-controls={panel?.tab && panel.id}
                onClick={(event) => navigation.panel.show('chapters', event.currentTarget)}
              >
                {m.home_see_all({}, o)}
                <ChevronRight aria-hidden className="rtl:rotate-180" />
              </button>
            </div>
            <Chapters
              locale={locale}
              strip
              chapters={chapters}
              video={navigation.media.video}
              sheet={navigation.sheet}
              seek={(seconds) => {
                navigation.seek(seconds);
                navigation.toggle.current
                  ?.closest('[data-slot="video-activation"]')
                  ?.scrollIntoView({ block: 'start' });
              }}
            />
          </section>
        )}
        {navigation?.transcript && (
          <Button
            type="button"
            variant="outline"
            className={styles.transcript}
            aria-expanded={panel?.tab === 'transcript'}
            aria-controls={panel?.tab && panel.id}
            onClick={(event) => navigation.panel.show('transcript', event.currentTarget)}
          >
            {m.video_transcript_show({}, o)}
          </Button>
        )}
        {(facts.length > 0 || (metadata && preview)) && (
          <div className={styles.facts}>
            {metadata}
            {facts.map(([label, value]) => (
              <span key={label}>
                {label} <bdi>{value}</bdi>
              </span>
            ))}
          </div>
        )}
        {details}
      </ExpandableContent>
    </div>
  );
}
