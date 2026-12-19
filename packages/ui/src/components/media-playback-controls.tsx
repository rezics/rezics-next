'use client';

import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { MediaButton } from './media-viewer';
import type { YouTubePlayback } from './gallery-youtube';

export type PlaybackLabels = {
  play: string;
  pause: string;
  seek: string;
  volume: string;
  mute: string;
  unmute: string;
};

function clock(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  return `${hours ? hours + ':' : ''}${String(minutes).padStart(hours ? 2 : 1, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

/** Playback controls live below the provider surface so the whole embedded player remains unobstructed. */
export function MediaPlaybackControls({
  player,
  labels,
  revision,
}: {
  player: YouTubePlayback;
  labels: PlaybackLabels;
  revision: number;
}) {
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(100);
  useEffect(() => {
    const read = () => {
      const state = player.getPlayerState();
      setPlaying(state === 1 || state === 3);
      setTime(player.getCurrentTime() || 0);
      setDuration(player.getDuration() || 0);
      setVolume(player.getVolume() ?? 100);
      setMuted(player.isMuted());
    };
    read();
    if (!playing) return;
    const timer = window.setInterval(read, 300);
    return () => window.clearInterval(timer);
  }, [player, revision, playing]);

  const silent = muted || volume === 0;
  return (
    <div
      data-slot="media-playback-controls"
      className="@container flex h-11 min-w-0 shrink-0 items-center gap-1 bg-black px-1 text-white"
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') event.stopPropagation();
      }}
    >
      <MediaButton
        aria-label={playing ? labels.pause : labels.play}
        onClick={() => (playing ? player.pauseVideo() : player.playVideo())}
      >
        {playing ? <Pause className="fill-current" aria-hidden /> : <Play className="fill-current" aria-hidden />}
      </MediaButton>
      <span className="shrink-0 text-xs tabular-nums" dir="ltr">
        {clock(time)} / {clock(duration)}
      </span>
      <input
        type="range"
        min={0}
        max={duration || 1}
        value={Math.min(time, duration)}
        step={1}
        aria-label={labels.seek}
        aria-valuetext={clock(time)}
        disabled={!duration}
        className="mx-2 h-9 min-w-0 flex-1 cursor-pointer accent-white disabled:cursor-default"
        onChange={(event) => {
          const next = event.currentTarget.valueAsNumber;
          setTime(next);
          player.seekTo(next, true);
        }}
      />
      <MediaButton
        aria-label={silent ? labels.unmute : labels.mute}
        onClick={() => {
          if (silent) {
            if (!volume) {
              player.setVolume(50);
              setVolume(50);
            }
            player.unMute();
          } else player.mute();
          setMuted(!silent);
        }}
      >
        {silent ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
      </MediaButton>
      <input
        type="range"
        min={0}
        max={100}
        value={silent ? 0 : volume}
        aria-label={labels.volume}
        className="me-3 hidden h-9 w-20 cursor-pointer accent-white @md:block"
        onChange={(event) => {
          const next = event.currentTarget.valueAsNumber;
          player.setVolume(next);
          if (muted && next) player.unMute();
          setVolume(next);
          setMuted(false);
        }}
      />
    </div>
  );
}
