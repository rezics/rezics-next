// Use one guest clock. Measure the returned demo signals at the browser, avoiding
// an assumed host clock offset and any access to a microphone or local display.
export async function responseTime(
  video: HTMLVideoElement,
  stream: MediaStream,
  signal: AbortSignal,
  pulse: () => void,
) {
  const audio = new AudioContext();
  const sample = document.createElement('canvas');
  sample.width = sample.height = 1;
  const pixel = sample.getContext('2d', { willReadFrequently: true })!;
  try {
    const analyser = audio.createAnalyser();
    analyser.fftSize = 2048;
    audio.createMediaStreamSource(stream).connect(analyser);
    await audio.resume();
    signal.throwIfAborted();
    if (video.readyState < 2) throw Error();
    const samples = new Float32Array(analyser.fftSize);
    const started = performance.now();
    let sound: number | undefined, picture: number | undefined;
    pulse();
    while (performance.now() - started < 2500 && (sound === undefined || picture === undefined)) {
      await new Promise((resolve) => window.setTimeout(resolve, 8));
      signal.throwIfAborted();
      if (sound === undefined) {
        analyser.getFloatTimeDomainData(samples);
        if (samples.some((value) => Math.abs(value) > 0.003)) sound = Math.round(performance.now() - started);
      }
      if (picture === undefined && video.readyState >= 2) {
        pixel.drawImage(video, video.videoWidth / 2, video.videoHeight * 0.065, 1, 1, 0, 0, 1, 1);
        if (pixel.getImageData(0, 0, 1, 1).data[0]! > 215) picture = Math.round(performance.now() - started);
      }
    }
    return { sound, picture };
  } finally {
    await audio.close();
  }
}

export type ResponseTime = Awaited<ReturnType<typeof responseTime>>;
