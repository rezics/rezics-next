import {
  BufferingIndicator,
  Container,
  Controls,
  FullscreenButton,
  Gesture,
  Hotkey,
  MuteButton,
  PiPButton,
  PlayButton,
  SeekButton,
  SeekIndicator,
  StatusAnnouncer,
  VolumeSlider,
} from '@videojs/react';
import { I18nProvider } from '@videojs/react/i18n';
import { VideoPlayer } from '@videojs/react/video';
import {
  FastForward,
  LoaderCircle,
  Maximize,
  Minimize,
  PanelsTopLeft,
  Pause,
  PictureInPicture2,
  Play,
  RectangleHorizontal,
  Rewind,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { VideoExtensionContext } from '../extension';
import { PlayerSettings, type TrackProps } from './settings';
import { ChapterMenu, PlayerTime, Timeline, type Clip } from './timeline';
import styles from './player.module.css';

export type Expansion = { onExpand?: (() => void) | undefined; expanded?: boolean | undefined };
type FrameProps = Omit<TrackProps, 'video'> &
  Expansion & {
    video: HTMLVideoElement | undefined;
    title: string;
    children: ReactNode;
    range?: Clip | undefined;
  };

function Bindings({ captions }: { captions: boolean }) {
  return (
    <>
      <Hotkey keys="Space" action="togglePaused" />
      <Hotkey keys="k" action="togglePaused" />
      <Hotkey keys="m" action="toggleMuted" />
      <Hotkey keys="f" action="toggleFullscreen" />
      {captions && <Hotkey keys="c" action="toggleSubtitles" />}
      <Hotkey keys="ArrowLeft" action="seekStep" value={-5} />
      <Hotkey keys="ArrowRight" action="seekStep" value={5} />
      <Hotkey keys="ArrowUp" action="volumeStep" value={0.05} />
      <Hotkey keys="ArrowDown" action="volumeStep" value={-0.05} />
      <Gesture type="tap" pointer="mouse" action="togglePaused" />
      <Gesture type="doubletap" pointer="mouse" action="toggleFullscreen" />
      <Gesture type="tap" pointer="touch" action="toggleControls" />
      <Gesture type="doubletap" pointer="touch" region="left" action="seekStep" value={-10} />
      <Gesture type="doubletap" pointer="touch" region="right" action="seekStep" value={10} />
      <SeekIndicator.Root className={styles.feedback}>
        <Rewind />
        <SeekIndicator.Value />
        <FastForward />
      </SeekIndicator.Root>
      <StatusAnnouncer className="sr-only" />
    </>
  );
}

function Transport() {
  return (
    <PlayButton className={styles.button}>
      <Play data-icon="play" fill="currentColor" />
      <Pause data-icon="pause" fill="currentColor" />
      <RotateCcw data-icon="replay" />
    </PlayButton>
  );
}

function Volume() {
  return (
    <div className={styles.volume}>
      <MuteButton className={styles.button}>
        <Volume2 data-icon="volume" />
        <VolumeX data-icon="muted" />
      </MuteButton>
      <VolumeSlider.Root className={styles.level}>
        <VolumeSlider.Track className={styles.track}>
          <VolumeSlider.Fill className={styles.fill} />
        </VolumeSlider.Track>
        <VolumeSlider.Thumb className={styles.thumb} />
      </VolumeSlider.Root>
    </div>
  );
}

function Skip({ back = false }: { back?: boolean }) {
  return (
    <SeekButton seconds={back ? -10 : 10} className={styles.button}>
      {back ? <RotateCcw /> : <RotateCw />}
      <span aria-hidden="true">10</span>
    </SeekButton>
  );
}

export function PlayerFrame(props: FrameProps) {
  const { playback, video, locale, title, children, controls, preferences, range, onExpand, expanded } = props;
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [wide, setWide] = useState(false);
  const extension = useContext(VideoExtensionContext);
  const slots = extension && host && playback && video && !range ? { host, video, playback, locale } : null;
  const o = { locale: locale as never };
  const theater =
    wide || expanded
      ? m.video_player_exit_theater({}, o)
      : onExpand
        ? m.subject_gallery_expand({}, o)
        : m.video_player_theater({}, o);
  const canExpand = !!onExpand || !!host?.closest('[data-video-theater]');
  const expand = onExpand ?? (() => setWide((value) => !value));
  useLayoutEffect(() => {
    // Suspense may have already returned focus to the stage during a cold import.
    if (host && host.closest('[data-slot="video-activation"]') === host.ownerDocument.activeElement)
      host.focus({ preventScroll: true });
  }, [host]);
  useEffect(() => {
    if (wide) host?.scrollIntoView({ block: 'start' });
  }, [wide, host]);

  return (
    <I18nProvider locale={locale}>
      <VideoPlayer>
        <Container
          ref={setHost}
          className={styles.player}
          data-slot="video-player"
          data-theater={wide || undefined}
          data-expanded={expanded || undefined}
          aria-label={title}
          tabIndex={0}
          onKeyDown={(event) => {
            if (
              event.defaultPrevented ||
              event.altKey ||
              event.ctrlKey ||
              event.metaKey ||
              event.repeat ||
              (event.target as HTMLElement).closest('[data-video-panel],input,textarea,[contenteditable]')
            )
              return;
            if (event.key === 'Escape' && wide && !document.fullscreenElement) setWide(false);
            else if (canExpand && event.key.toLowerCase() === 't' && !document.fullscreenElement) expand();
            else return;
            event.preventDefault();
          }}
        >
          {children}
          {slots && extension && <extension.Layer {...slots} />}
          {!video && (
            <div className={styles.loading} role="status">
              <LoaderCircle className="animate-spin" />
              <span className="sr-only">{m.subject_gallery_loading({}, o)}</span>
            </div>
          )}
          {video && host && (
            <>
              <Bindings captions={!!playback?.subtitles.length} />
              <BufferingIndicator className={styles.waiting}>
                <LoaderCircle className="animate-spin" />
              </BufferingIndicator>
              <Controls.Root>
                <Controls.Backdrop className={styles.gradient} />
                <Controls.Content className={styles.surface}>
                  <div className={styles.center}>
                    <Skip back />
                    <Transport />
                    <Skip />
                  </div>
                  <div className={styles.bar}>
                    <Timeline range={range} playback={playback} locale={locale} />
                    <div className={styles.row}>
                      <div className={styles.transport}>
                        <Transport />
                      </div>
                      <Volume />
                      <PlayerTime range={range} />
                      {!range && !!playback?.chapters?.length && (
                        <ChapterMenu host={host} video={video} playback={playback} locale={locale} />
                      )}
                      <div className={styles.right}>
                        {slots && extension && <extension.Controls {...slots} />}
                        <PlayerSettings
                          host={host}
                          video={video}
                          playback={playback}
                          locale={locale}
                          controls={controls}
                          preferences={preferences}
                        />
                        <PiPButton data-pip-button="" className={styles.button}>
                          <PictureInPicture2 />
                        </PiPButton>
                        {canExpand && (
                          <button
                            type="button"
                            className={styles.button}
                            title={theater}
                            aria-label={theater}
                            onClick={expand}
                            data-theater-button=""
                            data-expand={onExpand ? '' : undefined}
                          >
                            {wide || expanded ? <PanelsTopLeft /> : <RectangleHorizontal />}
                          </button>
                        )}
                        <FullscreenButton className={styles.button}>
                          <Maximize data-icon="enter" />
                          <Minimize data-icon="exit" />
                        </FullscreenButton>
                      </div>
                    </div>
                  </div>
                </Controls.Content>
              </Controls.Root>
            </>
          )}
        </Container>
      </VideoPlayer>
    </I18nProvider>
  );
}
