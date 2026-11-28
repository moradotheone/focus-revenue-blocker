/**
 * Cálculo del progreso diario.
 * La meta se cumple con cobros confirmados en la moneda del objetivo.
 * Las facturas emitidas (aún no cobradas) solo cuentan si el usuario lo activa.
 */

function billingShield() {
  if (typeof isShieldWindowActive === 'function') {
    return {
      isShieldWindowActive,
      localDateString
    };
  }
  if (typeof require === 'function') {
    return require('./shield.js');
  }
  return {
    isShieldWindowActive: () => true,
    localDateString: (date = new Date()) => {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  };
}

const CURRENCY_SYMBOLS = { EUR: '€', USD: '$', GBP: '£' };

const BillingEngine = {
  symbolFor(currency) {
    return CURRENCY_SYMBOLS[(currency || 'EUR').toUpperCase()] || '€';
  },

  /**
   * @param {object} state
   * @param {Date} [now]
   */
  calculateDailyProgress(state, now = new Date()) {
    const goal = state.dailyGoal || {};
    const today = goal.date;
    const target = Number(goal.targetAmount) > 0 ? Number(goal.targetAmount) : 1;
    const currency = (goal.currency || 'EUR').toUpperCase();
    const symbol = goal.symbol || this.symbolFor(currency);
    const includeIssued = !!(state.settings && state.settings.includeIssuedInvoices);
    const todayTxs = (state.transactions || []).filter((tx) => tx && tx.date === today);

    let confirmedTotal = 0;
    let issuedTotal = 0;
    let otherCurrencyTotal = 0;
    let flaggedDuplicatesCount = 0;

    todayTxs.forEach((tx) => {
      const txCurrency = (tx.currency || currency).toUpperCase();
      const amount = Number(tx.amount) || 0;
      if (txCurrency !== currency) {
        otherCurrencyTotal += amount;
        return;
      }
      if (tx.isConfirmed) confirmedTotal += amount;
      else issuedTotal += amount;
      if (tx.potentialDuplicate) flaggedDuplicatesCount += 1;
    });

    const countedIssued = includeIssued ? issuedTotal : 0;
    const totalDailyRevenue = confirmedTotal + countedIssued;
    const remainingToGoal = Math.max(0, target - totalDailyRevenue);
    const progressPercent = Math.min(100, Math.round((totalDailyRevenue / target) * 100));
    const isGoalMet = totalDailyRevenue >= target;

    const feeRate = state.monetization && state.monetization.feePercentage
      ? state.monetization.feePercentage / 100
      : 0.03;
    const estimatedFee = totalDailyRevenue * feeRate;

    const nowMs = now instanceof Date ? now.getTime() : Number(now);
    const exit = state.emergencyExit || {};
    const isEmergencyActive = !!(exit.isActive && nowMs < Number(exit.expiresAt || 0));
    const shieldApi = billingShield();
    const isShieldActive = shieldApi.isShieldWindowActive(state, now instanceof Date ? now : new Date(nowMs));
    const isUnlocked = isGoalMet || isEmergencyActive || !isShieldActive;

    return {
      today,
      target,
      currency,
      symbol,
      confirmedTotal: Math.round(confirmedTotal * 100) / 100,
      issuedTotal: Math.round(issuedTotal * 100) / 100,
      otherCurrencyTotal: Math.round(otherCurrencyTotal * 100) / 100,
      totalDailyRevenue: Math.round(totalDailyRevenue * 100) / 100,
      remainingToGoal: Math.round(remainingToGoal * 100) / 100,
      progressPercent,
      isGoalMet,
      isEmergencyActive,
      isShieldActive,
      isUnlocked,
      includeIssued,
      emergencyMinutesLeft: isEmergencyActive
        ? Math.max(1, Math.ceil((Number(exit.expiresAt) - nowMs) / 60000))
        : 0,
      estimatedFee: Math.round(estimatedFee * 100) / 100,
      todayTxs,
      flaggedDuplicatesCount
    };
  },

  /**
   * Avisa si una factura y un cobro confirmado comparten importe, día y moneda.
   * No marca dos cobros confirmados del mismo importe: pueden ser ventas distintas.
   */
  detectDuplicates(newTx, existingTxs) {
    if (!newTx) return false;
    const sameDay = (existingTxs || []).filter((t) => t && t.date === newTx.date && t.id !== newTx.id);
    const newCurrency = (newTx.currency || 'EUR').toUpperCase();
    for (const tx of sameDay) {
      const txCurrency = (tx.currency || 'EUR').toUpperCase();
      if (txCurrency !== newCurrency) continue;
      if (Math.abs(Number(tx.amount) - Number(newTx.amount)) >= 0.01) continue;
      if (tx.isConfirmed === newTx.isConfirmed) continue;
      const sources = new Set([tx.source, newTx.source]);
      if (sources.has('invoice_issued') || sources.size > 1) return true;
    }
    return false;
  },

  formatCurrency(amount, currency = 'EUR', symbol) {
    const sym = symbol || this.symbolFor(currency);
    const n = Math.round(Number(amount || 0) * 100) / 100;
    const negative = n < 0;
    const [intPart, dec] = Math.abs(n).toFixed(2).split('.');
    const withThousands = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `${negative ? '-' : ''}${withThousands},${dec} ${sym}`;
  },

  createManualTransaction(options = {}) {
    const value = Math.round(Number(options.amount) * 100) / 100;
    if (!Number.isFinite(value) || value <= 0 || value > 1000000) {
      return { ok: false, error: 'Introduce un importe mayor que 0.' };
    }
    const allowed = ['manual', 'invoice_issued', 'stripe', 'paypal'];
    const source = allowed.includes(options.source) ? options.source : 'manual';
    const now = options.now instanceof Date ? options.now : new Date();
    const date = options.date || billingShield().localDateString(now);
    const description = String(options.description || '').trim().slice(0, 180)
      || (source === 'invoice_issued' ? 'Factura emitida, pendiente de cobro' : 'Cobro anotado a mano');
    return {
      ok: true,
      transaction: {
        id: options.id || (`tx_man_${now.getTime().toString(36)}_${Math.random().toString(36).slice(2, 7)}`),
        timestamp: now.toISOString(),
        date,
        source,
        amount: value,
        currency: (options.currency || 'EUR').toUpperCase(),
        description,
        isConfirmed: source !== 'invoice_issued',
        potentialDuplicate: false,
        simulated: !!options.simulated,
        accountId: options.accountId || null
      }
    };
  },

  generateMockTransaction(type = 'manual', customAmount = null) {
    const created = this.createManualTransaction({
      amount: customAmount != null ? customAmount : [35, 50, 85, 120, 150][Math.floor(Math.random() * 5)],
      source: type === 'invoice_issued' ? 'invoice_issued' : (type === 'stripe' || type === 'paypal' ? type : 'manual'),
      description: type === 'stripe'
        ? 'Simulado: cobro de prueba (no viene de Stripe)'
        : type === 'paypal'
          ? 'Simulado: cobro de prueba (no viene de PayPal)'
          : type === 'invoice_issued'
            ? 'Simulado: factura aún no cobrada'
            : 'Simulado: cobro de prueba',
      simulated: true
    });
    return created.transaction;
  }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { BillingEngine };
}
