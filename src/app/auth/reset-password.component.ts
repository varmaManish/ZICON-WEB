import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { passwordScore } from './login.component';

@Component({
  selector: 'app-reset-password',
  imports: [FormsModule, RouterLink],
  template: `
    <main><form class="card" (ngSubmit)="submit()" novalidate>
      <a routerLink="/login" class="back-btn"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>Back to sign in</a>
      @if (state() === 'done') {
        <h1>Password changed</h1>
        <p class="ok">You've been signed out everywhere. Sign in with your new password.</p>
        <a routerLink="/login" class="btn">Go to sign in</a>
      } @else if (!uid || !token) {
        <h1>Reset link incomplete</h1>
        <p class="sub">Open the link from your email again, or <a routerLink="/forgot-password">request a new one</a>.</p>
      } @else {
        <h1>Choose a new password</h1>
        <label for="pw">New password</label>
        <input id="pw" name="pw" [type]="show() ? 'text' : 'password'" autocomplete="new-password"
               [ngModel]="password" (ngModelChange)="onInput($event)" placeholder="At least 8 characters" />
        <div class="meter">
          <div class="bars">@for (i of [1, 2, 3, 4]; track i) { <span [class.fill]="score() >= i" [attr.data-s]="score()"></span> }</div>
          <small>{{ password ? label() : 'Use a mix of letters, numbers and symbols.' }}</small>
        </div>
        <label for="c">Confirm password</label>
        <input id="c" name="c" [type]="show() ? 'text' : 'password'" autocomplete="new-password" [(ngModel)]="confirm" />
        <label class="chk"><input type="checkbox" [checked]="show()" (change)="show.set(!show())" /> Show passwords</label>
        @if (error()) { <div class="banner" role="alert">{{ error() }}</div> }
        <button type="submit" [disabled]="state() === 'busy'">{{ state() === 'busy' ? 'Saving…' : 'Change password' }}</button>
        @if (invalidLink()) { <p class="sub"><a routerLink="/forgot-password">Request a new link</a></p> }
      }
    </form></main>
  `,
  styleUrl: './auth-card.scss',
})
export class ResetPasswordComponent {
  private http = inject(HttpClient);
  private route = inject(ActivatedRoute);
  readonly uid = this.route.snapshot.queryParamMap.get('uid');
  readonly token = this.route.snapshot.queryParamMap.get('token');

  password = '';
  confirm = '';
  private pw = signal('');
  readonly show = signal(false);
  readonly state = signal<'idle' | 'busy' | 'done'>('idle');
  readonly error = signal('');
  readonly invalidLink = signal(false);
  readonly score = computed(() => passwordScore(this.pw()));
  readonly label = computed(() => ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'][this.score()]);

  onInput(v: string) {
    this.password = v;
    this.pw.set(v);
  }

  async submit() {
    this.error.set('');
    if (this.password.length < 8) return this.error.set('Use at least 8 characters.');
    if (this.password !== this.confirm) return this.error.set('Passwords do not match.');
    this.state.set('busy');
    try {
      await firstValueFrom(this.http.post(`${environment.apiUrl}/auth/password-reset/confirm/`,
        { uid: this.uid, token: this.token, password: this.password }));
      this.state.set('done');
    } catch (e: any) {
      this.state.set('idle');
      if (e?.error?.code === 'INVALID_TOKEN') {
        this.invalidLink.set(true);
        return this.error.set('This reset link is invalid, already used, or has expired.');
      }
      const d = e?.error?.details?.password;
      this.error.set(Array.isArray(d) ? d[0] : e?.status === 429 ? 'Too many attempts. Please wait a minute.' : 'Could not change the password.');
    }
  }
}
