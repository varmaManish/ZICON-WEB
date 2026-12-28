import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { Limits, User } from './models';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private base = environment.apiUrl;

  /** Access token lives in memory only; the refresh token is an httpOnly cookie. */
  private _access = signal<string | null>(null);
  readonly user = signal<User | null>(null);
  readonly limits = signal<Limits | null>(null);
  readonly isAdmin = computed(() => this.user()?.role === 'ADMIN');
  private refreshing: Promise<boolean> | null = null;

  get accessToken() {
    return this._access();
  }

  isLoggedIn() {
    return !!this._access();
  }

  async login(email: string, password: string) {
    const r = await firstValueFrom(
      this.http.post<{ access: string; user: User }>(
        `${this.base}/auth/login/`, { email, password }, { withCredentials: true }),
    );
    this._access.set(r.access);
    this.user.set(r.user);
    await this.loadLimits();
  }

  async register(email: string, password: string) {
    await firstValueFrom(this.http.post(`${this.base}/auth/register/`, { email, password }));
    await this.login(email, password);
  }

  async resendVerification() {
    await firstValueFrom(this.http.post(`${this.base}/auth/resend-verification/`, {}));
  }

  /** Re-read the profile and plan limits (after an admin changed the plan, the gateway kicks the socket). */
  async refreshProfile() {
    try {
      this.user.set(await firstValueFrom(this.http.get<User>(`${this.base}/me/`)));
      await this.loadLimits();
    } catch { /* keep what we have; the next request will surface a real auth problem */ }
  }

  async loadLimits() {
    this.limits.set(await firstValueFrom(this.http.get<Limits>(`${this.base}/me/limits/`)));
  }

  /** Single-flight silent refresh (also used on app start to restore the session). */
  refresh(): Promise<boolean> {
    this.refreshing ??= firstValueFrom(
      this.http.post<{ access: string }>(`${this.base}/auth/refresh/`, {}, { withCredentials: true }),
    )
      .then((r) => {
        this._access.set(r.access);
        return true;
      })
      .catch(() => false)
      .finally(() => (this.refreshing = null));
    return this.refreshing;
  }

  async restore(): Promise<boolean> {
    if (environment.useMock) return true;
    if (!(await this.refresh())) return false;
    const me = await firstValueFrom(this.http.get<User>(`${this.base}/me/`));
    this.user.set(me);
    await this.loadLimits();
    return true;
  }

  async logout() {
    try {
      await firstValueFrom(this.http.post(`${this.base}/auth/logout/`, {}, { withCredentials: true }));
    } finally {
      this._access.set(null);
      this.user.set(null);
      this.limits.set(null);
      this.router.navigateByUrl('/login');
    }
  }
}
