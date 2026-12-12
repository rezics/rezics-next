import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { getLocale, isLocale } from '../../paraglide/runtime.js';

/** Draft numbers are local to the mounted editor. Never copy private targets into links or history. */
export function RelationDraftNavigation({
  drafts,
  prefix,
  locale,
}: {
  drafts: readonly { instance: number }[];
  prefix: string;
  locale: string;
}) {
  if (!drafts.length) return null;
  const o = { locale: isLocale(locale) ? locale : getLocale() };
  return (
    <nav className="flex min-w-0 flex-wrap gap-2" aria-label={m.relation_draft({}, o)}>
      {drafts.map(({ instance }) => (
        <Button
          key={instance}
          type="button"
          variant="outline"
          className="h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere"
          aria-controls={`${prefix}-draft-${instance}`}
          onClick={(event) => event.currentTarget.ownerDocument.getElementById(`${prefix}-draft-${instance}`)?.focus()}
        >
          {m.rw_relations_draft({ number: String(instance) }, o)}
        </Button>
      ))}
    </nav>
  );
}
