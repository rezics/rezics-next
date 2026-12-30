import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { ExternalLink } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { releasedCodeOptions } from './asset-codes';
import {
  canAddGenericFact,
  genericCreateFact,
  genericCreateStatementEntered,
  type GenericCreateDescriptor,
  type GenericCreateFact,
} from './generic-create-facts';
import { screenCreatePath } from './screen-create-location';
import { workRoles } from './work-roles';

export const videoFormProperty = 'rezics:videoForm';

/** The initial choice edits the same statement as the citations, review and Wiki correction. */
export function videoFormChoice(descriptor: GenericCreateDescriptor | undefined, facts: GenericCreateFact[]) {
  if (descriptor?.id !== 'rezics:VideoWork' || !descriptor.definition.properties.includes(videoFormProperty)) return;
  const definition = descriptor.propertyDefinitions[videoFormProperty];
  if (!definition || definition.datatype !== 'string' || definition.multivalued || !('pattern' in definition.value))
    return;
  const options = releasedCodeOptions(definition.value.pattern);
  if (options.length !== 2 || !options.includes('video') || !options.includes('standalone')) return;
  const fact = facts.find((item) => item.property === videoFormProperty);
  const value = fact?.statement.value;
  const selected = !value ? 'video' : value.type === 'value' ? value.content : undefined;
  if (selected !== 'video' && selected !== 'standalone') return;
  return { descriptor, definition, fact, selected };
}

export function VideoFormChoice({
  choice,
  details,
  locale,
  canEdit,
  onChange,
  facts,
}: {
  details: ReactNode;
  choice: NonNullable<ReturnType<typeof videoFormChoice>>;
  locale: string;
  canEdit: () => boolean;
  onChange: (update: (facts: GenericCreateFact[]) => GenericCreateFact[]) => void;
  facts: GenericCreateFact[];
}) {
  const id = useId();
  const { descriptor, definition, fact, selected } = choice;
  const o = { locale: locale as never };
  const available = !!fact || canAddGenericFact(facts, definition);
  const alternatives = [
    ['schema:Movie', m.rw_catalogue_video_film({}, o)],
    ['schema:TVSeries', m.rw_catalogue_video_programme({}, o)],
    ['schema:TVSeason', m.screen_episode_reader_season({}, o)],
    ['schema:Episode', m.rw_catalogue_video_episode({}, o)],
  ] as const;

  function select(content: unknown) {
    if (!canEdit() || !available || content === selected || (content !== 'video' && content !== 'standalone')) return;
    const source = fact ?? genericCreateFact(descriptor, videoFormProperty);
    if (!source) return;
    const statement = { ...source.statement, value: { type: 'value' as const, content } };
    // Returning to the default should leave a clean draft unless the user supplied evidence.
    const omit =
      content === 'video' && !genericCreateStatementEntered({ ...statement, value: { type: 'value', content: '' } });
    onChange((current) => {
      if (current.find((item) => item.property === videoFormProperty) !== fact) return current;
      if (omit) return current.filter((item) => item !== fact);
      const next = { ...source, statement };
      return fact ? current.map((item) => (item === fact ? next : item)) : [...current, next];
    });
  }

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <p id="create-type-help" className="text-sm font-medium">
          {m.rw_catalogue_video_kind({}, o)}
        </p>
        {details}
      </div>
      <RadioGroup
        id="create-video-form"
        aria-labelledby="create-type-help"
        value={selected}
        onValueChange={select}
        disabled={!canEdit() || !available}
        className="gap-2 sm:grid-cols-2"
      >
        {workRoles(videoFormProperty, locale)?.map(({ value, label }) => (
          <label
            key={value}
            className="flex min-w-0 cursor-pointer items-start gap-3 rounded-xl border p-3 has-[[data-checked]]:border-primary has-[[data-checked]]:bg-muted/40 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
          >
            <RadioGroupItem value={value} className="mt-0.5" aria-label={label} aria-describedby={id + value} />
            <span className="min-w-0 wrap-anywhere">
              <span className="block font-semibold">{label}</span>
              <span id={id + value} className="block text-sm text-muted-foreground">
                {value === 'video'
                  ? m.rw_catalogue_video_regular_help({}, o)
                  : m.rw_catalogue_video_standalone_help({}, o)}
              </span>
            </span>
          </label>
        ))}
      </RadioGroup>
      <nav aria-label={m.rw_catalogue_screen({}, o)} className="flex min-w-0 flex-wrap gap-x-4 text-sm">
        {alternatives.map(([type, label]) => (
          <a
            key={type}
            className="inline-flex min-h-11 min-w-11 max-w-full items-center gap-1 underline underline-offset-4"
            href={`/${locale}${screenCreatePath(type)}`}
            target="_blank"
            rel="noopener noreferrer"
            title={m.guide_new_tab({}, o)}
          >
            {label}
            <ExternalLink className="size-3.5 shrink-0" aria-hidden />
          </a>
        ))}
      </nav>
    </div>
  );
}
