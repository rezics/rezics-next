import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { catalogueEntries } from './catalogue-entry';
import type { AuthoredPublicOrigin } from './authored-public-visit';
import { m } from '../../paraglide/messages.js';

export function AuthoredFieldEntry({
  id,
  title,
  locale,
  origin,
  property,
  label,
}: {
  id: string;
  title: string;
  locale: string;
  origin?: AuthoredPublicOrigin | undefined;
  property?: string | undefined;
  label?: string | undefined;
}) {
  const entry = catalogueEntries.authored({ id, title, locale, origin, property });
  return (
    <a
      href={entry.href}
      className={cn(
        buttonVariants({ variant: 'outline', size: 'sm' }),
        'ui-control-sm h-auto max-w-full shrink text-center whitespace-normal wrap-anywhere',
      )}
    >
      {label ?? entry.label}
    </a>
  );
}

export function AuthoredPublicVisitNotice({
  state,
  returnHref,
  freshHref,
  locale,
}: {
  state: 'unsupported' | 'invalid' | 'fresh';
  returnHref: string;
  freshHref?: string | undefined;
  locale: string;
}) {
  const o = { locale: locale as never };
  const message =
    state === 'unsupported'
      ? m.authored_public_unsupported({}, o)
      : state === 'invalid'
        ? m.authored_public_invalid({}, o)
        : m.authored_public_fresh_notice({}, o);
  return (
    <section
      role={state === 'fresh' ? 'status' : 'alert'}
      aria-live={state === 'fresh' ? 'polite' : 'assertive'}
      className={
        state === 'fresh' ? 'space-y-3 text-sm' : 'space-y-3 rounded-lg border border-border bg-background p-4 text-sm'
      }
      data-authored-public-visit={state}
    >
      <p>{message}</p>
      <div className="flex flex-wrap gap-3">
        <a
          className="inline-flex items-center text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          href={returnHref}
        >
          {m.authored_public_return({}, o)}
        </a>
        {state === 'unsupported' && freshHref && (
          <a
            className="inline-flex items-center text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            href={freshHref}
          >
            {m.authored_public_fresh_global({}, o)}
          </a>
        )}
      </div>
    </section>
  );
}

export function AuthoredPublicReturnLink({ href, locale }: { href: string; locale: string }) {
  return (
    <a
      className="inline-flex items-center text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      href={href}
    >
      {m.authored_public_return({}, { locale: locale as never })}
    </a>
  );
}
