import { identityPeers } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { useEffect, useId, useRef, useSyncExternalStore } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { hostedDraftPickerMessage, type HostedDraftPicker } from './hosted-draft-picker';

/** This disclosure reads nothing until the author opens it. Rows never mount document bodies. */
export function HostedDraftPickerView({
  picker,
  disabled,
  onSelect,
}: {
  picker: HostedDraftPicker;
  disabled: boolean;
  onSelect(postId: string): void;
}) {
  const state = useSyncExternalStore(picker.subscribe, picker.snapshot, picker.snapshot);
  const trigger = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  useEffect(() => {
    if (state.kind === 'closed' && !disabled && returnFocus.current) {
      returnFocus.current = false;
      trigger.current?.focus();
    }
  }, [disabled, state.kind]);
  const id = useId();
  const locale = getLocale();
  const peers = identityPeers(
    state.kind === 'page' ? state.page.rows : [],
    (entry) => entry.id,
    (entry) => [entry.title ?? m.own_drafts_no_title({}, { locale }), new Date(entry.savedAt).toLocaleString(locale)],
  );
  const expanded = state.kind !== 'closed' && state.kind !== 'ended';
  const busy = state.kind === 'loading' || (state.kind === 'page' && state.selecting !== null);
  const error = state.kind === 'failed' || state.kind === 'page' ? state.error : null;
  return (
    <div className="studio-stack">
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        className="ui-control min-w-0 text-start"
        aria-expanded={expanded}
        aria-controls={`${id}-picker`}
        disabled={disabled || state.kind === 'ended' || expanded}
        onClick={() => void picker.open()}
      >
        {m.studio_book_pick_draft({}, { locale })}
      </Button>
      {disabled ? <p className="studio-help">{m.studio_book_picker_working({}, { locale })}</p> : null}
      {state.kind === 'ended' ? <p role="status">{m.studio_books_ended({}, { locale })}</p> : null}
      {expanded ? (
        <section id={`${id}-picker`} className="studio-stack" aria-labelledby={`${id}-heading`} aria-busy={busy}>
          <h3 id={`${id}-heading`}>{m.own_drafts_title({}, { locale })}</h3>
          <p className="studio-help">{m.studio_book_picker_help({}, { locale })}</p>
          {state.kind === 'loading' ? <p role="status">{m.own_drafts_loading({}, { locale })}</p> : null}
          {error ? <p role="alert">{hostedDraftPickerMessage(error, locale)}</p> : null}
          {state.kind === 'page' ? (
            <>
              {state.page.preparing ? <p role="status">{m.own_drafts_preparing({}, { locale })}</p> : null}
              {!state.page.rows.length && !state.page.preparing ? <p>{m.own_drafts_empty({}, { locale })}</p> : null}
              {state.page.rows.length ? (
                <ol className="studio-draft-list">
                  {state.page.rows.map((entry) => (
                    <DraftPickerRow
                      key={entry.id}
                      postId={entry.id}
                      peers={peers.get(entry.id)}
                      title={entry.title ?? m.own_drafts_no_title({}, { locale })}
                      status={
                        picker.canSelect(entry)
                          ? m.studio_book_picker_saved({}, { locale })
                          : m.studio_account_continue_drafts({}, { locale })
                      }
                      savedAt={entry.savedAt}
                      disabled={disabled || busy || !picker.canSelect(entry)}
                      onSelect={() => onSelect(entry.id)}
                    />
                  ))}
                </ol>
              ) : null}
              {state.selecting ? <p role="status">{m.studio_book_picker_opening({}, { locale })}</p> : null}
              {state.page.next ? (
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control"
                  disabled={disabled || busy}
                  onClick={() => void picker.next()}
                >
                  {m.studio_book_picker_next({}, { locale })}
                </Button>
              ) : null}
            </>
          ) : null}
          <div className="studio-action-row">
            {state.kind === 'failed' ? (
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                disabled={disabled}
                onClick={() => void picker.retry()}
              >
                {m.own_drafts_retry({}, { locale })}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              disabled={disabled || busy}
              onClick={() => void picker.restart()}
            >
              {m.own_drafts_restart({}, { locale })}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              onClick={() => {
                returnFocus.current = true;
                picker.close();
              }}
            >
              {m.action_cancel({}, { locale })}
            </Button>
          </div>
        </section>
      ) : null}
    </div>
  );
}

function DraftPickerRow({
  postId,
  peers,
  title,
  status,
  savedAt,
  disabled,
  onSelect,
}: {
  postId: string;
  peers: readonly string[] | undefined;
  title: string;
  status: string;
  savedAt: string;
  disabled: boolean;
  onSelect(): void;
}) {
  const id = useId();
  const locale = getLocale();
  return (
    <li className="min-w-0">
      <Button
        type="button"
        variant="ghost"
        className="ui-control min-w-0 text-start"
        aria-describedby={`${id}-status ${id}-saved${peers ? ' ' + id + '-reference' : ''}`}
        disabled={disabled}
        onClick={onSelect}
      >
        {title}
      </Button>
      <span id={`${id}-status`} className="studio-help">
        {status}
      </span>
      <time id={`${id}-saved`} className="studio-help studio-break" dateTime={savedAt}>
        {new Date(savedAt).toLocaleString(locale)}
      </time>
      {peers && (
        <span id={id + '-reference'}>
          <ResourceIdentifier value={postId} peers={peers} locale={locale} label={title} />
        </span>
      )}
    </li>
  );
}
