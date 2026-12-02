import { CalendarRange, Download, HardDriveDownload, LifeBuoy, ShieldCheck, Tag } from 'lucide-react';
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { ReadingDate } from '../../pages/reading-date';
import type { SoftwareDemoPresentation } from './demo-presentation';
import type { SoftwareOverviewReading } from './model';

export const softwareDetailRail = 'mx-auto min-w-0 w-[90%] 2xl:w-[1024px]';

const metricIcons = {
  size: HardDriveDownload,
  price: Tag,
  risk: ShieldCheck,
  support: LifeBuoy,
  age: CalendarRange,
  downloads: Download,
};

export function SoftwareMetrics({
  demo,
  facts,
  locale,
}: {
  demo?: SoftwareDemoPresentation['metrics'] | undefined;
  facts: SoftwareOverviewReading['quickFacts'];
  locale: string;
}) {
  if (demo) {
    return (
      <div
        data-slot="software-metrics"
        className={`${softwareDetailRail} mb-6 grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(8rem,1fr))]`}
      >
        {demo.map(({ icon, value, label, detail }) => {
          const Icon = metricIcons[icon];
          return (
            <Popover key={icon}>
              <PopoverTrigger className="flex min-h-20 min-w-0 flex-col items-center justify-center gap-2 rounded-lg bg-muted/60 p-2 text-center [overflow-wrap:anywhere] hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
                <span className="inline-flex h-8 min-w-0 items-center gap-1.5 rounded-full bg-background/70 px-3 text-sm leading-tight font-semibold tabular-nums">
                  <Icon aria-hidden="true" className="size-4 shrink-0" />
                  <span>{value}</span>
                </span>
                <span className="text-xs leading-tight text-muted-foreground">{label}</span>
              </PopoverTrigger>
              <PopoverContent>
                <PopoverTitle>{label}</PopoverTitle>
                <PopoverDescription>{detail}</PopoverDescription>
              </PopoverContent>
            </Popover>
          );
        })}
      </div>
    );
  }
  if (!facts.length) return null;
  return (
    <dl data-slot="software-metrics" className={`${softwareDetailRail} mb-6 grid grid-cols-2 gap-2 sm:grid-cols-3`}>
      {facts.map(({ label, value, dateTime, dateValue }) => (
        <div
          key={label.text}
          className="flex min-h-20 min-w-0 flex-col items-center justify-center gap-2 rounded-lg bg-muted/60 p-2 text-center [overflow-wrap:anywhere]"
        >
          <dt lang={label.lang} className="order-2 text-xs text-muted-foreground">
            {label.text}
          </dt>
          <dd className="text-sm font-semibold">
            {dateTime ? <ReadingDate value={dateValue} locale={locale} /> : value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
