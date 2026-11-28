const assert = require('assert');
const { BillingEngine } = require('../src/lib/billing.js');
const { activateEmergency } = require('../src/lib/shield.js');

console.log('Running billing tests...\n');

function baseState(extra = {}) {
  return {
    dailyGoal: { targetAmount: 200, currency: 'EUR', symbol: '€', date: '2026-11-28' },
    transactions: [],
    shield: { startHour: 8, endHour: 24 },
    settings: { includeIssuedInvoices: false },
    emergencyExit: { isActive: false, expiresAt: 0, usedDates: [], history: [] },
    monetization: { feePercentage: 3 },
    ...extra
  };
}

const duringShield = new Date(2026, 10, 28, 10, 0, 0);

const state = baseState({
  transactions: [
    { id: 'tx_1', date: '2026-11-28', source: 'stripe', amount: 50, currency: 'EUR', isConfirmed: true },
    { id: 'tx_2', date: '2026-11-28', source: 'invoice_issued', amount: 100, currency: 'EUR', isConfirmed: false }
  ]
});

const progress = BillingEngine.calculateDailyProgress(state, duringShield);
assert.strictEqual(progress.confirmedTotal, 50);
assert.strictEqual(progress.issuedTotal, 100);
assert.strictEqual(progress.totalDailyRevenue, 50, 'Las facturas sin cobrar no abren el bloqueo');
assert.strictEqual(progress.remainingToGoal, 150);
assert.strictEqual(progress.progressPercent, 25);
assert.strictEqual(progress.isGoalMet, false);
assert.strictEqual(progress.isUnlocked, false);
assert.strictEqual(progress.estimatedFee, 1.5);
console.log('✓ Cobros confirmados cuentan; las facturas emitidas no, por defecto.');

state.settings.includeIssuedInvoices = true;
const withInvoices = BillingEngine.calculateDailyProgress(state, duringShield);
assert.strictEqual(withInvoices.totalDailyRevenue, 150);
assert.strictEqual(withInvoices.estimatedFee, 4.5);
console.log('✓ Si el usuario lo activa, las facturas emitidas sí cuentan.');

state.settings.includeIssuedInvoices = false;
state.transactions.push({ id: 'tx_3', date: '2026-11-28', source: 'paypal', amount: 160, currency: 'EUR', isConfirmed: true });
const met = BillingEngine.calculateDailyProgress(state, duringShield);
assert.strictEqual(met.totalDailyRevenue, 210);
assert.strictEqual(met.isGoalMet, true);
assert.strictEqual(met.isUnlocked, true);
console.log('✓ Al llegar a la meta el bloqueo se abre.');

state.transactions.push({ id: 'tx_usd', date: '2026-11-28', source: 'stripe', amount: 500, currency: 'USD', isConfirmed: true });
const mixed = BillingEngine.calculateDailyProgress(state, duringShield);
assert.strictEqual(mixed.totalDailyRevenue, 210);
assert.strictEqual(mixed.otherCurrencyTotal, 500);
console.log('✓ Un cobro en otra moneda no se suma a la meta.');

const locked = baseState();
const morning = new Date(2026, 10, 28, 7, 15, 0);
const beforeHours = BillingEngine.calculateDailyProgress(locked, morning);
assert.strictEqual(beforeHours.isShieldActive, false);
assert.strictEqual(beforeHours.isUnlocked, true);
const atNine = BillingEngine.calculateDailyProgress(locked, duringShield);
assert.strictEqual(atNine.isShieldActive, true);
assert.strictEqual(atNine.isUnlocked, false);
console.log('✓ Antes de las 08:00 el escudo no bloquea.');

const emergency = activateEmergency(baseState(), {
  minutes: 10,
  reason: 'Llamada con un cliente',
  now: duringShield
});
assert.strictEqual(emergency.ok, true);
const emergencyProgress = BillingEngine.calculateDailyProgress(emergency.state, duringShield);
assert.strictEqual(emergencyProgress.isGoalMet, false);
assert.strictEqual(emergencyProgress.isEmergencyActive, true);
assert.strictEqual(emergencyProgress.isUnlocked, true);
assert.ok(emergency.state.emergencyExit.usedDates.includes('2026-11-28'));
console.log('✓ La pausa abre el bloqueo y recuerda el día.');

assert.strictEqual(activateEmergency(baseState(), { minutes: 10, reason: 'no' }).ok, false);
assert.strictEqual(activateEmergency(baseState(), { minutes: 15, reason: 'motivo válido' }).ok, false);
console.log('✓ La pausa exige un motivo y una duración de 5, 10 o 20 minutos.');

const duplicate = BillingEngine.detectDuplicates(
  { id: '2', date: '2026-11-28', amount: 150, currency: 'EUR', isConfirmed: false, source: 'invoice_issued' },
  [{ id: '1', date: '2026-11-28', amount: 150, currency: 'EUR', isConfirmed: true, source: 'stripe' }]
);
assert.strictEqual(duplicate, true);
const sameConfirmed = BillingEngine.detectDuplicates(
  { id: '2', date: '2026-11-28', amount: 150, currency: 'EUR', isConfirmed: true, source: 'paypal' },
  [{ id: '1', date: '2026-11-28', amount: 150, currency: 'EUR', isConfirmed: true, source: 'stripe' }]
);
assert.strictEqual(sameConfirmed, false);
console.log('✓ El aviso de duplicado compara factura contra cobro, no dos cobros iguales.');

assert.strictEqual(BillingEngine.formatCurrency(1250.5, 'EUR'), '1.250,50 €');
assert.strictEqual(BillingEngine.formatCurrency(40, 'USD'), '40,00 $');
console.log('✓ El formato de importes es estable.');

const manual = BillingEngine.createManualTransaction({ amount: 0, source: 'manual' });
assert.strictEqual(manual.ok, false);
const good = BillingEngine.createManualTransaction({
  amount: 25.5,
  source: 'manual',
  currency: 'EUR',
  date: '2026-11-28',
  now: duringShield
});
assert.strictEqual(good.ok, true);
assert.strictEqual(good.transaction.date, '2026-11-28');
assert.strictEqual(good.transaction.isConfirmed, true);
assert.strictEqual(good.transaction.simulated, false);
console.log('✓ Un cobro manual válido queda confirmado y fechado en local.');

console.log('\nBilling tests passed.');
