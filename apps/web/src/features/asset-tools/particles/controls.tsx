import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Slider } from '@rezics/ui/shadcn/slider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { memo, useId, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { bounds, choices, colors, validNumber, type Parameter, type Profile } from './profile';

type Props = { locale: string; profile: Profile; change: (patch: Partial<Profile>) => void };

export function Picker<K extends string>({
  value,
  options,
  labels,
  change,
  label,
  compact = false,
}: {
  value: K;
  options: readonly K[];
  labels: Record<K, string>;
  change: (next: K) => void;
  label: string;
  compact?: boolean;
}) {
  const id = useId();
  const items = options.map((key) => ({ value: key, label: labels[key] }));
  return (
    <Field className={compact ? 'w-fit gap-1' : 'min-w-0 gap-1'}>
      <FieldLabel htmlFor={id} className={compact ? 'sr-only' : 'text-sm'}>
        {label}
      </FieldLabel>
      <Select<K>
        value={value}
        items={items}
        onValueChange={(v) => {
          if (v !== null) change(v);
        }}
      >
        <SelectTrigger id={id} className={compact ? 'min-w-20' : 'w-full'}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}

function Numeric({
  name,
  label,
  value,
  locale,
  change,
}: Pick<Props, 'change' | 'locale'> & {
  name: Parameter;
  label: string;
  value: number;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | undefined>();
  const [min, max, step] = bounds[name];
  const update = (n: number) => {
    if (validNumber(name, n) && n !== value) change({ [name]: n });
  };
  return (
    <Field className="min-w-0 gap-0.5">
      <FieldLabel id={id} htmlFor={id + '-value'} className="text-sm">
        {label}
      </FieldLabel>
      <div className="flex min-w-0 items-center gap-3">
        <Slider
          className="min-w-12 flex-1 py-2"
          min={min}
          max={max}
          step={step}
          value={[value]}
          locale={locale}
          aria-labelledby={id}
          thumbProps={{ 'aria-labelledby': id }}
          onValueChange={(v) => {
            setDraft(undefined);
            update(Array.isArray(v) ? v[0]! : v);
          }}
        />
        <Input
          id={id + '-value'}
          type="number"
          min={min}
          max={max}
          step={name === 'seed' || name === 'maxParticles' ? 1 : 'any'}
          value={draft ?? value}
          aria-invalid={draft !== undefined && (!draft || !validNumber(name, Number(draft)))}
          className="h-8 w-24 shrink-0 px-2 text-end tabular-nums"
          onChange={(event) => {
            setDraft(event.currentTarget.value);
            update(event.currentTarget.valueAsNumber);
          }}
          onBlur={() => setDraft(undefined)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
        />
      </div>
    </Field>
  );
}

export const Controls = memo(function Controls({ locale, profile, change }: Props) {
  const o = { locale: locale as never };
  const label = {
    emissionRate: m.asset_particle_emission_rate({}, o),
    particleLifetime: m.asset_particle_particle_lifetime({}, o) + ' (s)',
    maxParticles: m.asset_particle_max_particles({}, o),
    seed: m.asset_particle_seed({}, o),
    radius: m.asset_particle_radius({}, o) + ' (px)',
    x: 'X (%)',
    y: 'Y (%)',
    speed: m.asset_particle_speed({}, o) + ' (px/s)',
    direction: m.asset_particle_direction({}, o) + ' (°)',
    spread: m.asset_particle_spread({}, o) + ' (°)',
    gravity: m.asset_particle_gravity({}, o) + ' (px/s²)',
    wind: m.asset_particle_wind({}, o) + ' (px/s²)',
    drag: m.asset_particle_drag({}, o) + ' (s⁻¹)',
    curl: m.asset_particle_curl({}, o) + ' (rad/s)',
    turbulence: m.asset_particle_turbulence({}, o) + ' (px/s²)',
    size: m.asset_particle_size({}, o) + ' (px)',
    endScale: m.asset_particle_end_scale({}, o) + ' (×)',
    opacity: m.asset_particle_opacity({}, o),
    startColor: m.asset_particle_start_color({}, o),
    endColor: m.asset_particle_end_color({}, o),
    background: m.asset_particle_background({}, o),
    emitter: m.asset_particle_emitter({}, o),
    motion: m.asset_particle_motion({}, o),
    style: m.asset_particle_style({}, o),
  };
  const shapeLabels = {
    glow: m.asset_particle_glow({}, o),
    mist: m.asset_particle_mist({}, o),
    comet: m.asset_particle_comet({}, o),
    star: m.asset_particle_star({}, o),
    petal: m.asset_particle_petal({}, o),
  };
  const numbers = (...fields: Parameter[]) =>
    fields.map((name) => (
      <Numeric key={name} name={name} label={label[name]} value={profile[name]} locale={locale} change={change} />
    ));
  const grid = 'mt-2 grid gap-x-4 gap-y-2 @md:grid-cols-2';
  const id = useId();

  return (
    <Tabs defaultValue="emitter" className="@container min-w-0">
      <TabsList aria-label={m.asset_particle_editor({}, o)} variant="line" className="h-auto w-full flex-wrap">
        {(['emitter', 'motion', 'style'] as const).map((key) => (
          <TabsTrigger key={key} className="min-h-10 whitespace-normal" value={key}>
            {label[key]}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="emitter" className={grid}>
        <Picker
          label={label.emitter}
          value={profile.emitter}
          options={choices.emitter}
          labels={{
            point: m.asset_particle_point({}, o),
            disc: m.asset_particle_disc({}, o),
            ring: m.asset_particle_ring({}, o),
            line: m.asset_particle_line({}, o),
          }}
          change={(emitter) => change({ emitter })}
        />
        {numbers('emissionRate', 'particleLifetime', 'maxParticles', 'x', 'y')}
        {profile.emitter !== 'point' && numbers('radius')}
        {numbers('seed')}
      </TabsContent>
      <TabsContent value="motion" className={grid}>
        {numbers('speed', 'direction', 'spread', 'gravity', 'wind', 'drag', 'curl', 'turbulence')}
      </TabsContent>
      <TabsContent value="style" className={grid}>
        <Picker
          label={m.asset_particle_shape({}, o)}
          value={profile.shape}
          options={choices.shape}
          labels={shapeLabels}
          change={(shape) => change({ shape })}
        />
        <Picker
          label={m.asset_particle_blend({}, o)}
          value={profile.blend}
          options={choices.blend}
          labels={{ normal: m.asset_particle_normal({}, o), add: m.asset_particle_add({}, o) }}
          change={(blend) => change({ blend })}
        />
        {numbers('size', 'endScale', 'opacity')}
        <div className="flex flex-wrap gap-3 @md:col-span-2">
          {colors.map((key) => (
            <Field key={key} className="min-w-16 flex-1 gap-1">
              <FieldLabel htmlFor={id + key}>{label[key]}</FieldLabel>
              <Input
                type="color"
                className="h-10 w-full cursor-pointer rounded-lg p-1"
                id={id + key}
                value={profile[key]}
                onChange={(e) => change({ [key]: e.currentTarget.value })}
              />
              <code className="text-xs text-muted-foreground">{profile[key]}</code>
            </Field>
          ))}
        </div>
      </TabsContent>
    </Tabs>
  );
});
