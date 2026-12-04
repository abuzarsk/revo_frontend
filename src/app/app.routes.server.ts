import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  {
    path: 'login',
    renderMode: RenderMode.Prerender,
  },
  {
    path: 'home',
    renderMode: RenderMode.Prerender,
  },
  // Auth-bound app shell depends on localStorage/token. Server HTML + hydration
  // leaves disconnected views (e.g. Submissions stuck on Loading). Client-only.
  {
    path: '**',
    renderMode: RenderMode.Client,
  },
];
