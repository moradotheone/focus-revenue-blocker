/**
 * Reglas puras del escudo: dominios, ventana horaria y anulación.
 * Sin acceso a red ni a chrome.*.
 */

function localDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Acepta solo un hostname. Rechaza URLs, rutas, espacios y comodines sueltos.
 */
function sanitizeDomain(input) {
  if (input == null) return null;
  let domain = String(input).trim().toLowerCase();
  domain = domain.replace(/^https?:\/\//, '');
  domain = domain.split('/')[0].split('?')[0].split('#')[0];
  domain = domain.replace(/:\d+$/, '');
  domain = domain.replace(/^\*\./, '');
  domain = domain.replace(/\.$/, '');
  if (!domain || domain.length > 253) return null;
  if (domain === 'localhost') return domain;
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(domain)) {
    return null;
  }
  return domain;
}

function isShieldWindowActive(state, now = new Date()) {
  const shield = (state && state.shield) || { startHour: 8, endHour: 24 };
  const start = Number(shield.startHour);
  const end = Number(shield.endHour);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return true;
  const hour = now.getHours();
  if (end === 24 || end === 0) return hour >= start;
  if (start === end) return true;
  if (start < end) return hour >= start && hour < end;
  return hour >= start || hour < end;
}

function activateEmergency(state, options = {}) {
  const minutes = Number(options.minutes);
  const allowed = [5, 10, 20];
  if (!allowed.includes(minutes)) {
    return { ok: false, error: 'Elige 5, 10 o 20 minutos.' };
  }
  const reason = String(options.reason || '').trim();
  if (reason.length < 3) {
    return { ok: false, error: 'Escribe un motivo de al menos 3 caracteres.' };
  }
  if (reason.length > 160) {
    return { ok: false, error: 'El motivo es demasiado largo (máximo 160 caracteres).' };
  }

  const now = options.now instanceof Date ? options.now : new Date();
  const next = JSON.parse(JSON.stringify(state || {}));
  if (!next.emergencyExit) {
    next.emergencyExit = { isActive: false, expiresAt: 0, reason: '', durationMinutes: 0, history: [], usedDates: [] };
  }
  if (!Array.isArray(next.emergencyExit.history)) next.emergencyExit.history = [];
  if (!Array.isArray(next.emergencyExit.usedDates)) next.emergencyExit.usedDates = [];

  const today = localDateString(now);
  next.emergencyExit.isActive = true;
  next.emergencyExit.durationMinutes = minutes;
  next.emergencyExit.expiresAt = now.getTime() + minutes * 60 * 1000;
  next.emergencyExit.reason = reason;
  next.emergencyExit.history.unshift({
    timestamp: now.toISOString(),
    durationMinutes: minutes,
    reason
  });
  if (next.emergencyExit.history.length > 100) {
    next.emergencyExit.history = next.emergencyExit.history.slice(0, 100);
  }
  if (!next.emergencyExit.usedDates.includes(today)) {
    next.emergencyExit.usedDates.push(today);
  }
  return { ok: true, state: next };
}

function cancelEmergency(state) {
  const next = JSON.parse(JSON.stringify(state || {}));
  if (!next.emergencyExit) {
    next.emergencyExit = { isActive: false, expiresAt: 0, reason: '', durationMinutes: 0, history: [], usedDates: [] };
  }
  next.emergencyExit.isActive = false;
  next.emergencyExit.expiresAt = 0;
  return next;
}

const Shield = {
  localDateString,
  sanitizeDomain,
  isShieldWindowActive,
  activateEmergency,
  cancelEmergency
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = Shield;
}
