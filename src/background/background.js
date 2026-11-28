/**
 * Service worker MV3.
 * Reevalúa el escudo cada minuto (cambio de día, fin de pausa, hora de inicio)
 * y lee las pasarelas cada 15 minutos.
 */

try {
  importScripts(
    '../lib/shield.js',
    '../lib/storage.js',
    '../lib/billing.js',
    '../lib/rules.js',
    '../lib/payments.js',
    '../lib/monetization.js'
  );
} catch (e) {
  console.warn('importScripts no disponible en este contexto:', e);
}

async function reevaluateShield() {
  const state = await StorageService.getState();
  const progress = BillingEngine.calculateDailyProgress(state);
  await RuleManager.syncRules(state, progress);
  return { state, progress };
}

chrome.runtime.onInstalled.addListener(async (details) => {
  chrome.alarms.create('focusRevenueMinuteTick', { periodInMinutes: 1 });
  chrome.alarms.create('focusRevenuePaymentSync', { periodInMinutes: 15 });
  await reevaluateShield();
  if (details.reason === 'install') {
    chrome.tabs.create({
      url: chrome.runtime.getURL('src/dashboard/dashboard.html?welcome=1')
    });
  }
});

chrome.runtime.onStartup.addListener(() => {
  reevaluateShield();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'focusRevenueMinuteTick') {
    await reevaluateShield();
  }

  if (alarm.name === 'focusRevenuePaymentSync') {
    try {
      const state = await StorageService.getState();
      const providers = state.paymentProviders || {};
      const stripeOn = (providers.stripeAccounts || []).some((account) => account && account.enabled && account.apiKey);
      const paypalOn = providers.paypal && providers.paypal.enabled && providers.paypal.clientId;
      if ((stripeOn || paypalOn) && typeof PaymentService !== 'undefined') {
        await PaymentService.syncAllAccounts(state);
        await StorageService.setState(state);
        const progress = BillingEngine.calculateDailyProgress(state);
        await RuleManager.syncRules(state, progress);
      }
    } catch (err) {
      console.warn('[Background] Error al sincronizar pagos:', err);
    }
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      if (!message || typeof message.action !== 'string') {
        sendResponse({ success: false, error: 'Mensaje no válido.' });
        return;
      }

      if (message.action === 'GET_STATUS') {
        const result = await reevaluateShield();
        sendResponse({ success: true, progress: result.progress, onboarded: !!(result.state.reminders && result.state.reminders.onboardingCompleted) });
        return;
      }

      if (message.action === 'SYNC_RULES') {
        const result = await reevaluateShield();
        sendResponse({ success: true, progress: result.progress });
        return;
      }

      if (message.action === 'SYNC_PAYMENTS_NOW') {
        const state = await StorageService.getState();
        const syncRes = await PaymentService.syncAllAccounts(state);
        await StorageService.setState(state);
        const progress = BillingEngine.calculateDailyProgress(state);
        await RuleManager.syncRules(state, progress);
        sendResponse({ success: true, syncRes, progress });
        return;
      }

      if (message.action === 'TRIGGER_EMERGENCY_EXIT') {
        const state = await StorageService.getState();
        const result = activateEmergency(state, {
          minutes: message.durationMinutes,
          reason: message.reason
        });
        if (!result.ok) {
          sendResponse({ success: false, error: result.error });
          return;
        }
        await StorageService.setState(result.state);
        const progress = BillingEngine.calculateDailyProgress(result.state);
        await RuleManager.syncRules(result.state, progress);
        sendResponse({ success: true, progress, expiresAt: result.state.emergencyExit.expiresAt });
        return;
      }

      if (message.action === 'CANCEL_EMERGENCY_EXIT') {
        const state = await StorageService.getState();
        const next = cancelEmergency(state);
        await StorageService.setState(next);
        const progress = BillingEngine.calculateDailyProgress(next);
        await RuleManager.syncRules(next, progress);
        sendResponse({ success: true, progress });
        return;
      }

      sendResponse({ success: false, error: 'Acción desconocida.' });
    } catch (err) {
      console.error('[Background] Error procesando mensaje:', err);
      sendResponse({ success: false, error: 'No se ha podido completar la acción.' });
    }
  })();
  return true;
});
