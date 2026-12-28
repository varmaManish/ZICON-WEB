import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

// NOTE: inject() only works synchronously, so every dependency is taken BEFORE the first await.

export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (environment.useMock || auth.isLoggedIn() || (await auth.restore())) return true;
  return router.parseUrl('/login');
};

export const adminGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (environment.useMock) return true;
  if (!auth.isLoggedIn() && !(await auth.restore())) return router.parseUrl('/login');
  return auth.isAdmin() ? true : router.parseUrl('/terminal');
};
