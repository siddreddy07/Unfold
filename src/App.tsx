import { count } from './pulse';
import { Cleared } from './ui/Cleared';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CameraStatus } from './camera/camera';
import { download, renderToCanvas, svgBlob, toBlob } from './canvas/exportImage';
import { startScene } from './canvas/scene';
import { applyTheme, theme, type ThemeId } from './canvas/theme';
import { Editor, type Input } from './editor/editor';
import { TOOLS } from './input/shortcuts';
import { bounds, center } from './shapes/geometry';
import { canLabel } from './shapes/types';
import { getSetting, setSetting } from './storage/db';
import { serializeBoard } from './storage/files';
import { safeFileName } from './storage/naming';
import { Session } from './storage/session';
import { TeacherButton } from './persona/Button';
import { onNews } from './persona/jobs';
import { Teachers } from './persona/Teachers';
import { PaperSound } from './sound/paper';
import { CameraPanel } from './ui/CameraPanel';
import { Explain } from './ui/Explain';
import { Icon, Tip } from './ui/Icons';
import { Library } from './ui/Library';
import { YourData } from './ui/YourData';
import { Notch } from './ui/Notch';
import { DEFAULT_FONT, familyFor, FONTS } from './canvas/text';
import type { FontId } from './shapes/types';
import { EmptyHint, SnapChip, TextBar, TextEditor } from './ui/Overlays';
import { Help, StatusBar, StylePanel, ToolTray } from './ui/Panels';
import { useStore } from './ui/hooks';
import { Services } from './ui/Services';
import { Tour } from './ui/Tour';

const editor = new Editor();
getSetting('recognition', true).then((v) => { editor.recognition = v; editor.emit(); }).catch(() => {});
const session = new Session(editor);
const paperSound = new PaperSound();
editor.sound = paperSound;
let started: Promise<boolean> | null = null;
if (import.meta.env.DEV) Object.assign(window, { handboard: { editor, session } });

export function App() {
  const paper = useRef<HTMLCanvasElement>(null);
  const top = useRef<HTMLCanvasElement>(null);
  const left = useRef<HTMLCanvasElement>(null);
  const [panel, setPanel] = useState<'library' | 'help' | 'data' | 'teachers' | null>(null);
  const [notice, setNotice] = useState<string>();
  const [toast, setToast] = useState('');
  const [camera, setCamera] = useState(false);
  const [previewHidden, setPreviewHidden] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('Loading models');
  const [sound, setSound] = useState(false);
  const [rulers, setRulers] = useState(false);
  const [sheet, setSheet] = useState<ThemeId>('graphite');
  const say = useCallback((m: string) => setToast(m), []);
  useEffect(() => onNews(say), [say]);

  useEffect(() => {
    const scene = startScene(editor, paper.current!, top.current!, left.current!);
    const resize = new ResizeObserver(() => scene.invalidate());
    resize.observe(paper.current!);
    return () => { resize.disconnect(); scene.stop(); };
  }, []);

  useEffect(() => {
    started ??= session.start();
    started.then((ok) => {
      if (!ok) { setNotice('Your last board could not be opened. Pick another one.'); setPanel('library'); }
    }).catch(() => say('This browser is blocking local storage, so boards will not be saved.'));
    getSetting<ThemeId>('theme', 'graphite').then((id) => { applyTheme(id); setSheet(id); editor.emit(); }).catch(() => {});
    getSetting('sound', false).then((v) => { paperSound.enabled = v; setSound(v); }).catch(() => {});
    getSetting('rulers', false).then(setRulers).catch(() => {});
    getSetting('previewHidden', false).then(setPreviewHidden).catch(() => {});
    navigator.storage?.persist?.().then((granted) => {
      if (granted) return;
      void getSetting('warnedStorage', false).then((warned) => {
        if (warned) return;
        say('This browser may clear boards when disk space runs low. Export the ones that matter.');
        void setSetting('warnedStorage', true);
      });
    });
    const flush = () => { if (session.dirty) void session.save(); };
    const warn = (e: BeforeUnloadEvent) => { if (session.dirty) { flush(); e.preventDefault(); } };
    document.addEventListener('visibilitychange', flush);
    addEventListener('beforeunload', warn);
    return () => { document.removeEventListener('visibilitychange', flush); removeEventListener('beforeunload', warn); };
  }, [say]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  // Turning the camera on always shows what it sees, however it was last left.
  const toggleCamera = useCallback(() => {
    setCamera((v) => !v);
    setPreviewHidden(false);
    void setSetting('previewHidden', false);
  }, []);
  const togglePreview = useCallback(() => {
    setPreviewHidden((h) => { void setSetting('previewHidden', !h); return !h; });
  }, []);

  const toggleSound = useCallback(() => {
    setSound((on) => { paperSound.stop(); paperSound.enabled = !on; void setSetting('sound', !on); return !on; });
  }, []);
  const chooseTheme = useCallback((id: ThemeId) => {
    applyTheme(id);
    setSheet(id);
    void setSetting('theme', id);
    editor.emit();
  }, []);
  const toggleRulers = useCallback(() => setRulers((on) => { void setSetting('rulers', !on); return !on; }), []);

  const exportAs = useCallback(async (kind: 'png' | 'svg' | 'json') => {
    const board = session.board;
    if (!board) return;
    const name = safeFileName(board.name);
    try {
      if (kind === 'json') {
        const current = { ...board, elements: editor.elements, view: editor.view, sketch: editor.sketch };
        download(new Blob([serializeBoard(current)], { type: 'application/json' }), `${name}.unfold.json`);
      } else if (!editor.elements.length) return say('Draw something first, then export it.');
      else if (kind === 'png') download(await toBlob(renderToCanvas(editor.elements, editor.sketch, theme.paper, 2)), `${name}.png`);
      else download(await svgBlob(editor.elements, editor.sketch, theme.paper), `${name}.svg`);
      count(`export:${kind}`);
      say(`Exported ${name}.${kind === 'json' ? 'unfold.json' : kind}`);
    } catch (err) { say((err as Error).message); }
  }, [say]);

  // Pointer and wheel
  useEffect(() => {
    const c = paper.current!;
    const input = (e: PointerEvent): Input => {
      const r = c.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top, pressure: e.pressure, pen: e.pointerType === 'pen', shift: e.shiftKey, add: e.ctrlKey || e.metaKey, alt: e.altKey, pan: e.button === 1 };
    };
    let active: number | null = null;
    const down = (e: PointerEvent) => {
      if (active !== null || e.button > 1) return;
      e.preventDefault();
      (document.activeElement as HTMLElement | null)?.blur();
      active = e.pointerId;
      c.setPointerCapture(e.pointerId);
      editor.down(input(e));
      // While ink is flowing, the controls step back.
      if (editor.draft) c.closest<HTMLElement>('.app')!.dataset.inking = '';
    };
    const move = (e: PointerEvent) => {
      if (active !== null && e.pointerId !== active) return;
      const events = active !== null && editor.draft?.kind === 'free' ? e.getCoalescedEvents?.() : null;
      for (const ev of events?.length ? events : [e]) editor.move(input(ev));
      c.style.cursor = editor.cursor;
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== active) return;
      active = null;
      delete c.closest<HTMLElement>('.app')!.dataset.inking;
      editor.up();
      c.style.cursor = editor.cursor;
    };
    const cancel = () => { active = null; delete c.closest<HTMLElement>('.app')!.dataset.inking; editor.cancel(); };
    const double = (e: MouseEvent) => {
      const r = c.getBoundingClientRect();
      if (editor.tool === 'select') editor.doubleClick(e.clientX - r.left, e.clientY - r.top);
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = c.getBoundingClientRect();
      const unit = e.deltaMode === 1 ? 16 : 1;
      if (e.ctrlKey || e.metaKey) editor.zoomAt(Math.exp(-Math.max(-60, Math.min(60, e.deltaY * unit)) / 300), e.clientX - r.left, e.clientY - r.top);
      else editor.panBy((e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * unit, (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * unit);
    };
    c.addEventListener('pointerdown', down);
    c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', cancel);
    c.addEventListener('dblclick', double);
    c.addEventListener('wheel', wheel, { passive: false });
    return () => {
      c.removeEventListener('pointerdown', down);
      c.removeEventListener('pointermove', move);
      c.removeEventListener('pointerup', up);
      c.removeEventListener('pointercancel', cancel);
      c.removeEventListener('dblclick', double);
      c.removeEventListener('wheel', wheel);
    };
  }, []);

  // Keyboard
  useEffect(() => {
    // True while someone is moving through the controls with Tab; a mouse click ends it.
    let tabbing = false;
    const pointed = () => { tabbing = false; };
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Tab') tabbing = true;
      const t = e.target as HTMLElement;
      // Behind an open window the board takes no keys, wherever the focus has fallen.
      if (t.closest('input, textarea') || document.querySelector('dialog:modal') || editor.editing) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const run = (fn: () => void) => { e.preventDefault(); fn(); };

      if (mod) {
        if (key === 'z') return run(() => (e.shiftKey ? editor.redo() : editor.undo()));
        if (key === 'y') return run(() => editor.redo());
        if (key === 'c') return run(() => editor.copy());
        if (key === 'x') return run(() => editor.cut());
        if (key === 'v') return run(() => editor.paste());
        if (key === 'd') return run(() => editor.duplicate());
        if (key === 'a') return run(() => editor.selectAll());
        if (key === 's') return run(() => void session.save().then((ok) => say(ok ? 'Saved' : 'Could not save. Export a copy to be safe.')));
        if (key === 'o') return run(() => setPanel('library'));
        if (e.code === 'KeyE' && (e.shiftKey || e.altKey)) return run(() => void exportAs(e.altKey ? 'svg' : 'png'));
        if (key === '=' || key === '+') return run(() => editor.zoomAt(1.2));
        if (key === '-') return run(() => editor.zoomAt(1 / 1.2));
        if (key === '0') return run(() => editor.resetZoom());
        return;
      }
      if (e.altKey) return;
      // Enter and Space belong to a button reached by keyboard, not to one that was merely clicked last.
      if ((key === 'enter' || key === ' ') && tabbing && t.closest('button, summary')) return;
      if (key === ' ') return run(() => { editor.spaceDown = true; paper.current!.style.cursor = 'grab'; });
      if (key === 'escape') return run(() => { editor.cancel(); editor.setTool('select'); });
      if (key === 'delete' || key === 'backspace') return run(() => editor.remove());
      if (key.startsWith('arrow') && editor.selection.size) {
        const step = e.shiftKey ? 10 : 1;
        return run(() => editor.nudge(key === 'arrowleft' ? -step : key === 'arrowright' ? step : 0, key === 'arrowup' ? -step : key === 'arrowdown' ? step : 0));
      }
      if (e.shiftKey && e.code === 'Digit1') return run(() => editor.fit());
      if (key === '?') return run(() => setPanel('help'));
      // C turns the camera on and off. Shift+C only hides what it sees.
      if (key === 'c') return run(() => { if (e.repeat) return; if (e.shiftKey) togglePreview(); else toggleCamera(); });
      if (key === 'm') return run(() => { if (!e.repeat) toggleSound(); });
      if (key === '[' || key === ']') return run(() => cycle(key === ']' ? 1 : -1));
      if (key === 'enter') return run(enter);
      const tool = TOOLS.find((x) => x.key.toLowerCase() === key);
      if (tool && !e.shiftKey) run(() => { editor.setTool(tool.tool); paper.current!.style.cursor = editor.cursor; });
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === ' ' && editor.spaceDown) { e.preventDefault(); editor.spaceDown = false; paper.current!.style.cursor = editor.cursor; }
    };
    const blur = () => { editor.spaceDown = false; };
    addEventListener('pointerdown', pointed, true);
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    addEventListener('blur', blur);
    return () => { removeEventListener('pointerdown', pointed, true); removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', blur); };
  }, [exportAs, say, toggleCamera, togglePreview, toggleSound]);

  return (
    <div className="app" data-rulers={rulers || undefined}>
      <TopBar rulers={rulers} onRulers={toggleRulers} sound={sound} onSound={toggleSound} onLibrary={() => setPanel('library')} onHelp={() => setPanel('help')} onData={() => setPanel('data')} onTeachers={() => setPanel('teachers')} onExport={exportAs} onClear={() => session.clear()} />
      <ToolTray editor={editor} camera={camera} onCamera={toggleCamera} />
      <canvas ref={top} className="ruler ruler-top" aria-hidden="true" />
      <canvas ref={left} className="ruler ruler-left" aria-hidden="true" />
      <main className="stage">
        <canvas ref={paper} className="paper" tabIndex={0} aria-label="Drawing board. Pick a tool and press Enter to place a shape." />
        <Notch editor={editor} session={session} />
        <Explain editor={editor} session={session} />
        <EmptyHint editor={editor} />
        <TextEditor editor={editor} />
        <TextBar editor={editor} />
        <SnapChip editor={editor} />
        <StylePanel editor={editor} />
        {camera && (
          <CameraPanel editor={editor} hidden={previewHidden} onHide={togglePreview} onOff={() => setCamera(false)} onStatus={setCameraStatus} />
        )}
        <p className={toast ? 'toast show' : 'toast'} role="status">{toast}</p>
        <Cleared session={session} />
        <Tour />
        <Services />
      </main>
      <StatusBar editor={editor} sheet={sheet} onSheet={chooseTheme} sound={sound} onSound={toggleSound} cameraNote={camera && previewHidden ? `Camera on: ${cameraStatus.toLowerCase()}. Press Shift+C to see it` : ''} />
      {panel === 'library' && <Library session={session} notice={notice} onError={say} onClose={() => { setPanel(null); setNotice(undefined); }} />}
      {panel === 'data' && <YourData session={session} onError={say} onClose={() => setPanel(null)} />}
      {panel === 'teachers' && <Teachers onClose={() => setPanel(null)} />}
      {panel === 'help' && <Help onClose={() => setPanel(null)} />}
    </div>
  );
}

/** Keyboard route to drawing and to shape text. */
function enter() {
  const sel = editor.selected;
  if (editor.tool === 'select') {
    if (sel.length === 1 && (canLabel(sel[0]) || sel[0].kind === 'text')) {
      const p = editor.toScreen(center(sel[0]));
      editor.doubleClick(p.x, p.y);
    }
    return;
  }
  const { w, h } = editor.size;
  const x = w / 2 + (editor.elements.length % 8) * 18, y = h / 2 + (editor.elements.length % 8) * 18;
  if (editor.tool === 'text') { editor.down({ x, y }); editor.up(); return; }
  if (['rect', 'ellipse', 'diamond', 'line', 'arrow'].includes(editor.tool)) {
    const dy = editor.tool === 'line' || editor.tool === 'arrow' ? 0 : 50;
    editor.down({ x: x - 70, y: y - dy });
    editor.move({ x: x + 70, y: y + dy });
    editor.up();
  }
}

function cycle(dir: number) {
  const els = editor.elements;
  if (!els.length) return;
  const at = els.findIndex((e) => editor.selection.has(e.id));
  const next = els[at < 0 ? (dir > 0 ? 0 : els.length - 1) : (at + dir + els.length) % els.length];
  editor.tool = 'select';
  editor.selection = new Set([next.id]);
  const p = editor.toScreen(center(next));
  const b = bounds(next);
  if (p.x < 0 || p.y < 0 || p.x > editor.size.w || p.y > editor.size.h)
    editor.panBy(p.x - editor.size.w / 2, p.y - editor.size.h / 2);
  else if (b) editor.emit();
}

function TopBar({ onLibrary, onTeachers, onData, onHelp, onExport, onClear, rulers, onRulers, sound, onSound }: {
  onLibrary(): void; onTeachers(): void; onData(): void; onHelp(): void; onExport(k: 'png' | 'svg' | 'json'): void; onClear(): void; rulers: boolean; onRulers(): void; sound: boolean; onSound(): void;
}) {
  useStore(editor);
  useStore(session);
  const [renaming, setRenaming] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const settings = useRef<HTMLDivElement>(null);
  const name = session.board?.name ?? '';
  return (
    <header className="top">
      <a className="logo" href={import.meta.env.BASE_URL} title="Unfold home" aria-label="Unfold home">
        <img src="mark.svg" width="22" height="21" alt="" />
        <b>Unfold</b>
      </a>
      <button className="bar-btn brand" onClick={onLibrary} aria-label="Boards"><Icon name="boards" size={18} /><Tip name="Boards" keys="Ctrl O" /></button>
      {renaming ? (
        <input className="title-input" autoFocus onFocus={(e) => e.target.select()} defaultValue={name} maxLength={80} aria-label="Board name"
          onBlur={(e) => { setRenaming(false); void session.rename(session.board!.id, e.target.value); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') { e.currentTarget.value = name; e.currentTarget.blur(); }
          }} />
      ) : (
        <button className="title" onDoubleClick={() => setRenaming(true)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), setRenaming(true))} title="Double-click to rename">{name}</button>
      )}
      <span className="save" data-state={session.state} role="status">{session.state}</span>
      <div className="spacer" />
      <button className="bar-btn" aria-label="Undo" disabled={!editor.canUndo} onClick={() => editor.undo()}><Icon name="undo" size={18} /><Tip name="Undo" keys="Ctrl Z" /></button>
      <button className="bar-btn" aria-label="Redo" disabled={!editor.canRedo} onClick={() => editor.redo()}><Icon name="redo" size={18} /><Tip name="Redo" keys="Ctrl Shift Z" /></button>
      <button className="bar-btn" aria-label="Clear canvas" disabled={!editor.elements.length || editor.locked} onClick={onClear}><Icon name="trash" size={18} /><Tip name="Clear canvas" /></button>
      <button className="bar-btn" popovertarget="board-font" aria-label="Board font"><Icon name="font" size={18} /><Tip name="Font for the whole board" /></button>
      <div id="board-font" popover="auto" className="menu">
        {(Object.keys(FONTS) as FontId[]).map((id) => (
          <button key={id} aria-pressed={(editor.style.font ?? DEFAULT_FONT) === id} disabled={editor.locked} onClick={() => editor.setBoardFont(id)}>
            <span style={{ fontFamily: familyFor(id) }}>Abc</span> {FONTS[id].name}
          </button>
        ))}
      </div>
      <button className="bar-btn" popovertarget="settings" aria-label="Board"><Icon name="sliders" size={18} /><Tip name="Board settings" /></button>
      <div id="settings" ref={settings} popover="auto" className="menu">
        <label><input type="checkbox" checked={editor.sketch} onChange={() => editor.toggleSketch()} />Hand-drawn style</label>
        <label><input type="checkbox" checked={editor.recognition} onChange={() => { editor.recognition = !editor.recognition; void setSetting('recognition', editor.recognition); editor.emit(); }} />Tidy up pencil shapes</label>
        <label><input type="checkbox" checked={sound} onChange={onSound} />Paper sounds</label>
        <label><input type="checkbox" checked={rulers} onChange={onRulers} />Rulers</label>
        <button onClick={() => { settings.current!.hidePopover(); onData(); }}>Your data</button>
      </div>
      <TeacherButton onClick={onTeachers} />
      <button className="bar-btn" aria-label="Help" onClick={onHelp}><Icon name="help" size={18} /><Tip name="Shortcuts" keys="?" /></button>
      <button className="btn primary" popovertarget="export"><Icon name="export" size={16} />Export</button>
      <div id="export" ref={menu} popover="auto" className="menu">
        {([['png', 'PNG image', 'Ctrl Shift E'], ['svg', 'SVG drawing', 'Ctrl Alt E'], ['json', 'Board file', '']] as const).map(([kind, label, key]) => (
          <button key={kind} onClick={() => { menu.current!.hidePopover(); onExport(kind); }}>{label}<kbd>{key}</kbd></button>
        ))}
      </div>
    </header>
  );
}
