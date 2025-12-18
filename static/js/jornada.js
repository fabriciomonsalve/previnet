const SESSION_KEY = 'previnet_session_v1';
const OUTBOX_KEY = 'previnet_outbox_v1';

const NEXT_MODULE_URL = '/app/trabajador/firma-identidad';

const STEP_ROUTES = {
  REGISTRO: '/app/trabajador/firma-identidad',
  FIRMA_IDENTIDAD: '/app/trabajador/firma-identidad',
  FIRMA_IRL: '/app/trabajador/firma-irl',
  FIT_FOR_WORK: '/app/trabajador/fit-for-work',
  CHARLA: '/app/trabajador/charla',
  ART: '/app/trabajador/art',
  TERMINADO: '/app/trabajador/terminado',
};

function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function setStatus(text) {
  setText('status', text);
}

function loadSession() {
  const raw = localStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function sessionValid(session) {
  if (!session || !session.expires_at || !session.user) return false;
  const exp = Date.parse(session.expires_at);
  return Number.isFinite(exp) && Date.now() < exp;
}

function outboxLoad() {
  const raw = localStorage.getItem(OUTBOX_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function outboxSave(items) {
  localStorage.setItem(OUTBOX_KEY, JSON.stringify(items));
}

function outboxEnqueue(action) {
  const items = outboxLoad();
  items.push({
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
    created_at: new Date().toISOString(),
    ...action,
  });
  outboxSave(items);
}

async function apiFetchJson(url, options) {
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

async function syncOutbox(userId) {
  if (!navigator.onLine) return;

  const items = outboxLoad();
  if (items.length === 0) return;

  setStatus('Sincronizando…');

  const remaining = [];
  for (const item of items) {
    try {
      if (item.type === 'jornada_iniciar') {
        await apiFetchJson('/api/jornada/iniciar', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Previnet-UserId': String(userId),
          },
          body: JSON.stringify({ trabajador_id: userId }),
        });
      }

      if (item.type === 'jornada_avanzar') {
        await apiFetchJson('/api/jornada/avanzar', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Previnet-UserId': String(userId),
          },
          body: JSON.stringify({
            trabajador_id: userId,
            expected_paso_actual: item.expected_paso_actual || '',
          }),
        });
      }
    } catch {
      remaining.push(item);
    }
  }

  outboxSave(remaining);

  if (remaining.length === 0) {
    setStatus('Sincronización completa.');
  } else {
    setStatus('Sincronización pendiente.');
  }
}

function localJornadaKey(userId) {
  return `previnet_jornada_local_${userId}_v1`;
}

function loadLocalJornada(userId) {
  const raw = localStorage.getItem(localJornadaKey(userId));
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function saveLocalJornada(userId, jornada) {
  localStorage.setItem(localJornadaKey(userId), JSON.stringify(jornada));
}

function render(session, jornada) {
  setText('trabajadorNombre', session.user.nombre);
  setText('fechaHora', new Date().toLocaleString());

  const btn = document.getElementById('btnIniciar');

  if (!jornada) {
    setText('estadoJornada', 'Sin jornada');
    setText('pasoActual', '—');
    btn.disabled = false;
    btn.textContent = 'Iniciar jornada';
    return;
  }

  setText('estadoJornada', jornada.estado_jornada);
  setText('pasoActual', jornada.paso_actual);

  if (jornada.estado_jornada === 'ABIERTA') {
    btn.disabled = false;
    btn.textContent = 'Continuar';
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Jornada cerrada';
}

function redirectByStep(pasoActual) {
  const route = STEP_ROUTES[pasoActual];
  if (route) {
    window.location.href = route;
    return;
  }
  window.location.href = '/app/trabajador/jornada';
}

async function loadCurrentJornadaOnline(userId) {
  return apiFetchJson('/api/jornada/actual', {
    method: 'GET',
    headers: {
      'X-Previnet-UserId': String(userId),
    },
  });
}

async function iniciarJornadaOnline(userId) {
  return apiFetchJson('/api/jornada/iniciar', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Previnet-UserId': String(userId),
    },
    body: JSON.stringify({ trabajador_id: userId }),
  });
}

function isSameDayLocal(dateIso, otherIso) {
  const a = new Date(dateIso);
  const b = new Date(otherIso);
  return a.toDateString() === b.toDateString();
}

async function main() {
  const session = loadSession();
  if (!sessionValid(session)) {
    window.location.href = '/';
    return;
  }

  const userId = session.user.id;

  const logout = document.getElementById('logout');
  logout.addEventListener('click', () => {
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem('previnet_offline_cred_v1');
    window.location.href = '/';
  });

  window.addEventListener('online', async () => {
    await syncOutbox(userId);
    await refresh();
  });

  const btn = document.getElementById('btnIniciar');
  btn.addEventListener('click', async () => {
    btn.disabled = true;

    try {
      const localBefore = loadLocalJornada(userId);
      if (localBefore && localBefore.estado_jornada === 'ABIERTA') {
        // Si ya hay jornada abierta, esta pantalla solo encarrila el flujo.
        redirectByStep(localBefore.paso_actual);
        return;
      }

      if (!navigator.onLine) {
        const existingLocal = loadLocalJornada(userId);
        if (existingLocal && existingLocal.estado_jornada === 'ABIERTA' && isSameDayLocal(existingLocal.inicio_jornada, new Date().toISOString())) {
          setStatus('Ya tienes una jornada iniciada');
          render(session, existingLocal);
          redirectByStep(existingLocal.paso_actual);
          return;
        }

        const localJornada = {
          id: null,
          trabajador_id: userId,
          fecha: new Date().toISOString().slice(0, 10),
          estado_jornada: 'ABIERTA',
          paso_actual: 'REGISTRO',
          inicio_jornada: new Date().toISOString(),
          termino_jornada: null,
          offline: true,
        };

        saveLocalJornada(userId, localJornada);
        outboxEnqueue({ type: 'jornada_iniciar' });

        setStatus('Jornada iniciada (offline). Se sincronizará al volver internet.');
        render(session, localJornada);

        // Paso siguiente
        redirectByStep(localJornada.paso_actual);
        return;
      }

      const result = await iniciarJornadaOnline(userId);

      if (result && result.jornada) {
        saveLocalJornada(userId, { ...result.jornada, offline: false });
      }

      setStatus(result.message || 'Jornada iniciada correctamente');
      await refresh();

      const after = loadLocalJornada(userId);
      if (after && after.estado_jornada === 'ABIERTA') {
        redirectByStep(after.paso_actual);
      } else {
        window.location.href = NEXT_MODULE_URL;
      }
    } catch (e) {
      setStatus(e && e.message ? e.message : 'No se pudo iniciar la jornada.');
      await refresh();
    } finally {
      btn.disabled = false;
    }
  });

  async function refresh() {
    try {
      if (!navigator.onLine) {
        const localJornada = loadLocalJornada(userId);
        render(session, localJornada);
        setStatus(localJornada && localJornada.estado_jornada === 'ABIERTA' ? 'Sin conexión. Jornada en curso.' : 'Sin conexión.');
        return;
      }

      await syncOutbox(userId);
      const data = await loadCurrentJornadaOnline(userId);
      const jornada = data && data.jornada ? data.jornada : null;

      if (jornada) {
        saveLocalJornada(userId, { ...jornada, offline: false });
      }

      render(session, jornada);

      if (!jornada) {
        setStatus('Aún no inicias tu jornada.');
      } else if (jornada.estado_jornada === 'ABIERTA') {
        setStatus('Jornada activa.');
      } else {
        setStatus('Jornada cerrada.');
      }
    } catch (e) {
      const localJornada = loadLocalJornada(userId);
      render(session, localJornada);
      setStatus('No se pudo consultar el servidor.');
    }
  }

  await refresh();
}

main();
