import { videoLanguageKey, type VideoPlayback } from '@rezics/definitions/video';
import { AudioLines, Captions, Check, ChevronRight, Gauge, Monitor, Settings, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Controls } from '../engine';
import type { VideoRequirements } from '../resolve';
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
  video: HTMLVideoElement;
  locale: string;
  controls?: Controls | undefined;
  playback?: VideoPlayback | undefined;
  preferences?: VideoRequirements | undefined;
};

function useTracks({ video, controls, preferences, playback }: TrackProps) {
  const [subtitle, setSubtitle] = useState(() => showing(video));
  const last = useRef(0);
  const audioChosen = useRef(false);
  const subtitlesChosen = useRef(false);
  useEffect(() => {
    const changed = () => {
      const active = showing(video);
      if (active !== -1) last.current = active;
      setSubtitle(active);
    };
    changed();
    video.textTracks.addEventListener('change', changed);
    return () => video.textTracks.removeEventListener('change', changed);
  }, [video]);
  useEffect(() => {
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
  return { subtitle, toggle: () => selectText(video, subtitle === -1 ? last.current : -1) };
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

export function PlayerSettings(props: TrackProps & { host: HTMLElement }) {
  const { video, host, playback, controls, locale } = props;
  const o = { locale: locale as never };
  const [view, setView] = useState<'main' | Menu['id']>();
  const [rate, setRate] = useState(video.playbackRate);
  const { subtitle, toggle } = useTracks(props);
  useEffect(() => {
    const update = () => setRate(video.playbackRate);
    video.addEventListener('ratechange', update);
    return () => video.removeEventListener('ratechange', update);
  }, [video]);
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
  const page = menus.find((menu) => menu.id === view);
  const open = () => setView('main');
  const close = () => setView(undefined);
  return (
    <>
      {!!tracks?.length && (
        <button
          className={styles.button}
          type="button"
          title={subtitles}
          aria-label={subtitles}
          aria-pressed={subtitle !== -1}
          onClick={toggle}
        >
          <Captions />
        </button>
      )}
      <button
        className={styles.button}
        type="button"
        title={settings}
        aria-label={settings}
        aria-haspopup="dialog"
        aria-expanded={view !== undefined}
        onClick={open}
      >
        <Settings />
      </button>
      <PlayerPanel
        host={host}
        open={view !== undefined}
        onClose={close}
        title={page?.label ?? settings}
        onBack={page ? open : undefined}
      >
        {page
          ? page.choices.map(({ value, text }) => (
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
          : menus.map(({ id, icon: Icon, label, value, choices }) => (
              <button key={id} className={styles.option} type="button" onClick={() => setView(id)}>
                <Icon />
                <span>{label}</span>
                <bdi className={styles.choice}>{choices.find((item) => item.value === value)?.text}</bdi>
                <ChevronRight className={styles.arrow} />
              </button>
            ))}
      </PlayerPanel>
    </>
  );
}
