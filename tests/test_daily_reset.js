const assert = require('assert');
const { applyDailyReset } = require('../src/lib/storage.js');
const { BillingEngine } = require('../src/lib/billing.js');

console.log('Running daily reset tests...\n');

function missedDay() {
  return {
    dailyGoal: { targetAmount: 200, currency: 'EUR', symbol: '€', date: '2026-11-27' },
    transactions: [
      { id: 'old', date: '2026-11-27', amount: 10, currency: 'EUR', isConfirmed: true, source: 'manual' }
    ],
    shield: { startHour: 8, endHour: 24 },
    settings: { includeIssuedInvoices: false },
    emergencyExit: { isActive: false, expiresAt: 0, reason: '', durationMinutes: 0, history: [], usedDates: [] },
    paymentProviders: { stripeAccounts: [], paypal: { enabled: false, clientId: '', clientSecret: '', isSandbox: true } },
    monetization: {
      penaltyEnabled: true,
      penaltyAccepted: true,
      penaltyAmount: 9.99,
      pendingSettlement: 0,
      missedDaysLedger: [],
      settlementHistory: [],
      feePercentage: 3,
      activeMode: 'success_fee',
      billingCycle: 'daily',
      commitmentPrompts: false,
      merchantPaymentLink: '',
      merchantStripePublishableKey: ''
    },
    reminders: { onboardingCompleted: true }
  };
}

const now = Date.parse('2026-11-28T09:00:00');
const first = applyDailyReset(missedDay(), '2026-11-28', now);
assert.strictEqual(first.changed, true);
assert.strictEqual(first.state.dailyGoal.date, '2026-11-28');
assert.strictEqual(first.state.monetization.missedDaysLedger.length, 1);
assert.strictEqual(first.state.monetization.pendingSettlement, 9.99);
assert.strictEqual(first.state.emergencyExit.isActive, false);

const progress = BillingEngine.calculateDailyProgress(first.state, new Date(2026, 10, 28, 10, 0, 0));
assert.strictEqual(progress.totalDailyRevenue, 0, 'El dinero de ayer no cuenta hoy');

const second = applyDailyReset(first.state, '2026-11-28', now + 1000);
assert.strictEqual(second.state.monetization.missedDaysLedger.length, 1);
console.log('✓ El cambio de día deja ayer fuera de la meta y anota la penalización una sola vez.');

const exempt = missedDay();
exempt.emergencyExit.usedDates = ['2026-11-27'];
const exempted = applyDailyReset(exempt, '2026-11-28', now);
assert.strictEqual(exempted.state.monetization.missedDaysLedger.length, 0);
console.log('✓ Si ese día hubo una pausa justificada, no hay penalización.');

const stillOpen = missedDay();
stillOpen.emergencyExit.isActive = true;
stillOpen.emergencyExit.expiresAt = now + 10 * 60 * 1000;
stillOpen.emergencyExit.usedDates = ['2026-11-27'];
const carried = applyDailyReset(stillOpen, '2026-11-28', now);
assert.strictEqual(carried.state.emergencyExit.isActive, true);
assert.strictEqual(carried.state.monetization.missedDaysLedger.length, 0);
console.log('✓ Una pausa que todavía no caduca sigue activa después de medianoche.');

const expired = missedDay();
expired.emergencyExit.isActive = true;
expired.emergencyExit.expiresAt = now - 1000;
expired.dailyGoal.date = '2026-11-28';
expired.monetization.penaltyEnabled = false;
const closed = applyDailyReset(expired, '2026-11-28', now);
assert.strictEqual(closed.state.emergencyExit.isActive, false);
assert.strictEqual(closed.state.emergencyExit.expiresAt, 0);
console.log('✓ Una pausa caducada se cierra al reevaluar.');

const legacy = {
  dailyGoal: { date: '2026-11-28', targetAmount: 100, currency: 'EUR' },
  transactions: [],
  paymentProviders: {
    stripe: { apiKey: 'rk_test_legacykey', enabled: true, lastSync: null, lastError: null }
  }
};
const migrated = applyDailyReset(legacy, '2026-11-28', now);
assert.strictEqual(migrated.state.paymentProviders.stripeAccounts.length, 1);
assert.strictEqual(migrated.state.paymentProviders.stripeAccounts[0].apiKey, 'rk_test_legacykey');
assert.strictEqual(migrated.state.paymentProviders.stripe.apiKey, '');
const again = applyDailyReset(migrated.state, '2026-11-28', now);
assert.strictEqual(again.state.paymentProviders.stripeAccounts.length, 1);
console.log('✓ Una clave Stripe antigua pasa a la lista de cuentas una sola vez.');

console.log('\nDaily reset tests passed.');
