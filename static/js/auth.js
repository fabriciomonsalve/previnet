const ROLE_ROUTES = {
  trabajador: '/app/trabajador',
  supervisor: '/app/supervisor',
  prevencionista: '/app/prevencionista',
  admin: '/app/admin',
  auditor: '/app/auditor',
};

const SESSION_KEY = 'previnet_session_v1';
const OFFLINE_CRED_KEY = 'previnet_offline_cred_v1';

function setStatus(msg) {
  const el = document.getElementById('status');
  if (el) el.textContent = msg;
}

function nowIso() {
  return new Date().toISOString();
}

function msFromDays(days) {
  return days * 24 * 60 * 60 * 1000;
}

function sessionIsValid(session) {
  if (!session || !session.expires_at) return false;
  const exp = Date.parse(session.expires_at);
  if (!Number.isFinite(exp)) return false;
  return Date.now() < exp;
}

function redirectByRole(role) {
  const path = ROLE_ROUTES[role];
  if (!path) {
    window.location.href = '/';
    return;
  }
  window.location.href = path;
}

async function pbkdf2HashPin(pin, saltBytes, iterations) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: saltBytes,
      iterations,
    },
    keyMaterial,
    256
  );

  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}

function randomSaltBytes() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return b;
}

function b64ToBytes(b64) {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}

function bytesToB64(bytes) {
  return btoa(String.fromCharCode(...bytes));
}

function loadOfflineCred() {
  const raw = localStorage.getItem(OFFLINE_CRED_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function tryOfflineLogin(pin) {
  const sessionRaw = localStorage.getItem(SESSION_KEY);
  const session = sessionRaw ? JSON.parse(sessionRaw) : null;

  if (!sessionIsValid(session)) {
    setStatus('Sin conexión. No hay una sesión válida en este equipo.');
    return;
  }

  const cred = loadOfflineCred();
  if (!cred || !cred.salt_b64 || !cred.iterations || !cred.pin_hash_b64) {
    setStatus('Sin conexión. No se puede validar el PIN en este equipo.');
    return;
  }

  const pinHash = await pbkdf2HashPin(pin, b64ToBytes(cred.salt_b64), cred.iterations);
  if (pinHash !== cred.pin_hash_b64) {
    setStatus('PIN incorrecto');
    return;
  }

  setStatus('Ingreso offline permitido.');
  redirectByRole(session.user.rol);
}

async function saveOfflineCredential(pin) {
  const salt = randomSaltBytes();
  const iterations = 120000;
  const pinHashB64 = await pbkdf2HashPin(pin, salt, iterations);

  localStorage.setItem(
    OFFLINE_CRED_KEY,
    JSON.stringify({
      v: 1,
      salt_b64: bytesToB64(salt),
      iterations,
      pin_hash_b64: pinHashB64,
      created_at: nowIso(),
    })
  );
}

async function onlineLogin(pin) {
  const res = await fetch('/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin }),
  });

  const data = await res.json().catch(() => null);
  if (!data || data.ok !== true) {
    const msg = data && data.error ? data.error : 'No se pudo ingresar.';
    setStatus(msg);
    return;
  }

  const session = {
    v: 1,
    user: data.user,
    created_at: nowIso(),
    expires_at: new Date(Date.now() + msFromDays(7)).toISOString(),
  };

  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  await saveOfflineCredential(pin);

  setStatus('Ingreso correcto.');
  redirectByRole(data.user.rol);
}

function sanitizePin(raw) {
  return String(raw || '').replace(/\D/g, '').slice(0, 6);
}

async function main() {
  if ('serviceWorker' in navigator) {
    try {
      await navigator.serviceWorker.register('/sw.js');
    } catch {
      // sin ruido para UX
    }
  }

  const form = document.getElementById('loginForm');
  const pinInput = document.getElementById('pin');
  const btn = document.getElementById('btnSubmit');

  pinInput.addEventListener('input', (e) => {
    const clean = sanitizePin(e.target.value);
    e.target.value = clean;
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const pin = sanitizePin(pinInput.value);
    if (pin.length < 4) {
      setStatus('PIN inválido');
      return;
    }

    btn.disabled = true;

    try {
      setStatus(navigator.onLine ? 'Verificando…' : 'Sin conexión. Verificando sesión local…');

      if (!navigator.onLine) {
        await tryOfflineLogin(pin);
        return;
      }

      await onlineLogin(pin);
    } catch {
      if (!navigator.onLine) {
        await tryOfflineLogin(pin);
      } else {
        setStatus('No se pudo ingresar. Intenta nuevamente.');
      }
    } finally {
      btn.disabled = false;
    }
  });
}

main();
