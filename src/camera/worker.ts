// Runs hand tracking off the main thread. Frames stay in memory on this computer.
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { cameraFiles } from './files';

let hands: HandLandmarker | null = null;
let stamp = 0;

async function load(base: string) {
  // The runtime's loader calls self.import and then expects a global factory, which an ES module does not set by itself.
  const scope = self as unknown as { import(url: string): Promise<void>; ModuleFactory: unknown; custom_dbg: (...a: unknown[]) => void };
  // The module build declares this logger inside a block, then calls it from outside, so give it a global one.
  scope.custom_dbg = (...a) => console.debug(...a);
  scope.import = async (url) => { scope.ModuleFactory = (await import(/* @vite-ignore */ url)).default; };
  const files = await FilesetResolver.forVisionTasks(`${base}wasm`, true);
  const [wasm, model] = await cameraFiles([files.wasmBinaryPath, `${base}models/hand_landmarker.task`], (share) => postMessage({ type: 'progress', share }));
  files.wasmBinaryPath = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }));
  hands = await HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetBuffer: model },
    runningMode: 'VIDEO', numHands: 1,
    // A little more willing than the default, so motion blur does not drop the hand.
    minHandDetectionConfidence: 0.4, minHandPresenceConfidence: 0.4, minTrackingConfidence: 0.4,
  });
}

self.onmessage = async (e: MessageEvent) => {
  const msg = e.data;
  if (msg.type === 'load') {
    try {
      await load(msg.base);
      postMessage({ type: 'ready' });
    } catch (err) {
      postMessage({ type: 'failed', reason: String(err) });
    }
    return;
  }
  const frame: ImageBitmap = msg.frame;
  try {
    if (!hands) return frame.close();
    stamp = Math.max(stamp + 1, performance.now());
    const result = hands.detectForVideo(frame, stamp);
    // The same frame goes back for the preview, which closes it after drawing.
    postMessage({ type: 'result', preview: frame, hand: result.landmarks[0] ?? null, world: result.worldLandmarks[0] ?? null }, { transfer: [frame] });
  } catch (err) {
    frame.close();
    postMessage({ type: 'dropped', reason: String(err) });
  }
};
