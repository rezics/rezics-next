import { Cover, type CoverRatio, type CoverSubject, type CoverSummary } from '@rezics/ui/cover';
import { SpoilerBlur as SharedSpoilerBlur, type SpoilerBlurProps } from '@rezics/ui/spoiler-blur';
import { Badge } from '@rezics/ui/shadcn/badge';
import { m } from '../../paraglide/messages.js';
import { coverSrc } from '../../media/cover-src';
import { foreignLanguageName } from '../../subject/language';

export const SPOILER_PROPERTY = 'rezics:spoilerLevel';

/** The strings the value views need; the page supplies them in the reader's language. */
export type ValueLabels = {
  spoilerShow: string;
  spoilerHide?: string;
  documentSpoiler: string;
  cover: { withheld: string; reveal: string; credit: string; via: string };
};

/** Text in a language other than the reader's carries a quiet tag naming that language in the reader's words. */
export function LanguageTag({ lang, locale }: { lang: string | null | undefined; locale: string }) {
  const name = foreignLanguageName(lang, locale);
  if (name === undefined) return null;
  return (
    <Badge variant="outline" className="font-normal text-muted-foreground">
      {name}
    </Badge>
  );
}

/** Use the reader's localized action when a page supplies only its reveal label. */
export function SpoilerBlur({
  hideLabel,
  ...props
}: Omit<SpoilerBlurProps, 'hideLabel'> & { hideLabel?: string | undefined }) {
  return <SharedSpoilerBlur {...props} hideLabel={hideLabel ?? m.subject_spoiler_hide()} />;
}

/** A media value is an image, drawn through `Cover`; without a summary for it the frame shows its placeholder. */
export function MediaValue({
  subject,
  cover,
  ratio,
  suitability,
  labels,
}: {
  subject: CoverSubject;
  cover: CoverSummary | null;
  ratio?: CoverRatio;
  suitability: 'blur' | 'show';
  labels: ValueLabels['cover'];
}) {
  return (
    <Cover
      subject={subject}
      cover={cover}
      size="md"
      src={coverSrc}
      suitability={suitability}
      labels={labels}
      {...(ratio ? { ratio } : {})}
    />
  );
}
