// Owns the webcam and the worker. Frames are never saved or sent anywhere.
import type { Landmark } from '../input/gestures';

export type CameraStatus =
  | 'Loading models' | 'Camera on' | 'Hand detected' | 'No hand'
  | 'Camera denied' | 'No camera found' | 'Camera in use by another app' | 'Hand tracking unavailable';

export const PROBLEMS: Partial<Record<CameraStatus, string>> = {
  'Camera denied': 'Allow camera access for this page in your browser settings, then retry.',
  'No camera found': 'Plug in a webcam, then retry. Mouse and keyboard work as usual.',
  'Camera in use by another app': 'Close the other app that is using the camera, then retry.',
  'Hand tracking unavailable': 'The hand model did not load. Retry, or keep using mouse and keyboard.',
};

export interface CameraEvents {
  status(s: CameraStatus): void;
  /** How much of the first download is in, from 0 to 1. Never called once the files are kept. */
  progress(share: number): void;
  frame(preview: ImageBitmap, hand: Landmark[] | null, world: Landmark[] | null): void;
  lost(): void;
}

export function startCamera(events: CameraEvents) {
  let stopped = false, busy = false, raf = 0;
  let stream: MediaStream | null = null;
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });

  const stop = () => {
    stopped = true;
    clearTimeout(raf);
    stream?.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
    worker.terminate();
  };
  const fail = (s: CameraStatus) => { stop(); events.lost(); events.status(s); };

  const loaded = new Promise<void>((ok, no) => {
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'progress') events.progress(m.share);
      else if (m.type === 'ready') ok();
      else if (m.type === 'failed') { console.warn(m.reason); no(); }
      else {
        busy = false;
        if (m.type === 'result' && !stopped) {
          events.status(m.hand ? 'Hand detected' : 'No hand');
          events.frame(m.preview, m.hand, m.world);
        }
      }
    };
    worker.onerror = () => no();
    worker.postMessage({ type: 'load', base: new URL(import.meta.env.BASE_URL, location.href).href });
  });

  const pump = async () => {
    if (stopped) return;
    // A timer, not rAF, so capture keeps its pace; one frame in flight at a time.
    raf = window.setTimeout(pump, 33);
    if (busy || document.hidden || video.readyState < 2) return;
    busy = true;
    try {
      const frame = await createImageBitmap(video, {
        // Keep the camera's own shape: squashing a wide picture spoils tracking.
        resizeWidth: 640, resizeHeight: Math.round((640 * video.videoHeight) / video.videoWidth),
      });
      if (stopped) return frame.close();
      worker.postMessage({ type: 'frame', frame }, [frame]);
    } catch { busy = false; }
  };

  (async () => {
    events.status('Loading models');
    try {
      // Model before the camera: if it cannot load, the camera is never opened.
      await loaded;
    } catch {
      if (!stopped) fail('Hand tracking unavailable');
      return;
    }
    if (stopped) return;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false });
      if (stopped) return s.getTracks().forEach((t) => t.stop());
      stream = s;
      s.getVideoTracks()[0].onended = () => fail('No camera found');
      video.srcObject = s;
      await video.play();
      events.status('Camera on');
      pump();
    } catch (err) {
      const name = (err as DOMException).name;
      if (!stopped) fail(name === 'NotAllowedError' || name === 'SecurityError' ? 'Camera denied' : name === 'NotReadableError' ? 'Camera in use by another app' : 'No camera found');
    }
  })();

  return { stop };
}
