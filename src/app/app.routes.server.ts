import { RenderMode, ServerRoute } from '@angular/ssr';

/** Only the public home page is rendered to static HTML at build time (for search engines and link previews).
 *  Everything else is behind a login or needs the browser, so it stays a normal client-side page. */
export const serverRoutes: ServerRoute[] = [
  { path: '', renderMode: RenderMode.Prerender },
  { path: '**', renderMode: RenderMode.Client },
];
