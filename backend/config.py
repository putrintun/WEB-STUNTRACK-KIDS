# ==========================================
# SECTION: Imports
# ==========================================

import os
import secrets
from flask_mail import Mail
from dotenv import load_dotenv
from datetime import timedelta

load_dotenv()

# ==========================================
# SECTION: Helper Functions
# ==========================================

# MENGAMBIL ATAU MEMBUAT SECRET KEY FLASK
# Alur   : 1. memeriksa STUNTRACK_SECRET_KEY di .env, jika ada langsung dikembalikan.
#          2. jika kosong, mencetak warning bahwa session admin akan ke-reset tiap app di-restart, lalu generate secret key acak (hanya untuk sesi development ini saja).
# Output : string secret key (dari env var, atau hasil generate acak).
# Guna   : class Config (SECRET_KEY).
def _get_or_generate_secret_key() -> str:
    key = os.environ.get('STUNTRACK_SECRET_KEY')
    if key:
        return key
    print(
        "[WARNING] STUNTRACK_SECRET_KEY belum diset di .env -- memakai secret "
        "key acak untuk sesi kali ini saja. Session admin akan ke-reset tiap "
        "app di-restart. Tambahkan STUNTRACK_SECRET_KEY ke file .env untuk "
        "produksi (lihat .env.example)."
    )
    return secrets.token_hex(32)

# MENGAMBIL ATAU MEMBUAT PASSWORD ADMIN DEFAULT
# Alur   : 1. memeriksa STUNTRACK_ADMIN_PASSWORD di .env, jika ada langsung dikembalikan.
#          2. jika kosong, generate password acak lalu mencetaknya SEKALI ke terminal saat app pertama kali dijalankan.
# Output : string password admin (dari env var, atau hasil generate acak).
# Guna   : class Config (ADMIN_DEFAULT_PASSWORD).
def _get_or_generate_admin_password() -> str:
    password = os.environ.get('STUNTRACK_ADMIN_PASSWORD')
    if password:
        return password
    generated = secrets.token_urlsafe(12)
    print(
        "[WARNING] STUNTRACK_ADMIN_PASSWORD belum diset di .env -- password "
        f"admin default di-generate otomatis: {generated}\n"
        "          Catat password ini sekarang, atau set STUNTRACK_ADMIN_PASSWORD "
        "di .env supaya tetap sama tiap restart (lihat .env.example)."
    )
    return generated

# ==========================================
# SECTION: Konfigurasi Flask (Class Config)
# ==========================================

class Config:
    SQLALCHEMY_DATABASE_URI = 'sqlite:///' + os.path.join(os.path.dirname(__file__), 'StunTrack.db')
    SQLALCHEMY_TRACK_MODIFICATIONS = False

    SECRET_KEY = _get_or_generate_secret_key()

    ADMIN_DEFAULT_EMAIL = os.environ.get('STUNTRACK_ADMIN_EMAIL', 'admin@example.com')
    ADMIN_DEFAULT_PASSWORD = _get_or_generate_admin_password()

    PERMANENT_SESSION_LIFETIME = timedelta(hours=8)
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = 'Lax'
    SESSION_COOKIE_SECURE = os.environ.get('STUNTRACK_COOKIE_SECURE', '0') == '1'

    MAIL_SERVER = 'smtp.gmail.com'
    MAIL_PORT = 587
    MAIL_USE_TLS = True
    MAIL_USE_SSL = False
    MAIL_USERNAME = os.environ.get('STUNTRACK_MAIL_USERNAME', '')
    MAIL_PASSWORD = os.environ.get('STUNTRACK_MAIL_PASSWORD', '')
    MAIL_DEFAULT_SENDER = os.environ.get('STUNTRACK_MAIL_USERNAME', '')

    CONTACT_NOTIFICATION_EMAIL = os.environ.get('STUNTRACK_CONTACT_EMAIL') or MAIL_USERNAME

    if not MAIL_USERNAME or not MAIL_PASSWORD:
        print(
            "[WARNING] STUNTRACK_MAIL_USERNAME / STUNTRACK_MAIL_PASSWORD belum diset "
            "di .env -- pengiriman email (OTP login admin, hasil analisis, dll) akan "
            "gagal sampai ini diisi. Lihat .env.example."
        )

# ==========================================
# SECTION: Instance Global
# ==========================================

mail = Mail()