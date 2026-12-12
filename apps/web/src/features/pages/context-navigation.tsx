import type { SelectedContext } from '@rezics/composition';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';

const recoveryLinkClass = cn(
  buttonVariants({ variant: 'outline' }),
  'hitbox-y-[5px] h-auto min-h-9 min-w-0 max-w-full whitespace-normal text-start wrap-anywhere',
);

/** Keep subject navigation in its population and reset continuation when changing selection. */
export function contextHref(href: string, realm?: string, options: { resetSelection?: boolean } = {}): string {
  if ((!realm && !options.resetSelection) || !/^\/[^/]+\/subjects\//.test(href)) return href;
  const url = new URL(href, 'https://rezics.invalid');
  if (options.resetSelection) {
    for (const key of ['realm', 'context', 'node', 'cursor']) url.searchParams.delete(key);
  }
  if (realm) url.searchParams.set('realm', realm);
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Population labels come only from the current page response, including an explicitly labelled Global fallback. */
export function ContextNavigation({
  context,
  realm,
  href,
  locale,
}: {
  context?: SelectedContext | undefined;
  realm?: string | undefined;
  href: string;
  locale: string;
}) {
  if (!realm && context?.population.kind !== 'realm') return null;
  const o = { locale: locale as never };
  const selected = context?.population.kind === 'realm' ? context.population : undefined;
  const selection = realm ?? selected?.id;
  return (
    <nav
      data-slot="page-context"
      aria-label={m.subject_context_navigation({}, o)}
      className="min-w-0 space-y-3 border-t border-border pt-4 text-sm"
    >
      <p className="font-medium break-words">
        {selected ? m.subject_context_selected({ title: selected.title }, o) : m.subject_context_global({}, o)}
      </p>
      {!selected && <p className="text-muted-foreground">{m.subject_context_fallback({}, o)}</p>}
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:flex sm:flex-wrap">
        {selected && (
          <a className={recoveryLinkClass} href={`/${locale}/realms/${selected.id}`}>
            {m.subject_context_return({ title: selected.title }, o)}
          </a>
        )}
        <a className={recoveryLinkClass} href={contextHref(href, undefined, { resetSelection: true })}>
          {m.subject_context_switch_global({}, o)}
        </a>
        {!selected && selection && (
          <a className={recoveryLinkClass} href={contextHref(href, selection, { resetSelection: true })}>
            {m.subject_context_retry({}, o)}
          </a>
        )}
      </div>
    </nav>
  );
}
