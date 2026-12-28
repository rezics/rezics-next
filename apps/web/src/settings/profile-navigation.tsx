import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { SettingsNavigationProvider, useSettingsNavigationOwner } from './reading-navigation';
import { useSettingsNavigationDraft } from './ports/navigation-draft';
import { profileChanges } from './profile-model';
import type { ProfileAvatarUpload } from './profile-avatar-upload';
import type { ProfileEditor, ProfileEditorState, ProfileScope } from './profile-write';
import { useSettingsProfileReturn } from './settings-return-context';
import { captureProfileReturn } from './settings-return';

type UploadState = ReturnType<ProfileAvatarUpload['snapshot']>;
const noUpload = { phase: 'idle', url: null } as const;
const noSubscription = () => () => {};
const currentViewer = () => true;

/** The shared profile/view draft, original command and local image all belong to this mounted editor. */
export function profileNeedsNavigationDecision(
  state: ProfileEditorState,
  upload: UploadState = noUpload,
  scope?: ProfileScope,
) {
  if (state.attempt && (!scope || state.attempt.scope === scope)) return true;
  if (scope !== 'views' && (upload.url || upload.phase === 'uploading' || upload.phase === 'error')) return true;
  if (!state.known || !state.draft) return false;
  return Object.keys(profileChanges(state.known, state.draft)).some((field) => {
    const activity = field === 'publicViews' || field === 'speakersListed';
    return !scope || (scope === 'views' ? activity : !activity);
  });
}

// A card lends its existing upload controller to the one navigation owner; it never clears a visible preview.
const UploadContext = createContext<((upload: ProfileAvatarUpload) => () => void) | null>(null);

export function useProfileNavigationUpload(upload: ProfileAvatarUpload) {
  const register = useContext(UploadContext);
  useLayoutEffect(() => register?.(upload), [register, upload]);
}

export function ProfileNavigation({
  editor,
  writable = true,
  isCurrent = currentViewer,
  children,
}: {
  editor: ProfileEditor;
  writable?: boolean;
  isCurrent?: () => boolean;
  children: ReactNode;
}) {
  const owner = useSettingsNavigationOwner();
  const content = (
    <ProfileNavigationRegistration editor={editor} writable={writable} isCurrent={isCurrent}>
      {children}
    </ProfileNavigationRegistration>
  );
  return owner ? content : <SettingsNavigationProvider>{content}</SettingsNavigationProvider>;
}

// Either section can mount first. Profile can also restore activity choices from a Watch return.
export function usePublicActivityNavigation(editor: ProfileEditor, writable: boolean, isCurrent: () => boolean) {
  const navigation = useSettingsNavigationOwner();
  const state = useSyncExternalStore(editor.subscribe, editor.snapshot, editor.snapshot);
  useLayoutEffect(
    () =>
      editor.subscribe(() => {
        if (editor.isActive() && isCurrent()) return;
        // Cancel an outstanding departure before the dirty-state refresh could release its old destination.
        if (navigation?.blocked) navigation.stay();
        navigation?.refresh();
      }),
    [editor, isCurrent, navigation],
  );
  useSettingsNavigationDraft(
    'public-activity',
    writable && isCurrent() && profileNeedsNavigationDecision(state, noUpload, 'views'),
    () => writable && isCurrent() && profileNeedsNavigationDecision(editor.snapshot(), noUpload, 'views'),
    editor,
  );
  return state;
}

function ProfileNavigationRegistration({
  editor,
  writable,
  isCurrent,
  children,
}: {
  editor: ProfileEditor;
  writable: boolean;
  isCurrent: () => boolean;
  children: ReactNode;
}) {
  const state = usePublicActivityNavigation(editor, writable, isCurrent);
  const [upload, setUpload] = useState<ProfileAvatarUpload | null>(null);
  const uploadState = useSyncExternalStore(
    upload?.subscribe ?? noSubscription,
    upload?.snapshot ?? (() => noUpload),
    () => noUpload,
  );
  const register = useCallback((controller: ProfileAvatarUpload) => {
    setUpload(controller);
    return () => setUpload((current) => (current === controller ? null : current));
  }, []);
  const needsDecision = writable && isCurrent() && profileNeedsNavigationDecision(state, uploadState, 'profile');
  const shouldWarn = useCallback(
    () => writable && isCurrent() && profileNeedsNavigationDecision(editor.snapshot(), upload?.snapshot(), 'profile'),
    [editor, isCurrent, upload, writable],
  );
  useSettingsNavigationDraft('profile', needsDecision, shouldWarn, editor);
  const profileReturn = useSettingsProfileReturn();
  useLayoutEffect(() => {
    if (!profileReturn) return;
    return profileReturn.register(() => {
      if (!writable || !isCurrent()) return null;
      const captured = editor.captureReturn();
      return captured ? captureProfileReturn(captured.known, captured.draft, captured.lastFocus) : null;
    });
  }, [editor, isCurrent, profileReturn, writable]);
  useLayoutEffect(() => {
    if (!profileReturn?.snapshot || state.readAuthority !== 'allowed' || !state.known) return;
    profileReturn.consume(editor);
  }, [editor, profileReturn, state.known, state.readAuthority]);
  return <UploadContext.Provider value={register}>{children}</UploadContext.Provider>;
}
