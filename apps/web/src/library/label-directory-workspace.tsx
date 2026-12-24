import type { ReactNode, Ref } from 'react';
import { PersonalToolReturn } from './personal-tool-return';

/** Layout for the private Labels route; page and action behavior stay with its caller. */
export function LabelDirectoryWorkspace({
  locale,
  heading,
  prelude,
  description,
  privacy,
  createAction,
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
  createAction?: ReactNode;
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
      className="mx-auto min-w-0 max-w-3xl space-y-5 text-foreground wrap-anywhere"
      aria-busy={busy}
    >
      {prelude}
      <header className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <PersonalToolReturn locale={locale} />
          {privacy}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          {heading}
          {createAction}
        </div>
        {description}
      </header>
      {state !== undefined ? (
        <div className="max-w-prose space-y-4">{state}</div>
      ) : (
        <div className="min-w-0 space-y-3">
          {directoryTools}
          {createForm}
          <section className="min-w-0 space-y-3">
            {feedback}
            {catalogue}
          </section>
        </div>
      )}
    </article>
  );
}
