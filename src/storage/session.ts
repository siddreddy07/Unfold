// The open board: load, autosave, switch. One instance for the whole app.
import { count } from '../pulse';
import { renderToCanvas, toBlob } from '../canvas/exportImage';
import { theme } from '../canvas/theme';
import type { Editor } from '../editor/editor';
import { uid, type El } from '../shapes/types';
import { deleteBoard, getBoard, getSetting, listBoards, putBoard, setSetting, type BoardRecord } from './db';
import { parseBoard } from './files';
import { cleanName, nextDefaultName } from './naming';

export type SaveState = 'Saved' | 'Saving' | 'Not saved';
/** How long a cleared canvas can still be brought back. */
export const UNDO_MS = 8000;

export class Session {
  board: BoardRecord | null = null;
  state: SaveState = 'Saved';
  private saved = 0;
  private timer = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private listeners = new Set<() => void>();
  version = 0;
  /** A cleared canvas that is still within its time to undo. It stays saved until the time is up. */
  cleared: { elements: El[]; at: number } | null = null;
  private fuse = 0;

  constructor(private editor: Editor) {
    editor.subscribe(() => {
      // Ctrl Z brought it back.
      if (this.cleared && this.has(this.cleared.elements)) this.settle();
      if (!this.board || editor.docVersion === this.saved) return;
      this.setState('Saving');
      clearTimeout(this.timer);
      this.timer = window.setTimeout(() => void this.save(), 1000);
    });
  }

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => void this.listeners.delete(fn); };
  private emit() { this.version++; this.listeners.forEach((f) => f()); }
  private setState(s: SaveState) { if (this.state !== s) { this.state = s; this.emit(); } }

  private has(els: El[]) {
    const now = new Set(this.editor.elements.map((e) => e.id));
    return els.some((e) => now.has(e.id));
  }

  /** Stop the countdown, whichever way it ended. */
  private settle() {
    clearTimeout(this.fuse);
    this.cleared = null;
    this.emit();
  }

  clear() {
    if (this.editor.locked || !this.editor.elements.length) return;
    const elements = [...(this.cleared?.elements ?? []), ...this.editor.elements];
    this.settle();
    this.editor.clearBoard();
    this.cleared = { elements, at: Date.now() };
    this.fuse = window.setTimeout(() => this.expire(), UNDO_MS);
    this.emit();
  }

  undoClear() {
    if (!this.cleared || this.editor.locked) return;
    this.editor.restore(this.cleared.elements);
  }

  private expire() {
    // Not while something is being drawn or dragged.
    if (this.editor.locked || this.editor.busy) { this.fuse = window.setTimeout(() => this.expire(), 300); return; }
    this.settle();
    this.editor.forget();
    this.saved = -1;
    void this.save();
  }

  get dirty() { return !!this.board && this.editor.docVersion !== this.saved; }

  /** Restore the last board. Returns false when it could not, so the library can offer the others. */
  async start(): Promise<boolean> {
    const last = await getSetting<string | null>('lastBoard', null);
    if (last) {
      const board = await getBoard(last).catch(() => undefined);
      if (board && Array.isArray(board.elements)) { await this.show(board); return true; }
    }
    if ((await listBoards()).length) return false;
    await this.create();
    return true;
  }

  save(): Promise<boolean> {
    clearTimeout(this.timer);
    const task = this.queue.then(async () => {
      const board = this.board;
      if (!board) return true;
      // Wait out a drag, so a half-moved board is never written.
      if (this.editor.busy) { this.timer = window.setTimeout(() => void this.save(), 300); return false; }
      const version = this.editor.docVersion;
      // Until the time is up, what was cleared is still part of the board: closing the tab loses nothing.
      const elements = this.cleared ? [...this.cleared.elements, ...this.editor.elements] : this.editor.elements;
      const next: BoardRecord = {
        ...board, elements, view: this.editor.view, sketch: this.editor.sketch, updatedAt: Date.now(),
      };
      try {
        next.thumbnail = await toBlob(renderToCanvas(next.elements, next.sketch, theme.paper, 1, 320));
        await putBoard(next);
        if (this.board?.id === next.id) { this.board = { ...next, name: this.board.name }; this.saved = version; }
        this.setState(this.editor.docVersion === this.saved ? 'Saved' : 'Saving');
        return true;
      } catch (err) {
        console.error(err);
        this.setState('Not saved');
        return false;
      }
    });
    this.queue = task;
    return task;
  }

  private async show(board: BoardRecord) {
    this.board = board;
    this.saved = 0;
    this.editor.load(board);
    this.state = 'Saved';
    this.emit();
    await setSetting('lastBoard', board.id);
  }

  private async leave() {
    this.editor.finishText();
    this.editor.cancel();
    // Leaving the board is not waiting out the timer either.
    this.undoClear();
    if (this.dirty && !(await this.save())) throw new Error('This board could not be saved, so it stays open. Export it to keep a copy.');
  }

  async open(id: string) {
    await this.leave();
    const board = await getBoard(id);
    if (!board) throw new Error('That board no longer exists.');
    await this.show(board);
  }

  private async add(board: BoardRecord) {
    board.thumbnail = await toBlob(renderToCanvas(board.elements, board.sketch, theme.paper, 1, 320));
    await putBoard(board);
    await this.show(board);
  }

  async create() {
    count('board');
    await this.leave();
    const now = Date.now();
    await this.add({
      id: uid(), name: nextDefaultName((await listBoards()).map((b) => b.name)), createdAt: now, updatedAt: now,
      schemaVersion: 1, elements: [], view: { x: 0, y: 0, zoom: 1, grid: false }, sketch: true,
    });
  }

  async importFile(file: File) {
    if (file.size > 20_000_000) throw new Error('That file is larger than 20 MB.');
    const board = parseBoard(await file.text());
    await this.leave();
    await this.add(board);
  }

  async duplicate(id: string) {
    if (this.board?.id === id) await this.leave();
    const source = await getBoard(id);
    if (!source) return;
    const now = Date.now();
    await putBoard({ ...source, id: uid(), name: cleanName(`${source.name} copy`), createdAt: now, updatedAt: now });
    this.emit();
  }

  async rename(id: string, raw: string) {
    const name = cleanName(raw);
    if (!name) return;
    if (this.board?.id === id) {
      // Leaving the name box without a change is not an edit.
      if (name === this.board.name) return;
      this.board = { ...this.board, name };
      this.emit();
      this.editor.view = { ...this.editor.view };
      this.saved = -1;
      await this.save();
    } else {
      const board = await getBoard(id);
      if (board && board.name !== name) await putBoard({ ...board, name, updatedAt: Date.now() });
      this.emit();
    }
  }

  /** Let go of the open board without saving, before its data is erased. */
  async close() {
    this.settle();
    clearTimeout(this.timer);
    await this.queue;
    this.board = null;
  }

  async remove(id: string) {
    const open = this.board?.id === id;
    if (open) { this.settle(); clearTimeout(this.timer); await this.queue; this.board = null; }
    await deleteBoard(id);
    if (open) {
      const [next] = await listBoards();
      if (next) await this.show(next);
      else await this.create();
    }
    this.emit();
  }
}
