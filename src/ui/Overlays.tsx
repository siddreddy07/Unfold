import { useEffect, useLayoutEffect, useRef } from 'react';
import { fontFor, labelBox, LINE, TEXT_SIZE } from '../canvas/text';
import { paint } from '../canvas/theme';
import type { Editor } from '../editor/editor';
import { bounds } from '../shapes/geometry';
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
  return (
    <textarea ref={ref} className="board-text" aria-label="Text" value={el.text ?? ''} rows={rows} spellCheck={false}
      style={{
        left: inside ? c.x - width / 2 : p.x, top: inside ? c.y - (rows * size * LINE) / 2 : p.y,
        width, font: fontFor(size, el.font), lineHeight: LINE, color: paint(el.stroke), textAlign: inside ? 'center' : 'left',
        transform: el.angle ? `rotate(${el.angle}rad)` : undefined,
      }}
      onChange={(e) => {
        const { inputType, data } = e.nativeEvent as InputEvent;
        editor.typeText(e.target.value, !!inputType?.startsWith('insert') && !!data?.trim());
      }}
      onBlur={() => editor.finishText()}
      onKeyDown={(e) => { if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); e.currentTarget.blur(); } }} />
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
