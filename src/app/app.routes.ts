import { Routes } from '@angular/router';
import { adminGuard, authGuard } from './core/auth.guard';

export const routes: Routes = [
  { path: 'login', title: 'Sign in | Zicon', data: { noindex: true }, loadComponent: () => import('./auth/login.component').then((m) => m.LoginComponent) },
  {
    path: 'forgot-password',
    title: 'Reset your password | Zicon',
    data: { noindex: true },
    loadComponent: () => import('./auth/forgot-password.component').then((m) => m.ForgotPasswordComponent),
  },
  {
    path: 'reset-password',
    title: 'Choose a new password | Zicon',
    data: { noindex: true },
    loadComponent: () => import('./auth/reset-password.component').then((m) => m.ResetPasswordComponent),
  },
  {
    path: 'verify-email',
    title: 'Verify your email | Zicon',
    data: { noindex: true },
    loadComponent: () => import('./auth/verify-email.component').then((m) => m.VerifyEmailComponent),
  },
  {
    path: 'terminal',
    title: 'Terminal | Zicon',
    data: { noindex: true },
    canActivate: [authGuard],
    loadComponent: () => import('./chart/chart.component').then((m) => m.ChartComponent),
  },
  {
    path: 'admin',
    title: 'Admin | Zicon',
    data: { noindex: true },
    canActivate: [adminGuard],
    loadComponent: () => import('./admin/admin.component').then((m) => m.AdminComponent),
  },
  { path: '', pathMatch: 'full', title: 'Zicon: Free live crypto charts with drawing tools and indicators', loadComponent: () => import('./home/home.component').then((m) => m.HomeComponent) },
  { path: '**', redirectTo: '' },
];
