import { InlineSpoilerBlur, type InlineSpoilerBlurProps } from '@rezics/ui/inline-spoiler-blur';

type DocumentSpoilerProps = Pick<
  InlineSpoilerBlurProps,
  'children' | 'preview' | 'initialRevealed' | 'allowRehide' | 'restoreFocus'
> & {
  label?: string;
  hideLabel?: string;
  onReveal?: () => void;
  onHide?: () => void;
};

/** Preserve the document's selection, search and print boundaries around each inline disclosure. */
export function DocumentSpoiler({
  label = 'Reveal spoiler',
  hideLabel = 'Hide spoiler',
  onReveal,
  onHide,
  ...props
}: DocumentSpoilerProps) {
  return (
    <InlineSpoilerBlur
      {...props}
      label={label}
      hideLabel={hideLabel}
      concealedClassName="document-spoiler"
      revealedClassName="document-spoiler-revealed"
      onRevealedChange={(revealed) => (revealed ? onReveal?.() : onHide?.())}
    />
  );
}
