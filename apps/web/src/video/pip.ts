import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';

type Preference = 'mini' | 'automatic';
const keys = { mini: 'rezics.video.miniplayer', automatic: 'rezics.video.automatic-pip' };
const observers = new Set<() => void>();
let supported = false;
const notify = () => observers.forEach((observer) => observer());
const subscribe = (observer: () => void) => {
  observers.add(observer);
  return () => {
    observers.delete(observer);
  };
};

function preference(name: Preference) {
  try {
    return localStorage.getItem(keys[name]) !== 'off';
  } catch {
    return true;
  }
}
let current: Record<Preference, boolean> | undefined;
function read() {
  return (current ??= { mini: preference('mini'), automatic: preference('automatic') });
}
function save(name: Preference, value: boolean) {
  current = { ...read(), [name]: value };
  try {
    localStorage.setItem(keys[name], value ? 'on' : 'off');
  } catch {
    // The choice still applies to this document when site storage is unavailable.
  }
  notify();
}
const defaults = { automatic: true, mini: true };

export function usePicturePreferences() {
  const values = useSyncExternalStore(subscribe, read, () => defaults);
  const nativeAutoSupported = useSyncExternalStore(
    subscribe,
    () => supported,
    () => false,
  );
  return {
    ...values,
    nativeAutoSupported,
    setAutomatic: (value: boolean) => save('automatic', value),
    setMini: (value: boolean) => save('mini', value),
  };
}

/** Only the app's active, full Video work owns the document Media Session action. */
export function usePictureInPicture(video: HTMLVideoElement | undefined, watch: boolean) {
  const [native, setNative] = useState(false);
  useLayoutEffect(() => {
    if (!video) return;
    const doc = video.ownerDocument;
    // The browser action is newer than the DOM library's MediaSessionAction union.
    const session = navigator.mediaSession as unknown as {
      setActionHandler(
        action: 'enterpictureinpicture',
        handler: ((info: { enterPictureInPictureReason?: string; reason?: string }) => void) | null,
      ): void;
    };
    let retired = false;
    let registered = false;
    let requested = false;
    let pauseTimer: number | undefined;
    const webkit = video as HTMLVideoElement & { webkitPresentationMode?: string };
    const inWindow = () =>
      doc.pictureInPictureElement === video || webkit.webkitPresentationMode === 'picture-in-picture';
    const pauseHidden = () => {
      if (doc.hidden && !inWindow()) video.pause();
    };
    const visible = () => {
      window.clearTimeout(pauseTimer);
      if (!doc.hidden || inWindow()) return;
      // A tab change can precede Chrome's media session action. Never request PiP
      // from visibilitychange: only the browser can grant an automatic transition.
      if (registered && read().automatic && !video.paused && !video.muted && video.volume)
        pauseTimer = window.setTimeout(pauseHidden, 1000);
      else pauseHidden();
    };
    const entered = () => {
      window.clearTimeout(pauseTimer);
      setNative(true);
    };
    const left = () => {
      setNative(false);
      // A return to the tab can deliver leavepictureinpicture before visibilitychange.
      window.clearTimeout(pauseTimer);
      if (doc.hidden) pauseTimer = window.setTimeout(pauseHidden, 250);
    };
    if (
      watch &&
      doc.pictureInPictureEnabled &&
      !video.disablePictureInPicture &&
      typeof video.requestPictureInPicture === 'function' &&
      session
    ) {
      try {
        session.setActionHandler('enterpictureinpicture', async (details) => {
          const reason = details.enterPictureInPictureReason ?? details.reason;
          const automatic = reason === 'contentoccluded' || (!reason && doc.hidden);
          if (retired || requested || !video.isConnected || doc.pictureInPictureElement || video.ended) return;
          if (automatic && (!read().automatic || video.paused || video.muted || !video.volume)) return;
          requested = true;
          try {
            await video.requestPictureInPicture();
          } catch {
            pauseHidden();
          } finally {
            requested = false;
          }
        });
        registered = supported = true;
        notify();
      } catch {
        // Some browsers expose Media Session without its PiP action.
      }
    }
    const modeChanged = () => (inWindow() ? entered() : left());
    video.addEventListener('webkitpresentationmodechanged', modeChanged);
    setNative(inWindow());
    video.addEventListener('enterpictureinpicture', entered);
    video.addEventListener('leavepictureinpicture', left);
    doc.addEventListener('visibilitychange', visible);
    return () => {
      retired = true;
      window.clearTimeout(pauseTimer);
      video.removeEventListener('webkitpresentationmodechanged', modeChanged);
      video.removeEventListener('enterpictureinpicture', entered);
      video.removeEventListener('leavepictureinpicture', left);
      doc.removeEventListener('visibilitychange', visible);
      if (registered) {
        session.setActionHandler('enterpictureinpicture', null);
        supported = false;
        notify();
      }
      if (doc.pictureInPictureElement === video) void doc.exitPictureInPicture().catch(() => {});
    };
  }, [video, watch]);

  useEffect(() => {
    if (!watch) return;
    const update = (event: StorageEvent) => {
      if (!event.key || Object.values(keys).includes(event.key)) {
        current = undefined;
        notify();
      }
    };
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, [watch]);
  return native;
}
