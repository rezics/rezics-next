import type { ComponentProps, ReactNode } from 'react';

export function ImportBatchList(props: Omit<ComponentProps<'ul'>, 'className'>) {
  return <ul className="min-w-0 divide-y border-y" {...props} />;
}

/** One intended or attempted effect. The caller supplies the exact identity and outcome. */
export function ImportBatchItem({
  title,
  children,
  ...props
}: Omit<ComponentProps<'li'>, 'className' | 'title'> & { title: ReactNode }) {
  return (
    <li className="min-w-0 space-y-2 py-3 [overflow-wrap:anywhere]" {...props}>
      <h3 className="font-semibold">{title}</h3>
      {children}
    </li>
  );
}
