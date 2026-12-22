# ==========================================
# SECTION: Imports
# ==========================================

import statistics
from datetime import date

from dateutil.relativedelta import relativedelta
from flask import Blueprint, jsonify, request
from sqlalchemy import func

from backend.models import (
    db,
    FaktorRisiko,
    IdentitasBalita,
    IdentitasOrangTua,
    Pengisian,
)
from backend.routes.admin.auth import admin_required
from backend.routes.survei.questionnaire import COEF_Y
from backend.routes.survei.questionnaire import STATUS_PERTUMBUHAN_LABELS
from backend.data.reference_loader import STATUS_RISIKO_CONFIG, STATUS_PERBANDINGAN

# ==========================================
# SECTION: Blueprint
# ==========================================

admin_dashboard_analytics_bp = Blueprint("admin_dashboard_analytics", __name__, url_prefix="/api/admin")

# ==========================================
# SECTION: Referensi Data
# ==========================================

_VARIABLE_LABELS_CACHE = None
STATUS_RISIKO_LABELS = [row["label"] for row in STATUS_RISIKO_CONFIG['statuses']]

# ==========================================
# SECTION: Routes & API Logic
# ==========================================

# MENENTUKAN APAKAH BALITA MASIH AKTIF (DI BAWAH USIA 5 TAHUN)
# Alur   : membandingkan hari_ini dengan batas usia 5 tahun sejak tanggal_lahir. Definisi yang sama dipakai di seluruh dashboard.
# Output : True jika balita masih di bawah batas usia, False jika tidak.
# Guna   : fungsi get_summary.
def _active_child(tanggal_lahir, hari_ini):
    batas_usia = tanggal_lahir + relativedelta(years=5)
    return hari_ini < batas_usia

# MENYUSUN TABEL SILANG STATUS PERTUMBUHAN VS KATEGORI RISIKO
# Alur   : 1. untuk setiap kombinasi status pertumbuhan (WHO) x kategori risiko (kuesioner), menghitung jumlah balita beserta rincian jenis kelamin.
#          2. mengambil level perbandingan (aman/pantau/waspada/telusuri/perhatian/darurat, plus varian "sangat ..." untuk Sangat Pendek) tiap sel dari matrix referensi -- bukan dihitung ulang, supaya selalu konsisten dengan label yang dipakai di halaman analisis per-anak.
# Output : dict berisi rows (tiap baris status pertumbuhan beserta sel & totalnya), col_totals, grand_total, beserta rincian gender di tiap levelnya.
# Guna   : fungsi get_summary.
def _build_comparison_matrix(unique_latest):
    rows = []
    col_totals = {value: 0 for value in STATUS_RISIKO_LABELS}
    col_totals_gender = {value: {"Laki-laki": 0, "Perempuan": 0} for value in STATUS_RISIKO_LABELS}
    grand_total = 0
    grand_total_gender = {"Laki-laki": 0, "Perempuan": 0}
    for status_tumbuh in STATUS_PERTUMBUHAN_LABELS:
        cells = {}
        row_total = 0
        row_total_gender = {"Laki-laki": 0, "Perempuan": 0}
        for risiko_label in STATUS_RISIKO_LABELS:
            anggota = [
                p for p in unique_latest
                if p.status_pertumbuhan == status_tumbuh and p.status_risiko == risiko_label
            ]
            jumlah = len(anggota)
            jumlah_laki = sum(1 for p in anggota if (p.balita.jenis_kelamin or "") == "Laki-laki")
            jumlah_perempuan = sum(1 for p in anggota if (p.balita.jenis_kelamin or "") == "Perempuan")
            info = STATUS_PERBANDINGAN.get(status_tumbuh, {}).get(risiko_label, {})
            cells[risiko_label] = {
                "jumlah": jumlah,
                "level": info.get("level", ""),
                "laki_laki": jumlah_laki,
                "perempuan": jumlah_perempuan,
            }
            row_total += jumlah
            col_totals[risiko_label] += jumlah
            row_total_gender["Laki-laki"] += jumlah_laki
            row_total_gender["Perempuan"] += jumlah_perempuan
            col_totals_gender[risiko_label]["Laki-laki"] += jumlah_laki
            col_totals_gender[risiko_label]["Perempuan"] += jumlah_perempuan
        rows.append({
            "status_pertumbuhan": status_tumbuh,
            "cells": cells,
            "total": row_total,
            "total_gender": row_total_gender,
        })
        grand_total += row_total
        grand_total_gender["Laki-laki"] += row_total_gender["Laki-laki"]
        grand_total_gender["Perempuan"] += row_total_gender["Perempuan"]

    return {
        "rows": rows,
        "col_totals": col_totals,
        "col_totals_gender": col_totals_gender,
        "grand_total": grand_total,
        "grand_total_gender": grand_total_gender,
    }

# MENGAMBIL RINGKASAN UTAMA DASHBOARD
# Alur   : 1. menghitung jumlah orang tua dan jumlah pengisian.
#          2. mengambil pengisian terbaru tiap balita (unique_latest) untuk menghitung jumlah balita aktif dan tidak aktif (usia di bawah/di atas 5 tahun).
#          3. menyusun tabel silang status pertumbuhan vs kategori risiko sesuai filter status_balita (semua/aktif/tidak_aktif) dari query params.
# Output : 1. JSON berisi statistik ringkasan beserta matrix_perbandingan jika berhasil.
#          2. JSON pesan error dengan kode 500 jika gagal.
# Guna   : admin-dashboard.js (dipanggil lewat fetch saat memuat dan memfilter ringkasan dashboard).
@admin_dashboard_analytics_bp.route("/summary", methods=["GET"])
@admin_required
def get_summary():
    try:
        jumlah_orang_tua = IdentitasOrangTua.query.count()
        jumlah_pengisian = Pengisian.query.count()
        hari_ini = date.today()
        latest_sub = db.session.query(
            Pengisian.id_balita,
            func.max(Pengisian.tanggal_pengisian).label("max_date")
        ).group_by(Pengisian.id_balita).subquery()
        latest_pengisians = db.session.query(Pengisian).join(
            latest_sub,
            (Pengisian.id_balita == latest_sub.c.id_balita) &
            (Pengisian.tanggal_pengisian == latest_sub.c.max_date)
        ).all()
        seen = set()
        unique_latest = []
        for p in latest_pengisians:
            if p.id_balita not in seen:
                seen.add(p.id_balita)
                unique_latest.append(p)
        jumlah_balita_aktif = sum(1 for p in unique_latest if _active_child(p.balita.tanggal_lahir, hari_ini))
        jumlah_balita_tidak_aktif = len(unique_latest) - jumlah_balita_aktif
        status_balita_filter = request.args.get("status_balita", "semua")
        if status_balita_filter == "aktif":
            matrix_source = [p for p in unique_latest if _active_child(p.balita.tanggal_lahir, hari_ini)]
        elif status_balita_filter == "tidak_aktif":
            matrix_source = [p for p in unique_latest if not _active_child(p.balita.tanggal_lahir, hari_ini)]
        else:
            matrix_source = unique_latest
        jumlah_anak = len(unique_latest)
        status_counts = {status: sum(1 for p in unique_latest if p.status_pertumbuhan == status) for status in STATUS_PERTUMBUHAN_LABELS}
        jumlah_anak_normal = status_counts.get("Normal", 0) + status_counts.get("Tinggi", 0)
        jumlah_anak_pendek = status_counts.get("Pendek", 0)
        jumlah_anak_sangat_pendek = status_counts.get("Sangat Pendek", 0)
        matrix_perbandingan = _build_comparison_matrix(matrix_source)
        return jsonify({
            "jumlah_orang_tua": jumlah_orang_tua,
            "jumlah_anak": jumlah_anak,
            "jumlah_pengisian": jumlah_pengisian,
            "jumlah_balita_aktif": jumlah_balita_aktif,
            "jumlah_balita_tidak_aktif": jumlah_balita_tidak_aktif,
            "jumlah_anak_normal": jumlah_anak_normal,
            "jumlah_anak_pendek": jumlah_anak_pendek,
            "jumlah_anak_sangat_pendek": jumlah_anak_sangat_pendek,
            "matrix_perbandingan": matrix_perbandingan,
        })
    except Exception as e:
        return jsonify({"error": f"Gagal mengambil ringkasan: {str(e)}"}), 500

# MENGAMBIL RATA-RATA PERTUMBUHAN TINGGI BADAN PER USIA
# Alur   : 1. mengelompokkan tinggi badan tiap pengisian ke bucket usia (0-60 bulan) per jenis kelamin -- dipisah per jenis kelamin karena median & SD tinggi-badan-menurut-umur WHO berbeda antara laki-laki dan perempuan.
#          2. menghitung rata-rata, median, dan SD tiap usia lewat fungsi internal build(), yang juga memastikan SELURUH usia 0-60 bulan selalu dikembalikan (usia tanpa data diberi nilai null) supaya frontend tetap menampilkan seluruh rentang usia pada chart.
# Output : 1. JSON {"Laki-laki": [...], "Perempuan": [...]}, tiap elemen berisi usia_bulan, rata_rata_tinggi, median_tinggi, sd_tinggi, dan jumlah_data.
#          2. JSON pesan error dengan kode 500 jika gagal.
# Guna   : admin-dashboard.js (dipanggil lewat fetch saat memuat grafik rata-rata pertumbuhan).
@admin_dashboard_analytics_bp.route("/growth-average", methods=["GET"])
@admin_required
def get_growth_average():
    try:
        pengisians = Pengisian.query.all()
        balita_map = {b.id_balita: b for b in IdentitasBalita.query.all()}
        buckets = {"Laki-laki": {}, "Perempuan": {}}
        for p in pengisians:
            balita = balita_map.get(p.id_balita)
            if not balita or balita.jenis_kelamin not in buckets:
                continue
            age = p.usia_bulan
            if age is None:
                continue
            age = max(0, min(int(age), 60))
            buckets[balita.jenis_kelamin].setdefault(age, []).append(p.tb_balita)
        # MENYUSUN HASIL RATA-RATA PERTUMBUHAN PER BUCKET GENDER
        # Alur   : 1. melakukan iterasi seluruh usia 0-60 bulan.
        #          2. jika usia tersebut memiliki data, menghitung rata-rata, median, dan SD tinggi badan.
        #          3. jika tidak ada data, mengisi nilai null agar rentang usia tetap lengkap.
        # Output : list dict berisi usia_bulan, rata_rata_tinggi, median_tinggi, sd_tinggi, dan jumlah_data untuk satu jenis kelamin.
        # Guna   : fungsi get_growth_average.
        def build(gender_buckets):
            hasil = []
            for age in range(0, 61):
                vals = gender_buckets.get(age, [])
                if vals:
                    hasil.append({
                        "usia_bulan": age,
                        "rata_rata_tinggi": round(sum(vals) / len(vals), 2),
                        "median_tinggi": round(statistics.median(vals), 2),
                        "sd_tinggi": round(statistics.stdev(vals), 2) if len(vals) > 1 else 0.0,
                        "jumlah_data": len(vals),
                    })
                else:
                    hasil.append({
                        "usia_bulan": age,
                        "rata_rata_tinggi": None,
                        "median_tinggi": None,
                        "sd_tinggi": None,
                        "jumlah_data": 0,
                    })
            return hasil
        return jsonify({
            "Laki-laki": build(buckets["Laki-laki"]),
            "Perempuan": build(buckets["Perempuan"]),
        })
    except Exception as e:
        return jsonify({"error": f"Gagal mengambil data pertumbuhan: {str(e)}"}), 500

# MENYIAPKAN LABEL NAMA VARIABEL (DENGAN CACHE)
# Alur   : 1. mengambil nama variabel dari referensi instrumen (fixed) saat cache masih kosong.
#          2. menyimpannya di cache modul supaya tidak perlu import ulang setiap kali dipanggil.
# Output : dict {id_variabel: label}.
# Guna   : fungsi get_top_risk_factors (file ini).
# Catatan: sebelumnya komentar ini juga menyebut get_history_detail (dashboard_data.py),
#          tapi ternyata fungsi itu membangun mapping labelnya sendiri langsung dari
#          VARIABLE_DEFINITIONS (lihat build_questionnaire_answers) dan tidak pernah
#          memanggil _variable_labels(). Diperbaiki supaya komentarnya sesuai kenyataan.
def _variable_labels():
    global _VARIABLE_LABELS_CACHE
    if _VARIABLE_LABELS_CACHE is None:
        from backend.data.reference_loader import VARIABLE_DEFINITIONS
        _VARIABLE_LABELS_CACHE = {
            v["id_variabel"]: v["keterangan"] for v in VARIABLE_DEFINITIONS
        }
    return _VARIABLE_LABELS_CACHE

# MENGAMBIL RATA-RATA SKOR KOMPOSIT TIAP VARIABEL X1-X10 DARI DATABASE
# Alur   : 1. menghitung total_pengisian dari seluruh baris Pengisian.
#          2. mengambil rata-rata skor komposit tiap id_variabel dari tabel FaktorRisiko.
# Output : tuple (rata_rata_per_variabel: dict {id_variabel: rata_rata}, total_pengisian: int).
# Guna   : fungsi get_top_risk_factors.
def _compute_performance():
    total_pengisian = Pengisian.query.count()
    rata_rata_rows = db.session.query(
        FaktorRisiko.id_variabel, func.avg(FaktorRisiko.skor_komposit)
    ).group_by(FaktorRisiko.id_variabel).all()
    rata_rata_per_variabel = {id_variabel: float(rata_rata) for id_variabel, rata_rata in rata_rata_rows}
    return rata_rata_per_variabel, total_pengisian

# MENGHITUNG BESAR PENGARUH TIAP VARIABEL RISIKO DARI RATA-RATA SKOR KOMPOSIT
# Alur   : mengalikan rata-rata skor komposit tiap variabel (lintas seluruh pengisian yang ada di database saat ini)
# Output : dict {id_variabel: besar_pengaruh (float, sudah di-abs dan dibulatkan 4 desimal)} untuk seluruh variabel model.
# Guna   : fungsi get_top_risk_factors
def calculate_variable_effect_size(rata_rata_per_variabel):
    return {
        var: round(abs(rata_rata_per_variabel.get(var, 0.0) * koef), 2)
        for var, koef in COEF_Y.items()
    }

# MENGAMBIL FAKTOR RISIKO STUNTING (X1-X10) PALING BERPENGARUH
# Alur   : 1. mengambil rata-rata skor komposit tiap variabel lewat _compute_performance() (AVG skor_komposit per id_variabel, lintas seluruh pengisian yang ada) -- murni ambil data dari DB.
#          2. menghitung besar pengaruh tiap variabel lewat calculate_variable_effect_size -- koefisien model (COEF_Y) tetap diambil dari prediksi.py.
#          3. mengurutkan hasil dari besar pengaruh terbesar.
# Output : 1. JSON berisi data (list faktor risiko terurut) dan total_pengisian jika berhasil.
#          2. JSON {"data": []} jika belum ada data sama sekali.
#          3. JSON pesan error dengan kode 500 jika gagal.
# Guna   : admin-dashboard.js (dipanggil lewat fetch saat memuat daftar faktor risiko paling berpengaruh).
@admin_dashboard_analytics_bp.route("/top-risk-factors", methods=["GET"])
@admin_required
def get_top_risk_factors():
    try:
        rata_rata_per_variabel, total = _compute_performance()
        if not total:
            return jsonify({"data": []})
        besar_pengaruh = calculate_variable_effect_size(rata_rata_per_variabel)
        hasil = [{
            "variable": var,
            "label": _variable_labels().get(var, var),
            "importance": importance,
        } for var, importance in besar_pengaruh.items()]
        hasil.sort(key=lambda h: h["importance"], reverse=True)
        return jsonify({"data": hasil, "total_pengisian": total})
    except Exception as e:
        return jsonify({"error": f"Gagal mengambil faktor risiko stunting: {str(e)}"}), 500

# MENGAMBIL DISTRIBUSI PEKERJAAN ORANG TUA
# Alur   : 1. menghitung jumlah orang tua per nilai pekerjaan (nilai kosong dilabeli "Tidak diketahui").
#          2. mengurutkan hasil dari jumlah terbanyak.
# Output : 1. JSON berisi list {pekerjaan, jumlah} terurut jika berhasil.
#          2. JSON pesan error dengan kode 500 jika gagal.
# Guna   : admin-dashboard.js (dipanggil lewat fetch saat memuat grafik distribusi pekerjaan orang tua).
@admin_dashboard_analytics_bp.route("/parent-job-distribution", methods=["GET"])
@admin_required
def get_parent_job_distribution():
    try:
        results = db.session.query(
            IdentitasOrangTua.pekerjaan, func.count(IdentitasOrangTua.id_orang_tua)
        ).group_by(IdentitasOrangTua.pekerjaan).all()
        data = [{"pekerjaan": p or "Tidak diketahui", "jumlah": c} for p, c in results]
        data.sort(key=lambda d: d["jumlah"], reverse=True)
        return jsonify({"data": data})
    except Exception as e:
        return jsonify({"error": f"Gagal mengambil distribusi pekerjaan: {str(e)}"}), 500

# MENGAMBIL DISTRIBUSI PENDIDIKAN ORANG TUA
# Alur   : 1. menghitung jumlah orang tua per nilai pendidikan (nilai kosong dilabeli "Tidak diketahui").
#          2. mengurutkan hasil dari jumlah terbanyak.
# Output : 1. JSON berisi list {pendidikan, jumlah} terurut jika berhasil.
#          2. JSON pesan error dengan kode 500 jika gagal.
# Guna   : admin-dashboard.js (dipanggil lewat fetch saat memuat grafik distribusi pendidikan orang tua).
@admin_dashboard_analytics_bp.route("/parent-education-distribution", methods=["GET"])
@admin_required
def get_parent_education_distribution():
    try:
        results = db.session.query(
            IdentitasOrangTua.pendidikan, func.count(IdentitasOrangTua.id_orang_tua)
        ).group_by(IdentitasOrangTua.pendidikan).all()
        data = [{"pendidikan": p or "Tidak diketahui", "jumlah": c} for p, c in results]
        data.sort(key=lambda d: d["jumlah"], reverse=True)
        return jsonify({"data": data})
    except Exception as e:
        return jsonify({"error": f"Gagal mengambil distribusi pendidikan: {str(e)}"}), 500
