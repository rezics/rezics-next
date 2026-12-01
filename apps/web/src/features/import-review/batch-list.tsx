import { cn } from '@rezics/ui/utils';
import type { ComponentProps, HTMLAttributes, ReactNode } from 'react';

export function ImportBatchList({
  ordered = false,
  className,
  ...props
}: HTMLAttributes<HTMLElement> & { ordered?: boolean }) {
  const List = ordered ? 'ol' : 'ul';
  return <List className={cn('min-w-0 divide-y border-y', className)} {...props} />;
}

/** One intended or attempted effect. The caller supplies the exact identity and outcome. */
export function ImportBatchItem({
  title,
  headingLevel = 3,
  children,
  ...props
}: Omit<ComponentProps<'li'>, 'className' | 'title'> & { title: ReactNode; headingLevel?: 3 | 4 }) {
  const Heading = headingLevel === 3 ? 'h3' : 'h4';
  return (
    <li className="min-w-0 space-y-2 py-3 [overflow-wrap:anywhere]" {...props}>
      <Heading className="font-semibold">{title}</Heading>
      {children}
    </li>
  );
}
