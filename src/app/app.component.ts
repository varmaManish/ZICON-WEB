import { Component, inject } from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { ThemeService } from './core/theme.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `
    <router-outlet />
    <button class="theme-toggle" type="button" (click)="theme.toggle()"
      [attr.aria-label]="theme.theme() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'"
      [title]="theme.theme() === 'dark' ? 'Light theme' : 'Dark theme'">
      {{ theme.theme() === 'dark' ? '☀' : '🌙' }}
    </button>
  `,
  styles: [`
    .theme-toggle {
      position: fixed; right: 14px; bottom: 14px; z-index: 100; width: 40px; height: 40px;
      border-radius: 50%; border: 1px solid var(--border); background: var(--surface); color: var(--strong);
      font-size: 18px; line-height: 1; cursor: pointer; box-shadow: 0 4px 12px #0004;
    }
    .theme-toggle:hover { border-color: var(--accent-text); }
  `],
})
export class AppComponent {
  theme = inject(ThemeService);
  constructor() {
    const router = inject(Router), meta = inject(Meta);
    // Pages behind a login or used only to manage an account should never show up in search results.
    router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      let r = router.routerState.snapshot.root;
      while (r.firstChild) r = r.firstChild;
      meta.updateTag({ name: 'robots', content: r.data['noindex'] ? 'noindex,nofollow' : 'index,follow,max-image-preview:large' });
    });
  }
}
