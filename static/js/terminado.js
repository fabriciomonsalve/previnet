/* global pvLoadSession, pvSessionValid, pvSetText, pvSetStatus, pvLoadLocalJornada, pvSaveLocalJornada, pvSyncOutbox, pvLoadCurrentJornadaOnline */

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

  window.addEventListener('online', async () => {
    await pvSyncOutbox(userId);
    await refresh();
  });

  async function refresh() {
    try {
      if (!navigator.onLine) {
        const jornada = pvLoadLocalJornada(userId);
        pvSetText('pasoActual', jornada ? jornada.paso_actual : '—');
        pvSetText('estadoJornada', jornada ? jornada.estado_jornada : '—');
        pvSetStatus('Sin conexión.');
        return;
      }

      await pvSyncOutbox(userId);
      const data = await pvLoadCurrentJornadaOnline(userId);
      const jornada = data && data.jornada ? data.jornada : null;

      if (!jornada) {
        pvSetStatus('No existe jornada para hoy.');
        pvSetText('pasoActual', '—');
        pvSetText('estadoJornada', '—');
        return;
      }

      pvSaveLocalJornada(userId, { ...jornada, offline: false });
      pvSetText('pasoActual', jornada.paso_actual);
      pvSetText('estadoJornada', jornada.estado_jornada);
      pvSetStatus('Listo.');
    } catch {
      const jornada = pvLoadLocalJornada(userId);
      pvSetText('pasoActual', jornada ? jornada.paso_actual : '—');
      pvSetText('estadoJornada', jornada ? jornada.estado_jornada : '—');
      pvSetStatus('No se pudo consultar el servidor.');
    }
  }

  await refresh();
}

main();
