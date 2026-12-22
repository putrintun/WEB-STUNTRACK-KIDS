# ==========================================
# SECTION: Imports
# ==========================================

import re
from dateutil import parser as date_parser
from dateutil.relativedelta import relativedelta
from flask import Blueprint, jsonify, request

from backend.models import (
    db,
    JawabanKuesioner,
    IdentitasBalita,
    IdentitasOrangTua,
    Pengisian,
)
from backend.data.reference_loader import (
    INDICATOR_BY_ID,
    ITEM_BY_ID,
    STATUS_RISIKO_CONFIG,
    RIWAYAT_GONDOK_VALUES,
    SKALA_PENGISIAN,
    VARIABLE_BY_ID,
    VARIABLE_DEFINITIONS,
)
from backend.routes.admin.auth import admin_required
from backend.routes.main import build_comparison
from backend.routes.survei.questionnaire import calculate_and_store_prediction
from backend.routes.survei.questionnaire import (
    calculate_age_in_months,
    calculate_zscore_height,
    classify_stunting,
)

# ==========================================
# SECTION: Blueprint
# ==========================================

admin_dashboard_data_bp = Blueprint("admin_dashboard_data", __name__, url_prefix="/api/admin")

# ==========================================
# SECTION: Referensi Data
# ==========================================

_SKALA_BY_ID = {s["id_skala"]: s for s in SKALA_PENGISIAN}

# ==========================================
# SECTION: Riwayat Hasil Analisis
# ==========================================

# MENGAMBIL DAFTAR RIWAYAT HASIL ANALISIS
# Alur   : 1. membaca query params (q untuk pencarian nama balita/orang tua/email, tanggal_dari & tanggal_sampai untuk rentang tanggal).
#          2. menggabungkan tabel Pengisian, IdentitasBalita, dan IdentitasOrangTua sesuai filter yang diberikan.
# Output : 1. JSON berisi list riwayat beserta jumlah totalnya jika berhasil.
#          2. JSON pesan error dengan kode 500 jika gagal.
# Guna   : admin-dashboard.js (dipanggil lewat fetch saat memuat/mencari daftar riwayat).
@admin_dashboard_data_bp.route("/riwayat", methods=["GET"])
@admin_required
def get_history():
    try:
        q = (request.args.get("q") or "").strip()
        tanggal_dari = request.args.get("tanggal_dari") or ""
        tanggal_sampai = request.args.get("tanggal_sampai") or ""
        query = db.session.query(Pengisian, IdentitasBalita, IdentitasOrangTua)\
            .join(IdentitasBalita, Pengisian.id_balita == IdentitasBalita.id_balita)\
            .join(IdentitasOrangTua, IdentitasBalita.id_orang_tua == IdentitasOrangTua.id_orang_tua)
        if q:
            like = f"%{q}%"
            query = query.filter(
                (IdentitasBalita.nama_balita.ilike(like)) |
                (IdentitasOrangTua.nama_orang_tua.ilike(like)) |
                (IdentitasOrangTua.email.ilike(like))
            )
        if tanggal_dari:
            try:
                query = query.filter(Pengisian.tanggal_pengisian >= date_parser.parse(tanggal_dari).date())
            except Exception:
                pass
        if tanggal_sampai:
            try:
                query = query.filter(Pengisian.tanggal_pengisian <= date_parser.parse(tanggal_sampai).date())
            except Exception:
                pass
        rows = query.order_by(Pengisian.tanggal_pengisian.desc()).all()
        result = []
        for p, b, o in rows:
            result.append({
                "id_pengisian": p.id_pengisian,
                "tanggal_pengisian": str(p.tanggal_pengisian),
                "nama_balita": b.nama_balita,
                "id_balita": b.id_balita,
                "jenis_kelamin": b.jenis_kelamin,
                "nama_orang_tua": o.nama_orang_tua,
                "email": o.email,
                "tb_balita": round(p.tb_balita, 2) if p.tb_balita is not None else None,
                "bb_balita": round(p.bb_balita, 2) if p.bb_balita is not None else None,
                "nilai_tbu": round(p.nilai_tbu, 2) if p.nilai_tbu is not None else None,
                "status_pertumbuhan": p.status_pertumbuhan,
                "status_risiko": p.status_risiko,
                "status_perbandingan": p.status_perbandingan,
            })
        return jsonify({"data": result, "total": len(result)})
    except Exception as e:
        return jsonify({"error": f"Gagal mengambil riwayat: {str(e)}"}), 500

# MENYUSUN JAWABAN KUESIONER MENJADI STRUKTUR BERJENJANG
# Alur   : 1. mengelompokkan baris JawabanKuesioner (level item) ke dalam struktur Variabel -> Indikator -> Item.
#          2. melengkapi tiap level dengan label & teks pertanyaan dari referensi instrumen (kuesioner_instrumen.json).
# Output : list berjenjang siap ditampilkan di section kuesioner pada halaman detail admin.
# Guna   : fungsi get_history_detail
def build_questionnaire_answers(details):
    by_variabel = {}
    for d in details:
        item_meta = ITEM_BY_ID.get(d.id_item, {})
        id_variabel = item_meta.get("id_variabel") or (d.id_indikator.split(".")[0] if d.id_indikator else "-")
        id_indikator = d.id_indikator
        indikator_meta = INDICATOR_BY_ID.get(id_indikator, {})
        indikator_bucket = by_variabel.setdefault(id_variabel, {}).setdefault(id_indikator, {
            "id_indikator": id_indikator,
            "label": indikator_meta.get("keterangan", id_indikator),
            "items": [],
        })
        skala_meta = _SKALA_BY_ID.get(d.id_skala, {})
        indikator_bucket["items"].append({
            "id_item": d.id_item,
            "pertanyaan": item_meta.get("pertanyaan", ""),
            "id_skala": d.id_skala,
            "skala_label": skala_meta.get("skala", str(d.id_skala)),
            "skor_srs": round(float(d.skor_srs), 2) if d.skor_srs is not None else None,
        })
    hasil = []
    for v in VARIABLE_DEFINITIONS:
        id_variabel = v["id_variabel"]
        if id_variabel not in by_variabel:
            continue
        indikator_list = sorted(by_variabel[id_variabel].values(), key=lambda k: k["id_indikator"])
        for ind in indikator_list:
            ind["items"].sort(key=lambda it: it["id_item"])
        hasil.append({
            "id_variabel": id_variabel,
            "label": v["keterangan"],
            "jumlah_item": sum(len(ind["items"]) for ind in indikator_list),
            "indikators": indikator_list,
        })
    return hasil

# MENGAMBIL DETAIL SATU RIWAYAT HASIL ANALISIS
# Alur   : 1. mengambil satu baris Pengisian beserta balita dan orang tua terkait.
#          2. menyusun snapshot hasil analisis (kontribusi faktor risiko, prediksi keseluruhan, perbandingan, dan jawaban kuesioner) langsung dari data yang sudah tersimpan tanpa menghitung ulang apa pun.
# Output : 1. JSON berisi seluruh detail riwayat untuk halaman detail admin jika berhasil.
#          2. JSON pesan error dengan kode 500 jika gagal.
# Guna   : admin-dashboard.js (dipanggil lewat fetch saat admin membuka detail satu riwayat).
@admin_dashboard_data_bp.route("/riwayat/<id_pengisian>", methods=["GET"])
@admin_required
def get_history_detail(id_pengisian):
    try:
        p = Pengisian.query.get_or_404(id_pengisian)
        b = IdentitasBalita.query.get(p.id_balita)
        o = IdentitasOrangTua.query.get(b.id_orang_tua) if b else None
        kategori = next(
            (row for row in STATUS_RISIKO_CONFIG['statuses'] if row['label'] == p.status_risiko),
            None,
        )
        if p.nilai_prediksi is None or kategori is None:
            analysis = {}
        else:
            kontribusi_risiko = [
                {
                    'variable': f.id_variabel,
                    'label': VARIABLE_BY_ID.get(f.id_variabel, {}).get('keterangan', f.id_variabel),
                    'weighted': round(float(f.skor_komposit), 2) if f.skor_komposit is not None else None,
                    'z_score': round(float(f.skor_zscore), 2) if f.skor_zscore is not None else None,
                    'kontribusi': round(float(f.kontribusi), 2) if f.kontribusi is not None else None,
                }
                for f in p.faktor_risikos
                if f.kontribusi is not None
            ]
            analysis = {
                'kontribusi_risiko': kontribusi_risiko,
                'perbandingan': build_comparison(p.status_pertumbuhan, kategori),
                'prediksi_keseluruhan': {
                    'z_score': round(float(p.nilai_prediksi), 2) if p.nilai_prediksi is not None else None,
                    'label': kategori['label'],
                    'warna': {'accent': kategori['accent'], 'bg': kategori['bg']},
                },
            }
        kontribusi = sorted(
            analysis.get("kontribusi_risiko", []),
            key=lambda k: k["kontribusi"] if k["kontribusi"] is not None else 0,
            reverse=True,
        )
        prediksi_snapshot = analysis.get("prediksi_keseluruhan")
        perbandingan_info = analysis.get("perbandingan")
        details = JawabanKuesioner.query.filter_by(id_pengisian=id_pengisian).all()
        satu_satunya_riwayat = False
        satu_satunya_balita_ortu = False
        if b:
            jumlah_riwayat_balita = Pengisian.query.filter_by(id_balita=b.id_balita).count()
            satu_satunya_riwayat = jumlah_riwayat_balita == 1
            if satu_satunya_riwayat:
                jumlah_anak_ortu = IdentitasBalita.query.filter_by(id_orang_tua=b.id_orang_tua).count()
                satu_satunya_balita_ortu = jumlah_anak_ortu == 1
        return jsonify({
            "id_pengisian": p.id_pengisian,
            "tanggal_pengisian": str(p.tanggal_pengisian),
            "usia_bulan": p.usia_bulan,
            "tb_balita": round(p.tb_balita, 2) if p.tb_balita is not None else None,
            "bb_balita": round(p.bb_balita, 2) if p.bb_balita is not None else None,
            "nilai_tbu": round(p.nilai_tbu, 2) if p.nilai_tbu is not None else None,
            "status_pertumbuhan": p.status_pertumbuhan,
            "nilai_prediksi": round(p.nilai_prediksi, 2) if p.nilai_prediksi is not None else None,
            "status_risiko": p.status_risiko,
            "status_perbandingan": p.status_perbandingan,
            "prediksi_keseluruhan": prediksi_snapshot,
            "perbandingan_detail": perbandingan_info,
            "balita": {
                "id_balita": b.id_balita,
                "nama_balita": b.nama_balita,
                "tanggal_lahir": str(b.tanggal_lahir),
                "jenis_kelamin": b.jenis_kelamin,
            } if b else None,
            "orang_tua": {
                "id_orang_tua": o.id_orang_tua,
                "nama_orang_tua": o.nama_orang_tua,
                "tanggal_lahir": str(o.tanggal_lahir),
                "email": o.email,
                "pekerjaan": o.pekerjaan,
                "pendidikan": o.pendidikan,
                "alamat": o.alamat,
                "riwayat_gondok": o.riwayat_gondok,
            } if o else None,
            "kontribusi_risiko": kontribusi,
            "jawaban_kuesioner": build_questionnaire_answers(details),
            "jumlah_jawaban_kuesioner": len(details),
            "satu_satunya_riwayat": satu_satunya_riwayat,
            "satu_satunya_balita_ortu": satu_satunya_balita_ortu,
        })
    except Exception as e:
        return jsonify({"error": f"Gagal mengambil detail riwayat: {str(e)}"}), 500

# MENGHAPUS SATU RIWAYAT HASIL ANALISIS
# Alur   : mengikuti alur "Hapus Data (dari Riwayat Analisis)" dengan pengecekan relasi bertingkat: menghapus pengisian beserta detail jawabannya, lalu jika ini satu-satunya pengisian milik balita tersebut, balita ikut dihapus; jika balita itu juga satu-satunya anak orang tuanya, data orang tua ikut dihapus.
# Output : 1. JSON berisi pesan hasil penghapusan beserta flag balita_deleted dan ortu_deleted jika berhasil.
#          2. JSON pesan error dengan kode 500 jika gagal.
# Guna   : admin-dashboard.js (dipanggil lewat fetch saat admin menghapus satu riwayat).
@admin_dashboard_data_bp.route("/riwayat/<id_pengisian>", methods=["DELETE"])
@admin_required
def delete_history(id_pengisian):
    try:
        p = Pengisian.query.get_or_404(id_pengisian)
        id_balita = p.id_balita
        JawabanKuesioner.query.filter_by(id_pengisian=id_pengisian).delete()
        db.session.delete(p)
        db.session.flush()
        balita_deleted = False
        ortu_deleted = False
        sisa_pengisian_balita = Pengisian.query.filter_by(id_balita=id_balita).count()
        if sisa_pengisian_balita == 0:
            balita = IdentitasBalita.query.get(id_balita)
            if balita:
                id_orang_tua = balita.id_orang_tua
                db.session.delete(balita)
                db.session.flush()
                balita_deleted = True
                sisa_anak_ortu = IdentitasBalita.query.filter_by(id_orang_tua=id_orang_tua).count()
                if sisa_anak_ortu == 0:
                    orang_tua = IdentitasOrangTua.query.get(id_orang_tua)
                    if orang_tua:
                        db.session.delete(orang_tua)
                        ortu_deleted = True
        db.session.commit()
        message = "Riwayat analisis berhasil dihapus."
        if balita_deleted:
            message += " Riwayat ini merupakan satu-satunya riwayat analisis balita tersebut. Penghapusan riwayat akan menyebabkan data balita ikut terhapus."
        if ortu_deleted:
            message += " Karena balita ini merupakan anak terakhir yang terdaftar pada orang tua tersebut, data orang tua juga akan ikut terhapus secara otomatis."
        return jsonify({
            "message": message,
            "balita_deleted": balita_deleted,
            "ortu_deleted": ortu_deleted,
        })
    except Exception as e:
        db.session.rollback()
        return jsonify({"error": f"Gagal menghapus riwayat: {str(e)}"}), 500

# ==========================================
# SECTION: Manajemen Data Orang Tua & Balita
# ==========================================

# MENGAMBIL DAFTAR ORANG TUA BESERTA ANAK-ANAKNYA
# Alur   : 1. membaca query params untuk pencarian (nama/email) dan filter (pekerjaan/pendidikan).
#          2. untuk setiap orang tua yang cocok, mengambil seluruh anaknya beserta status pertumbuhan terbaru masing-masing anak.
# Output : 1. JSON berisi list orang tua (dengan anak bersarang di dalamnya) beserta jumlah totalnya jika berhasil.
#          2. JSON pesan error dengan kode 500 jika gagal.
# Guna   : admin-dashboard.js (dipanggil lewat fetch saat memuat/mencari daftar orang tua & anak).
@admin_dashboard_data_bp.route("/orangtua", methods=["GET"])
@admin_required
def admin_list_parents():
    try:
        q = (request.args.get("q") or "").strip()
        pekerjaan_filter = request.args.get("pekerjaan") or ""
        pendidikan_filter = request.args.get("pendidikan") or ""
        query = IdentitasOrangTua.query
        if q:
            like = f"%{q}%"
            query = query.filter(
                (IdentitasOrangTua.nama_orang_tua.ilike(like)) |
                (IdentitasOrangTua.email.ilike(like))
            )
        if pekerjaan_filter:
            query = query.filter(IdentitasOrangTua.pekerjaan == pekerjaan_filter)
        if pendidikan_filter:
            query = query.filter(IdentitasOrangTua.pendidikan == pendidikan_filter)
        orang_tuas = query.all()
        result = []
        for o in orang_tuas:
            balitas = IdentitasBalita.query.filter_by(id_orang_tua=o.id_orang_tua).all()
            anak_list = []
            for b in balitas:
                latest = Pengisian.query.filter_by(id_balita=b.id_balita)\
                    .order_by(Pengisian.tanggal_pengisian.desc()).first()
                anak_list.append({
                    "id_balita": b.id_balita,
                    "nama_balita": b.nama_balita,
                    "tanggal_lahir": str(b.tanggal_lahir),
                    "jenis_kelamin": b.jenis_kelamin,
                    "stunting_terbaru": latest.status_pertumbuhan if latest else None,
                })
            result.append({
                "id_orang_tua": o.id_orang_tua,
                "nama_orang_tua": o.nama_orang_tua,
                "tanggal_lahir": str(o.tanggal_lahir),
                "pekerjaan": o.pekerjaan,
                "alamat": o.alamat,
                "pendidikan": o.pendidikan,
                "email": o.email,
                "riwayat_gondok": o.riwayat_gondok,
                "anak": anak_list,
            })
        return jsonify({"data": result, "total": len(result)})
    except Exception as e:
        return jsonify({"error": f"Gagal mengambil data orang tua: {str(e)}"}), 500

# MENANGANI UPDATE DATA ORANG TUA
# Alur   : 1. memvalidasi riwayat_gondok, tanggal_lahir, serta format dan keunikan email (jika diubah).
#          2. memperbarui field yang dikirim. Berbeda dengan endpoint publik, admin BOLEH mengubah email & tanggal lahir.
# Output : 1. JSON berisi pesan sukses jika berhasil diperbarui.
#          2. JSON pesan error sesuai validasi yang tidak terpenuhi jika gagal.
# Guna   : admin-dashboard.js (dipanggil lewat fetch saat admin menyimpan perubahan data orang tua).
@admin_dashboard_data_bp.route("/orangtua/<id_orang_tua>", methods=["PUT"])
@admin_required
def admin_update_parent(id_orang_tua):
    orang_tua = IdentitasOrangTua.query.get_or_404(id_orang_tua)
    data = request.get_json(silent=True) or {}
    try:
        if "riwayat_gondok" in data and data["riwayat_gondok"] not in RIWAYAT_GONDOK_VALUES:
            allowed = ", ".join(RIWAYAT_GONDOK_VALUES.keys())
            return jsonify({"error": f"riwayat_gondok must be one of: {allowed}"}), 400
        if "tanggal_lahir" in data and data["tanggal_lahir"]:
            try:
                orang_tua.tanggal_lahir = date_parser.parse(data["tanggal_lahir"]).date()
            except Exception:
                return jsonify({"error": "tanggal_lahir format invalid"}), 400
        if "email" in data and data["email"]:
            email_baru = str(data["email"]).strip()
            if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email_baru):
                return jsonify({"error": "Format email tidak valid"}), 400
            existing = IdentitasOrangTua.query.filter(
                IdentitasOrangTua.email.ilike(email_baru),
                IdentitasOrangTua.id_orang_tua != id_orang_tua
            ).first()
            if existing:
                return jsonify({"error": "Email sudah digunakan oleh orang tua lain"}), 400
            orang_tua.email = email_baru
        orang_tua.nama_orang_tua = data.get("nama_orang_tua", orang_tua.nama_orang_tua)
        orang_tua.pekerjaan = data.get("pekerjaan", orang_tua.pekerjaan)
        orang_tua.alamat = data.get("alamat", orang_tua.alamat)
        orang_tua.pendidikan = data.get("pendidikan", orang_tua.pendidikan)
        orang_tua.riwayat_gondok = data.get("riwayat_gondok", orang_tua.riwayat_gondok)
        db.session.commit()
        return jsonify({"message": "Data orang tua berhasil diperbarui"})
    except Exception as e:
        db.session.rollback()
        return jsonify({"error": f"Gagal memperbarui data orang tua: {str(e)}"}), 500

# MENGHAPUS SELURUH RIWAYAT PENGISIAN MILIK SATU BALITA
# Alur   : 1. mengambil seluruh baris Pengisian milik balita beserta detail jawabannya.
#          2. menghapus keduanya. Dipakai saat data balita diedit/dihapus, karena hasil analisis lama jadi tidak valid lagi terhadap data balita yang baru.
# Output : jumlah baris Pengisian yang dihapus.
# Guna   : fungsi admin_delete_parent dan admin_delete_child.
def _delete_submission_for_child(id_balita):
    pengisians = Pengisian.query.filter_by(id_balita=id_balita).all()
    pengisian_ids = [p.id_pengisian for p in pengisians]
    if pengisian_ids:
        JawabanKuesioner.query.filter(JawabanKuesioner.id_pengisian.in_(pengisian_ids))\
            .delete(synchronize_session=False)
    for p in pengisians:
        db.session.delete(p)
    return len(pengisian_ids)

# MENANGANI DELETE DATA ORANG TUA
# Alur   : 1. menghapus seluruh anak (beserta riwayat hasil analisisnya lewat _delete_submission_for_child) dari orang tua tersebut.
#          2. menghapus data orang tuanya sendiri.
# Output : 1. JSON berisi pesan sukses beserta jumlah anak dan riwayat yang ikut terhapus jika berhasil.
#          2. JSON pesan error dengan kode 500 jika gagal.
# Guna   : admin-dashboard.js (dipanggil lewat fetch saat admin menghapus data orang tua).
@admin_dashboard_data_bp.route("/orangtua/<id_orang_tua>", methods=["DELETE"])
@admin_required
def admin_delete_parent(id_orang_tua):
    orang_tua = IdentitasOrangTua.query.get_or_404(id_orang_tua)
    try:
        balitas = IdentitasBalita.query.filter_by(id_orang_tua=id_orang_tua).all()
        total_pengisian_deleted = 0
        for b in balitas:
            total_pengisian_deleted += _delete_submission_for_child(b.id_balita)
            db.session.delete(b)
        db.session.delete(orang_tua)
        db.session.commit()
        return jsonify({
            "message": f"Data orang tua berhasil dihapus beserta {len(balitas)} data anak dan {total_pengisian_deleted} riwayat hasil analisis terkait.",
            "deleted_balita": len(balitas),
            "deleted_pengisian": total_pengisian_deleted,
        })
    except Exception as e:
        db.session.rollback()
        return jsonify({"error": f"Gagal menghapus data orang tua: {str(e)}"}), 500

# MENGEVALUASI DAMPAK PERUBAHAN TANGGAL LAHIR TERHADAP RIWAYAT PENGISIAN
# Alur   : PREVIEW (tidak mengubah/menghapus apa pun di DB) sebuah riwayat dianggap TIDAK VALID lagi jika tanggal_pengisian terjadi sebelum tanggal_lahir yang baru, atau selisihnya melebihi 5 tahun.
# Output : tuple (valid_pengisians, invalid_pengisians), masing-masing berupa list objek Pengisian.
# Guna   : fungsi admin_update_child.
def _evaluate_submission_changes(id_balita, tanggal_lahir_baru):
    pengisians = Pengisian.query.filter_by(id_balita=id_balita).all()
    batas_usia = tanggal_lahir_baru + relativedelta(years=5)
    valid, invalid = [], []
    for p in pengisians:
        tanggal_pengisian = p.tanggal_pengisian.date() if hasattr(p.tanggal_pengisian, "date") else p.tanggal_pengisian
        if tanggal_pengisian < tanggal_lahir_baru or tanggal_pengisian > batas_usia:
            invalid.append(p)
        else:
            valid.append(p)
    return valid, invalid

# MENANGANI UPDATE DATA BALITA
# Alur   : 1. mengedit nama, tanggal lahir, dan jenis kelamin balita.
#          2. memvalidasi ulang setiap riwayat pengisian terhadap tanggal_lahir yang baru (lihat _evaluate_submission_changes); riwayat yang jadi tidak valid akan dihapus, sisanya dihitung ulang zscore & status pertumbuhannya.
#          3. jika perubahan ini membuat SELURUH riwayat jadi tidak valid (sehingga data balita, dan mungkin juga orang tua, ikut terhapus), proses ditahan dan mengembalikan requires_confirmation: true tanpa menyimpan perubahan apa pun, kecuali body request menyertakan confirm: true.
#          4. jika tanggal lahir baru menyebabkan dua riwayat pengisian atau lebih bentrok pada usia (bulan) yang sama, proses juga ditahan dan mengembalikan requires_confirmation: true (riwayat dengan tanggal pengisian paling baru di tiap usia yang bentrok akan dipertahankan, sisanya dihapus otomatis begitu admin mengirim confirm: true).
# Output : 1. JSON berisi pesan hasil update beserta jumlah riwayat yang dihitung ulang/dihapus jika berhasil.
#          2. JSON requires_confirmation jika perlu konfirmasi admin (baik karena seluruh riwayat tidak valid, maupun karena ada riwayat yang bentrok usia).
#          3. JSON pesan error jika validasi gagal.
# Guna   : admin-dashboard.js (dipanggil lewat fetch saat admin menyimpan perubahan data balita).
@admin_dashboard_data_bp.route("/balita/<id_balita>", methods=["PUT"])
@admin_required
def admin_update_child(id_balita):
    balita = IdentitasBalita.query.get_or_404(id_balita)
    data = request.get_json(silent=True) or {}
    try:
        if "jenis_kelamin" in data and data["jenis_kelamin"] not in ["Laki-laki", "Perempuan"]:
            return jsonify({"error": 'jenis_kelamin must be "Laki-laki" or "Perempuan"'}), 400
        new_tanggal_lahir = balita.tanggal_lahir
        if "tanggal_lahir" in data and data["tanggal_lahir"]:
            try:
                new_tanggal_lahir = date_parser.parse(data["tanggal_lahir"]).date()
            except Exception:
                return jsonify({"error": "tanggal_lahir format invalid"}), 400
        new_jenis_kelamin = data.get("jenis_kelamin", balita.jenis_kelamin)
        new_nama = data.get("nama_balita", balita.nama_balita)
        confirmed = bool(data.get("confirm"))
        tgl_atau_jk_berubah = (
            new_tanggal_lahir != balita.tanggal_lahir or new_jenis_kelamin != balita.jenis_kelamin
        )
        if tgl_atau_jk_berubah:
            valid_list, invalid_list = _evaluate_submission_changes(id_balita, new_tanggal_lahir)
        else:
            valid_list, invalid_list = [], []
        total_riwayat = len(valid_list) + len(invalid_list)
        seluruh_riwayat_tidak_valid = total_riwayat > 0 and len(invalid_list) == total_riwayat
        if seluruh_riwayat_tidak_valid and not confirmed:
            ortu_will_be_deleted = IdentitasBalita.query.filter_by(
                id_orang_tua=balita.id_orang_tua
            ).count() == 1
            message = (
                f'Seluruh {total_riwayat} riwayat hasil analisis "{balita.nama_balita}" akan menjadi '
                "tidak valid terhadap tanggal lahir yang baru karena terdapat pengisian sebelum tanggal "
                "lahir baru atau usia balita saat pengisian melebihi 5 tahun. Oleh karena itu, seluruh "
                "riwayat tersebut akan dihapus beserta data balita ini."
            )
            if ortu_will_be_deleted:
                message += " Karena balita ini merupakan anak terakhir yang terdaftar pada orang tua tersebut, data orang tua juga akan ikut terhapus secara otomatis."
            return jsonify({
                "requires_confirmation": True,
                "message": message,
                "invalid_count": len(invalid_list),
                "ortu_will_be_deleted": ortu_will_be_deleted,
            })
        new_ages = {}
        usia_groups = {}
        for p in valid_list:
            tanggal_pengisian = p.tanggal_pengisian.date() if hasattr(p.tanggal_pengisian, "date") else p.tanggal_pengisian
            age_months = calculate_age_in_months(new_tanggal_lahir, tanggal_pengisian)
            new_ages[p.id_pengisian] = age_months
            usia_groups.setdefault(age_months, []).append(p)
        tabrakan_dibuang = []
        tabrakan_groups = {usia: grup for usia, grup in usia_groups.items() if len(grup) > 1}
        if tabrakan_groups:
            detail = []
            for usia, grup in tabrakan_groups.items():
                grup_urut = sorted(
                    grup,
                    key=lambda p: p.tanggal_pengisian.date() if hasattr(p.tanggal_pengisian, "date") else p.tanggal_pengisian,
                    reverse=True,
                )
                disimpan, dibuang = grup_urut[0], grup_urut[1:]
                tabrakan_dibuang.extend(dibuang)
                to_iso = lambda p: p.tanggal_pengisian.isoformat() if hasattr(p.tanggal_pengisian, "isoformat") else str(p.tanggal_pengisian)
                detail.append({
                    "usia_bulan": usia,
                    "disimpan": {"id_pengisian": disimpan.id_pengisian, "tanggal_pengisian": to_iso(disimpan)},
                    "dihapus": [{"id_pengisian": p.id_pengisian, "tanggal_pengisian": to_iso(p)} for p in dibuang],
                })
            if not confirmed:
                message = (
                    f"Tanggal lahir baru menyebabkan {len(tabrakan_dibuang)} riwayat pengisian "
                    "memiliki usia (bulan) yang sama dengan riwayat lain milik balita ini. "
                    "Pada setiap usia yang bertabrakan, riwayat dengan tanggal pengisian paling baru "
                    "akan dipertahankan, sedangkan riwayat yang lebih lama akan dihapus secara otomatis."
                )
                return jsonify({
                    "requires_confirmation": True,
                    "message": message,
                    "tabrakan_usia_bulan": detail,
                })
            dibuang_ids = {p.id_pengisian for p in tabrakan_dibuang}
            valid_list = [p for p in valid_list if p.id_pengisian not in dibuang_ids]
        balita.nama_balita = new_nama
        balita.tanggal_lahir = new_tanggal_lahir
        balita.jenis_kelamin = new_jenis_kelamin
        deleted_count = 0
        for p in invalid_list:
            JawabanKuesioner.query.filter_by(id_pengisian=p.id_pengisian)\
                .delete(synchronize_session=False)
            db.session.delete(p)
            deleted_count += 1
        tabrakan_deleted_count = 0
        for p in tabrakan_dibuang:
            JawabanKuesioner.query.filter_by(id_pengisian=p.id_pengisian)\
                .delete(synchronize_session=False)
            db.session.delete(p)
            tabrakan_deleted_count += 1
        for idx, p in enumerate(valid_list):
            p.usia_bulan = -(idx + 1)
        db.session.flush()
        recalculated_count = 0
        for p in valid_list:
            age_months = new_ages[p.id_pengisian]
            p.usia_bulan = age_months
            p.nilai_tbu = calculate_zscore_height(p.tb_balita, age_months, new_jenis_kelamin)
            p.status_pertumbuhan = classify_stunting(p.nilai_tbu)
            calculate_and_store_prediction(p)
            recalculated_count += 1
        balita_deleted = False
        ortu_deleted = False
        if seluruh_riwayat_tidak_valid:
            id_orang_tua = balita.id_orang_tua
            db.session.delete(balita)
            db.session.flush()
            balita_deleted = True
            sisa_anak = IdentitasBalita.query.filter_by(id_orang_tua=id_orang_tua).count()
            if sisa_anak == 0:
                orang_tua = IdentitasOrangTua.query.get(id_orang_tua)
                if orang_tua:
                    db.session.delete(orang_tua)
                    ortu_deleted = True
        db.session.commit()
        if balita_deleted:
            message = (
                f'Data balita "{new_nama}" berhasil diperbarui. Seluruh riwayat pengisiannya '
                "menjadi tidak valid terhadap tanggal lahir yang baru, sehingga data balita "
                "tersebut ikut terhapus."
            )
            if ortu_deleted:
                message += " Karena balita ini merupakan anak terakhir yang terdaftar pada orang tua tersebut, data orang tua juga akan ikut terhapus secara otomatis."
        else:
            message = "Data balita berhasil diperbarui."
            if recalculated_count:
                message += f" Status pertumbuhan pada {recalculated_count} riwayat hasil analisis balita ini telah dihitung ulang."
            if deleted_count:
                message += f" {deleted_count} riwayat hasil analisis dihapus karena tidak lagi valid setelah tanggal lahir diperbarui."
            if tabrakan_deleted_count:
                message += f" {tabrakan_deleted_count} Riwayat hasil analisis dihapus karena memiliki usia (bulan) yang sama dengan riwayat lain. Riwayat dengan tanggal pengisian paling baru dipertahankan."
        return jsonify({
            "message": message,
            "recalculated_pengisian": recalculated_count,
            "deleted_pengisian": deleted_count,
            "tabrakan_deleted_pengisian": tabrakan_deleted_count,
            "balita_deleted": balita_deleted,
            "ortu_deleted": ortu_deleted,
        })
    except Exception as e:
        db.session.rollback()
        return jsonify({"error": f"Gagal memperbarui data balita: {str(e)}"}), 500

# MENANGANI DELETE DATA BALITA
# Alur   : 1. menghapus seluruh riwayat hasil analisis balita (lewat _delete_submission_for_child).
#          2. menghapus data balitanya sendiri.
#          3. jika balita ini adalah anak terakhir dari orang tuanya, data orang tua tersebut ikut dihapus otomatis karena sudah tidak punya anak.
# Output : 1. JSON berisi pesan sukses beserta jumlah riwayat yang ikut terhapus jika berhasil.
#          2. JSON pesan error dengan kode 500 jika gagal.
# Guna   : frontend/assets/js/pages/admin-dashboard.js (dipanggil lewat fetch saat admin menghapus data balita).
@admin_dashboard_data_bp.route("/balita/<id_balita>", methods=["DELETE"])
@admin_required
def admin_delete_child(id_balita):
    balita = IdentitasBalita.query.get_or_404(id_balita)
    id_orang_tua = balita.id_orang_tua
    try:
        deleted_count = _delete_submission_for_child(id_balita)
        db.session.delete(balita)
        db.session.flush()
        ortu_deleted = False
        sisa_anak = IdentitasBalita.query.filter_by(id_orang_tua=id_orang_tua).count()
        if sisa_anak == 0:
            orang_tua = IdentitasOrangTua.query.get(id_orang_tua)
            if orang_tua:
                db.session.delete(orang_tua)
                ortu_deleted = True
        db.session.commit()
        message = f"Data balita berhasil dihapus beserta {deleted_count} riwayat hasil analisis terkait."
        if ortu_deleted:
            message += " Karena balita ini merupakan anak terakhir yang terdaftar pada orang tua tersebut, data orang tua juga akan ikut terhapus secara otomatis."
        return jsonify({
            "message": message,
            "deleted_pengisian": deleted_count,
            "ortu_deleted": ortu_deleted,
        })
    except Exception as e:
        db.session.rollback()
        return jsonify({"error": f"Gagal menghapus data balita: {str(e)}"}), 500

# MENGAMBIL OPSI FILTER UNTUK DROPDOWN DI UI
# Alur   : 1. mengambil seluruh nilai unik pekerjaan dan pendidikan dari tabel orang tua, membuang nilai kosong.
#          2. mengurutkannya.
# Output : 1. JSON berisi list pekerjaan dan pendidikan yang sudah diurutkan jika berhasil.
#          2. JSON pesan error dengan kode 500 jika gagal.
# Guna   : frontend/assets/js/pages/admin-dashboard.js (dipanggil lewat fetch untuk mengisi opsi dropdown filter pekerjaan/pendidikan).
@admin_dashboard_data_bp.route("/filter-options", methods=["GET"])
@admin_required
def get_filter_options():
    try:
        pekerjaan = [p[0] for p in db.session.query(IdentitasOrangTua.pekerjaan).distinct().all() if p[0]]
        pendidikan = [p[0] for p in db.session.query(IdentitasOrangTua.pendidikan).distinct().all() if p[0]]
        return jsonify({"pekerjaan": sorted(pekerjaan), "pendidikan": sorted(pendidikan)})
    except Exception as e:
        return jsonify({"error": f"Gagal mengambil opsi filter: {str(e)}"}), 500