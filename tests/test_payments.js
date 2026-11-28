const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { PaymentService } = require('../src/lib/payments.js');
const { BillingEngine } = require('../src/lib/billing.js');

console.log('Running payment tests...\n');

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body
  };
}

(async () => {
  const empty = await PaymentService.testStripeConnection('');
  assert.strictEqual(empty.success, false);

  let calls = 0;
  const secret = await PaymentService.testStripeConnection('sk_live_not_a_real_key', async () => {
    calls += 1;
    throw new Error('no debería llamar a la red');
  });
  assert.strictEqual(secret.success, false);
  assert.strictEqual(secret.code, 'secret_rejected');
  assert.strictEqual(calls, 0);

  const publishable = await PaymentService.testStripeConnection('pk_test_not_used', async () => {
    calls += 1;
    throw new Error('no debería llamar a la red');
  });
  assert.strictEqual(publishable.success, false);
  assert.strictEqual(calls, 0);
  console.log('✓ Se rechazan claves vacías, secretas (sk_) y publicables (pk_) sin llamar a la red.');

  const mock = await PaymentService.fetchStripeDailyRevenue('rk_test_mock_ok', null, 'EUR', async () => {
    calls += 1;
    throw new Error('el simulador no sale del navegador');
  });
  assert.strictEqual(calls, 0);
  assert.strictEqual(mock.success, true);
  assert.strictEqual(mock.mock, true);
  assert.strictEqual(mock.todayTotal, 80);
  const dumped = JSON.stringify(mock.transactions);
  assert.ok(!dumped.includes('buyer@example.com'));
  assert.ok(!dumped.includes('No guardar'));
  assert.ok(!mock.transactions.some((tx) => tx.currency === 'USD'));
  assert.ok(!mock.transactions.some((tx) => tx.externalId === 'ch_mock_other_day'));
  assert.ok(!mock.transactions.some((tx) => tx.externalId === 'ch_mock_failed'));
  assert.ok(!mock.transactions.some((tx) => tx.externalId === 'ch_mock_refunded'));
  console.log('✓ La clave de simulación devuelve 80 € de hoy, ignora fallos, reembolsos y ayer, y no guarda correos.');

  const badMock = await PaymentService.testStripeConnection('rk_test_mock_error');
  assert.strictEqual(badMock.success, false);
  console.log('✓ La simulación también puede devolver un error claro.');

  const partial = PaymentService.normalizeStripeCharges({
    data: [{
      id: 'ch_partial',
      amount: 10000,
      amount_refunded: 2500,
      currency: 'eur',
      status: 'succeeded',
      paid: true,
      refunded: false,
      created: Math.floor(new Date(2026, 10, 28, 12, 0, 0).getTime() / 1000),
      description: 'Cliente ada@example.com por consultoría'
    }]
  }, { currency: 'EUR', date: '2026-11-28' });
  assert.strictEqual(partial.length, 1);
  assert.strictEqual(partial[0].amount, 75);
  assert.ok(!partial[0].description.includes('@'));
  const foreign = PaymentService.normalizeStripeCharges({
    data: [{
      id: 'ch_usd',
      amount: 5000,
      currency: 'usd',
      status: 'succeeded',
      paid: true,
      created: Math.floor(new Date(2026, 10, 28, 12, 0, 0).getTime() / 1000)
    }]
  }, { currency: 'EUR', date: '2026-11-28' });
  assert.strictEqual(foreign[0].countsInGoal, false);
  console.log('✓ Un reembolso parcial deja el neto, se quita el correo y un cobro en dólares no entra en la meta.');

  const fetchedUrls = [];
  const testKey = await PaymentService.testStripeConnection('rk_test_abc123', async (url) => {
    fetchedUrls.push(url);
    return jsonResponse({ livemode: false, available: [{ currency: 'eur' }] });
  });
  assert.strictEqual(testKey.success, true);
  assert.strictEqual(testKey.mode, 'test');
  assert.strictEqual(fetchedUrls[0], 'https://api.stripe.com/v1/balance');
  console.log('✓ Una rk_test_ válida se comprueba contra la API de balance.');

  const paypalUrls = [];
  const token = await PaymentService.getPayPalAccessToken('client', 'secret', true, async (url) => {
    paypalUrls.push(String(url));
    return jsonResponse({ access_token: 'tok', expires_in: 60 });
  });
  assert.strictEqual(token.success, true);
  assert.ok(paypalUrls[0].startsWith('https://api-m.sandbox.paypal.com/v1/oauth2/token'));

  const liveUrls = [];
  await PaymentService.getPayPalAccessToken('client', 'secret', false, async (url) => {
    liveUrls.push(String(url));
    return jsonResponse({ access_token: 'tok', expires_in: 60 });
  });
  assert.ok(liveUrls[0].startsWith('https://api-m.paypal.com/v1/oauth2/token'));
  console.log('✓ PayPal sandbox usa api-m.sandbox.paypal.com y live usa api-m.paypal.com.');

  const paypal = await PaymentService.fetchPayPalDailyRevenue('mock_paypal', 'mock_paypal_secret', true, null, 'EUR', async () => {
    throw new Error('no debe salir');
  });
  assert.strictEqual(paypal.success, true);
  assert.strictEqual(paypal.todayTotal, 40);
  assert.ok(!JSON.stringify(paypal.transactions).includes('secret-payer@example.com'));
  assert.strictEqual(paypal.transactions.length, 1);
  console.log('✓ PayPal simulado suma 40 € y no guarda el email del pagador.');

  const paypalError = await PaymentService.testPayPalConnection('mock_paypal_error', 'whatever', true);
  assert.strictEqual(paypalError.success, false);

  const state = {
    dailyGoal: { date: new Date().getFullYear() + '-01-01', targetAmount: 200, currency: 'EUR' },
    transactions: [],
    paymentProviders: {
      stripeAccounts: [{
        id: 'acc_test',
        label: 'Demo',
        apiKey: 'rk_test_mock_ok',
        enabled: true
      }],
      paypal: { enabled: false, clientId: '', clientSecret: '', isSandbox: true }
    }
  };
  // La fecha forzada no es hoy, así que el simulador (que usa el reloj real) no debe colarse.
  const synced = await PaymentService.syncAllAccounts(state);
  assert.strictEqual(synced.addedCount, 0);
  state.dailyGoal.date = require('../src/lib/shield.js').localDateString(new Date());
  const syncedToday = await PaymentService.syncAllAccounts(state);
  assert.strictEqual(syncedToday.addedCount, 1, 'solo el cobro de hoy en euros');
  const progress = BillingEngine.calculateDailyProgress({
    ...state,
    shield: { startHour: 0, endHour: 24 },
    settings: { includeIssuedInvoices: false },
    emergencyExit: { isActive: false, expiresAt: 0 },
    monetization: { feePercentage: 3 }
  }, new Date());
  assert.strictEqual(progress.totalDailyRevenue, 80);

  PaymentService.disconnectStripeAccount(state, 'acc_test');
  assert.strictEqual(state.paymentProviders.stripeAccounts.length, 0);
  assert.ok(!state.transactions.some((tx) => tx.accountId === 'acc_test'));
  console.log('✓ Sincronizar y desconectar una cuenta Stripe actualiza el dinero de hoy.');

  const root = path.join(__dirname, '..');
  const sources = [
    'src/lib/monetization.js',
    'src/lib/storage.js',
    'src/lib/payments.js',
    'src/dashboard/dashboard.html',
    'src/dashboard/dashboard.js'
  ];
  sources.forEach((file) => {
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    assert.ok(!text.includes('pk_live_'), `${file} no debe contener una clave pk_live_`);
    assert.ok(!text.includes('sk_live_'), `${file} no debe contener una clave sk_live_`);
    assert.ok(!text.includes('rk_live_51'), `${file} no debe contener una restricted key real`);
  });
  console.log('✓ El código de la extensión no contiene claves live.');

  if (process.env.STRIPE_RESTRICTED_TEST_KEY) {
    const real = await PaymentService.testStripeConnection(process.env.STRIPE_RESTRICTED_TEST_KEY);
    assert.strictEqual(real.success, true, real.error);
    assert.strictEqual(real.livemode, false);
    console.log('✓ La clave rk_test_ del entorno responde en la API real de Stripe.');
  } else {
    console.log('· Sin STRIPE_RESTRICTED_TEST_KEY: no se llama a la API real de Stripe.');
  }

  console.log('\nPayment tests passed.');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
