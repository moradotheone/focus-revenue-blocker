/**
 * Persistencia local. En la extensión usa chrome.storage.local.
 * En la vista previa usa localStorage. Ninguno de los dos cifra las claves:
 * quien use este navegador puede leerlas.
 */

const DEFAULT_BLOCKED_DOMAINS = [
  { domain: 'twitter.com', enabled: true, category: 'Redes sociales' },
  { domain: 'x.com', enabled: true, category: 'Redes sociales' },
  { domain: 'youtube.com', enabled: true, category: 'Vídeo' },
  { domain: 'instagram.com', enabled: true, category: 'Redes sociales' },
  { domain: 'reddit.com', enabled: true, category: 'Foros' },
  { domain: 'tiktok.com', enabled: true, category: 'Redes sociales' },
  { domain: 'linkedin.com', enabled: false, category: 'Trabajo (opcional)' },
  { domain: 'facebook.com', enabled: true, category: 'Redes sociales' },
  { domain: 'twitch.tv', enabled: true, category: 'Vídeo' }
];

function getTodayString(now = new Date()) {
  const date = now instanceof Date ? now : new Date(now);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const DEFAULT_STATE = {
  dailyGoal: {
    targetAmount: 200,
    currency: 'EUR',
    symbol: '€',
    date: getTodayString()
  },
  transactions: [],
  blockedSites: DEFAULT_BLOCKED_DOMAINS,
  shield: {
    startHour: 8,
    endHour: 24
  },
  settings: {
    includeIssuedInvoices: false
  },
  emergencyExit: {
    isActive: false,
    expiresAt: 0,
    reason: '',
    durationMinutes: 0,
    history: [],
    usedDates: []
  },
  paymentProviders: {
    stripeMigrated: true,
    stripeAccounts: [],
    stripe: {
      enabled: false,
      apiKey: '',
      lastSync: null,
      lastError: null
    },
    paypal: {
      enabled: false,
      clientId: '',
      clientSecret: '',
      isSandbox: true,
      lastSync: null,
      lastError: null,
      lastTodayAmount: null
    },
    autoSyncMinutes: 15
  },
  monetization: {
    merchantStripePublishableKey: '',
    merchantPaymentLink: '',
    activeMode: 'success_fee',
    billingCycle: 'daily',
    feePercentage: 3.0,
    penaltyEnabled: false,
    penaltyAmount: 9.99,
    penaltyAccepted: false,
    commitmentPrompts: false,
    commitmentStartDate: null,
    pendingSettlement: 0.00,
    settlementHistory: [],
    missedDaysLedger: []
  },
  reminders: {
    billingDismissedDate: null,
    penaltyDismissedDate: null,
    onboardingCompleted: false
  }
};

function sumForGoal(state, dateStr) {
  const currency = ((state.dailyGoal && state.dailyGoal.currency) || 'EUR').toUpperCase();
  const includeIssued = !!(state.settings && state.settings.includeIssuedInvoices);
  return (state.transactions || []).reduce((sum, tx) => {
    if (!tx || tx.date !== dateStr) return sum;
    const txCurrency = (tx.currency || currency).toUpperCase();
    if (txCurrency !== currency) return sum;
    if (tx.isConfirmed || (includeIssued && tx.source === 'invoice_issued')) {
      return sum + (Number(tx.amount) || 0);
    }
    return sum;
  }, 0);
}

/**
 * Cambio de día y caducidad de la pausa. Pura: no escribe en disco.
 * La penalización solo se anota si el usuario la aceptó antes.
 * Una pausa usada ese día (o aún vigente) exime el día.
 */
function applyDailyReset(inputState, today, now = Date.now()) {
  const state = JSON.parse(JSON.stringify(inputState || {}));
  let changed = false;
  const nowMs = now instanceof Date ? now.getTime() : Number(now);

  if (!state.dailyGoal) {
    state.dailyGoal = JSON.parse(JSON.stringify(DEFAULT_STATE.dailyGoal));
    state.dailyGoal.date = today;
    changed = true;
  }
  if (!Array.isArray(state.transactions)) {
    state.transactions = [];
    changed = true;
  }
  if (!Array.isArray(state.blockedSites)) {
    state.blockedSites = JSON.parse(JSON.stringify(DEFAULT_BLOCKED_DOMAINS));
    changed = true;
  }
  if (!state.shield || typeof state.shield.startHour !== 'number') {
    state.shield = { startHour: 8, endHour: 24 };
    changed = true;
  }
  if (!state.settings) {
    state.settings = { includeIssuedInvoices: false };
    changed = true;
  }
  if (!state.emergencyExit) {
    state.emergencyExit = JSON.parse(JSON.stringify(DEFAULT_STATE.emergencyExit));
    changed = true;
  }
  if (!Array.isArray(state.emergencyExit.history)) {
    state.emergencyExit.history = [];
    changed = true;
  }
  if (!Array.isArray(state.emergencyExit.usedDates)) {
    state.emergencyExit.usedDates = [];
    changed = true;
  }
  if (!state.reminders) {
    state.reminders = JSON.parse(JSON.stringify(DEFAULT_STATE.reminders));
    changed = true;
  }

  if (!state.paymentProviders) {
    state.paymentProviders = JSON.parse(JSON.stringify(DEFAULT_STATE.paymentProviders));
    changed = true;
  }
  if (!state.paymentProviders.paypal) {
    state.paymentProviders.paypal = JSON.parse(JSON.stringify(DEFAULT_STATE.paymentProviders.paypal));
    changed = true;
  }
  if (typeof state.paymentProviders.paypal.isSandbox !== 'boolean') {
    state.paymentProviders.paypal.isSandbox = true;
    changed = true;
  }
  if (!Array.isArray(state.paymentProviders.stripeAccounts)) {
    const legacy = state.paymentProviders.stripe || {};
    state.paymentProviders.stripeAccounts = [];
    if (legacy.apiKey) {
      state.paymentProviders.stripeAccounts.push({
        id: 'acc_legacy',
        label: 'Stripe',
        apiKey: legacy.apiKey,
        enabled: !!legacy.enabled,
        lastSync: legacy.lastSync || null,
        lastError: legacy.lastError || null,
        lastTodayAmount: null,
        mode: null
      });
    }
    state.paymentProviders.stripe = {
      enabled: false,
      apiKey: '',
      lastSync: null,
      lastError: null
    };
    state.paymentProviders.stripeMigrated = true;
    changed = true;
  }

  if (!state.monetization) {
    state.monetization = JSON.parse(JSON.stringify(DEFAULT_STATE.monetization));
    changed = true;
  } else {
    const defaults = DEFAULT_STATE.monetization;
    ['merchantStripePublishableKey', 'merchantPaymentLink', 'billingCycle', 'activeMode'].forEach((key) => {
      if (state.monetization[key] == null || state.monetization[key] === undefined) {
        state.monetization[key] = defaults[key];
        changed = true;
      }
    });
    if (typeof state.monetization.commitmentPrompts !== 'boolean') {
      state.monetization.commitmentPrompts = false;
      changed = true;
    }
    if (typeof state.monetization.pendingSettlement !== 'number') {
      state.monetization.pendingSettlement = 0;
      changed = true;
    }
    if (!Array.isArray(state.monetization.settlementHistory)) {
      state.monetization.settlementHistory = [];
      changed = true;
    }
    if (!Array.isArray(state.monetization.missedDaysLedger)) {
      state.monetization.missedDaysLedger = [];
      changed = true;
    }
    if (typeof state.monetization.feePercentage !== 'number') {
      state.monetization.feePercentage = 3;
      changed = true;
    }
  }

  if (state.dailyGoal.date && state.dailyGoal.date !== today) {
    const prevDate = state.dailyGoal.date;
    const mon = state.monetization;
    if (mon && mon.penaltyEnabled && mon.penaltyAccepted) {
      const already = (mon.missedDaysLedger || []).some((row) => row.date === prevDate);
      const achieved = Math.round(sumForGoal(state, prevDate) * 100) / 100;
      const goal = Number(state.dailyGoal.targetAmount) || 0;
      const usedDates = state.emergencyExit.usedDates || [];
      const wasEmergency = usedDates.includes(prevDate) || !!state.emergencyExit.isActive;
      if (!already && goal > 0 && achieved < goal && !wasEmergency) {
        const penalty = Number(mon.penaltyAmount) || 9.99;
        mon.missedDaysLedger.push({
          date: prevDate,
          penaltyAmount: penalty,
          reason: `Meta no cumplida (${achieved.toFixed(2)} / ${goal.toFixed(2)})`,
          timestamp: new Date(nowMs).toISOString()
        });
        mon.pendingSettlement = Math.round(((Number(mon.pendingSettlement) || 0) + penalty) * 100) / 100;
      }
    }
    state.dailyGoal.date = today;
    changed = true;
  }

  if (state.emergencyExit.isActive && nowMs >= Number(state.emergencyExit.expiresAt || 0)) {
    state.emergencyExit.isActive = false;
    state.emergencyExit.expiresAt = 0;
    changed = true;
  }

  return { state, changed };
}

const StorageService = {
  isExtensionEnv() {
    return typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
  },

  async _readRaw() {
    if (this.isExtensionEnv()) {
      return new Promise((resolve) => {
        chrome.storage.local.get(['focusRevenueState'], (result) => {
          resolve(result && result.focusRevenueState ? result.focusRevenueState : null);
        });
      });
    }
    try {
      const stored = localStorage.getItem('focusRevenueState');
      return stored ? JSON.parse(stored) : null;
    } catch (e) {
      return null;
    }
  },

  async getState() {
    const stored = await this._readRaw();
    const base = stored || JSON.parse(JSON.stringify(DEFAULT_STATE));
    const { state, changed } = applyDailyReset(base, getTodayString(), Date.now());
    if (!stored || changed) {
      await this.setState(state);
    }
    return state;
  },

  async setState(newState) {
    if (this.isExtensionEnv()) {
      return new Promise((resolve) => {
        chrome.storage.local.set({ focusRevenueState: newState }, () => resolve(newState));
      });
    }
    localStorage.setItem('focusRevenueState', JSON.stringify(newState));
    return newState;
  }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    StorageService,
    DEFAULT_STATE,
    DEFAULT_BLOCKED_DOMAINS,
    getTodayString,
    applyDailyReset,
    sumForGoal
  };
}
