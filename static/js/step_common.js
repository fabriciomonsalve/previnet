const SESSION_KEY = 'previnet_session_v1';
const OUTBOX_KEY = 'previnet_outbox_v1';

function pvSetText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function pvSetStatus(text) {
  pvSetText('status', text);
}

function pvLoadSession() {
  const raw = localStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function pvSessionValid(session) {
  if (!session || !session.expires_at || !session.user) return false;
  const exp = Date.parse(session.expires_at);
  return Number.isFinite(exp) && Date.now() < exp;
}

function pvOutboxLoad() {
  const raw = localStorage.getItem(OUTBOX_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function pvOutboxSave(items) {
  localStorage.setItem(OUTBOX_KEY, JSON.stringify(items));
}

function pvOutboxEnqueue(action) {
  const items = pvOutboxLoad();
  items.push({
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
    created_at: new Date().toISOString(),
    ...action,
  });
  pvOutboxSave(items);
}

function pvLocalJornadaKey(userId) {
  return `previnet_jornada_local_${userId}_v1`;
}

function pvLoadLocalJornada(userId) {
  const raw = localStorage.getItem(pvLocalJornadaKey(userId));
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function pvSaveLocalJornada(userId, jornada) {
  localStorage.setItem(pvLocalJornadaKey(userId), JSON.stringify(jornada));
}

async function pvApiFetchJson(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = data && data.error ? data.error : 'Error de servidor';
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return data;
}

async function pvLoadCurrentJornadaOnline(userId) {
  return pvApiFetchJson('/api/jornada/actual', {
    method: 'GET',
    headers: {
      'X-Previnet-UserId': String(userId),
    },
  });
}

async function pvAvanzarOnline(userId, expectedPasoActual) {
  return pvApiFetchJson('/api/jornada/avanzar', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Previnet-UserId': String(userId),
    },
    body: JSON.stringify({
      trabajador_id: userId,
      expected_paso_actual: expectedPasoActual,
    }),
  });
}

async function pvSyncOutbox(userId) {
  if (!navigator.onLine) return;

  const items = pvOutboxLoad();
  if (items.length === 0) return;

  const remaining = [];
  for (const item of items) {
    try {
      if (item.type === 'jornada_iniciar') {
        await pvApiFetchJson('/api/jornada/iniciar', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Previnet-UserId': String(userId),
          },
          body: JSON.stringify({ trabajador_id: userId }),
        });
      }

      if (item.type === 'jornada_avanzar') {
        await pvAvanzarOnline(userId, item.expected_paso_actual || '');
      }
    } catch {
      remaining.push(item);
    }
  }

  pvOutboxSave(remaining);
}

function pvRedirectByPaso(paso) {
  const routes = {
    REGISTRO: '/app/trabajador/firma-identidad',
    FIRMA_IDENTIDAD: '/app/trabajador/firma-identidad',
    FIRMA_IRL: '/app/trabajador/firma-irl',
    FIT_FOR_WORK: '/app/trabajador/fit-for-work',
    CHARLA: '/app/trabajador/charla',
    ART: '/app/trabajador/art',
    TERMINADO: '/app/trabajador/terminado',
  };

  const route = routes[paso];
  if (route) {
    window.location.href = route;
    return;
  }

  window.location.href = '/app/trabajador/jornada';
}
