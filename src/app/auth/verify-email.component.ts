import { HttpClient } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-verify-email',
  imports: [RouterLink],
  template: `
    <main class="card">
      @switch (state()) {
        @case ('working') { <p>Verifying your email…</p> }
        @case ('ok') { <h1>Email verified</h1><p>Live data is now enabled.</p><a routerLink="/terminal">Open terminal</a> }
        @case ('bad') { <h1>Link invalid or expired</h1><p>Log in and use "Resend verification" to get a new one.</p><a routerLink="/login">Go to login</a> }
      }
    </main>
  `,
  styles: `
    :host { display: grid; place-items: center; height: 100vh; background: #131722; color: #d1d4dc; font: 14px system-ui; }
    .card { width: 340px; padding: 28px; background: #1e222d; border-radius: 8px; text-align: center; }
    a { color: #5b8cff; }
  `,
})
export class VerifyEmailComponent implements OnInit {
  private http = inject(HttpClient);
  private route = inject(ActivatedRoute);
  readonly state = signal<'working' | 'ok' | 'bad'>('working');

  async ngOnInit() {
    const token = this.route.snapshot.queryParamMap.get('token');
    if (!token) {
      this.state.set('bad');
      return;
    }
    try {
      await firstValueFrom(this.http.post(`${environment.apiUrl}/auth/verify-email/`, { token }));
      this.state.set('ok');
    } catch {
      this.state.set('bad');
    }
  }
}
