# ==========================================
# SECTION: Imports
# ==========================================

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta
from functools import wraps

from flask import Blueprint, current_app, jsonify, request, session
from flask_mail import Message
from werkzeug.security import check_password_hash, generate_password_hash

from backend.config import mail
from backend.emails.utils import attach_logo, render_email_template
from backend.models import Admin, AdminLogin, db

# ==========================================
# SECTION: Blueprint
# ==========================================

admin_auth_bp = Blueprint("admin_auth", __name__, url_prefix="/api/admin")

# ==========================================
# SECTION: Konstanta
# ==========================================

OTP_TTL_MINUTES = 15
MAX_OTP_ATTEMPTS = 5

# ==========================================
# SECTION: Authentication
# ==========================================

# MEMASTIKAN AKUN ADMIN DEFAULT TERSEDIA
# Alur   : 1. memeriksa apakah tabel admin masih kosong.
#          2. jika ya, membuat satu akun admin default dari konfigurasi aplikasi.
# Output : satu baris data admin baru tersimpan ke database jika tabel admin sebelumnya kosong; tidak ada perubahan jika sudah ada admin.
# Guna   : app.py (dipanggil sekali saat aplikasi start).
def ensure_default_admin(app):
    with app.app_context():
        if Admin.query.first() is None:
            default_email = app.config.get("ADMIN_DEFAULT_EMAIL", "admin@example.com")
            default_password = app.config["ADMIN_DEFAULT_PASSWORD"]
            admin = Admin(
                email_admin=default_email,
                password_hash=generate_password_hash(default_password)
            )
            db.session.add(admin)
            db.session.commit()

# MEMBUAT HASH DARI KODE OTP
# Alur   : menerima kode OTP dalam bentuk teks, lalu menghitung hash SHA-256-nya agar kode asli tidak disimpan langsung di database.
# Output : string hash heksadesimal dari kode OTP.
# Guna   : fungsi admin_login_step1 dan admin_login_step2.
def _hash_code(code: str) -> str:
    return hashlib.sha256(code.encode("utf-8")).hexdigest()

# MENGIRIM EMAIL BERISI KODE OTP LOGIN ADMIN
# Alur   : 1. menyusun email dari template OTP beserta kode dan masa berlakunya.
#          2. melampirkan logo.
#          3. mengirimkan email tersebut ke alamat admin.
# Output : email OTP terkirim ke admin; kegagalan melampirkan logo diabaikan secara diam-diam agar tidak menghentikan pengiriman.
# Guna   : fungsi admin_login_step1.
def _send_otp_email(to_email, code):
    msg = Message(
        subject="Kode Verifikasi Login Admin - StunTrack",
        sender=("StunTrack", current_app.config["MAIL_DEFAULT_SENDER"]),
        recipients=[to_email],
    )
    msg.html = render_email_template("akun_login_admin.html", code=code, otp_ttl_minutes=OTP_TTL_MINUTES)
    try:
        attach_logo(msg)
    except Exception:
        pass
    mail.send(msg)

# MELINDUNGI ENDPOINT AGAR HANYA BISA DIAKSES ADMIN YANG SUDAH LOGIN
# Alur   : 1. membungkus view function dengan pengecekan session admin_id.
#          2. jika belum login, request langsung ditolak sebelum masuk ke view function aslinya.
# Output : decorator yang mengembalikan response 401 jika belum login, atau menjalankan view function asli jika sudah login.
# Guna   : dashboard_analytics.py dan dashboard_data.py (dipakai sebagai decorator pada setiap endpoint yang mewajibkan login admin).
def admin_required(view_func):
    @wraps(view_func)
    def wrapper(*args, **kwargs):
        if not session.get("admin_id"):
            return jsonify({"error": "Unauthorized. Silakan login sebagai admin."}), 401
        return view_func(*args, **kwargs)
    return wrapper

# ==========================================
# SECTION: Routes & API Logic
# ==========================================

# MEMPROSES LOGIN ADMIN TAHAP 1 (VALIDASI EMAIL & PASSWORD)
# Alur   : 1. memvalidasi email dan password dari request.
#          2. jika cocok, membuat kode OTP baru beserta sesi login sementara.
#          3. mengirimkan kode tersebut ke email admin.
# Output : 1. JSON berisi login_id, email admin yang disamarkan, dan lama berlaku OTP jika berhasil.
#          2. JSON pesan error jika kredensial salah atau pengiriman email gagal.
# Guna   : admin-login.js (dipanggil lewat fetch saat admin submit form login tahap 1).
@admin_auth_bp.route("/login", methods=["POST"])
def admin_login_step1():
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip()
    password = data.get("password") or ""
    if not email or not password:
        return jsonify({"error": "Email dan password wajib diisi"}), 400
    admin = Admin.query.filter(Admin.email_admin.ilike(email)).first()
    if not admin or not check_password_hash(admin.password_hash, password):
        return jsonify({"error": "Email atau password salah"}), 401
    login_id = secrets.token_urlsafe(24)
    code = f"{secrets.randbelow(1_000_000):06d}"
    expires_at = datetime.utcnow() + timedelta(minutes=OTP_TTL_MINUTES)
    otp = AdminLogin(
        id_login=login_id,
        id_admin=admin.id_admin,
        code_hash=_hash_code(code),
        expires_at=expires_at,
    )
    db.session.add(otp)
    db.session.commit()
    try:
        _send_otp_email(admin.email_admin, code)
    except Exception as e:
        return jsonify({"error": f"Gagal mengirim email verifikasi: {str(e)}"}), 500
    local, _, domain = admin.email_admin.partition("@")
    masked = (local[:2] + "***") if len(local) > 2 else (local[:1] + "***")
    masked_email = f"{masked}@{domain}"
    return jsonify({
        "message": "Kode verifikasi telah dikirim ke email admin.",
        "login_id": login_id,
        "masked_email": masked_email,
        "expires_in_minutes": OTP_TTL_MINUTES,
    }), 200

# MEMPROSES LOGIN ADMIN TAHAP 2 (VERIFIKASI KODE OTP)
# Alur   : 1. memvalidasi kode OTP terhadap sesi login (belum pernah dipakai, belum kedaluwarsa, belum melebihi batas percobaan, dan cocok dengan hash tersimpan).
#          2. jika valid, membuat session login admin.
# Output : 1. JSON berisi pesan sukses beserta email admin jika berhasil.
#          2. JSON pesan error sesuai kondisi yang tidak terpenuhi jika gagal.
# Guna   : admin-login.js (dipanggil lewat fetch saat admin submit kode OTP tahap 2).
@admin_auth_bp.route("/verify-otp", methods=["POST"])
def admin_login_step2():
    data = request.get_json(silent=True) or {}
    login_id = data.get("login_id") or ""
    code = (data.get("code") or "").strip()
    if not login_id or not code:
        return jsonify({"error": "login_id dan code wajib diisi"}), 400
    otp = AdminLogin.query.filter_by(id_login=login_id).first()
    if not otp:
        return jsonify({"error": "Sesi login tidak valid. Silakan login ulang."}), 400
    if otp.used_at is not None:
        return jsonify({"error": "Kode ini sudah digunakan. Silakan login ulang."}), 400
    if otp.expires_at < datetime.utcnow():
        return jsonify({"error": "Kode verifikasi kedaluwarsa. Silakan login ulang."}), 400
    if otp.attempts >= MAX_OTP_ATTEMPTS:
        return jsonify({"error": "Terlalu banyak percobaan. Silakan login ulang."}), 400
    if not hmac.compare_digest(_hash_code(code), otp.code_hash):
        otp.attempts += 1
        db.session.commit()
        sisa = MAX_OTP_ATTEMPTS - otp.attempts
        return jsonify({"error": f"Kode verifikasi salah. Sisa percobaan: {max(sisa, 0)}"}), 400
    otp.used_at = datetime.utcnow()
    admin = Admin.query.get(otp.id_admin)
    if admin:
        admin.last_login_at = datetime.utcnow()
    db.session.commit()
    admin = Admin.query.get(otp.id_admin)
    session.clear()
    session["admin_id"] = admin.id_admin
    session["admin_email"] = admin.email_admin
    session.permanent = True
    return jsonify({"message": "Login berhasil", "email": admin.email_admin}), 200

# MEMPROSES LOGOUT ADMIN
# Alur   : menghapus seluruh data session yang sedang aktif.
# Output : JSON berisi pesan logout berhasil.
# Guna   : admin-dashboard.js (dipanggil lewat fetch saat admin klik tombol logout).
@admin_auth_bp.route("/logout", methods=["POST"])
def admin_logout():
    session.clear()
    return jsonify({"message": "Logout berhasil"}), 200

# MEMERIKSA STATUS SESSION ADMIN
# Alur   : memeriksa apakah session menyimpan admin_id yang menandakan admin sedang login.
# Output : JSON berisi status login (dan email admin jika sedang login).
# Guna   : admin-login.js dan admin-dashboard.js (dipanggil lewat fetch untuk mengecek status login admin saat halaman dimuat).
@admin_auth_bp.route("/session", methods=["GET"])
def admin_session_check():
    if session.get("admin_id"):
        return jsonify({"logged_in": True, "email": session.get("admin_email")}), 200
    return jsonify({"logged_in": False}), 200