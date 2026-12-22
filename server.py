"""Server web real-time Kuesioner NASA-TLX (berbasis Python stdlib + openpyxl).

Memisahkan secara ketat:
- Halaman publik responden (/)        : hanya form kuesioner & panduan skala (POST /api/submit)
- Halaman admin terlindungi (/admin) : login password, dashboard real-time, detail, hapus, ekspor Excel/CSV
"""

from __future__ import annotations

import csv
import hmac
import io
import json
import mimetypes
import os
import queue
import secrets
import tempfile
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime
from http import cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from excel_exporter import (
    CODE_ORDER,
    INDICATOR_NAMES,
    build_workbook,
    compute_nasa_tlx,
    save_workbook_atomic,
)

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
DATA_DIR = BASE_DIR / "data"
OUTPUT_DIR = BASE_DIR / "output"
RESPONSES_FILE = DATA_DIR / "responses.json"
EXCEL_FILE = OUTPUT_DIR / "Hasil_Kuesioner_NASA_TLX.xlsx"
ENV_FILE = BASE_DIR / ".env"

SESSION_COOKIE_NAME = "tlx_admin_session"
SESSION_TTL_SECONDS = 12 * 60 * 60  # 12 jam

DATA_LOCK = threading.Lock()
SUBSCRIBERS_LOCK = threading.Lock()
SESSION_LOCK = threading.Lock()
SSE_SUBSCRIBERS: list[queue.Queue[str]] = []
ADMIN_SESSIONS: dict[str, float] = {}


def load_env_file() -> None:
    """Memuat variabel opsional dari .env tanpa dependensi eksternal."""
    if not ENV_FILE.exists():
        return
    for raw in ENV_FILE.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def get_admin_password() -> str:
    return os.environ.get("ADMIN_PASSWORD", "admin123")


def create_session() -> str:
    token = secrets.token_urlsafe(32)
    now = time.time()
    with SESSION_LOCK:
        # Bersihkan sesi kedaluwarsa
        expired = [t for t, exp in ADMIN_SESSIONS.items() if exp < now]
        for t in expired:
            del ADMIN_SESSIONS[t]
        ADMIN_SESSIONS[token] = now + SESSION_TTL_SECONDS
    return token


def is_valid_session(token: str | None) -> bool:
    if not token:
        return False
    now = time.time()
    with SESSION_LOCK:
        exp = ADMIN_SESSIONS.get(token)
        if exp is None:
            return False
        if exp < now:
            del ADMIN_SESSIONS[token]
            return False
        return True


def revoke_session(token: str | None) -> None:
    if not token:
        return
    with SESSION_LOCK:
        ADMIN_SESSIONS.pop(token, None)


def load_responses() -> list[dict[str, Any]]:
    if not RESPONSES_FILE.exists():
        return []
    try:
        data = json.loads(RESPONSES_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except Exception:
        return []


def save_responses_atomic(responses: list[dict[str, Any]]) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(suffix=".json", dir=str(DATA_DIR))
    os.close(fd)
    try:
        Path(tmp_name).write_text(
            json.dumps(responses, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        os.replace(tmp_name, RESPONSES_FILE)
    except Exception:
        if os.path.exists(tmp_name):
            os.remove(tmp_name)
        raise


def next_code(responses: list[dict[str, Any]]) -> str:
    existing = {r.get("code") for r in responses}
    n = len(responses) + 1
    while f"R-{n}" in existing:
        n += 1
    return f"R-{n}"


def broadcast_event(event_type: str, payload: dict[str, Any]) -> None:
    msg = f"event: {event_type}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"
    with SUBSCRIBERS_LOCK:
        alive: list[queue.Queue[str]] = []
        for q in SSE_SUBSCRIBERS:
            try:
                q.put_nowait(msg)
                alive.append(q)
            except queue.Full:
                pass
        SSE_SUBSCRIBERS[:] = alive


def compute_summary(responses: list[dict[str, Any]]) -> dict[str, Any]:
    total = len(responses)
    categories = {
        "Sangat Tinggi": 0,
        "Tinggi": 0,
        "Sedang": 0,
        "Di bawah Sedang": 0,
    }
    product_sums = {code: 0.0 for code in CODE_ORDER}
    rating_sums = {code: 0.0 for code in CODE_ORDER}
    weight_sums = {code: 0.0 for code in CODE_ORDER}

    if total == 0:
        return {
            "total": 0,
            "avg_score": 0.0,
            "max_score": 0.0,
            "min_score": 0.0,
            "categories": categories,
            "dominant_indicator": None,
            "indicator_stats": [
                {
                    "code": code,
                    "name": INDICATOR_NAMES[code],
                    "avg_rating": 0.0,
                    "avg_weight": 0.0,
                    "avg_product": 0.0,
                    "total_product": 0.0,
                }
                for code in CODE_ORDER
            ],
        }

    scores = [float(r["score"]) for r in responses]
    for r in responses:
        cat = r.get("category", "Di bawah Sedang")
        categories[cat] = categories.get(cat, 0) + 1
        for code in CODE_ORDER:
            product_sums[code] += float(r["products"][code])
            rating_sums[code] += float(r["ratings"][code])
            weight_sums[code] += float(r["weights"][code])

    stats = []
    for code in CODE_ORDER:
        stats.append(
            {
                "code": code,
                "name": INDICATOR_NAMES[code],
                "avg_rating": round(rating_sums[code] / total, 2),
                "avg_weight": round(weight_sums[code] / total, 2),
                "avg_product": round(product_sums[code] / total, 2),
                "total_product": round(product_sums[code], 2),
            }
        )
    dominant = max(stats, key=lambda x: x["total_product"])

    return {
        "total": total,
        "avg_score": round(sum(scores) / total, 2),
        "max_score": round(max(scores), 2),
        "min_score": round(min(scores), 2),
        "categories": categories,
        "dominant_indicator": dominant,
        "indicator_stats": stats,
    }


def forward_to_google_sheets(entry: dict[str, Any]) -> dict[str, Any]:
    """Mengirim salinan real-time ke Google Sheets Apps Script jika dikonfigurasi di .env."""
    url = os.environ.get("GOOGLE_SCRIPT_URL", "").strip()
    secret = os.environ.get("GOOGLE_SCRIPT_SECRET", "").strip()
    if not url:
        return {"enabled": False, "synced": False}

    payload = {
        "secret": secret,
        "code": entry["code"],
        "tanggal": entry["tanggal"],
        "nama": entry["nama"],
        "pekerjaan": entry["pekerjaan"],
        "unit": entry.get("unit", ""),
        "unit_display": entry["unit_display"],
        "usia": entry["usia"],
        "pilihan": entry["pilihan"],
        "ratings": entry["ratings"],
        "submitted_at": entry["submitted_at"],
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            body = json.loads(resp.read().decode("utf-8"))
            return {"enabled": True, "synced": bool(body.get("ok")), "detail": body}
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        return {"enabled": True, "synced": False, "error": str(exc)}


def ensure_initial_files() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    with DATA_LOCK:
        responses = load_responses()
        if not RESPONSES_FILE.exists():
            save_responses_atomic(responses)
        if not EXCEL_FILE.exists():
            save_workbook_atomic(responses, EXCEL_FILE)


class NasaTLXHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:
        ts = datetime.now().strftime("%H:%M:%S")
        print(f"[{ts}] {self.address_string()} - {format % args}")

    def _get_session_token(self) -> str | None:
        raw_cookie = self.headers.get("Cookie", "")
        if raw_cookie:
            jar = cookies.SimpleCookie()
            try:
                jar.load(raw_cookie)
                morsel = jar.get(SESSION_COOKIE_NAME)
                if morsel and morsel.value:
                    return morsel.value
            except cookies.CookieError:
                pass
        auth = self.headers.get("Authorization", "")
        if auth.lower().startswith("bearer "):
            return auth[7:].strip()
        return None

    def _is_admin(self) -> bool:
        return is_valid_session(self._get_session_token())

    def _require_admin(self) -> bool:
        if not self._is_admin():
            self._send_json(
                401,
                {"ok": False, "error": "Akses ditolak. Silakan login sebagai admin terlebih dahulu."},
            )
            return False
        return True

    def _send_json(
        self,
        status: int,
        data: dict[str, Any],
        extra_headers: dict[str, str] | None = None,
    ) -> None:
        raw = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(raw)

    def _send_bytes(
        self,
        status: int,
        raw: bytes,
        content_type: str,
        extra_headers: dict[str, str] | None = None,
    ) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(raw)))
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(raw)

    def _read_json_body(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > 100_000:
            raise ValueError("Ukuran payload tidak valid.")
        raw = self.rfile.read(length)
        data = json.loads(raw.decode("utf-8"))
        if not isinstance(data, dict):
            raise ValueError("Format JSON harus berupa objek.")
        return data

    def _serve_static(self, filename: str) -> None:
        file_path = (PUBLIC_DIR / filename).resolve()
        if not str(file_path).startswith(str(PUBLIC_DIR.resolve())) or not file_path.is_file():
            return self._send_json(404, {"ok": False, "error": "Halaman atau file tidak ditemukan."})

        ctype, _ = mimetypes.guess_type(str(file_path))
        if not ctype:
            ctype = "application/octet-stream"
        if ctype.startswith(("text/", "application/javascript")):
            ctype += "; charset=utf-8"
        raw = file_path.read_bytes()
        return self._send_bytes(200, raw, ctype, {"Cache-Control": "no-cache"})

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        # Status sesi admin
        if path == "/api/admin/me":
            return self._send_json(200, {"ok": True, "authenticated": self._is_admin()})

        # Semua endpoint data rekapan & ekspor wajib login admin
        if path == "/api/responses":
            if not self._require_admin():
                return
            with DATA_LOCK:
                responses = load_responses()
            return self._send_json(
                200,
                {
                    "ok": True,
                    "responses": responses,
                    "summary": compute_summary(responses),
                    "excel_file": str(EXCEL_FILE),
                    "google_sheets_enabled": bool(os.environ.get("GOOGLE_SCRIPT_URL", "").strip()),
                },
            )

        if path == "/api/status":
            if not self._require_admin():
                return
            with DATA_LOCK:
                responses = load_responses()
            return self._send_json(
                200,
                {
                    "ok": True,
                    "total": len(responses),
                    "excel_exists": EXCEL_FILE.exists(),
                    "excel_path": str(EXCEL_FILE),
                    "google_sheets_enabled": bool(os.environ.get("GOOGLE_SCRIPT_URL", "").strip()),
                },
            )

        if path == "/api/stream":
            if not self._require_admin():
                return
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Cache-Control", "no-cache")
            self.send_header("Connection", "keep-alive")
            self.send_header("X-Accel-Buffering", "no")
            self.end_headers()

            client_q: queue.Queue[str] = queue.Queue(maxsize=32)
            with SUBSCRIBERS_LOCK:
                SSE_SUBSCRIBERS.append(client_q)
            try:
                self.wfile.write(b"event: connected\ndata: {\"ok\": true}\n\n")
                self.wfile.flush()
                while True:
                    try:
                        msg = client_q.get(timeout=20)
                        self.wfile.write(msg.encode("utf-8"))
                        self.wfile.flush()
                    except queue.Empty:
                        self.wfile.write(b": keep-alive\n\n")
                        self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
                pass
            finally:
                with SUBSCRIBERS_LOCK:
                    if client_q in SSE_SUBSCRIBERS:
                        SSE_SUBSCRIBERS.remove(client_q)
            return

        if path == "/api/export/xlsx":
            if not self._require_admin():
                return
            with DATA_LOCK:
                responses = load_responses()
            wb = build_workbook(responses)
            buf = io.BytesIO()
            wb.save(buf)
            data = buf.getvalue()
            filename = f"Hasil_Kuesioner_NASA_TLX_{datetime.now().strftime('%Y%m%d_%H%M')}.xlsx"
            return self._send_bytes(
                200,
                data,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                {
                    "Content-Disposition": f'attachment; filename="{filename}"',
                    "Cache-Control": "no-store",
                },
            )

        if path == "/api/export/csv":
            if not self._require_admin():
                return
            with DATA_LOCK:
                responses = load_responses()
            buf = io.StringIO()
            writer = csv.writer(buf)
            writer.writerow(
                [
                    "Kode",
                    "Responden",
                    "Unit",
                    "MD",
                    "PD",
                    "TD",
                    "OP",
                    "FR",
                    "EF",
                    "Total produk",
                    "Skor",
                    "Kategori",
                    "Tanggal",
                    "Usia",
                ]
            )
            for r in responses:
                writer.writerow(
                    [
                        r["code"],
                        r["nama"],
                        r.get("unit_display") or r.get("pekerjaan", ""),
                        r["products"]["MD"],
                        r["products"]["PD"],
                        r["products"]["TD"],
                        r["products"]["OP"],
                        r["products"]["FR"],
                        r["products"]["EF"],
                        r["total_product"],
                        f"{float(r['score']):.2f}",
                        r["category"],
                        r.get("tanggal", ""),
                        r.get("usia", ""),
                    ]
                )
            data = ("\ufeff" + buf.getvalue()).encode("utf-8")
            filename = f"Rekap_NASA_TLX_{datetime.now().strftime('%Y%m%d_%H%M')}.csv"
            return self._send_bytes(
                200,
                data,
                "text/csv; charset=utf-8",
                {
                    "Content-Disposition": f'attachment; filename="{filename}"',
                    "Cache-Control": "no-store",
                },
            )

        # Halaman HTML terpisah
        if path in ("/", ""):
            return self._serve_static("index.html")
        if path in ("/admin", "/admin/"):
            return self._serve_static("admin.html")

        # File statis lain (styles.css, app.js, admin.js)
        return self._serve_static(path.lstrip("/"))

    def do_POST(self) -> None:
        parsed = urlparse(self.path)

        # Login Admin
        if parsed.path == "/api/admin/login":
            try:
                body = self._read_json_body()
                password = str(body.get("password", ""))
                expected = get_admin_password()
                if not hmac.compare_digest(password.encode("utf-8"), expected.encode("utf-8")):
                    return self._send_json(401, {"ok": False, "error": "Password admin salah."})
                token = create_session()
                cookie_hdr = (
                    f"{SESSION_COOKIE_NAME}={token}; HttpOnly; SameSite=Lax; "
                    f"Path=/; Max-Age={SESSION_TTL_SECONDS}"
                )
                return self._send_json(
                    200,
                    {"ok": True, "authenticated": True},
                    extra_headers={"Set-Cookie": cookie_hdr},
                )
            except ValueError as exc:
                return self._send_json(400, {"ok": False, "error": str(exc)})

        # Logout Admin
        if parsed.path == "/api/admin/logout":
            revoke_session(self._get_session_token())
            cookie_hdr = f"{SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0"
            return self._send_json(
                200,
                {"ok": True, "authenticated": False},
                extra_headers={"Set-Cookie": cookie_hdr},
            )

        # Submit Kuesioner (PUBLIK untuk responden — TIDAK mengembalikan hasil/skor/rekap!)
        if parsed.path != "/api/submit":
            return self._send_json(404, {"ok": False, "error": "Endpoint tidak ditemukan."})

        try:
            body = self._read_json_body()
            tanggal = str(body.get("tanggal", "")).strip()
            nama = str(body.get("nama", "")).strip()
            pekerjaan = str(body.get("pekerjaan", "")).strip()
            unit = str(body.get("unit", "")).strip()
            usia_raw = body.get("usia")
            pilihan = body.get("pilihan")
            ratings = body.get("ratings")

            if not tanggal:
                raise ValueError("Hari/Tanggal wajib diisi.")
            if not nama:
                raise ValueError("Nama Operator/Responden wajib diisi.")
            if not pekerjaan:
                raise ValueError("Jenis Pekerjaan wajib diisi.")
            if len(nama) > 100 or len(pekerjaan) > 100 or len(unit) > 100:
                raise ValueError("Teks identitas terlalu panjang (maks. 100 karakter).")

            try:
                usia = int(usia_raw)
            except (TypeError, ValueError):
                raise ValueError("Usia harus berupa angka bulat.")
            if usia < 15 or usia > 80:
                raise ValueError("Usia harus berada pada rentang 15 sampai 80 tahun.")

            if not isinstance(pilihan, list):
                raise ValueError("Pilihan perbandingan berpasangan tidak valid.")
            if not isinstance(ratings, dict):
                raise ValueError("Data rating indikator tidak valid.")

            calc = compute_nasa_tlx(pilihan, ratings)
            unit_display = f"{unit} - {pekerjaan}" if unit else pekerjaan
            submitted_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

            with DATA_LOCK:
                responses = load_responses()
                code = next_code(responses)
                entry = {
                    "code": code,
                    "tanggal": tanggal,
                    "nama": nama,
                    "pekerjaan": pekerjaan,
                    "unit": unit,
                    "unit_display": unit_display,
                    "usia": usia,
                    "pilihan": [str(x).strip().upper() for x in pilihan],
                    "ratings": calc["ratings"],
                    "weights": calc["weights"],
                    "products": calc["products"],
                    "pair_numbers": calc["pair_numbers"],
                    "selected_codes": calc["selected_codes"],
                    "total_product": calc["total_product"],
                    "score": calc["score"],
                    "category": calc["category"],
                    "submitted_at": submitted_at,
                }
                responses.append(entry)
                save_responses_atomic(responses)
                excel_ok, excel_msg = save_workbook_atomic(responses, EXCEL_FILE)
                summary = compute_summary(responses)

            if not excel_ok:
                print(f"[PERINGATAN EXCEL] {excel_msg}")
            sheets_status = forward_to_google_sheets(entry)
            if sheets_status.get("enabled") and not sheets_status.get("synced"):
                print(f"[PERINGATAN GOOGLE SHEETS] {sheets_status.get('error')}")

            # Kirim event real-time HANYA ke subscriber admin yang terautentikasi
            broadcast_event("new_response", {"entry": entry, "summary": summary})

            # Respons ke responden sengaja dibuat minimalis — tanpa skor, bobot, kategori, atau info file
            return self._send_json(
                201,
                {
                    "ok": True,
                    "message": "Terima kasih, jawaban kuesioner Anda telah berhasil disimpan.",
                },
            )
        except ValueError as exc:
            return self._send_json(400, {"ok": False, "error": str(exc)})
        except Exception as exc:
            print(f"[ERROR SUBMIT] {exc}")
            return self._send_json(500, {"ok": False, "error": "Gagal menyimpan jawaban. Silakan coba lagi."})

    def do_DELETE(self) -> None:
        parsed = urlparse(self.path)
        if not parsed.path.startswith("/api/responses/"):
            return self._send_json(404, {"ok": False, "error": "Endpoint tidak ditemukan."})

        if not self._require_admin():
            return

        code = parsed.path.removeprefix("/api/responses/").strip()
        if not code:
            return self._send_json(400, {"ok": False, "error": "Kode responden tidak valid."})

        with DATA_LOCK:
            responses = load_responses()
            new_list = [r for r in responses if r.get("code") != code]
            if len(new_list) == len(responses):
                return self._send_json(404, {"ok": False, "error": f"Responden {code} tidak ditemukan."})
            save_responses_atomic(new_list)
            excel_ok, excel_msg = save_workbook_atomic(new_list, EXCEL_FILE)
            summary = compute_summary(new_list)

        broadcast_event("deleted_response", {"code": code, "summary": summary})
        return self._send_json(
            200,
            {
                "ok": True,
                "deleted": code,
                "summary": summary,
                "excel": {"updated": excel_ok, "message": excel_msg},
            },
        )


def main() -> None:
    load_env_file()
    ensure_initial_files()
    port = int(os.environ.get("PORT", "5000"))
    host = os.environ.get("HOST", "0.0.0.0")
    using_default_pw = "ADMIN_PASSWORD" not in os.environ
    server = ThreadingHTTPServer((host, port), NasaTLXHandler)
    print("=" * 68)
    print("  KUESIONER NASA-TLX REAL-TIME WEB SERVER")
    print("=" * 68)
    print(f"  Form Responden  : http://localhost:{port}")
    print(f"  Panel Admin     : http://localhost:{port}/admin")
    if using_default_pw:
        print("  Password Admin  : admin123 (disarankan ubah via file .env)")
    else:
        print("  Password Admin  : (dibaca dari .env)")
    print(f"  File Excel live : {EXCEL_FILE}")
    print("  Tekan Ctrl+C untuk menghentikan server.")
    print("=" * 68)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer dihentikan.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
