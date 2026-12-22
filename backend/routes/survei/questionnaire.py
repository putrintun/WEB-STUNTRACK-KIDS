# ==========================================
# SECTION: Imports
# ==========================================

from __future__ import annotations

import hashlib
import math
import os
import re
import secrets
import uuid
from datetime import date, datetime, timedelta
from urllib.parse import quote

from dateutil import parser
from dateutil.relativedelta import relativedelta
from flask import Blueprint, current_app, jsonify, redirect, request
from flask_mail import Message
from sqlalchemy import func

from backend.config import mail
from backend.emails.utils import attach_logo, render_email_template
from backend.models import (
    db,
    JawabanKuesioner,
    FaktorRisiko,
    IdentitasBalita,
    IdentitasOrangTua,
    KonfirmasiToken,
    Pengisian,
)
from backend.routes.main import (
    RIWAYAT_GONDOK_CONFIG,
    RIWAYAT_GONDOK_VALUES,
    build_comparison,
    translate_indonesian_date,
)

# ==========================================
# SECTION: Blueprint
# ==========================================

questionnaire_bp = Blueprint("questionnaire", __name__, url_prefix="/questionnaire")

# ==========================================
# SECTION: Reference Configuration
# ==========================================

from backend.data.reference_loader import (
    COEF_INTERCEPT,
    COEF_MEAN,
    COEF_STD,
    COEF_Y,
    ITEM_BY_ID,
    KUESIONER_ITEMS_WITH_INDIKATOR,
    STATUS_RISIKO_CONFIG,
    SKALA_PENGISIAN,
    SRS_MAPPING as _SRS_MAPPING,
    STATUS_PERTUMBUHAN_CONFIG,
    STATUS_PERTUMBUHAN_LABELS,
    VARIABLE_BY_ID,
    tbu_boys,
    tbu_girls,
)

# Batas wajar tinggi badan (cm) untuk validasi input, mengacu rentang TB balita 0-5 tahun
TB_MIN = 40.0
TB_MAX = 130.0
# Batas wajar berat badan (kg) untuk validasi input, mengacu rentang BB balita 0-5 tahun
BB_MIN = 1.0
BB_MAX = 40.0
# Usia maksimum balita yang bisa didaftarkan (60 bulan = 5 tahun, sesuai definisi balita)
MAX_AGE_MONTHS = 60
# Jumlah maksimum data balita yang boleh diisi dalam satu kali pengisian kuesioner
MAX_BALITA_PER_PENGISIAN = 4

# Cache sementara untuk metadata item kuesioner, diisi saat pertama kali dibutuhkan
_ITEM_META_CACHE = None

# ==========================================
# SECTION: Identitas Orang Tua
# ==========================================

# MENGECEK EMAIL: APAKAH SUDAH TERDAFTAR, SEKALIAN AMBIL DATA ORANG TUA & BALITANYA
# Alur   : 1. cari orang tua berdasarkan email yang dikirim.
#          2. kalau ketemu, ambil semua balita milik orang tua tersebut.
# Output : 1. email ditemukan - JSON data orang tua beserta daftar balitanya.
#          2. email tidak ditemukan - JSON exists: false.
# Guna   : questionnaire.js.
@questionnaire_bp.route("/identitas_orang_tua/check_email/<email>", methods=["GET"])
def check_email(email):
    orang_tua = IdentitasOrangTua.query.filter(
        IdentitasOrangTua.email.ilike(email)
    ).first()
    if orang_tua:
        balitas = IdentitasBalita.query.filter_by(
            id_orang_tua=orang_tua.id_orang_tua
        ).all()
        children = []
        for b in balitas:
            children.append(
                {
                    "id_balita": b.id_balita,
                    "nama_balita": b.nama_balita,
                    "jenis_kelamin": b.jenis_kelamin,
                    "tanggal_lahir": str(b.tanggal_lahir),
                }
            )
        return jsonify(
            {
                "exists": True,
                "parent": {
                    "id_orang_tua": orang_tua.id_orang_tua,
                    "nama_orang_tua": orang_tua.nama_orang_tua,
                    "tanggal_lahir": str(orang_tua.tanggal_lahir),
                    "pekerjaan": orang_tua.pekerjaan,
                    "alamat": orang_tua.alamat,
                    "pendidikan": orang_tua.pendidikan,
                    "email": orang_tua.email,
                    "riwayat_gondok": orang_tua.riwayat_gondok,
                },
                "children": children,
            }
        )
    else:
        return jsonify({"exists": False})

# MENYIMPAN DATA ORANG TUA (BUAT BARU ATAU UPDATE KALAU SUDAH ADA)
# Alur   : 1. cek field wajib (tanggal lahir, pekerjaan, alamat, pendidikan, email, riwayat gondok) sudah terisi.
#          2. validasi format email dan tanggal lahirnya.
#          3. cek apakah orang tua dengan email & tanggal lahir yang sama sudah pernah didaftarkan.
#          4. kalau sudah ada, update datanya; kalau belum ada, buat data baru.
# Output : 1. berhasil - JSON pesan sukses beserta id_orang_tua.
#          2. gagal validasi - JSON pesan error.
# Guna   : questionnaire.js.
@questionnaire_bp.route("/identitas_orang_tua", methods=["POST"])
def create_parent_identity():
    data = request.get_json(silent=True) or {}
    try:
        required_fields = [
            "tanggal_lahir",
            "pekerjaan",
            "alamat",
            "pendidikan",
            "email",
            "riwayat_gondok",
        ]
        for field in required_fields:
            if field not in data or not data[field]:
                return (
                    jsonify(
                        {"error": f"Field {field} is required and cannot be empty"}
                    ),
                    400,
                )
        if "nama_orang_tua" not in data or not data["nama_orang_tua"]:
            data["nama_orang_tua"] = "ANONIM"
        email = data["email"].strip()
        if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
            return jsonify({"error": "Format email tidak valid"}), 400
        data["email"] = email
        if data["riwayat_gondok"] not in RIWAYAT_GONDOK_VALUES:
            allowed = ", ".join(RIWAYAT_GONDOK_VALUES.keys())
            return jsonify({"error": f"riwayat_gondok must be one of: {allowed}"}), 400
        try:
            tanggal_lahir_obj = parser.parse(data["tanggal_lahir"]).date()
        except (TypeError, ValueError, OverflowError):
            return jsonify({"error": "tanggal_lahir format invalid"}), 400
        if tanggal_lahir_obj > date.today():
            return (
                jsonify({"error": "tanggal_lahir tidak boleh berada di masa depan"}),
                400,
            )
        new_orang_tua = IdentitasOrangTua(
            nama_orang_tua=data.get("nama_orang_tua") or "ANONIM",
            tanggal_lahir=tanggal_lahir_obj,
            pekerjaan=data["pekerjaan"],
            alamat=data["alamat"],
            pendidikan=data["pendidikan"],
            email=data["email"],
            riwayat_gondok=data["riwayat_gondok"],
        )
        existing_by_email_dob = IdentitasOrangTua.query.filter(
            IdentitasOrangTua.email.ilike(new_orang_tua.email),
            IdentitasOrangTua.tanggal_lahir == new_orang_tua.tanggal_lahir,
        ).first()
        if existing_by_email_dob:
            existing_by_email_dob.nama_orang_tua = new_orang_tua.nama_orang_tua
            existing_by_email_dob.pekerjaan = new_orang_tua.pekerjaan
            existing_by_email_dob.alamat = new_orang_tua.alamat
            existing_by_email_dob.pendidikan = new_orang_tua.pendidikan
            existing_by_email_dob.riwayat_gondok = new_orang_tua.riwayat_gondok
            db.session.commit()
            return (
                jsonify(
                    {
                        "message": "Orang tua updated successfully",
                        "id_orang_tua": existing_by_email_dob.id_orang_tua,
                    }
                ),
                200,
            )
        db.session.add(new_orang_tua)
        db.session.commit()
        return (
            jsonify(
                {
                    "message": "Orang tua created successfully",
                    "id_orang_tua": new_orang_tua.id_orang_tua,
                }
            ),
            201,
        )
    except Exception:
        db.session.rollback()
        current_app.logger.exception("Gagal membuat orang tua")
        return jsonify({"error": "Gagal menyimpan data orang tua"}), 500

# MEMPERBARUI DATA ORANG TUA YANG SUDAH ADA
# Alur   : 1. cari orang tua berdasarkan id_orang_tua.
#          2. validasi field yang dikirim (riwayat gondok & tanggal lahir).
#          3. simpan perubahannya ke database.
# Output : 1. berhasil - JSON pesan sukses.
#          2. gagal validasi - JSON pesan error.
# Guna   : questionnaire.js.
@questionnaire_bp.route("/identitas_orang_tua/<id_orang_tua>", methods=["PUT"])
def update_parent_identity(id_orang_tua):
    orang_tua = IdentitasOrangTua.query.get_or_404(id_orang_tua)
    data = request.get_json(silent=True) or {}
    try:
        if (
            "riwayat_gondok" in data
            and data["riwayat_gondok"] not in RIWAYAT_GONDOK_VALUES
        ):
            allowed = ", ".join(RIWAYAT_GONDOK_VALUES.keys())
            return jsonify({"error": f"riwayat_gondok must be one of: {allowed}"}), 400
        if "tanggal_lahir" in data:
            try:
                parser.parse(data["tanggal_lahir"]).date()
            except (TypeError, ValueError, OverflowError):
                return jsonify({"error": "tanggal_lahir format invalid"}), 400
        orang_tua.nama_orang_tua = data.get("nama_orang_tua", orang_tua.nama_orang_tua)
        orang_tua.pekerjaan = data.get("pekerjaan", orang_tua.pekerjaan)
        orang_tua.alamat = data.get("alamat", orang_tua.alamat)
        orang_tua.pendidikan = data.get("pendidikan", orang_tua.pendidikan)
        orang_tua.riwayat_gondok = data.get("riwayat_gondok", orang_tua.riwayat_gondok)
        db.session.commit()
        return jsonify({"message": "Orang tua updated successfully"})
    except Exception as e:
        db.session.rollback()
        return jsonify({"error": f"Failed to update orang tua: {str(e)}"}), 500

# ==========================================
# SECTION: Penghapusan Data
# ==========================================

# [request_delete] AMBIL EMAIL DARI REQUEST YANG DIKIRIM USER
# Alur   : baca body request punya user, entah dia kirim dalam bentuk JSON atau form, lalu samakan jadi dictionary biasa.
# Output : dictionary data request (misalnya berisi email yang diketik user).
# Guna   : request_delete.
def _get_request_data():
    if request.is_json:
        return request.get_json() or {}
    return request.form.to_dict() or {}

# [request_delete] & [confirm_delete] UBAH TOKEN JADI HASH BIAR AMAN DISIMPAN
# Alur   : ubah token acak menjadi hash SHA-256, supaya yang tersimpan di database bukan token aslinya.
# Output : string hash dari token.
# Guna   : request_delete (waktu bikin & simpan token baru) dan confirm_delete (waktu mencocokkan token dari link email dengan yang tersimpan).
def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()

# [request_delete] SUSUN ALAMAT WEBSITE UNTUK LINK DI EMAIL
# Alur   : pakai APP_BASE_URL kalau sudah diatur di server, kalau belum ambil dari alamat request yang sedang jalan.
# Output : alamat dasar website (tanpa garis miring di akhir), dipakai buat nyusun link konfirmasi.
# Guna   : dipakai 2x - _send_confirmation_email (lewat request_delete) dan send_email_consolidated.
def _get_base_url() -> str:
    override = os.environ.get("APP_BASE_URL")
    if override:
        return override.rstrip("/")
    return request.host_url.rstrip("/")

# [request_delete] BIKIN DAN KIRIM EMAIL KONFIRMASINYA
# Alur   : susun isi email dari template, tempel logo, lalu kirim ke email orang tua. Dibikin general (terima template_name & subject) biar bisa dipakai ulang buat jenis email konfirmasi lain.
# Output : tidak ada (efeknya langsung kirim email).
# Guna   : request_delete.
def _send_confirmation_email(template_name, subject, orang_tua, confirm_url):
    msg = Message(
        subject=subject,
        sender=("StunTrack", current_app.config["MAIL_DEFAULT_SENDER"]),
        recipients=[orang_tua.email],
    )
    msg.html = render_email_template(
        template_name,
        nama_orang_tua=orang_tua.nama_orang_tua or "Orang Tua",
        email=orang_tua.email,
        confirm_url=confirm_url,
    )
    try:
        attach_logo(msg)
        mail.send(msg)
    except Exception:
        pass

# ORKESTRATOR: MEMPROSES PERMINTAAN HAPUS AKUN DARI FORM
# Alur   : 1. ambil email dari request (_get_request_data), cari akunnya.
#          2. bikin token acak, simpan hash-nya ke database (_hash_token) dengan batas waktu 2 jam.
#          3. susun link konfirmasi pakai base url (_get_base_url).
#          4. kirim email berisi link itu (_send_confirmation_email).
# Output : JSON berisi status permintaan penghapusan (selalu pesan yang sama, biar orang tidak bisa nebak email mana yang terdaftar).
# Guna   : questionnaire.js.
@questionnaire_bp.route("/request-delete", methods=["POST"])
def request_delete():
    data = _get_request_data()
    email = (data.get("email") or "").strip()
    if not email:
        return jsonify({"error": "email is required"}), 400
    orang_tua = IdentitasOrangTua.query.filter(
        IdentitasOrangTua.email.ilike(email)
    ).first()
    if not orang_tua:
        return (
            jsonify({"message": "Jika data ditemukan, email konfirmasi akan dikirim."}),
            200,
        )
    token = secrets.token_urlsafe(32)
    expires_at = datetime.utcnow() + timedelta(minutes=15)
    record = KonfirmasiToken(
        email=orang_tua.email,
        token_hash=_hash_token(token),
        expires_at=expires_at,
    )
    db.session.add(record)
    db.session.commit()
    confirm_url = (
        f"{_get_base_url()}/questionnaire/confirm-delete/{record.token_hash}?token={token}"
    )
    _send_confirmation_email(
        "akun_hapus_data.html",
        "Konfirmasi Penghapusan Data - StunTrack",
        orang_tua,
        confirm_url,
    )
    return (
        jsonify({"message": "Jika data ditemukan, email konfirmasi akan dikirim."}),
        200,
    )

# [confirm_delete] HAPUS SEMUA DATA YANG NEMPEL KE ORANG TUA INI
# Alur   : 1. hapus semua detail faktor risiko milik pengisian-pengisian balitanya.
#          2. hapus semua data pengisian milik balitanya.
#          3. hapus data balitanya.
#          4. hapus data orang tuanya sendiri.
# Output : tidak ada, efeknya langsung menghapus data dari database.
# Guna   : confirm_delete.
def _purge_parent_hierarchy(orang_tua_id: str):
    balitas = IdentitasBalita.query.filter_by(id_orang_tua=orang_tua_id).all()
    balita_ids = [b.id_balita for b in balitas]
    pengisians = (
        Pengisian.query.filter(Pengisian.id_balita.in_(balita_ids)).all()
        if balita_ids
        else []
    )
    pengisian_ids = [p.id_pengisian for p in pengisians]
    if pengisian_ids:
        details = JawabanKuesioner.query.filter(
            JawabanKuesioner.id_pengisian.in_(pengisian_ids)
        ).all()
        for d in details:
            db.session.delete(d)
    for p in pengisians:
        db.session.delete(p)
    for b in balitas:
        db.session.delete(b)
    orang_tua = IdentitasOrangTua.query.get(orang_tua_id)
    if orang_tua:
        db.session.delete(orang_tua)
    db.session.commit()

# ORKESTRATOR: MENGONFIRMASI LINK DARI EMAIL LALU BENERAN MENGHAPUS AKUNNYA
# Alur   : 1. cek token dari link itu valid, belum kadaluarsa, dan belum pernah dipakai.
#          2. cari akun orang tua yang cocok dengan token tersebut.
#          3. hapus semua data turunannya lewat _purge_parent_hierarchy.
#          4. arahkan (redirect) pengguna balik ke halaman utama.
# Output : 1. berhasil - redirect ke halaman utama dengan status delete_success.
#          2. gagal (token invalid/kadaluarsa) - redirect ke halaman utama dengan status delete_error.
# Guna   : diakses lewat link konfirmasi yang dikirim ke email orang tua.
@questionnaire_bp.route("/confirm-delete/<token_hash>", methods=["GET"])
def confirm_delete(token_hash):
    token = request.args.get("token") or ""
    if not token:
        return redirect("/?delete_error=invalid")
    record = KonfirmasiToken.query.filter_by(token_hash=token_hash).first()
    if not record:
        return redirect("/?delete_error=invalid")
    if record.used_at is not None:
        orang_tua = IdentitasOrangTua.query.filter(
            IdentitasOrangTua.email.ilike(record.email)
        ).first()
        deleted_email = orang_tua.email if orang_tua else ""
        return redirect(f"/?delete_success=1&email={quote(deleted_email)}")
    if record.expires_at < datetime.utcnow():
        return redirect("/?delete_error=expired")
    if _hash_token(token) != record.token_hash:
        return redirect("/?delete_error=invalid")
    record.used_at = datetime.utcnow()
    db.session.commit()
    orang_tua = IdentitasOrangTua.query.filter(
        IdentitasOrangTua.email.ilike(record.email)
    ).first()
    deleted_email = orang_tua.email if orang_tua else ""
    if orang_tua:
        _purge_parent_hierarchy(orang_tua.id_orang_tua)
    return redirect(f"/?delete_success=1&email={quote(deleted_email)}")

# ==========================================
# SECTION: Identitas Balita
# ==========================================

# MENYIMPAN DATA BALITA BARU
# Alur   : 1. cek field wajib (nama, tanggal lahir, jenis kelamin, id_orang_tua) dan validasi datanya.
#          2. cek apakah balita dengan nama & tanggal lahir yang sama sudah pernah didaftarkan orang tua ini.
#          3. kalau belum ada, buat data balita baru.
# Output : 1. sudah ada sebelumnya - JSON pesan "already exists" beserta id_balita yang lama.
#          2. baru dibuat - JSON pesan sukses beserta id_balita yang baru.
#          3. gagal validasi - JSON pesan error.
# Guna   : questionnaire.js.
@questionnaire_bp.route("/identitas_balita", methods=["POST"])
def create_child_identity():
    data = request.get_json()
    try:
        required_fields = [
            "nama_balita",
            "tanggal_lahir",
            "jenis_kelamin",
            "id_orang_tua",
        ]
        for field in required_fields:
            if field not in data or data[field] is None:
                return jsonify({"error": f"Field {field} is required"}), 400
        if data["jenis_kelamin"] not in ["Laki-laki", "Perempuan"]:
            return (
                jsonify({"error": 'jenis_kelamin must be "Laki-laki" or "Perempuan"'}),
                400,
            )
        try:
            tanggal = parser.parse(data["tanggal_lahir"]).date()
        except (TypeError, ValueError, OverflowError):
            return jsonify({"error": "tanggal_lahir format invalid"}), 400
        if tanggal > date.today():
            return (
                jsonify({"error": "tanggal_lahir tidak boleh berada di masa depan"}),
                400,
            )
        if not IdentitasOrangTua.query.get(data["id_orang_tua"]):
            return jsonify({"error": "id_orang_tua does not exist"}), 400
        age = relativedelta(date.today(), tanggal)
        if age.years > 5 or (age.years == 5 and age.months > 0):
            return jsonify({"error": "Usia balita maksimal 5 tahun"}), 400
        existing_balita = IdentitasBalita.query.filter(
            func.lower(IdentitasBalita.nama_balita) == data["nama_balita"].lower(),
            IdentitasBalita.tanggal_lahir == tanggal,
            IdentitasBalita.id_orang_tua == data["id_orang_tua"],
        ).first()
        if existing_balita:
            return (
                jsonify(
                    {
                        "message": "Balita already exists",
                        "id_balita": existing_balita.id_balita,
                    }
                ),
                200,
            )
        new_balita = IdentitasBalita(
            nama_balita=data["nama_balita"],
            tanggal_lahir=tanggal,
            jenis_kelamin=data["jenis_kelamin"],
            id_orang_tua=data["id_orang_tua"],
        )
        db.session.add(new_balita)
        db.session.commit()
        return (
            jsonify(
                {
                    "message": "Balita created successfully",
                    "id_balita": new_balita.id_balita,
                }
            ),
            201,
        )
    except Exception:
        db.session.rollback()
        return jsonify({"error": "Gagal menyimpan data balita"}), 500

# MENCARI ULANG DATA BALITA YANG SUDAH PERNAH DIISI
# Alur   : 1. terjemahkan tanggal lahir yang dikirim ke format yang bisa diparsing.
#          2. cari balita yang nama & tanggal lahirnya cocok, milik orang tua ini.
#          3. kalau ketemu, ambil juga data pengisian terakhirnya (kalau ada).
# Output : 1. ditemukan - JSON data balita beserta pengisian terakhirnya (kalau ada).
#          2. tidak ditemukan - JSON found: false.
# Guna   : questionnaire.js.
@questionnaire_bp.route("/identitas_balita/restore", methods=["GET"])
def restore_child_identity():
    id_orang_tua = request.args.get("id_orang_tua")
    nama = request.args.get("nama")
    tanggal_lahir = request.args.get("tanggal_lahir")
    if not id_orang_tua or not nama or not tanggal_lahir:
        return (
            jsonify({"error": "id_orang_tua, nama, and tanggal_lahir are required"}),
            400,
        )
    try:
        tanggal_parsed = parser.parse(translate_indonesian_date(tanggal_lahir)).date()
    except Exception as e:
        return jsonify({"error": f"Invalid tanggal_lahir format: {str(e)}"}), 400
    balita = IdentitasBalita.query.filter(
        func.lower(IdentitasBalita.nama_balita) == nama.strip().lower(),
        IdentitasBalita.tanggal_lahir == tanggal_parsed,
        IdentitasBalita.id_orang_tua == id_orang_tua,
    ).first()
    if not balita:
        return jsonify({"found": False})
    latest_pengisian = (
        Pengisian.query.filter_by(id_balita=balita.id_balita)
        .order_by(Pengisian.tanggal_pengisian.desc())
        .first()
    )
    return jsonify(
        {
            "found": True,
            "balita": {
                "id_balita": balita.id_balita,
                "nama_balita": balita.nama_balita,
                "tanggal_lahir": str(balita.tanggal_lahir),
                "jenis_kelamin": balita.jenis_kelamin,
                "id_orang_tua": balita.id_orang_tua,
            },
            "latest_pengisian": (
                {
                    "tb_balita": latest_pengisian.tb_balita,
                    "bb_balita": latest_pengisian.bb_balita,
                    "tanggal_pengisian": str(latest_pengisian.tanggal_pengisian),
                }
                if latest_pengisian
                else None
            ),
        }
    )

# ==========================================
# SECTION: Referensi Kuesioner
# ==========================================

# MENGAMBIL SEMUA PERTANYAAN KUESIONER
# Alur   : ambil daftar seluruh pertanyaan beserta label indikatornya dari data referensi.
# Output : JSON berisi seluruh pertanyaan kuesioner.
# Guna   : questionnaire.js.
@questionnaire_bp.route("", methods=["GET"])
def get_questionnaire():
    return jsonify(KUESIONER_ITEMS_WITH_INDIKATOR)

# MENGAMBIL DAFTAR SKALA JAWABAN
# Alur   : ambil daftar skala jawaban yang tersedia dari data referensi.
# Output : JSON berisi seluruh pilihan skala jawaban.
# Guna   : questionnaire.js.
@questionnaire_bp.route("/skala", methods=["GET"])
def get_submission_scale():
    return jsonify(SKALA_PENGISIAN)

# ==========================================
# SECTION: Validasi Pengisian Kuesioner
# ==========================================

# MENGECEK NILAI PENGUKURAN (TB/BB) VALID ATAU TIDAK
# Alur   : 1. ubah nilai yang dikirim jadi angka desimal (float).
#          2. pastikan angkanya masuk akal (bukan NaN/infinity).
#          3. pastikan angkanya ada di rentang minimum-maksimum yang diperbolehkan.
# Output : 1. valid - nilai pengukuran dalam bentuk float.
#          2. tidak valid - ValueError berisi pesan kenapa gagal.
# Guna   : create_submission.
def parse_measurement(value, field_name: str, minimum: float, maximum: float) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise ValueError(f"{field_name} harus berupa angka yang valid")
    if not math.isfinite(number):
        raise ValueError(f"{field_name} harus berupa angka yang valid")
    if not minimum <= number <= maximum:
        raise ValueError(
            f"{field_name} harus berada pada rentang {minimum:g}-{maximum:g}"
        )
    return number

# MEMASTIKAN TINGGI BADAN TIDAK MENYUSUT DIBANDING PENGISIAN SEBELUMNYA
# Alur   : 1. kumpulkan tinggi badan dari pengisian-pengisian sebelumnya yang usianya lebih muda dari sekarang.
#          2. bandingkan tinggi badan sekarang dengan tinggi badan tertinggi dari riwayat itu.
# Output : 1. valid - tidak ada apa-apa (lolos).
#          2. tidak valid - ValueError kalau tinggi badan sekarang lebih kecil dari riwayat.
# Guna   : create_submission.
def validate_height_history(balita, current_height: float, today: date | None = None) -> None:
    today = today or date.today()
    current_age = calculate_age_in_months(balita.tanggal_lahir, today)
    previous = Pengisian.query.filter_by(id_balita=balita.id_balita).all()
    previous_heights = []
    for record in previous:
        age_at_record = calculate_age_in_months(
            balita.tanggal_lahir, record.tanggal_pengisian
        )
        if age_at_record < current_age and record.tb_balita is not None:
            previous_heights.append(record.tb_balita)
    if previous_heights and current_height < max(previous_heights):
        raise ValueError("Tinggi badan tidak boleh lebih kecil dari pengukuran sebelumnya")

# MENGHITUNG USIA BALITA DALAM BULAN
# Alur   : hitung selisih tahun & bulan antara tanggal lahir dan tanggal acuan, lalu dibatasi maksimal 60 bulan.
# Output : usia dalam bulan (angka bulat).
# Guna   : dipakai di banyak tempat - validate_height_history, validate_child_age, dan check_submission_age.
def calculate_age_in_months(birth_date, current_date=None):
    if current_date is None:
        current_date = datetime.now().date()
    delta = relativedelta(current_date, birth_date)
    age_months = delta.years * 12 + delta.months
    return min(age_months, 60)

# MEMVALIDASI USIA BALITA DARI TANGGAL LAHIRNYA
# Alur   : 1. pastikan tanggal lahir tidak di masa depan.
#          2. hitung usia balita dalam bulan tanpa dibatasi 60 (calculate_age_in_months membatasi hasilnya maksimal 60, sehingga tidak bisa dipakai untuk mendeteksi usia di atas 5 tahun).
#          3. pastikan usianya tidak lebih dari 5 tahun.
# Output : 1. valid - usia balita dalam bulan.
#          2. tidak valid - ValueError berisi alasan gagal.
# Guna   : create_submission dan check_submission_age.
def validate_child_age(balita, today: date | None = None) -> int:
    today = today or date.today()
    if balita.tanggal_lahir > today:
        raise ValueError("Tanggal lahir balita tidak boleh berada di masa depan")
    delta = relativedelta(today, balita.tanggal_lahir)
    age_months = delta.years * 12 + delta.months
    if age_months > MAX_AGE_MONTHS:
        raise ValueError("Usia balita maksimal 5 tahun")
    return age_months

# MEMVALIDASI JAWABAN KUESIONER YANG DIKIRIM
# Alur   : 1. pastikan detail berbentuk daftar dan tidak kosong, tiap itemnya berbentuk object.
#          2. pastikan tidak ada id_item yang kosong atau dikirim dobel.
#          3. pastikan semua pertanyaan wajib terjawab dan tidak ada id_item asing.
#          4. pastikan tiap id_skala jawabannya termasuk skala yang valid.
# Output : 1. valid - tidak ada apa-apa (lolos).
#          2. tidak valid - ValueError berisi alasan gagal.
# Guna   : create_submission.
def validate_details(details: list[dict]) -> None:
    if not isinstance(details, list) or not details:
        raise ValueError("details harus berupa daftar dan tidak boleh kosong")
    if any(not isinstance(detail, dict) for detail in details):
        raise ValueError("Setiap detail jawaban harus berupa object")
    submitted_ids = [str(detail.get("id_item", "")).strip() for detail in details]
    if any(not item_id for item_id in submitted_ids):
        raise ValueError("Setiap detail wajib memiliki id_item")
    if len(submitted_ids) != len(set(submitted_ids)):
        raise ValueError("Tidak boleh ada id_item yang dikirim lebih dari sekali")
    expected_items = set(ITEM_BY_ID)
    submitted_set = set(submitted_ids)
    missing = expected_items - submitted_set
    unknown = submitted_set - expected_items
    if unknown:
        raise ValueError("Terdapat item kuesioner yang tidak valid")
    if missing:
        raise ValueError("Semua pertanyaan kuesioner wajib dijawab")
    valid_scales = {row["id_skala"] for row in SKALA_PENGISIAN}
    for detail in details:
        try:
            scale_id = int(detail.get("id_skala"))
        except (TypeError, ValueError):
            raise ValueError("id_skala harus berupa angka yang valid")
        if scale_id not in valid_scales:
            raise ValueError("Terdapat skala jawaban yang tidak valid")

# ==========================================
# SECTION: Perhitungan Status Pertumbuhan
# ==========================================

# MENGHITUNG Z-SCORE TINGGI BADAN PER USIA (TB/U) SESUAI STANDAR WHO
# Alur   : 1. ambil parameter LMS (L, M, S) sesuai jenis kelamin dan usia balita dalam bulan.
#          2. hitung z-score-nya pakai rumus LMS dari WHO.
# Output : nilai z-score TB/U (angka desimal).
# Guna   : create_submission.
def calculate_zscore_height(tb, month, gender):
    if gender == 'Laki-laki':
        data = tbu_boys.get(month)
    elif gender == 'Perempuan':
        data = tbu_girls.get(month)
    else:
        raise ValueError("Invalid gender")
    if data is None:
        raise ValueError(f"No data for month {month}")
    L = data['L']
    M = data['M']
    S = data['S']
    if L == 0:
        z = (tb / M - 1) / S
    else:
        z = (((tb / M) ** L) - 1) / (L * S)
    return round(z, 2)

# MENERJEMAHKAN Z-SCORE TB/U JADI STATUS PERTUMBUHAN (MISAL: NORMAL, PENDEK)
# Alur   : cocokkan nilai z-score dengan rentang aturan yang ada di data status_pertumbuhan.json.
# Output : nama status pertumbuhan sesuai rentang z-score-nya.
# Guna   : create_submission.
def classify_stunting(zscore):
    for rule in STATUS_PERTUMBUHAN_CONFIG['statuses']:
        lower_ok = rule.get('zscore_min') is None or (zscore >= rule['zscore_min'] if rule.get('zscore_min_inclusive', False) else zscore > rule['zscore_min'])
        upper_ok = rule.get('zscore_max') is None or (zscore <= rule['zscore_max'] if rule.get('zscore_max_inclusive', False) else zscore < rule['zscore_max'])
        if lower_ok and upper_ok:
            return rule['label']
    raise ValueError(f'Z-score pertumbuhan tidak dapat diklasifikasikan: {zscore}')

# ==========================================
# SECTION: Prediksi, Kategori, dan Faktor Risiko
# ==========================================

# MEMETAKAN TIAP ITEM PERTANYAAN KE VARIABEL MODEL (X1-X10)
# Alur   : kalau cache-nya belum ada, bangun dulu dari data referensi kuesioner_instrumen, lalu simpan ke cache biar tidak dihitung ulang tiap kali dipanggil.
# Output : dict metadata tiap item (variabel & indikatornya).
# Guna   : _compute_composite_scores.
def _get_item_meta():
    global _ITEM_META_CACHE
    if _ITEM_META_CACHE is None:
        from backend.data.reference_loader import KUESIONER_ITEMS
        _ITEM_META_CACHE = {
            item["id_item"]: {
                "var": item["id_variabel"],
                "id_indikator": item["id_indikator"],
                "notebook_item": item["id_item"],
            }
            for item in KUESIONER_ITEMS
        }
    return _ITEM_META_CACHE

# MENGUBAH SKOR JAWABAN MENTAH JADI SKOR SRS
# Alur   : cari skor SRS untuk item & skala jawaban tersebut di parameter_model.json.
# Output : skor SRS untuk satu item pertanyaan.
# Guna   : _compute_composite_scores dan create_submission.
def _item_srs_value(nb_item, raw_skala):
    if nb_item not in _SRS_MAPPING:
        return float(raw_skala)
    return float(_SRS_MAPPING[nb_item][str(int(raw_skala))])

# MENGHITUNG SKOR KOMPOSIT TIAP VARIABEL (X1-X10) DARI JAWABAN KUESIONER
# Alur   : 1. petakan tiap jawaban ke variabelnya masing-masing (pakai _get_item_meta).
#          2. ubah tiap skor jawaban jadi skor SRS (pakai _item_srs_value).
#          3. kelompokkan skor SRS per variabel, lalu hitung rata-ratanya.
# Output : dict skor komposit untuk variabel X1 sampai X10.
# Guna   : create_submission.
def _compute_composite_scores(details):
    meta = _get_item_meta()
    values_per_var = {f'X{i}': [] for i in range(1, 11)}
    for d in details:
        db_item = str(d['id_item'])
        raw_skala = int(d['id_skala'])
        info = meta.get(db_item)
        if not info or info['var'] not in values_per_var:
            continue
        values_per_var[info['var']].append(_item_srs_value(info['notebook_item'], raw_skala))
    return {
        var: (sum(vals) / len(vals) if vals else 0.0)
        for var, vals in values_per_var.items()
    }

# MENGHITUNG KONTRIBUSI TIAP VARIABEL KE PREDIKSI RISIKO
# Alur   : 1. standardisasi tiap skor komposit jadi z-score (pakai mean & std dari parameter_model.json).
#          2. kalikan z-score dengan koefisien variabelnya masing-masing buat dapat kontribusinya.
# Output : daftar kontribusi per variabel (skor komposit, z-score, dan nilai kontribusinya).
# Guna   : calculate_and_store_prediction.
def _calculate_risk_contribution(pengisian):
    skor_map = pengisian.skor_dict()
    hasil = []
    for var, koef in COEF_Y.items():
        skor_komposit = skor_map.get(var)
        mean = COEF_MEAN.get(var)
        std = COEF_STD.get(var)
        if skor_komposit is None or mean is None or not std:
            continue
        z_score = (skor_komposit - mean) / std
        hasil.append({
            'variable': var,
            'weighted': round(float(skor_komposit), 2),
            'z_score': round(float(z_score), 2),
            'kontribusi': round(float(koef * z_score), 2)
        })
    return hasil

# MENGHITUNG NILAI PREDIKSI RISIKO KESELURUHAN
# Alur   : jumlahkan intercept model dengan total kontribusi semua variabel risiko.
# Output : nilai prediksi risiko keseluruhan (dalam bentuk z-score).
# Guna   : calculate_and_store_prediction.
def _calculate_overall_prediction(kontribusi_risiko):
    total_kontribusi = sum(k['kontribusi'] for k in kontribusi_risiko)
    return float(COEF_INTERCEPT) + total_kontribusi

# MENERJEMAHKAN NILAI PREDIKSI JADI KATEGORI RISIKO (RENDAH/SEDANG/TINGGI)
# Alur   : cocokkan nilai prediksi dengan rentang aturan yang ada di data status_risiko.json.
# Output : dict kategori risiko yang sesuai (label, keterangan, warna, dst).
# Guna   : calculate_and_store_prediction.
def _classify_questionnaire_risk(y_pred_z):
    for row in STATUS_RISIKO_CONFIG['statuses']:
        lower_ok = row.get('min') is None or (y_pred_z >= row['min'] if row.get('min_inclusive', False) else y_pred_z > row['min'])
        upper_ok = row.get('max') is None or (y_pred_z <= row['max'] if row.get('max_inclusive', False) else y_pred_z < row['max'])
        if lower_ok and upper_ok:
            return row
    raise ValueError(f'Prediksi risiko tidak dapat diklasifikasikan: {y_pred_z}')

# ORKESTRATOR: MENGHITUNG PREDIKSI RISIKO LALU MENYIMPANNYA KE PENGISIAN
# Alur   : 1. hitung kontribusi tiap variabel risiko (_calculate_risk_contribution).
#          2. simpan z-score & kontribusi itu ke masing-masing FaktorRisiko.
#          3. hitung nilai prediksi keseluruhan (_calculate_overall_prediction).
#          4. tentukan kategori risikonya (_classify_questionnaire_risk).
#          5. bandingkan status pertumbuhan dengan kategori risiko (build_comparison).
#          6. simpan nilai prediksi, status risiko, dan hasil perbandingan ke pengisian.
# Output : hasil perbandingan (kalau ada); nilai prediksi & status risiko sudah tersimpan di objek pengisian.
# Guna   : create_submission.
def calculate_and_store_prediction(pengisian):
    kontribusi_risiko = _calculate_risk_contribution(pengisian)
    faktor_by_var = {f.id_variabel: f for f in pengisian.faktor_risikos}
    for item in kontribusi_risiko:
        faktor = faktor_by_var.get(item['variable'])
        if faktor:
            faktor.skor_zscore = item['z_score']
            faktor.kontribusi = item['kontribusi']
    y_pred_z = _calculate_overall_prediction(kontribusi_risiko)
    kategori = _classify_questionnaire_risk(y_pred_z)
    perbandingan = build_comparison(pengisian.status_pertumbuhan, kategori)
    pengisian.nilai_prediksi = round(y_pred_z, 2)
    pengisian.status_risiko = kategori['label']
    if perbandingan:
        pengisian.status_perbandingan = perbandingan['level']
    return perbandingan

# ==========================================
# SECTION: Pengisian Kuesioner
# ==========================================

# ORKESTRATOR: MENYIMPAN SATU PENGISIAN KUESIONER LENGKAP + HASIL ANALISISNYA
# Alur   : 1. validasi balitanya ada, validasi TB/BB, usia, riwayat tinggi badan, dan semua jawaban kuesioner.
#          2. cek jangan sampai balita ini sudah pernah isi di usia yang sama.
#          3. hitung status pertumbuhan (TB/U) dan skor komposit tiap variabel.
#          4. simpan data pengisian, faktor risiko per variabel, dan detail tiap jawaban.
#          5. hitung dan simpan snapshot prediksi risikonya (calculate_and_store_prediction).
# Output : 1. berhasil - JSON pesan sukses beserta id_pengisian.
#          2. sudah pernah isi di usia sama - JSON error 409 beserta id pengisian yang lama.
#          3. gagal validasi - JSON pesan error.
# Guna   : questionnaire.js.
@questionnaire_bp.route("/pengisian", methods=["POST"])
def create_submission():
    data = request.get_json(silent=True) or {}
    try:
        required_fields = ('id_balita', 'tb_balita', 'bb_balita', 'details')
        missing = [field for field in required_fields if data.get(field) is None]
        if missing:
            return jsonify({'error': f"Field {missing[0]} wajib diisi"}), 400
        balita = IdentitasBalita.query.get(data['id_balita'])
        if not balita:
            return jsonify({'error': 'Balita tidak ditemukan'}), 404
        tb = parse_measurement(data['tb_balita'], 'Tinggi badan', TB_MIN, TB_MAX)
        bb = parse_measurement(data['bb_balita'], 'Berat badan', BB_MIN, BB_MAX)
        age_months = validate_child_age(balita)
        validate_height_history(balita, tb)
        validate_details(data['details'])
        duplicate = Pengisian.query.filter_by(id_balita=balita.id_balita, usia_bulan=age_months).first()
        if duplicate:
            return jsonify({
                'error': 'Balita sudah memiliki pengisian pada usia saat ini',
                'duplicate_id': duplicate.id_pengisian,
            }), 409
        composite_scores = _compute_composite_scores(data['details'])
        nilai_tbu = calculate_zscore_height(tb, age_months, balita.jenis_kelamin)
        new_pengisian = Pengisian(
            id_pengisian=f"ANS-{uuid.uuid4().hex}",
            id_balita=balita.id_balita,
            tanggal_pengisian=datetime.now().date(),
            usia_bulan=age_months,
            tb_balita=tb,
            bb_balita=bb,
            nilai_tbu=nilai_tbu,
            status_pertumbuhan=classify_stunting(nilai_tbu),
        )
        db.session.add(new_pengisian)
        for id_variabel, skor in composite_scores.items():
            db.session.add(FaktorRisiko(
                id_pengisian=new_pengisian.id_pengisian,
                id_variabel=id_variabel,
                skor_komposit=skor,
            ))
        for detail in data['details']:
            db.session.add(JawabanKuesioner(
                id_pengisian=new_pengisian.id_pengisian,
                id_indikator=ITEM_BY_ID[str(detail['id_item']).strip()]['id_indikator'],
                id_item=str(detail['id_item']).strip(),
                id_skala=int(detail['id_skala']),
                skor_srs=_item_srs_value(str(detail['id_item']).strip(), int(detail['id_skala'])),
            ))
        db.session.flush()
        calculate_and_store_prediction(new_pengisian)
        db.session.commit()
        return jsonify({
            'message': 'Pengisian berhasil disimpan',
            'id_pengisian': new_pengisian.id_pengisian,
        }), 201
    except ValueError as exc:
        db.session.rollback()
        return jsonify({'error': str(exc)}), 400
    except Exception:
        db.session.rollback()
        current_app.logger.exception('Gagal membuat pengisian')
        return jsonify({'error': 'Gagal menyimpan pengisian'}), 500

# MENGAMBIL RIWAYAT SELURUH PENGISIAN MILIK SATU BALITA
# Alur   : 1. mencari seluruh pengisian milik balita dan mengurutkannya berdasarkan tanggal terbaru.
#          2. memeriksa keberadaan balita.
#          3. mengubah usia dalam bulan menjadi format teks dan menyusun data riwayat.
# Output : JSON berisi tanggal, umur, tinggi badan, berat badan, dan status pertumbuhan setiap pengisian.
# Guna   : questionnaire.js, summary.js, dan analysis.js.
@questionnaire_bp.route("/pengisian/balita/<id_balita>", methods=["GET"])
def get_submission_by_child(id_balita):
    pengisians = (
        Pengisian.query.filter_by(id_balita=id_balita)
        .order_by(Pengisian.tanggal_pengisian.desc())
        .all()
    )
    balita = IdentitasBalita.query.get(id_balita)
    if not balita:
        return jsonify({"error": "Balita not found"}), 404
    result = []
    for pengisian in pengisians:
        age_months = pengisian.usia_bulan
        age_years = math.floor(age_months / 12)
        age_remaining_months = age_months % 12
        age_str = (
            f"{age_years} tahun {age_remaining_months} bulan"
            if age_years > 0
            else f"{age_months} bulan"
        )
        result.append({
            "id_pengisian": pengisian.id_pengisian,
            "tanggal_pengisian": str(pengisian.tanggal_pengisian),
            "umur": age_str,
            "tb_balita": round(pengisian.tb_balita, 2)
            if pengisian.tb_balita is not None
            else None,
            "bb_balita": round(pengisian.bb_balita, 2)
            if pengisian.bb_balita is not None
            else None,
            "status_pertumbuhan": pengisian.status_pertumbuhan,
        })
    return jsonify(result)

# MENGECEK APAKAH BALITA SUDAH PERNAH ISI KUESIONER DI USIA SEKARANG
# Alur   : 1. cari balitanya, hitung usianya sekarang dalam bulan.
#          2. cek apakah sudah ada pengisian di usia tersebut.
#          3. hitung kapan jadwal pengisian berikutnya.
# Output : JSON berisi usia sekarang, status sudah/belum pernah isi, dan jadwal pengisian berikutnya.
# Guna   : questionnaire.js.
@questionnaire_bp.route("/pengisian/check-usia/<id_balita>", methods=["GET"])
def check_submission_age(id_balita):
    balita = IdentitasBalita.query.get(id_balita)
    if not balita:
        return jsonify({'error': 'Balita not found'}), 404
    today = datetime.now().date()
    age_months_now = calculate_age_in_months(balita.tanggal_lahir, today)
    duplicate = Pengisian.query.filter_by(id_balita=id_balita, usia_bulan=age_months_now).first()
    next_fill_age = min(age_months_now + 1, 60)
    next_fill_date = balita.tanggal_lahir + relativedelta(months=next_fill_age)
    result = {
        'id_balita': id_balita,
        'nama_balita': balita.nama_balita,
        'age_months_now': age_months_now,
        'has_duplicate': duplicate is not None,
        'next_fill_age': next_fill_age,
        'next_fill_date': str(next_fill_date),
    }
    if duplicate:
        result['duplicate'] = {
            'id_pengisian': duplicate.id_pengisian,
            'tanggal_pengisian': str(duplicate.tanggal_pengisian),
        }
    return jsonify(result)

# MENGHAPUS SATU DATA PENGISIAN
# Alur   : 1. cari pengisiannya, pastikan balitanya memang milik orang tua yang minta hapus.
#          2. hapus detail faktor risikonya dulu.
#          3. hapus data pengisiannya.
# Output : 1. berhasil - JSON pesan sukses.
#          2. bukan pemiliknya / gagal - JSON pesan error.
# Guna   : questionnaire.js.
@questionnaire_bp.route("/pengisian/<id_pengisian>", methods=["DELETE"])
def delete_submission(id_pengisian):
    pengisian = Pengisian.query.get_or_404(id_pengisian)
    data = request.get_json(silent=True) or {}
    parent_id = data.get('id_orang_tua') or request.args.get('id_orang_tua')
    if not parent_id:
        return jsonify({'error': 'id_orang_tua wajib diisi'}), 403
    balita = IdentitasBalita.query.get(pengisian.id_balita)
    if not balita or balita.id_orang_tua != parent_id:
        return jsonify({'error': 'Tidak berhak menghapus pengisian ini'}), 403
    try:
        JawabanKuesioner.query.filter_by(id_pengisian=id_pengisian).delete(synchronize_session=False)
        db.session.delete(pengisian)
        db.session.commit()
        return jsonify({'message': 'Pengisian dan detail terkait berhasil dihapus'})
    except Exception:
        db.session.rollback()
        current_app.logger.exception('Gagal menghapus pengisian %s', id_pengisian)
        return jsonify({'error': 'Gagal menghapus pengisian'}), 500

# ==========================================
# SECTION: Pengiriman Email Hasil Analisis
# ==========================================

# MENGIRIM EMAIL HASIL ANALISIS KE ORANG TUA
# Alur   : 1. validasi pengisian_ids dan email yang dikirim.
#          2. pastikan semua pengisian itu memang milik orang tua dengan email tersebut.
#          3. susun link ke halaman analisis (pakai _get_base_url).
#          4. kirim emailnya.
# Output : 1. berhasil - JSON pesan sukses.
#          2. gagal (data tidak ditemukan / bukan pemiliknya) - JSON pesan error.
# Guna   : questionnaire.js.
@questionnaire_bp.route("/pengisian/send-email", methods=["POST"])
def send_email_consolidated():
    data = request.get_json(silent=True) or {}
    pengisian_ids = data.get('pengisian_ids')
    email = (data.get('email') or '').strip()
    if not isinstance(pengisian_ids, list) or not pengisian_ids or not email:
        return jsonify({'error': 'pengisian_ids dan email wajib diisi'}), 400
    if len(pengisian_ids) > 4 or len(set(pengisian_ids)) != len(pengisian_ids):
        return jsonify({'error': 'Daftar pengisian tidak valid'}), 400
    try:
        orang_tua = IdentitasOrangTua.query.filter(IdentitasOrangTua.email.ilike(email)).first()
        if not orang_tua:
            return jsonify({'error': 'Orang tua tidak ditemukan'}), 404
        pengisians = Pengisian.query.filter(Pengisian.id_pengisian.in_(pengisian_ids)).all()
        by_id = {p.id_pengisian: p for p in pengisians}
        if len(by_id) != len(pengisian_ids):
            return jsonify({'error': 'Terdapat pengisian yang tidak ditemukan'}), 404
        balita = IdentitasBalita.query.filter(
            IdentitasBalita.id_balita.in_([p.id_balita for p in pengisians]),
            IdentitasBalita.id_orang_tua == orang_tua.id_orang_tua,
        ).all()
        balita_by_id = {b.id_balita: b for b in balita}
        if len(balita_by_id) != len({p.id_balita for p in pengisians}):
            return jsonify({'error': 'Pengisian tidak terkait dengan akun orang tua tersebut'}), 403
        names = [balita_by_id[p.id_balita].nama_balita for p in pengisians]
        if len(names) == 1:
            names_text = names[0]
        elif len(names) == 2:
            names_text = f'{names[0]} dan {names[1]}'
        else:
            names_text = ', '.join(names[:-1]) + f', dan {names[-1]}'
        analysis_url = f"{_get_base_url()}/analysis.html?id=" + '&id='.join(pengisian_ids)
        msg = Message(
            subject='Hasil Analisis Kesehatan Balita - StunTrack',
            sender=('StunTrack', current_app.config['MAIL_DEFAULT_SENDER']),
            recipients=[orang_tua.email],
        )
        msg.html = render_email_template(
            'hasil_prediksi.html',
            nama_orang_tua=orang_tua.nama_orang_tua or 'Orang Tua',
            balita_names=names_text,
            analysis_url=analysis_url,
        )
        attach_logo(msg)
        mail.send(msg)
        return jsonify({'message': 'Email berhasil dikirim'}), 200
    except Exception:
        current_app.logger.exception('Gagal mengirim email hasil analisis')
        return jsonify({'error': 'Gagal mengirim email hasil analisis'}), 500