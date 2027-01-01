import { desktopCapturer, dialog, type BrowserWindow, type Session, type WebFrameMain } from 'electron';

/** Keep window names and thumbnails in the native picker. Never fall back to the first source or a monitor. */
async function chooseWindow(window: BrowserWindow) {
  const own = window.getMediaSourceId();
  const sources = (
    await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 240, height: 135 } })
  ).filter((source) => source.id !== own && source.id.startsWith('window:'));
  let index = 0;
  while (sources.length && !window.isDestroyed()) {
    const source = sources[index]!;
    const { response } = await dialog.showMessageBox(window, {
      type: 'question',
      title: 'Choose one window',
      message: 'Allow silent capture of this window?',
      detail: `Window ${index + 1} of ${sources.length}\n${source.name.replace(/[\p{Cc}\p{Bidi_Control}]/gu, ' ').slice(0, 200)}`,
      ...(source.thumbnail.isEmpty() ? {} : { icon: source.thumbnail }),
      buttons:
        sources.length > 1
          ? ['Cancel', 'Use this window', 'Next window', 'Previous window']
          : ['Cancel', 'Use this window'],
      defaultId: 0,
      cancelId: 0,
    });
    if (response === 0) return null;
    if (response === 1) return source;
    index = (index + (response === 2 ? 1 : -1) + sources.length) % sources.length;
  }
  return null;
}

export function installWindowPicker(session: Session, current: () => BrowserWindow | null, renderer: string) {
  let picking = false;
  function live(frame: WebFrameMain | null) {
    const window = current();
    return window &&
      !window.isDestroyed() &&
      frame &&
      !frame.isDestroyed() &&
      !frame.detached &&
      frame.url === renderer &&
      frame === window.webContents.mainFrame
      ? window
      : null;
  }
  session.setPermissionCheckHandler(() => false);
  session.setPermissionRequestHandler((view, permission, reply, details) => {
    const window = current();
    if (
      !window ||
      window.isDestroyed() ||
      view !== window.webContents ||
      permission !== 'display-capture' ||
      !details.isMainFrame ||
      details.requestingUrl !== renderer ||
      !('mediaTypes' in details) ||
      details.mediaTypes?.length !== 1 ||
      details.mediaTypes[0] !== 'video'
    )
      return reply(false);
    const frame = view.mainFrame;
    if (!live(frame)) return reply(false);
    // Electron also routes legacy display requests here. Never silently grant persistent access.
    void dialog
      .showMessageBox(window, {
        title: 'Allow display capture?',
        message: 'Allow Library to request silent display video this time?',
        buttons: ['Cancel', 'Allow once'],
        cancelId: 0,
        defaultId: 0,
      })
      .then(
        ({ response }) => reply(response === 1 && !!live(frame)),
        () => reply(false),
      );
  });
  session.setDisplayMediaRequestHandler((request, reply) => {
    const frame = request.frame;
    const window = live(frame);
    if (picking || !window || !request.userGesture || !request.videoRequested || request.audioRequested)
      return reply(null);
    picking = true;
    void chooseWindow(window)
      .then(
        (source) => {
          reply(source && live(frame) === window ? { video: source } : null);
        },
        () => reply(null),
      )
      .finally(() => {
        picking = false;
      });
  });
}
