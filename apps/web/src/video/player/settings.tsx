import { videoLanguageKey, type VideoPlayback } from '@rezics/definitions/video';
import { Switch } from '@rezics/ui/shadcn/switch';
import { usePlayer } from '@videojs/react/video';
import {
  AudioLines,
  Camera,
  Captions,
  Check,
  ChevronRight,
  Gauge,
  GalleryHorizontalEnd,
  Monitor,
  NotepadText,
  PictureInPicture2,
  Settings,
  SlidersHorizontal,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Controls } from '../engine';
import type { VideoRequirements } from '../resolve';
import { usePicturePreferences } from '../pip';
import { PlayerPanel } from './panel';
import styles from './player.module.css';

export function showing(video: HTMLVideoElement) {
  return Array.from(video.querySelectorAll('track')).findIndex((element) => element.track.mode === 'showing');
}

export function selectText(video: HTMLVideoElement, index: number) {
  video.querySelectorAll('track').forEach((element, i) => {
    element.track.mode = index === i ? 'showing' : 'disabled';
  });
}

export type TrackProps = {
  video: HTMLVideoElement | undefined;
  locale: string;
  controls?: Controls | undefined;
  playback?: VideoPlayback | undefined;
  preferences?: VideoRequirements | undefined;
};

// Keep the track selection when the toolbar unmounts for the miniplayer.
export function usePlayerTracks({ video, controls, preferences, playback }: TrackProps) {
  const [subtitle, setSubtitle] = useState(-1);
  const last = useRef(0);
  useEffect(() => {
    if (!video) return;
    const changed = () => {
      const active = showing(video);
      if (active !== -1) last.current = active;
      setSubtitle(active);
    };
    changed();
    video.textTracks.addEventListener('change', changed);
    return () => video.textTracks.removeEventListener('change', changed);
  }, [video]);

  const audioChosen = useRef(false);
  const subtitlesChosen = useRef(false);
  useEffect(() => {
    if (!video) return;
    if (!audioChosen.current && preferences?.audio && controls?.audio.length) {
      const preferred = videoLanguageKey(preferences.audio);
      const index = controls.audio.findIndex((track) => preferred && videoLanguageKey(track.language) === preferred);
      if (index >= 0) {
        audioChosen.current = true;
        if (index !== controls.audioIndex) controls.setAudio(index);
      }
    }
    if (playback && !subtitlesChosen.current && (preferences?.subtitles || preferences?.captions)) {
      subtitlesChosen.current = true;
      const preferred = videoLanguageKey(preferences.subtitles);
      selectText(
        video,
        playback.subtitles.findIndex(
          ({ language, captions }) =>
            (!preferences.subtitles || (preferred && videoLanguageKey(language) === preferred)) &&
            (!preferences.captions || captions),
        ),
      );
    }
  }, [video, controls, preferences, playback]);

  return { subtitle, toggle: () => video && selectText(video, subtitle === -1 ? last.current : -1) };
}

type Menu = {
  id: 'quality' | 'speed' | 'audio' | 'subtitles';
  icon: LucideIcon;
  label: string;
  value: number;
  choices: { value: number; text: string }[];
  select: (value: number) => void;
};

const rates = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

type SettingsProps = Omit<TrackProps, 'preferences' | 'video'> & {
  video: HTMLVideoElement;
  captions: ReturnType<typeof usePlayerTracks>;
  host: HTMLElement;
  watch?: boolean | undefined;
  take?: (() => void) | undefined;
  screenshots?: (() => void) | undefined;
  transcript?: (() => void) | undefined;
};

function NativePicture({ video, locale, close }: Pick<SettingsProps, 'video' | 'locale'> & { close: () => void }) {
  const active = usePlayer((state) => state.isPictureInPicture);
  const available = usePlayer((state) => state.pictureInPictureAvailability === 'available');
  const change = usePlayer((state) =>
    state.isPictureInPicture ? state.exitPictureInPicture : state.requestPictureInPicture,
  );
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);
  const o = { locale: locale as never };
  const doc = video.ownerDocument;
  const safari = video as HTMLVideoElement & {
    webkitSetPresentationMode?: (mode: string) => void;
    webkitSupportsPresentationMode?: (mode: string) => boolean;
  };
  const capable =
    typeof safari.webkitSetPresentationMode === 'function'
      ? safari.webkitSupportsPresentationMode?.('picture-in-picture') === true
      : doc.pictureInPictureEnabled &&
        typeof video.requestPictureInPicture === 'function' &&
        typeof doc.exitPictureInPicture === 'function';
  if (!active && (!available || !capable || video.disablePictureInPicture)) return null;
  return (
    <>
      <button
        type="button"
        className={styles.option}
        disabled={pending}
        onClick={async () => {
          setPending(true);
          setFailed(false);
          try {
            await change();
            close();
          } catch {
            setFailed(true);
          } finally {
            setPending(false);
          }
        }}
      >
        <PictureInPicture2 />
        {active ? m.video_player_exit_pip({}, o) : m.video_player_pip({}, o)}
      </button>
      {failed && (
        <p role="status" className={styles.settingError}>
          {m.video_player_pip_failed({}, o)}
        </p>
      )}
    </>
  );
}

function Preference({
  label,
  checked,
  change,
}: {
  label: string;
  checked: boolean;
  change: (enabled: boolean) => void;
}) {
  return (
    <label className={styles.option + ' ' + styles.preference}>
      <span>{label}</span>
      <Switch
        aria-label={label}
        checked={checked}
        onCheckedChange={change}
        className="data-checked:bg-(--played) data-unchecked:bg-white/30 [&_[data-slot=switch-thumb]]:bg-white"
      />
    </label>
  );
}

function PlaybackPreferences({ locale }: { locale: string }) {
  const o = { locale: locale as never };
  const { automatic, mini, setAutomatic, setMini, nativeAutoSupported } = usePicturePreferences();
  return (
    <>
      {nativeAutoSupported && (
        <Preference label={m.video_player_auto_pip({}, o)} checked={automatic} change={setAutomatic} />
      )}
      <Preference label={m.video_player_auto_mini({}, o)} checked={mini} change={setMini} />
    </>
  );
}

export function PlayerSettings(props: SettingsProps) {
  const { video, host, playback, controls, locale, watch, take, screenshots, transcript } = props;
  const o = { locale: locale as never };
  const [view, setView] = useState<'main' | 'preferences' | Menu['id']>();
  const [rate, setRate] = useState(video.playbackRate);
  const { subtitle, toggle } = props.captions;
  useEffect(() => {
    const update = () => setRate(video.playbackRate);
    video.addEventListener('ratechange', update);
    return () => video.removeEventListener('ratechange', update);
  }, [video]);
  const actions = [
    { perform: take, icon: Camera, label: m.video_player_capture({}, o) },
    { perform: screenshots, icon: GalleryHorizontalEnd, label: m.video_player_screenshots({}, o) },
    { perform: transcript, icon: NotepadText, label: m.video_player_transcript({}, o) },
  ];
  const menus: Menu[] = [];
  if (controls && controls.levels.length > 1) {
    const active = controls.levels[controls.levelIndex];
    const quality = controls.manualLevel;
    const auto = m.video_player_auto({}, o);
    menus.push({
      id: 'quality',
      icon: Monitor,
      label: m.video_player_quality({}, o),
      value: quality,
      choices: [
        { value: -1, text: quality === -1 && active ? auto + ' (' + active + ')' : auto },
        ...controls.levels.map((text, value) => ({ text, value })).reverse(),
      ],
      select: controls.setLevel,
    });
  }
  menus.push({
    id: 'speed',
    icon: Gauge,
    label: m.video_player_speed({}, o),
    value: rate,
    choices: rates.map((value) => ({ value, text: (value === 1 ? '1.0' : value) + '×' })),
    select(value) {
      video.playbackRate = value;
    },
  });
  if (controls && controls.audio.length > 1) {
    menus.push({
      id: 'audio',
      icon: AudioLines,
      label: m.video_player_audio({}, o),
      value: controls.audioIndex,
      choices: controls.audio.map(({ name, language }, value) => ({
        value,
        text: [name, language].filter(Boolean).join(' · ') || String(value + 1),
      })),
      select: controls.setAudio,
    });
  }
  const tracks = playback?.subtitles;
  const subtitles = m.video_player_subtitles({}, o);
  if (tracks?.length) {
    menus.push({
      id: 'subtitles',
      icon: Captions,
      label: subtitles,
      value: subtitle,
      choices: [
        { value: -1, text: m.video_player_off({}, o) },
        ...tracks.map(({ label, language, captions }, value) => ({
          value,
          text: [label || language, captions && m.video_player_captions({}, o)].filter(Boolean).join(' · '),
        })),
      ],
      select: (value) => selectText(video, value),
    });
  }
  const settings = m.video_player_settings({}, o);
  const preferences = m.video_player_preferences({}, o);
  const page = menus.find((menu) => menu.id === view);
  const open = () => setView('main');
  const close = () => setView(undefined);
  return (
    <>
      {!!tracks?.length && (
        <button
          className={styles.button}
          type="button"
          data-cc-button=""
          aria-label={subtitles}
          aria-pressed={subtitle !== -1}
          onClick={toggle}
        >
          <Captions />
        </button>
      )}
      <PlayerPanel
        host={host}
        trigger={
          <button className={styles.button} type="button" aria-label={settings} data-settings-button="">
            <Settings />
          </button>
        }
        onOpen={open}
        open={view !== undefined}
        onClose={close}
        title={view === 'preferences' ? preferences : (page?.label ?? settings)}
        onBack={page || view === 'preferences' ? open : undefined}
      >
        {view === 'preferences' && watch ? (
          <PlaybackPreferences locale={locale} />
        ) : page ? (
          page.choices.map(({ value, text }) => (
            <button
              key={value}
              type="button"
              className={styles.option}
              aria-pressed={page.value === value}
              onClick={() => {
                page.select(value);
                close();
              }}
            >
              <span>{page.value === value && <Check />}</span>
              <bdi>{text}</bdi>
            </button>
          ))
        ) : (
          <>
            {menus.map(({ id, icon: Icon, label, value, choices }) => (
              <button key={id} className={styles.option} type="button" onClick={() => setView(id)}>
                <Icon />
                <span>{label}</span>
                <bdi className={styles.choice}>{choices.find((item) => item.value === value)?.text}</bdi>
                <ChevronRight className={styles.arrow} />
              </button>
            ))}
            {watch && (
              <button type="button" className={styles.option} onClick={() => setView('preferences')}>
                <SlidersHorizontal />
                <span>{preferences}</span>
                <ChevronRight className={styles.choice} />
              </button>
            )}
            <div className={styles.settingGroup}>
              <NativePicture video={video} locale={locale} close={close} />
              {actions.map(
                ({ perform, icon: Icon, label }) =>
                  perform && (
                    <button
                      key={label}
                      type="button"
                      className={styles.option}
                      onClick={() => {
                        close();
                        perform();
                      }}
                    >
                      <Icon />
                      {label}
                    </button>
                  ),
              )}
            </div>
          </>
        )}
      </PlayerPanel>
    </>
  );
}
