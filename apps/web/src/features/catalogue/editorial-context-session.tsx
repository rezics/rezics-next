import { PageHeading } from '../../shell/page-heading';
import { editorRequest } from './editor-request';
import { useCatalogueLifetime } from '../../subject/candidate-lifetime';
import { candidateSession } from '../../subject/candidate-lifetime';
import { useMemo, type ReactNode } from 'react';
import { useSession } from '../../session/query';
import { csrfHeaders } from '../../session/browser-state';
import { m } from '../../paraglide/messages.js';
import { readEditorialCreation, readEditorialWorkspace, changeEditorialWorkspace } from './editorial-context-actions';
import { readEditorialSettingsChoices } from './context-settings-actions';
import { EditorialContextWorkspace } from './editorial-context-view';
import type { EditorialTransport } from './editorial-context';

export const EditorialContextSession = candidateSession(EditorialContextSessionLive);

function EditorialContextSessionLive({
  id,
  locale,
  reviewHref,
  createHref,
  standalone = false,
  children,
}: {
  id?: string;
  locale: string;
  reviewHref?: (id: string) => string;
  createHref?: string;
  standalone?: boolean;
  children?: (id: string) => ReactNode;
}) {
  const editorWork = useCatalogueLifetime('transport');
  const { state } = useSession();
  const transport = useMemo<EditorialTransport>(
    () => ({
      read: (address) => readEditorialWorkspace({ data: editorRequest(address, editorWork), headers: csrfHeaders() }),
      creation: (session) =>
        readEditorialCreation({
          data: editorRequest(session ? { session } : {}, editorWork),
          headers: csrfHeaders(),
        }),
      submit: (command) =>
        changeEditorialWorkspace({ data: editorRequest(command, editorWork), headers: csrfHeaders() }),
      settings: {
        choices: (session) =>
          readEditorialSettingsChoices({
            data: editorRequest(session ? { session } : {}, editorWork),
            headers: csrfHeaders(),
          }),
        captured: (digest, session) =>
          readEditorialSettingsChoices({
            data: editorRequest({ digest, ...(session ? { session } : {}) }, editorWork),
            headers: csrfHeaders(),
          }),
      },
    }),
    [editorWork],
  );
  if (state !== 'signed-in') {
    const returnTo = `/${locale}/contexts/${id ?? 'new'}${createHref?.includes('?') ? createHref.slice(createHref.indexOf('?')) : ''}`;
    return (
      <>
        {standalone && <PageHeading>{id ? m.editorial_title() : m.editorial_create()}</PageHeading>}
        <p>
          {state === 'unavailable' ? (
            m.ctxw_unavailable({}, { locale: locale as never })
          ) : state === 'signed-out' ? (
            standalone ? (
              <a
                className="inline-flex min-h-11 items-center underline"
                href={`/auth/sign-in?return_to=${encodeURIComponent(returnTo)}`}
              >
                {m.account_sign_in({}, { locale: locale as never })}
              </a>
            ) : (
              m.account_sign_in({}, { locale: locale as never })
            )
          ) : (
            m.candidate_loading({}, { locale: locale as never })
          )}
        </p>
      </>
    );
  }
  return (
    <EditorialContextWorkspace
      key={`${id ?? 'new'}:${locale}`}
      {...(id ? { id } : {})}
      locale={locale}
      standalone={standalone}
      transport={transport}
      {...(reviewHref ? { reviewHref } : {})}
      {...(createHref ? { createHref } : {})}
      {...(children ? { children } : {})}
    />
  );
}
