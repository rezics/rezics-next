import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLocation } from '@tanstack/react-router';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Alert, AlertDescription, AlertTitle } from '@rezics/ui/shadcn/alert';
import { Button } from '@rezics/ui/shadcn/button';
import {
  ContentSection,
  ContentSectionBody,
  ContentSectionDescription,
  ContentSectionHeader,
  ContentSectionTitle,
} from '@rezics/ui/content-section';
import { FormActions, FormFields, FormSection } from '@rezics/ui/form-layout';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import {
  profileChanges,
  profileHasLocalPreview,
  profilePatchAdmitted,
  profileFieldAdmitted,
  type ProfilePatch,
} from './profile-model';
import {
  ProfileEditor,
  profileForScope,
  profileFieldErrors,
  type ProfileScope,
  type ProfileEditorState,
} from './profile-write';
import { useProfileEditor } from './profile-write-query';
import { ProfileAvatar, useProfileAvatarUpload } from './profile-avatar';
import { useSettingsOperationAdmission } from './adapters/shell';
import { newProfileLinks } from './profile-showcase';
import { availableLink, useProfileShowcase } from './profile-showcase-view';
import { ShowcaseDrafts } from './profile-showcase-drafts';
import { GuestLinks, LinkList } from './profile-showcase-review';
import { ProfileLinks } from './profile-links';
import { useAccounts } from './managed-account-capabilities';
import { ProfilePreview } from './profile-preview';
import { ProfileNavigation, useProfileNavigationUpload } from './profile-navigation';
import { usePreferenceRetry } from './preferences';
import { useSettingsSectionFocus } from './settings-return-context';
import type { SettingsContentPort } from './ports/content';

function profileError(scope: ProfileScope, failure: ProfileEditorState['failure']) {
  const activity = scope === 'views';
  if (failure?.status === 403 && failure.code === 'platform_closed')
    return activity ? m.settings_public_activity_closed() : m.settings_profile_save_closed();
  if (failure?.status === 400 || failure?.status === 422)
    return activity ? m.settings_public_activity_invalid() : m.settings_profile_invalid_error();
  if (failure?.status === 401 || failure?.status === 403)
    return activity ? m.settings_public_activity_denied() : m.settings_profile_edit_denied();
  if (failure?.status === 409)
    return activity ? m.settings_public_activity_conflict() : m.settings_profile_save_conflict();
  return activity ? m.settings_public_activity_unavailable() : m.settings_profile_save_unavailable();
}

function profileRecovery(state: ProfileEditorState, scope: ProfileScope) {
  if (state.readStatus === 'failed' || state.phase === 'unavailable' || state.readAuthority === 'denied') return 'read';
  return state.scope === scope && ['uncertain', 'refused', 'review'].includes(state.phase) ? 'save' : null;
}

export function ProfileFeedback({
  editor,
  scope,
  writable = true,
  readable,
  showReaderReload = false,
}: {
  editor: ProfileEditor;
  scope: ProfileScope;
  writable?: boolean;
  readable?: boolean;
  showReaderReload?: boolean;
}) {
  const state = useSyncExternalStore(editor.subscribe, editor.snapshot, editor.snapshot);
  const commandWaiting = usePreferenceRetry(undefined, state.commandRetryAt);
  const readWaiting = usePreferenceRetry(undefined, state.readRetryAt);
  const canRead = readable ?? writable;
  const busy = state.phase === 'saving' || state.phase === 'reloading';
  const denied = state.readAuthority === 'denied';
  const recovery = profileRecovery(state, scope);
  const unavailable = recovery === 'read';
  const reviewing = state.phase === 'review' && !unavailable && writable && state.editing !== null;
  const checked = state.phase === 'uncertain' && !unavailable && !state.failure && !state.readRetryAt;
  const uncertainScope = state.attempt?.scope ?? state.scope;
  const commandWaitLabel = state.attempt
    ? uncertainScope === 'views'
      ? m.settings_public_activity_retry()
      : m.settings_profile_retry_save()
    : state.scope === 'views'
      ? m.settings_profile_save_activity()
      : m.settings_profile_save();
  const uncertain =
    uncertainScope === 'views' ? m.settings_public_activity_unknown() : m.settings_profile_save_unknown();
  return (
    <div className="space-y-3">
      {state.phase === 'loading' ? <p role="status">{m.settings_profile_loading()}</p> : null}
      {state.phase === 'saving' && state.scope === scope ? (
        <p role="status" className={scope === 'profile' ? 'sr-only' : undefined}>
          {m.settings_saving()}
        </p>
      ) : null}
      {state.phase === 'reloading' ? (
        <p role="status">
          {state.readStatus === 'confirming' ? m.settings_profile_confirming() : m.settings_profile_checking()}
        </p>
      ) : null}
      {state.phase === 'saved' && state.scope === scope ? <p role="status">{m.settings_saved()}</p> : null}
      {commandWaiting ? (
        <p role="status">
          {commandWaitLabel}: {m.settings_retry_wait()}
        </p>
      ) : null}
      {readWaiting ? (
        <p role="status">
          {m.settings_profile_reload_current()}: {m.settings_retry_wait()}
        </p>
      ) : null}
      {recovery ? (
        <Alert
          variant={reviewing ? 'default' : 'destructive'}
          data-response-status={state.failure?.status}
          data-response-code={state.failure?.code}
          data-retry-after={state.failure?.retryAfter}
        >
          <AlertTitle>
            {unavailable
              ? m.settings_profile_error_title()
              : scope === 'views'
                ? m.settings_public_activity_error_title()
                : m.settings_profile_save_error_title()}
          </AlertTitle>
          <AlertDescription>
            <p>
              {unavailable
                ? state.failure?.status === 403 && state.failure.code === 'platform_closed'
                  ? m.settings_profile_read_closed()
                  : denied
                    ? m.settings_profile_read_denied()
                    : m.settings_profile_read_failed()
                : state.failure
                  ? profileError(scope, state.failure)
                  : state.phase === 'uncertain'
                    ? uncertain
                    : m.settings_profile_review_needed()}
            </p>
            {state.acknowledged ? (
              <p>{m.settings_profile_acknowledged_stale()}</p>
            ) : state.attempt && (unavailable || state.failure) ? (
              <p>{uncertain}</p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {state.attempt && !state.acknowledged ? (
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control"
                  disabled={!writable || busy || commandWaiting}
                  onClick={() => void editor.retry()}
                >
                  {uncertainScope === 'views' ? m.settings_public_activity_retry() : m.settings_profile_retry_save()}
                </Button>
              ) : null}
              {!reviewing && !checked ? (
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control"
                  disabled={!canRead || busy || readWaiting}
                  onClick={() => void editor.reload()}
                >
                  {m.settings_profile_reload_current()}
                </Button>
              ) : null}
              {!reviewing && state.draft && !state.attempt ? (
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control"
                  disabled={!writable || busy || denied}
                  onClick={() => editor.review()}
                >
                  {m.settings_profile_review_draft()}
                </Button>
              ) : null}
            </div>
          </AlertDescription>
        </Alert>
      ) : null}
      {showReaderReload && canRead && !writable && !recovery ? (
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          disabled={busy || readWaiting}
          onClick={() => void editor.reload()}
        >
          {m.settings_profile_reload_current()}
        </Button>
      ) : null}
    </div>
  );
}

export function PublishedProfileActions({ state }: { state: ProfileEditorState }) {
  const { PublishedProfile } = useAccounts();
  const accountId = state.known?.accountId;
  if (
    !PublishedProfile ||
    !accountId ||
    state.known?.kind !== 'actor' ||
    state.readAuthority !== 'allowed' ||
    state.editing?.viewer.accountId !== accountId ||
    state.editing.target.accountId !== accountId ||
    state.publishedHandle === undefined ||
    state.attempt ||
    state.readStatus ||
    state.failure ||
    !['idle', 'saved', 'review'].includes(state.phase)
  )
    return null;
  return <PublishedProfile accountId={accountId} handle={state.publishedHandle} />;
}

export function ProfileSection({ content }: { content: SettingsContentPort }) {
  const location = useLocation();
  const { editor, readable, writable, isCurrent, observationKey } = useProfileEditor(content.mediaFailure);
  const previewActive = new URL(location.publicHref, 'https://rezics.local').hash === '#profile';
  return (
    <ProfileNavigation editor={editor} writable={writable} isCurrent={isCurrent}>
      <ProfileCard
        key={observationKey}
        editor={editor}
        writable={writable}
        readable={readable}
        previewActive={previewActive}
        content={content}
      />
    </ProfileNavigation>
  );
}

export function ProfileCard({
  editor,
  writable = true,
  readable,
  previewActive = false,
  delegated = false,
  content,
}: {
  editor: ProfileEditor;
  writable?: boolean;
  readable?: boolean;
  previewActive?: boolean;
  delegated?: boolean;
  content: SettingsContentPort;
}) {
  const state = useSyncExternalStore(editor.subscribe, editor.snapshot, editor.snapshot);
  const commandWaiting = usePreferenceRetry(undefined, state.commandRetryAt);
  const readWaiting = usePreferenceRetry(undefined, state.readRetryAt);
  const sectionFocus = useSettingsSectionFocus();
  const canRead = readable ?? writable;
  const profile = canRead && state.readAuthority === 'allowed' ? state.draft : null;
  const ids = useId();
  const [validationAttempt, setValidationAttempt] = useState(0);
  const controls = useRef<Record<string, HTMLElement | null>>({});
  const pendingFocus = useRef<string | undefined>(undefined);
  const submittedDraft = useRef<typeof profile>(null);
  const validationErrors = profile ? profileFieldErrors(profile) : {};
  const errors = profile && validationAttempt > 0 ? validationErrors : {};
  const rememberFocus = (field: 'displayName' | 'biography' | 'avatar' | 'links') => {
    if (editor.canWrite()) editor.lastFocus = field;
  };
  useEffect(() => {
    const field = pendingFocus.current;
    pendingFocus.current = undefined;
    if (field && editor.canWrite()) (controls.current[field] ?? document.getElementById(`${ids}-${field}`))?.focus();
  }, [editor, validationAttempt]);
  useLayoutEffect(() => {
    const field = editor.pendingReturnFocus;
    if (!field || !profile) return;
    const node = controls.current[field] ?? document.getElementById(`${ids}-${field}`);
    if (!(node instanceof HTMLElement)) return;
    node.setAttribute('data-settings-return-focus', '');
    if (node.closest('[inert]')) return;
    editor.pendingReturnFocus = undefined;
    if (sectionFocus !== 'pointer') node.focus();
  }, [editor, ids, profile, sectionFocus, state.draft, state.known]);
  const busy = state.phase === 'saving' || state.phase === 'reloading';
  const unreadable = !canRead || state.readAuthority !== 'allowed' || state.phase === 'unavailable';
  const closed = !writable || unreadable;
  // Media only accepts uploads to the viewer's own container. Profile separately admits removing a saved reference.
  const avatar = useProfileAvatarUpload(editor, unreadable || delegated, content.avatar);
  useProfileNavigationUpload(avatar.controller);
  const uploading = avatar.blocked;
  const profilePatch: ProfilePatch =
    profile && state.known ? profileChanges(state.known, profileForScope(state.known, profile, 'profile')) : {};
  const personal =
    !delegated &&
    profile?.kind === 'actor' &&
    state.editing?.viewer.accountId === profile.accountId &&
    state.editing.target.accountId === profile.accountId;
  const [review, setReview] = useState<ProfileEditorState>();
  const submit = useRef<HTMLButtonElement>(null);
  const changed = Object.keys(profilePatch).length > 0;
  const admitted = (field: 'displayName' | 'biography' | 'avatar' | 'links') =>
    profileFieldAdmitted(field, state.editing);
  const showcase = useProfileShowcase(
    profile?.accountId ?? '',
    profile?.links ?? [],
    useSettingsOperationAdmission('collection.get'),
    'editor',
  );
  // A refusal during preflight supersedes the titles from review, even when no PATCH was sent.
  const rejectedLinks = state.scope === 'profile' && state.failure?.status === 422;
  useLayoutEffect(() => {
    if (rejectedLinks) showcase.retry();
  }, [rejectedLinks, showcase.retry]);
  const guestLinks =
    personal && profile ? (
      <GuestLinks links={profile.links} showcase={showcase} errors={validationErrors} />
    ) : undefined;
  const added = newProfileLinks(profilePatch.links ?? [], state.known?.links ?? []);
  const blocked = profile?.links.some((link, index) => added.includes(link) && !availableLink(showcase.rows[index]));
  const canSubmitPatch = changed && !blocked && profilePatchAdmitted(profilePatch, state.editing);
  const justSaved = state.phase === 'saved' && state.scope === 'profile';
  const localPreview = profileHasLocalPreview(changed, !!avatar.state.url, state.attempt, state.acknowledged);
  const errorMessage = (field: string) =>
    errors[field] === 'text'
      ? m.settings_profile_text_limit()
      : errors[field] === 'label'
        ? m.settings_profile_label_limit()
        : errors[field] === 'links'
          ? m.settings_profile_links_limit()
          : m.settings_profile_https_link();
  const fieldLabel = (field: string) => {
    if (field === 'displayName') return m.settings_profile_display_name();
    if (field === 'biography') return m.settings_profile_biography();
    if (field === 'links') return m.settings_profile_links();
    const [kind, index] = field.split('-');
    return m.settings_profile_link_field({
      number: Number(index) + 1,
      field: kind === 'label' ? m.settings_profile_link_label() : m.settings_profile_link_url(),
    });
  };
  const fieldError = (field: string) =>
    errors[field] ? (
      <p id={`${ids}-${field}-error`} className="text-sm text-destructive">
        {errorMessage(field)}
      </p>
    ) : null;
  return (
    <ContentSection>
      <ContentSectionHeader>
        <ContentSectionTitle>
          <h2>{m.settings_profile_heading()}</h2>
        </ContentSectionTitle>
        <ContentSectionDescription>{m.settings_profile_text()}</ContentSectionDescription>
      </ContentSectionHeader>
      <ContentSectionBody className="space-y-4">
        {!justSaved && <ProfileFeedback editor={editor} scope="profile" writable={writable} readable={canRead} />}
        {previewActive && profile && !justSaved && <PublishedProfileActions state={state} />}
        {profile ? (
          <form
            className="space-y-5"
            noValidate
            aria-busy={busy || uploading}
            onSubmit={(event) => {
              event.preventDefault();
              if (closed || blocked || !editor.canWrite()) return;
              const invalidFields = Object.keys(profileFieldErrors(profile));
              if (invalidFields.length) {
                submittedDraft.current = profile;
                pendingFocus.current = invalidFields[0];
                setValidationAttempt((attempt) => attempt + 1);
                return;
              }
              if (uploading || busy || state.attempt || commandWaiting || !canSubmitPatch) return;
              if (personal && profilePatch.links) {
                setReview(state);
                showcase.retry();
                return;
              }
              void editor.submit('profile');
            }}
          >
            {Object.keys(errors).length ? (
              <Alert variant="destructive" role="group" aria-labelledby={`${ids}-validation-summary`}>
                <AlertTitle
                  key={validationAttempt}
                  id={`${ids}-validation-summary`}
                  // Only an explicit invalid submission announces; edits update the links quietly.
                  role={submittedDraft.current === profile ? 'alert' : undefined}
                  aria-atomic="true"
                >
                  {m.settings_profile_validation_summary()}
                </AlertTitle>
                <AlertDescription>
                  <ul>
                    {Object.keys(errors).map((field) => (
                      <li key={field}>
                        <a
                          href={`#${ids}-${field}`}
                          className="block content-center rounded-sm py-2 break-words underline focus-visible:outline-2 focus-visible:outline-offset-2"
                          onClick={(event) => {
                            event.preventDefault();
                            if (!editor.canWrite()) return;
                            (controls.current[field] ?? document.getElementById(`${ids}-${field}`))?.focus();
                          }}
                        >
                          {fieldLabel(field)}: {errorMessage(field)}
                        </a>
                      </li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            ) : null}
            <FormSection>
              <FormFields
                className={
                  !delegated
                    ? 'sm:grid-cols-1 lg:grid-cols-[minmax(0,3fr)_minmax(14rem,2fr)] lg:gap-6'
                    : 'sm:grid-cols-1'
                }
              >
                <div className="grid min-w-0 gap-4">
                  <Field className="min-w-0" data-invalid={!!errors.displayName}>
                    <FieldLabel htmlFor={`${ids}-displayName`}>{m.settings_profile_display_name()}</FieldLabel>
                    <Input
                      id={`${ids}-displayName`}
                      ref={(control) => {
                        controls.current.displayName = control;
                      }}
                      value={profile.displayName ?? ''}
                      maxLength={4096}
                      disabled={closed || !admitted('displayName')}
                      aria-invalid={!!errors.displayName}
                      aria-describedby={errors.displayName ? `${ids}-displayName-error` : undefined}
                      onFocus={() => rememberFocus('displayName')}
                      onChange={(event) => editor.edit({ displayName: event.target.value || null })}
                    />
                    {fieldError('displayName')}
                  </Field>
                  <Field className="min-w-0" data-invalid={!!errors.biography}>
                    <FieldLabel htmlFor={`${ids}-biography`}>{m.settings_profile_biography()}</FieldLabel>
                    <Textarea
                      id={`${ids}-biography`}
                      ref={(control) => {
                        controls.current.biography = control;
                      }}
                      value={profile.biography ?? ''}
                      rows={6}
                      maxLength={4096}
                      disabled={closed || !admitted('biography')}
                      aria-invalid={!!errors.biography}
                      aria-describedby={errors.biography ? `${ids}-biography-error` : undefined}
                      onFocus={() => rememberFocus('biography')}
                      onChange={(event) => editor.edit({ biography: event.target.value || null })}
                    />
                    {fieldError('biography')}
                  </Field>
                </div>
                {(!delegated || (state.known?.avatar && admitted('avatar'))) && (
                  <div
                    id={`${ids}-avatar`}
                    ref={(control) => {
                      controls.current.avatar = control;
                    }}
                    className={
                      delegated
                        ? 'flex min-w-0 flex-wrap items-center gap-3'
                        : 'min-w-0 border-t pt-4 lg:border-s lg:border-t-0 lg:ps-6 lg:pt-0'
                    }
                    onFocusCapture={() => rememberFocus('avatar')}
                  >
                    {delegated ? (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          className="ui-control"
                          disabled={closed || busy || !!state.attempt}
                          onClick={() => editor.edit({ avatar: profile.avatar ? null : (state.known?.avatar ?? null) })}
                        >
                          {profile.avatar ? m.settings_profile_remove_avatar() : m.rm_edit_undo()}
                        </Button>
                        <span role="status" className="text-sm text-muted-foreground">
                          {profile.avatar ? null : m.settings_profile_avatar_removal()}
                        </span>
                      </>
                    ) : (
                      <ProfileAvatar
                        avatar={profile.avatar}
                        known={state.known?.avatar ?? null}
                        upload={avatar}
                        mediaSource={content.coverSrc}
                        disabled={unreadable || busy || !!state.attempt}
                        referenceDisabled={closed || busy || !!state.attempt || !admitted('avatar')}
                        saving={state.phase === 'saving' || state.phase === 'reloading' || state.phase === 'uncertain'}
                      />
                    )}
                  </div>
                )}
              </FormFields>
            </FormSection>
            <FormSection
              id={`${ids}-links`}
              ref={(control) => {
                controls.current.links = control;
              }}
              title={m.settings_profile_links()}
              headingLevel={3}
              role="group"
              tabIndex={-1}
              aria-invalid={!!errors.links}
              aria-describedby={errors.links ? `${ids}-links-error` : undefined}
              className="focus-visible:outline-2 focus-visible:outline-offset-2"
              onFocusCapture={() => rememberFocus('links')}
            >
              {fieldError('links')}
              <ProfileLinks
                drafts={
                  personal && state.known && !closed && !busy && !state.attempt && admitted('links') ? (
                    <ShowcaseDrafts key={profile.accountId} saved={state.known} draft={profile} editor={editor} />
                  ) : undefined
                }
                showcase={showcase}
                links={profile.links}
                disabled={closed || !admitted('links')}
                onChange={(links) => editor.edit({ links })}
                ids={ids}
                errors={errors}
                fieldError={fieldError}
              />
            </FormSection>
            {previewActive && profile && !closed ? (
              <ProfilePreview
                accountId={profile.accountId}
                kind={profile.kind}
                displayName={profile.displayName}
                biography={profile.biography}
                avatar={profile.avatar}
                localAvatarUrl={avatar.state.url}
                mediaSource={content.coverSrc}
                hasUnsavedChanges={localPreview}
                guestLinks={guestLinks}
                links={profile.links.slice(0, 5).map((link, index) => ({
                  label: link.label,
                  url: link.url,
                  valid:
                    availableLink(showcase.rows[index]) &&
                    !validationErrors[`label-${index}`] &&
                    !validationErrors[`url-${index}`],
                }))}
              />
            ) : null}
            {justSaved && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm font-medium">
                <ProfileFeedback editor={editor} scope="profile" writable={writable} readable={canRead} />
                {previewActive && <PublishedProfileActions state={state} />}
              </div>
            )}
            <FormActions className="justify-between gap-y-3">
              <div className="min-w-0 space-y-1 text-sm">
                <div role="status" aria-live="polite" aria-atomic="true" className="font-medium">
                  {changed && !closed && !busy && !state.attempt && state.phase !== 'uncertain'
                    ? m.settings_profile_unsaved()
                    : null}
                </div>
                {!justSaved && !closed && !changed && !state.attempt && !busy ? (
                  <p className="max-w-prose text-muted-foreground">{m.settings_profile_save_help()}</p>
                ) : null}
              </div>
              <div className="flex min-w-0 flex-wrap gap-2">
                <Button
                  ref={submit}
                  type="submit"
                  className="ui-control"
                  disabled={closed || busy || uploading || !!state.attempt || commandWaiting || !canSubmitPatch}
                >
                  {state.phase === 'saving' && state.scope === 'profile'
                    ? m.settings_saving()
                    : m.settings_profile_save()}
                </Button>
                {state.phase !== 'saved' && !profileRecovery(state, 'profile') ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="ui-control"
                    disabled={!canRead || busy || readWaiting}
                    onClick={() => void editor.reload()}
                  >
                    {m.settings_profile_reload_current()}
                  </Button>
                ) : null}
              </div>
            </FormActions>
            {personal && profilePatch.links && state.known && (
              <ResponsiveDialog
                open={review === state && !closed}
                onOpenChange={(open) => {
                  if (!open) setReview(undefined);
                }}
                finalFocus={() => submit.current ?? false}
                title={m.profile_showdraft_review()}
                description={m.profile_showdraft_disclosure()}
                closeLabel={m.action_cancel()}
                className="sm:max-w-3xl"
              >
                {review === state && (
                  <div className="grid min-w-0 gap-4 text-sm">
                    <div className="grid min-w-0 gap-5 sm:grid-cols-2">
                      <LinkList title={m.profile_showdraft_saved()} links={state.known.links} />
                      <LinkList title={m.profile_showdraft_live()} links={profile.links} showcase={showcase} />
                    </div>
                    {(profilePatch.displayName !== undefined ||
                      profilePatch.biography !== undefined ||
                      profilePatch.avatar !== undefined) && (
                      <p>
                        {m.profile_showdraft_other()}{' '}
                        {[
                          profilePatch.displayName !== undefined && m.settings_profile_display_name(),
                          profilePatch.biography !== undefined && m.settings_profile_biography(),
                          profilePatch.avatar !== undefined && m.settings_profile_avatar(),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                    <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
                      <Button
                        type="button"
                        variant="outline"
                        className="ui-control"
                        onClick={() => setReview(undefined)}
                      >
                        {m.settings_profile_stay()}
                      </Button>
                      <Button
                        type="button"
                        className="ui-control"
                        disabled={closed || busy || uploading || !!state.attempt || commandWaiting || !canSubmitPatch}
                        onClick={() => {
                          if (editor.snapshot() !== review || !editor.canWrite()) return;
                          setReview(undefined);
                          void editor.submit('profile');
                        }}
                      >
                        {m.profile_showdraft_publish()}
                      </Button>
                    </div>
                  </div>
                )}
              </ResponsiveDialog>
            )}
          </form>
        ) : null}
      </ContentSectionBody>
    </ContentSection>
  );
}
