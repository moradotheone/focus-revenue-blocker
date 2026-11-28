const assert = require('assert');
const { MonetizationService, JORGE_STRIPE_CONFIG } = require('../src/lib/monetization.js');

console.log('Running monetization tests...\n');

assert.strictEqual(JORGE_STRIPE_CONFIG.publishableKey, '');
assert.strictEqual(JORGE_STRIPE_CONFIG.paymentLinkUrl, '');
assert.strictEqual(MonetizationService.calculateSuccessFee(1500, 3), 45);
assert.strictEqual(MonetizationService.calculateSuccessFee(0, 3), 0);
console.log('✓ El 3% se calcula y no hay clave de cobro en el código.');

const daily = MonetizationService.getCycleDates('daily', new Date(2026, 10, 23));
assert.strictEqual(daily.startDate, '2026-11-23');
assert.strictEqual(daily.endDate, '2026-11-23');
const weekly = MonetizationService.getCycleDates('weekly', new Date(2026, 10, 23));
assert.strictEqual(weekly.startDate, '2026-11-23');
assert.strictEqual(weekly.endDate, '2026-11-29');
const monthly = MonetizationService.getCycleDates('monthly', new Date(2026, 10, 23));
assert.strictEqual(monthly.startDate, '2026-11-01');
assert.strictEqual(monthly.endDate, '2026-11-30');
console.log('✓ Los ciclos diario, semanal y mensual cierran en las fechas esperadas.');

const txs = [
  { amount: 100, date: '2026-11-23', isConfirmed: true },
  { amount: 50, date: '2026-11-24', isConfirmed: true },
  { amount: 200, date: '2026-11-10', isConfirmed: true },
  { amount: 300, date: '2026-10-15', isConfirmed: true }
];
assert.strictEqual(MonetizationService.calculateCycleRevenue(txs, 'daily', new Date(2026, 10, 23)), 100);
assert.strictEqual(MonetizationService.calculateCycleRevenue(txs, 'weekly', new Date(2026, 10, 23)), 150);
assert.strictEqual(MonetizationService.calculateCycleRevenue(txs, 'monthly', new Date(2026, 10, 23)), 350);
console.log('✓ Los ingresos del ciclo no se mezclan con otros meses.');

const checkout = MonetizationService.buildCheckoutUrl('https://buy.stripe.com/test_example', {
  clientReferenceId: 'usr_freelance_99',
  prefilledEmail: 'dev@test.com'
});
assert.ok(checkout.includes('buy.stripe.com/test_example'));
assert.ok(checkout.includes('client_reference_id=usr_freelance_99'));
assert.ok(checkout.includes('prefilled_email=dev%40test.com'));
assert.strictEqual(MonetizationService.buildCheckoutUrl('', {}), '');
assert.strictEqual(MonetizationService.buildCheckoutUrl('http://buy.stripe.com/test_example', {}), '');
console.log('✓ El enlace de pago solo sale si es https y está configurado.');

const commitment = { penaltyEnabled: true, penaltyAccepted: true, penaltyAmount: 9.99 };
assert.strictEqual(MonetizationService.evaluatePenalty(commitment, 200, 250, false).isPenalized, false);
assert.strictEqual(MonetizationService.evaluatePenalty(commitment, 200, 50, true).isPenalized, false);
const missed = MonetizationService.evaluatePenalty(commitment, 200, 50, false);
assert.strictEqual(missed.isPenalized, true);
assert.strictEqual(missed.penaltyAmount, 9.99);
console.log('✓ La penalización respeta la meta y la pausa.');

const dailyState = { monetization: {} };
MonetizationService.setCommitment(dailyState, 'daily');
assert.strictEqual(dailyState.monetization.penaltyAmount, 9.99);
const weeklyState = { monetization: {} };
MonetizationService.setCommitment(weeklyState, 'weekly');
assert.strictEqual(weeklyState.monetization.penaltyAmount, 49.99);
console.log('✓ El compromiso voluntario guarda 9,99 € al día o 49,99 € a la semana.');

const quiet = {
  paymentProviders: { stripeAccounts: [], paypal: { enabled: false } },
  monetization: { penaltyEnabled: false, commitmentPrompts: false },
  reminders: {}
};
assert.strictEqual(MonetizationService.shouldShowBillingReminder(quiet, '2026-11-23'), true);
assert.strictEqual(MonetizationService.shouldShowPenaltyReminder(quiet, '2026-11-23'), false);
quiet.monetization.commitmentPrompts = true;
assert.strictEqual(MonetizationService.shouldShowPenaltyReminder(quiet, '2026-11-23'), true);
MonetizationService.dismissReminder(quiet, 'billing', '2026-11-23');
assert.strictEqual(MonetizationService.shouldShowBillingReminder(quiet, '2026-11-23'), false);
assert.strictEqual(MonetizationService.shouldShowBillingReminder(quiet, '2026-11-24'), true);
console.log('✓ El aviso de cuentas se puede ocultar hoy. La penalización no se insiste si el usuario no la pidió.');

const connected = {
  paymentProviders: {
    stripeAccounts: [{ enabled: true, apiKey: 'rk_test_mock_ok' }],
    paypal: { enabled: false }
  },
  reminders: {}
};
assert.strictEqual(MonetizationService.shouldShowBillingReminder(connected, '2026-11-23'), false);
console.log('✓ Con una cuenta Stripe activa desaparece el aviso de conexión.');

const settlement = { monetization: { pendingSettlement: 49.99, settlementHistory: [], billingCycle: 'weekly' } };
MonetizationService.applySettlement(settlement, { id: 'settle_test_1', amount: 49.99, stripeReference: 'cs_test_441' });
assert.strictEqual(settlement.monetization.pendingSettlement, 0);
assert.strictEqual(settlement.monetization.settlementHistory[0].stripeReference, 'cs_test_441');
console.log('✓ Anotar un pago reduce lo pendiente.');

console.log('\nMonetization tests passed.');
