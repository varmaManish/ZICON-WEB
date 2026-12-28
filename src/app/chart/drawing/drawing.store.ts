import { Drawing } from './drawing.model';

/** Plain (framework-free) store with undo/redo and an optional per-symbol cap (FREE tier = 5). */
export class DrawingStore {
  private items: Drawing[] = [];
  private undoStack: Drawing[][] = [];
  private redoStack: Drawing[][] = [];
  private listeners = new Set<() => void>();

  constructor(private maxPerSymbol: number | null = null) {}

  get all(): readonly Drawing[] {
    return this.items;
  }

  setLimit(max: number | null) {
    this.maxPerSymbol = max;
  }

  canAdd(): boolean {
    return this.maxPerSymbol === null || this.items.length < this.maxPerSymbol;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Replace everything (e.g. loading a symbol's saved drawings); clears history. */
  load(drawings: Drawing[]) {
    this.items = drawings.map((d) => structuredClone(d));
    this.undoStack = [];
    this.redoStack = [];
    this.emit();
  }

  add(d: Drawing): boolean {
    if (!this.canAdd()) return false;
    this.commit(() => this.items.push(structuredClone(d)));
    return true;
  }

  update(id: string, patch: Partial<Pick<Drawing, 'points' | 'style'>>) {
    if (!this.items.some((d) => d.id === id)) return;
    this.commit(() => {
      this.items = this.items.map((d) => (d.id === id ? { ...d, ...structuredClone(patch) } : d));
    });
  }

  remove(id: string) {
    if (!this.items.some((d) => d.id === id)) return;
    this.commit(() => (this.items = this.items.filter((d) => d.id !== id)));
  }

  /** Live drag preview: mutate without pushing history; call `update` on release. */
  preview(id: string, points: Drawing['points']) {
    this.items = this.items.map((d) => (d.id === id ? { ...d, points } : d));
    this.emit();
  }

  undo() {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.redoStack.push(this.items);
    this.items = prev;
    this.emit();
  }

  redo() {
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push(this.items);
    this.items = next;
    this.emit();
  }

  private commit(mutate: () => void) {
    this.undoStack.push(this.items.map((d) => structuredClone(d)));
    this.redoStack = [];
    mutate();
    this.emit();
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }
}
