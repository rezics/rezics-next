export type ProtectedGamePreview = {
  ticket: string;
  platform: 'win32' | 'linux';
  executable: string;
  directory: string;
};

export interface ProtectedGameDesktopApi {
  reviewProtectedGame(id: string, requestId: string): Promise<ProtectedGamePreview>;
  discardProtectedGame(requestId: string): Promise<void>;
  launchProtectedGame(ticket: string, network: boolean): Promise<boolean>;
}

export function guestAccess(platform: ProtectedGamePreview['platform'], executable: string) {
  return platform === 'win32'
    ? [
        'Close any existing Sandbox first. Requires Windows 11 x64 with Windows Sandbox enabled.',
        `In the new Sandbox, open C:\\Game\\${executable} yourself. Choose C:\\Saves in the game to keep progress. Other guest changes are discarded.`,
        'Software graphics and sound output. No clipboard, microphone, camera or printers. Keep sharing settings unchanged. Close the whole Sandbox and confirm discard before ending the session here.',
      ]
    : [
        'Requires Debian-style Linux, Bubblewrap, Wayland, Python 3 and python3-seccomp. Only /game/saves persists. The rest of /game is read-only.',
        'Wayland can share the clipboard. The game can adjust sound controls. Audio and graphics support varies. Networking also permits listening on host ports.',
      ];
}

export const networkWarning = 'Allow host networking for this run, including the internet, LAN and local services';
