import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map } from 'rxjs';

export type AccountRole = 'USER' | 'ADMIN';
export interface AdminUser {
  id: number;
  username: string;
  enabled: boolean;
  roles: AccountRole[];
}

@Injectable({ providedIn: 'root' })
export class AdminUsersService {
  private readonly http = inject(HttpClient);
  private readonly url = '/api/admin/usuarios';

  list() {
    return this.http.get<AdminUser[]>(this.url).pipe(map(users => users.map(publicFields)));
  }

  setEnabled(id: number, enabled: boolean) {
    return this.http.patch<AdminUser>(`${this.url}/${id}/status`, { enabled }).pipe(map(publicFields));
  }

  setRoles(id: number, roles: AccountRole[]) {
    return this.http.put<AdminUser>(`${this.url}/${id}/papeis`, { roles }).pipe(map(publicFields));
  }
}

function publicFields({ id, username, enabled, roles }: AdminUser): AdminUser {
  return { id, username, enabled, roles };
}
