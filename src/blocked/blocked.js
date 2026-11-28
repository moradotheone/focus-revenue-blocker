/**
 * Página que sustituye al sitio bloqueado. Muestra cuánto falta y deja salir.
 */

let appState = null;
let appProgress = null;
let targetDomain = '';

const QUOTES = [
  'Primero el cobro. El scroll sigue ahí cuando cierres el día.',
  'Esto no es un castigo. Es el recordatorio de a qué hora entra el dinero.',
  'Una propuesta o una llamada acercan más la meta que otro vídeo.',
  'Cuando llegue el pago, esta página desaparece sola.',
  'Si de verdad es urgente, usa la pausa. Si no, vuelve al trabajo que cobra.'
];

document.addEventListener('DOMContentLoaded', async () => {
  parseTargetDomain();
  document.getElementById('quoteText').textContent = QUOTES[Math.floor(Math.random() * QUOTES.length)];
  await refreshData();
  setupEventListeners();
});

function parseTargetDomain() {
  const params = new URLSearchParams(window.location.search);
  targetDomain = sanitizeDomain(params.get('blocked') || '') || '';
  document.getElementById('blockedDomainTag').textContent = targetDomain
    ? targetDomain
    : 'Sitio bloqueado';
}

async function refreshData() {
  appState = await StorageService.getState();
  appProgress = BillingEngine.calculateDailyProgress(appState);
  if (appProgress.isUnlocked) {
    showUnlockedState();
    return;
  }
  renderProgress(appProgress);
}

function renderProgress(progress) {
  const money = (amount) => BillingEngine.formatCurrency(amount, progress.currency, progress.symbol);
  document.getElementById('currentRevText').textContent = money(progress.totalDailyRevenue);
  document.getElementById('targetRevText').textContent = money(progress.target);
  document.getElementById('progressPercentText').textContent = `${progress.progressPercent}%`;
  document.getElementById('meterFill').style.width = `${progress.progressPercent}%`;
  document.getElementById('meterTrack').setAttribute('aria-valuenow', String(progress.progressPercent));
  document.getElementById('remainingCallout').innerHTML = `Te faltan <strong>${money(progress.remainingToGoal)}</strong> para abrir ${targetDomain || 'esta web'}.`;
  document.getElementById('blockedHeadline').textContent = 'Esto puede esperar';
  document.getElementById('blockedLead').textContent = 'La web se abre sola cuando el dinero de hoy llega a tu meta. Si es urgente, puedes pausar el bloqueo.';
}

function showUnlockedState() {
  renderProgress(appProgress);
  document.getElementById('meterFill').style.width = `${Math.max(appProgress.progressPercent, appProgress.isGoalMet ? 100 : 0)}%`;
  document.getElementById('quickLogCard').classList.add('hidden');
  const quote = document.querySelector('.tactical-quote');
  if (quote) quote.classList.add('hidden');
  document.getElementById('successBox').classList.remove('hidden');
  const title = document.getElementById('successTitle');
  const copy = document.getElementById('successCopy');
  const headline = document.getElementById('blockedHeadline');
  const lead = document.getElementById('blockedLead');
  const callout = document.getElementById('remainingCallout');
  if (appProgress.isGoalMet) {
    headline.textContent = 'Puedes entrar';
    lead.textContent = 'Hoy ya has llegado a la meta. Esta web ya no está bloqueada.';
    callout.textContent = 'Meta conseguida.';
    title.textContent = 'Meta conseguida';
    copy.textContent = 'Hoy ya has llegado. Puedes entrar.';
  } else if (appProgress.isEmergencyActive) {
    headline.textContent = 'Pausa activa';
    lead.textContent = 'El bloqueo vuelve cuando termine el tiempo.';
    callout.textContent = 'Pausa de emergencia.';
    title.textContent = 'Pausa activa';
    copy.textContent = 'El bloqueo vuelve cuando termine el tiempo.';
  } else {
    headline.textContent = 'Todavía no toca bloquear';
    lead.textContent = 'El escudo aún no ha empezado hoy.';
    callout.textContent = 'El bloqueo empieza más tarde.';
    title.textContent = 'Todavía no toca bloquear';
    copy.textContent = 'El escudo aún no ha empezado hoy.';
  }
  const button = document.getElementById('btnContinueToSite');
  if (!targetDomain) {
    button.classList.add('hidden');
    return;
  }
  button.textContent = `Continuar a ${targetDomain}`;
  button.onclick = async () => {
    await RuleManager.syncRules(appState, appProgress);
    window.location.href = `https://${targetDomain}`;
  };
}

function setupEventListeners() {
  document.getElementById('inlineIncomeForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const created = BillingEngine.createManualTransaction({
      amount: document.getElementById('inlineAmount').value,
      source: 'manual',
      currency: appState.dailyGoal.currency,
      date: appState.dailyGoal.date,
      description: 'Cobro anotado desde la página de bloqueo'
    });
    if (!created.ok) {
      document.getElementById('inlineError').textContent = created.error;
      return;
    }
    document.getElementById('inlineError').textContent = '';
    created.transaction.potentialDuplicate = BillingEngine.detectDuplicates(created.transaction, appState.transactions);
    appState.transactions.unshift(created.transaction);
    await StorageService.setState(appState);
    document.getElementById('inlineAmount').value = '';
    appProgress = BillingEngine.calculateDailyProgress(appState);
    await RuleManager.syncRules(appState, appProgress);
    if (appProgress.isGoalMet) showUnlockedState();
    else renderProgress(appProgress);
  });

  const modal = document.getElementById('emergencyModal');
  document.getElementById('btnEmergencyTrigger').addEventListener('click', () => {
    document.getElementById('emergencyError').textContent = '';
    modal.classList.remove('hidden');
    document.getElementById('emergencyReason').focus();
  });
  document.getElementById('btnCancelModal').addEventListener('click', () => modal.classList.add('hidden'));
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
    appProgress = BillingEngine.calculateDailyProgress(appState);
    await RuleManager.syncRules(appState, appProgress);
    modal.classList.add('hidden');
    if (targetDomain) window.location.href = `https://${targetDomain}`;
    else showUnlockedState();
  });
}
