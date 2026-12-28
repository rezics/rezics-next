import { pickText } from '@rezics/composition';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { progressView } from './progress-label';
import type { LibraryProgressMode } from '@rezics/definitions';
import type { Release } from '../../../subject/definitions.ts';
import {
  libraryChoices,
  libraryUnitLabel,
  libraryUnitPresentation,
  type LibraryUnitPresentation,
} from '../../profiles.ts';
import { libraryProfile } from '../../released-profile.ts';

export type ProgressPair = { mode: LibraryProgressMode; unit: string };

// Several kinds of work can share the same progress rules. Offer each profile only once.
export function progressProfileChoices(release: Release, locale: string) {
  const groups = new Map<string, Set<string>>();
  for (const [type, definition] of Object.entries(release.types)) {
    const id = definition.library?.profileId;
    if (!id || !libraryProfile(release, type)?.progress) continue;
    const label = definition.labels && pickText(definition.labels, locale).text;
    if (!label) continue;
    const names = groups.get(id) ?? new Set<string>();
    names.add(label);
    groups.set(id, names);
  }
  const list = new Intl.ListFormat(locale);
  const choices = Array.from(groups, ([value, names]) => ({ value, label: list.format([...names].sort()) }));
  const peers = identityPeers(
    choices,
    (option) => option.value,
    (option) => [option.label],
  );
  return choices.map(({ value, label }) => ({
    value,
    label: peers.has(value) ? label + ' · ' + shortenIdentifier(value, peers.get(value)) : label,
  }));
}

export function progressChoicesForType(release: Release, type: string, locale: string) {
  const choices = libraryChoices(release, type)?.progress.filter((choice) => choice.units.length > 0);
  if (!choices?.length) return undefined;
  return choices.map(({ mode, units }) => ({
    mode,
    units: units.map((unit) => {
      const presentation = libraryUnitPresentation(release, type, mode, unit.id, locale);
      return {
        id: unit.id,
        label: presentation?.label?.text ?? '',
        ...(presentation?.dimension ? { dimension: presentation.dimension } : {}),
      };
    }),
  }));
}

export function progressInputRules(release: Release, type: string, mode: LibraryProgressMode, unit: string) {
  const pair = libraryChoices(release, type)
    ?.progress.find((choice) => choice.mode === mode)
    ?.units.find((item) => item.id === unit);
  if (!pair) return undefined;
  return {
    ...(pair.minimum === undefined ? {} : { min: pair.minimum }),
    ...(pair.maximum === undefined ? {} : { max: pair.maximum }),
    step: pair.precision === undefined ? 'any' : String(10 ** -pair.precision),
    total: pair.totalPolicy ?? 'optional',
  };
}

export function progressPairLabel(
  release: Release,
  type: string,
  mode: LibraryProgressMode,
  unit: string,
  locale: string,
) {
  return libraryUnitLabel(release, type, mode, unit, locale)?.text;
}

export function progressDisplay(
  release: Release,
  type: string,
  progress: { mode: LibraryProgressMode; unit: string; amount: string | null; total: string | null },
  locale: string,
) {
  return progressView(
    {
      ...progress,
      ...progressSessionProfile(release, type, progress.mode, progress.unit, locale),
      locator: null,
      position: progress.mode === 'cursor_position' ? progress.amount : null,
      completedUnitCount: Number(progress.amount ?? 0),
    },
    locale,
  )!;
}

export function progressFormChoices(release: Release, type: string, locale: string) {
  return progressChoicesForType(release, type, locale)?.map((choice) => ({
    ...choice,
    units: choice.units.map((unit) => ({ ...unit, ...progressInputRules(release, type, choice.mode, unit.id) })),
  }));
}
export type ProgressChoices = ReturnType<typeof progressFormChoices>;
export type ProgressInputRules =
  | (Omit<NonNullable<ReturnType<typeof progressInputRules>>, 'min' | 'max'> & {
      min?: string | undefined;
      max?: string | undefined;
    })
  | undefined;

/** Resolve the presentation and input rules for this exact pair. */
export function progressSessionProfile(
  release: Release,
  type: string,
  mode: LibraryProgressMode,
  unit: string,
  locale: string,
) {
  const unitPresentation = libraryUnitPresentation(release, type, mode, unit, locale);
  const inputRules = progressInputRules(release, type, mode, unit);
  return {
    ...progressUnitFields(unitPresentation),
    ...(inputRules === undefined ? {} : { inputRules }),
  };
}

export function progressUnitFields(unitPresentation: LibraryUnitPresentation | undefined) {
  return {
    ...(unitPresentation?.label === undefined ? {} : { unitLabel: unitPresentation.label.text }),
    ...(unitPresentation?.labelLanguage === undefined ? {} : { unitLabelLanguage: unitPresentation.labelLanguage }),
    ...(unitPresentation?.countForms === undefined ? {} : { unitCountForms: unitPresentation.countForms }),
    ...(unitPresentation?.dimension === undefined ? {} : { dimension: unitPresentation.dimension }),
  };
}
