import type { DesktopLanguage } from './native-words';

export const shellScheme = 'rezics-desktop-shell';
export const shellOrigin = `${shellScheme}://app`;
export const shellUrl = `${shellOrigin}/`;
export const backChannel = 'rezics-desktop:back';
export const retryChannel = 'rezics-desktop:retry';
export const downloadsChannel = 'rezics-desktop:downloads';
export const pasteChannel = 'rezics-desktop:paste';
export const openLinkChannel = 'rezics-desktop:open-link';
export const cancelLinkChannel = 'rezics-desktop:cancel-link';
export const shellStateChannel = 'rezics-desktop:shell-state';

export type ShellState = {
  webOrigin: string;
  locale?: DesktopLanguage;
  entry: boolean;
  recovery: boolean;
  canGoBack: boolean;
  workspace?: string;
  downloads?: boolean;
};

export type DesktopShell = {
  back(): Promise<void>;
  retry(): Promise<void>;
  downloads?(): Promise<void>;
  paste(): Promise<void>;
  openLink(link: string): Promise<boolean>;
  cancelLink(): Promise<void>;
  onState(listener: (state: ShellState) => void): void;
};
