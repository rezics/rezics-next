import { readingDateText, timePresentation } from '../../subject/time-presentation';

/** Presentation only: the shared time reader remains the authority for precision and supported values. */
export function ReadingDate({ value, locale }: { value: unknown; locale: string }) {
  const presentation = timePresentation(value, locale);
  if (presentation.state !== 'supported' || !presentation.structuredDate) return <span>{presentation.text}</span>;
  return (
    <time dateTime={presentation.structuredDate} title={presentation.text}>
      {readingDateText(presentation, locale)}
    </time>
  );
}
