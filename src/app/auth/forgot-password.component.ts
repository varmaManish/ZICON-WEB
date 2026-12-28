import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-forgot-password',
  imports: [FormsModule, RouterLink],
  template: `
    <main><form class="card" (ngSubmit)="send()" novalidate>
      <a routerLink="/login" class="back-btn"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>Back to sign in</a>
      <h1>Forgot your password?</h1>
      @if (done()) {
        <p class="ok">If an account exists for <b>{{ email }}</b>, we've sent a link to reset the password. It works once and expires in 1 hour.</p>
      } @else {
        <p class="sub">Enter your email and we'll send you a reset link.</p>
        <label for="email">Email</label>
        <input id="email" name="email" type="email" autocomplete="username" [(ngModel)]="email" placeholder="you@example.com" />
        @if (error()) { <div class="banner" role="alert">{{ error() }}</div> }
        <button type="submit" [disabled]="busy()">{{ busy() ? 'Sending…' : 'Send reset link' }}</button>
      }
    </form></main>
  `,
  styleUrl: './auth-card.scss',
})
export class ForgotPasswordComponent {
  private http = inject(HttpClient);
  email = '';
  readonly busy = signal(false);
  readonly done = signal(false);
  readonly error = signal('');

  async send() {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(this.email.trim())) {
      return this.error.set('Enter a valid email address.');
    }
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.http.post(`${environment.apiUrl}/auth/password-reset/`, { email: this.email.trim() }));
      this.done.set(true); // same message whether or not the account exists
    } catch (e: any) {
      this.error.set(e?.status === 429 ? 'Too many requests. Please wait a minute.' : 'Could not send the email. Try again shortly.');
    } finally {
      this.busy.set(false);
    }
  }
}
