import type { CoverSummary } from '@rezics/ui/cover';

/**
 * `typeLabel` is the type's name in the reader's language, once the page's server function has set it. `types` is the
 * subject's type chain for its cover frame, and `cover` is the cover summary the kernel embedded, or null.
 */
export type LibrarySubject = {
  id: string;
  type: string;
  types: string[];
  label: LibraryTitleLabel;
  description?: { value: string; language: string };
  labelLanguage?: string;
  cover: CoverSummary | null;
  typeLabel?: string;
};
export type LibraryLabel = string | { value: string; language: string } | null;
export type LibraryTitleLabel = string | { value: string; language: string };

/** Preserve the kernel-selected language for subject summaries and collection/space targets. */
export function libraryLabel(label: LibraryLabel | undefined, fallback: string): LibraryTitleLabel {
  return typeof label === 'string' ? label : (label ?? fallback);
}

export type RawSubject = {
  id: string;
  type: string;
  types?: readonly string[];
  label: LibraryLabel;
  description?: { value: string; language: string } | null;
  cover?: unknown;
};

export function isAssetVersion(type: string) {
  return type === 'rezics:AssetVersion' || type === 'rezics:PackageRelease';
}

/** Maps an embedded subject, with the label the viewer sees or the id when there is none. */
export function subjectOf(subject: RawSubject | null | undefined): LibrarySubject | null {
  if (!subject) return null;
  return {
    id: subject.id,
    type: subject.type,
    types: subject.types?.length ? [...subject.types] : [subject.type],
    label: libraryLabel(subject.label, subject.id),
    ...((subject.type === 'bf:Instance' || subject.types?.includes('bf:Instance') || isAssetVersion(subject.type)) &&
    subject.description?.value.trim()
      ? { description: subject.description }
      : {}),
    ...(typeof subject.label === 'object' && subject.label !== null ? { labelLanguage: subject.label.language } : {}),
    cover: (subject.cover ?? null) as CoverSummary | null,
  };
}
