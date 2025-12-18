from __future__ import annotations

import os
from datetime import datetime
from datetime import timedelta

from dotenv import load_dotenv
from flask import Flask, jsonify, redirect, render_template, request, send_from_directory

from db import get_db, init_app_db
from security import verify_pin


def create_app() -> Flask:
    load_dotenv()

    app = Flask(__name__)
    app.secret_key = os.environ.get("SECRET_KEY", "dev-secret")

    app.config["DATABASE_PATH"] = os.environ.get("DATABASE_PATH", "./previnet.db")
    app.config["PIN_LOOKUP_PEPPER"] = os.environ.get("PIN_LOOKUP_PEPPER", "dev-pepper")
    app.config["JSON_SORT_KEYS"] = False
    app.permanent_session_lifetime = timedelta(days=7)

    init_app_db(app)

    FLOW_STEPS = [
        "INGRESO",
        "REGISTRO",
        "FIRMA_IDENTIDAD",
        "FIRMA_IRL",
        "FIT_FOR_WORK",
        "CHARLA",
        "ART",
        "TERMINADO",
    ]

    def _today_local_yyyy_mm_dd() -> str:
        return datetime.now().strftime("%Y-%m-%d")

    def _get_trabajador_id_from_request() -> int | None:
        header = request.headers.get("X-Previnet-UserId")
        if header and header.isdigit():
            return int(header)
        payload = request.get_json(silent=True) or {}
        tid = payload.get("trabajador_id")
        if isinstance(tid, int):
            return tid
        if isinstance(tid, str) and tid.isdigit():
            return int(tid)
        return None

    def _validate_trabajador(trabajador_id: int) -> tuple[bool, str]:
        db = get_db()
        row = db.execute(
            """
            SELECT id, activo, rol_principal
            FROM usuarios
            WHERE id = ?
            LIMIT 1
            """,
            (trabajador_id,),
        ).fetchone()
        if row is None:
            return False, "Usuario no autorizado"
        if int(row["activo"]) != 1:
            return False, "Usuario no autorizado"
        if row["rol_principal"] != "trabajador":
            return False, "Usuario no autorizado"
        return True, ""

    def _audit_jornada(db, jornada_id: int | None, trabajador_id: int | None, evento: str, detalle: str = "") -> None:
        db.execute(
            """
            INSERT INTO jornada_audit (jornada_id, trabajador_id, evento, detalle, ip, user_agent)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                jornada_id,
                trabajador_id,
                evento,
                detalle,
                request.remote_addr,
                request.headers.get("User-Agent", ""),
            ),
        )

    @app.get("/")
    def login_page():
        return render_template("login.html")

    @app.post("/api/login")
    def api_login():
        payload = request.get_json(silent=True) or {}
        pin = str(payload.get("pin", "")).strip()

        if not pin.isdigit() or not (4 <= len(pin) <= 6):
            return jsonify({"ok": False, "error": "PIN inválido"}), 400

        db = get_db()
        cur = db.execute(
            """
            SELECT id, nombre, activo, rol_principal, pin_hash
            FROM usuarios
            WHERE pin_lookup = ?
            LIMIT 1
            """,
            (verify_pin.make_lookup(app.config["PIN_LOOKUP_PEPPER"], pin),),
        )
        row = cur.fetchone()

        if row is None:
            return jsonify({"ok": False, "error": "PIN incorrecto"}), 401

        if int(row["activo"]) != 1:
            return jsonify({"ok": False, "error": "Usuario no autorizado"}), 403

        if not verify_pin.check_bcrypt(pin, row["pin_hash"]):
            return jsonify({"ok": False, "error": "PIN incorrecto"}), 401

        user_id = int(row["id"])
        nombre = row["nombre"]
        rol = row["rol_principal"]

        db.execute(
            """
            INSERT INTO auth_audit (usuario_id, evento, ip, user_agent)
            VALUES (?, 'login_ok', ?, ?)
            """,
            (user_id, request.remote_addr, request.headers.get("User-Agent", "")),
        )
        db.commit()

        return jsonify(
            {
                "ok": True,
                "user": {"id": user_id, "nombre": nombre, "rol": rol},
            }
        )

    @app.get("/app/trabajador/jornada")
    def trabajador_jornada_page():
        return render_template("trabajador_jornada.html")

    @app.get("/app/trabajador/firma-identidad")
    def trabajador_firma_identidad_page():
        return render_template("trabajador_firma_identidad.html")

    @app.get("/app/trabajador/firma-irl")
    def trabajador_firma_irl_page():
        return render_template("trabajador_firma_irl.html")

    @app.get("/app/trabajador/fit-for-work")
    def trabajador_fit_for_work_page():
        return render_template("trabajador_fit_for_work.html")

    @app.get("/app/trabajador/charla")
    def trabajador_charla_page():
        return render_template("trabajador_charla.html")

    @app.get("/app/trabajador/art")
    def trabajador_art_page():
        return render_template("trabajador_art.html")

    @app.get("/app/trabajador/terminado")
    def trabajador_terminado_page():
        return render_template("trabajador_terminado.html")

    @app.get("/api/jornada/actual")
    def api_jornada_actual():
        trabajador_id = _get_trabajador_id_from_request()
        if trabajador_id is None:
            return jsonify({"ok": False, "error": "Usuario no autorizado"}), 401

        ok, msg = _validate_trabajador(trabajador_id)
        if not ok:
            return jsonify({"ok": False, "error": msg}), 403

        db = get_db()
        fecha = _today_local_yyyy_mm_dd()

        row = db.execute(
            """
            SELECT id, trabajador_id, fecha, estado_jornada, paso_actual, inicio_jornada, termino_jornada
            FROM jornada_trabajador
            WHERE trabajador_id = ? AND fecha = ?
            LIMIT 1
            """,
            (trabajador_id, fecha),
        ).fetchone()

        if row is None:
            return jsonify({"ok": True, "jornada": None})

        return jsonify(
            {
                "ok": True,
                "jornada": {
                    "id": int(row["id"]),
                    "trabajador_id": int(row["trabajador_id"]),
                    "fecha": row["fecha"],
                    "estado_jornada": row["estado_jornada"],
                    "paso_actual": row["paso_actual"],
                    "inicio_jornada": row["inicio_jornada"],
                    "termino_jornada": row["termino_jornada"],
                },
            }
        )

    @app.post("/api/jornada/iniciar")
    def api_jornada_iniciar():
        trabajador_id = _get_trabajador_id_from_request()
        if trabajador_id is None:
            return jsonify({"ok": False, "error": "Usuario no autorizado"}), 401

        ok, msg = _validate_trabajador(trabajador_id)
        if not ok:
            return jsonify({"ok": False, "error": msg}), 403

        db = get_db()
        fecha = _today_local_yyyy_mm_dd()

        existing = db.execute(
            """
            SELECT id, estado_jornada, paso_actual, inicio_jornada, termino_jornada
            FROM jornada_trabajador
            WHERE trabajador_id = ? AND fecha = ?
            LIMIT 1
            """,
            (trabajador_id, fecha),
        ).fetchone()

        if existing is not None and existing["estado_jornada"] == "ABIERTA":
            _audit_jornada(db, int(existing["id"]), trabajador_id, "jornada_iniciar_rechazada", "ya_abierta")
            db.commit()
            return jsonify(
                {
                    "ok": True,
                    "message": "Ya tienes una jornada iniciada",
                    "jornada": {
                        "id": int(existing["id"]),
                        "trabajador_id": trabajador_id,
                        "fecha": fecha,
                        "estado_jornada": existing["estado_jornada"],
                        "paso_actual": existing["paso_actual"],
                        "inicio_jornada": existing["inicio_jornada"],
                        "termino_jornada": existing["termino_jornada"],
                    },
                }
            )

        if existing is not None and existing["estado_jornada"] == "CERRADA":
            _audit_jornada(db, int(existing["id"]), trabajador_id, "jornada_iniciar_rechazada", "ya_cerrada")
            db.commit()
            return jsonify({"ok": False, "error": "Ya existe una jornada cerrada para hoy"}), 409

        db.execute(
            """
            INSERT INTO jornada_trabajador (
              trabajador_id, fecha, estado_jornada, paso_actual, inicio_jornada, termino_jornada
            )
            VALUES (?, ?, 'ABIERTA', 'REGISTRO', datetime('now','localtime'), NULL)
            """,
            (trabajador_id, fecha),
        )
        jornada_id = int(db.execute("SELECT last_insert_rowid() AS id").fetchone()["id"])

        _audit_jornada(db, jornada_id, trabajador_id, "jornada_iniciada", "paso_actual=REGISTRO")
        db.commit()

        row = db.execute(
            """
            SELECT id, trabajador_id, fecha, estado_jornada, paso_actual, inicio_jornada, termino_jornada
            FROM jornada_trabajador
            WHERE id = ?
            LIMIT 1
            """,
            (jornada_id,),
        ).fetchone()

        return jsonify(
            {
                "ok": True,
                "message": "Jornada iniciada correctamente",
                "jornada": {
                    "id": int(row["id"]),
                    "trabajador_id": int(row["trabajador_id"]),
                    "fecha": row["fecha"],
                    "estado_jornada": row["estado_jornada"],
                    "paso_actual": row["paso_actual"],
                    "inicio_jornada": row["inicio_jornada"],
                    "termino_jornada": row["termino_jornada"],
                },
            }
        )

    @app.post("/api/jornada/avanzar")
    def api_jornada_avanzar():
        trabajador_id = _get_trabajador_id_from_request()
        if trabajador_id is None:
            return jsonify({"ok": False, "error": "Usuario no autorizado"}), 401

        ok, msg = _validate_trabajador(trabajador_id)
        if not ok:
            return jsonify({"ok": False, "error": msg}), 403

        payload = request.get_json(silent=True) or {}
        expected = str(payload.get("expected_paso_actual", "")).strip()

        db = get_db()
        fecha = _today_local_yyyy_mm_dd()

        row = db.execute(
            """
            SELECT id, estado_jornada, paso_actual
            FROM jornada_trabajador
            WHERE trabajador_id = ? AND fecha = ?
            LIMIT 1
            """,
            (trabajador_id, fecha),
        ).fetchone()

        if row is None:
            return jsonify({"ok": False, "error": "No existe jornada para hoy"}), 404

        if row["estado_jornada"] != "ABIERTA":
            return jsonify({"ok": False, "error": "La jornada ya está cerrada"}), 409

        current_step = row["paso_actual"]
        if expected and expected != current_step:
            _audit_jornada(db, int(row["id"]), trabajador_id, "jornada_avanzar_rechazada", "paso_no_coincide")
            db.commit()
            return jsonify({"ok": False, "error": "No se puede avanzar: el paso anterior no está completo"}), 409

        try:
            idx = FLOW_STEPS.index(current_step)
        except ValueError:
            _audit_jornada(db, int(row["id"]), trabajador_id, "jornada_avanzar_rechazada", "paso_desconocido")
            db.commit()
            return jsonify({"ok": False, "error": "Estado de jornada inválido"}), 500

        if idx >= len(FLOW_STEPS) - 1:
            return jsonify({"ok": False, "error": "La jornada ya está terminada"}), 409

        next_step = FLOW_STEPS[idx + 1]

        if next_step == "TERMINADO":
            db.execute(
                """
                UPDATE jornada_trabajador
                SET paso_actual = 'TERMINADO', estado_jornada = 'CERRADA', termino_jornada = datetime('now','localtime')
                WHERE id = ?
                """,
                (int(row["id"]),),
            )
            _audit_jornada(db, int(row["id"]), trabajador_id, "jornada_cerrada", "paso_actual=TERMINADO")
        else:
            db.execute(
                """
                UPDATE jornada_trabajador
                SET paso_actual = ?
                WHERE id = ?
                """,
                (next_step, int(row["id"])),
            )
            _audit_jornada(db, int(row["id"]), trabajador_id, "jornada_avanzada", f"{current_step}->{next_step}")

        db.commit()

        updated = db.execute(
            """
            SELECT id, trabajador_id, fecha, estado_jornada, paso_actual, inicio_jornada, termino_jornada
            FROM jornada_trabajador
            WHERE id = ?
            LIMIT 1
            """,
            (int(row["id"]),),
        ).fetchone()

        return jsonify(
            {
                "ok": True,
                "jornada": {
                    "id": int(updated["id"]),
                    "trabajador_id": int(updated["trabajador_id"]),
                    "fecha": updated["fecha"],
                    "estado_jornada": updated["estado_jornada"],
                    "paso_actual": updated["paso_actual"],
                    "inicio_jornada": updated["inicio_jornada"],
                    "termino_jornada": updated["termino_jornada"],
                },
            }
        )

    @app.get("/app/<role>")
    def app_role(role: str):
        # Placeholder simple para el hackathon. Luego se reemplaza por módulos reales.
        allowed = {"trabajador", "supervisor", "prevencionista", "admin", "auditor"}
        if role not in allowed:
            return redirect("/")
        if role == "trabajador":
            return redirect("/app/trabajador/jornada")
        return render_template("role_home.html", role=role)

    @app.get("/manifest.json")
    def manifest():
        return send_from_directory("static", "manifest.json")

    @app.get("/sw.js")
    def sw():
        return send_from_directory("static", "sw.js")

    return app


app = create_app()


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)
