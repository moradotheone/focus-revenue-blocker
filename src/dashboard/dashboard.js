/**
 * Ajustes de FocusRevenue: meta, cuentas, sitios y pausa.
 */

let appState = null;
let appProgress = null;
let onboardingStep = 1;
let onboardingShown = false;

document.addEventListener('DOMContentLoaded', async () => {
  fillHourSelect();
  setupTabNavigation();
  await refreshDashboard();
  setupEventListeners();
  setupPaymentEventListeners();
  const params = new URLSearchParams(window.location.search);
  const tab = params.get('tab');
  if (tab) {
    const button = document.querySelector(`[data-tab="${tab}"]`);
    if (button) button.click();
  }
});

function fillHourSelect() {
  const select = document.getElementById('shieldStartHour');
  if (!select || select.options.length) return;
  for (let hour = 0; hour < 24; hour += 1) {
    const option = document.createElement('option');
    option.value = String(hour);
    option.textContent = `${String(hour).padStart(2, '0')}:00`;
    select.appendChild(option);
  }
}

function setFeedback(id, message, kind) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = message || '';
  el.className = `connect-feedback${kind ? ` ${kind}` : ''}`;
}

function money(amount, progress) {
  return BillingEngine.formatCurrency(amount, progress.currency, progress.symbol);
}

async function refreshDashboard() {
  appState = await StorageService.getState();
  appProgress = BillingEngine.calculateDailyProgress(appState);
  await RuleManager.syncRules(appState, appProgress);
  renderTopBar(appProgress);
  renderOverview(appState, appProgress);
  renderGateways(appState);
  renderTransactions(appState, appProgress);
  renderSites(appState);
  renderEmergencyHistory(appState);
  renderMonetization(appState, appProgress);
  renderDashboardReminders(appState, appProgress.today);
  checkOnboarding(appState);
}

function renderDashboardReminders(state, todayStr) {
  const billingBanner = document.getElementById('dashBillingReminder');
  const penaltyBanner = document.getElementById('dashPenaltyReminder');
  const showBilling = MonetizationService.shouldShowBillingReminder(state, todayStr);
  const showPenalty = MonetizationService.shouldShowPenaltyReminder(state, todayStr);
  billingBanner.classList.toggle('hidden', !showBilling);
  penaltyBanner.classList.toggle('hidden', !showPenalty);
}

function checkOnboarding(state) {
  if (onboardingShown) return;
  const done = state.reminders && state.reminders.onboardingCompleted;
  const modal = document.getElementById('onboardingModal');
  if (modal && !done) {
    modal.classList.remove('hidden');
    onboardingShown = true;
    renderOnboardingSites();
    showOnboardingStep(1);
    const next = document.getElementById('btnOnboardingNext');
    if (next) next.focus();
  }
}

function showOnboardingStep(step) {
  onboardingStep = step;
  for (let i = 1; i <= 4; i += 1) {
    document.getElementById(`onboarding-step-${i}`).classList.toggle('hidden', i !== step);
  }
  const titles = ['Bienvenido', 'Tu meta de hoy', 'Cuentas de cobro', 'Sitios a bloquear'];
  document.getElementById('onboardingTitle').textContent = titles[step - 1];
  document.getElementById('onboardingStepLabel').textContent = `Paso ${step} de 4`;
  document.getElementById('btnOnboardingBack').classList.toggle('hidden', step === 1);
  document.getElementById('btnOnboardingNext').classList.toggle('hidden', step === 4);
  document.getElementById('btnFinishOnboarding').classList.toggle('hidden', step !== 4);
}

function renderOnboardingSites() {
  const container = document.getElementById('onboardingSites');
  container.innerHTML = '';
  (appState.blockedSites || []).forEach((site, index) => {
    const label = document.createElement('label');
    label.className = 'site-choice';
    label.innerHTML = `<input type="checkbox" class="onboarding-site" data-index="${index}" ${site.enabled ? 'checked' : ''}> ${escapeHtml(site.domain)} <span>(${escapeHtml(site.category || '')})</span>`;
    container.appendChild(label);
  });
}

function setupTabNavigation() {
  const navItems = document.querySelectorAll('.nav-btn');
  navItems.forEach((item) => {
    item.addEventListener('click', () => {
      navItems.forEach((i) => i.classList.remove('active'));
      document.querySelectorAll('.console-tab').forEach((pane) => pane.classList.remove('active'));
      item.classList.add('active');
      const tabId = item.getAttribute('data-tab');
      const target = document.getElementById(tabId);
      if (target) target.classList.add('active');
      const titles = {
        'tab-overview': ['Hoy', 'Tu día'],
        'tab-billing': ['Cuentas', 'Cuentas y cobros'],
        'tab-sites': ['Sitios', 'Sitios bloqueados'],
        'tab-emergency': ['Pausa', 'Pausa de emergencia'],
        'tab-monetization': ['Referencia', 'Referencia del 3%']
      };
      if (titles[tabId]) {
        document.getElementById('deckSectionTag').textContent = titles[tabId][0];
        document.getElementById('pageTitle').textContent = titles[tabId][1];
      }
    });
  });
}

function renderTopBar(progress) {
  const indicator = document.getElementById('topStatusIndicator');
  const text = document.getElementById('topStatusText');
  indicator.className = 'hud-status';
  if (progress.isEmergencyActive) {
    indicator.classList.add('override');
    text.textContent = `Pausa (${progress.emergencyMinutesLeft} min)`;
  } else if (progress.isGoalMet) {
    indicator.classList.add('unlocked');
    text.textContent = 'Meta hecha';
  } else if (!progress.isShieldActive) {
    indicator.classList.add('unlocked');
    text.textContent = 'Aún no empieza';
  } else {
    text.textContent = 'Bloqueado';
  }
}

function renderOverview(state, progress) {
  document.getElementById('targetAmountInput').value = state.dailyGoal.targetAmount;
  document.getElementById('currencySelect').value = state.dailyGoal.currency;
  document.getElementById('cardTotalRevenue').textContent = money(progress.totalDailyRevenue, progress);
  document.getElementById('cardProgressPercent').textContent = progress.isGoalMet
    ? 'Meta conseguida'
    : `${progress.progressPercent}% de la meta`;
  document.getElementById('cardConfirmedRevenue').textContent = money(progress.confirmedTotal, progress);
  document.getElementById('cardIssuedRevenue').textContent = money(progress.issuedTotal, progress);
  document.getElementById('cardFeeEstimated').textContent = money(progress.estimatedFee, progress);
  const fill = document.getElementById('overviewProgressFill');
  const remaining = document.getElementById('overviewRemainingText');
  fill.style.width = `${progress.progressPercent}%`;
  if (progress.isGoalMet) {
    fill.style.background = '#00f59b';
    remaining.textContent = 'Objetivo cumplido. El bloqueo está abierto.';
  } else {
    fill.style.background = 'linear-gradient(90deg, #00e5ff 0%, #00f59b 100%)';
    remaining.textContent = `Te faltan ${money(progress.remainingToGoal, progress)}`;
  }
  const chips = document.getElementById('overviewDomainsChips');
  chips.innerHTML = '';
  const enabled = (state.blockedSites || []).filter((site) => site.enabled);
  if (!enabled.length) {
    chips.innerHTML = '<span class="card-explainer">No hay sitios bloqueados.</span>';
  } else {
    enabled.forEach((site) => {
      const chip = document.createElement('span');
      chip.className = 'vector-chip';
      chip.textContent = site.domain;
      chips.appendChild(chip);
    });
  }
}

function renderGateways(state) {
  const accounts = (state.paymentProviders && state.paymentProviders.stripeAccounts) || [];
  const list = document.getElementById('stripeAccountsList');
  const badge = document.getElementById('stripeStatusBadge');
  list.innerHTML = '';
  const active = accounts.filter((account) => account.enabled && account.apiKey);
  badge.textContent = active.length ? `${active.length} conectada${active.length === 1 ? '' : 's'}` : 'Sin cuentas';
  badge.className = active.length ? 'gateway-status connected' : 'gateway-status';
  if (!accounts.length) {
    list.innerHTML = '<p class="card-explainer">Ninguna cuenta de Stripe conectada.</p>';
  }
  accounts.forEach((account) => {
    const row = document.createElement('div');
    row.className = 'account-row';
    const mode = account.mode === 'mock' ? ' · simulada' : (account.mode === 'live' ? ' · producción' : '');
    const today = account.lastTodayAmount == null ? '' : ` · hoy ${Number(account.lastTodayAmount).toFixed(2)}`;
    const error = account.lastError ? `<span style="color:#ff3355">${escapeHtml(account.lastError)}</span>` : '';
    row.innerHTML = `
      <div>
        <strong>${escapeHtml(account.label || 'Stripe')}</strong>
        <span>${account.enabled ? 'Conectada' : 'Pausada'}${mode}${today}</span>
        ${error}
      </div>
      <button type="button" class="btn-hud-ghost btn-sm btn-disconnect-stripe" data-id="${escapeHtml(account.id)}">Desconectar</button>
    `;
    list.appendChild(row);
  });
  list.querySelectorAll('.btn-disconnect-stripe').forEach((button) => {
    button.addEventListener('click', async () => {
      PaymentService.disconnectStripeAccount(appState, button.getAttribute('data-id'));
      await StorageService.setState(appState);
      setFeedback('stripeConnectFeedback', 'Cuenta desconectada. Sus cobros de hoy ya no cuentan.', 'ok');
      await refreshDashboard();
    });
  });

  const paypal = (state.paymentProviders && state.paymentProviders.paypal) || {};
  const paypalBadge = document.getElementById('paypalStatusBadge');
  const paypalId = document.getElementById('paypalClientIdInput');
  const paypalSecret = document.getElementById('paypalClientSecretInput');
  const sandbox = document.getElementById('paypalSandboxToggle');
  if (document.activeElement !== paypalId) paypalId.value = paypal.clientId || '';
  paypalSecret.value = '';
  paypalSecret.placeholder = paypal.clientSecret ? 'Secreto guardado. Escríbelo solo para cambiarlo.' : 'Client Secret';
  sandbox.checked = paypal.isSandbox !== false;
  const connected = !!(paypal.enabled && paypal.clientId && paypal.clientSecret);
  paypalBadge.textContent = connected ? (paypal.isSandbox === false ? 'Conectado · live' : 'Conectado · sandbox') : 'Desconectado';
  paypalBadge.className = connected ? 'gateway-status connected' : 'gateway-status';
  const sync = document.getElementById('paypalLastSyncText');
  if (paypal.lastError) sync.textContent = paypal.lastError;
  else if (paypal.lastTodayAmount != null) sync.textContent = `Hoy: ${Number(paypal.lastTodayAmount).toFixed(2)}`;
  else sync.textContent = paypal.lastSync ? `Última lectura ${new Date(paypal.lastSync).toLocaleTimeString('es-ES')}` : '';
}

function renderTransactions(state, progress) {
  const tbody = document.getElementById('txTableBody');
  tbody.innerHTML = '';
  document.getElementById('duplicateAlertBanner').classList.toggle('hidden', progress.flaggedDuplicatesCount === 0);
  const issued = document.getElementById('includeIssuedToggle');
  if (issued && document.activeElement !== issued) {
    issued.checked = !!(state.settings && state.settings.includeIssuedInvoices);
  }
  const rows = state.transactions || [];
  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding: 24px; color: #93a4b8;">Todavía no hay cobros. Conecta una cuenta o anota uno.</td></tr>';
    return;
  }
  const labels = { stripe: 'Stripe', paypal: 'PayPal', invoice_issued: 'Factura', manual: 'Manual' };
  rows.forEach((tx, index) => {
    const tr = document.createElement('tr');
    const when = tx.timestamp
      ? new Date(tx.timestamp).toLocaleString('es-ES', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
      : tx.date;
    const dup = tx.potentialDuplicate ? ' · posible duplicado' : '';
    const sim = tx.simulated ? ' · simulado' : '';
    tr.innerHTML = `
      <td>${escapeHtml(when)}</td>
      <td>${escapeHtml(labels[tx.source] || tx.source || '')}</td>
      <td>${escapeHtml(tx.description || '')}${escapeHtml(dup)}${escapeHtml(sim)}</td>
      <td><strong>${BillingEngine.formatCurrency(tx.amount, tx.currency || progress.currency)}</strong></td>
      <td>${tx.isConfirmed ? 'Cobrado' : 'Pendiente'}</td>
      <td><button class="btn-del-icon btn-delete-tx" data-index="${index}" type="button" aria-label="Eliminar cobro">✕</button></td>
    `;
    tbody.appendChild(tr);
  });
  tbody.querySelectorAll('.btn-delete-tx').forEach((button) => {
    button.addEventListener('click', async () => {
      appState.transactions.splice(Number(button.getAttribute('data-index')), 1);
      await StorageService.setState(appState);
      await refreshDashboard();
    });
  });
}

function renderSites(state) {
  const container = document.getElementById('sitesPresetsList');
  container.innerHTML = '';
  const hour = document.getElementById('shieldStartHour');
  if (hour) hour.value = String((state.shield && state.shield.startHour) || 0);
  (state.blockedSites || []).forEach((site, index) => {
    const item = document.createElement('div');
    item.className = 'vector-item';
    item.innerHTML = `
      <div class="vector-info">
        <strong>${escapeHtml(site.domain)}</strong>
        <span>${escapeHtml(site.category || 'Personalizado')}</span>
      </div>
      <div style="display:flex; align-items:center; gap: 8px;">
        <label class="hud-switch-row">
          <input type="checkbox" class="site-toggle" data-index="${index}" ${site.enabled ? 'checked' : ''} aria-label="Bloquear ${escapeHtml(site.domain)}">
          <span class="hud-slider"></span>
        </label>
        ${site.category === 'Personalizado' ? `<button class="btn-del-icon btn-del-domain" data-index="${index}" type="button" aria-label="Quitar sitio">✕</button>` : ''}
      </div>
    `;
    container.appendChild(item);
  });
  container.querySelectorAll('.site-toggle').forEach((toggle) => {
    toggle.addEventListener('change', async (event) => {
      const index = Number(event.target.getAttribute('data-index'));
      const site = appState.blockedSites[index];
      if (event.target.checked) {
        const allowed = await ensureSitePermission(site.domain);
        if (!allowed) {
          event.target.checked = false;
          window.alert(`Chrome no ha dado permiso para bloquear ${site.domain}.`);
          return;
        }
      }
      site.enabled = event.target.checked;
      await StorageService.setState(appState);
      await refreshDashboard();
    });
  });
  container.querySelectorAll('.btn-del-domain').forEach((button) => {
    button.addEventListener('click', async () => {
      appState.blockedSites.splice(Number(button.getAttribute('data-index')), 1);
      await StorageService.setState(appState);
      await refreshDashboard();
    });
  });
}

function renderEmergencyHistory(state) {
  const tbody = document.getElementById('emergencyTableBody');
  const history = (state.emergencyExit && state.emergencyExit.history) || [];
  if (!history.length) {
    tbody.innerHTML = '<tr><td colspan="3" style="text-align:center; padding: 20px; color:#93a4b8;">Todavía no has usado la pausa.</td></tr>';
    return;
  }
  tbody.innerHTML = '';
  history.forEach((item) => {
    const tr = document.createElement('tr');
    const when = new Date(item.timestamp).toLocaleString('es-ES', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    tr.innerHTML = `<td>${escapeHtml(when)}</td><td>${item.durationMinutes} min</td><td>${escapeHtml(item.reason || '')}</td>`;
    tbody.appendChild(tr);
  });
}

function renderMonetization(state, progress) {
  const mon = state.monetization || {};
  const linkInput = document.getElementById('merchantPaymentLinkInput');
  if (linkInput && document.activeElement !== linkInput) linkInput.value = mon.merchantPaymentLink || '';
  const modeSelect = document.getElementById('monetizationModeSelect');
  if (modeSelect) modeSelect.value = mon.activeMode || 'success_fee';
  const cycleSelect = document.getElementById('monetizationCycleSelect');
  const cycle = mon.billingCycle || 'daily';
  if (cycleSelect) cycleSelect.value = cycle;
  const dates = MonetizationService.getCycleDates(cycle);
  const cycleDisplay = document.getElementById('cycleDatesDisplay');
  if (cycleDisplay) cycleDisplay.value = `${dates.startDate} → ${dates.endDate}`;
  const cycleRev = MonetizationService.calculateCycleRevenue(state.transactions || [], cycle);
  const cycleFee = MonetizationService.calculateSuccessFee(cycleRev, mon.feePercentage || 3);
  const revEl = document.getElementById('monetizationCycleRev');
  const feeEl = document.getElementById('monetizationCycleFee');
  if (revEl) revEl.textContent = money(cycleRev, progress);
  if (feeEl) feeEl.textContent = money(cycleFee, progress);
  const showFee = mon.activeMode !== 'proactive_penalty';
  const showPenalty = mon.activeMode !== 'success_fee';
  const cardSuccess = document.getElementById('cardSuccessFee');
  const cardPenalty = document.getElementById('cardPenalty');
  if (cardSuccess) cardSuccess.style.display = showFee ? 'block' : 'none';
  if (cardPenalty) cardPenalty.style.display = showPenalty ? 'block' : 'none';
  const penaltyToggle = document.getElementById('penaltyToggle');
  const penaltyDetails = document.getElementById('penaltyDetails');
  if (penaltyToggle) penaltyToggle.checked = !!mon.penaltyEnabled;
  if (penaltyDetails) penaltyDetails.classList.toggle('hidden', !(penaltyToggle && penaltyToggle.checked));
  const preset = document.getElementById('penaltyPresetSelect');
  const customField = document.getElementById('penaltyCustomField');
  const customInput = document.getElementById('penaltyAmountInput');
  const amount = Number(mon.penaltyAmount) || 9.99;
  if (preset) {
    const known = ['9.99', '49.99', '15'];
    if (known.includes(String(amount))) {
      preset.value = String(amount);
      if (customField) customField.style.display = 'none';
    } else {
      preset.value = 'custom';
      if (customField) customField.style.display = 'block';
    }
  }
  if (customInput && document.activeElement !== customInput) customInput.value = amount;
  const missed = document.getElementById('missedDaysCount');
  if (missed) missed.textContent = String((mon.missedDaysLedger || []).length);
  const pendingEl = document.getElementById('pendingSettlementAmount');
  const pending = (Number(mon.pendingSettlement) || 0) + (showFee ? cycleFee : 0);
  if (pendingEl) pendingEl.textContent = money(pending, progress);
  const pay = document.getElementById('btnOpenStripeCheckout');
  if (pay) {
    pay.disabled = !mon.merchantPaymentLink;
    pay.title = mon.merchantPaymentLink ? 'Abre el Payment Link guardado en este navegador' : 'Primero guarda un Payment Link';
  }
  const tbody = document.getElementById('settlementTableBody');
  const history = mon.settlementHistory || [];
  if (!history.length) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding: 20px; color:#93a4b8;">No hay pagos registrados.</td></tr>';
    return;
  }
  tbody.innerHTML = '';
  history.forEach((item) => {
    const tr = document.createElement('tr');
    const when = new Date(item.timestamp).toLocaleString('es-ES', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    tr.innerHTML = `
      <td>${escapeHtml(when)}</td>
      <td>${escapeHtml(item.type || '')}</td>
      <td>${escapeHtml(item.cycle || '')}</td>
      <td>${BillingEngine.formatCurrency(item.amount, item.currency || 'EUR')}</td>
      <td>${escapeHtml(item.stripeReference || '')}</td>
      <td>Anotado</td>
    `;
    tbody.appendChild(tr);
  });
}

async function connectStripeAccount(label, apiKey) {
  const probe = await PaymentService.probeStripeAccount(apiKey, appState);
  if (!probe.success) return probe;
  if (!appState.paymentProviders.stripeAccounts) appState.paymentProviders.stripeAccounts = [];
  const id = `acc_${Date.now().toString(36)}`;
  appState.paymentProviders.stripeAccounts.push({
    id,
    label: (label || 'Stripe').trim().slice(0, 40) || 'Stripe',
    apiKey: apiKey.trim(),
    enabled: true,
    lastSync: new Date().toISOString(),
    lastError: null,
    lastTodayAmount: probe.todayTotal,
    mode: probe.mode
  });
  await PaymentService.syncAllAccounts(appState);
  await StorageService.setState(appState);
  return probe;
}

function setupPaymentEventListeners() {
  document.getElementById('addStripeAccountForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const key = document.getElementById('stripeAccountKey').value.trim();
    const label = document.getElementById('stripeAccountLabel').value;
    setFeedback('stripeConnectFeedback', 'Comprobando…', '');
    const probe = await connectStripeAccount(label, key);
    if (!probe.success) {
      setFeedback('stripeConnectFeedback', probe.error, 'err');
      return;
    }
    document.getElementById('stripeAccountKey').value = '';
    document.getElementById('stripeAccountLabel').value = '';
    const simulated = probe.mock ? ' Datos simulados: no se ha llamado a Stripe.' : '';
    const warning = probe.warning ? ` ${probe.warning}` : '';
    setFeedback('stripeConnectFeedback', `Conectada. Hoy en esta cuenta: ${BillingEngine.formatCurrency(probe.todayTotal, appState.dailyGoal.currency)}.${simulated}${warning}`, probe.mock || probe.warning ? 'warn' : 'ok');
    await refreshDashboard();
  });

  document.getElementById('btnTestPaypal').addEventListener('click', async () => {
    const id = document.getElementById('paypalClientIdInput').value.trim();
    const typedSecret = document.getElementById('paypalClientSecretInput').value.trim();
    const secret = typedSecret || (appState.paymentProviders.paypal && appState.paymentProviders.paypal.clientSecret) || '';
    const sandbox = document.getElementById('paypalSandboxToggle').checked;
    if (!id || !secret) {
      setFeedback('paypalConnectFeedback', 'Escribe el Client ID y el Client Secret.', 'err');
      return;
    }
    setFeedback('paypalConnectFeedback', 'Comprobando…', '');
    const test = await PaymentService.testPayPalConnection(id, secret, sandbox);
    if (!test.success) {
      setFeedback('paypalConnectFeedback', test.error, 'err');
      return;
    }
    appState.paymentProviders.paypal.clientId = id;
    appState.paymentProviders.paypal.clientSecret = secret;
    appState.paymentProviders.paypal.isSandbox = sandbox;
    appState.paymentProviders.paypal.enabled = true;
    const revenue = await PaymentService.fetchPayPalDailyRevenue(id, secret, sandbox, appState.dailyGoal.date, appState.dailyGoal.currency);
    if (!revenue.success) {
      appState.paymentProviders.paypal.lastError = revenue.error;
      await StorageService.setState(appState);
      setFeedback('paypalConnectFeedback', `La conexión responde, pero no se han podido leer los cobros: ${revenue.error}`, 'err');
      await refreshDashboard();
      return;
    }
    await PaymentService.syncAllAccounts(appState);
    await StorageService.setState(appState);
    const simulated = test.mock ? ' Datos simulados: no se ha llamado a PayPal.' : '';
    const warning = test.warning ? ` ${test.warning}` : '';
    setFeedback('paypalConnectFeedback', `Conectado. Hoy: ${BillingEngine.formatCurrency(revenue.todayTotal, appState.dailyGoal.currency)}.${simulated}${warning}`, test.mock || test.warning ? 'warn' : 'ok');
    await refreshDashboard();
  });

  document.getElementById('btnDisconnectPaypal').addEventListener('click', async () => {
    PaymentService.disconnectPayPal(appState);
    await StorageService.setState(appState);
    setFeedback('paypalConnectFeedback', 'PayPal desconectado. Sus cobros de hoy ya no cuentan.', 'ok');
    await refreshDashboard();
  });

  document.getElementById('paypalSandboxToggle').addEventListener('change', async (event) => {
    if (!appState.paymentProviders.paypal) return;
    appState.paymentProviders.paypal.isSandbox = event.target.checked;
    await StorageService.setState(appState);
  });

  const sync = async (button) => {
    const original = button.textContent;
    button.textContent = 'Leyendo…';
    try {
      const result = await PaymentService.syncAllAccounts(appState);
      await StorageService.setState(appState);
      await refreshDashboard();
      window.alert(result.log.join('\n'));
    } catch (err) {
      window.alert('No se ha podido leer las cuentas.');
    }
    button.textContent = original;
  };
  document.getElementById('btnSyncAllGateways').addEventListener('click', (event) => sync(event.currentTarget));
  document.getElementById('btnTopSyncPayments').addEventListener('click', (event) => sync(event.currentTarget));
}

function originsFor(domain) {
  return [`*://${domain}/*`, `*://*.${domain}/*`];
}

async function ensureSitePermission(domain) {
  const clean = sanitizeDomain(domain);
  if (!clean || typeof chrome === 'undefined' || !chrome.permissions) return true;
  const origins = originsFor(clean);
  try {
    if (await chrome.permissions.contains({ origins })) return true;
    return await chrome.permissions.request({ origins });
  } catch (err) {
    return false;
  }
}

async function ensureSitesPermission(domains) {
  if (typeof chrome === 'undefined' || !chrome.permissions) return true;
  const origins = domains.map(sanitizeDomain).filter(Boolean).flatMap(originsFor);
  if (!origins.length) return true;
  try {
    if (await chrome.permissions.contains({ origins })) return true;
    return await chrome.permissions.request({ origins });
  } catch (err) {
    return false;
  }
}

function setupEventListeners() {
  document.getElementById('goalSettingForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const target = Number(document.getElementById('targetAmountInput').value);
    if (!Number.isFinite(target) || target <= 0) return;
    const currency = document.getElementById('currencySelect').value;
    appState.dailyGoal.targetAmount = target;
    appState.dailyGoal.currency = currency;
    appState.dailyGoal.symbol = BillingEngine.symbolFor(currency);
    await StorageService.setState(appState);
    await refreshDashboard();
  });

  document.getElementById('btnSimStripe').addEventListener('click', () => simulateAndAdd('stripe', 85));
  document.getElementById('btnSimPaypal').addEventListener('click', () => simulateAndAdd('paypal', 50));
  document.getElementById('btnSimInvoice').addEventListener('click', () => simulateAndAdd('invoice_issued', 150));

  document.getElementById('includeIssuedToggle').addEventListener('change', async (event) => {
    if (!appState.settings) appState.settings = {};
    appState.settings.includeIssuedInvoices = event.target.checked;
    await StorageService.setState(appState);
    await refreshDashboard();
  });

  document.getElementById('addTxForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const created = BillingEngine.createManualTransaction({
      amount: document.getElementById('txAmount').value,
      source: document.getElementById('txType').value,
      description: document.getElementById('txDescription').value,
      currency: appState.dailyGoal.currency,
      date: appState.dailyGoal.date
    });
    if (!created.ok) {
      window.alert(created.error);
      return;
    }
    created.transaction.potentialDuplicate = BillingEngine.detectDuplicates(created.transaction, appState.transactions);
    appState.transactions.unshift(created.transaction);
    await StorageService.setState(appState);
    document.getElementById('txAmount').value = '';
    document.getElementById('txDescription').value = '';
    await refreshDashboard();
  });

  document.getElementById('btnClearAllTxs').addEventListener('click', async () => {
    if (!window.confirm('¿Borrar todos los cobros guardados en este navegador?')) return;
    appState.transactions = [];
    await StorageService.setState(appState);
    await refreshDashboard();
  });

  document.getElementById('addCustomDomainForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const domain = sanitizeDomain(document.getElementById('customDomainInput').value);
    if (!domain) {
      window.alert('Escribe un dominio como ejemplo.com, sin https ni rutas.');
      return;
    }
    if (!appState.blockedSites.some((site) => site.domain === domain)) {
      const allowed = await ensureSitePermission(domain);
      if (!allowed) {
        window.alert(`Sin permiso de Chrome no se puede bloquear ${domain}.`);
        return;
      }
      appState.blockedSites.push({ domain, enabled: true, category: 'Personalizado' });
      await StorageService.setState(appState);
      document.getElementById('customDomainInput').value = '';
      await refreshDashboard();
    }
  });

  document.getElementById('shieldStartHour').addEventListener('change', async (event) => {
    if (!appState.shield) appState.shield = { startHour: 8, endHour: 24 };
    appState.shield.startHour = Number(event.target.value);
    await StorageService.setState(appState);
    await refreshDashboard();
  });

  document.getElementById('btnTabTriggerEmergency').addEventListener('click', async () => {
    const result = activateEmergency(appState, {
      minutes: document.getElementById('tabEmergencyMinutes').value,
      reason: document.getElementById('tabEmergencyReason').value
    });
    if (!result.ok) {
      window.alert(result.error);
      return;
    }
    appState = result.state;
    await StorageService.setState(appState);
    document.getElementById('tabEmergencyReason').value = '';
    await refreshDashboard();
  });

  const modeSelect = document.getElementById('monetizationModeSelect');
  if (modeSelect) {
    modeSelect.addEventListener('change', async (event) => {
      appState.monetization.activeMode = event.target.value;
      await StorageService.setState(appState);
      await refreshDashboard();
    });
  }
  const cycleSelect = document.getElementById('monetizationCycleSelect');
  if (cycleSelect) {
    cycleSelect.addEventListener('change', async (event) => {
      appState.monetization.billingCycle = event.target.value;
      await StorageService.setState(appState);
      await refreshDashboard();
    });
  }
  const penaltyToggle = document.getElementById('penaltyToggle');
  if (penaltyToggle) {
    penaltyToggle.addEventListener('change', async (event) => {
      appState.monetization.penaltyEnabled = event.target.checked;
      appState.monetization.penaltyAccepted = event.target.checked;
      if (event.target.checked && !appState.monetization.commitmentStartDate) {
        appState.monetization.commitmentStartDate = new Date().toISOString();
      }
      await StorageService.setState(appState);
      await refreshDashboard();
    });
  }
  const presetSelect = document.getElementById('penaltyPresetSelect');
  if (presetSelect) {
    presetSelect.addEventListener('change', async (event) => {
      if (event.target.value === 'custom') {
        document.getElementById('penaltyCustomField').style.display = 'block';
        return;
      }
      document.getElementById('penaltyCustomField').style.display = 'none';
      appState.monetization.penaltyAmount = Number(event.target.value);
      await StorageService.setState(appState);
      await refreshDashboard();
    });
  }
  const customInput = document.getElementById('penaltyAmountInput');
  if (customInput) {
    customInput.addEventListener('change', async (event) => {
      appState.monetization.penaltyAmount = Number(event.target.value) || 9.99;
      await StorageService.setState(appState);
      await refreshDashboard();
    });
  }

  document.getElementById('merchantLinkForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const value = document.getElementById('merchantPaymentLinkInput').value.trim();
    if (value && !value.startsWith('https://')) {
      setFeedback('merchantLinkFeedback', 'El enlace tiene que empezar por https://', 'err');
      return;
    }
    appState.monetization.merchantPaymentLink = value;
    await StorageService.setState(appState);
    setFeedback('merchantLinkFeedback', value ? 'Enlace guardado solo en este navegador.' : 'Enlace borrado.', 'ok');
    await refreshDashboard();
  });

  document.getElementById('btnOpenStripeCheckout').addEventListener('click', () => {
    const url = MonetizationService.buildCheckoutUrl(appState.monetization.merchantPaymentLink || '', {
      clientReferenceId: `usr_${Date.now()}`
    });
    if (!url) {
      setFeedback('merchantLinkFeedback', 'No hay un Payment Link válido guardado.', 'err');
      return;
    }
    window.open(url, '_blank', 'noopener');
  });

  document.getElementById('recordSettlementForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const amount = Number(document.getElementById('settleAmountInput').value);
    const ref = document.getElementById('settleRefInput').value.trim();
    if (!Number.isFinite(amount) || amount <= 0 || !ref) return;
    MonetizationService.applySettlement(appState, {
      amount,
      stripeReference: ref,
      type: appState.monetization.activeMode === 'proactive_penalty' ? 'penalty' : 'success_fee',
      cycle: appState.monetization.billingCycle || 'daily'
    });
    await StorageService.setState(appState);
    document.getElementById('settleAmountInput').value = '';
    document.getElementById('settleRefInput').value = '';
    await refreshDashboard();
  });

  document.getElementById('btnDashSetupBilling').addEventListener('click', () => {
    const tab = document.querySelector('[data-tab="tab-billing"]');
    if (tab) tab.click();
  });
  document.getElementById('btnDashDismissBilling').addEventListener('click', async () => {
    MonetizationService.dismissReminder(appState, 'billing', appProgress.today);
    await StorageService.setState(appState);
    await refreshDashboard();
  });
  document.getElementById('btnDashQuickDaily').addEventListener('click', async () => {
    MonetizationService.setCommitment(appState, 'daily', 9.99);
    await StorageService.setState(appState);
    await refreshDashboard();
  });
  document.getElementById('btnDashQuickWeekly').addEventListener('click', async () => {
    MonetizationService.setCommitment(appState, 'weekly', 49.99);
    await StorageService.setState(appState);
    await refreshDashboard();
  });
  document.getElementById('btnDashDismissPenalty').addEventListener('click', async () => {
    MonetizationService.dismissReminder(appState, 'penalty', appProgress.today);
    await StorageService.setState(appState);
    await refreshDashboard();
  });

  document.querySelectorAll('#onboardingGoalChips .btn-chip-goal').forEach((button) => {
    button.addEventListener('click', () => {
      document.querySelectorAll('#onboardingGoalChips .btn-chip-goal').forEach((item) => item.classList.remove('active'));
      button.classList.add('active');
      document.getElementById('onboardingGoalAmount').value = button.getAttribute('data-goal');
    });
  });

  document.getElementById('btnOnboardingBack').addEventListener('click', () => {
    showOnboardingStep(Math.max(1, onboardingStep - 1));
  });

  document.getElementById('btnOnboardingNext').addEventListener('click', async () => {
    if (onboardingStep === 2) {
      const goal = Number(document.getElementById('onboardingGoalAmount').value);
      if (!Number.isFinite(goal) || goal <= 0) return;
      appState.dailyGoal.targetAmount = goal;
      appState.dailyGoal.currency = 'EUR';
      appState.dailyGoal.symbol = '€';
      await StorageService.setState(appState);
    }
    if (onboardingStep === 3) {
      const ready = await connectOnboardingAccounts();
      if (!ready) return;
    }
    showOnboardingStep(onboardingStep + 1);
  });

  document.getElementById('btnOnboardingTestStripe').addEventListener('click', () => testOnboardingStripe());
  document.getElementById('btnOnboardingTestPaypal').addEventListener('click', () => testOnboardingPaypal());

  document.getElementById('btnFinishOnboarding').addEventListener('click', async () => {
    const goal = Number(document.getElementById('onboardingGoalAmount').value);
    if (Number.isFinite(goal) && goal > 0) appState.dailyGoal.targetAmount = goal;
    document.querySelectorAll('.onboarding-site').forEach((box) => {
      const index = Number(box.getAttribute('data-index'));
      if (appState.blockedSites[index]) appState.blockedSites[index].enabled = box.checked;
    });
    const domains = appState.blockedSites.filter((site) => site.enabled).map((site) => site.domain);
    const allowed = await ensureSitesPermission(domains);
    if (!allowed) {
      window.alert('Sin permiso de Chrome el bloqueo no puede aplicarse. Puedes concederlo al activar cada sitio.');
    }
    if (!appState.reminders) appState.reminders = {};
    appState.reminders.onboardingCompleted = true;
    await StorageService.setState(appState);
    document.getElementById('onboardingModal').classList.add('hidden');
    await refreshDashboard();
  });
}

async function testOnboardingStripe() {
  const key = document.getElementById('onboardingStripeKey').value.trim();
  if (!key) {
    setFeedback('onboardingStripeFeedback', 'Pega una Restricted Key o deja el campo vacío para saltarlo.', 'warn');
    return false;
  }
  setFeedback('onboardingStripeFeedback', 'Comprobando…', '');
  const probe = await connectStripeAccount(document.getElementById('onboardingStripeLabel').value, key);
  if (!probe.success) {
    setFeedback('onboardingStripeFeedback', probe.error, 'err');
    return false;
  }
  document.getElementById('onboardingStripeKey').value = '';
  const simulated = probe.mock ? ' Simulado, sin llamar a Stripe.' : '';
  setFeedback('onboardingStripeFeedback', `Conectada. Hoy: ${BillingEngine.formatCurrency(probe.todayTotal, 'EUR')}.${simulated}`, probe.mock ? 'warn' : 'ok');
  return true;
}

async function testOnboardingPaypal() {
  const id = document.getElementById('onboardingPaypalId').value.trim();
  const secret = document.getElementById('onboardingPaypalSecret').value.trim();
  if (!id && !secret) {
    setFeedback('onboardingPaypalFeedback', 'PayPal queda sin conectar.', 'ok');
    return true;
  }
  if (!id || !secret) {
    setFeedback('onboardingPaypalFeedback', 'Hacen falta el Client ID y el secreto, o deja los dos vacíos.', 'err');
    return false;
  }
  setFeedback('onboardingPaypalFeedback', 'Comprobando…', '');
  const test = await PaymentService.testPayPalConnection(id, secret, true);
  if (!test.success) {
    setFeedback('onboardingPaypalFeedback', test.error, 'err');
    return false;
  }
  appState.paymentProviders.paypal.clientId = id;
  appState.paymentProviders.paypal.clientSecret = secret;
  appState.paymentProviders.paypal.isSandbox = true;
  appState.paymentProviders.paypal.enabled = true;
  await PaymentService.syncAllAccounts(appState);
  await StorageService.setState(appState);
  const simulated = test.mock ? ' Simulado, sin llamar a PayPal.' : '';
  setFeedback('onboardingPaypalFeedback', `Conectado.${simulated}`, test.mock ? 'warn' : 'ok');
  document.getElementById('onboardingPaypalSecret').value = '';
  return true;
}

async function connectOnboardingAccounts() {
  const stripeKey = document.getElementById('onboardingStripeKey').value.trim();
  if (stripeKey) {
    const ok = await testOnboardingStripe();
    if (!ok) return false;
  }
  const paypalId = document.getElementById('onboardingPaypalId').value.trim();
  const paypalSecret = document.getElementById('onboardingPaypalSecret').value.trim();
  const saved = appState.paymentProviders && appState.paymentProviders.paypal;
  if (paypalId && !paypalSecret && saved && saved.enabled && saved.clientId === paypalId && saved.clientSecret) {
    return true;
  }
  if (paypalId || paypalSecret) {
    const ok = await testOnboardingPaypal();
    if (!ok) return false;
  }
  return true;
}

async function simulateAndAdd(type, amount) {
  const tx = BillingEngine.generateMockTransaction(type, amount);
  tx.currency = appState.dailyGoal.currency;
  tx.date = appState.dailyGoal.date;
  tx.potentialDuplicate = BillingEngine.detectDuplicates(tx, appState.transactions);
  appState.transactions.unshift(tx);
  await StorageService.setState(appState);
  await refreshDashboard();
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
