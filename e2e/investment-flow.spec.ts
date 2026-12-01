import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import type { DashboardReadModel } from '../src/app/core/portfolio/portfolio.models';

const adminUsername = process.env['E2E_RUNTIME_ADMIN_USERNAME'] ?? process.env['E2E_ADMIN_USERNAME'];
const adminPassword = process.env['E2E_RUNTIME_ADMIN_PASSWORD'] ?? process.env['E2E_ADMIN_PASSWORD'];
const screenshotDir = process.env['E2E_SCREENSHOT_DIR'];
const providerBase = process.env['E2E_PROVIDER_CONTROL_URL'] ?? 'http://127.0.0.1:9190';

async function providerScenario(page: Page, provider: string, scenario: string): Promise<void> {
  const response = await page.request.post(`${providerBase}/control/scenario?provider=${provider}&scenario=${scenario}`);
  expect(response.ok(), `configurar ${provider}/${scenario}`).toBe(true);
}

const trader = testAccount();
test.beforeAll(async ({ request }) => { await registerUser(request, trader); });

function testAccount() {
  return { username: `atlas-user-${randomUUID().slice(0, 12)}`, password: `Atlas-E2E-${randomUUID()}!` };
}

async function registerUser(request: APIRequestContext, account: ReturnType<typeof testAccount>): Promise<void> {
  const csrfResponse = await request.get('/api/auth/csrf');
  expect(csrfResponse.ok()).toBe(true);
  const { token, headerName } = await csrfResponse.json();
  const response = await request.post('/api/auth/register', {
    headers: { [headerName]: token },
    data: { ...account, email: `${account.username}@example.test`,
      passwordConfirmation: account.password, termsAccepted: true },
  });
  expect(response.ok()).toBe(true);
}

async function login(page: Page, returnUrl = '/dashboard', account = trader): Promise<void> {
  await page.goto(returnUrl); await expect(page).toHaveURL(/\/login/);
  await page.getByLabel('Usuário').fill(account.username); await page.getByLabel('Senha', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Entrar com segurança' }).click(); await expect(page).toHaveURL(new RegExp(returnUrl));
}

async function bearerGet(page: Page, url: string) {
  const token = await page.evaluate(() => sessionStorage.getItem('atlas.access-token'));
  if (!token) throw new Error('O teste precisa de uma conta autenticada por Bearer.');
  return page.request.get(url, { headers: { Authorization: `Bearer ${token}` } });
}

async function loginWithPortfolio(page: Page, request: APIRequestContext, returnUrl = '/dashboard'): Promise<void> {
  const account = testAccount();
  await registerUser(request, account);
  await login(page, returnUrl, account);
  const token = await page.evaluate(() => sessionStorage.getItem('atlas.access-token'));
  const headers = { Authorization: `Bearer ${token}` };
  const asset = await page.request.post('/api/acoes', { headers, data: { ticker: 'AAPL', mercado: 'AMERICANO' } });
  expect(asset.status(), 'cadastrar ativo para o cenário').toBe(201);
  const broker = await page.request.post('/api/corretoras', { headers, data: { cnpj: '11222333000181', cep: '01001000' } });
  expect(broker.status(), 'cadastrar corretora para o cenário').toBe(201);
  const entry = await page.request.post('/api/operacoes', {
    headers,
    data: {
      tipo: 'COMPRA', ativoId: (await asset.json()).id, corretoraId: (await broker.json()).id,
      dataHora: new Date().toISOString().slice(0, 19), quantidade: 2,
      moeda: 'USD', precoUnitario: 100, idempotencyKey: randomUUID(),
    },
  });
  expect(entry.status(), 'registrar posição inicial para o cenário').toBe(201);
  await page.reload();
}

function positionCard(page: Page, ticker: string) {
  return page.getByRole('article').filter({ has: page.getByText(ticker, { exact: true }) });
}

async function audit(page: Page, name: string, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height }); await page.waitForTimeout(80);
  const accountName = page.locator('.account > span');
  if (await accountName.count()) await accountName.evaluate(element => { element.textContent = 'Conta de demonstração'; });
  const layout = await page.evaluate(() => ({ fits: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth,
    offenders: [...document.querySelectorAll<HTMLElement>('body *')].filter(element => element.getBoundingClientRect().right > document.documentElement.clientWidth + 1)
      .slice(0, 8).map(element => ({ tag: element.tagName, className: element.className, right: element.getBoundingClientRect().right, width: element.getBoundingClientRect().width })) }));
  expect(layout.fits, `${name} ${width}px sem overflow: ${JSON.stringify(layout)}`).toBe(true);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations, `${name} ${width}px axe`).toEqual([]);
  if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/${name}-${width}x${height}.png`, fullPage: true });
}

async function assertMobileNavigationClear(page: Page): Promise<void> {
  const navigation = page.getByRole('navigation', { name: 'Navegação principal móvel' });
  const controls = page.locator('main a, main button, main input, main select, main textarea, main [tabindex]');
  for (let index = 0; index < await controls.count(); index++) {
    const control = controls.nth(index);
    if (!await control.isVisible()) continue;
    await control.scrollIntoViewIfNeeded();
    await control.focus();
    await page.waitForTimeout(20);
    const controlBox = await control.boundingBox();
    const navigationBox = await navigation.boundingBox();
    if (!controlBox || !navigationBox) continue;
    const overlaps = controlBox.y < navigationBox.y + navigationBox.height && controlBox.y + controlBox.height > navigationBox.y;
    expect(overlaps, `navegação não cobre ${await control.getAttribute('id') ?? await control.textContent()}`).toBe(false);
  }
}

async function registerOperation(page: Page, type: 'COMPRA' | 'VENDA', asset: string, quantity: string): Promise<void> {
  const dialog = page.getByRole('dialog', { name: 'Adicionar operação', exact: true });
  await page.getByRole('button', { name: '+ Adicionar operação', exact: true }).click();
  await dialog.getByRole('radio', { name: type === 'COMPRA' ? 'Compra' : 'Venda', exact: true }).check();
  const [ticker] = asset.split(' · ');
  await dialog.getByRole('combobox', { name: 'Ativo', exact: true }).selectOption({ label: ticker });
  await dialog.getByRole('combobox', { name: 'Corretora', exact: true }).selectOption({ label: 'Corretora Teste' });
  await dialog.getByRole('spinbutton', { name: 'Quantidade', exact: true }).fill(quantity);
  await dialog.getByRole('button', { name: 'Revisar', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'Dados da operação', exact: true })).toBeVisible();

  const response = page.waitForResponse(item =>
    item.request().method() === 'POST' && new URL(item.url()).pathname === '/api/operacoes');
  await dialog.getByRole('button', { name: 'Confirmar registro', exact: true }).dblclick();
  expect((await response).status()).toBe(201);
  await expect(page.getByRole('status').filter({
    hasText: /^Registro histórico concluído e leituras confirmadas pelo backend\.$/,
  })).toBeVisible();
  await dialog.getByRole('button', { name: 'Fechar', exact: true }).click();
}

test('JWT e RBAC preservam a carteira de USER e restringem a administração', async ({ page, context, request }) => {
  const member = testAccount();
  await registerUser(request, member);
  await login(page, '/dashboard', member);
  await expect(page.getByRole('link', { name: 'Contas' })).toHaveCount(0);
  await context.clearCookies();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sua carteira' })).toBeVisible();
  await page.goto('/admin/usuarios');
  await expect(page).toHaveURL(/\/dashboard$/);

  if (!adminUsername || !adminPassword) throw new Error('Forneça uma conta ADMIN no runtime descartável.');
  await page.evaluate(() => sessionStorage.removeItem('atlas.access-token'));
  await login(page, '/admin/usuarios', { username: adminUsername, password: adminPassword });
  await expect(page.getByRole('heading', { name: 'Contas', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Visão geral' })).toHaveCount(0);
  const account = page.locator('.account-row').filter({ has: page.getByRole('heading', { name: member.username }) });
  await account.getByRole('checkbox', { name: 'ADMIN' }).check();
  await account.getByRole('button', { name: /Salvar papéis/ }).click();
  await expect(page.getByText(`Conta ${member.username} atualizada.`)).toBeVisible();
  await account.getByRole('button', { name: `Desativar ${member.username}` }).click();
  await expect(account.getByText('Desativada', { exact: true })).toBeVisible();
});

test('provedores simulados oferecem matriz controlada sem credenciais ou rede financeira real', async ({ page }) => {
  await page.request.post(`${providerBase}/control/reset`);
  const cases = [
    { provider: 'brapi', url: `${providerBase}/brapi/api/quote/PETR4?token=redacted-test-value` },
    { provider: 'twelvedata', url: `${providerBase}/twelvedata/quote?symbol=AAPL&apikey=redacted-test-value` },
    { provider: 'bcb', url: `${providerBase}/bcb/CotacaoDolarPeriodo(dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)?$format=json` },
    { provider: 'cvm', url: `${providerBase}/cvm/cad_intermed.zip` }
  ];
  for (const item of cases) {
    for (const scenario of ['success', 'stale', 'rate-limit', 'invalid', 'unavailable']) {
      await providerScenario(page, item.provider, scenario);
      const response = await page.request.get(item.url);
      expect(response.status()).toBe(scenario === 'rate-limit' ? 429 : scenario === 'unavailable' ? 503 : 200);
      if (scenario === 'invalid') expect(await response.text()).toBe('{invalid-json');
    }
  }
  const log = await (await page.request.get(`${providerBase}/control/requests`)).json();
  expect(log.requests).toHaveLength(cases.length * 5);
  expect(JSON.stringify(log)).not.toContain('redacted-test-value');
  expect(new Set(log.requests.map((item: { provider: string }) => item.provider))).toEqual(new Set(cases.map(item => item.provider)));
  await page.request.post(`${providerBase}/control/reset`);
});

test('cadastro progressivo de corretora mantém reflow, teclado e acessibilidade', async ({ page }) => {
  await page.route(/\/api\/corretoras\/consultas\/cnpj$/, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    cnpj: '11222333000181', razaoSocial: 'Corretora Teste', nomeFantasia: 'Teste', situacaoEmpresarial: 'ATIVA',
    cepSugerido: '01001000', cnaeCompativel: true, autorizadaPelaCvm: true, situacaoCvm: 'Em funcionamento normal',
    categoriaCvm: 'CORRETORAS', consultadaEm: '2026-09-07T15:00:00Z', mensagemCvm: null
  }) }));
  await page.route(/\/api\/corretoras\/consultas\/cep$/, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    cep: '01001000', logradouro: 'Praça da Sé', bairro: 'Sé', cidade: 'São Paulo', uf: 'SP'
  }) }));
  await login(page, '/corretoras');
  const cnpj = page.getByLabel('CNPJ'); await cnpj.focus(); await page.keyboard.type('11222333000181');
  await expect(cnpj).toHaveValue('11.222.333/0001-81');
  const consultCnpj = page.getByRole('button', { name: 'Consultar CNPJ' }); await consultCnpj.focus();
  await expect(consultCnpj).toBeFocused();
  const cnpjResponse = page.waitForResponse(response => response.url().includes('/corretoras/consultas/cnpj'));
  await consultCnpj.click(); expect((await cnpjResponse).status()).toBe(200);
  await expect(page.getByText('Instituição autorizada pela CVM').first()).toBeVisible();
  const useCep = page.getByRole('button', { name: 'Usar este CEP' }); await useCep.focus(); await expect(useCep).toBeFocused(); await useCep.click();
  const consultCep = page.getByRole('button', { name: 'Consultar CEP' }); await consultCep.focus(); await expect(consultCep).toBeFocused(); await consultCep.click();
  await expect(page.getByRole('heading', { name: /Revise e confirme/ })).toBeVisible();
  for (const viewport of [{ width: 1440, height: 1024 }, { width: 768, height: 1024 }, { width: 390, height: 844 }, { width: 320, height: 568 }]) {
    await audit(page, 'broker-registration-review', viewport.width, viewport.height);
  }
});

test('jornada real autenticada e responsiva do Atlas Carteira', async ({ page, context }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: /Veja o que você tem/ })).toBeVisible();
  await audit(page, 'login', 1440, 1024);
  await audit(page, 'login', 390, 844);
  await audit(page, 'login', 320, 568);
  await page.setViewportSize({ width: 1440, height: 1024 }); await login(page);
  await expect(page.getByRole('heading', { name: 'Sua carteira' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Nenhuma posição ativa' })).toBeVisible();
  await expect(page.getByText('Dados parciais')).toHaveCount(0);
  await audit(page, 'dashboard-empty', 1440, 1024);
  await page.keyboard.press('Tab'); await expect(page.getByRole('link', { name: 'Pular para o conteúdo' })).toBeFocused();

  await page.goto('/corretoras'); await page.getByLabel('CNPJ').fill('11.222.333/0001-81');
  await page.getByRole('button', { name: 'Consultar CNPJ' }).click();
  await expect(page.getByText('Instituição autorizada pela CVM').first()).toBeVisible();
  await expect(page.getByLabel('CEP escolhido')).toHaveValue('');
  await page.getByRole('button', { name: 'Usar este CEP' }).click();
  await page.getByRole('button', { name: 'Consultar CEP' }).click();
  await expect(page.getByText('Praça da Sé').first()).toBeVisible();
  const brokerRequest = page.waitForRequest(request => new URL(request.url()).pathname === '/api/corretoras' && request.method() === 'POST');
  await page.getByRole('button', { name: 'Cadastrar corretora' }).click(); expect((await brokerRequest).headers()['authorization']).toMatch(/^Bearer /); expect((await brokerRequest).headers()['x-csrf-token']).toBeUndefined(); await expect(page.getByText('Corretora Teste').first()).toBeVisible();

  await page.goto('/acoes');
  for (const { ticker, market, marketLabel } of [
    { ticker: 'PETR4', market: 'BRASIL', marketLabel: 'Brasil (B3)' },
    { ticker: 'AAPL', market: 'AMERICANO', marketLabel: 'Estados Unidos' },
  ]) {
    await page.getByRole('textbox', { name: 'Ticker ou nome', exact: true }).fill(ticker);
    await expect(page.getByRole('status', { name: 'Mercado detectado', exact: true })).toHaveText(marketLabel);

    const previewResponse = page.waitForResponse(response => {
      const url = new URL(response.url());
      return response.request().method() === 'GET' && url.pathname === '/api/acoes/consulta'
        && url.searchParams.get('ticker') === ticker && url.searchParams.get('mercado') === market;
    });
    await page.getByRole('button', { name: 'Consultar ativo', exact: true }).click();
    expect((await previewResponse).status(), `resposta da prévia de ${ticker}`).toBe(200);

    const preview = page.getByRole('region', { name: 'Prévia do ativo', exact: true });
    await expect(preview.getByText(ticker, { exact: true })).toBeVisible();
    await expect(preview.getByText(marketLabel, { exact: true })).toBeVisible();
    await preview.getByRole('button', { name: 'Confirmar cadastro', exact: true }).click();
    await expect(page.getByRole('rowheader', { name: new RegExp(ticker) })).toBeVisible();
  }

  await page.goto('/carteira'); await expect(page.getByRole('heading', { name: 'Nenhuma posição aberta encontrada', level: 2, exact: true })).toBeVisible(); await audit(page, 'carteira-empty', 1440, 1024);
  await page.goto('/operacoes'); await registerOperation(page, 'COMPRA', 'PETR4 · BRASIL', '10'); await registerOperation(page, 'COMPRA', 'PETR4 · BRASIL', '5'); await registerOperation(page, 'COMPRA', 'AAPL · AMERICANO', '2');
  const positionCard = (ticker: string) => page.getByRole('article').filter({
    has: page.getByText(ticker, { exact: true }),
  });
  await page.goto('/carteira');
  await expect(positionCard('PETR4')).toBeVisible();
  await expect(positionCard('AAPL')).toBeVisible();
  await page.goto('/dashboard');
  const quality = page.locator('details.quality');
  await quality.locator('summary').click();
  await expect(quality.getByText('Banco Central — PTAX', { exact: true })).toBeVisible();

  await page.goto('/operacoes'); await registerOperation(page, 'VENDA', 'PETR4 · BRASIL', '4');
  await page.goto('/carteira');
  const partialSalePosition = positionCard('PETR4');
  await expect(partialSalePosition).toContainText('11'); await expect(partialSalePosition).toContainText('R$ 20,00');
  await page.goto('/operacoes'); await registerOperation(page, 'VENDA', 'PETR4 · BRASIL', '11');
  await page.goto('/carteira');
  await expect(positionCard('PETR4')).toHaveCount(0);
  await expect(positionCard('AAPL')).toBeVisible();
  await page.goto('/operacoes');
  const sales = page.getByRole('region', { name: 'histórico', exact: true }).getByRole('row').filter({
    has: page.getByRole('cell', { name: 'Venda', exact: true }),
    visible: true,
  }).filter({ has: page.getByRole('cell', { name: 'PETR4', exact: true }) });
  await expect(sales).toHaveCount(2);
  const history = await bearerGet(page, '/api/carteira/movimentacoes?size=20'); expect(history.ok()).toBe(true); expect((await history.json()).items).toHaveLength(5);
  await page.goto('/dashboard');
  await expect(page.getByText('R$ 1.050,00').first()).toBeVisible();
  await expect(quality).not.toHaveAttribute('open', '');
  await quality.locator('summary').click();
  await expect(quality.getByText('Twelve Data', { exact: true })).toBeVisible();

  const routes = ['dashboard', 'carteira', 'acoes', 'corretoras', 'operacoes'];
  const viewports = [{ width: 1440, height: 1024 }, { width: 768, height: 1024 }, { width: 720, height: 900 }, { width: 390, height: 844 }, { width: 320, height: 568 }];
  for (const route of routes) { await page.goto(`/${route}`); await expect(page.locator('h1')).toBeVisible(); for (const viewport of viewports) await audit(page, route, viewport.width, viewport.height); }
  await page.goto('/rota-inexistente'); await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible(); await audit(page, '404', 320, 568);

  await page.goto('/dashboard'); await expect(page.getByRole('heading', { name: 'Sua carteira' })).toBeVisible(); await context.clearCookies();
  await page.reload(); await expect(page.getByRole('heading', { name: 'Sua carteira' })).toBeVisible();
  await page.route('**/api/carteira/dashboard', route => route.continue({
    headers: { ...route.request().headers(), authorization: 'Bearer invalid' }
  }), { times: 1 });
  await page.getByRole('button', { name: 'Atualizar', exact: true }).click(); await expect(page).toHaveURL(/\/login/); await expect(page.getByText('Seu acesso expirou. Entre novamente para continuar.')).toBeVisible();
  await audit(page, 'login-session-expired', 390, 844);
  await login(page);
  const logoutResponse = page.waitForResponse(response => response.request().method() === 'POST'
    && new URL(response.url()).pathname === '/api/auth/logout');
  await page.getByRole('button', { name: 'Sair' }).click();
  expect((await logoutResponse).status()).toBe(204);
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login/);
});

test('jornada móvel preserva navegação, cartões, operação e conteúdo em 390 e 320 px', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await loginWithPortfolio(page, request);
  const history = page.getByRole('region', { name: 'histórico', exact: true });
  const mobileContent = {
    dashboard: page.getByRole('region', { name: 'Principais posições', exact: true })
      .getByRole('article').filter({ hasText: 'AAPL' }),
    carteira: positionCard(page, 'AAPL'),
    acoes: page.getByRole('region', { name: 'Ativos monitorados', exact: true })
      .getByRole('article').filter({ hasText: 'AAPL' }),
    corretoras: page.getByRole('region', { name: 'Corretoras cadastradas', exact: true })
      .getByRole('article').filter({ hasText: 'Corretora Teste' }),
    operacoes: history.getByRole('row').filter({ has: page.getByRole('cell', { name: 'AAPL', exact: true }) }).first(),
  };
  await expect(page.getByRole('navigation', { name: 'Navegação principal móvel' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Navegação principal móvel' }).getByRole('link', { name: 'Visão geral' })).toHaveAttribute('aria-current', 'page');
  for (const width of [390, 320]) {
    const height = width === 390 ? 844 : 568;
    for (const route of ['dashboard', 'carteira', 'acoes', 'corretoras', 'operacoes'] as const) {
      await page.goto(`/${route}`); await audit(page, `mobile-${route}`, width, height);
      await expect(page.locator('main')).toBeVisible();
      await expect(mobileContent[route]).toBeVisible();
      await assertMobileNavigationClear(page);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/operacoes');
  const before = await (await bearerGet(page, '/api/carteira/movimentacoes?size=100')).json();
  await registerOperation(page, 'COMPRA', 'AAPL · AMERICANO', '1');
  const after = await (await bearerGet(page, '/api/carteira/movimentacoes?size=100')).json();
  expect(after.totalElements).toBe(before.totalElements + 1);
  await expect(history.getByRole('row')
    .filter({ has: page.getByRole('cell', { name: 'Compra', exact: true }) })
    .filter({ has: page.getByRole('cell', { name: 'AAPL', exact: true }) })).toHaveCount(2);
  await audit(page, 'mobile-operation-confirmed', 390, 844);
  await page.addStyleTag({ content: '.mobile-navigation{padding-bottom:16px!important;min-height:calc(var(--mobile-nav-height) + 16px)!important}.workspace{padding-bottom:calc(var(--mobile-nav-height) + 16px)!important}' });
  await assertMobileNavigationClear(page);
});

test('estados parcial e stale preservam dados confirmados', async ({ page }) => {
  await page.route('**/api/carteira/dashboard', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(partialDashboardFixture) }), { times: 1 });
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  const patrimony = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Patrimônio estimado', exact: true }) });
  await expect(patrimony).toHaveAttribute('data-availability', 'UNAVAILABLE');
  await expect(patrimony.getByRole('paragraph').getByText('Indisponível', { exact: true })).toBeVisible();
  const position = positionCard(page, 'AAPL');
  await expect(position).toBeVisible();
  await expect(position.getByText('US$ 100,00', { exact: true })).toBeVisible();
  await audit(page, 'dashboard-parcial', 390, 844);

  await page.route('**/api/carteira/dashboard', route => route.fulfill({ status: 503, json: { message: 'Falha sintética de leitura' } }), { times: 1 });
  await page.getByRole('button', { name: 'Atualizar', exact: true }).click();
  await expect(page.getByText('Falha sintética de leitura', { exact: true })).toBeVisible();
  await expect(position).toBeVisible();
  await expect(position.getByText('US$ 100,00', { exact: true })).toBeVisible();
  await audit(page, 'dashboard-stale', 390, 844);

});

test('409 e resultado desconhecido exigem reconciliação sem reenviar a mutação', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await loginWithPortfolio(page, request, '/operacoes');
  const dialog = page.getByRole('dialog', { name: 'Adicionar operação', exact: true });
  const confirm = dialog.getByRole('button', { name: 'Confirmar registro', exact: true });
  const reconcile = dialog.getByRole('button', { name: 'Reconciliar sem reenviar', exact: true });
  const prepare = async (): Promise<void> => {
    await page.getByRole('button', { name: '+ Adicionar operação', exact: true }).click();
    await dialog.getByRole('combobox', { name: 'Ativo', exact: true }).selectOption({ label: 'AAPL' });
    await dialog.getByRole('combobox', { name: 'Corretora', exact: true }).selectOption({ label: 'Corretora Teste' });
    await dialog.getByRole('spinbutton', { name: 'Quantidade', exact: true }).fill('1');
    await dialog.getByRole('textbox', { name: /Preço negociado/ }).fill('100.00');
    await dialog.getByRole('button', { name: 'Revisar', exact: true }).click();
    await expect(dialog.getByRole('heading', { name: 'Dados da operação', exact: true })).toBeVisible();
  };

  const createOperation = '**/api/operacoes';
  let conflictRequests = 0;
  await page.route(createOperation, async route => {
    if (route.request().method() !== 'POST') return route.continue();
    conflictRequests++;
    await route.fulfill({ status: 409, json: { code: 'CONCURRENT_OPERATION', message: 'Conflito concorrente controlado para E2E.', fieldErrors: [] } });
  });
  await prepare();
  const conflictResponse = page.waitForResponse(response => response.request().method() === 'POST'
    && new URL(response.url()).pathname === '/api/operacoes');
  await confirm.click();
  const receivedConflict = await conflictResponse;
  expect(receivedConflict.status()).toBe(409);
  await receivedConflict.finished();
  expect((await receivedConflict.json()).code).toBe('CONCURRENT_OPERATION');
  await expect(page.getByText(/Outra operação alterou/)).toBeVisible({ timeout: 15_000 });
  await expect(confirm).toBeDisabled();
  await reconcile.click();
  await expect(dialog.getByText(/Leituras reconciliadas/)).toBeVisible();
  expect(conflictRequests).toBe(1);
  await page.unroute(createOperation);
  await dialog.getByRole('button', { name: 'Fechar', exact: true }).click();

  const beforeUnknown = await (await bearerGet(page, '/api/carteira/movimentacoes?size=100')).json();
  let unknownRequests = 0;
  await page.route(createOperation, async route => {
    if (route.request().method() !== 'POST') return route.continue();
    unknownRequests++;
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    await route.abort('connectionfailed');
  });
  await prepare(); await confirm.click();
  await expect(dialog.getByText(/não confirmou nem recusou/)).toBeVisible();
  await expect(confirm).toBeDisabled();
  await reconcile.click();
  await expect(dialog.getByText(/Leituras reconciliadas/)).toBeVisible();
  const afterUnknown = await (await bearerGet(page, '/api/carteira/movimentacoes?size=100')).json();
  expect(unknownRequests).toBe(1);
  expect(afterUnknown.totalElements).toBe(beforeUnknown.totalElements + 1);
  await page.unroute(createOperation);
});

test('navegação, filtros, atualização e revisão funcionam somente por teclado', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 1024 }); await loginWithPortfolio(page, request);
  const skipLink = page.getByRole('link', { name: 'Pular para o conteúdo' });
  await expect(skipLink).toBeAttached();
  await page.keyboard.press('Tab');
  await expect(skipLink).toBeFocused(); await page.keyboard.press('Enter'); await expect(page.locator('#conteudo')).toBeFocused();

  const actionsLink = page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Ações', exact: true });
  await actionsLink.focus();
  expect(await actionsLink.evaluate(element => getComputedStyle(element).outlineStyle)).not.toBe('none');
  await page.keyboard.press('Enter'); await expect(page).toHaveURL(/\/acoes$/);
  const assetRow = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: /^AAPL\b/ }) });
  const updateQuote = assetRow.getByRole('button', { name: 'Atualizar cotação', exact: true });
  const updatedQuote = page.waitForResponse(response => response.request().method() === 'PUT'
    && /^\/api\/acoes\/\d+\/atualizar-cotacao$/.test(new URL(response.url()).pathname));
  await updateQuote.focus(); await page.keyboard.press('Enter');
  expect((await updatedQuote).status()).toBe(200);
  await expect(assetRow.getByRole('cell', { name: 'US$ 100,00', exact: true })).toBeVisible();

  await page.goto('/carteira');
  const search = page.getByLabel('Buscar ativo ou corretora'); await search.focus(); await page.keyboard.type('AAPL');
  const apply = page.getByRole('button', { name: 'Aplicar' }); await apply.focus(); await page.keyboard.press('Enter');
  await expect(positionCard(page, 'AAPL')).toBeVisible();
  const nextPage = page.getByRole('navigation', { name: 'Páginas de posições', exact: true })
    .getByRole('button', { name: 'Próxima', exact: true });
  await expect(nextPage).toBeDisabled();

  await page.goto('/operacoes');
  await page.getByRole('button', { name: '+ Adicionar operação', exact: true }).press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Adicionar operação', exact: true });
  const asset = dialog.getByRole('combobox', { name: 'Ativo', exact: true });
  await expect(asset.getByRole('option', { name: 'AAPL', exact: true })).toHaveCount(1);
  await asset.press('End');
  const broker = dialog.getByRole('combobox', { name: 'Corretora', exact: true });
  await expect(broker.getByRole('option', { name: 'Corretora Teste', exact: true })).toHaveCount(1);
  await broker.press('End');
  const quantity = dialog.getByRole('spinbutton', { name: 'Quantidade', exact: true });
  await quantity.focus(); await page.keyboard.type('1');
  const price = dialog.getByRole('textbox', { name: /Preço negociado/ });
  await expect(price).toHaveValue('100.00');
  const review = dialog.getByRole('button', { name: 'Revisar', exact: true });
  await review.press('Enter');
  await expect(dialog.getByRole('heading', { name: 'Dados da operação', exact: true })).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([]);
  await dialog.getByRole('button', { name: 'Voltar e editar', exact: true }).press('Enter');
  await expect(review).toBeVisible();
  await expect(review).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Atualizar', exact: true }).focus(); await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY');
});

test('erros, zoom, espaçamento de texto, alvos e cores forçadas mantêm reflow acessível', async ({ page }) => {
  await page.route('**/api/carteira/dashboard', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Dashboard sinteticamente indisponível' }) }), { times: 1 });
  await login(page); await expect(page.getByRole('alert')).toBeVisible(); await audit(page, 'dashboard-error', 390, 844);
  await page.route(url => url.pathname === '/api/carteira/posicoes/detalhadas' && url.searchParams.get('size') !== '1', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Carteira sinteticamente indisponível' }) }), { times: 1 });
  await page.goto('/carteira'); await expect(page.getByRole('alert')).toBeVisible(); await audit(page, 'carteira-error', 390, 844);
  await page.route(url => url.pathname === '/api/carteira/posicoes/detalhadas' && url.searchParams.get('size') !== '1', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: partialDashboardFixture.positions, page: 0, size: 20, totalElements: 1, totalPages: 1 }) }), { times: 1 });
  await page.goto('/carteira');
  const position = positionCard(page, 'AAPL');
  const quote = position.locator('dl > div').filter({ has: page.getByText('Cotação atual', { exact: true }) });
  await expect(quote.getByText('Indisponível', { exact: true })).toBeVisible();
  await audit(page, 'carteira-partial', 390, 844);
  await page.route(url => url.pathname === '/api/carteira/posicoes/detalhadas' && url.searchParams.get('size') !== '1', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Falha sintética preservando posições' }) }), { times: 1 });
  await page.getByRole('button', { name: 'Atualizar posições' }).click();
  await expect(page.getByText('Falha sintética preservando posições')).toBeVisible();
  await expect(position).toBeVisible();
  await audit(page, 'carteira-stale', 390, 844);

  await page.goto('/dashboard');
  const viewports = [{ width: 1440, height: 1024 }, { width: 768, height: 1024 }, { width: 390, height: 844 }, { width: 320, height: 568 }];
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; }); await page.waitForTimeout(60);
    const zoomLayout = await page.evaluate(() => ({ fits: document.documentElement.scrollWidth <= document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth, workspace: document.querySelector<HTMLElement>('.workspace')?.getBoundingClientRect().toJSON(), main: document.querySelector<HTMLElement>('main')?.getBoundingClientRect().toJSON(), offenders: [...document.querySelectorAll<HTMLElement>('body *')].filter(element => { const box = element.getBoundingClientRect(); return box.right > document.documentElement.clientWidth + 1; }).sort((left, right) => right.getBoundingClientRect().right - left.getBoundingClientRect().right).slice(0, 12).map(element => ({ tag: element.tagName, className: element.className, text: element.textContent?.trim().slice(0, 80), left: element.getBoundingClientRect().left, width: element.getBoundingClientRect().width, right: element.getBoundingClientRect().right })) }));
    expect(zoomLayout.fits, `zoom 200% em ${viewport.width}px: ${JSON.stringify(zoomLayout)}`).toBe(true);
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  }
  const spacing = await page.addStyleTag({ content: '*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}p{margin-bottom:2em!important}' });
  for (const viewport of viewports) {
    await page.setViewportSize(viewport); await page.waitForTimeout(60);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `text spacing em ${viewport.width}px`).toBe(true);
  }
  await spacing.evaluate(element => element.remove());

  await page.setViewportSize({ width: 390, height: 844 }); await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  const smallTargets = await page.locator('a:visible,button:visible,input:visible,select:visible').evaluateAll(elements => elements.filter(element => { const box = element.getBoundingClientRect(); return box.width < 24 || box.height < 24; }).map(element => ({ tag: element.tagName, text: element.textContent?.trim(), box: element.getBoundingClientRect().toJSON() })));
  expect(smallTargets).toEqual([]);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([]);
  await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'reduce' });
});

const partialDashboardFixture: DashboardReadModel = {
  asOf: '2026-09-06T15:00:00Z', presentationCurrency: 'BRL', positionCount: 1,
  patrimony: { availability: 'UNAVAILABLE', value: null, currency: 'BRL', reason: 'EXCHANGE_RATE_UNAVAILABLE' },
  cost: { availability: 'AVAILABLE', value: 1050, currency: 'BRL', reason: null },
  unrealizedResult: { availability: 'UNAVAILABLE', value: null, currency: 'BRL', reason: 'EXCHANGE_RATE_UNAVAILABLE' },
  unrealizedResultPercentage: { availability: 'UNAVAILABLE', value: null, reason: 'EXCHANGE_RATE_UNAVAILABLE' },
  positions: [{ positionId: 2, assetId: 2, ticker: 'AAPL', assetName: 'Apple Inc', market: 'AMERICANO', brokerId: 1, brokerName: 'Corretora sintética', quantity: 2, nativeCurrency: 'USD', averagePrice: { availability: 'AVAILABLE', value: 100, currency: 'USD', reason: null }, cost: { availability: 'AVAILABLE', value: 200, currency: 'USD', reason: null }, unrealizedResultPercentage: { availability: 'UNAVAILABLE', value: null, reason: 'QUOTE_UNAVAILABLE' }, realizedResult: { availability: 'AVAILABLE', value: 0, currency: 'USD', reason: null }, currentQuote: { availability: 'UNAVAILABLE', value: null, currency: 'USD', reason: 'QUOTE_UNAVAILABLE' }, marketValue: { availability: 'UNAVAILABLE', value: null, currency: 'USD', reason: 'QUOTE_UNAVAILABLE' }, unrealizedResult: { availability: 'UNAVAILABLE', value: null, currency: 'USD', reason: 'QUOTE_UNAVAILABLE' }, quoteProvenance: { availability: 'UNAVAILABLE', sourceType: null, provider: null, referenceAt: null, fetchedAt: null, referenceKind: null, currency: 'USD', reason: 'QUOTE_UNAVAILABLE' } }],
  recentMovements: [], quoteSources: [], exchangeSource: { availability: 'UNAVAILABLE', baseCurrency: 'USD', quoteCurrency: 'BRL', rate: null, sourceType: null, provider: null, referenceAt: null, fetchedAt: null, referenceKind: null, reason: 'EXCHANGE_RATE_UNAVAILABLE' }
};
