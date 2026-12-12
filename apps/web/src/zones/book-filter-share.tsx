import type { CompositionNode } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { LinkIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import type { ReceivedZonePage } from './receive';
import { matchesBookFilter, zoneVisitHref, type ZoneVisit } from './visit';

/** Rebuild a single public list from the currently disclosed choices. Never forward a reader cursor. */
export function bookFilterShareHref(
  { visit, page, nodes }: { visit: ZoneVisit; page: ReceivedZonePage; nodes: ReadonlyMap<string, CompositionNode> },
  node: string,
) {
  if (page.zone.visibility !== 'public' || visit.target.kind !== 'route') return;
  const route = visit.target.route;
  if (!page.zone.navigation.some((item) => item.route === route)) return;
  const filters = visit.selection?.filters?.filter((term) => term.node === node);
  if (!filters?.length || !filters.every((term) => page.classifications?.some((item) => matchesBookFilter(term, item))))
    return;
  const parent = [...nodes.values()].find((item) => item.type === 'BookTabs' && item.props.active === node);
  return zoneVisitHref({
    locale: visit.locale,
    zoneId: page.zone.id,
    target: visit.target,
    selection: { filters, ...(parent ? { tabs: { [parent.props.id]: node } } : {}) },
    focus: node,
  });
}

export function BookFilterShare({ href, locale }: { href: string; locale: Locale }) {
  const status = useId();
  const [result, setResult] = useState<'pending' | 'copied' | { manual: string }>();
  const busy = result === 'pending';
  const manual = typeof result === 'object' ? result.manual : undefined;
  async function copy() {
    if (busy) return;
    const address = new URL(href, window.location.origin).href;
    setResult('pending');
    try {
      await navigator.clipboard.writeText(address);
      setResult('copied');
    } catch {
      setResult({ manual: address });
    }
  }
  return (
    <div className="inline-flex max-w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-1 align-middle text-sm">
      <Button
        type="button"
        variant="outline"
        className="h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere"
        aria-disabled={busy}
        aria-busy={busy}
        onClick={() => void copy()}
      >
        <LinkIcon aria-hidden="true" />
        {m.bd_share_copy({}, { locale })}
      </Button>
      <span id={status} role="status" className="text-muted-foreground empty:sr-only">
        {result === 'copied' ? m.book_share_copied({}, { locale }) : manual ? m.rwtaglink_manual({}, { locale }) : null}
      </span>
      {manual && (
        <Input
          readOnly
          spellCheck={false}
          dir="ltr"
          className="min-h-11 basis-full"
          aria-label={m.bd_share_address({}, { locale })}
          aria-describedby={status}
          value={manual}
          onFocus={(event) => event.currentTarget.select()}
          onClick={(event) => event.currentTarget.select()}
        />
      )}
    </div>
  );
}
