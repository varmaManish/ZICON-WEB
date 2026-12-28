import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { Drawing } from '../chart/drawing/drawing.model';
import { IndicatorSpec, isValidSpec } from '../chart/indicators/indicators';
import { Timeframe } from './models';

export interface LayoutState {
  symbol: string;
  timeframe: Timeframe;
  indicators: IndicatorSpec[];
}

export const DEFAULT_LAYOUT: LayoutState = { symbol: 'BTCUSDT', timeframe: '1m', indicators: [] };

// ---- pure helpers (unit-tested) -------------------------------------------------------
export interface DrawingDiff {
  added: Drawing[];
  changed: Drawing[];
  removed: string[];
}

export function diffDrawings(prev: readonly Drawing[], next: readonly Drawing[]): DrawingDiff {
  const before = new Map(prev.map((d) => [d.id, d]));
  const afterIds = new Set(next.map((d) => d.id));
  const added: Drawing[] = [];
  const changed: Drawing[] = [];
  for (const d of next) {
    const old = before.get(d.id);
    if (!old) added.push(d);
    else if (JSON.stringify([old.points, old.style]) !== JSON.stringify([d.points, d.style])) changed.push(d);
  }
  return { added, changed, removed: prev.filter((d) => !afterIds.has(d.id)).map((d) => d.id) };
}

export const toApiDrawing = (symbol: string, d: Drawing) => ({
  id: d.id, symbol, tool_type: d.tool, coordinates: d.points, style: d.style,
});

export const fromApiDrawing = (a: any): Drawing => ({
  id: a.id, tool: a.tool_type, points: a.coordinates, style: { color: '#2962ff', width: 2, ...a.style },
});

/** Keep only well-formed saved indicators (a corrupt entry must never break the chart). */
export const cleanIndicators = (v: unknown): IndicatorSpec[] => (Array.isArray(v) ? v.filter(isValidSpec) : []);

// ---- abstraction ------------------------------------------------------------------------
export abstract class WorkspaceStore {
  abstract loadLayout(): Promise<LayoutState>;
  abstract saveLayout(state: LayoutState): Promise<void>;
  abstract loadDrawings(symbol: string): Promise<Drawing[]>;
  /** Persist the difference between what the server has (`prev`) and `next`. */
  abstract saveDrawings(symbol: string, prev: readonly Drawing[], next: readonly Drawing[]): Promise<void>;
}

@Injectable()
export class MockWorkspaceStore extends WorkspaceStore {
  async loadLayout(): Promise<LayoutState> {
    try {
      const raw = JSON.parse(localStorage.getItem('zicon.layout') ?? 'null');
      return raw ? { ...DEFAULT_LAYOUT, ...raw, indicators: cleanIndicators(raw.indicators) } : DEFAULT_LAYOUT;
    } catch {
      return DEFAULT_LAYOUT;
    }
  }

  async saveLayout(state: LayoutState) {
    try { localStorage.setItem('zicon.layout', JSON.stringify(state)); } catch { /* blocked */ }
  }

  async loadDrawings(symbol: string): Promise<Drawing[]> {
    try {
      return JSON.parse(localStorage.getItem(`zicon.drawings.${symbol}`) ?? '[]');
    } catch {
      return [];
    }
  }

  async saveDrawings(symbol: string, _prev: readonly Drawing[], next: readonly Drawing[]) {
    try { localStorage.setItem(`zicon.drawings.${symbol}`, JSON.stringify(next)); } catch { /* blocked */ }
  }
}

@Injectable()
export class ApiWorkspaceStore extends WorkspaceStore {
  private http = inject(HttpClient);
  private base = environment.apiUrl;
  private layoutId: string | null = null;
  private etag: string | null = null;

  async loadLayout(): Promise<LayoutState> {
    let list = await firstValueFrom(this.http.get<any[]>(`${this.base}/layouts/`));
    if (!list.length) {
      list = [await firstValueFrom(
        this.http.post<any>(`${this.base}/layouts/`, { name: 'Default', active_symbol: DEFAULT_LAYOUT.symbol, timeframe: '1m', indicators: [] }))];
    }
    this.layoutId = list[0].id;
    await this.refreshEtag();
    const l = list[0];
    return {
      symbol: l.active_symbol ?? DEFAULT_LAYOUT.symbol,
      timeframe: l.timeframe ?? '1m',
      indicators: cleanIndicators(l.indicators),
    };
  }

  private async refreshEtag() {
    const r = await firstValueFrom(
      this.http.get(`${this.base}/layouts/${this.layoutId}/`, { observe: 'response' }));
    this.etag = r.headers.get('ETag');
  }

  async saveLayout(state: LayoutState) {
    if (!this.layoutId) return;
    const body = { active_symbol: state.symbol, timeframe: state.timeframe, indicators: state.indicators };
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await firstValueFrom(this.http.patch(
          `${this.base}/layouts/${this.layoutId}/`, body,
          { observe: 'response', headers: { 'If-Match': this.etag ?? '' } }));
        this.etag = r.headers.get('ETag');
        return;
      } catch (e: any) {
        if (e?.status !== 412 || attempt === 1) throw e;
        await this.refreshEtag(); // changed elsewhere (another tab): take the new tag and retry once
      }
    }
  }

  async loadDrawings(symbol: string): Promise<Drawing[]> {
    if (!this.layoutId) return [];
    const list = await firstValueFrom(
      this.http.get<any[]>(`${this.base}/layouts/${this.layoutId}/drawings/`, { params: { symbol } }));
    return list.map(fromApiDrawing);
  }

  async saveDrawings(symbol: string, prev: readonly Drawing[], next: readonly Drawing[]) {
    if (!this.layoutId) return;
    const url = `${this.base}/layouts/${this.layoutId}/drawings/`;
    const diff = diffDrawings(prev, next);
    for (const d of diff.added) await firstValueFrom(this.http.post(url, toApiDrawing(symbol, d)));
    for (const d of diff.changed) {
      const { id: _id, symbol: _s, ...patch } = toApiDrawing(symbol, d);
      await firstValueFrom(this.http.patch(`${url}${d.id}/`, patch));
    }
    for (const id of diff.removed) await firstValueFrom(this.http.delete(`${url}${id}/`));
  }
}
