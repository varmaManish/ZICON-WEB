import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';

export type Theme = 'dark' | 'light';
const KEY = 'zicon.theme';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private doc = inject(DOCUMENT);
  private browser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly theme = signal<Theme>(this.initial());

  constructor() { this.apply(this.theme()); }

  toggle(): void {
    const t: Theme = this.theme() === 'dark' ? 'light' : 'dark';
    this.theme.set(t);
    this.apply(t);
    try { localStorage.setItem(KEY, t); } catch { /* storage unavailable */ }
  }

  private initial(): Theme {
    if (!this.browser) return 'dark';
    try {
      const s = localStorage.getItem(KEY);
      if (s === 'light' || s === 'dark') return s;
    } catch { /* ignore */ }
    return 'dark';
  }

  private apply(t: Theme): void {
    this.doc.documentElement.setAttribute('data-theme', t);
    this.doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#0a1316' : '#f4f8f6');
  }
}
