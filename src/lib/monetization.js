/**
 * Estimación del 3% y compromiso voluntario.
 * No cobra solo. El Payment Link, si Jorge lo pega en este navegador, es un
 * importe fijo de Stripe: no calcula el 3%. No hay claves de cobro en el código.
 */

const JORGE_STRIPE_CONFIG = {
  publishableKey: '',
  paymentLinkUrl: '',
  defaultFeePercentage: 3.0,
  defaultDailyPenalty: 9.99,
  defaultWeeklyPenalty: 49.99,
  defaultPenaltyAmount: 9.99
};

const MonetizationService = {
  getConfig() {
    return { ...JORGE_STRIPE_CONFIG };
  },

  calculateSuccessFee(revenue, percentage = 3.0) {
    if (typeof revenue !== 'number' || Number.isNaN(revenue) || revenue <= 0) return 0;
    return Math.round(((revenue * percentage) / 100) * 100) / 100;
  },

  getCycleDates(cycle = 'daily', referenceDate = new Date()) {
    const date = new Date(referenceDate);
    const toYMD = (value) => {
      const y = value.getFullYear();
      const m = String(value.getMonth() + 1).padStart(2, '0');
      const day = String(value.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    if (cycle === 'weekly') {
      const dayOfWeek = date.getDay();
      const diffToMonday = date.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1);
      const monday = new Date(date);
      monday.setDate(diffToMonday);
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate() + 6);
      return { startDate: toYMD(monday), endDate: toYMD(sunday) };
    }

    if (cycle === 'monthly') {
      const firstDay = new Date(date.getFullYear(), date.getMonth(), 1);
      const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0);
      return { startDate: toYMD(firstDay), endDate: toYMD(lastDay) };
    }

    const today = toYMD(date);
    return { startDate: today, endDate: today };
  },

  calculateCycleRevenue(transactions = [], cycle = 'daily', referenceDate = new Date()) {
    const { startDate, endDate } = this.getCycleDates(cycle, referenceDate);
    const sum = transactions.reduce((acc, tx) => {
      if (!tx) return acc;
      if (!tx.isConfirmed && tx.source === 'invoice_issued') return acc;
      const txDate = tx.date || (tx.timestamp ? tx.timestamp.split('T')[0] : '');
      if (txDate < startDate || txDate > endDate) return acc;
      return acc + (Number(tx.amount) || 0);
    }, 0);
    return Math.round(sum * 100) / 100;
  },

  buildCheckoutUrl(baseUrl = '', params = {}) {
    if (!baseUrl) return '';
    try {
      const url = new URL(baseUrl);
      if (url.protocol !== 'https:') return '';
      if (params.clientReferenceId) {
        url.searchParams.set('client_reference_id', String(params.clientReferenceId).slice(0, 80));
      }
      if (params.prefilledEmail) {
        url.searchParams.set('prefilled_email', String(params.prefilledEmail).slice(0, 120));
      }
      return url.toString();
    } catch (e) {
      return '';
    }
  },

  setCommitment(state, cycle = 'daily', customAmount = null) {
    if (!state.monetization) state.monetization = {};
    state.monetization.penaltyEnabled = true;
    state.monetization.penaltyAccepted = true;
    state.monetization.commitmentPrompts = false;
    state.monetization.billingCycle = cycle === 'weekly' ? 'weekly' : 'daily';
    state.monetization.penaltyAmount = customAmount !== null
      ? Number(customAmount)
      : (cycle === 'weekly' ? JORGE_STRIPE_CONFIG.defaultWeeklyPenalty : JORGE_STRIPE_CONFIG.defaultDailyPenalty);
    state.monetization.commitmentStartDate = new Date().toISOString();
    return state;
  },

  shouldShowBillingReminder(state, todayStr) {
    const providers = state.paymentProviders || {};
    const stripeOn = (providers.stripeAccounts || []).some((account) => account && account.enabled && account.apiKey);
    const paypalOn = providers.paypal && providers.paypal.enabled;
    if (stripeOn || paypalOn) return false;
    const reminders = state.reminders || {};
    return reminders.billingDismissedDate !== todayStr;
  },

  shouldShowPenaltyReminder(state, todayStr) {
    const mon = state.monetization || {};
    if (!mon.commitmentPrompts) return false;
    if (mon.penaltyEnabled && mon.penaltyAccepted) return false;
    const reminders = state.reminders || {};
    return reminders.penaltyDismissedDate !== todayStr;
  },

  dismissReminder(state, type, todayStr) {
    if (!state.reminders) state.reminders = {};
    if (type === 'billing') state.reminders.billingDismissedDate = todayStr;
    if (type === 'penalty') state.reminders.penaltyDismissedDate = todayStr;
    return state;
  },

  evaluatePenalty(monetizationState, dailyGoal, achievedRevenue, wasEmergencyUsed = false) {
    if (!monetizationState || !monetizationState.penaltyEnabled || !monetizationState.penaltyAccepted) {
      return { isPenalized: false, penaltyAmount: 0, reason: 'Compromiso voluntario desactivado' };
    }
    if (achievedRevenue >= dailyGoal) {
      return { isPenalized: false, penaltyAmount: 0, reason: 'Objetivo alcanzado' };
    }
    if (wasEmergencyUsed) {
      return { isPenalized: false, penaltyAmount: 0, reason: 'Hubo una pausa de emergencia justificada' };
    }
    const penaltyAmount = Number(monetizationState.penaltyAmount) || JORGE_STRIPE_CONFIG.defaultPenaltyAmount;
    return {
      isPenalized: true,
      penaltyAmount,
      reason: `Meta no cumplida (${Number(achievedRevenue).toFixed(2)} / ${Number(dailyGoal).toFixed(2)})`
    };
  },

  applySettlement(state, paymentRecord) {
    if (!state.monetization) state.monetization = {};
    if (!Array.isArray(state.monetization.settlementHistory)) {
      state.monetization.settlementHistory = [];
    }
    const record = {
      id: paymentRecord.id || `settle_${Date.now()}`,
      timestamp: paymentRecord.timestamp || new Date().toISOString(),
      amount: Number(paymentRecord.amount) || 0,
      currency: paymentRecord.currency || 'EUR',
      type: paymentRecord.type || 'success_fee',
      cycle: paymentRecord.cycle || state.monetization.billingCycle || 'daily',
      stripeReference: paymentRecord.stripeReference || 'Stripe Checkout',
      status: paymentRecord.status || 'completed'
    };
    state.monetization.settlementHistory.unshift(record);
    const currentPending = Number(state.monetization.pendingSettlement) || 0;
    state.monetization.pendingSettlement = Math.max(0, Math.round((currentPending - record.amount) * 100) / 100);
    state.monetization.lastSettlementDate = new Date().toISOString();
    return state;
  }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { MonetizationService, JORGE_STRIPE_CONFIG };
}
