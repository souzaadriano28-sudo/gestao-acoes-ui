# GestaoAcoesUi

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 21.2.13.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

Browser calls use the relative `/api` prefix. `proxy.conf.json` removes that prefix and forwards to the local backend on `127.0.0.1:8080`, matching the browser contract used by the containerized Nginx runtime.

## Autenticação

O login recebe o JWT do backend e guarda apenas esse token no `sessionStorage` da aba. Ao recarregar, o frontend confirma a identidade e as permissões nas rotas protegidas. As chamadas Bearer usam `/api` sem cookie nem CSRF. Login, cadastro e logout ainda usam CSRF para o fluxo de compatibilidade do backend. Em caso de `401` da API protegida ou logout, o frontend limpa o acesso local.

Contas com `ADMIN` veem a tela **Contas**. O acesso à carteira exige `USER`, inclusive para administradores. O backend continua aplicando os papéis e o isolamento por proprietário.

## Container runtime

The multi-stage `Dockerfile` builds Angular with Node and copies only production browser assets into unprivileged Nginx. Nginx listens on port 8080, serves `/health`, falls back to `index.html` for client-side routes, and proxies `/api/*` to the `backend` Compose service. Build and run the complete three-service environment from the parent integration repository with `docker compose up -d --build` after supplying the required secrets outside Git.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
npm run e2e
```

O Playwright inicia um backend descartável no modo local com uma chave JWT aleatória por execução. Os cenários financeiros usam uma conta cadastrada com papel `USER` e a verificação administrativa usa o `ADMIN` de bootstrap.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
