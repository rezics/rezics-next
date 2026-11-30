import { useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '../utils';

type FormSectionProps = Omit<ComponentProps<'section'>, 'title'> & {
  title?: ReactNode;
  description?: ReactNode;
  headingLevel?: 2 | 3 | 4;
};

/** A labelled form section with space for fields, instructions, and a local action row. */
export function FormSection({
  title,
  description,
  headingLevel = 2,
  className,
  children,
  'aria-labelledby': labelledBy,
  ...props
}: FormSectionProps) {
  const headingId = useId();
  const Heading = `h${headingLevel}` as const;

  return (
    <section
      {...props}
      aria-labelledby={labelledBy ?? (title != null ? headingId : undefined)}
      data-slot="form-section"
      className={cn(
        'grid min-w-0 gap-4 rounded-xl border bg-card p-4 text-card-foreground [overflow-wrap:anywhere] sm:gap-5 sm:p-5',
        className,
      )}
    >
      {title != null || description != null ? (
        <header className="grid min-w-0 gap-1">
          {title != null ? (
            <Heading id={headingId} className="text-base font-semibold">
              {title}
            </Heading>
          ) : null}
          {description != null ? <div className="text-sm text-muted-foreground">{description}</div> : null}
        </header>
      ) : null}
      {children}
    </section>
  );
}

/** Two equal field columns when space permits, in the caller's reading order. */
export function FormFields({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      {...props}
      data-slot="form-fields"
      className={cn('grid min-w-0 grid-cols-1 items-start gap-4 sm:grid-cols-2', className)}
    />
  );
}

/** The form owner supplies its buttons, submit state, and any secondary actions. */
export function FormActions({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      {...props}
      data-slot="form-actions"
      className={cn('flex min-w-0 flex-wrap items-center gap-3 border-t pt-4', className)}
    />
  );
}
