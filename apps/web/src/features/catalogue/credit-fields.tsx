import { entityPickerDistinctions, entityPickerDistinction, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { canSearchAll, mapPicker } from '../../search/picker-suggestions';
import { ResourceIdentifier } from '../../resource-identifier';
import { creditField } from './role-options';
export { roleFirst } from './role-options';

/** Use beside a linked Subject label in a review only when the choice was ambiguous. */
export function TargetDistinction({ target, locale }: { target: EntityPickerSubject | undefined; locale: string }) {
  const distinction = entityPickerDistinction(target);
  if (!target || !distinction) return null;
  return (
    <span className="inline-flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
      {[target.typeLabel, target.year].filter((value) => value !== '' && value != null).join(' · ')}
      {distinction.preview && <ResourceIdentifier value={target.id} preview={distinction.preview} locale={locale} />}
    </span>
  );
}

export function AddArtist({ href, locale }: { href: string; locale: string }) {
  const o = { locale: locale as never };
  return (
    <a
      className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
      href={href + '/relation-edit?property=schema%3Acontributor'}
      target="_blank"
      rel="noopener noreferrer"
    >
      {m.relation_credit_add_artist({}, o)}
      <span className="sr-only"> · {m.guide_new_tab({}, o)}</span>
    </a>
  );
}

export type ScopedTargetSearch = {
  (text: string, signal: AbortSignal, targets?: readonly string[]): Promise<readonly EntityPickerSubject[]>;
  page?: (
    text: string,
    signal: AbortSignal,
    cursor?: string,
    targets?: readonly string[],
  ) => Promise<{ items: readonly EntityPickerSubject[]; next: string | null }>;
};

export function scopedChoices(search: ScopedTargetSearch, targets: readonly string[] | undefined) {
  const load = search.page;
  const suggest = (text: string, signal: AbortSignal) => search(text, signal, targets);
  if (!load) return suggest;
  return Object.assign(suggest, {
    canSearchAll,
    page: (text: string, signal: AbortSignal, cursor?: string) => load(text, signal, cursor, targets),
  });
}

export function distinguishTargets(items: readonly EntityPickerSubject[]): EntityPickerSubject[] {
  const distinctions = entityPickerDistinctions(items);
  return items.map((item) => {
    const distinction = distinctions.get(item.id);
    return distinction ? { ...item, distinction } : item;
  });
}

export function targetChoices(search: ScopedTargetSearch, targets: readonly string[]) {
  if (!targets.length) return async () => [];
  return mapPicker(scopedChoices(search, targets), (items) =>
    distinguishTargets(items.filter((item) => item.types.some((type) => targets.includes(type)))),
  );
}

export function creditLabel(property: string, locale: string) {
  const o = { locale: locale as never };
  const label = creditField(property);
  if (label === 'subject_credit_role') return m.subject_credit_role({}, o);
  if (label === 'subject_credit_named') return m.subject_credit_named({}, o);
}
