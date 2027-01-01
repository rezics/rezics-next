type Purpose = 'remote' | 'clips';

export class WindowCaptureBusy extends Error {
  constructor(readonly active: Purpose) {
    super('Finish the current window capture first.');
  }
}

type Capture = { purpose: Purpose; stream?: MediaStream };
let current: Capture | undefined;

/** Reserve the picker and its live track together. Never lend a local recording stream to remote play. */
export async function requestVideoWindow(purpose: Purpose, pick?: () => Promise<MediaStream>): Promise<MediaStream> {
  // stop() ends the track synchronously without dispatching an ended event.
  if (current && (!current.stream || current.stream.getTracks().some((track) => track.readyState === 'live')))
    throw new WindowCaptureBusy(current.purpose);
  const owner: Capture = { purpose };
  current = owner;
  const release = () => {
    if (current === owner) current = undefined;
  };
  try {
    const stream = await (pick
      ? pick()
      : navigator.mediaDevices.getDisplayMedia({
          audio: false,
          video: purpose === 'remote' ? true : { frameRate: { ideal: 24, max: 30 }, width: { ideal: 1280 } },
        }));
    const tracks = stream.getTracks();
    const track = tracks[0];
    const surface = track?.getSettings().displaySurface;
    if (
      tracks.length !== 1 ||
      track?.kind !== 'video' ||
      track.readyState !== 'live' ||
      (surface !== 'window' && (surface !== undefined || (!pick && location.protocol !== 'rezics-library:')))
    ) {
      tracks.forEach((track) => track.stop());
      throw new Error('Choose one window without audio.');
    }
    owner.stream = stream;
    track.addEventListener('ended', release, { once: true });
    stream.addEventListener('inactive', release, { once: true });
    return stream;
  } catch (error) {
    release();
    throw error;
  }
}
