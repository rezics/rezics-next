import { cn } from '@rezics/ui/utils';
import type { ReactNode } from 'react';

/** Keep identity in the first row, with the actions under the artwork on wide screens. */
export function SubjectDetailLead({
  family,
  compactCover = false,
  identity,
  menu,
  cover,
  actions,
  children,
}: {
  family: string;
  compactCover?: boolean;
  identity: ReactNode;
  menu: ReactNode;
  cover: ReactNode;
  actions: ReactNode;
  children: ReactNode;
}) {
  const book = family === 'book';
  if (!cover)
    return (
      <header
        id="subject-identity"
        data-slot="subject-header"
        data-detail-lead=""
        data-subject-family={family}
        className="relative grid min-w-0 items-start gap-4 sm:gap-x-10 lg:grid-cols-[minmax(0,1fr)_15rem]"
      >
        <div data-slot="subject-identity" className="flex min-w-0 flex-col items-start gap-1.5 pe-10">
          {identity}
          <div className="absolute end-0 top-0">{menu}</div>
        </div>
        <div data-slot="subject-description" className="min-w-0 space-y-3 empty:hidden lg:col-start-1">
          {children}
        </div>
        <div
          data-slot="subject-primary-actions"
          className="flex min-w-0 flex-col gap-3 empty:hidden lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:pt-12"
        >
          {actions}
        </div>
      </header>
    );
  return (
    <div
      id="subject-identity"
      data-slot="subject-header"
      data-subject-family={family}
      data-book-lead={book ? '' : undefined}
      data-detail-lead=""
      className={cn(
        'relative grid min-w-0 in-data-[software-layout]:mt-4 grid-cols-[clamp(5.5rem,25%,8rem)_minmax(0,1fr)] items-start gap-4 lg:grid-cols-[clamp(12rem,23%,15rem)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-10 lg:gap-y-1 xl:gap-x-12',
        compactCover && 'lg:grid-cols-[10rem_minmax(0,1fr)]',
      )}
    >
      <div
        data-slot="subject-identity"
        className={cn(
          'col-start-2 row-start-1 flex min-w-0 flex-col items-start gap-1.5 text-start',
          menu && '[&_h1]:pe-9',
        )}
      >
        {identity}
        {menu && (
          <div
            data-slot={book ? 'book-more-actions' : 'subject-more-actions'}
            className="contents [&_[data-slot=content-action-trigger]]:absolute [&_[data-slot=content-action-trigger]]:end-0 [&_[data-slot=content-action-trigger]]:top-0"
          >
            {menu}
          </div>
        )}
      </div>
      <div
        data-slot={book ? 'book-cover-rail' : 'subject-cover-rail'}
        className="contents lg:sticky lg:top-[calc(var(--shell-header-height,4rem)+1rem)] lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:grid lg:min-w-0 lg:items-start lg:gap-4 lg:self-start lg:has-[details[open]]:static"
      >
        <div
          data-slot={book ? 'book-lead-cover' : 'subject-lead-cover'}
          className="col-start-1 row-start-1 min-w-0 lg:row-auto"
        >
          {cover}
        </div>
        <div
          data-slot="subject-primary-actions"
          className="col-span-full row-start-2 flex min-w-0 flex-col gap-2.5 [reading-flow:flex-visual] sm:max-lg:grid sm:max-lg:grid-cols-2 sm:max-lg:[&>*:last-child]:col-span-full lg:row-auto lg:gap-3"
        >
          {actions}
        </div>
      </div>
      <div
        data-slot={book ? 'book-reading-lead' : 'subject-description'}
        className="col-span-full row-start-3 min-w-0 space-y-3 lg:col-start-2 lg:row-start-2 lg:col-end-3"
      >
        {children}
      </div>
    </div>
  );
}
