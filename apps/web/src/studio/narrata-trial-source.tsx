import { documentText } from '@rezics/document';
import { readChoice, readVariant, type TrialAddress } from '@rezics/narrata';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { manuscriptPlacementLink } from './book-toc';
import { choiceCopy } from './narrata-choice-copy';
import { trialCopy } from './narrata-trial-copy';
import { markerFor, type TrialBook, type TrialFrame } from './narrata-trial-session';

export type TrialOrigin = { book: TrialBook; frame: TrialFrame; address: TrialAddress };

export function sourceHash(address: TrialAddress) {
  const hash = new URLSearchParams({ occurrence: address.occurrenceId });
  if (address.choicePointId) hash.set('decision', address.choicePointId);
  if (address.optionId) hash.set('option', address.optionId);
  if (address.variantId) hash.set('variant', address.variantId);
  if (address.markerId) hash.set('block', address.markerId);
  return '#' + hash;
}

export function focusStoryBlock(editor: HTMLElement, marker: string, optionId?: string) {
  const block = editor.querySelector<HTMLElement>('[data-block-id="' + CSS.escape(marker) + '"]');
  if (!block) return false;
  const trigger = block.querySelector<HTMLButtonElement>('[data-choice-edit], [data-variant-edit]');
  block.scrollIntoView({ block: 'center' });
  if (trigger) {
    trigger.focus({ preventScroll: true });
    trigger.click();
    if (optionId) {
      const label = '[id$="' + CSS.escape(optionId) + '"]';
      const focus = () => {
        const field = editor.ownerDocument.querySelector<HTMLElement>('[role="dialog"] ' + label);
        if (!field) return false;
        field.focus({ preventScroll: true });
        field.scrollIntoView({ block: 'center' });
        return true;
      };
      requestAnimationFrame(() => {
        if (!focus()) requestAnimationFrame(focus);
      });
    }
  } else {
    block.tabIndex = -1;
    block.focus({ preventScroll: true });
  }
  return true;
}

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
  const { row, chapter, document } = frame;
  const copy = trialCopy(locale);
  const marker = markerFor(chapter, address);
  const index = marker ? chapter.blocks.findIndex((item) => item.attrs?.id === marker) : 0;
  const block = chapter.blocks[index];
  const previous = chapter.blocks[index - 1];
  const excerpt = (item: typeof block) =>
    item ? documentText({ ...document, doc: { type: 'doc', content: [item] } }) : '';
  const choice = block && readChoice(block);
  const variant = block && readVariant(block);
  const link =
    bookHref && 'documentId' in row.target && row.occurrenceId !== book.local.occurrenceId
      ? manuscriptPlacementLink(bookHref, row.occurrenceId, outline.revision).href + sourceHash(address)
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
            <p key={item.id}>{item.text}</p>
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
          {copy.back}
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
