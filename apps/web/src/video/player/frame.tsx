import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@rezics/ui/shadcn/context-menu';
import {
  BufferingIndicator,
  Container,
  Controls,
  FullscreenButton,
  Gesture,
  Hotkey,
  MuteButton,
  PlayButton,
  SeekButton,
  SeekIndicator,
  StatusAnnouncer,
  StatusIndicator,
  VolumeSlider,
} from '@videojs/react';
import { I18nProvider } from '@videojs/react/i18n';
import { VideoPlayer } from '@videojs/react/video';
import {
  AppWindow,
  Camera,
  FastForward,
  LoaderCircle,
  Maximize,
  Minimize,
  PanelsTopLeft,
  Pause,
  PictureInPicture,
  Play,
  RectangleHorizontal,
  Rewind,
  Shrink,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useContext, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { VideoExtensionContext } from '../extension';
import { PlayerSettings, usePlayerTracks, type TrackProps } from './settings';
import { usePlayerLayout } from './panel';
import { useCaptures } from './capture';
import { useViewingModes } from './modes';
import { useWatchPanel } from './watch-panel';
import { PlayerTime, Timeline, type Clip } from './timeline';
import styles from './player.module.css';

export type Expansion = { onExpand?: (() => void) | undefined; expanded?: boolean | undefined };
type FrameProps = TrackProps &
  Expansion & {
    title: string;
    children: ReactNode;
    range?: Clip | undefined;
    watch?: boolean | undefined;
    mini?: boolean | undefined;
    onMini?: (() => void) | undefined;
  };

function Stage({ watch, onMini, locale, children }: Pick<FrameProps, 'watch' | 'onMini' | 'locale' | 'children'>) {
  if (!watch)
    return (
      <div className={styles.stage} data-video-stage="">
        {children}
      </div>
    );
  // Keep the stage and its media element mounted while moving into and out of the miniplayer.
  return (
    <ContextMenu disabled={!onMini}>
      <ContextMenuTrigger className={styles.stage} data-video-stage="">
        {children}
      </ContextMenuTrigger>
      {onMini && (
        <ContextMenuContent className="dark" onKeyDown={(event) => event.stopPropagation()}>
          <ContextMenuItem onClick={onMini}>
            <PictureInPicture />
            {m.video_player_mini({}, { locale: locale as never })}
          </ContextMenuItem>
        </ContextMenuContent>
      )}
    </ContextMenu>
  );
}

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
      <StatusIndicator.Root actions={['togglePaused']} className={styles.pulse}>
        <Play fill="currentColor" />
        <Pause fill="currentColor" />
      </StatusIndicator.Root>
      <StatusAnnouncer className="sr-only" />
    </>
  );
}

function Transport() {
  return (
    <PlayButton className={styles.button} aria-keyshortcuts="K">
      <Play data-icon="play" fill="currentColor" />
      <Pause data-icon="pause" fill="currentColor" />
      <RotateCcw data-icon="replay" />
    </PlayButton>
  );
}

function Volume() {
  return (
    <div className={styles.volume}>
      <MuteButton className={styles.button} aria-keyshortcuts="M">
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
  const { playback, video, locale, title, children, controls, range, onExpand, expanded, watch, mini } = props;
  const mobile = usePlayerLayout('(max-width: 767px), (pointer: coarse)');
  const mouse = usePlayerLayout('(pointer: fine)');
  const captions = usePlayerTracks(props);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const view = useViewingModes(host, onExpand, expanded, !!watch, !!mini);
  const extension = useContext(VideoExtensionContext);
  const slots = !mini && extension && host && playback && video && !range ? { host, video, playback, locale } : null;
  const captures = useCaptures(video, title, locale, mini);
  const reading = useWatchPanel(
    host,
    mini ? undefined : video,
    range ? undefined : playback,
    locale,
    captures,
    view.browser,
  );
  const o = { locale: locale as never };
  const theater =
    view.wide || expanded
      ? m.video_player_default_view({}, o)
      : onExpand
        ? m.subject_gallery_expand({}, o)
        : m.video_player_theater({}, o);
  const browser = view.browser
    ? m.video_player_exit_browser_fullscreen({}, o)
    : m.video_player_browser_fullscreen({}, o);
  return (
    <I18nProvider locale={locale}>
      <VideoPlayer>
        <div data-slot="video-player-slot" ref={view.slot} className={styles.slot}>
          <div className={styles.viewport} ref={view.viewport} data-fill={view.browser || undefined}>
            <Container
              ref={setHost}
              className={styles.player}
              data-slot="video-player"
              data-theater={view.wide || undefined}
              data-browser-fullscreen={view.browser || undefined}
              data-expanded={expanded || undefined}
              data-reading={reading.open || undefined}
              aria-label={title}
              tabIndex={mini ? -1 : 0}
              onKeyDown={mini ? undefined : (event) => view.keydown(event, reading.escape)}
            >
              <Stage
                watch={watch}
                locale={locale}
                onMini={!mini && video && !reading.fullscreen && mouse ? props.onMini : undefined}
              >
                {children}
                {slots && extension && <extension.Layer {...slots} />}
                {!mini && !video && (
                  <div className={styles.loading} role="status">
                    <LoaderCircle className="animate-spin" />
                    <span className="sr-only">{m.subject_gallery_loading({}, o)}</span>
                  </div>
                )}
                {!mini && video && host && (
                  <>
                    <Bindings captions={!!playback?.subtitles.length} />
                    <BufferingIndicator className={styles.waiting}>
                      <LoaderCircle className="animate-spin" />
                    </BufferingIndicator>
                    <Controls.Root>
                      <Controls.Backdrop className={styles.gradient} />
                      <Controls.Content className={styles.surface}>
                        <div className={styles.title}>
                          <bdi>{title}</bdi>
                          {playback?.credit && <bdi>{playback.credit}</bdi>}
                        </div>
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
                            <div className={styles.read}>
                              <PlayerTime range={range} />
                              {reading.chapters}
                            </div>
                            <div className={styles.right}>
                              <div className={styles.tools} data-video-tools="">
                                {!mobile && (
                                  <button
                                    type="button"
                                    data-capture-button=""
                                    className={styles.button}
                                    aria-label={m.video_player_capture({}, o)}
                                    onClick={captures.take}
                                  >
                                    <Camera />
                                  </button>
                                )}
                                {slots && extension && <extension.Controls {...slots} />}
                                <PlayerSettings
                                  host={host}
                                  video={video}
                                  playback={playback}
                                  locale={locale}
                                  controls={controls}
                                  captions={captions}
                                  watch={watch}
                                  take={mobile ? captures.take : undefined}
                                  screenshots={captures.count ? reading.screenshots : undefined}
                                  transcript={reading.transcript}
                                />
                              </div>
                              <div className={styles.modes}>
                                {view.canExpand && (
                                  <button
                                    type="button"
                                    className={styles.button}
                                    aria-label={theater}
                                    aria-keyshortcuts="T"
                                    onClick={view.expand}
                                    data-theater-button=""
                                    data-expand={onExpand ? '' : undefined}
                                  >
                                    {view.wide || expanded ? <PanelsTopLeft /> : <RectangleHorizontal />}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className={styles.button}
                                  data-browser-button=""
                                  aria-label={browser}
                                  aria-keyshortcuts="W"
                                  onClick={view.toggleBrowser}
                                >
                                  {view.browser ? <Shrink /> : <AppWindow />}
                                </button>
                                <FullscreenButton className={styles.button} aria-keyshortcuts="F">
                                  <Maximize data-icon="enter" />
                                  <Minimize data-icon="exit" />
                                </FullscreenButton>
                              </div>
                            </div>
                          </div>
                        </div>
                      </Controls.Content>
                    </Controls.Root>
                    {captures.feedback(reading.openPreview)}
                  </>
                )}
              </Stage>
              {reading.rail}
            </Container>
          </div>
        </div>
      </VideoPlayer>
    </I18nProvider>
  );
}
