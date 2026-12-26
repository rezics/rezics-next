import { documentText } from '@rezics/document';
import { readChoice, readVariant } from '@rezics/narrata';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { m } from '../paraglide/messages.js';
import { manuscriptPlacementLink } from './book-toc';
import { sourceHash, sourceMarker, type StoryJump } from './narrata-source-address';
import { choiceCopy } from './narrata-choice-copy';
import { trialCopy } from './narrata-trial-copy';
import type { TrialBook, TrialFrame } from './narrata-trial-session';

export type TrialOrigin = { book: TrialBook; frame: Pick<TrialFrame, 'row' | 'document'>; address: StoryJump };

export function TrialSourceView({
  origin,
  bookHref,
  back,
}: {
  origin: TrialOrigin;
  bookHref?: string | undefined;
  back: () => void;
}) {
  const { book, frame, address } = origin;
  const { locale, outline } = book.binding;
  const { row, document } = frame;
  const copy = trialCopy(locale);
  const marker = sourceMarker(document, address);
  const blocks = document.doc.content ?? [];
  const index = marker ? blocks.findIndex((item) => item.attrs?.id === marker) : 0;
  const block = blocks[index];
  const previous = blocks[index - 1];
  const excerpt = (item: typeof block) =>
    item ? documentText({ ...document, doc: { type: 'doc', content: [item] } }) : '';
  const choice = block && readChoice(block);
  const variant = block && readVariant(block);
  const link =
    bookHref && 'documentId' in row.target && row.occurrenceId !== book.local.occurrenceId
      ? manuscriptPlacementLink(bookHref, row.occurrenceId, outline.revision).href +
        sourceHash({ ...address, ...(row.language && { language: row.language }) })
      : null;
  return (
    <div className="grid gap-4 wrap-anywhere">
      <h2 className="text-xl font-semibold">
        {row.title}
        {row.language && ' · ' + row.language}
      </h2>
      {previous && <p className="whitespace-pre-line">{excerpt(previous)}</p>}
      {choice ? (
        <ol className="grid gap-2">
          {choice.options.map(({ id, label, outcome }) => (
            <li
              className={id === address.optionId ? 'border-s-2 border-foreground ps-3 font-semibold' : 'ps-3'}
              key={id}
            >
              {label}
              <p className="text-sm font-normal text-muted-foreground">
                {choiceCopy[locale][outcome.kind]}
                {'occurrenceId' in outcome && ' · ' + book.title(outcome.occurrenceId)}
              </p>
            </li>
          ))}
        </ol>
      ) : (
        <>
          <p>{excerpt(block)}</p>
          {variant?.alternatives.map((item) => (
            <p
              key={item.id}
              className={
                item.id === address.alternativeId ? 'border-s-2 border-foreground ps-3 font-semibold' : undefined
              }
            >
              {item.text}
            </p>
          ))}
        </>
      )}
      <NativeDisclosure label={copy.coordinates}>
        <pre className="text-xs whitespace-pre-wrap">
          {JSON.stringify({ ...address, language: row.language, revision: row.target.revisionId }, null, 2)}
        </pre>
      </NativeDisclosure>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" className="ui-control" onClick={back}>
          {m.atlas_reader_back({}, { locale })}
        </Button>
        {link && (
          <a className="studio-skip" href={link} target="_blank" rel="noopener">
            {copy.edit}
          </a>
        )}
      </div>
    </div>
  );
}
