import { sceneGroups, sceneVocabulary, sceneConceptIds, type SubjectPlan } from '@rezics/operations/subject-choice';
import { MUSIC_LICENSES } from '@rezics/operations/music';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { X } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';

function label(labels: { en: string }) {
  return (labels as Record<string, string>)[getLocale()] ?? labels.en;
}

export function Tags({
  title,
  codes,
  change,
  exclude = [],
  strict = false,
}: {
  title: string;
  codes: string[];
  change: (v: string[]) => void;
  exclude?: string[];
  strict?: boolean;
}) {
  const items = sceneVocabulary.filter(
    (t) => !codes.includes(t.code) && !exclude.includes(t.code) && (!strict || sceneConceptIds[t.code]),
  );
  if (!items.length && !codes.length) return null;
  return (
    <div className="grid min-w-0 content-start gap-2">
      {!items.length ? (
        <p className="text-sm font-medium">{title}</p>
      ) : (
        <ChoiceField
          label={title}
          value=""
          disabled={codes.length >= 8 || !items.length}
          items={[
            { value: '', label: m.correction_add() },
            ...items.map((t) => ({ value: t.code, label: label(sceneGroups[t.group]) + ' · ' + label(t.labels) })),
          ]}
          onValueChange={(code) => {
            if (code) change([...codes, code]);
          }}
        />
      )}
      {codes.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {codes.map((code) => {
            const tag = sceneVocabulary.find((t) => t.code === code);
            const name = tag ? label(tag.labels) : code;
            return (
              <Button
                type="button"
                key={code}
                variant="secondary"
                size="sm"
                aria-label={m.condition_remove() + ' · ' + name}
                onClick={() => change(codes.filter((c) => c !== code))}
              >
                {name}
                <X />
              </Button>
            );
          })}
        </div>
      )}
      {strict && codes.some((c) => !sceneConceptIds[c]) && (
        <p className="text-xs text-muted-foreground">{m.open_music_unbound()}</p>
      )}
    </div>
  );
}

export function License({
  value,
  change,
  required = false,
}: {
  value: SubjectPlan['license'];
  change: (value: SubjectPlan['license']) => void;
  required?: boolean;
}) {
  return (
    <ChoiceField
      label={m.open_music_license()}
      value={value ?? ''}
      items={[
        { value: '', label: required ? m.package_project_required() : m.library_copy_filter_any() },
        ...Object.keys(MUSIC_LICENSES).map((value) => ({ value, label: value })),
      ]}
      onValueChange={(key) => change((key as SubjectPlan['license']) || null)}
    />
  );
}

export function PlaybackFields({
  plan,
  patch,
  upload = false,
}: {
  plan: SubjectPlan;
  patch: (change: Partial<SubjectPlan>) => void;
  upload?: boolean;
}) {
  return (
    <div className="grid min-w-0 grid-cols-2 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
      <ChoiceField
        label={m.asset_media_loop()}
        value={plan.loop === null ? '' : plan.loop ? 'loop' : 'once'}
        items={[
          { value: '', label: upload ? m.rfm_optional() : m.library_copy_filter_any() },
          { value: 'loop', label: m.asset_media_loop() },
          { value: 'once', label: m.open_music_once() },
        ]}
        onValueChange={(key) => patch({ loop: key ? key === 'loop' : null })}
      />
      {(upload ? (['minBpm'] as const) : (['minBpm', 'maxBpm'] as const)).map((key) => (
        <label className="grid gap-2 text-sm font-medium" key={key}>
          {upload ? 'BPM' : (key === 'minBpm' ? m.guide_minimum() : m.guide_maximum()) + ' BPM'}
          <Input
            type="number"
            min="0.001"
            max="1000"
            step="0.001"
            value={plan[key] ?? ''}
            onChange={(e) => patch({ [key]: e.target.value === '' ? null : e.target.valueAsNumber })}
          />
        </label>
      ))}
      {!upload && <License value={plan.license} change={(license) => patch({ license })} />}
    </div>
  );
}
