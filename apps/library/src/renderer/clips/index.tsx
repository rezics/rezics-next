import { packGameClip, unpackGameClip, type GameClipNotes, type Instance } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Bookmark, CircleStop, Monitor, Scissors } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { recordWindows, type Recording } from './capture';
import type { Selection } from './edit';

type Source = Recording & { duration: number; notes?: GameClipNotes };
const pickWindow = () =>
  navigator.mediaDevices.getDisplayMedia({
    audio: false,
    video: { frameRate: { ideal: 24, max: 30 }, width: { ideal: 1280 } },
  });
const seconds = (n: number) => Number(n.toFixed(3));
function useLocalFile(file: Blob) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const src = URL.createObjectURL(file);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);
  return url;
}
function save(file: Blob, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

function ExportClip({
  file,
  instance,
  notes,
  back,
}: {
  file: Blob;
  instance: Instance;
  notes?: GameClipNotes;
  back: () => void;
}) {
  const src = useLocalFile(file);
  const [error, fail] = useState(false);
  const [saved, sent] = useState(false);
  const [reviewed, review] = useState(false);
  const version = notes?.version ?? instance.openSource?.version ?? instance.minecraft?.version ?? '';
  const game = notes?.game ?? instance.name;
  const release = notes ?? instance.openSource;
  const subjectId = notes?.subjectId ?? instance.subjectId;
  return (
    <section className="grid min-w-0 gap-4">
      <h3 className="font-medium">Check the silent clip</h3>
      <video
        className="max-h-80 w-full rounded-md bg-black"
        src={src}
        controls
        muted
        playsInline
        aria-label="Rendered clip"
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={back}>
          Adjust cut
        </Button>
        <Button variant="outline" onClick={() => save(file, 'clip.webm')}>
          Save video only
        </Button>
      </div>
      <form
        className="grid min-w-0 gap-3 border-t pt-4"
        onChange={() => {
          sent(false);
          fail(false);
        }}
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const field = (name: string) => String(form.get(name) ?? '').trim();
          const exact = form.has('exact');
          try {
            const bundle = packGameClip(
              {
                game: field('game'),
                version: field('version'),
                guideStep: field('step'),
                spoiler: form.has('spoiler'),
                subjectId: exact ? (subjectId ?? '') : '',
                packageId: exact ? (release?.packageId ?? '') : '',
                releaseId: exact ? (release?.releaseId ?? '') : '',
              },
              file,
            );
            save(bundle, 'clip.rezclip');
            sent(true);
          } catch {
            fail(true);
          }
        }}
      >
        <h3 className="font-medium">Prepare for Studio</h3>
        <p className="text-sm text-muted-foreground">
          Save a local copy with notes. Studio opens it privately. Only a separate transfer can send video.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            Game
            <Input required maxLength={200} name="game" defaultValue={game} />
          </label>
          <label>
            Version or build
            <Input required maxLength={200} name="version" defaultValue={version} />
          </label>
        </div>
        {(subjectId || release?.releaseId) && (
          <label className="wrap-anywhere">
            <input type="checkbox" name="exact" /> Include these identifiers
            {subjectId && (
              <span className="block">
                Subject · <bdi>{subjectId}</bdi>
              </span>
            )}
            {release?.releaseId && (
              <span className="block">
                Package · <bdi>{release.packageId}</bdi> · Release · <bdi>{release.releaseId}</bdi>
              </span>
            )}
          </label>
        )}
        <label>
          Guide and step (optional)
          <Input
            maxLength={500}
            name="step"
            defaultValue={notes?.guideStep}
            placeholder="Harbor route · Step 4 · Board the last ferry"
          />
        </label>
        <label>
          <input type="checkbox" name="spoiler" defaultChecked={notes?.spoiler ?? true} /> Contains spoilers
        </label>
        <label>
          <input type="checkbox" required checked={reviewed} onChange={(e) => review(e.target.checked)} /> I checked the
          clip for private information.
        </label>
        <Button className="justify-self-start" type="submit" disabled={!reviewed}>
          Save Studio clip
        </Button>
        {error && <p role="alert">Check the game, version and notes.</p>}
        {saved && (
          <p role="status">
            In Studio, open a private video draft and choose the saved .rezclip file. Nothing has been uploaded.
          </p>
        )}
      </form>
    </section>
  );
}

function EditClip({ source, instance, discard }: { source: Source; instance: Instance; discard: () => void }) {
  const file = useLocalFile(source.file);
  const ref = useRef<HTMLVideoElement>(null);
  const job = useRef<AbortController | null>(null);
  useEffect(() => () => job.current?.abort(), []);
  const { duration } = source;
  const [start, from] = useState(seconds(Math.max(0, duration - 15)));
  const [end, to] = useState(duration);
  const [masked, mask] = useState(false);
  const [box, setBox] = useState({ left: 0, top: 0, width: 35, height: 20 });
  const [percent, progress] = useState<number>();
  const [result, ready] = useState<Blob>();
  const [error, fail] = useState(false);
  const busy = percent !== undefined;
  const selection: Selection = { start, end, ...box, ...(!masked && { width: 0, height: 0 }) };
  const length = seconds(end - start);
  const change = (a: number, b: number) => {
    from(a);
    to(b);
    fail(false);
    if (ref.current && Number.isFinite(a) && a >= 0 && a < duration) {
      ref.current.pause();
      ref.current.currentTime = a;
    }
  };
  const preview = async () => {
    const controller = new AbortController();
    job.current = controller;
    fail(false);
    progress(0);
    try {
      const { renderClip } = await import('./edit');
      const clip = await renderClip(source.file, selection, controller.signal, progress);
      if (!controller.signal.aborted) ready(clip);
    } catch {
      if (!controller.signal.aborted) fail(true);
    } finally {
      if (job.current === controller) {
        job.current = null;
        progress(undefined);
      }
    }
  };
  if (result)
    return (
      <ExportClip
        file={result}
        instance={instance}
        {...(source.notes && { notes: source.notes })}
        back={() => ready(undefined)}
      />
    );
  return (
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[1.6fr_1fr]">
      <div className="grid min-w-0 gap-2">
        <div className="relative overflow-hidden rounded-md bg-black">
          <video
            className="block w-full"
            src={file}
            ref={ref}
            controls
            muted
            playsInline
            disablePictureInPicture
            controlsList="nodownload nofullscreen"
            aria-label="Local recording"
            onLoadedMetadata={(e) => {
              e.currentTarget.currentTime = start;
            }}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (!v.paused && v.currentTime >= end) v.pause();
            }}
          />
          {masked && (
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 size-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
            >
              <rect fill="black" x={box.left} y={box.top} width={box.width} height={box.height} />
            </svg>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          Original recording · {duration.toFixed(2)} s. Check the rendered clip before saving.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={busy || !Number.isFinite(start)}
            onClick={() => {
              const v = ref.current;
              if (v) {
                v.currentTime = start;
                void v.play().catch(() => fail(true));
              }
            }}
          >
            Play selection
          </Button>
          <Button variant="ghost" size="sm" disabled={busy} onClick={discard}>
            Discard and start over
          </Button>
        </div>
      </div>
      <div className="grid min-w-0 gap-3">
        <fieldset disabled={busy} className="grid min-w-0 gap-3">
          <legend className="mb-2 font-medium">Trim up to 15 seconds</legend>
          <div className="flex flex-wrap gap-2">
            {[...source.marks, duration].map((mark, index) => (
              <Button
                key={index}
                variant="outline"
                size="sm"
                onClick={() => {
                  const b = seconds(Math.min(duration, Math.max(mark, 15)));
                  change(seconds(Math.max(0, b - 15)), b);
                }}
              >
                {mark === duration ? (
                  'Last 15 s'
                ) : (
                  <>
                    <Bookmark />
                    {mark.toFixed(1)} s
                  </>
                )}
              </Button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label>
              Start (s)
              <Input
                type="number"
                min={0}
                max={duration}
                step="0.001"
                value={Number.isFinite(start) ? start : ''}
                onChange={(e) => change(e.target.valueAsNumber, end)}
              />
            </label>
            <label>
              End (s)
              <Input
                type="number"
                min={0}
                max={duration}
                step="0.001"
                value={Number.isFinite(end) ? end : ''}
                onChange={(e) => change(start, e.target.valueAsNumber)}
              />
            </label>
          </div>
          <label>
            <input type="checkbox" checked={masked} onChange={(e) => mask(e.target.checked)} /> Cover private details
          </label>
          {masked &&
            (['left', 'top', 'width', 'height'] as const).map((key) => {
              const other = ({ left: 'width', top: 'height', width: 'left', height: 'top' } as const)[key];
              return (
                <label key={key} className="grid grid-cols-[5rem_minmax(0,1fr)_3rem] items-center gap-2">
                  {{ left: 'Left', top: 'Top', width: 'Width', height: 'Height' }[key]}
                  <input
                    type="range"
                    min={key === 'left' || key === 'top' ? 0 : 1}
                    max={100 - box[other]}
                    value={box[key]}
                    onChange={(e) => setBox({ ...box, [key]: e.target.valueAsNumber })}
                  />
                  <span className="text-end tabular-nums">{box[key]}%</span>
                </label>
              );
            })}
          <Button
            disabled={!(length >= 0.25 && length <= 15 && start >= 0 && end <= duration)}
            onClick={() => void preview()}
          >
            <Scissors />
            Preview silent clip{Number.isFinite(length) ? ' · ' + length + ' s' : ''}
          </Button>
          {!(length >= 0.25 && length <= 15 && start >= 0 && end <= duration) && (
            <p role="alert">Select 0.25 to 15 seconds within this recording.</p>
          )}
        </fieldset>
        {busy && (
          <div className="flex items-center gap-2">
            <progress aria-label="Rendering" value={percent} max={100} />
            <Button variant="ghost" onClick={() => job.current?.abort()}>
              Cancel
            </Button>
          </div>
        )}
        {error && <p role="alert">Could not render this selection. Try a different time range or recording.</p>}
      </div>
    </div>
  );
}

export function LocalClips({ instance, pick = pickWindow }: { instance: Instance; pick?: () => Promise<MediaStream> }) {
  const [state, set] = useState<'idle' | 'waiting' | 'recording' | 'reading' | 'failed'>('idle');
  const [count, marks] = useState(0);
  const [source, edit] = useState<Source>();
  const session = useRef<ReturnType<typeof recordWindows> | null>(null);
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      session.current?.stop(false);
    };
  }, []);
  const failed = () => {
    if (active.current) set('failed');
  };
  const read = async (recording: Recording | null) => {
    session.current = null;
    if (!active.current) return;
    if (!recording) return failed();
    set('reading');
    try {
      const { file } = recording;
      const bundle = file instanceof File && /\.rezclip$/iu.test(file.name) ? await unpackGameClip(file) : null;
      const video = await (await import('./edit')).inspectClip(bundle?.video ?? file, !(file instanceof File));
      if (active.current) {
        edit({ ...video, marks: recording.marks, ...(bundle && { notes: bundle.metadata }) });
        set('idle');
      }
    } catch {
      failed();
    }
  };
  const record = async () => {
    set('waiting');
    marks(0);
    try {
      const stream = await pick();
      if (!active.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      set('recording');
      session.current = recordWindows(stream, (take) => void read(take));
    } catch {
      failed();
    }
  };
  return (
    <section aria-label="Local clips" className="grid min-w-0 gap-4 py-4">
      <header className="grid gap-1">
        <h2>Local clips</h2>
        <p className="text-sm text-muted-foreground">
          Video only. Leaving Clips discards unsaved work. Saved files stay on this device.
        </p>
      </header>
      {source ? (
        <EditClip source={source} instance={instance} discard={() => edit(undefined)} />
      ) : state === 'recording' ? (
        <>
          <p role="status">Recording one window · rolling 15–30 s · {count} marks made</p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                set('reading');
                session.current?.stop();
              }}
            >
              <CircleStop />
              Stop and edit
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                session.current?.mark();
                marks((c) => c + 1);
              }}
            >
              <Bookmark />
              Mark moment
            </Button>
          </div>
        </>
      ) : state === 'reading' || state === 'waiting' ? (
        <p role="status">{state === 'reading' ? 'Reading local recording…' : 'Choose a window in the picker.'}</p>
      ) : (
        <>
          <p>
            Choose a window you have permission to record. The rolling buffer keeps the most recent 15–30 seconds and up
            to 32 marks.
          </p>
          <Button className="justify-self-start" onClick={() => void record()}>
            <Monitor />
            Choose window to record
          </Button>
          <label>
            Or open a local video or Studio clip
            <Input
              type="file"
              accept=".webm,.mp4,.rezclip"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void read({ file, marks: [] });
              }}
            />
          </label>
          <p className="text-sm text-muted-foreground">WebM or MP4 · up to 4K, 256 MiB and one hour</p>
          {state === 'failed' && (
            <p role="alert">
              Capture was canceled or unavailable, or the video could not be read. Choose a window again or open a
              supported file.
            </p>
          )}
        </>
      )}
    </section>
  );
}
