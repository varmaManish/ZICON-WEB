import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError, timer } from 'rxjs';
import { AuthService } from './auth.service';

const isAuthCall = (url: string) => /\/auth\/(login|register|refresh|logout)\//.test(url);

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const withToken = (token: string | null) =>
    token && !isAuthCall(req.url)
      ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
      : req;

  return next(withToken(auth.accessToken)).pipe(
    catchError((err: HttpErrorResponse) => {
      // Rate limited: a read is safe to repeat, so wait for Retry-After (max 15 s) and try once more.
      if (err.status === 429 && req.method === 'GET' && !isAuthCall(req.url)) {
        const wait = Math.min(Number(err.headers.get('Retry-After')) || 3, 15) * 1000;
        return timer(wait).pipe(switchMap(() => next(withToken(auth.accessToken))));
      }
      if (err.status !== 401 || isAuthCall(req.url)) return throwError(() => err);
      // access token expired: refresh once (single-flight), retry the original request
      return from(auth.refresh()).pipe(
        switchMap((ok) => {
          if (!ok) {
            auth.logout();
            return throwError(() => err);
          }
          return next(withToken(auth.accessToken));
        }),
      );
    }),
  );
};
