import { cn } from '@rezics/ui/utils';
import { ChevronRight } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';

export function FactRows({ className, ...props }: ComponentProps<'dl'>) {
  return <dl data-slot="fact-rows" {...props} className={cn('min-w-0 divide-y divide-border/70', className)} />;
}

/** Give the row an href only when the caller has a complete destination for this fact. */
export function FactRow({
  label,
  labelLang,
  annotation,
  href,
  linkLabel,
  className,
  children,
  ...props
}: ComponentProps<'div'> & {
  label: string;
  labelLang?: string | undefined;
  annotation?: ReactNode;
  href?: string | null | undefined;
  linkLabel?: string | undefined;
}) {
  return (
    <div
      {...props}
      data-slot="fact-row"
      data-linked={href ? '' : undefined}
      className={cn(
        'isolate grid min-w-0 gap-x-4 gap-y-1 py-2.5 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]',
        href && 'relative min-h-11 pe-7',
        className,
      )}
    >
      <dt lang={labelLang} className="min-w-0 font-semibold [overflow-wrap:anywhere]">
        {href ? (
          <a
            href={href}
            aria-label={linkLabel}
            data-slot="fact-row-link"
            className='underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none after:absolute after:inset-0 after:rounded-sm after:content-[""] focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring'
          >
            {label}
            <ChevronRight
              aria-hidden="true"
              data-slot="fact-row-chevron"
              className="pointer-events-none absolute end-0 top-1/2 size-4 -translate-y-1/2 text-muted-foreground rtl:rotate-180"
            />
          </a>
        ) : (
          label
        )}
        {annotation}
      </dt>
      {children}
    </div>
  );
}

/** The row link fills the available surface; controls inside values keep their own hit targets. */
export function FactValue({ className, ...props }: ComponentProps<'dd'>) {
  return (
    <dd
      {...props}
      data-slot="fact-value"
      className={cn(
        'min-w-0 [overflow-wrap:anywhere] sm:col-start-2 [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-2 [&_a:focus-visible]:outline-ring',
        '[[data-slot=fact-row][data-linked]>&]:pointer-events-none [[data-slot=fact-row][data-linked]>&]:relative [[data-slot=fact-row][data-linked]>&]:z-10 [[data-slot=fact-row][data-linked]>&_:is(a[href],button,input,select,textarea,label,summary,[tabindex])]:pointer-events-auto',
        className,
      )}
    />
  );
}
