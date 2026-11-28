const assert = require('assert');
const { RuleManager } = require('../src/lib/rules.js');
const { sanitizeDomain } = require('../src/lib/shield.js');
const { BillingEngine } = require('../src/lib/billing.js');

console.log('Running rules tests...\n');

assert.strictEqual(sanitizeDomain('https://YouTube.com/watch?v=1'), 'youtube.com');
assert.strictEqual(sanitizeDomain('*.X.com'), 'x.com');
assert.strictEqual(sanitizeDomain('javascript:alert(1)'), null);
assert.strictEqual(sanitizeDomain('no es un dominio'), null);
assert.strictEqual(sanitizeDomain(''), null);
console.log('✓ Solo pasan hostnames limpios.');

const state = {
  blockedSites: [
    { domain: 'youtube.com', enabled: true },
    { domain: 'https://reddit.com/r/all', enabled: true },
    { domain: 'linkedin.com', enabled: false },
    { domain: 'no vale', enabled: true },
    { domain: 'youtube.com', enabled: true }
  ]
};
const locked = { isUnlocked: false };
const rules = RuleManager.buildBlockingRules(state, locked);
assert.strictEqual(rules.length, 2);
assert.deepStrictEqual(rules.map((rule) => rule.id), [100, 101]);
assert.deepStrictEqual(rules[0].condition.requestDomains, ['youtube.com']);
assert.deepStrictEqual(rules[0].condition.resourceTypes, ['main_frame']);
assert.ok(rules[0].action.redirect.extensionPath.includes('blocked=youtube.com'));
assert.deepStrictEqual(rules[1].condition.requestDomains, ['reddit.com']);
console.log('✓ Hay una regla por dominio activo, sin duplicados ni dominios rotos.');

assert.deepStrictEqual(RuleManager.buildBlockingRules(state, { isUnlocked: true }), []);
console.log('✓ Con la meta hecha no queda ninguna regla.');

const progress = BillingEngine.calculateDailyProgress({
  dailyGoal: { targetAmount: 50, currency: 'EUR', symbol: '€', date: '2026-11-28' },
  transactions: [{ id: '1', date: '2026-11-28', amount: 50, currency: 'EUR', isConfirmed: true, source: 'manual' }],
  shield: { startHour: 8, endHour: 24 },
  settings: {},
  emergencyExit: { isActive: false, expiresAt: 0 },
  blockedSites: state.blockedSites
}, new Date(2026, 10, 28, 11, 0, 0));
assert.strictEqual(progress.isGoalMet, true);
assert.deepStrictEqual(RuleManager.buildBlockingRules({ blockedSites: state.blockedSites }, progress), []);
console.log('✓ El progreso que cumple la meta produce cero reglas de bloqueo.');

console.log('\nRules tests passed.');
