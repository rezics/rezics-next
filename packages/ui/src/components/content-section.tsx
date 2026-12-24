import type { ComponentProps, ReactNode } from 'react';
import { cn } from '../utils.ts';

const titleClass = 'min-w-0 font-heading text-base font-semibold';

export function ContentSection({ className, ...props }: ComponentProps<'section'>) {
  return (
    <section
      data-slot="content-section"
      className={cn('min-w-0 space-y-4 border-t border-border pt-5', className)}
      {...props}
    />
  );
}

export function ContentSectionHeader({ className, ...props }: ComponentProps<'header'>) {
  return (
    <header
      data-slot="content-section-header"
      className={cn(
        'grid min-w-0 auto-rows-min items-start gap-1.5 has-data-[slot=content-section-action]:grid-cols-[minmax(0,1fr)_auto]',
        className,
      )}
      {...props}
    />
  );
}

export function ContentSectionTitle({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn(titleClass, className)} {...props} />;
}

export function ContentSectionTitleLink({
  level = 2,
  href,
  children,
  className,
  ...props
}: ComponentProps<'h2'> & { level?: 2 | 3 | 4 | 5 | 6; href: string; children: ReactNode }) {
  const Heading = `h${level}` as const;
  return (
    <Heading className={cn(titleClass, 'wrap-anywhere', className)} {...props}>
      <a
        href={href}
        className="ui-touch-target inline-flex max-w-full items-center gap-2 rounded-sm hover:text-destination focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring after:me-1 after:size-[0.48em] after:shrink-0 after:-rotate-45 after:border-r-2 after:border-b-2 after:border-destination rtl:after:rotate-135"
      >
        {children}
      </a>
    </Heading>
  );
}

export function ContentSectionDescription({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('min-w-0 text-sm text-muted-foreground', className)} {...props} />;
}

export function ContentSectionBody({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="content-section-body" className={cn('min-w-0', className)} {...props} />;
}

export function ContentSectionAction({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="content-section-action"
      className={cn('col-start-2 row-span-2 row-start-1 self-start justify-self-end', className)}
      {...props}
    />
  );
}
