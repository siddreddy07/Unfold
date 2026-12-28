import { count } from '../pulse';
import { useEffect, useRef, useState } from 'react';
import { PROBLEMS, startCamera, type CameraStatus } from '../camera/camera';
import type { Editor } from '../editor/editor';
import { GestureDriver, reachArea, type Gesture, type Landmark } from '../input/gestures';
import { Icon, Tip } from './Icons';

const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];

const DOING: Partial<Record<Gesture, string>> = { draw: 'Drawing', hover: 'Pointing', pinch: 'Pinching', palm: 'Panning', fist: 'Stopped' };

function drawPreview(canvas: HTMLCanvasElement, frame: ImageBitmap, hand: Landmark[] | null, boardAspect: number) {
  const tall = Math.round((480 * frame.height) / frame.width);
  if (canvas.height !== tall) canvas.height = tall;
  const g = canvas.getContext('2d')!;
  const { width: w, height: h } = canvas;
  g.save();
  // Mirrored, so moving your hand right moves it right.
  g.translate(w, 0);
  g.scale(-1, 1);
  g.filter = 'brightness(0.5) grayscale(1)';
  g.drawImage(frame, 0, 0, w, h);
  g.filter = 'none';
  // Your reach: moving a fingertip to these edges reaches the edges of the board.
  const area = reachArea(frame.width / frame.height, boardAspect);
  g.strokeStyle = 'rgba(255,255,255,0.45)';
  g.lineWidth = 1.5;
  g.strokeRect((w * (1 - area.w)) / 2, (h * (1 - area.h)) / 2, w * area.w, h * area.h);
  if (hand) {
    g.strokeStyle = g.fillStyle = '#e6e6e3';
    g.lineWidth = 2;
    g.beginPath();
    for (const [a, b] of BONES) { g.moveTo(hand[a].x * w, hand[a].y * h); g.lineTo(hand[b].x * w, hand[b].y * h); }
    g.stroke();
    for (const p of hand) { g.beginPath(); g.arc(p.x * w, p.y * h, 3, 0, Math.PI * 2); g.fill(); }
  }
  g.restore();
}

export function CameraPanel({ editor, hidden, onHide, onOff, onStatus }: {
  editor: Editor; hidden: boolean; onHide(): void; onOff(): void; onStatus(s: CameraStatus): void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<CameraStatus>('Loading models');
  const [attempt, setAttempt] = useState(0);
  const [doing, setDoing] = useState('');
  const [fps, setFps] = useState(0);
  /** Set only while the files are being downloaded. */
  const [share, setShare] = useState<number>();
  useEffect(() => {
    count('camera');
    const driver = new GestureDriver(editor);
    let frames = 0, since = performance.now();
    const camera = startCamera({
      status: (s) => { setStatus(s); onStatus(s); if (s !== 'Loading models') setShare(undefined); },
      progress: setShare,
      frame: (preview, hand, world) => {
        const now = performance.now();
        driver.cameraAspect = preview.width / preview.height;
        if (canvas.current) drawPreview(canvas.current, preview, hand, editor.size.w / editor.size.h);
        preview.close();
        driver.frame(hand, now, world);
        setDoing(hand ? (DOING[driver.mode] ?? '') : '');
        frames++;
        if (now - since >= 1000) { setFps(Math.round((frames * 1000) / (now - since))); frames = 0; since = now; }
      },
      lost: () => {
        driver.stop();
        canvas.current?.getContext('2d')!.clearRect(0, 0, 480, 360);
      },
    });
    const away = () => document.hidden && driver.stop();
    document.addEventListener('visibilitychange', away);
    return () => { document.removeEventListener('visibilitychange', away); camera.stop(); driver.stop(); };
  }, [editor, attempt, onStatus]);

  const problem = PROBLEMS[status];
  return (
    <>
    {/* Hidden, it still says the camera is on, and brings the view back. */}
    {hidden && <button className="camera-chip" onClick={onHide}><i />Camera on<span>Show</span></button>}
    <section className="camera" aria-label="Camera preview" hidden={hidden}>
      <canvas ref={canvas} width={480} height={360} />
      {share !== undefined && !problem && (
        <div className="camera-problem" role="progressbar" aria-label="Downloading hand tracking" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}>
          <span className="ring" style={{ width: 48, height: 48 }}>
            <svg viewBox="0 0 36 36" aria-hidden="true">
              <circle cx="18" cy="18" r="16" />
              <circle className="arc" cx="18" cy="18" r="16" pathLength="100" strokeDasharray={`${share * 100} 100`} />
            </svg>
            <small>{Math.round(share * 100)}%</small>
          </span>
          <p>Getting hand tracking. Only this once.</p>
        </div>
      )}
      {problem && (
        <div className="camera-problem">
          <p>{problem}</p>
          <button className="btn primary" onClick={() => { setStatus('Loading models'); setAttempt((a) => a + 1); }}>Retry</button>
        </div>
      )}
      <footer>
        <p role="status" data-state={problem ? 'bad' : status === 'Hand detected' ? 'good' : 'idle'}>{(!problem && doing) || status}</p>
        {!problem && fps > 0 && <span className="fps">{fps} fps</span>}
        <button aria-label="Hide preview" onClick={onHide}><Icon name="hide" size={15} /><Tip name="Hide preview" keys="Shift C" /></button>
        <button aria-label="Turn camera off" onClick={onOff}><Icon name="close" size={14} /><Tip name="Turn camera off" keys="C" /></button>
      </footer>
    </section>
    </>
  );
}
