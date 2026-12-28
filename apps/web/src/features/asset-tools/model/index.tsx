import { Button } from '@rezics/ui/shadcn/button';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Slider } from '@rezics/ui/shadcn/slider';
import { Bone, Camera, Focus, Grid2X2, Pause, Play, Rotate3D, SunMoon } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { PreviewReference } from '../selection';
import { ModelIssue, type ModelError } from './admission';
import { lantern } from './lantern';
import { disposeModel, inspectModel, readModel, type Model } from './read';
import { cameras, createViewer, defaults, surfaces, type Options, type Viewer } from './scene';

type Stats = ReturnType<typeof inspectModel>['stats'];

const jointMessages = {
  direct: m.asset_model_joint_direct,
  none: m.asset_model_joint_none,
  unbound: m.asset_model_joint_unbound,
  unknown: m.asset_model_joint_unknown,
};

function LabeledSlider({
  label,
  value,
  text,
  change,
  max,
  min = 0,
  step = 1,
}: {
  label: string;
  value: number;
  text: string;
  change: (value: number) => void;
  max: number;
  min?: number;
  step?: number;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-xs">
      <span id={id}>{label}</span>
      <Slider
        className="min-w-20 flex-1"
        min={min}
        max={max}
        step={step}
        value={[value]}
        thumbProps={{ 'aria-labelledby': id, 'aria-valuetext': text }}
        onValueChange={(v) => change(Array.isArray(v) ? v[0]! : v)}
      />
      <span className="tabular-nums">{text}</span>
    </div>
  );
}

type ModelProps = { file: File | null; locale: string; reference?: PreviewReference | undefined };

function Measurements({ stats, locale, file, reference }: ModelProps & { stats: Stats }) {
  const o = { locale: locale as never };
  const number = new Intl.NumberFormat(locale, { maximumSignificantDigits: 5 });
  const basis = useId();
  const comparison =
    file && stats.gltfScene && reference?.tool === 'model'
      ? [
          {
            label: m.asset_search_triangles({}, o),
            prefix: reference.versionLabel,
            source: reference.version,
            count: reference.triangles,
          },
          {
            label: m.asset_model_scene_triangles({}, o),
            source: file.name,
            count: stats.triangles.toLocaleString(locale),
          },
        ]
      : undefined;
  const metrics = [
    [m.asset_model_meshes({}, o), stats.meshes],
    [m.asset_model_vertices({}, o), stats.vertices],
    [m.asset_model_triangles({}, o), comparison ? undefined : stats.triangles],
    [m.asset_model_materials({}, o), stats.materials],
    [m.asset_model_textures({}, o), stats.textures],
    [m.asset_model_bones({}, o), stats.bones],
    [m.asset_model_clips({}, o), stats.clips.length],
  ] as const;
  return (
    <section className="min-w-0 space-y-2">
      {comparison && (
        <>
          <dl
            aria-describedby={basis}
            className="@container/counts flex flex-wrap gap-x-8 gap-y-3 border-y py-3 text-sm"
          >
            {comparison.map(({ label, prefix, source, count }) => (
              <div
                key={label}
                className="flex min-w-0 flex-1 basis-64 items-center gap-4 @max-[34rem]/counts:justify-between"
              >
                <dt className="min-w-0 wrap-anywhere">
                  <span className="block text-xs text-muted-foreground">{label}</span>
                  {prefix && <span lang={prefix.lang}>{prefix.text} </span>}
                  <bdi>{source}</bdi>
                </dt>
                <dd className="text-lg font-semibold tabular-nums wrap-anywhere">{count}</dd>
              </div>
            ))}
          </dl>
          <p id={basis} className="text-sm text-muted-foreground">
            {m.asset_model_scene_reference({}, o)}
          </p>
        </>
      )}
      <h3 className="text-sm font-medium wrap-anywhere">
        {file ? m.asset_model_measured({}, o) : m.asset_tool_sample({}, o)}
        {file && !comparison && (
          <>
            {' '}
            · <bdi>{file.name}</bdi>
          </>
        )}
      </h3>
      <dl
        aria-describedby={stats.gltfScene ? basis : undefined}
        className="flex flex-wrap gap-x-5 gap-y-2 border-t pt-3 text-sm tabular-nums"
      >
        {metrics.map(
          ([label, value]) =>
            value !== undefined && (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd>{value.toLocaleString(locale)}</dd>
              </div>
            ),
        )}
        <div>
          <dt className="text-xs text-muted-foreground">{m.asset_model_dimensions({}, o)}</dt>
          <dd dir="ltr">{stats.dimensions.map((n) => number.format(n)).join(' × ')}</dd>
        </div>
      </dl>
      {stats.gltfScene && !comparison && (
        <p id={basis} className="text-sm text-muted-foreground">
          {m.asset_model_scene_counts({}, o)}
        </p>
      )}
    </section>
  );
}

export default function ModelViewer({ file, locale, reference }: ModelProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const [error, setError] = useState<ModelError>();
  const [stats, setStats] = useState<Stats>();
  const [attempt, retry] = useState(0);
  const [settings, setSettings] = useState(defaults);
  const [time, setTime] = useState(0);
  const [captureError, setCaptureError] = useState(false);
  const help = useId();
  const jointHint = useId();
  const o = { locale: locale as never };

  useEffect(() => {
    const element = canvas.current!;
    const controller = new AbortController();
    let input: Model | undefined;
    function close() {
      viewer.current?.dispose();
      viewer.current = null;
      if (input) disposeModel(input.root);
      input = undefined;
    }
    function fail(reason: ModelError) {
      if (controller.signal.aborted) return;
      close();
      setError(reason);
    }
    async function open() {
      setError(undefined);
      setStats(undefined);
      setSettings(defaults);
      setCaptureError(false);
      setTime(0);
      try {
        const model = file ? await readModel(file, controller.signal) : lantern();
        if (controller.signal.aborted) {
          disposeModel(model.root);
          return;
        }
        input = model;
        const inspected = inspectModel(model);
        setStats(inspected.stats);
        try {
          viewer.current = createViewer(element, model, inspected, setTime, () => fail('graphics'));
        } catch {
          fail('graphics');
        }
      } catch (cause) {
        fail(cause instanceof ModelIssue ? cause.reason : 'invalid');
      }
    }
    void open();
    return () => {
      controller.abort();
      close();
    };
  }, [file, attempt]);

  useEffect(() => {
    viewer.current?.update(settings);
  }, [settings, stats]);

  async function capture() {
    const current = viewer.current;
    if (!current) return;
    setCaptureError(false);
    try {
      const image = await current.capture();
      if (current !== viewer.current) return;
      if (!image) throw new ModelIssue('graphics');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(image);
      link.download = 'rezics-model.png';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    } catch {
      if (current === viewer.current) setCaptureError(true);
    }
  }
  const issue = {
    graphics: m.asset_model_graphics({}, o),
    external: m.asset_model_external({}, o),
    encoding: m.asset_model_encoding({}, o),
    invalid: m.asset_model_invalid({}, o),
    limit: m.asset_model_limit({}, o),
  };
  const views = {
    home: m.asset_model_fit({}, o),
    front: m.asset_model_front({}, o),
    side: m.asset_model_side({}, o),
    top: m.asset_model_top({}, o),
  };
  const styles = {
    original: m.asset_model_original({}, o),
    clay: m.asset_model_clay({}, o),
    normal: m.asset_model_normal({}, o),
    wire: m.asset_model_wire({}, o),
  };
  const toggles = [
    ['spin', Rotate3D, m.asset_model_spin({}, o)],
    ['grid', Grid2X2, m.asset_model_grid({}, o)],
    ['light', SunMoon, m.asset_model_light({}, o)],
    ['skeleton', Bone, m.asset_model_skeleton({}, o)],
  ] as const;
  const set = (patch: Partial<Options>) => setSettings((old) => ({ ...old, ...patch }));
  const selected = stats?.clips[settings.clip];
  const ready = stats && !error;
  return (
    <section className="min-w-0 space-y-3" aria-label={m.asset_model_view({}, o)}>
      {!file && <p className="text-sm text-muted-foreground">{m.asset_model_demo({}, o)}</p>}
      <div className="relative min-w-0" hidden={!!error}>
        <canvas
          ref={canvas}
          key={attempt}
          tabIndex={ready ? 0 : -1}
          aria-label={m.asset_model_view({}, o)}
          aria-describedby={ready ? help : undefined}
          className="block h-[clamp(17rem,52svh,36rem)] w-full touch-none rounded-xl bg-muted outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
        />
        {!ready && (
          <p className="absolute inset-0 grid place-items-center text-sm" role="status">
            {m.asset_model_loading({}, o)}
          </p>
        )}
      </div>
      {error && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-muted p-4">
          <p role="alert" className="min-w-0 flex-1 basis-56 text-sm">
            {issue[error]}
          </p>
          <Button type="button" variant="outline" onClick={() => retry((n) => n + 1)}>
            {m.asset_model_retry({}, o)}
          </Button>
        </div>
      )}
      {ready && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {cameras.map((view) => (
                <Button
                  key={view}
                  type="button"
                  className="ui-control-sm"
                  size="sm"
                  variant={view === 'home' ? 'outline' : 'ghost'}
                  onClick={() => viewer.current?.fit(view)}
                >
                  {view === 'home' && <Focus aria-hidden />}
                  {views[view]}
                </Button>
              ))}
            </div>
            <Button className="ui-control-sm ms-auto" size="sm" variant="outline" type="button" onClick={capture}>
              <Camera aria-hidden />
              {m.asset_model_save({}, o)}
            </Button>
          </div>
          {captureError && (
            <p role="alert" className="text-sm text-destructive">
              {m.asset_model_capture_failed({}, o)}
            </p>
          )}
          {selected && (
            <div className="flex flex-wrap items-center gap-3 border-y py-3">
              <Button
                type="button"
                size="icon"
                variant="secondary"
                aria-label={settings.playing ? m.asset_model_pause({}, o) : m.asset_model_play({}, o)}
                onClick={() => set({ playing: !settings.playing })}
              >
                {settings.playing ? <Pause aria-hidden /> : <Play aria-hidden />}
              </Button>
              <ChoiceField
                className="max-w-52 flex-1 basis-28"
                aria-label={m.asset_model_clips({}, o)}
                aria-describedby={selected.joints ? jointHint : undefined}
                value={String(settings.clip)}
                onValueChange={(value) => set({ clip: Number(value) })}
                items={stats.clips.map(({ name }, i) => ({
                  value: String(i),
                  label: i + 1 + ' · ' + (name || m.asset_model_clip({}, o)),
                }))}
              />
              <ChoiceField
                className="w-fit"
                aria-label={m.asset_model_speed({}, o)}
                value={String(settings.speed)}
                onValueChange={(value) => set({ speed: Number(value) })}
                items={[0.25, 0.5, 1, 1.5, 2].map((n) => ({ value: String(n), label: n + '×' }))}
              />
              <div className="min-w-0 flex-1 basis-64">
                <LabeledSlider
                  label={m.asset_model_time({}, o)}
                  value={time}
                  max={selected.duration}
                  step={Math.min(selected.duration / 100, 0.01)}
                  text={time.toFixed(2) + ' / ' + selected.duration.toFixed(2) + ' s'}
                  change={(value) => {
                    set({ playing: false });
                    viewer.current?.seek(value);
                  }}
                />
              </div>
              {selected.joints && (
                <p id={jointHint} className="basis-full text-sm text-muted-foreground" aria-live="polite">
                  {jointMessages[selected.joints]({}, o)}
                </p>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {stats.meshes > 0 && (
              <ChoiceField<Options['surface']>
                className="w-fit"
                aria-label={m.asset_model_surface({}, o)}
                value={settings.surface}
                onValueChange={(surface) => set({ surface })}
                items={surfaces.map((value) => ({ value, label: styles[value] }))}
              />
            )}
            {toggles.map(([property, Icon, label]) =>
              property === 'skeleton' && !stats.bones ? null : (
                <Button
                  key={property}
                  size="sm"
                  type="button"
                  className="ui-control-sm"
                  aria-pressed={settings[property]}
                  variant={settings[property] ? 'secondary' : 'ghost'}
                  onClick={() => set({ [property]: !settings[property] })}
                >
                  <Icon aria-hidden />
                  {label}
                </Button>
              ),
            )}
            <div className="min-w-0 flex-1 basis-56">
              <LabeledSlider
                label={m.asset_model_exposure({}, o)}
                value={settings.exposure}
                text={settings.exposure + '%'}
                min={20}
                max={250}
                change={(exposure) => set({ exposure })}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground" id={help}>
            {m.asset_model_help({}, o)}
          </p>
        </>
      )}
      {stats && <Measurements stats={stats} locale={locale} file={file} reference={reference} />}
    </section>
  );
}
