/**
 * Reglas declarativeNetRequest. La parte pura no necesita Chrome.
 */

function rulesShield() {
  if (typeof sanitizeDomain === 'function') return { sanitizeDomain };
  if (typeof require === 'function') return require('./shield.js');
  return { sanitizeDomain: (value) => value };
}

const RuleManager = {
  buildBlockingRules(state, progress) {
    if (!progress || progress.isUnlocked) return [];
    const { sanitizeDomain } = rulesShield();
    const sites = (state.blockedSites || []).filter((site) => site && site.enabled);
    const rules = [];
    const seen = new Set();
    sites.forEach((site) => {
      const domain = sanitizeDomain(site.domain);
      if (!domain || seen.has(domain)) return;
      seen.add(domain);
      rules.push({
        id: 100 + rules.length,
        priority: 1,
        action: {
          type: 'redirect',
          redirect: {
            extensionPath: `/src/blocked/blocked.html?blocked=${encodeURIComponent(domain)}`
          }
        },
        condition: {
          requestDomains: [domain],
          resourceTypes: ['main_frame']
        }
      });
    });
    return rules;
  },

  async syncRules(state, progress) {
    const addRules = this.buildBlockingRules(state, progress);
    if (typeof chrome === 'undefined' || !chrome.declarativeNetRequest) {
      return { ok: false, reason: 'no-chrome', rules: addRules };
    }
    try {
      const existingRules = await chrome.declarativeNetRequest.getDynamicRules();
      const existingRuleIds = existingRules.map((rule) => rule.id);
      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: existingRuleIds,
        addRules
      });
      return { ok: true, rules: addRules };
    } catch (err) {
      console.error('[RuleManager] No se pudieron actualizar las reglas:', err);
      return { ok: false, reason: err && err.message ? err.message : 'error', rules: addRules };
    }
  }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { RuleManager };
}
