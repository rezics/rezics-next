import { useEffect, useRef } from 'react';
import { cn } from '@rezics/ui/utils';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import { ViewHeading } from '../../pages/view-heading';

const actionClass =
  'h-auto min-h-7 max-w-full justify-start whitespace-normal py-1 text-start [overflow-wrap:anywhere]';

export function CatalogueFileProfileContextUnavailable({
  locale,
  returnHref,
  globalHref,
}: {
  locale: string;
  returnHref?: string | undefined;
  globalHref: string;
}) {
  const o = { locale: locale as never };
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <section
      className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4 sm:p-6"
      data-slot="catalogue-file-context-unsupported"
    >
      <ViewHeading
        label={m.catalogue_file_title({}, o)}
        headingRef={heading}
        headingTabIndex={-1}
        headingClassName="font-sans"
      />
      <p role="status">{m.catalogue_file_context_unsupported({}, o)}</p>
      <nav className="flex flex-wrap gap-2">
        {returnHref ? (
          <a className={cn(buttonVariants({ variant: 'outline' }), actionClass)} href={returnHref}>
            {m.catalogue_file_reader_return({}, o)}
          </a>
        ) : null}
        <a className={cn(buttonVariants({ variant: 'outline' }), actionClass)} href={globalHref}>
          {m.catalogue_file_global_correction_entry({}, o)}
        </a>
      </nav>
    </section>
  );
}
