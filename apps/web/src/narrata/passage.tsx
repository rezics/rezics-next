import type { DocumentSnapshot } from '@rezics/document';
import type { Passage, ChoiceOption } from '@rezics/narrata';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ArrowRight, CornerUpLeft, LockKeyhole } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import type { AtlasChoiceSource } from '../atlas/disclosure';
import { renderBookAtlas } from '../books/reader/atlas';
import { DocumentBody } from '../document-body';
import type { Locale } from '../paraglide/runtime';
import '../threads/post-reading.css';
import { StoryAtlasDisclosure } from './atlas-choices';
import { narrataReaderCopy } from './reader-copy';

export type GamebookPassageProps = {
  document: DocumentSnapshot;
  locale: Locale;
  language: string | null;
  passage: Passage;
  selection: ChoiceOption[] | null;
  disabled: boolean;
  disclosure?: AtlasChoiceSource | undefined;
  visitKey: string;
  onChoose: (selected: string[]) => void;
  showReturnHint?: boolean;
};
type DecisionProps = Pick<GamebookPassageProps, 'locale' | 'passage' | 'disabled' | 'onChoose' | 'showReturnHint'> & {
  previous?: readonly string[] | undefined;
};

export function GamebookDecision({ locale, passage, disabled, onChoose, showReturnHint, previous }: DecisionProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const id = useId();
  const copy = narrataReaderCopy(locale);
  const { options, min, max, status } = passage;
  const many = max > 1;
  if (status === 'return')
    return (
      <Button
        className="ui-control h-auto w-fit whitespace-normal"
        type="button"
        disabled={disabled}
        onClick={() => onChoose([])}
      >
        <CornerUpLeft aria-hidden />
        {copy.detour}
      </Button>
    );
  if (status === 'finished')
    return (
      <div className="grid gap-1 border-s-2 border-teal-700 ps-4 dark:border-teal-300">
        <h2 className="font-semibold">{copy.ending}</h2>
        {showReturnHint && <p className="text-sm text-muted-foreground">{copy.keep}</p>}
      </div>
    );
  const choiceStyle = cn(
    buttonVariants({ variant: 'outline' }),
    'ui-control flex h-auto w-full min-w-0 justify-start gap-3 rounded-lg px-4 py-3 text-start text-base leading-relaxed font-normal whitespace-normal hover:bg-muted',
  );
  return (
    <fieldset className="grid min-w-0 grid-cols-1 gap-2.5" disabled={disabled || status === 'blocked'}>
      <legend className="mb-3 flex w-full flex-wrap items-center justify-between gap-2 text-sm font-medium">
        {copy.choose}
        {many && (
          <span className="text-sm font-normal text-muted-foreground" aria-live="polite">
            {copy.multiple} {min === max ? min : min + '–' + max} · {selected.length}/{max}
          </span>
        )}
      </legend>
      {options.map((option, index) => {
        const reason = option.disabled ? option.disabledReason : undefined;
        const prior = !option.disabled && previous?.includes(option.id);
        const descriptionId = id + '-' + index;
        const labelId = prior ? descriptionId + '-label' : undefined;
        const label = (
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
            <bdi id={labelId} className="min-w-0 wrap-anywhere">
              {option.label}
            </bdi>
            {prior && (
              <span id={descriptionId} className="ms-auto text-xs text-muted-foreground">
                {copy.priorAnswer}
              </span>
            )}
          </span>
        );
        const checked = selected.includes(option.id);
        return (
          <div key={option.id} className="grid min-w-0 grid-cols-1 gap-1">
            {many ? (
              <label
                className={cn(
                  choiceStyle,
                  'cursor-pointer has-checked:border-teal-700 has-checked:bg-teal-50 has-disabled:cursor-default has-disabled:opacity-60 dark:has-checked:border-teal-300 dark:has-checked:bg-teal-950',
                )}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  aria-labelledby={labelId}
                  aria-describedby={reason || prior ? descriptionId : undefined}
                  disabled={option.disabled || (!checked && selected.length >= max)}
                  className="size-4 shrink-0 accent-teal-700"
                  onChange={(e) =>
                    setSelected(e.target.checked ? [...selected, option.id] : selected.filter((x) => x !== option.id))
                  }
                />
                {label}
              </label>
            ) : (
              <button
                type="button"
                className={choiceStyle}
                disabled={option.disabled}
                aria-labelledby={labelId}
                aria-describedby={reason || prior ? descriptionId : undefined}
                onClick={() => onChoose([option.id])}
              >
                {label}
                {option.disabled ? (
                  <LockKeyhole aria-hidden className="text-muted-foreground" />
                ) : (
                  <ArrowRight aria-hidden className="text-muted-foreground rtl:rotate-180" />
                )}
              </button>
            )}
            {reason && (
              <p id={descriptionId} className="px-4 text-sm leading-relaxed wrap-anywhere text-muted-foreground">
                {reason}
              </p>
            )}
          </div>
        );
      })}
      {status === 'blocked' ? (
        <p role="status" className="text-sm text-muted-foreground">
          {copy.blocked}
        </p>
      ) : (
        many && (
          <Button
            type="button"
            className="ui-control mt-1 w-fit"
            disabled={selected.length < min || selected.length > max}
            onClick={() => onChoose(selected)}
          >
            {copy.confirm}
            <ArrowRight aria-hidden className="rtl:rotate-180" />
          </Button>
        )
      )}
    </fieldset>
  );
}

export function GamebookText({
  locale,
  language,
  document,
  passage,
  selection,
  disclosure,
  disabled,
  visitKey,
  returnToDecision,
}: Omit<GamebookPassageProps, 'onChoose'> & { returnToDecision?: ReactNode }) {
  const copy = narrataReaderCopy(locale);
  return (
    <>
      {selection?.length || returnToDecision ? (
        <div data-slot="choice-reply" className="grid gap-1.5 border-s-2 ps-4 text-sm leading-relaxed wrap-anywhere">
          {!!selection?.length && (
            <p className="text-muted-foreground">
              {copy.selected} · <bdi>{selection.map((o) => o.label).join(' · ')}</bdi>
            </p>
          )}
          {selection?.map(
            (o) =>
              o.reply && (
                <p className="whitespace-pre-wrap" key={o.id}>
                  {o.reply}
                </p>
              ),
          )}
          {returnToDecision}
        </div>
      ) : null}
      {passage.blocks.length > 0 && (
        <div
          className="post-reading-body min-w-0 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          lang={language ?? undefined}
        >
          <DocumentBody
            linkedVideos
            className="post-reading-document"
            locale={locale}
            renderExtension={(occurrence) => {
              const atlas = renderBookAtlas(occurrence);
              return atlas ? (
                <StoryAtlasDisclosure source={disabled ? undefined : disclosure}>{atlas}</StoryAtlasDisclosure>
              ) : null;
            }}
            visitKey={visitKey}
            document={{ ...document, doc: { ...document.doc, content: passage.blocks } }}
          />
        </div>
      )}
    </>
  );
}

/** Trial and publication share the same prose, replies, selection controls and conditional choices. */
export function GamebookPassage({
  onChoose,
  previous,
  ...text
}: GamebookPassageProps & Pick<DecisionProps, 'previous'>) {
  return (
    <>
      <GamebookText {...text} />
      <GamebookDecision
        key={text.visitKey}
        previous={previous}
        locale={text.locale}
        passage={text.passage}
        disabled={text.disabled}
        showReturnHint={!!text.showReturnHint}
        onChoose={onChoose}
      />
    </>
  );
}
