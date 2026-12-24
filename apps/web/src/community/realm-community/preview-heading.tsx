import { SortOption } from '@rezics/ui/sort-selector';
import { ArrowRight } from 'lucide-react';
import { DiscussionSort } from '../../threads/discussion-sort';
import { realmDiscussionsHref } from './discussion-address';

export function PreviewHeading({
  title,
  locale,
  realmId,
  available,
  id,
  className,
}: {
  title: string;
  locale: string;
  realmId: string;
  available: boolean;
  id?: string;
  className: string;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3">
      <h2 id={id} tabIndex={-1} data-history-return-heading className={`font-semibold ${className}`}>
        {available ? (
          <a
            className="ui-control inline-flex items-center gap-2 underline-offset-4 hover:underline"
            href={realmDiscussionsHref(locale, realmId)}
            data-history-return-key="all-discussions"
          >
            {title}
            <ArrowRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
          </a>
        ) : (
          title
        )}
      </h2>
      {available && (
        <DiscussionSort order="new">
          {(option, label) => (
            <SortOption
              key={option}
              selected={option === 'new'}
              link={
                <a href={realmDiscussionsHref(locale, realmId, option)} data-history-return-key="all-discussions" />
              }
            >
              {label}
            </SortOption>
          )}
        </DiscussionSort>
      )}
    </div>
  );
}
