import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbSeparator,
} from '@rezics/ui/shadcn/breadcrumb';
import { ArrowLeft } from 'lucide-react';
import { atlasListHref } from '../atlas/address';
import { m } from '../paraglide/messages.js';
import { isLocale } from '../paraglide/runtime.js';

const linkClass =
  'inline-flex min-h-10 min-w-0 items-center gap-1.5 rounded-sm font-medium wrap-anywhere underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring';

/** Global exits are independent of the current Zone's admitted pages and search suggestions. */
export function ZoneReaderPath({
  locale,
  directory = false,
  preview = false,
}: {
  locale: string;
  directory?: boolean;
  preview?: boolean;
}) {
  const language = isLocale(locale) ? locale : 'en';
  const options = { locale: language };
  return (
    <Breadcrumb aria-label={m.rw_zones_exits({}, options)} lang={language}>
      <BreadcrumbList className="gap-y-0">
        <BreadcrumbItem>
          <BreadcrumbLink href={`/${language}`} className={linkClass} aria-label={m.rw_zones_back({}, options)}>
            <ArrowLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
            REZICS
          </BreadcrumbLink>
        </BreadcrumbItem>
        {!directory && (
          <>
            <BreadcrumbSeparator className="rtl:rotate-180" />
            <BreadcrumbItem className="min-w-0 max-w-full">
              <BreadcrumbLink href={`/${language}/zones`} className={linkClass}>
                {m.zone_directory_heading({}, options)}
              </BreadcrumbLink>
            </BreadcrumbItem>
          </>
        )}
        {!preview && !directory && (
          <BreadcrumbItem className="ms-auto min-w-0 max-w-full">
            <BreadcrumbLink href={atlasListHref({ scope: 'public' })} className={linkClass}>
              {m.atlas_entry_public({}, options)}
            </BreadcrumbLink>
          </BreadcrumbItem>
        )}
        {preview && (
          <BreadcrumbItem className="ms-auto text-xs font-medium">{m.rw_zones_preview({}, options)}</BreadcrumbItem>
        )}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
