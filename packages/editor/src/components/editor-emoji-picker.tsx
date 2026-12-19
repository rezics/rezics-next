'use client';

import type { EmojiPickerLabels, EmojiSelection } from '@rezics/ui/emoji-picker';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { Smile } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  captureEmojiInsertion,
  hasEmojiInsertionPoint,
  insertPickedEmoji,
  type EmojiInsertTarget,
} from './editor-emoji-insertion';

type SharedEmojiPicker = typeof import('@rezics/ui/emoji-picker').EmojiPicker;

export type EditorEmojiPickerOptions = {
  /** Interface locale, independent of the document's authored language. */
  locale: string;
  labels: EmojiPickerLabels & { readonly insert: string; readonly description: string };
};

const defaultOptions: EditorEmojiPickerOptions = {
  locale: 'en',
  labels: {
    insert: 'Insert emoji',
    description: 'Choose a Unicode emoji to insert into the document.',
    search: 'Search emoji',
    skinTone: 'Change skin tone',
    loading: 'Loading emoji…',
    empty: 'No matching emoji',
    unavailable: 'Emoji could not be loaded. You can still type or paste one.',
  },
};

type Request = { target: EmojiInsertTarget };

export function useEditorEmojiPicker(
  editor: Editor,
  isCurrent: () => boolean,
  closeLabel: string,
  options = defaultOptions,
  onRejected?: () => void,
) {
  const [episode, setEpisode] = useState<{ request: Request; open: boolean } | null>(null);
  const [Picker, setPicker] = useState<SharedEmojiPicker | null>();
  const active = useRef<Request | null>(null);
  const allowed = useEditorState({ editor, selector: ({ editor: current }) => hasEmojiInsertionPoint(current) });
  const isOpen = !!episode?.open;
  useEffect(() => {
    if (!isOpen || Picker !== undefined) return;
    let current = true;
    void import('@rezics/ui/emoji-picker').then(
      ({ EmojiPicker }) => {
        if (current) setPicker(() => EmojiPicker);
      },
      () => {
        if (current) setPicker(null);
      },
    );
    return () => {
      current = false;
    };
  }, [isOpen, Picker]);
  const open = useCallback(() => {
    if (!isCurrent() || active.current) return false;
    const target = captureEmojiInsertion(editor);
    if (!target) return false;
    const request = { target };
    active.current = request;
    setPicker((current: SharedEmojiPicker | null | undefined) => current ?? undefined);
    setEpisode({ request, open: true });
    return true;
  }, [editor, isCurrent]);

  const close = (request: Request) => {
    if (active.current !== request) return false;
    active.current = null;
    setEpisode((current) => (current?.request === request ? { request, open: false } : current));
    return true;
  };
  const choose = (request: Request, choice: EmojiSelection) => {
    if (close(request)) insertPickedEmoji(editor, request.target, choice.emoji, isCurrent, onRejected);
  };

  return {
    open,
    label: options.labels.insert,
    isOpen,
    available: !!allowed,
    dialog: episode ? (
      <ResponsiveDialog
        open={episode.open}
        title={options.labels.insert}
        description={options.labels.description}
        closeLabel={closeLabel}
        finalFocus={() => (isCurrent() ? editor.view.dom : false)}
        onOpenChange={(next) => {
          if (!next) close(episode.request);
        }}
        onOpenChangeComplete={(next) => {
          if (!next) setEpisode((current) => (current?.request === episode.request ? null : current));
        }}
      >
        {episode.open ? (
          Picker ? (
            <Picker
              locale={options.locale}
              labels={options.labels}
              onSelect={(choice) => choose(episode.request, choice)}
            />
          ) : (
            <p role={Picker === null ? 'alert' : 'status'} className="p-3 text-sm text-muted-foreground">
              {Picker === null ? options.labels.unavailable : options.labels.loading}
            </p>
          )
        ) : null}
      </ResponsiveDialog>
    ) : null,
  };
}

export function EditorEmojiPickerButton({
  available,
  label,
  open,
  isOpen,
}: {
  available: boolean;
  label: string;
  open: () => boolean;
  isOpen: boolean;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      className="size-9 px-0 @min-[44rem]/utilities:w-auto @min-[44rem]/utilities:px-2"
      aria-label={label}
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      disabled={!available}
      title={label}
      onPointerDown={(event) => event.preventDefault()}
      onClick={open}
    >
      <Smile aria-hidden="true" />
      <span className="hidden @min-[44rem]/utilities:inline">{label}</span>
    </Button>
  );
}
