import { attachedDocumentPhotoAlts } from '@rezics/document';
import type { InteractivePresentation, InteractiveTarget } from '@rezics/operations/interactive-post';
import { Button } from '@rezics/ui/shadcn/button';
import { Spinner } from '@rezics/ui/shadcn/spinner';
import { CodeXml } from 'lucide-react';
import { lazy, Suspense, useLayoutEffect, useState, type ReactNode } from 'react';
import { useOperationAdmission } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import { interactiveStudioHref } from '../review/address';
import {
  attachmentFor,
  candidateRequest,
  reviewFingerprint,
  targetKey,
  type AuthorFields,
  type AuthorRestore,
  type AuthorSelection,
} from './model';
import { dismissInteractiveResume, interactiveResume } from './resume';

const Editor = lazy(() => import('./editor').then(({ InteractiveEditor }) => ({ default: InteractiveEditor })));

function AuthorGate({ onGrant, children }: { onGrant: (granted: boolean) => void; children: ReactNode }) {
  const granted = useOperationAdmission('interactive_post.begin', undefined, true) === 'available';
  useLayoutEffect(() => {
    onGrant(granted);
    return () => onGrant(false);
  }, [granted, onGrant]);
  return granted ? children : null;
}

type AuthorContext = AuthorFields & {
  target: InteractiveTarget | undefined;
  initial?: InteractivePresentation | undefined;
  locked: boolean;
  pending: boolean;
  draftable: boolean;
  current: () => boolean;
  signal: AbortSignal;
  invalidate: () => void;
  restore: (submission: AuthorRestore) => boolean;
  replaceOpeningKey?: ((key: string) => void) | undefined;
  onActiveChange?: ((active: boolean) => void) | undefined;
};

/**
 * Undefined preserves an ordinary writing journey. On an existing presentation it means the
 * author has yet to choose. Only a deliberate detach can send null to Content.
 */
export function useInteractiveAuthor(context: AuthorContext) {
  const { target, locked, pending, onActiveChange } = context;
  const [initial, setInitial] = useState(context.initial);
  const [selection, setSelection] = useState<AuthorSelection | null>();
  const [granted, setGranted] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [dismissed, setDismissed] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const active = selection !== undefined || Boolean(initial);
  const matches = !!(target && selection && targetKey(target) === targetKey(selection.target));
  const request = selection && matches ? candidateRequest(selection, context) : undefined;
  const fingerprint = request ? reviewFingerprint(request) : undefined;
  const presentation = selection === null ? null : selection ? attachmentFor(selection, fingerprint) : undefined;
  const covers = selection
    ? Array.from(attachedDocumentPhotoAlts(context.body.doc, context.mediaIds, false), ([id, alt]) => ({
        id,
        alt: alt.trim(),
      }))
    : [];
  const held = selection?.review?.summary.state === 'pending' || selection?.review?.summary.state === 'approved';
  const eligible =
    !active ||
    (!!target &&
      granted &&
      !busy &&
      !removing &&
      ((presentation === null && !!initial) ||
        (matches &&
          !!request &&
          !!presentation &&
          (!presentation.coverImageId || covers.some(({ id, alt }) => id === presentation.coverImageId && !!alt)))));
  const canSave = eligible && !held;
  const canPublish = eligible && (!active || presentation === null || !!presentation?.approvalId);
  const resume = granted && target ? interactiveResume(target, context.subjectId) : undefined;
  const offer = resume && resume.approvalId !== dismissed ? resume : undefined;

  useLayoutEffect(() => {
    onActiveChange?.(active);
  }, [active, onActiveChange]);

  function reset(next?: InteractivePresentation) {
    setInitial(next);
    setRemoving(false);
    setSelection(undefined);
    setBusy(false);
    setGeneration((n) => n + 1);
  }

  function update(value: AuthorSelection | null | undefined) {
    if (!context.current() || locked) return;
    setRemoving(false);
    setSelection(value);
    context.invalidate();
  }

  const entry = target ? (
    <AuthorGate onGrant={setGranted}>
      {selection ? (
        <Suspense fallback={<Spinner aria-hidden="true" role="presentation" />}>
          <Editor
            key={generation}
            selection={selection}
            request={request}
            fingerprint={fingerprint}
            title={context.title}
            covers={covers}
            draftable={context.draftable}
            locked={locked || !matches}
            pending={pending}
            signal={context.signal}
            current={context.current}
            update={update}
            setBusy={setBusy}
            replaceOpeningKey={context.replaceOpeningKey}
          />
        </Suspense>
      ) : null}
      {selection && !matches && <p role="alert">{m.interactive_author_target_changed()}</p>}
      {offer && !selection && (
        <Suspense fallback={<Spinner aria-hidden="true" role="presentation" />}>
          <ResumeOffer
            approvalId={offer.approvalId}
            writing={context.body}
            details={JSON.stringify([context.title, context.subjectIds, context.licence])}
            earlierRevisionId={offer.earlierRevisionId}
            target={target}
            subjectId={context.subjectId}
            disabled={locked || pending}
            signal={context.signal}
            restore={(submission, value) => {
              if (!context.current() || locked || !context.restore(submission)) return false;
              update(value);
              return true;
            }}
            dismiss={() => {
              dismissInteractiveResume(offer.approvalId);
              setDismissed(offer.approvalId);
            }}
          />
        </Suspense>
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {initial && selection === undefined && (
          <>
            <p className="basis-full text-sm font-medium">{m.interactive_author_choose()}</p>
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              disabled={locked}
              onClick={() => update({ target, sealed: initial, coverImageId: initial.coverImageId })}
            >
              {m.interactive_author_keep()}
            </Button>
          </>
        )}
        {selection === undefined && (
          <Button
            type="button"
            variant="outline"
            className="ui-control max-w-full whitespace-normal"
            disabled={locked}
            onClick={() => update({ target })}
          >
            <CodeXml aria-hidden="true" />
            {initial ? m.interactive_author_replace() : m.interactive_author_add()}
          </Button>
        )}
        {initial && selection === undefined && (
          <Button type="button" variant="ghost" className="ui-control" disabled={locked} onClick={() => update(null)}>
            {m.interactive_author_detach()}
          </Button>
        )}
        {selection === null && (
          <span role="status" className="text-sm">
            {m.interactive_author_detached()}
          </span>
        )}
        {removing && (
          <>
            <p role="alert" className="basis-full text-sm">
              {m.interactive_author_remove_notice()}
            </p>
            <Button type="button" variant="outline" className="ui-control" onClick={() => setRemoving(false)}>
              {m.action_cancel()}
            </Button>
          </>
        )}
        {selection !== undefined && (
          <Button
            type="button"
            variant="ghost"
            className="ui-control max-w-full whitespace-normal"
            disabled={locked || busy}
            onClick={() => (selection && !removing ? setRemoving(true) : update(undefined))}
          >
            {initial ? m.interactive_author_change_choice() : m.interactive_author_remove()}
          </Button>
        )}
        <a
          className="ui-control ms-auto inline-flex items-center text-sm text-primary underline-offset-4 hover:underline"
          href={interactiveStudioHref('author', selection?.review?.summary.approvalId)}
          target="_blank"
          rel="noreferrer"
        >
          {m.interactive_author_submissions()}
        </a>
      </div>
    </AuthorGate>
  ) : null;

  return {
    active,
    visible: !!target && granted,
    dirty: selection !== undefined,
    presentation,
    licence: request?.licence,
    canSave,
    canPublish,
    reset,
    control: (
      <>
        {entry}
        {active && (!target || !granted) && <p role="alert">{m.interactive_author_unavailable()}</p>}
      </>
    ),
  };
}

const ResumeOffer = lazy(() => import('./resume-offer').then(({ ResumeOffer }) => ({ default: ResumeOffer })));
