export type StageReviewPreviewValue = Readonly<{
  editionId: string;
  publicationRevisionId: string;
  chapterTitle: string;
  bodyLanguage: string;
  fromOffset: number;
  throughOffset: number;
  opinion: string;
}>;

/** Receives the admitted projection for the selected Edition publication. */
export function StageReviewPreview({
  edition,
  preview,
}: {
  edition: Readonly<{ id: string; label: string; publicationRevisionId: string }>;
  preview: StageReviewPreviewValue | null;
}) {
  if (
    !preview ||
    preview.editionId !== edition.id ||
    preview.publicationRevisionId !== edition.publicationRevisionId
  ) {
    return null;
  }

  return (
    <section
      aria-label="Stage review"
      className="min-w-0 space-y-2 rounded-xl border bg-card p-4 text-sm text-card-foreground [overflow-wrap:anywhere]"
    >
      <h3 className="font-semibold">Stage review</h3>
      <p className="text-muted-foreground">
        <bdi>{edition.label}</bdi>
        {' · '}
        <bdi lang={preview.bodyLanguage}>{preview.chapterTitle}</bdi>
      </p>
      <p className="text-muted-foreground">
        Passage positions {preview.fromOffset}–{preview.throughOffset}
      </p>
      <p>{preview.opinion}</p>
    </section>
  );
}
