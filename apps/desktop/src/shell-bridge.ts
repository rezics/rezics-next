export const shellScheme = 'rezics-desktop-shell';
export const shellOrigin = `${shellScheme}://app`;
export const shellUrl = `${shellOrigin}/`;
export const retryChannel = 'rezics-desktop:retry';
export const openSubjectChannel = 'rezics-desktop:open-subject';
export const cancelSubjectChannel = 'rezics-desktop:cancel-subject';
export const showSubjectEntryChannel = 'rezics-desktop:show-subject-entry';

export type DesktopShell = {
  retry(): Promise<void>;
  openSubject(link: string): Promise<boolean>;
  cancelSubject(): Promise<void>;
  onSubjectEntry(listener: (visible: boolean) => void): void;
};
