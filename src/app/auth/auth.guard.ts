import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { AuthStore } from './auth.store';
import { safeReturnUrl } from './auth.interceptor';

export const authGuard: CanActivateFn = (route, navigation) => {
  const store = inject(AuthStore);
  const router = inject(Router);
  return store.ensureSession().pipe(map(ok => {
    const session = store.state();
    if (!ok || session.status !== 'authenticated') {
      const reason = session.status === 'expired' || session.status === 'unavailable' ? session.status : undefined;
      return router.createUrlTree(['/login'], { queryParams: { returnUrl: safeReturnUrl(navigation.url), reason } });
    }
    const role = route.data['role'];
    if (role === 'ADMIN' && !session.canAdminister || role === 'USER' && !session.canOperate) {
      return router.parseUrl(session.canOperate ? '/dashboard' : session.canAdminister ? '/admin/usuarios' : '/sem-acesso');
    }
    return true;
  }));
};
