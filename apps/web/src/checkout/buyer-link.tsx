import type { ReactNode } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { buttonVariants } from '@rezics/ui/shadcn/button';

export function BuyerLink({ href, back, children }: { href: string; back?: boolean; children: ReactNode }) {
  return (
    <a
      href={href}
      className={buttonVariants({
        variant: 'link',
        className: 'ui-control max-w-full justify-start gap-2 px-0! text-start whitespace-normal',
      })}
    >
      {back && <ArrowLeft aria-hidden="true" />}
      {children}
      {!back && <ArrowRight aria-hidden="true" />}
    </a>
  );
}
