import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';

type Mode = 'login' | 'register';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** 0-4 rough strength score for the hint bar (the server still enforces its own rules). */
export function passwordScore(pw: string): number {
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++;
  return s;
}

@Component({
  selector: 'app-login',
  imports: [FormsModule, RouterLink],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent implements OnInit {
  /** Decorative plot on the brand panel: fixed candles so it looks the same every visit. */
  readonly candles = (() => {
    const closes = [40, 46, 43, 52, 49, 58, 54, 63, 60, 70, 66, 76, 72, 83];
    let prev = 38;
    return closes.map((c, i) => {
      const o = prev; prev = c;
      const y = (v: number) => 200 - v * 2.1;
      return { x: 24 + i * 26, up: c >= o, top: y(Math.max(o, c)), h: Math.max(3, Math.abs(y(o) - y(c))),
               wt: y(Math.max(o, c) + 4), wb: y(Math.min(o, c) - 4), i };
    });
  })();

  private auth = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  readonly mode = signal<Mode>('login');
  readonly busy = signal(false);
  readonly error = signal('');
  readonly showPw = signal(false);
  readonly submitted = signal(false);

  email = '';
  password = '';
  confirm = '';
  private _pw = signal('');

  readonly score = computed(() => passwordScore(this._pw()));
  readonly scoreLabel = computed(() => ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'][this.score()]);

  ngOnInit() {
    if (this.route.snapshot.queryParamMap.get('mode') === 'register') this.mode.set('register');
  }

  setMode(m: Mode) {
    this.mode.set(m);
    this.error.set('');
    this.submitted.set(false);
  }

  onPasswordInput(v: string) {
    this.password = v;
    this._pw.set(v);
  }

  // ---- field validation (shown after the first submit attempt) ----
  get emailError() {
    if (!this.email) return 'Enter your email.';
    return EMAIL_RE.test(this.email.trim()) ? '' : 'Enter a valid email address.';
  }
  get passwordError() {
    if (!this.password) return 'Enter your password.';
    if (this.mode() === 'register' && this.password.length < 8) return 'Use at least 8 characters.';
    return '';
  }
  get confirmError() {
    return this.mode() === 'register' && this.confirm !== this.password ? 'Passwords do not match.' : '';
  }
  get valid() {
    return !this.emailError && !this.passwordError && !this.confirmError;
  }

  async submit() {
    this.submitted.set(true);
    this.error.set('');
    if (!this.valid) return;
    this.busy.set(true);
    const email = this.email.trim().toLowerCase();
    try {
      if (this.mode() === 'register') await this.auth.register(email, this.password);
      else await this.auth.login(email, this.password);
      await this.router.navigateByUrl('/terminal');
    } catch (e: any) {
      this.error.set(this.friendly(e));
    } finally {
      this.busy.set(false);
    }
  }

  /** Map the API's {code, message, details} error body to one readable sentence. */
  private friendly(e: any): string {
    if (e?.status === 0) return 'Cannot reach the server. Check your connection and try again.';
    if (e?.status === 429) return 'Too many attempts. Please wait a minute and try again.';
    const d = e?.error?.details;
    const first = (v: unknown) => (Array.isArray(v) ? String(v[0]) : typeof v === 'string' ? v : '');
    if (d && typeof d === 'object') {
      const msg = first(d.email) || first(d.password) || first(d.detail) || first(d.non_field_errors);
      if (msg) return msg;
    }
    if (e?.status === 400 && this.mode() === 'login') return 'Invalid email or password.';
    return e?.error?.message || 'Something went wrong. Please try again.';
  }
}
