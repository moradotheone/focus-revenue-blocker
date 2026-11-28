/**
 * Lectura de ingresos de Stripe y PayPal.
 *
 * Stripe: solo Restricted Keys (rk_test_ / rk_live_). Las claves secretas sk_ se rechazan.
 * PayPal: el client secret no puede protegerse dentro de una extensión. El modo
 * sandbox es el predeterminado. Producción necesita un servidor.
 *
 * Las claves que empiezan por rk_test_mock_ y el par PayPal mock_paypal /
 * mock_paypal_secret no salen del navegador: sirven para pruebas y para el piloto
 * sin credenciales reales. La interfaz debe decir que son datos simulados.
 */

function paymentLocalDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function redactText(text, fallback) {
  if (!text) return fallback;
  let clean = String(text)
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return fallback;
  if (clean.length > 80) clean = `${clean.slice(0, 77)}...`;
  return clean;
}

function safeError(message, secrets = []) {
  let text = String(message || 'Error de conexión').slice(0, 240);
  secrets.filter(Boolean).forEach((secret) => {
    text = text.split(secret).join('••••');
  });
  return text;
}

function classifyStripeKey(apiKey) {
  const key = String(apiKey || '').trim();
  if (!key) {
    return { ok: false, code: 'empty', error: 'Falta la Restricted Key de Stripe.' };
  }
  if (/^sk_(live|test)_/i.test(key)) {
    return {
      ok: false,
      code: 'secret_rejected',
      error: 'Esa es una clave secreta (sk_). No la pegues aquí: puede cobrar y reembolsar. Crea una Restricted Key de solo lectura que empiece por rk_test_ o rk_live_.'
    };
  }
  if (/^pk_(live|test)_/i.test(key)) {
    return {
      ok: false,
      code: 'publishable_rejected',
      error: 'La clave publicable (pk_) no puede leer cobros. En el Dashboard de Stripe crea una Restricted Key (rk_).'
    };
  }
  if (/^rk_test_mock_[A-Za-z0-9_]+$/.test(key)) {
    return { ok: true, mode: 'mock', key };
  }
  if (/^rk_test_[A-Za-z0-9]+$/.test(key)) {
    return { ok: true, mode: 'test', key };
  }
  if (/^rk_live_[A-Za-z0-9]+$/.test(key)) {
    return {
      ok: true,
      mode: 'live',
      key,
      warning: 'Esta clave es de producción y se guarda sin cifrar en el navegador. Para el piloto usa una rk_test_.'
    };
  }
  return {
    ok: false,
    code: 'invalid',
    error: 'Formato no reconocido. Tiene que ser una Restricted Key: rk_test_… o rk_live_…'
  };
}

function isPayPalMock(clientId, clientSecret) {
  return String(clientId || '').trim() === 'mock_paypal'
    && String(clientSecret || '').trim() === 'mock_paypal_secret';
}

function buildMockStripePayload(apiKey, now = new Date()) {
  if (String(apiKey).includes('empty')) return { data: [] };
  const amount = String(apiKey).includes('extra') ? 2500 : 8000;
  const id = String(apiKey).includes('extra') ? 'ch_mock_extra' : 'ch_mock_main';
  return {
    data: [
      {
        id,
        amount,
        currency: 'eur',
        status: 'succeeded',
        paid: true,
        created: Math.floor(now.getTime() / 1000),
        description: 'Cobro simulado de prueba',
        receipt_email: 'buyer@example.com',
        billing_details: { email: 'buyer@example.com', name: 'No guardar' }
      },
      {
        id: 'ch_mock_failed',
        amount: 5000,
        currency: 'eur',
        status: 'failed',
        paid: false,
        created: Math.floor(now.getTime() / 1000)
      },
      {
        id: 'ch_mock_refunded',
        amount: 4000,
        amount_refunded: 4000,
        currency: 'eur',
        status: 'succeeded',
        paid: true,
        refunded: true,
        created: Math.floor(now.getTime() / 1000)
      },
      {
        id: 'ch_mock_other_day',
        amount: 3000,
        currency: 'eur',
        status: 'succeeded',
        paid: true,
        created: Math.floor(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12, 0, 0).getTime() / 1000),
        description: 'Cobro de ayer que no debe contar'
      }
    ]
  };
}

function buildMockPayPalPayload(now = new Date()) {
  return {
    transaction_details: [
      {
        transaction_info: {
          transaction_id: 'MOCKPP80OK',
          transaction_status: 'S',
          transaction_amount: { value: '40.00', currency_code: 'EUR' },
          transaction_initiation_date: now.toISOString(),
          transaction_subject: 'Pago simulado',
          payer_email: 'secret-payer@example.com'
        }
      },
      {
        transaction_info: {
          transaction_id: 'MOCKPPPENDING',
          transaction_status: 'P',
          transaction_amount: { value: '15.00', currency_code: 'EUR' },
          transaction_initiation_date: now.toISOString()
        }
      },
      {
        transaction_info: {
          transaction_id: 'MOCKPPFEE',
          transaction_status: 'S',
          transaction_amount: { value: '-1.20', currency_code: 'EUR' },
          transaction_initiation_date: now.toISOString()
        }
      }
    ]
  };
}

function normalizeStripeCharges(payload, options = {}) {
  const goalCurrency = (options.currency || 'EUR').toUpperCase();
  const accountId = options.accountId || null;
  const label = options.label || 'Stripe';
  const simulated = !!options.simulated;
  const charges = (payload && payload.data) || [];
  const transactions = [];

  charges.forEach((ch) => {
    if (!ch || ch.status !== 'succeeded' || ch.paid !== true || ch.refunded) return;
    const gross = Number(ch.amount) || 0;
    const refunded = Number(ch.amount_refunded) || 0;
    const netCents = gross - refunded;
    if (netCents <= 0) return;
    const currency = (ch.currency || 'eur').toUpperCase();
    const created = new Date((Number(ch.created) || 0) * 1000);
    const date = paymentLocalDate(created);
    if (options.date && date !== options.date) return;
    transactions.push({
      id: `stripe_${ch.id}`,
      timestamp: created.toISOString(),
      date,
      source: 'stripe',
      amount: Math.round(netCents) / 100,
      currency,
      description: redactText(ch.description, `Cobro Stripe ${label}`),
      isConfirmed: true,
      externalId: ch.id,
      accountId,
      potentialDuplicate: false,
      simulated,
      countsInGoal: currency === goalCurrency
    });
  });

  return transactions;
}

function normalizePayPalTransactions(payload, options = {}) {
  const goalCurrency = (options.currency || 'EUR').toUpperCase();
  const simulated = !!options.simulated;
  const rows = (payload && payload.transaction_details) || [];
  const transactions = [];

  rows.forEach((item) => {
    const info = item && item.transaction_info;
    if (!info || info.transaction_status !== 'S' || !info.transaction_amount) return;
    const amount = Number(info.transaction_amount.value);
    if (!Number.isFinite(amount) || amount <= 0) return;
    const currency = (info.transaction_amount.currency_code || 'EUR').toUpperCase();
    const txTimestamp = info.transaction_initiation_date || new Date().toISOString();
    const date = paymentLocalDate(new Date(txTimestamp));
    if (options.date && date !== options.date) return;
    const id = info.transaction_id || `unknown_${transactions.length}`;
    transactions.push({
      id: `paypal_${id}`,
      timestamp: txTimestamp,
      date,
      source: 'paypal',
      amount: Math.round(amount * 100) / 100,
      currency,
      description: redactText(info.transaction_subject, 'Cobro PayPal'),
      isConfirmed: true,
      externalId: id,
      accountId: 'paypal',
      potentialDuplicate: false,
      simulated,
      countsInGoal: currency === goalCurrency
    });
  });

  return transactions;
}

function sumGoal(transactions, currency) {
  const wanted = (currency || 'EUR').toUpperCase();
  return Math.round(transactions.reduce((sum, tx) => {
    if ((tx.currency || wanted).toUpperCase() !== wanted) return sum;
    return sum + (Number(tx.amount) || 0);
  }, 0) * 100) / 100;
}

async function readJson(response) {
  try {
    return await response.json();
  } catch (e) {
    return {};
  }
}

const PaymentService = {
  classifyStripeKey,
  isPayPalMock,
  buildMockStripePayload,
  buildMockPayPalPayload,
  normalizeStripeCharges,
  normalizePayPalTransactions,

  async testStripeConnection(apiKey, fetchImpl = fetch) {
    const classified = classifyStripeKey(apiKey);
    if (!classified.ok) return { success: false, error: classified.error, code: classified.code };
    if (classified.mode === 'mock') {
      if (classified.key.includes('error')) {
        return { success: false, error: 'Simulación: Stripe ha rechazado esta clave de prueba.', mock: true };
      }
      return {
        success: true,
        mock: true,
        livemode: false,
        mode: 'mock',
        currencies: ['EUR'],
        warning: 'Conexión simulada en este navegador. No se ha llamado a Stripe.'
      };
    }
    try {
      const response = await fetchImpl('https://api.stripe.com/v1/balance', {
        method: 'GET',
        headers: { Authorization: `Bearer ${classified.key}` }
      });
      const data = await readJson(response);
      if (!response.ok) {
        return {
          success: false,
          error: safeError(data.error && data.error.message, [classified.key]) || `Stripe ha respondido ${response.status}`
        };
      }
      return {
        success: true,
        mock: false,
        livemode: !!data.livemode,
        mode: data.livemode ? 'live' : 'test',
        currencies: (data.available || []).map((row) => String(row.currency || '').toUpperCase()).filter(Boolean),
        warning: classified.warning || null
      };
    } catch (err) {
      return { success: false, error: 'No hay conexión con Stripe. Revisa la red e inténtalo de nuevo.' };
    }
  },

  async fetchStripeDailyRevenue(apiKey, targetDateStr = null, currency = 'EUR', fetchImpl = fetch, account = {}) {
    const classified = classifyStripeKey(apiKey);
    if (!classified.ok) return { success: false, error: classified.error, code: classified.code };

    const now = new Date();
    const dateStr = targetDateStr || paymentLocalDate(now);
    const [year, month, day] = dateStr.split('-').map(Number);
    const start = new Date(year, month - 1, day, 0, 0, 0, 0);
    const startTimestamp = Math.floor(start.getTime() / 1000);

    let payload;
    let mock = false;
    if (classified.mode === 'mock') {
      if (classified.key.includes('error')) {
        return { success: false, error: 'Simulación: no se han podido leer los cobros.', mock: true };
      }
      payload = buildMockStripePayload(classified.key, now);
      mock = true;
    } else {
      try {
        const url = `https://api.stripe.com/v1/charges?created[gte]=${startTimestamp}&limit=100`;
        const response = await fetchImpl(url, {
          headers: { Authorization: `Bearer ${classified.key}` }
        });
        payload = await readJson(response);
        if (!response.ok) {
          return {
            success: false,
            error: safeError(payload.error && payload.error.message, [classified.key]) || 'Stripe no ha devuelto los cobros.'
          };
        }
      } catch (err) {
        return { success: false, error: 'No hay conexión con Stripe. Revisa la red e inténtalo de nuevo.' };
      }
    }

    const transactions = normalizeStripeCharges(payload, {
      currency,
      date: dateStr,
      accountId: account.id || null,
      label: account.label || 'Stripe',
      simulated: mock
    });
    return {
      success: true,
      mock,
      mode: classified.mode,
      warning: classified.warning || (mock ? 'Datos simulados. No se ha llamado a Stripe.' : null),
      transactions,
      todayTotal: sumGoal(transactions, currency)
    };
  },

  async getPayPalAccessToken(clientId, clientSecret, isSandbox = true, fetchImpl = fetch) {
    const id = String(clientId || '').trim();
    const secret = String(clientSecret || '').trim();
    if (!id || !secret) {
      return { success: false, error: 'Faltan el Client ID o el Client Secret de PayPal.' };
    }
    if (isPayPalMock(id, secret)) {
      return { success: true, mock: true, accessToken: 'mock-token', baseUrl: 'mock://paypal', expiresIn: 3600 };
    }
    const baseUrl = isSandbox ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com';
    const auth = btoa(`${id}:${secret}`);
    try {
      const response = await fetchImpl(`${baseUrl}/v1/oauth2/token`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: 'grant_type=client_credentials'
      });
      const data = await readJson(response);
      if (!response.ok) {
        return {
          success: false,
          error: safeError(data.error_description || data.message || `PayPal ha respondido ${response.status}`, [id, secret])
        };
      }
      return { success: true, mock: false, accessToken: data.access_token, expiresIn: data.expires_in, baseUrl };
    } catch (err) {
      return { success: false, error: 'No hay conexión con PayPal. Revisa la red e inténtalo de nuevo.' };
    }
  },

  async testPayPalConnection(clientId, clientSecret, isSandbox = true, fetchImpl = fetch) {
    if (String(clientId || '').trim() === 'mock_paypal_error') {
      return { success: false, error: 'Simulación: PayPal ha rechazado estas credenciales.', mock: true };
    }
    const token = await this.getPayPalAccessToken(clientId, clientSecret, isSandbox, fetchImpl);
    if (!token.success) return { success: false, error: token.error, mock: !!token.mock };
    return {
      success: true,
      mock: !!token.mock,
      mode: token.mock ? 'mock' : (isSandbox ? 'SANDBOX' : 'LIVE'),
      warning: token.mock
        ? 'Conexión simulada en este navegador. No se ha llamado a PayPal.'
        : (isSandbox
          ? null
          : 'El secreto de una app Live queda guardado sin cifrar. Cualquiera con acceso a este navegador puede leerlo. Para cobrar de verdad hace falta un servidor.')
    };
  },

  async fetchPayPalDailyRevenue(clientId, clientSecret, isSandbox = true, targetDateStr = null, currency = 'EUR', fetchImpl = fetch) {
    if (String(clientId || '').trim() === 'mock_paypal_error') {
      return { success: false, error: 'Simulación: no se han podido leer los cobros de PayPal.', mock: true };
    }
    const dateStr = targetDateStr || paymentLocalDate(new Date());
    const token = await this.getPayPalAccessToken(clientId, clientSecret, isSandbox, fetchImpl);
    if (!token.success) return { success: false, error: token.error, mock: !!token.mock };

    let payload;
    if (token.mock) {
      payload = buildMockPayPalPayload(new Date());
    } else {
      const [year, month, day] = dateStr.split('-').map(Number);
      const start = new Date(year, month - 1, day, 0, 0, 0, 0);
      const end = new Date(year, month - 1, day, 23, 59, 59, 0);
      const url = `${token.baseUrl}/v1/reporting/transactions?start_date=${encodeURIComponent(start.toISOString())}&end_date=${encodeURIComponent(end.toISOString())}&fields=transaction_info&page_size=100`;
      try {
        const response = await fetchImpl(url, {
          headers: {
            Authorization: `Bearer ${token.accessToken}`,
            'Content-Type': 'application/json'
          }
        });
        payload = await readJson(response);
        if (!response.ok) {
          return {
            success: false,
            error: safeError(payload.message || payload.error_description || 'PayPal no ha devuelto los movimientos.', [clientSecret, token.accessToken])
          };
        }
      } catch (err) {
        return { success: false, error: 'No hay conexión con PayPal. Revisa la red e inténtalo de nuevo.' };
      }
    }

    const transactions = normalizePayPalTransactions(payload, {
      currency,
      date: dateStr,
      simulated: !!token.mock
    });
    return {
      success: true,
      mock: !!token.mock,
      warning: token.mock ? 'Datos simulados. No se ha llamado a PayPal.' : null,
      transactions,
      todayTotal: sumGoal(transactions, currency)
    };
  },

  async probeStripeAccount(apiKey, state) {
    const currency = (state.dailyGoal && state.dailyGoal.currency) || 'EUR';
    const date = state.dailyGoal && state.dailyGoal.date;
    const test = await this.testStripeConnection(apiKey);
    if (!test.success) return test;
    const revenue = await this.fetchStripeDailyRevenue(apiKey, date, currency);
    if (!revenue.success) return revenue;
    return {
      success: true,
      mock: !!test.mock || !!revenue.mock,
      mode: test.mode || revenue.mode,
      warning: test.warning || revenue.warning,
      todayTotal: revenue.todayTotal,
      currency,
      transactions: revenue.transactions
    };
  },

  async syncAllAccounts(state) {
    const providers = state.paymentProviders || {};
    const today = state.dailyGoal.date;
    const currency = (state.dailyGoal && state.dailyGoal.currency) || 'EUR';
    const fresh = [];
    const log = [];

    const accounts = Array.isArray(providers.stripeAccounts) ? providers.stripeAccounts : [];
    for (const account of accounts) {
      if (!account || !account.enabled || !account.apiKey) continue;
      log.push(`Consultando Stripe (${account.label || 'cuenta'})...`);
      const result = await this.fetchStripeDailyRevenue(account.apiKey, today, currency, fetch, account);
      account.lastSync = new Date().toISOString();
      if (result.success) {
        account.lastError = null;
        account.lastTodayAmount = result.todayTotal;
        account.mode = result.mode || (result.mock ? 'mock' : null);
        result.transactions.forEach((tx) => {
          tx.accountId = account.id;
          fresh.push(tx);
        });
        const suffix = result.mock ? ' (simulado)' : '';
        log.push(`Stripe ${account.label || ''}: ${result.todayTotal.toFixed(2)} ${currency} hoy${suffix}.`);
      } else {
        account.lastError = result.error;
        log.push(`Stripe ${account.label || ''}: ${result.error}`);
      }
    }

    const paypal = providers.paypal;
    if (paypal && paypal.enabled && paypal.clientId && paypal.clientSecret) {
      log.push('Consultando PayPal...');
      const result = await this.fetchPayPalDailyRevenue(
        paypal.clientId,
        paypal.clientSecret,
        paypal.isSandbox !== false,
        today,
        currency
      );
      paypal.lastSync = new Date().toISOString();
      if (result.success) {
        paypal.lastError = null;
        paypal.lastTodayAmount = result.todayTotal;
        fresh.push(...result.transactions);
        const suffix = result.mock ? ' (simulado)' : '';
        log.push(`PayPal: ${result.todayTotal.toFixed(2)} ${currency} hoy${suffix}.`);
      } else {
        paypal.lastError = result.error;
        log.push(`PayPal: ${result.error}`);
      }
    }

    if (!Array.isArray(state.transactions)) state.transactions = [];
    const existingIds = new Set(state.transactions.map((tx) => tx.id));
    let addedCount = 0;
    fresh.forEach((tx) => {
      if (existingIds.has(tx.id)) return;
      if (typeof BillingEngine !== 'undefined' && BillingEngine.detectDuplicates) {
        tx.potentialDuplicate = BillingEngine.detectDuplicates(tx, state.transactions);
      }
      state.transactions.unshift(tx);
      existingIds.add(tx.id);
      addedCount += 1;
    });

    state.paymentProviders = providers;
    if (!log.length) log.push('No hay cuentas conectadas.');
    return { addedCount, totalFound: fresh.length, log };
  },

  disconnectStripeAccount(state, accountId) {
    const providers = state.paymentProviders || {};
    const accounts = providers.stripeAccounts || [];
    providers.stripeAccounts = accounts.filter((account) => account.id !== accountId);
    state.transactions = (state.transactions || []).filter((tx) => tx.accountId !== accountId);
    state.paymentProviders = providers;
    return state;
  },

  disconnectPayPal(state) {
    if (!state.paymentProviders) state.paymentProviders = {};
    state.paymentProviders.paypal = {
      enabled: false,
      clientId: '',
      clientSecret: '',
      isSandbox: true,
      lastSync: null,
      lastError: null,
      lastTodayAmount: null
    };
    state.transactions = (state.transactions || []).filter((tx) => tx.source !== 'paypal' || tx.accountId !== 'paypal');
    return state;
  }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { PaymentService, classifyStripeKey, normalizeStripeCharges, normalizePayPalTransactions };
}
