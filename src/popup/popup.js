/**
 * Popup. Lee el estado local y deja anotar un cobro real o pausar el bloqueo.
 */

let appState = null;
let appProgress = null;
let countdownTimer = null;

document.addEventListener('DOMContentLoaded', async () => {
  await refreshUI();
  setupEventListeners();
  startCountdownTicker();
});

function openDashboard(hash) {
  const path = `src/dashboard/dashboard.html${hash || ''}`;
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL && chrome.tabs) {
    chrome.tabs.create({ url: chrome.runtime.getURL(path) });
    return;
  }
  window.open(`../dashboard/${path.split('/').pop()}`, '_blank');
}

async function refreshUI() {
  appState = await StorageService.getState();
  appProgress = BillingEngine.calculateDailyProgress(appState);
  await RuleManager.syncRules(appState, appProgress);
  renderProgress(appProgress, appState);
  renderStatusBadge(appProgress);
  renderEmergencyBanner(appProgress, appState);
  renderReminders(appState, appProgress.today);
}

function renderReminders(state, todayStr) {
  const setup = document.getElementById('setupBanner');
  const billing = document.getElementById('popupBillingReminder');
  const onboarded = state.reminders && state.reminders.onboardingCompleted;
  setup.classList.toggle('hidden', !!onboarded);
  const showBilling = onboarded && MonetizationService.shouldShowBillingReminder(state, todayStr);
  billing.classList.toggle('hidden', !showBilling);
}

function renderProgress(progress, state) {
  const money = (amount) => BillingEngine.formatCurrency(amount, progress.currency, progress.symbol);
  document.getElementById('currentDateLabel').textContent = `Hoy · ${progress.today}`;
  document.getElementById('currentRevenue').textContent = money(progress.totalDailyRevenue);
  document.getElementById('targetRevenue').textContent = money(progress.target);
  document.getElementById('percentBadge').textContent = `${progress.progressPercent}%`;
  document.getElementById('progressBarFill').style.width = `${progress.progressPercent}%`;
  document.getElementById('progressTrack').setAttribute('aria-valuenow', String(progress.progressPercent));
  document.getElementById('confirmedVal').textContent = money(progress.confirmedTotal);
  document.getElementById('issuedVal').textContent = money(progress.issuedTotal);
  document.getElementById('feeVal').textContent = money(progress.estimatedFee);

  const sub = document.getElementById('progressSubtext');
  const note = document.getElementById('shieldWindowNote');
  const fill = document.getElementById('progressBarFill');
  if (progress.isGoalMet) {
    sub.textContent = 'Meta conseguida. Las webs de ocio están abiertas.';
    fill.style.background = '#00f59b';
  } else if (!progress.isShieldActive) {
    const hour = String((state.shield && state.shield.startHour) || 8).padStart(2, '0');
    sub.textContent = `Aún no es la hora del bloqueo. Empieza a las ${hour}:00.`;
    note.textContent = '';
  } else {
    sub.innerHTML = `Te faltan <strong>${money(progress.remainingToGoal)}</strong> para abrir las webs.`;
    fill.style.background = 'linear-gradient(90deg, #00e5ff 0%, #00f59b 100%)';
  }
  if (progress.otherCurrencyTotal > 0) {
    note.textContent = 'Hay cobros en otra moneda. No cuentan para esta meta.';
  } else if (progress.isShieldActive && !progress.isGoalMet) {
    note.textContent = 'El 3% es solo una referencia. No se cobra solo.';
  } else if (progress.isGoalMet) {
    note.textContent = '';
  }
}

function renderStatusBadge(progress) {
  const badge = document.getElementById('statusBadge');
  const text = document.getElementById('statusText');
  badge.className = 'hud-status-badge';
  if (progress.isEmergencyActive) {
    badge.classList.add('status-override');
    text.textContent = 'En pausa';
  } else if (progress.isGoalMet || !progress.isShieldActive) {
    badge.classList.add('status-unlocked');
    text.textContent = progress.isGoalMet ? 'Meta hecha' : 'Abierto';
  } else {
    badge.classList.add('status-locked');
    text.textContent = 'Bloqueado';
  }
}

function renderEmergencyBanner(progress, state) {
  const banner = document.getElementById('emergencyBanner');
  const countdown = document.getElementById('emergencyCountdown');
  if (progress.isEmergencyActive && state.emergencyExit.expiresAt > Date.now()) {
    banner.classList.remove('hidden');
    const remainingSec = Math.max(0, Math.floor((state.emergencyExit.expiresAt - Date.now()) / 1000));
    const mins = Math.floor(remainingSec / 60);
    const secs = remainingSec % 60;
    countdown.textContent = `${mins}:${secs < 10 ? '0' : ''}${secs} · ${state.emergencyExit.reason || 'Pausa'}`;
  } else {
    banner.classList.add('hidden');
  }
}

function startCountdownTicker() {
  if (countdownTimer) clearInterval(countdownTimer);
  countdownTimer = setInterval(async () => {
    if (appProgress && appProgress.isEmergencyActive) {
      if (Date.now() >= appState.emergencyExit.expiresAt) await refreshUI();
      else renderEmergencyBanner(appProgress, appState);
    }
  }, 1000);
}

function setupEventListeners() {
  document.getElementById('manualIncomeForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const error = document.getElementById('manualError');
    const amount = Number(document.getElementById('inputAmount').value);
    const created = BillingEngine.createManualTransaction({
      amount,
      source: 'manual',
      currency: appState.dailyGoal.currency,
      date: appState.dailyGoal.date,
      description: 'Cobro anotado a mano'
    });
    if (!created.ok) {
      error.textContent = created.error;
      return;
    }
    error.textContent = '';
    created.transaction.potentialDuplicate = BillingEngine.detectDuplicates(created.transaction, appState.transactions);
    appState.transactions.unshift(created.transaction);
    await StorageService.setState(appState);
    document.getElementById('inputAmount').value = '';
    await refreshUI();
  });

  const modal = document.getElementById('emergencyModal');
  document.getElementById('btnEmergencyTrigger').addEventListener('click', () => {
    document.getElementById('emergencyError').textContent = '';
    modal.classList.remove('hidden');
    document.getElementById('emergencyReason').focus();
  });
  document.getElementById('btnCloseModal').addEventListener('click', () => modal.classList.add('hidden'));
  document.getElementById('btnConfirmEmergency').addEventListener('click', async () => {
    const result = activateEmergency(appState, {
      minutes: document.getElementById('emergencyDuration').value,
      reason: document.getElementById('emergencyReason').value
    });
    if (!result.ok) {
      document.getElementById('emergencyError').textContent = result.error;
      return;
    }
    appState = result.state;
    await StorageService.setState(appState);
    modal.classList.add('hidden');
    document.getElementById('emergencyReason').value = '';
    await refreshUI();
  });
  document.getElementById('btnCancelEmergency').addEventListener('click', async () => {
    appState = cancelEmergency(appState);
    await StorageService.setState(appState);
    await refreshUI();
  });

  document.getElementById('btnFinishSetup').addEventListener('click', () => openDashboard('?welcome=1'));
  document.getElementById('btnPopupSetupBilling').addEventListener('click', () => openDashboard('?tab=tab-billing'));
  document.getElementById('btnDismissBillingReminder').addEventListener('click', async () => {
    MonetizationService.dismissReminder(appState, 'billing', appProgress.today);
    await StorageService.setState(appState);
    await refreshUI();
  });
  document.getElementById('btnOpenDashboard').addEventListener('click', () => {
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.openOptionsPage) {
      chrome.runtime.openOptionsPage();
      return;
    }
    openDashboard('');
  });
}
