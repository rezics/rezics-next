import type { ReactNode, Ref } from 'react';
import { cn } from '@rezics/ui/utils';
import { PersonalToolReturn } from './personal-tool-return';

/** Layout for the private Labels route; page and action behavior stay with its caller. */
export function LabelDirectoryWorkspace({
  locale,
  heading,
  prelude,
  description,
  privacy,
  directoryTools,
  createForm,
  feedback,
  catalogue,
  state,
  articleRef,
  busy,
}: {
  locale: string;
  heading: ReactNode;
  prelude?: ReactNode;
  description?: ReactNode;
  privacy?: ReactNode;
  directoryTools?: ReactNode;
  createForm?: ReactNode;
  feedback?: ReactNode;
  catalogue?: ReactNode;
  state?: ReactNode;
  articleRef?: Ref<HTMLElement>;
  busy?: boolean;
}) {
  return (
    <article
      ref={articleRef}
      tabIndex={-1}
      className="mx-auto min-w-0 max-w-5xl space-y-5 text-foreground wrap-anywhere"
      aria-busy={busy}
    >
      {prelude}
      <header className="space-y-2">
        <PersonalToolReturn locale={locale} />
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
          {heading}
          {privacy}
        </div>
        {description}
      </header>
      {state !== undefined ? (
        <div className="max-w-prose space-y-4">{state}</div>
      ) : (
        <div
          className={cn(
            'grid min-w-0 items-start gap-4',
            createForm && 'lg:grid-cols-[minmax(0,1fr)_minmax(17rem,0.55fr)] lg:gap-x-8',
          )}
        >
          {directoryTools}
          {createForm ? (
            <aside className="min-w-0 border-t pt-4 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:border-t-0 lg:border-s lg:ps-6 lg:pt-0">
              {createForm}
            </aside>
          ) : null}
          <section className="min-w-0 space-y-3 lg:col-start-1">
            {feedback}
            {catalogue}
          </section>
        </div>
      )}
    </article>
  );
}
