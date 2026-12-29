import { Button } from '@rezics/ui/shadcn/button';
import { Download, ImageDown, Pause, Play, RotateCcw, StepForward } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { Controls, Picker } from './controls';
import { startPlayer, type Status } from './player';
import {
  catalogueProfile,
  fileLimit,
  presets,
  readProfile,
  writeProfile,
  type CatalogueSettings,
  type Preset,
  type Profile,
} from './profile';
import { height, hz, width } from './simulation';

type Props = {
  locale: string;
  file: File | null;
  settings?: CatalogueSettings | undefined;
  particlePreset?: Preset | undefined;
};

export default function Particles({ locale, file, settings, particlePreset }: Props) {
  const o = { locale: locale as never };
  const [loaded, setLoaded] = useState<{ file: File; profile: Profile | undefined }>();
  useEffect(() => {
    if (!file) return;
    let active = true;
    async function read(source: File) {
      let profile: Profile | undefined;
      try {
        if (source.size <= fileLimit) profile = readProfile(await source.text());
      } catch {
        profile = undefined;
      }
      if (active) setLoaded({ file: source, profile });
    }
    void read(file);
    return () => {
      active = false;
    };
  }, [file]);
  if (file && loaded?.file !== file) return <p role="status">{m.asset_particle_loading({}, o)}</p>;
  const catalogue = catalogueProfile(settings);
  const initial = file ? loaded?.profile : particlePreset ? presets[particlePreset] : catalogue.profile;
  if (!initial) return <p role="alert">{m.asset_particle_bad({}, o)}</p>;
  return (
    <div className="@container min-w-0 space-y-3">
      <p className="text-sm text-muted-foreground">
        {m.asset_particle_note({}, o)} {!file && catalogue.applied && m.asset_particle_applied({}, o)}{' '}
        {!file && catalogue.outside && m.asset_particle_outside({}, o)}
      </p>
      <Editor key={writeProfile(initial)} initial={initial} locale={locale} />
    </div>
  );
}

function save(blob: Blob, name: string) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  try {
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

const rates = { '0.25': '0.25×', '0.5': '0.5×', '1': '1×', '1.5': '1.5×', '2': '2×' };
const action = 'ui-touch-target h-auto min-h-9 whitespace-normal';

function Editor({ locale, initial }: { locale: string; initial: Profile }) {
  const o = { locale: locale as never };
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<ReturnType<typeof startPlayer> | undefined>(undefined);
  const [status, setStatus] = useState<Status>({ playing: false, count: 0, frame: 0, unavailable: false });
  const [profile, setProfile] = useState(initial);
  const [rate, setRate] = useState<keyof typeof rates>('1');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const change = useCallback((patch: Partial<Profile>) => setProfile((previous) => ({ ...previous, ...patch })), []);
  const names: Record<Preset, string> = {
    current: m.asset_particle_current({}, o),
    blossom: m.asset_particle_blossom({}, o),
    lantern: m.asset_particle_lantern({}, o),
    stardust: m.asset_particle_stardust({}, o),
    rain: m.asset_particle_rain({}, o),
    haze: m.asset_particle_haze({}, o),
  };
  // Editor is keyed to the initial settings. A host rerender need not discard local edits.
  const baseline = useRef(initial);
  useLayoutEffect(() => {
    if (!canvas.current) return;
    const active = startPlayer(canvas.current, baseline.current, setStatus);
    player.current = active;
    return () => {
      active.dispose();
      player.current = undefined;
    };
  }, []);
  useLayoutEffect(() => {
    player.current?.edit(profile);
  }, [profile]);
  const saveFrame = async (mode: 'frame' | 'alpha' | 'sheet') => {
    const active = player.current;
    if (!active || busy) return;
    setFailed(false);
    setBusy(true);
    try {
      const image = await active.snapshot(mode);
      if (player.current !== active) return;
      if (!image) setFailed(true);
      else
        save(
          image,
          mode === 'sheet' ? 'particles-4x4-10fps.png' : mode === 'alpha' ? 'particles-alpha.png' : 'particles.png',
        );
    } catch {
      if (player.current === active) setFailed(true);
    } finally {
      if (player.current === active) setBusy(false);
    }
  };
  function saveSettings() {
    setFailed(false);
    try {
      save(new Blob([writeProfile(profile)], { type: 'application/json' }), 'rezics-particles.json');
    } catch {
      setFailed(true);
    }
  }

  return (
    <div className="min-w-0 space-y-3">
      <div role="group" aria-label={m.asset_particle_presets({}, o)} className="flex flex-wrap items-center gap-1.5">
        {(Object.keys(names) as Preset[]).map((key) => {
          const setting = presets[key];
          const selected = (Object.keys(setting) as (keyof Profile)[]).every(
            (field) => setting[field] === profile[field],
          );
          return (
            <Button
              key={key}
              type="button"
              variant={selected ? 'default' : 'outline'}
              size="sm"
              className={action}
              aria-pressed={selected}
              onClick={() => setProfile({ ...setting })}
            >
              <span
                aria-hidden
                className="size-3 shrink-0 rounded-full border border-current/10"
                style={{
                  backgroundImage: 'linear-gradient(130deg, ' + setting.startColor + ', ' + setting.endColor + ')',
                }}
              />
              {names[key]}
            </Button>
          );
        })}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={action}
          onClick={() => setProfile({ ...baseline.current })}
        >
          {m.asset_particle_start({}, o)}
        </Button>
      </div>
      <div className="grid min-w-0 items-start gap-5 @4xl:grid-cols-[minmax(0,1fr)_minmax(18rem,32%)]">
        <div className="min-w-0 space-y-3">
          <canvas
            ref={canvas}
            width={width}
            height={height}
            role="img"
            aria-label={m.asset_particle_preview({}, o)}
            className="block aspect-[8/5] h-auto w-full cursor-crosshair rounded-xl bg-muted"
            onPointerUp={(event) => {
              if (!event.isPrimary || event.button !== 0 || status.unavailable) return;
              const rect = event.currentTarget.getBoundingClientRect();
              if (!rect.width || !rect.height) return;
              const percent = (offset: number, length: number) =>
                Math.round(Math.min(1, Math.max(0, offset / length)) * 100);
              change({
                x: percent(event.clientX - rect.left, rect.width),
                y: percent(event.clientY - rect.top, rect.height),
              });
            }}
          />
          {status.unavailable ? (
            <p role="alert">{m.asset_particle_canvas_failed({}, o)}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" className={action} size="sm" onClick={() => player.current?.toggle()}>
                  {status.playing ? <Pause aria-hidden /> : <Play aria-hidden />}
                  {status.playing ? m.asset_particle_pause({}, o) : m.asset_particle_play({}, o)}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="ui-touch-target"
                  aria-label={m.asset_particle_step({}, o)}
                  title={m.asset_particle_step({}, o)}
                  onClick={() => player.current?.step()}
                >
                  <StepForward aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="ui-touch-target"
                  aria-label={m.asset_particle_restart({}, o)}
                  title={m.asset_particle_restart({}, o)}
                  onClick={() => player.current?.restart()}
                >
                  <RotateCcw aria-hidden />
                </Button>
                <Picker
                  label={m.asset_particle_rate({}, o)}
                  compact
                  value={rate}
                  labels={rates}
                  options={['0.25', '0.5', '1', '1.5', '2'] as const}
                  change={(v) => {
                    setRate(v);
                    player.current?.setRate(Number(v));
                  }}
                />
                <span className="ms-auto text-sm text-muted-foreground tabular-nums">
                  <bdi>
                    {(status.frame / hz).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{' '}
                    s
                  </bdi>{' '}
                  · {m.asset_particle_count({}, o)}{' '}
                  <bdi>
                    {status.count} / {profile.maxParticles}
                  </bdi>
                </span>
              </div>
              <p className="text-sm text-muted-foreground">{m.asset_particle_hint({}, o)}</p>
            </>
          )}
          <div className="flex flex-wrap gap-2 border-t pt-3" aria-busy={busy}>
            <Button type="button" variant="outline" className={action} size="sm" onClick={saveSettings}>
              <Download aria-hidden />
              {m.asset_particle_json({}, o)} · JSON
            </Button>
            <Button
              type="button"
              variant="outline"
              className={action}
              size="sm"
              disabled={busy || status.unavailable}
              onClick={() => void saveFrame('frame')}
            >
              <ImageDown aria-hidden />
              {m.asset_particle_frame({}, o)} · PNG
            </Button>
            <Button
              type="button"
              variant="outline"
              className={action}
              size="sm"
              disabled={busy || status.unavailable}
              onClick={() => void saveFrame('alpha')}
            >
              {m.asset_particle_alpha({}, o)}
            </Button>
            <Button
              type="button"
              variant="outline"
              className={action}
              size="sm"
              disabled={busy || status.unavailable}
              onClick={() => void saveFrame('sheet')}
            >
              {m.asset_particle_sheet({}, o)}
            </Button>
          </div>
          {failed && <p role="alert">{m.asset_particle_export_failed({}, o)}</p>}
        </div>
        <Controls locale={locale} profile={profile} change={change} />
      </div>
    </div>
  );
}
