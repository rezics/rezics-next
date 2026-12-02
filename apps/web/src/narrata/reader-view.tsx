import type { DocumentNode } from '@rezics/document';
import type { NativeContentAdapter } from '@rezics/narrata/content/native';
import type { ReaderController } from '@rezics/narrata/reader';
import { Reader, type ContentSlotProps } from '@rezics/narrata/react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { useMemo } from 'react';
import { DocumentBody } from '../document-body';
import type { NarrataLanguage } from './book';
import type { NarrataReaderCopy } from './reader-copy';

const readerButton = buttonVariants({ variant: 'outline', className: 'min-h-11 whitespace-normal' });
const readerClasses = {
  reader: 'grid min-w-0 gap-6',
  heading: 'font-serif text-2xl font-semibold',
  productTitle: 'mb-1 font-sans text-sm text-muted-foreground',
  prose: 'grid min-w-0 gap-4 text-lg leading-relaxed',
  subtitle: 'font-serif text-xl font-semibold',
  choices: 'grid min-w-0 gap-2',
  choice: readerButton,
  choiceCheck: 'flex justify-start',
  reason: 'text-sm text-muted-foreground',
  submit: buttonVariants(),
  footer: 'mt-6 flex flex-wrap items-center gap-3',
  previous: readerButton,
  next: readerButton,
  save: 'min-w-0 text-sm text-muted-foreground [&_button]:underline',
  error: 'text-sm text-destructive [&_button]:underline',
};

export function NarrataReaderView({
  controller,
  native,
  language,
  copy,
  disabled = false,
}: {
  controller: ReaderController;
  native: NativeContentAdapter<DocumentNode>;
  language: NarrataLanguage;
  copy: NarrataReaderCopy;
  disabled?: boolean;
}) {
  const slots = useMemo(() => {
    function text({ resolution }: ContentSlotProps) {
      return resolution.status === 'ok' && 'text' in resolution.payload
        ? resolution.payload.text
        : copy.messages.unavailable;
    }
    return {
      body(props: ContentSlotProps) {
        const body = native.lookup(props.item, props.context, props.resolution);
        if (!body) return text(props);
        return (
          <DocumentBody
            locale={language}
            visitKey={JSON.stringify([language, body.revision, props.presentation])}
            document={{
              version: 'rezics-document-v1',
              profile: 'blocks',
              doc: { type: 'doc', content: body.blocks.map(({ value }) => value) },
            }}
          />
        );
      },
      option: text,
      reference: text,
    };
  }, [copy, language, native]);
  return (
    <Reader
      controller={controller}
      slots={slots}
      messages={copy.messages}
      classes={readerClasses}
      showPath={false}
      showState={false}
      disabled={disabled}
    />
  );
}
