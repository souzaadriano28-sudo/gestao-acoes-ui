import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { finalize, Observable } from 'rxjs';
import { AuthStore } from '../auth/auth.store';
import { AccountRole, AdminUser, AdminUsersService } from './admin-users.service';

@Component({
  selector: 'app-admin-users',
  templateUrl: './admin-users.html',
  styleUrl: './admin-users.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminUsersComponent implements OnInit {
  private readonly api = inject(AdminUsersService);
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  readonly roles: AccountRole[] = ['USER', 'ADMIN'];
  readonly users = signal<AdminUser[]>([]);
  readonly drafts = signal<Partial<Record<number, AccountRole[]>>>({});
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly saving = signal<number | null>(null);
  readonly error = signal('');
  readonly notice = signal('');

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    if (this.loading() || this.saving() !== null) return;
    this.loading.set(true);
    this.error.set('');
    this.notice.set('');
    this.api.list().pipe(
      takeUntilDestroyed(this.destroy),
      finalize(() => this.loading.set(false)),
    ).subscribe({
      next: users => {
        this.users.set(users);
        this.drafts.set({});
        this.loaded.set(true);
      },
      error: (error: unknown) => this.handleError(error, 'Não foi possível carregar as contas.'),
    });
  }

  selectedRoles(user: AdminUser): AccountRole[] {
    return this.drafts()[user.id] ?? user.roles;
  }

  selectRole(user: AdminUser, role: AccountRole, checked: boolean): void {
    const current = this.selectedRoles(user);
    const roles = this.roles.filter(value => value === role ? checked : current.includes(value));
    this.drafts.update(drafts => ({ ...drafts, [user.id]: roles }));
  }

  rolesChanged(user: AdminUser): boolean {
    const roles = this.selectedRoles(user);
    return roles.length !== user.roles.length || roles.some(role => !user.roles.includes(role));
  }

  saveRoles(user: AdminUser): void {
    this.update(user.id, this.api.setRoles(user.id, this.selectedRoles(user)));
  }

  toggleEnabled(user: AdminUser): void {
    this.update(user.id, this.api.setEnabled(user.id, !user.enabled));
  }

  private update(id: number, operation: Observable<AdminUser>): void {
    if (this.loading() || this.saving() !== null) return;
    this.saving.set(id);
    this.error.set('');
    this.notice.set('');
    operation.pipe(
      takeUntilDestroyed(this.destroy),
      finalize(() => this.saving.set(null)),
    ).subscribe({
      next: updated => {
        this.users.update(users => users.map(user => user.id === updated.id ? updated : user));
        this.drafts.update(drafts => ({ ...drafts, [updated.id]: undefined }));
        this.notice.set(`Conta ${updated.username} atualizada.`);
        if (updated.username === this.auth.state().username) this.recheckAccess();
      },
      error: (error: unknown) => this.handleError(error, 'Não foi possível atualizar a conta.'),
    });
  }

  private handleError(error: unknown, fallback: string): void {
    if (error instanceof HttpErrorResponse && error.status === 409 && error.error?.code === 'LAST_ACTIVE_ADMIN') {
      this.error.set('Mantenha pelo menos um administrador ativo.');
    } else if (error instanceof HttpErrorResponse && error.status === 403) {
      this.error.set('Sua conta já não tem acesso à administração.');
      this.recheckAccess();
    } else {
      this.error.set(fallback);
    }
  }

  private recheckAccess(): void {
    this.auth.ensureSession().pipe(takeUntilDestroyed(this.destroy)).subscribe(ok => {
      const state = this.auth.state();
      if (!ok) {
        void this.router.navigate(['/login'], { queryParams: { reason: state.status } });
      } else if (state.status === 'authenticated' && !state.canAdminister) {
        void this.router.navigateByUrl(state.canOperate ? '/dashboard' : '/sem-acesso');
      }
    });
  }
}
