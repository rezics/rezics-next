'use client';

import {
  EmojiPicker as Frimousse,
  type EmojiData,
  type EmojiPickerListEmojiProps,
  type EmojiPickerListRowProps,
} from 'frimousse';
import { useEffect, useState, type KeyboardEvent } from 'react';
import { emojiPickerLocale, loadPickerEmoji, type EmojiPickerLocale } from './emoji-picker-data';

export type EmojiSelection = { readonly kind: 'emoji'; readonly emoji: string };

export type EmojiPickerLabels = {
  readonly search: string;
  readonly skinTone: string;
  readonly loading: string;
  readonly empty: string;
  readonly unavailable: string;
};

function EmojiOption({ emoji, 'aria-colindex': column, ...props }: EmojiPickerListEmojiProps) {
  return (
    <button
      {...props}
      aria-colindex={column === undefined ? undefined : column + 1}
      type="button"
      className="aspect-square w-[calc(100%/var(--frimousse-list-columns))] min-w-0 shrink-0 rounded-md leading-none text-xl hover:bg-accent data-active:bg-accent"
    >
      {emoji.emoji}
    </button>
  );
}

// Frimousse uses zero-based internal coordinates; ARIA row and column indices start at one.
function EmojiRow({ 'aria-rowindex': row, ...props }: EmojiPickerListRowProps) {
  return <div {...props} aria-rowindex={row === undefined ? undefined : row + 1} />;
}

const listComponents = { Emoji: EmojiOption, Row: EmojiRow };

// IME confirmation belongs to the native input, not Frimousse's document-level selection shortcut.
function keepComposition(event: KeyboardEvent<HTMLDivElement>) {
  if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) event.stopPropagation();
}

/** Uncontrolled search and skin tone for one picker visit. A host owns presentation and persistence. */
export function EmojiPicker({
  locale,
  labels,
  onSelect,
}: {
  locale: string;
  labels: EmojiPickerLabels;
  onSelect: (choice: EmojiSelection) => void;
}) {
  const dataLocale = emojiPickerLocale(locale);
  const [resolution, setResolution] = useState<{ locale: EmojiPickerLocale; data: EmojiData | null }>();
  useEffect(() => {
    let current = true;
    void loadPickerEmoji(dataLocale).then(
      (data) => {
        if (current) setResolution({ locale: dataLocale, data });
      },
      () => {
        if (current) setResolution({ locale: dataLocale, data: null });
      },
    );
    return () => {
      current = false;
    };
  }, [dataLocale]);
  if (resolution?.locale !== dataLocale)
    return (
      <p role="status" className="p-3 text-sm text-muted-foreground">
        {labels.loading}
      </p>
    );
  const data = resolution.data;
  if (!data)
    return (
      <p role="alert" className="p-3 text-sm text-muted-foreground">
        {labels.unavailable}
      </p>
    );

  return (
    <Frimousse.Root
      key={dataLocale}
      data-slot="emoji-picker"
      className="isolate flex h-[min(19rem,45dvh)] min-w-0 flex-col overflow-hidden rounded-md border bg-background"
      columns={7}
      locale={dataLocale}
      resolveEmojiData={() => data}
      onEmojiSelect={({ emoji }) => onSelect({ kind: 'emoji', emoji })}
      onKeyDownCapture={keepComposition}
    >
      <div className="flex min-w-0 gap-2 border-b p-2">
        <Frimousse.Search
          aria-label={labels.search}
          className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-ring"
          placeholder={labels.search}
        />
        <Frimousse.SkinToneSelector
          aria-label={labels.skinTone}
          className="size-9 shrink-0 rounded-md border border-input text-xl hover:bg-accent focus-visible:outline-ring"
        />
      </div>
      <Frimousse.Viewport className="relative min-h-0 flex-1 focus-visible:outline-ring">
        <Frimousse.Loading role="status" className="block p-3 text-sm text-muted-foreground">
          {labels.loading}
        </Frimousse.Loading>
        <Frimousse.Empty role="status" className="block p-3 text-sm text-muted-foreground">
          {labels.empty}
        </Frimousse.Empty>
        <Frimousse.List
          aria-label={labels.search}
          className="select-none p-2 aria-[rowcount=0]:invisible [&_[frimousse-category-header]]:bg-background [&_[frimousse-category-header]]:px-1 [&_[frimousse-category-header]]:py-2 [&_[frimousse-category-header]]:text-xs"
          components={listComponents}
        />
      </Frimousse.Viewport>
    </Frimousse.Root>
  );
}
