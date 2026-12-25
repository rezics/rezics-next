import type { CompositionDocument } from '@rezics/composition';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../../../paraglide/messages.js';

/** Only offer the shortcut when it can preserve every block and language in the document. */
export function SimplePageFields({
  document,
  disabled,
  onChange,
}: {
  document: CompositionDocument;
  disabled: boolean;
  onChange: (next: CompositionDocument) => void;
}) {
  const { content } = document;
  const heading = content[0]?.type === 'Heading' && content[0].props.level === 1 ? content[0] : undefined;
  const body = content[heading ? 1 : 0];
  if (
    (heading && typeof heading.props.text !== 'string') ||
    (body && (body.type !== 'Text' || typeof body.props.text !== 'string')) ||
    content.length > (heading ? 2 : 1)
  )
    return null;

  function update(type: 'Heading' | 'Text', text: string) {
    const old = type === 'Heading' ? heading : body;
    const node: CompositionDocument['content'][number] = old
      ? { ...old, props: { ...old.props, text } }
      : {
          type,
          props: { id: crypto.randomUUID(), text, ...(type === 'Heading' ? { level: 1 } : {}) },
        };
    const block = text ? node : undefined;
    const next = type === 'Heading' ? [block, body] : [heading, block];
    onChange({ ...document, content: next.filter((item): item is CompositionDocument['content'][number] => !!item) });
  }

  return (
    <>
      <Field>
        <FieldLabel htmlFor="zone-page-title">{m.zone_editor_page_title()}</FieldLabel>
        <Input
          id="zone-page-title"
          dir="auto"
          maxLength={200}
          value={String(heading?.props.text ?? '')}
          disabled={disabled}
          onChange={(event) => update('Heading', event.target.value)}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="zone-page-text">{m.zone_editor_page_text()}</FieldLabel>
        <Textarea
          id="zone-page-text"
          dir="auto"
          className="min-h-28"
          maxLength={2000}
          value={String(body?.props.text ?? '')}
          disabled={disabled}
          onChange={(event) => update('Text', event.target.value)}
        />
      </Field>
    </>
  );
}
