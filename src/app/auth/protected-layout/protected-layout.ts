import { Component, computed, ElementRef, ViewChild } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../auth.service';
import { AuthStore } from '../auth.store';
import { AtlasIconComponent, AtlasIconName } from '../../shared/components/atlas-icon/atlas-icon';

type NavigationLink = { path: string; name: string; icon: AtlasIconName; role: 'USER' | 'ADMIN' };
const LINKS: NavigationLink[] = [
  { path: '/dashboard', name: 'Visão geral', icon: 'dashboard', role: 'USER' },
  { path: '/carteira', name: 'Carteira', icon: 'portfolio', role: 'USER' },
  { path: '/acoes', name: 'Ações', icon: 'assets', role: 'USER' },
  { path: '/corretoras', name: 'Corretoras', icon: 'brokers', role: 'USER' },
  { path: '/operacoes', name: 'Operações', icon: 'operations', role: 'USER' },
  { path: '/admin/usuarios', name: 'Contas', icon: 'users', role: 'ADMIN' },
];

@Component({
  selector: 'app-protected-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, AtlasIconComponent],
  templateUrl: './protected-layout.html',
  styleUrl: './protected-layout.css',
})
export class ProtectedLayoutComponent {
  @ViewChild('content') private content?: ElementRef<HTMLElement>;
  loggingOut = false;
  readonly links = computed(() => {
    const state = this.store.state();
    return state.status === 'authenticated'
      ? LINKS.filter(link => link.role === 'USER' ? state.canOperate : state.canAdminister)
      : [];
  });
  readonly home = computed(() => this.links()[0]?.path ?? '/sem-acesso');

  constructor(readonly store: AuthStore, private readonly auth: AuthService, private readonly router: Router) {}

  skipToContent(event: Event): void {
    event.preventDefault();
    this.content?.nativeElement.focus();
  }

  logout(): void {
    if (this.loggingOut) return;
    this.loggingOut = true;
    this.store.setAnonymous();
    const redirect = () => void this.router.navigate(['/login']);
    this.auth.logout().pipe(finalize(() => this.loggingOut = false)).subscribe({ complete: redirect, error: redirect });
  }
}
