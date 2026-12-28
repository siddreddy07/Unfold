import { useEffect, useLayoutEffect, useRef } from 'react';
import { BOLD, DEFAULT_FONT, familyFor, fontFor, FONTS, labelBox, LINE, TEXT_SIZE, underlinePath } from '../canvas/text';
import { paint } from '../canvas/theme';
import type { Editor } from '../editor/editor';
import { bounds } from '../shapes/geometry';
import { covers, runs } from '../shapes/marks';
import type { FontId } from '../shapes/types';
import { Tip } from './Icons';
import { useStore } from './hooks';

export function TextEditor({ editor }: { editor: Editor }) {
  useStore(editor);
  const ref = useRef<HTMLTextAreaElement>(null);
  const el = editor.elements.find((e) => e.id === editor.editing);
  const id = el?.id;
  useLayoutEffect(() => {
    // Focus in the same frame, or the first letters typed would act as shortcuts.
    ref.current?.focus();
    ref.current?.select();
  }, [id]);
  if (!el) return null;
  const size = (el.fontSize ?? TEXT_SIZE) * editor.view.zoom;
  const inside = el.kind !== 'text';
  const rows = (el.text ?? '').split('\n').length;
  const c = editor.toScreen({ x: el.x + el.w / 2, y: el.y + el.h / 2 });
  const p = editor.toScreen(el);
  const linear = el.kind === 'arrow' || el.kind === 'line';
  const width = linear ? Math.max(80, (labelBox(el).w + size) * editor.view.zoom)
    : inside ? Math.max(80, el.w * editor.view.zoom) : Math.max(40, el.w * editor.view.zoom + size);
  const style = {
    left: inside ? c.x - width / 2 : p.x, top: inside ? c.y - (rows * size * LINE) / 2 : p.y,
    width, font: fontFor(size, el.font), lineHeight: LINE, textAlign: inside ? 'center' : 'left',
    transform: el.angle ? `rotate(${el.angle}rad)` : undefined,
  } as const;
  // The same hand-drawn stroke, stretched under each underlined stretch while it is typed.
  const stroke = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 12" preserveAspectRatio="none"><path d="${underlinePath(2, 98, 5, 24, el.seed)}" fill="none" stroke="${paint(el.stroke)}" stroke-width="1.4" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`)}")`;
  const mark = (kind: 'bold' | 'underline') => editor.mark(el.id, kind, ref.current!.selectionStart, ref.current!.selectionEnd);
  return (
    <>
    {/* A textarea cannot style some of its letters, so they are shown just beneath it and its own are clear. */}
    <div className="board-text board-marks" aria-hidden="true" style={{ ...style, color: paint(el.stroke) }}>
      {runs(el.text ?? '', el.bold, el.underline).map((r, i) => (
        <span key={i} style={{ WebkitTextStroke: r.bold ? `${size * BOLD}px currentColor` : undefined, background: r.underline ? `${stroke} left bottom / 100% 0.4em no-repeat` : undefined }}>{r.text}</span>
      ))}
    </div>
    <textarea ref={ref} className="board-text" aria-label="Text" value={el.text ?? ''} rows={rows} spellCheck={false}
      style={{ ...style, color: 'transparent', caretColor: paint(el.stroke) }}
      onChange={(e) => {
        const { inputType, data } = e.nativeEvent as InputEvent;
        editor.typeText(e.target.value, !!inputType?.startsWith('insert') && !!data?.trim());
      }}
      onBlur={() => editor.finishText()}
      onKeyDown={(e) => {
        const kind = (e.ctrlKey || e.metaKey) && ({ b: 'bold', u: 'underline' } as const)[e.key.toLowerCase() as 'b' | 'u'];
        if (kind) { e.preventDefault(); mark(kind); return; }
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); e.currentTarget.blur(); }
      }} />
    </>
  );
}

/** Beside the text being written or picked: bold, underline, size and hand. */
export function TextBar({ editor }: { editor: Editor }) {
  useStore(editor);
  const picked = editor.editing ? editor.elements.find((e) => e.id === editor.editing) : editor.selected.length === 1 ? editor.selected[0] : undefined;
  if (!picked || (!editor.editing && (!picked.text || editor.busy || editor.tool !== 'select'))) return null;
  const b = picked.kind === 'arrow' || picked.kind === 'line' ? labelBox(picked) : bounds(picked);
  const at = editor.toScreen({ x: b.x + b.w / 2, y: b.y });
  const top = at.y - 52 < 60 ? editor.toScreen({ x: 0, y: b.y + b.h }).y + 14 : at.y - 52;
  /** The letters picked in the box being typed in, if any are. */
  const range = (): [number, number] => {
    const box = editor.editing ? document.querySelector<HTMLTextAreaElement>('textarea.board-text') : null;
    return box ? [box.selectionStart, box.selectionEnd] : [0, 0];
  };
  const whole = (kind: 'bold' | 'underline') => !!picked.text && covers(picked[kind], 0, picked.text.length);
  return (
    // A press here must not take the focus, or the typing would end and the picked letters be lost.
    <div className="text-bar" role="toolbar" aria-label="Text style" style={{ left: Math.min(editor.size.w - 180, Math.max(180, at.x)), top }} onMouseDown={(e) => e.preventDefault()}>
      <button aria-label="Bold letters" aria-pressed={whole('bold')} onClick={() => editor.mark(picked.id, 'bold', ...range())}><b>B</b><Tip name="Bold" keys="Ctrl B" /></button>
      <button aria-label="Underline letters" aria-pressed={whole('underline')} onClick={() => editor.mark(picked.id, 'underline', ...range())}><u>U</u><Tip name="Underline" keys="Ctrl U" /></button>
      <i />
      <button aria-label="Smaller text" onClick={() => editor.sizeText(picked.id, 1 / 1.15)}><small>A−</small><Tip name="Smaller" /></button>
      <button aria-label="Larger text" onClick={() => editor.sizeText(picked.id, 1.15)}>A+<Tip name="Larger" /></button>
      <i />
      {(Object.keys(FONTS) as FontId[]).map((id) => (
        <button key={id} aria-label={`${FONTS[id].name} font`} aria-pressed={(picked.font ?? DEFAULT_FONT) === id} onClick={() => editor.setStyle({ font: id })}>
          <span style={{ fontFamily: familyFor(id) }}>Ab</span><Tip name={FONTS[id].name} />
        </button>
      ))}
    </div>
  );
}

/** Appears after a stroke tidies itself, so the change is never a surprise and is one click to reverse. */
export function SnapChip({ editor }: { editor: Editor }) {
  useStore(editor);
  const snapped = editor.snapped;
  useEffect(() => {
    if (!snapped) return;
    const t = setTimeout(() => { editor.snapped = null; editor.emit(); }, 4000);
    return () => clearTimeout(t);
  }, [editor, snapped]);
  const el = snapped && editor.elements.find((e) => e.id === snapped.id);
  if (!snapped || !el || editor.busy) return null;
  const b = bounds(el);
  const at = editor.toScreen({ x: b.x + b.w / 2, y: b.y });
  const top = at.y - 46 < 8 ? editor.toScreen({ x: 0, y: b.y + b.h }).y + 12 : at.y - 46;
  return (
    <div className="chip" role="status" key={snapped.id} style={{ left: Math.min(editor.size.w - 130, Math.max(130, at.x)), top }}>
      <span>Tidied into {/^[aeiou]/.test(snapped.label) ? 'an' : 'a'} {snapped.label}</span>
      <button onClick={() => editor.undo()}>Keep my line</button>
    </div>
  );
}

/** A blank board says one thing. */
export function EmptyHint({ editor }: { editor: Editor }) {
  useStore(editor);
  if (editor.elements.length || editor.draft || editor.editing) return null;
  return (
    <ul className="empty">
      <li><kbd>P</kbd> draw</li>
      <li><kbd>C</kbd> draw with your hand</li>
      <li><kbd>`</kbd> hold and speak</li>
    </ul>
  );
}
