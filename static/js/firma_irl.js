/* global pvLoadSession, pvSessionValid, pvSetText, pvSetStatus, pvLoadLocalJornada, pvSaveLocalJornada, pvRedirectByPaso, pvSyncOutbox, pvLoadCurrentJornadaOnline, pvAvanzarOnline, pvOutboxEnqueue */

const FIRMA_IRL_EXPECTED = 'FIRMA_IRL';
const NEXT_STEP = 'FIT_FOR_WORK';

async function main() {
  const session = pvLoadSession();
  if (!pvSessionValid(session)) {
    window.location.href = '/';
    return;
  }

  const userId = session.user.id;
  pvSetText('trabajadorNombre', session.user.nombre);

  const logout = document.getElementById('logout');
  logout.addEventListener('click', () => {
    localStorage.removeItem('previnet_session_v1');
    localStorage.removeItem('previnet_offline_cred_v1');
    window.location.href = '/';
  });

  const chk = document.getElementById('chkIrl');
  const btn = document.getElementById('btnConfirmar');

  chk.addEventListener('change', () => {
    btn.disabled = !chk.checked;
  });

  btn.disabled = true;

  window.addEventListener('online', async () => {
    await pvSyncOutbox(userId);
    await refresh();
  });

  btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      if (!chk.checked) {
        pvSetStatus('Debes confirmar para continuar.');
        return;
      }

      if (!navigator.onLine) {
        const jornada = pvLoadLocalJornada(userId);
        if (!jornada || jornada.estado_jornada !== 'ABIERTA') {
          pvSetStatus('Sin conexión. No hay jornada activa en este equipo.');
          return;
        }
        if (jornada.paso_actual !== FIRMA_IRL_EXPECTED) {
          pvSetStatus('No corresponde en este paso.');
          pvRedirectByPaso(jornada.paso_actual);
          return;
        }

        const updated = { ...jornada, paso_actual: NEXT_STEP, offline: true };
        pvSaveLocalJornada(userId, updated);
        pvOutboxEnqueue({ type: 'jornada_avanzar', expected_paso_actual: FIRMA_IRL_EXPECTED });

        pvSetStatus('Confirmado (offline).');
        pvRedirectByPaso(updated.paso_actual);
        return;
      }

      await pvSyncOutbox(userId);
      const res = await pvAvanzarOnline(userId, FIRMA_IRL_EXPECTED);
      if (res && res.jornada) pvSaveLocalJornada(userId, { ...res.jornada, offline: false });

      pvRedirectByPaso(NEXT_STEP);
    } catch (e) {
      pvSetStatus(e && e.message ? e.message : 'No se pudo confirmar.');
      await refresh();
    } finally {
      btn.disabled = !chk.checked;
    }
  });

  async function refresh() {
    try {
      if (!navigator.onLine) {
        const jornada = pvLoadLocalJornada(userId);
        if (!jornada) {
          pvSetStatus('Sin conexión.');
          pvSetText('pasoActual', '—');
          return;
        }
        pvSetText('pasoActual', jornada.paso_actual);
        if (jornada.paso_actual !== FIRMA_IRL_EXPECTED) pvRedirectByPaso(jornada.paso_actual);
        pvSetStatus('Sin conexión.');
        btn.disabled = !chk.checked;
        return;
      }

      await pvSyncOutbox(userId);
      const data = await pvLoadCurrentJornadaOnline(userId);
      const jornada = data && data.jornada ? data.jornada : null;
      if (!jornada) {
        window.location.href = '/app/trabajador/jornada';
        return;
      }

      pvSaveLocalJornada(userId, { ...jornada, offline: false });
      pvSetText('pasoActual', jornada.paso_actual);

      if (jornada.paso_actual !== FIRMA_IRL_EXPECTED) {
        pvRedirectByPaso(jornada.paso_actual);
        return;
      }

      pvSetStatus('Confirma para continuar.');
    } catch {
      const jornada = pvLoadLocalJornada(userId);
      pvSetText('pasoActual', jornada ? jornada.paso_actual : '—');
      pvSetStatus('No se pudo consultar el servidor.');
    }
  }

  await refresh();
}

main();
