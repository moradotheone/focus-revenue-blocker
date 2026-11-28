const { test, expect, chromium } = require('@playwright/test');
const fs = require('fs');
const os = require('os');
const path = require('path');

const extensionPath = path.resolve(__dirname, '..', '..');
const artifacts = '/opt/cursor/artifacts';

async function shot(page, name) {
  fs.mkdirSync(artifacts, { recursive: true });
  const buffer = await page.screenshot({ fullPage: true, timeout: 10000 });
  const dest = path.join(artifacts, name);
  fs.writeFileSync(dest, buffer);
  console.log(`captura ${name} ${buffer.length} bytes`);
}

test('recorrido completo de la extensión', async () => {
  fs.mkdirSync(artifacts, { recursive: true });
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-revenue-'));
  const videoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-revenue-video-'));
  const loadPath = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-revenue-ext-'));
  fs.cpSync(path.join(extensionPath, 'src'), path.join(loadPath, 'src'), { recursive: true });
  fs.cpSync(path.join(extensionPath, 'icons'), path.join(loadPath, 'icons'), { recursive: true });
  fs.copyFileSync(path.join(extensionPath, 'manifest.json'), path.join(loadPath, 'manifest.json'));
  // Chrome de marca ignora --load-extension. Chromium / Chrome for Testing sí lo acepta.
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: false,
    viewport: { width: 1280, height: 800 },
    ignoreDefaultArgs: ['--disable-extensions'],
    recordVideo: { dir: videoDir, size: { width: 1280, height: 800 } },
    args: [
      `--disable-extensions-except=${loadPath}`,
      `--load-extension=${loadPath}`,
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--no-first-run'
    ]
  });

  let dashboard;
  try {
    const deadline = Date.now() + 25000;
    while (Date.now() < deadline && !dashboard) {
      dashboard = context.pages().find((page) => page.url().includes('dashboard.html'));
      if (!dashboard) await new Promise((resolve) => setTimeout(resolve, 200));
    }
    if (!dashboard) {
      const worker = context.serviceWorkers()[0]
        || await context.waitForEvent('serviceworker', { timeout: 10000 }).catch(() => null);
      if (!worker) {
        throw new Error(`La extensión no arrancó. Páginas: ${context.pages().map((page) => page.url()).join(' | ')}`);
      }
      const extensionId = new URL(worker.url()).host;
      dashboard = await context.newPage();
      await dashboard.goto(`chrome-extension://${extensionId}/src/dashboard/dashboard.html?welcome=1`);
    }
    const extensionId = new URL(dashboard.url()).host;
    await dashboard.waitForSelector('#onboardingTitle');
    await expect(dashboard.locator('#onboardingModal')).toBeVisible();
    await expect(dashboard.locator('#onboardingTitle')).toHaveText('Bienvenido');
    await shot(dashboard, 'e2e_01_bienvenida.png');

    await dashboard.getByRole('button', { name: 'Siguiente' }).click();
    await dashboard.getByRole('button', { name: '100 € / día' }).click();
    await expect(dashboard.locator('#onboardingGoalAmount')).toHaveValue('100');
    await shot(dashboard, 'e2e_02_meta.png');
    await dashboard.getByRole('button', { name: 'Siguiente' }).click();

    await dashboard.locator('#onboardingStripeLabel').fill('Cuenta demo');
    await dashboard.locator('#onboardingStripeKey').fill('rk_test_mock_ok');
    await dashboard.getByRole('button', { name: 'Probar Stripe' }).click();
    await expect(dashboard.locator('#onboardingStripeFeedback')).toContainText('Conectada');
    await expect(dashboard.locator('#onboardingStripeFeedback')).toContainText('80,00 €');
    await expect(dashboard.locator('#onboardingStripeFeedback')).toContainText('Simulado');

    await dashboard.locator('#onboardingPaypalId').fill('mock_paypal');
    await dashboard.locator('#onboardingPaypalSecret').fill('mock_paypal_secret');
    await dashboard.getByRole('button', { name: 'Probar PayPal' }).click();
    await expect(dashboard.locator('#onboardingPaypalFeedback')).toContainText('Conectado');
    await expect(dashboard.locator('#onboardingPaypalFeedback')).toContainText('Simulado');
    await shot(dashboard, 'e2e_03_cuentas.png');
    await dashboard.getByRole('button', { name: 'Siguiente' }).click();

    await expect(dashboard.locator('#onboardingSites input[type="checkbox"]').first()).toBeChecked();
    await shot(dashboard, 'e2e_04_sitios.png');
    await dashboard.getByRole('button', { name: 'Empezar' }).click();
    await expect(dashboard.locator('#onboardingModal')).toBeHidden();

    await expect(dashboard.locator('#topStatusText')).toHaveText('Meta hecha');
    await expect(dashboard.locator('#cardTotalRevenue')).toHaveText('120,00 €');
    const rulesWhenOpen = await dashboard.evaluate(async () => chrome.declarativeNetRequest.getDynamicRules());
    expect(rulesWhenOpen).toEqual([]);
    await shot(dashboard, 'e2e_05_panel_meta_cumplida.png');

    await dashboard.setViewportSize({ width: 420, height: 760 });
    await dashboard.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
    await expect(dashboard.locator('#statusText')).toHaveText('Meta hecha');
    await expect(dashboard.locator('#currentRevenue')).toHaveText('120,00 €');
    await shot(dashboard, 'e2e_06_popup.png');

    await dashboard.setViewportSize({ width: 1280, height: 800 });
    await dashboard.goto(`chrome-extension://${extensionId}/src/blocked/blocked.html?blocked=youtube.com`);
    await expect(dashboard.locator('#successTitle')).toHaveText('Meta conseguida');
    await expect(dashboard.locator('#btnContinueToSite')).toContainText('youtube.com');
    await expect(dashboard.locator('#blockedHeadline')).toHaveText('Puedes entrar');
    await shot(dashboard, 'e2e_07_bloqueo_abierto.png');

    await dashboard.goto(`chrome-extension://${extensionId}/src/dashboard/dashboard.html`);
    await expect(dashboard.locator('#onboardingModal')).toBeHidden();
    await dashboard.locator('[data-tab="tab-sites"]').click();
    await dashboard.locator('#shieldStartHour').selectOption('0');
    await dashboard.locator('[data-tab="tab-billing"]').click();
    await dashboard.locator('#stripeAccountLabel').fill('Segunda cuenta');
    await dashboard.locator('#stripeAccountKey').fill('rk_test_mock_extra');
    await dashboard.locator('#btnConnectStripe').click();
    await expect(dashboard.locator('#stripeConnectFeedback')).toContainText('Conectada');
    await expect(dashboard.locator('#cardTotalRevenue')).toHaveText('145,00 €');
    await expect(dashboard.locator('.btn-disconnect-stripe')).toHaveCount(2);
    await shot(dashboard, 'e2e_08_dos_cuentas_stripe.png');

    while (await dashboard.locator('.btn-disconnect-stripe').count()) {
      await dashboard.locator('.btn-disconnect-stripe').first().click();
      await expect(dashboard.locator('#stripeConnectFeedback')).toContainText('desconectada');
    }
    await dashboard.locator('#btnDisconnectPaypal').click();
    await expect(dashboard.locator('#paypalConnectFeedback')).toContainText('desconectado');
    await expect(dashboard.locator('#cardTotalRevenue')).toHaveText('0,00 €');
    await expect(dashboard.locator('#topStatusText')).toHaveText('Bloqueado');
    await expect(dashboard.locator('#stripeStatusBadge')).toHaveText('Sin cuentas');

    const rulesWhenLocked = await dashboard.evaluate(async () => chrome.declarativeNetRequest.getDynamicRules());
    const domains = rulesWhenLocked.flatMap((rule) => rule.condition.requestDomains || []);
    expect(domains).toContain('youtube.com');
    expect(domains).not.toContain('linkedin.com');

    await dashboard.goto(`chrome-extension://${extensionId}/src/blocked/blocked.html?blocked=youtube.com`);
    await expect(dashboard.locator('#blockedHeadline')).toHaveText('Esto puede esperar');
    await expect(dashboard.locator('#remainingCallout')).toContainText('100,00 €');
    await shot(dashboard, 'e2e_09_bloqueo_activo.png');

    await dashboard.locator('#btnEmergencyTrigger').click();
    await dashboard.locator('#btnConfirmEmergency').click();
    await expect(dashboard.locator('#emergencyError')).toContainText('motivo');
    await dashboard.waitForTimeout(700);
    await shot(dashboard, 'e2e_10_pausa_sin_motivo.png');

    const reset = await dashboard.evaluate(async () => {
      const state = await StorageService.getState();
      state.dailyGoal.date = '2026-01-01';
      state.dailyGoal.targetAmount = 200;
      state.transactions = [{
        id: 'ayer',
        date: '2026-01-01',
        amount: 10,
        currency: 'EUR',
        isConfirmed: true,
        source: 'manual',
        description: 'Cobro de ayer'
      }];
      state.monetization.penaltyEnabled = true;
      state.monetization.penaltyAccepted = true;
      state.monetization.penaltyAmount = 9.99;
      state.monetization.missedDaysLedger = [];
      state.monetization.pendingSettlement = 0;
      state.emergencyExit.isActive = false;
      state.emergencyExit.expiresAt = 0;
      state.emergencyExit.usedDates = [];
      state.shield.startHour = 0;
      await StorageService.setState(state);
      return true;
    });
    expect(reset).toBe(true);
    await dashboard.goto(`chrome-extension://${extensionId}/src/dashboard/dashboard.html`);
    await expect(dashboard.locator('#onboardingModal')).toBeHidden();
    const afterReset = await dashboard.evaluate(async () => {
      const state = await StorageService.getState();
      const progress = BillingEngine.calculateDailyProgress(state);
      return {
        ledger: state.monetization.missedDaysLedger.length,
        revenue: progress.totalDailyRevenue,
        date: state.dailyGoal.date,
        penalty: state.monetization.pendingSettlement
      };
    });
    expect(afterReset.ledger).toBe(1);
    expect(afterReset.penalty).toBe(9.99);
    expect(afterReset.revenue).toBe(0);
    expect(afterReset.date).not.toBe('2026-01-01');

    await dashboard.evaluate(async () => {
      const state = await StorageService.getState();
      state.dailyGoal.targetAmount = 100;
      state.transactions = [];
      await StorageService.setState(state);
    });
    await dashboard.goto(`chrome-extension://${extensionId}/src/blocked/blocked.html?blocked=youtube.com`);
    await dashboard.locator('#inlineAmount').fill('100');
    await dashboard.locator('#inlineIncomeForm button[type="submit"]').click();
    await expect(dashboard.locator('#successTitle')).toHaveText('Meta conseguida', { timeout: 10000 });
    await dashboard.waitForTimeout(800);
  } finally {
    await context.close();
    const webms = fs.readdirSync(videoDir).filter((file) => file.endsWith('.webm'));
    const ranked = webms
      .map((file) => ({ file, size: fs.statSync(path.join(videoDir, file)).size }))
      .sort((a, b) => b.size - a.size);
    if (ranked[0]) {
      fs.copyFileSync(path.join(videoDir, ranked[0].file), path.join(artifacts, 'e2e_recorrido_focus_revenue.webm'));
      console.log(`video ${ranked[0].file} ${ranked[0].size} bytes`);
    }
  }
});
