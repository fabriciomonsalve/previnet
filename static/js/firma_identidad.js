const SESSION_KEY = 'previnet_session_v1';
const OUTBOX_KEY = 'previnet_outbox_v1';

const NEXT_MODULE_URL = '/app/trabajador/firma-irl';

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

async function loadCurrentJornadaOnline(userId) {
  return apiFetchJson('/api/jornada/actual', {
    method: 'GET',
    headers: {
      'X-Previnet-UserId': String(userId),
    },
  });
}

async function avanzarOnline(userId, expectedPasoActual) {
  return apiFetchJson('/api/jornada/avanzar', {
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

async function syncOutbox(userId) {
  if (!navigator.onLine) return;

  const items = outboxLoad();
  if (items.length === 0) return;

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
        await avanzarOnline(userId, item.expected_paso_actual || '');
      }
    } catch {
      remaining.push(item);
    }
  }

  outboxSave(remaining);
}

function render(session, jornada) {
  setText('trabajadorNombre', session.user.nombre);
  setText('pasoActual', jornada ? jornada.paso_actual : '—');

  const btnContinuar = document.getElementById('btnContinuar');
  const chk = document.getElementById('chkFirma');
  const btnFirmar = document.getElementById('btnFirmar');

  if (!jornada) {
    btnContinuar.disabled = true;
    chk.disabled = true;
    btnFirmar.disabled = true;
    return;
  }

  // Regla bloqueante:
  // - Si está en REGISTRO, solo puede "Continuar" para avanzar a FIRMA_IDENTIDAD.
  // - Si está en FIRMA_IDENTIDAD, habilitar firma.
  // - Si está en otro paso, redirigir al módulo correcto.
  if (jornada.paso_actual === 'REGISTRO') {
    btnContinuar.disabled = false;
    chk.disabled = true;
    chk.checked = false;
    btnFirmar.disabled = true;
    return;
  }

  if (jornada.paso_actual === 'FIRMA_IDENTIDAD') {
    btnContinuar.disabled = true;
    chk.disabled = false;
    btnFirmar.disabled = !chk.checked;
    return;
  }

  // Si el backend ya avanzó, no debería quedarse aquí.
  btnContinuar.disabled = true;
  chk.disabled = true;
  btnFirmar.disabled = true;
}

function redirectByPaso(paso) {
  // Por ahora solo encarrilamos el flujo mínimo.
  if (paso === 'REGISTRO') {
    window.location.href = '/app/trabajador/firma-identidad';
    return;
  }
  if (paso === 'FIRMA_IDENTIDAD') {
    return;
  }
  if (paso === 'FIRMA_IRL') {
    window.location.href = NEXT_MODULE_URL;
    return;
  }
  if (paso === 'FIT_FOR_WORK') {
    window.location.href = '/app/trabajador/fit-for-work';
    return;
  }
  if (paso === 'CHARLA') {
    window.location.href = '/app/trabajador/charla';
    return;
  }
  if (paso === 'ART') {
    window.location.href = '/app/trabajador/art';
    return;
  }
  if (paso === 'TERMINADO') {
    window.location.href = '/app/trabajador/terminado';
    return;
  }
  // fallback
  window.location.href = '/app/trabajador/jornada';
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

  const btnContinuar = document.getElementById('btnContinuar');
  const chk = document.getElementById('chkFirma');
  const btnFirmar = document.getElementById('btnFirmar');

  chk.addEventListener('change', () => {
    const jornada = loadLocalJornada(userId);
    if (jornada && jornada.paso_actual === 'FIRMA_IDENTIDAD') {
      btnFirmar.disabled = !chk.checked;
    }
  });

  window.addEventListener('online', async () => {
    await syncOutbox(userId);
    await refresh();
  });

  btnContinuar.addEventListener('click', async () => {
    btnContinuar.disabled = true;
    try {
      if (!navigator.onLine) {
        const jornada = loadLocalJornada(userId);
        if (!jornada || jornada.estado_jornada !== 'ABIERTA') {
          setStatus('Sin conexión. No hay jornada activa en este equipo.');
          return;
        }
        if (jornada.paso_actual !== 'REGISTRO') {
          setStatus('No se puede continuar.');
          redirectByPaso(jornada.paso_actual);
          return;
        }

        // Avance local: REGISTRO -> FIRMA_IDENTIDAD
        const updated = { ...jornada, paso_actual: 'FIRMA_IDENTIDAD', offline: true };
        saveLocalJornada(userId, updated);
        outboxEnqueue({ type: 'jornada_avanzar', expected_paso_actual: 'REGISTRO' });

        setStatus('Listo para firmar (offline).');
        render(session, updated);
        return;
      }

      await syncOutbox(userId);
      const res = await avanzarOnline(userId, 'REGISTRO');
      if (res && res.jornada) saveLocalJornada(userId, { ...res.jornada, offline: false });

      await refresh();
    } catch (e) {
      setStatus(e && e.message ? e.message : 'No se pudo continuar.');
      await refresh();
    } finally {
      btnContinuar.disabled = false;
    }
  });

  btnFirmar.addEventListener('click', async () => {
    btnFirmar.disabled = true;
    try {
      if (!chk.checked) {
        setStatus('Debes confirmar para continuar.');
        return;
      }

      if (!navigator.onLine) {
        const jornada = loadLocalJornada(userId);
        if (!jornada || jornada.estado_jornada !== 'ABIERTA') {
          setStatus('Sin conexión. No hay jornada activa en este equipo.');
          return;
        }
        if (jornada.paso_actual !== 'FIRMA_IDENTIDAD') {
          setStatus('No corresponde firmar en este paso.');
          redirectByPaso(jornada.paso_actual);
          return;
        }

        // Avance local: FIRMA_IDENTIDAD -> FIRMA_IRL
        const updated = { ...jornada, paso_actual: 'FIRMA_IRL', offline: true };
        saveLocalJornada(userId, updated);
        outboxEnqueue({ type: 'jornada_avanzar', expected_paso_actual: 'FIRMA_IDENTIDAD' });

        setStatus('Firma registrada (offline).');
        window.location.href = NEXT_MODULE_URL;
        return;
      }

      await syncOutbox(userId);
      const res = await avanzarOnline(userId, 'FIRMA_IDENTIDAD');
      if (res && res.jornada) saveLocalJornada(userId, { ...res.jornada, offline: false });

      window.location.href = NEXT_MODULE_URL;
    } catch (e) {
      setStatus(e && e.message ? e.message : 'No se pudo firmar.');
      await refresh();
    } finally {
      btnFirmar.disabled = false;
    }
  });

  async function refresh() {
    try {
      if (!navigator.onLine) {
        const jornada = loadLocalJornada(userId);
        if (!jornada) {
          setStatus('Sin conexión.');
          render(session, null);
          return;
        }
        render(session, jornada);
        setStatus('Sin conexión.');
        redirectByPaso(jornada.paso_actual);
        return;
      }

      await syncOutbox(userId);
      const data = await loadCurrentJornadaOnline(userId);
      const jornada = data && data.jornada ? data.jornada : null;

      if (!jornada) {
        setStatus('Primero debes iniciar tu jornada.');
        window.location.href = '/app/trabajador/jornada';
        return;
      }

      saveLocalJornada(userId, { ...jornada, offline: false });
      render(session, jornada);

      if (jornada.paso_actual === 'REGISTRO') {
        setStatus('Debes continuar para firmar.');
        return;
      }

      if (jornada.paso_actual === 'FIRMA_IDENTIDAD') {
        setStatus('Confirma y firma para continuar.');
        return;
      }

      redirectByPaso(jornada.paso_actual);
    } catch (e) {
      const jornada = loadLocalJornada(userId);
      render(session, jornada);
      setStatus('No se pudo consultar el servidor.');
    }
  }

  await refresh();
}

main();
