import type { VideoPlayback } from '@rezics/definitions/video';
import { chaptersTrack, Slider, Time, TimeSlider, useCreateTextTrack } from '@videojs/react';
import { usePlayer } from '@videojs/react/video';
import { useMemo, useState, type PointerEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import { videoTime } from '../links';
import styles from './player.module.css';

export type Clip = { startMs: number; endMs: number };

export function previewUrl(playback: VideoPlayback, ms: number) {
  const sheet = playback.previews[0];
  if (!sheet) return;
  const index = Math.min(sheet.count, 1 + Math.floor(Math.max(0, ms) / sheet.intervalMs));
  return sheet.baseUrl + 't' + sheet.trackId + '-' + index + '.jpg';
}

type Props = { playback?: VideoPlayback | undefined; range?: Clip | undefined; locale: string };

function Chapters({ playback }: { playback: VideoPlayback }) {
  const cues = useMemo(
    () =>
      playback.chapters?.map(({ title, startMs }, index) => ({
        text: title,
        startTime: startMs / 1000,
        endTime: (playback.chapters?.[index + 1]?.startMs ?? playback.durationMs) / 1000,
      })) ?? [],
    [playback],
  );
  useCreateTextTrack(chaptersTrack, { cues });
  return null;
}

function Track() {
  return (
    <TimeSlider.Track className={styles.track}>
      <TimeSlider.Buffer className={styles.buffer} />
      <TimeSlider.Fill className={styles.fill} />
    </TimeSlider.Track>
  );
}

/** A cited interval has its own domain. Keep its times on the original cut. */
function useClipTime(range: Clip) {
  return usePlayer((state) => Math.min(range.endMs, Math.max(range.startMs, Math.round(state.currentTime * 1000))));
}

function ClipTimeline({ range, locale }: { range: Clip; locale: string }) {
  const seek = usePlayer((state) => state.seek);
  const ms = useClipTime(range);
  return (
    <Slider.Root
      className={styles.seek}
      label={m.asset_media_position({}, { locale: locale as never })}
      value={ms}
      min={range.startMs}
      max={range.endMs}
      step={Math.min(1000, range.endMs - range.startMs)}
      largeStep={5000}
      onValueChange={(value) => void seek(value / 1000)}
      onValueCommit={(value) => void seek(value / 1000)}
    >
      <Slider.Track className={styles.track}>
        <Slider.Fill className={styles.fill} />
      </Slider.Track>
      <Slider.Thumb className={styles.thumb} aria-valuetext={videoTime(ms)} />
      <Slider.Preview className={styles.preview}>
        <Slider.Value type="pointer" format={(value) => videoTime(Math.round(value))} />
      </Slider.Preview>
    </Slider.Root>
  );
}

export function Timeline({ playback, range, locale }: Props) {
  const [image, setImage] = useState<string>();
  const [missing, setMissing] = useState(false);
  if (range) return <ClipTimeline range={range} locale={locale} />;
  const count = playback?.chapters?.length ?? 0;
  function preview(event: PointerEvent<HTMLElement>) {
    if (!playback?.previews.length || missing) return;
    const { left, width } = event.currentTarget.getBoundingClientRect();
    if (width) setImage(previewUrl(playback, (playback.durationMs * (event.clientX - left)) / width));
  }
  return (
    <TimeSlider.Root
      className={styles.seek}
      pauseOnDrag
      step={1}
      largeStep={10}
      onPointerMove={preview}
      onPointerDown={preview}
      onPointerLeave={() => setImage(undefined)}
    >
      {playback && count > 0 && <Chapters playback={playback} />}
      {count > 1 && count <= 48 ? (
        <TimeSlider.Chapters
          className={styles.segments}
          renderChapter={(props) => (
            <div {...props} className={styles.segment}>
              <Track />
            </div>
          )}
        />
      ) : (
        <Track />
      )}
      <TimeSlider.Thumb className={styles.thumb} />
      <TimeSlider.Preview className={styles.preview}>
        {image && !missing && <img key={image} alt="" src={image} onError={() => setMissing(true)} />}
        <TimeSlider.ChapterTitle className={styles.previewTitle} />
        <TimeSlider.Value type="pointer" />
      </TimeSlider.Preview>
    </TimeSlider.Root>
  );
}

function ClipTime({ range }: { range: Clip }) {
  const ms = useClipTime(range);
  return (
    <span className={styles.clock} dir="ltr">
      {videoTime(ms)} <span aria-hidden="true">/</span> {videoTime(range.endMs)}
    </span>
  );
}

export function PlayerTime({ range }: { range?: Clip | undefined }) {
  if (range) return <ClipTime range={range} />;
  return (
    <Time.Group className={styles.clock} dir="ltr">
      <Time.Value type="current" />
      <span aria-hidden="true">/</span>
      <Time.Value type="duration" />
    </Time.Group>
  );
}
