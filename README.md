# PreviNet

Plataforma digital SST (Seguridad y Salud en el Trabajo) **offline-first** (PWA) para uso en terreno con conectividad intermitente.

Stack:

- Backend: **Python + Flask**
- DB: **SQLite**
- Frontend: **HTML + Tailwind CSS**
- JS: **Vanilla JS**
- PWA: **Service Worker + manifest**

---

## Requisitos

- Windows (probado) / macOS / Linux
- Python 3.10+ recomendado

---

## Instalación (Windows)

Desde la carpeta del proyecto:

```bash
py -m venv .venv
.venv\Scripts\activate
py -m pip install -r requirements.txt
```

---

## Configuración de variables de entorno

1. Copia el archivo de ejemplo:

```bash
copy .env.example .env
```

2. Edita `.env` y cambia los valores en producción.

---

## Inicializar la base de datos

Esto crea `previnet.db` y carga usuarios demo.

```bash
py init_db.py
```

---

## Ejecutar la app

```bash
py app.py
```

La app queda disponible en:

- http://127.0.0.1:5000

---

## Usuarios demo

Los usuarios demo se definen en `init_db.py`.

- Trabajador: PIN `1234` (Juan)
- Trabajador: PIN `1111` (Camila)
- Trabajador: PIN `2222` (Daniella)
- Trabajador: PIN `3333` (Joaquin)
- Supervisor: PIN `2345`
- Prevencionista: PIN `3456`
- Admin: PIN `4567`
- Auditor: PIN `5678`
- Inactivo (bloqueado): PIN `9999`

Nota: en el seed se usa `INSERT OR IGNORE`, por lo que si el usuario ya existía, **no se actualiza**.

---

## Flujo Trabajador (bloqueante)

El trabajador sigue un flujo secuencial gobernado por backend:

`REGISTRO -> FIRMA_IDENTIDAD -> FIRMA_IRL -> FIT_FOR_WORK -> CHARLA -> ART -> TERMINADO`

Pantalla de inicio:

- `/app/trabajador/jornada`

---

## Offline / PWA

- El Service Worker cachea el “app shell” para abrir la app sin internet.
- Acciones del flujo del trabajador soportan **modo offline** con un **outbox** en `localStorage` y sincronización al reconectar.

Notas:

- Si ves cambios que no se reflejan, puede ser cache del Service Worker. Prueba:
  - Hard refresh
  - Borrar datos del sitio
  - O subir la versión del cache en `static/sw.js`.

---

## Problemas comunes (Windows)

### `ModuleNotFoundError` al ejecutar scripts

Asegúrate de:

- Activar el entorno virtual antes de ejecutar
- Usar el mismo intérprete para `pip` y para correr Python

Ejemplo:

```bash
.venv\Scripts\activate
py -m pip install -r requirements.txt
py init_db.py
py app.py
```

---

## Git / GitHub

El repo incluye `.gitignore` para evitar subir:

- `.venv/`
- `__pycache__/`
- `*.db` (por ejemplo `previnet.db`)
- `.env`

---

## Licencia

Pendiente.
