import { DisclosureLabels } from '@rezics/ui/native-disclosure';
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
  const [expanded, expand] = useState(false);
  const [clipped, clip] = useState(false);
  const [opened, open] = useState<string>();
  const reading = media && media.key === opened ? media : undefined;
  const card = useRef<HTMLDivElement>(null);
  const prose = useRef<HTMLSpanElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const show = useRef<HTMLButtonElement>(null);
  const reader = useRef<HTMLElement>(null);
  const from = useRef<number>(undefined);
  const id = useId();
  const heading = useId();
  const full = text.trim().replace(/\r\n?/g, '\n');
  const excerpt = full.split('\n', 3).join('\n').trimEnd();
  const prompt = expanded && media && !reading ? media : undefined;
  const detailsOnly = !!details && !full && !metadata;
  const more = !!details || (!!media && !reading) || excerpt.length < full.length || clipped;

  useLayoutEffect(() => {
    const node = prose.current;
    const container = card.current;
    if (expanded || !node || !container) return;
    // On a narrow screen even the first paragraph may wrap beyond the preview.
    const measure = () => {
      const height = Number.parseFloat(getComputedStyle(node).lineHeight);
      const lines = node.getBoundingClientRect().height / height;
      const control = toggle.current;
      // Measure the inline button, even when its visible position is pinned over the last line.
      const pinned = container.hasAttribute('data-clipped');
      if (pinned) container.removeAttribute('data-clipped');
      const wraps = control && control.offsetTop >= height * 3;
      if (pinned) container.setAttribute('data-clipped', '');
      clip(lines > 3 || !!wraps);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [expanded, excerpt, media?.key]);

  useLayoutEffect(() => {
    const node = card.current;
    const start = from.current;
    if (!node || start === undefined) return;
    from.current = undefined;
    if (!expanded) toggle.current?.scrollIntoView({ block: 'nearest' });
    if (reducedMotion()) return;
    const animation = node.animate([{ height: start + 'px' }, { height: node.getBoundingClientRect().height + 'px' }], {
      duration: 200,
      easing: 'ease-out',
    });
    return () => animation.cancel();
  }, [expanded]);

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
      const control = show.current ?? toggle.current;
      control?.focus({ preventScroll: true });
      control?.scrollIntoView({ block: 'nearest' });
    });
  }

  if (!full && !media && !details)
    return metadata ? <div className="text-sm text-muted-foreground">{metadata}</div> : null;
  const loading = (
    <div className={styles.status} role="status">
      {m.video_transcript_load({}, o)}
    </div>
  );
  return (
    <>
      <div
        ref={card}
        data-slot="video-description"
        className={styles.card}
        data-compact={!expanded ? '' : undefined}
        data-clipped={!expanded && clipped ? '' : undefined}
      >
        <div className={styles.content}>
          <span id={id} ref={prose} className={styles.text} lang={language} dir="auto">
            {(expanded ? full : excerpt) || metadata || (!detailsOnly && m.subject_about({}, o))}
          </span>{' '}
          {more && (
            <button
              type="button"
              ref={toggle}
              className={styles.toggle}
              aria-controls={[id, prompt && id + '-prompt', details && id + '-details'].filter(Boolean).join(' ')}
              aria-expanded={expanded}
              onClick={() => {
                from.current = card.current?.getBoundingClientRect().height;
                expand(!expanded);
              }}
            >
              <DisclosureLabels
                moreLabel={detailsOnly ? m.subject_details({}, o) : m.disclosure_more({}, o)}
                lessLabel={m.disclosure_show_less({}, o)}
              />
            </button>
          )}
          {details && (
            <div id={id + '-details'} hidden={!expanded}>
              {details}
            </div>
          )}
          {prompt && (
            <section id={id + '-prompt'} className={styles.prompt}>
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
        </div>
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
