import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideRouter, withInMemoryScrolling } from '@angular/router';
import { environment } from '../environments/environment';
import { routes } from './app.routes';
import { ApiCandleSource, CandleSource, MockCandleSource } from './core/candle.source';
import { authInterceptor } from './core/auth.interceptor';
import { ApiQuoteSource, MockQuoteSource, QuoteSource } from './core/quote.source';
import { ApiWorkspaceStore, MockWorkspaceStore, WorkspaceStore } from './core/workspace.store';
import { ApiWatchlistStore, MockWatchlistStore, WatchlistStore } from './core/watchlist.store';
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes, withInMemoryScrolling({ anchorScrolling: 'enabled', scrollPositionRestoration: 'enabled' })),
    provideHttpClient(withInterceptors([authInterceptor])),
    { provide: CandleSource, useClass: environment.useMock ? MockCandleSource : ApiCandleSource },
    { provide: WorkspaceStore, useClass: environment.useMock ? MockWorkspaceStore : ApiWorkspaceStore },
    { provide: QuoteSource, useClass: environment.useMock ? MockQuoteSource : ApiQuoteSource },
    { provide: WatchlistStore, useClass: environment.useMock ? MockWatchlistStore : ApiWatchlistStore }, provideClientHydration(withEventReplay()),
  ],
};
