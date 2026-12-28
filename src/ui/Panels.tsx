import { useState } from 'react';
import { animate } from 'motion';
import { DEFAULT_FONT, familyFor, FONTS } from '../canvas/text';
import { FILL_NAMES, paint, PEN_NAMES, THEMES, type ThemeId } from '../canvas/theme';
import type { Editor } from '../editor/editor';
import type { FontId } from '../shapes/types';
import { HELP, TOOLS } from '../input/shortcuts';
import { bounds, unionBounds } from '../shapes/geometry';
import { Icon, Tip } from './Icons';
import { useStore } from './hooks';

export function ToolTray({ editor, camera, onCamera }: { editor: Editor; camera: boolean; onCamera(): void }) {
  useStore(editor);
  return (
    <nav className="tray" aria-label="Tools">
      {TOOLS.map((t) => (
        <button key={t.tool} className="tool" aria-pressed={editor.tool === t.tool} aria-label={`${t.name} (${t.key})`}
          aria-keyshortcuts={t.key} onClick={() => editor.setTool(t.tool)}>
          <Icon name={t.tool} />
          <span className="tip" role="presentation">{t.name}<kbd>{t.key}</kbd></span>
        </button>
      ))}
      <button className="tool tool-camera" aria-pressed={camera} aria-label="Hand tracking" aria-keyshortcuts="C" onClick={onCamera}>
        <Icon name="camera" />
        <span className="tip" role="presentation">{camera ? 'Turn camera off' : 'Draw with your hand'}<kbd>C</kbd></span>
      </button>
    </nav>
  );
}

// Swatches store the Graphite value and show the current sheet's version of it.
const STROKES = THEMES[0].pens.map((c, i) => [c, PEN_NAMES[i]]);
const FILLS = [['none', 'No fill'], ...THEMES[0].fills.map((c, i) => [c, FILL_NAMES[i]])];
const WIDTHS: [number, string][] = [[1.5, 'Fine'], [2.5, 'Medium'], [5, 'Bold']];

export function StylePanel({ editor }: { editor: Editor }) {
  useStore(editor);
  const sel = editor.selected;
  const drawing = !['select', 'hand', 'eraser'].includes(editor.tool);
  if (!sel.length && !drawing) return null;
  const now = sel[0] ?? editor.style;
  const writing = editor.tool === 'text' || sel.some((e) => e.kind === 'text' || e.text);
  // Plain text has no line weight to choose.
  const lines = sel.length ? sel.some((e) => e.kind !== 'text') : editor.tool !== 'text';
  const fillable = sel.length ? sel.some((e) => ['rect', 'ellipse', 'diamond'].includes(e.kind)) : ['rect', 'ellipse', 'diamond', 'free'].includes(editor.tool);
  const swatches = (label: string, list: string[][], key: 'stroke' | 'fill') => (
    <fieldset>
      <legend>{label}</legend>
      <div className="swatches">
        {list.map(([value, name]) => (
          <button key={value} className={value === 'none' ? 'swatch none' : 'swatch'} style={value === 'none' ? undefined : { background: paint(value) }}
            aria-label={name} title={name} aria-pressed={now[key] === value} onClick={() => editor.setStyle({ [key]: value })} />
        ))}
      </div>
    </fieldset>
  );
  return (
    <aside className="sheet style-panel" aria-label="Style" onMouseDown={(e) => editor.editing && e.preventDefault()}>
      {writing && (
        <fieldset>
          <legend>Writing</legend>
          <div className="fonts">
            {(Object.keys(FONTS) as FontId[]).map((id) => (
              <button key={id} aria-pressed={(now.font ?? DEFAULT_FONT) === id} onClick={() => editor.setStyle({ font: id })}>
                <span style={{ fontFamily: familyFor(id) }}>Abc</span>{FONTS[id].name}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {swatches(writing && !lines ? 'Ink' : 'Line', STROKES, 'stroke')}
      {fillable && swatches('Fill', FILLS, 'fill')}
      {lines && <fieldset>
        <legend>Weight</legend>
        <div className="segments">
          {WIDTHS.map(([w, name]) => (
            <button key={w} aria-pressed={now.strokeWidth === w} aria-label={name} title={name} onClick={() => editor.setStyle({ strokeWidth: w })}>
              <span style={{ height: w }} />
            </button>
          ))}
        </div>
      </fieldset>}
      <label className="opacity">
        <span>Opacity</span><output>{Math.round(now.opacity * 100)}%</output>
        <input type="range" min="10" max="100" step="5" value={Math.round(now.opacity * 100)}
          onChange={(e) => editor.setStyle({ opacity: Number(e.target.value) / 100 })} />
      </label>
      {sel.length > 0 && (
        <div className="row">
          <button className="btn" onClick={() => editor.duplicate()}><Icon name="copy" size={16} />Duplicate</button>
          <button className="btn" onClick={() => editor.remove()}><Icon name="trash" size={16} />Delete</button>
        </div>
      )}
    </aside>
  );
}

export function StatusBar({ editor, cameraNote, sound, onSound, sheet, onSheet }: {
  editor: Editor; cameraNote: string; sound: boolean; onSound(): void; sheet: ThemeId; onSheet(id: ThemeId): void;
}) {
  useStore(editor);
  const hint = TOOLS.find((t) => t.tool === editor.tool)!.hint;
  const n = editor.selection.size;
  const b = n ? unionBounds(editor.selected) : editor.draft ? bounds(editor.draft) : null;
  return (
    <footer className="status">
      {/* Keyed by tool: the hint shows when you switch, then gets out of the way. */}
      <p className="hint" key={editor.tool}>{hint}</p>
      {b && <p className="measure">{Math.round(b.w)} × {Math.round(b.h)}{n > 1 ? `, ${n} selected` : ''}</p>}
      {cameraNote && <p className="measure">{cameraNote}</p>}
      <div className="dock">
      <div className="sheets" role="group" aria-label="Canvas colour">
        {THEMES.map((t) => (
          <button key={t.id} style={{ background: t.paper }} aria-label={t.name} aria-pressed={sheet === t.id} onClick={() => onSheet(t.id)}><Tip name={t.name} /></button>
        ))}
      </div>
      <button className="bar-btn" aria-pressed={sound} aria-label="Paper sounds" onClick={onSound}><Icon name={sound ? 'sound' : 'mute'} size={16} /><Tip name={sound ? 'Mute paper sounds' : 'Turn on paper sounds'} keys="M" /></button>
      <button className="bar-btn" aria-pressed={editor.view.grid} aria-label="Grid" onClick={() => editor.toggleGrid()}><Icon name="grid" size={15} /><Tip name="Dot grid" /></button>
      <div className="zoom">
        <button className="bar-btn" aria-label="Zoom out" onClick={() => editor.zoomAt(1 / 1.2)}><Icon name="minus" size={15} /><Tip name="Zoom out" keys="Ctrl −" /></button>
        <button className="bar-btn level" onClick={() => editor.resetZoom()}>{Math.round(editor.view.zoom * 100)}%<Tip name="Reset zoom" keys="Ctrl 0" /></button>
        <button className="bar-btn" aria-label="Zoom in" onClick={() => editor.zoomAt(1.2)}><Icon name="plus" size={15} /><Tip name="Zoom in" keys="Ctrl +" /></button>
      </div>
      <button className="bar-btn" onClick={() => editor.fit()}>Fit<Tip name="Fit everything" keys="Shift 1" /></button>
      </div>
    </footer>
  );
}

export function Help({ onClose }: { onClose(): void }) {
  return (
    <Dialog title="Shortcuts and gestures" onClose={onClose}>
      <div className="help">
        <section>
          <h3>Tools</h3>
          <dl>{TOOLS.map((t) => <div key={t.tool}><dt>{t.name}</dt><dd>{t.key}</dd></div>)}</dl>
        </section>
        <section>
          <h3>Editing and view</h3>
          <dl>
            {HELP.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}
            <div><dt>Pan</dt><dd>Space drag, or scroll</dd></div>
            <div><dt>Place a shape without a mouse</dt><dd>Pick a tool, press Enter</dd></div>
            <div><dt>Step through shapes</dt><dd>[ and ]</dd></div>
          </dl>
        </section>
        <section>
          <h3>Hand gestures</h3>
          <dl>
            <div><dt>Draw</dt><dd>Index finger up</dd></div>
            <div><dt>Move without drawing</dt><dd>Two fingers up</dd></div>
            <div><dt>Grab and drag</dt><dd>Pinch a shape</dd></div>
            <div><dt>Zoom</dt><dd>Pinch empty board, move up or down</dd></div>
            <div><dt>Pan</dt><dd>Open palm, hold</dd></div>
            <div><dt>Stop</dt><dd>Fist</dd></div>
          </dl>
          <p>The preview is only on your screen, and no camera frame is saved or sent. It shows your face, so hide it (Shift+C) before sharing your screen.</p>
        </section>
      </div>
    </Dialog>
  );
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const AWAY = 'translateX(calc(100% + 16px))';

/** Closes a dialog, letting a drawer slide out first. Every way of closing comes through here. */
export function dismiss(dialog: HTMLDialogElement) {
  if (reduced()) return dialog.close();
  if (dialog.dataset.closing !== undefined) return;
  dialog.dataset.closing = '';
  // Starts from wherever it is now, so closing part way through opening does not jump. Leaving is quicker than arriving.
  const drawer = dialog.classList.contains('drawer');
  animate(dialog, drawer ? { transform: AWAY } : { opacity: 0, transform: 'translateY(6px) scale(0.97)' }, { duration: drawer ? 0.24 : 0.16, ease: [0.32, 0.72, 0, 1] }).then(() => dialog.close());
}

export function Dialog({ title, children, onClose, className = '' }: { title: string; children: React.ReactNode; onClose(): void; className?: string }) {
  // The native dialog handles focus trapping, Escape and returning focus.
  const [open] = useState(() => (node: HTMLDialogElement | null) => {
    if (!node || node.open) return;
    node.showModal();
    if (reduced()) return;
    if (node.classList.contains('drawer')) animate(node, { transform: [AWAY, 'translateX(0px)'] }, { type: 'spring', visualDuration: 0.34, bounce: 0 });
    else animate(node, { opacity: [0, 1], transform: ['translateY(12px) scale(0.96)', 'translateY(0px) scale(1)'] }, { type: 'spring', visualDuration: 0.3, bounce: 0.12 });
  });
  return (
    <dialog ref={open} className={`dialog ${className}`} aria-label={title} // React passes a nested dialog's events up, so only our own count.
      onClose={(e) => e.target === e.currentTarget && onClose()}
      onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); dismiss(e.currentTarget); }}
      onClick={(e) => e.target === e.currentTarget && dismiss(e.currentTarget)}>
      <div className="dialog-body">
        <header>
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="Close" onClick={(e) => dismiss(e.currentTarget.closest('dialog')!)}><Icon name="close" size={18} /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
