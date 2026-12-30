import { ExpandableContent } from '@rezics/ui/expandable-content';
import { Button } from '@rezics/ui/shadcn/button';
import { X } from 'lucide-react';
import { lazy, Suspense, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { useWatchMedia } from './session';
import styles from './description.module.css';

const Transcript = lazy(() => import('./player/transcript').then(({ Transcript }) => ({ default: Transcript })));

type Props = {
  text: string;
  language: string | undefined;
  locale: string;
  metadata: ReactNode;
  details?: ReactNode;
};

function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Keep the compact excerpt, full description and reading controls in the watch page's document flow. */
export function VideoDescription({ text, language, locale, metadata, details }: Props) {
  const o = { locale: locale as never };
  const media = useWatchMedia();
  const [opened, open] = useState<string>();
  const reading = media && media.key === opened ? media : undefined;
  const toggle = useRef<HTMLButtonElement>(null);
  const show = useRef<HTMLButtonElement>(null);
  const reader = useRef<HTMLElement>(null);
  const heading = useId();
  const prompt = media && !reading ? media : undefined;
  const detailsOnly = !!details && !text.trim() && !metadata;

  useLayoutEffect(() => {
    if (opened === undefined) return;
    if (media?.key !== opened) {
      open(undefined);
      return;
    }
    reader.current?.focus({ preventScroll: true });
    // When live playback floats over a phone page, leave the lower corner free for the picture.
    const playingOnPhone = media.video?.paused === false && window.matchMedia('(width < 48rem)').matches;
    reader.current?.scrollIntoView({
      block: playingOnPhone ? 'start' : 'nearest',
      behavior: reducedMotion() ? 'instant' : 'smooth',
    });
  }, [opened, media?.key]);

  function close() {
    open(undefined);
    requestAnimationFrame(() => {
      const control = toggle.current?.ariaExpanded === 'false' ? toggle.current : (show.current ?? toggle.current);
      control?.focus({ preventScroll: true });
      control?.scrollIntoView({ block: 'nearest' });
    });
  }

  if (!text.trim() && !media && !details)
    return metadata ? <div className="text-sm text-muted-foreground">{metadata}</div> : null;
  const loading = (
    <div className={styles.status} role="status">
      {m.video_transcript_load({}, o)}
    </div>
  );
  return (
    <>
      <div data-slot="video-description">
        <ExpandableContent
          text={text}
          language={language}
          fallback={metadata || (!detailsOnly && m.subject_about({}, o))}
          moreLabel={detailsOnly ? m.subject_details({}, o) : m.home_card_expand({}, o)}
          lessLabel={m.disclosure_show_less({}, o)}
          toggleRef={toggle}
        >
          {details}
          {prompt && (
            <section className={styles.prompt}>
              <h2>{m.video_player_transcript({}, o)}</h2>
              <p>{m.video_transcript_hint({}, o)}</p>
              <Button
                ref={show}
                type="button"
                variant="outline"
                className="ui-control rounded-full bg-transparent px-4 text-destination shadow-none"
                onClick={() => {
                  open(prompt.key);
                  prompt.prepare();
                }}
              >
                {m.video_transcript_show({}, o)}
              </Button>
            </section>
          )}
        </ExpandableContent>
      </div>
      {reading && (
        <section
          className={styles.reader}
          data-slot="video-transcript-reader"
          tabIndex={-1}
          ref={reader}
          aria-labelledby={heading}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing) return;
            event.stopPropagation();
            close();
          }}
        >
          <div className={styles.title}>
            <h2 id={heading}>{m.video_player_transcript({}, o)}</h2>
            <Button
              type="button"
              variant="ghost"
              size="icon-lg"
              className="ui-control"
              aria-label={m.video_player_close({}, o)}
              onClick={close}
            >
              <X aria-hidden />
            </Button>
          </div>
          {reading.failed ? (
            <div className={styles.status} role="status">
              {m.video_transcript_error({}, o)}
              <Button type="button" variant="outline" onClick={reading.prepare}>
                {m.video_transcript_retry({}, o)}
              </Button>
            </div>
          ) : reading.video && reading.playback ? (
            <Suspense fallback={loading}>
              <Transcript page key={reading.key} video={reading.video} playback={reading.playback} locale={locale} />
            </Suspense>
          ) : (
            loading
          )}
        </section>
      )}
    </>
  );
}
