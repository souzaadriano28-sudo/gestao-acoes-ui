import { Routes } from '@angular/router';
import { authGuard } from './auth/auth.guard';
import { ProtectedLayoutComponent } from './auth/protected-layout/protected-layout';
import { AcaoComponent } from './components/acao/acao';
import { CarteiraComponent } from './components/carteira/carteira';
import { CorretoraComponent } from './components/corretora/corretora';
import { DashboardComponent } from './components/dashboard/dashboard';
import { OperacoesComponent } from './components/operacoes/operacoes';
import { NoAccessComponent } from './auth/no-access';
import { NotFoundComponent } from './shared/pages/not-found/not-found';

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./auth/login-page/login-page').then(module => module.LoginPageComponent), title: 'Acesso | Atlas Carteira' },
  { path: 'register', loadComponent: () => import('./auth/register-page/register-page').then(module => module.RegisterPageComponent), title: 'Criar conta | Atlas Carteira' },
  {
    path: '', component: ProtectedLayoutComponent, canActivateChild: [authGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      { path: 'dashboard', component: DashboardComponent, data: { role: 'USER' }, title: 'Dashboard | Atlas Carteira' },
      { path: 'carteira', component: CarteiraComponent, data: { role: 'USER' }, title: 'Carteira | Atlas Carteira' },
      { path: 'acoes', component: AcaoComponent, data: { role: 'USER' }, title: 'Ações | Atlas Carteira' },
      { path: 'corretoras', component: CorretoraComponent, data: { role: 'USER' }, title: 'Corretoras | Atlas Carteira' },
      { path: 'operacoes', component: OperacoesComponent, data: { role: 'USER' }, title: 'Operações | Atlas Carteira' },
      { path: 'admin/usuarios', loadComponent: () => import('./admin/admin-users').then(module => module.AdminUsersComponent), data: { role: 'ADMIN' }, title: 'Contas | Atlas Carteira' },
      { path: 'sem-acesso', component: NoAccessComponent, title: 'Acesso | Atlas Carteira' },
      { path: '**', component: NotFoundComponent, title: 'Página não encontrada | Atlas Carteira' }
    ]
  }
];
