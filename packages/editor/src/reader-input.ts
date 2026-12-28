import type { DocumentSnapshot } from '@rezics/document/snapshot';

export type DocumentMentions = Readonly<Record<string, { handle: string }>>;

/** Authored occurrence facts, independent of permission to resolve the referenced media. */
export type DocumentImageOccurrence = Readonly<{
  id: string;
  src: string;
  /** Alias retained for existing reader callbacks. */
  mediaId: string;
  alt: string;
  /** Only an explicitly empty alternative marks an authored decoration. */
  decorative?: true;
  title: string | null;
  width: number | null;
  height: number | null;
  conceal: boolean;
}>;

/** Return null when no presentation is admitted. An editor can still show an accepted local preview for the visit. */
export type DocumentImageRenderer<Output> = (image: DocumentImageOccurrence) => Output;

/** The host supplies an admitted snapshot and chooses the output type for rendered images. */
export type DocumentReadingInput<Output> = {
  document: DocumentSnapshot;
  mentions?: DocumentMentions;
  /** A reader without current native derivative summaries must render explicit unavailability, never guess a URL. */
  renderImage?: DocumentImageRenderer<Output>;
};
