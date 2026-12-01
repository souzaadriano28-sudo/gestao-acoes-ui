import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-no-access',
  template: `<section class="panel"><h1>Acesso indisponível</h1>
    <p>Sua conta está autenticada, mas ainda não tem permissão para acessar uma área do Atlas.</p></section>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoAccessComponent {}
