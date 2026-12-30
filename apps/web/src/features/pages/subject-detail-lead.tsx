import { cn } from '@rezics/ui/utils';
import type { ReactNode } from 'react';

/** Keep identity in the first row, with the actions under the artwork on wide screens. */
export function SubjectDetailLead({
  family,
  compactCover = false,
  identity,
  inspection,
  menu,
  cover,
  actions,
  children,
}: {
  family: string;
  compactCover?: boolean;
  identity: ReactNode;
  inspection?: ReactNode;
  menu: ReactNode;
  cover: ReactNode;
  actions: ReactNode;
  children: ReactNode;
}) {
  const book = family === 'book';
  const actionLayout = 'grid min-w-0 grid-cols-1 items-start gap-2 empty:hidden';
  if (family === 'chapter')
    return (
      <article
        id="subject-identity"
        data-slot="subject-header"
        data-subject-family={family}
        data-detail-lead=""
        aria-labelledby="subject-heading"
        className="grid min-w-0 gap-2"
      >
        <header className="flex min-w-0 items-start gap-3">
          {cover && <div className="w-16 shrink-0 sm:w-20">{cover}</div>}
          <div data-slot="subject-identity" className="grid min-w-0 flex-1 gap-1">
            {identity}
          </div>
          {menu}
        </header>
        {inspection}
        <div data-slot="subject-description" className="min-w-0 space-y-2 empty:hidden">
          {children}
        </div>
        <div data-slot="subject-primary-actions" className={actionLayout}>
          {actions}
        </div>
      </article>
    );
  if (!cover)
    return (
      <header
        id="subject-identity"
        data-slot="subject-header"
        data-detail-lead=""
        data-subject-family={family}
        className={cn(
          'relative grid min-w-0 items-start gap-4 sm:gap-x-10',
          !!actions && 'lg:grid-cols-[minmax(0,1fr)_15rem]',
        )}
      >
        <div data-slot="subject-identity" className="flex min-w-0 flex-col items-start gap-1.5 pe-10">
          {identity}
          <div className="absolute end-0 top-0">{menu}</div>
        </div>
        <div data-slot="subject-description" className="min-w-0 space-y-3 empty:hidden lg:col-start-1">
          {inspection}
          {children}
        </div>
        {actions && (
          <div
            data-slot="subject-primary-actions"
            className={cn(actionLayout, 'lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:pt-12')}
          >
            {actions}
          </div>
        )}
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
        'relative grid min-w-0 in-data-[software-layout]:mt-4 grid-cols-[clamp(5.5rem,28%,8rem)_minmax(0,1fr)] items-start gap-x-3.5 gap-y-4 lg:grid-cols-[clamp(12rem,23%,15rem)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-10 lg:gap-y-1 xl:gap-x-12',
        compactCover && 'lg:grid-cols-[10rem_minmax(0,1fr)]',
        !!inspection && 'lg:grid-rows-[auto_auto_1fr]',
      )}
    >
      <div
        data-slot="subject-identity"
        className={cn(
          'col-start-2 row-start-1 flex min-w-0 flex-col items-start gap-1.5 text-start',
          menu && (actions ? '[&_h1]:pe-9' : 'pe-9'),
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
      {inspection && <div className="col-span-full row-start-2 min-w-0 lg:col-start-2">{inspection}</div>}
      <div
        data-slot={book ? 'book-cover-rail' : 'subject-cover-rail'}
        className={cn(
          'contents lg:sticky lg:top-[calc(var(--shell-header-height,4rem)+1rem)] lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:grid lg:min-w-0 lg:items-start lg:gap-4 lg:self-start lg:has-[details[open]]:static',
          !!inspection && 'lg:row-span-3',
        )}
      >
        <div
          data-slot={book ? 'book-lead-cover' : 'subject-lead-cover'}
          className="col-start-1 row-start-1 min-w-0 lg:row-auto"
        >
          {cover}
        </div>
        {actions && (
          <div
            data-slot="subject-primary-actions"
            className={cn(actionLayout, 'col-span-full lg:row-auto', inspection ? 'row-start-3' : 'row-start-2')}
          >
            {actions}
          </div>
        )}
      </div>
      <div
        data-slot={book ? 'book-reading-lead' : 'subject-description'}
        className={cn(
          'col-span-full min-w-0 space-y-3 lg:col-start-2 lg:row-start-2 lg:col-end-3',
          inspection ? 'row-start-4 lg:row-start-3' : actions ? 'row-start-3' : 'row-start-2',
        )}
      >
        {children}
      </div>
    </div>
  );
}
