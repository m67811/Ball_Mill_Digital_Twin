"""Local HTTP bridge between the training model and S7-PLCSIM."""

from __future__ import annotations

import json
import hmac
import math
import os
import secrets
import shutil
import socket
import struct
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import urlparse

import snap7

HTTP_HOST = "127.0.0.1"
HTTP_PORT = 8765
POLL_SECONDS = 0.25
ALLOWED_ORIGINS = {"http://localhost:5173", "http://127.0.0.1:5173"}
MODEL_TOKEN = secrets.token_urlsafe(32)


class PlcBridge:
    def __init__(self) -> None:
        self.lock = threading.RLock()
        self.client: Any | None = None
        self.config: dict[str, Any] | None = None
        self.values: dict[str, Any] | None = None
        self.last_update: float | None = None
        self.error: str | None = None
        self.pulses: dict[int, float] = {}
        self.owns_ready = False
        self.thread = threading.Thread(target=self._poll_loop, daemon=True)
        self.thread.start()

    def _read(self) -> dict[str, Any]:
        assert self.client is not None
        db100 = self.client.db_read(100, 0, 14)
        db101 = self.client.db_read(101, 0, 1)
        temperature, speed, angle = struct.unpack(">f", db100[0:4])[0], struct.unpack(">f", db100[6:10])[0], struct.unpack(">f", db100[10:14])[0]
        if not all(math.isfinite(value) for value in (temperature, speed, angle)):
            raise ValueError("DB100 содержит некорректное значение REAL (NaN или бесконечность).")
        return {
            "bearingTempC": temperature,
            "motorReady": bool(db100[4] & 0b00000001),
            "startCmd": bool(db100[4] & 0b00000010),
            "stopCmd": bool(db100[4] & 0b00000100),
            "millSpeedRpm": speed,
            "millAngleDeg": angle,
            "motorStart": bool(db101[0] & 0b00000001),
        }

    def _poll_loop(self) -> None:
        while True:
            time.sleep(POLL_SECONDS)
            with self.lock:
                if self.client is None:
                    continue
                try:
                    self._expire_pulses_locked()
                    self.values = self._read()
                    self.last_update = time.time()
                    self.error = None
                except Exception as exc:
                    self.error = f"Связь потеряна: {exc}"
                    try:
                        self.client.disconnect()
                    except Exception:
                        pass
                    self.client = None
                    self.config = None

    def status(self) -> dict[str, Any]:
        with self.lock:
            return {
                "connected": self.client is not None,
                "config": self.config,
                "values": self.values,
                "updatedAt": self.last_update,
                "error": self.error,
            }

    def connect(self, host: str, rack: int, slot: int, port: int) -> dict[str, Any]:
        with self.lock:
            self._disconnect_locked()
            client = snap7.client.Client()
            try:
                client.connect(host, rack, slot, port)
                values = self._read_with(client)
            except Exception:
                try:
                    client.disconnect()
                except Exception:
                    pass
                raise
            self.client = client
            self.config = {"host": host, "rack": rack, "slot": slot, "port": port}
            self.values = values
            self.last_update = time.time()
            self.error = None
            return self.status()

    def _read_with(self, client: Any) -> dict[str, Any]:
        previous = self.client
        self.client = client
        try:
            return self._read()
        finally:
            self.client = previous

    def disconnect(self) -> dict[str, Any]:
        with self.lock:
            if self.client is not None:
                for bit in list(self.pulses):
                    try:
                        self._write_input_bit_locked(bit, False)
                    except Exception:
                        pass
            if self.client is not None and self.owns_ready:
                try:
                    self._write_input_bit_locked(0, False)
                except Exception:
                    pass
            self.pulses.clear()
            self.owns_ready = False
            self._disconnect_locked()
            self.error = None
            return self.status()

    def _write_input_bit_locked(self, bit: int, value: bool) -> None:
        if self.client is None:
            raise RuntimeError("Сначала подключитесь к ПЛК.")
        data = bytearray(self.client.db_read(100, 4, 1))
        mask = 1 << bit
        data[0] = data[0] | mask if value else data[0] & ~mask
        self.client.db_write(100, 4, data)

    def set_ready(self, ready: bool) -> dict[str, Any]:
        with self.lock:
            self._write_input_bit_locked(0, ready)
            self.owns_ready = ready
            self.values = self._read()
            self.last_update = time.time()
            return self.status()

    def pulse_command(self, action: str) -> dict[str, Any]:
        if action not in {"start", "stop"}:
            raise ValueError("Команда должна быть start или stop.")
        with self.lock:
            if self.client is None:
                raise RuntimeError("Сначала подключитесь к ПЛК.")
            if action == "start" and not (self.values and self.values["motorReady"]):
                raise RuntimeError("Для пуска сначала включите MotorReady.")
            bit = 1 if action == "start" else 2
            other_bit = 2 if bit == 1 else 1
            if other_bit in self.pulses:
                if action == "start":
                    raise RuntimeError("Дождитесь завершения команды остановки.")
                self._write_input_bit_locked(other_bit, False)
                del self.pulses[other_bit]
            self._write_input_bit_locked(bit, True)
            self.pulses[bit] = time.monotonic() + 0.3
            self.values = self._read()
            self.last_update = time.time()
            return self.status()

    def _expire_pulses_locked(self) -> None:
        now = time.monotonic()
        for bit, expires_at in list(self.pulses.items()):
            if now >= expires_at:
                self._write_input_bit_locked(bit, False)
                del self.pulses[bit]

    def write_model_telemetry(self, speed: float, angle: float) -> dict[str, Any]:
        if not math.isfinite(speed) or not math.isfinite(angle) or not 0 <= speed <= 35:
            raise ValueError("Скорость должна быть числом от 0 до 35 об/мин, угол — конечным числом.")
        with self.lock:
            if self.client is None:
                raise RuntimeError("Сначала подключитесь к ПЛК.")
            normalized_angle = angle % 360.0
            self.client.db_write(100, 6, bytearray(struct.pack(">ff", speed, normalized_angle)))
            if self.values is not None:
                self.values["millSpeedRpm"] = speed
                self.values["millAngleDeg"] = normalized_angle
            self.last_update = time.time()
            return self.status()

    def _disconnect_locked(self) -> None:
        if self.client is not None:
            try:
                self.client.disconnect()
            finally:
                self.client = None
        self.config = None


bridge = PlcBridge()


def supervise_model() -> None:
    """Keep the separate Node physics process tied to this bridge process."""
    node = shutil.which("node")
    if not node:
        print("Не найден Node.js: фоновая модель не запущена.", flush=True)
        return
    project = os.path.join(os.path.dirname(os.path.abspath(__file__)), "mill-3d")
    script = os.path.join(project, "src", "modelService.mjs")
    while True:
        try:
            env = {**os.environ, "MILL_MODEL_TOKEN": MODEL_TOKEN}
            process = subprocess.Popen([node, script, str(os.getpid())], cwd=project, env=env,
                                       creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            exit_code = process.wait()
            print(f"Фоновая модель завершилась ({exit_code}), повторный запуск через 2 с.", flush=True)
        except Exception as exc:
            print(f"Не удалось запустить фоновую модель: {exc}", flush=True)
        time.sleep(2)


class LocalBridgeServer(ThreadingHTTPServer):
    # On Windows SO_REUSEADDR otherwise permits several listeners on the same port,
    # causing individual requests to reach different, unrelated bridge instances.
    allow_reuse_address = False

    def server_bind(self) -> None:
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


class Handler(BaseHTTPRequestHandler):
    server_version = "MillPlcBridge/1.0"

    def log_message(self, fmt: str, *args: Any) -> None:
        if self.path not in ("/api/plc/status", "/api/plc/telemetry"):
            print(f"[{self.log_date_time_string()}] {fmt % args}", flush=True)

    def _send(self, status: int, body: dict[str, Any]) -> None:
        payload = json.dumps(body, ensure_ascii=False, allow_nan=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        origin = self.headers.get("Origin")
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.end_headers()
        self.wfile.write(payload)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        origin = self.headers.get("Origin")
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self) -> None:
        if urlparse(self.path).path == "/api/plc/status":
            self._send(200, bridge.status())
        elif urlparse(self.path).path == "/api/health":
            self._send(200, {"ok": True, "service": "plc-bridge"})
        else:
            self._send(404, {"error": "Маршрут не найден."})

    def do_POST(self) -> None:
        route = urlparse(self.path).path
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length > 4096:
                self._send(413, {"error": "Слишком большой запрос."})
                return
            body = json.loads(self.rfile.read(length) or b"{}")
            if route == "/api/plc/connect":
                host = body.get("host", "127.0.0.1")
                rack, slot, port = int(body.get("rack", 0)), int(body.get("slot", 1)), int(body.get("port", 102))
                if not isinstance(host, str) or not host.strip() or len(host) > 253:
                    raise ValueError("Укажите корректный адрес NetToPLCSim.")
                if not 0 <= rack <= 7 or not 0 <= slot <= 31 or not 1 <= port <= 65535:
                    raise ValueError("Проверьте Rack (0–7), Slot (0–31) и порт (1–65535).")
                self._send(200, bridge.connect(host.strip(), rack, slot, port))
            elif route == "/api/plc/disconnect":
                self._send(200, bridge.disconnect())
            elif route == "/api/plc/ready":
                if not isinstance(body.get("ready"), bool):
                    raise ValueError("Ожидается логическое значение ready.")
                self._send(200, bridge.set_ready(body["ready"]))
            elif route == "/api/plc/command":
                self._send(200, bridge.pulse_command(body.get("action", "")))
            elif route == "/api/plc/telemetry":
                if not hmac.compare_digest(self.headers.get("X-Mill-Token", ""), MODEL_TOKEN):
                    self._send(403, {"error": "Запись телеметрии доступна только фоновой модели."})
                    return
                self._send(200, bridge.write_model_telemetry(float(body["speedRpm"]), float(body["angleDeg"])))
            else:
                self._send(404, {"error": "Маршрут не найден."})
        except (ValueError, TypeError, json.JSONDecodeError) as exc:
            self._send(400, {"error": str(exc)})
        except Exception as exc:
            self._send(502, {"error": f"Не удалось прочитать DB100/DB101. Проверьте NetToPLCSim и доступность блоков данных: {exc}"})


if __name__ == "__main__":
    print(f"Мост Snap7 слушает только этот компьютер: http://{HTTP_HOST}:{HTTP_PORT}")
    print("Приложение: http://localhost:5173  |  Обмен DB100 и DB101.")
    try:
        server = LocalBridgeServer((HTTP_HOST, HTTP_PORT), Handler)
        threading.Thread(target=supervise_model, daemon=True).start()
        server.serve_forever()
    except OSError as exc:
        if exc.errno in (98, 10013, 10048):
            print("Мост уже запущен или порт 8765 занят. Второй экземпляр не запущен.")
        else:
            raise
    except KeyboardInterrupt:
        print("\nМост остановлен.")
        bridge.disconnect()
