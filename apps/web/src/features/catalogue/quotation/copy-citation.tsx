import { documentText } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Copy } from 'lucide-react';
import { useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { copyPostReferenceDestination } from '../../../threads/post-reference-copy';
import { valueExplanationHref } from '../value-explanation-href';
import type { QuotationText } from './index';

/** Copy only a disclosed, plain-text passage and its exact assertion address. */
export function CopyQuoteCitation({ text, locale }: { text: QuotationText; locale: string }) {
  const [state, setState] = useState<'idle' | 'pending' | 'copied' | { manual: string }>('idle');
  const assertion = text.assertion;
  if (!assertion || text.status !== 'current') return null;
  const body = text.body?.ok && text.body.document.availability === 'available' ? text.body.document.body : null;
  if (text.body && !body) return null;
  if (
    body &&
    !body.doc.content?.every(
      (block) =>
        block.type === 'paragraph' &&
        !block.marks?.length &&
        (block.content ?? []).every((node) => node.type === 'text' && !node.marks?.length),
    )
  )
    return null;
  const passage = body ? documentText(body) : text.text;
  if (!passage?.trim() || passage.length > 4096) return null;
  const source =
    text.references.length === 1 && text.references[0]?.status === 'current'
      ? text.references[0].parts.find((part) => part.property === 'schema:citation' && part.status === 'current')?.value
      : undefined;
  const href = valueExplanationHref(
    {
      id: assertion.holder,
      title: '',
      statement: assertion.statement.id,
      property: assertion.statement.property.id,
      context: assertion.context,
    },
    locale,
  );
  const o = { locale: locale as never };
  async function copy() {
    setState('pending');
    const citation = [passage, source, new URL(href, window.location.origin).href].filter(Boolean).join('\n\n');
    try {
      if ((await copyPostReferenceDestination(citation, navigator.clipboard)) === 'success') {
        setState('copied');
        return;
      }
    } catch {
      /* Clipboard access can be denied before a write. */
    }
    setState({ manual: citation });
  }
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="ui-control-sm"
        onClick={copy}
        disabled={state === 'pending'}
      >
        <Copy className="size-4" aria-hidden />
        {m.quote_copy({}, o)}
      </Button>
      <span role="status">
        {state === 'copied' && m.quote_copied({}, o)}
        {typeof state === 'object' && m.following_reading_copy_failed({}, o)}
      </span>
      {typeof state === 'object' && (
        <Textarea
          readOnly
          value={state.manual}
          aria-label={m.quote_copy({}, o)}
          onFocus={(event) => event.target.select()}
        />
      )}
    </div>
  );
}
