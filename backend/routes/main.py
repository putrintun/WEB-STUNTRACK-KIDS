# ==========================================
# SECTION: Shared config & helpers
# ==========================================

import math

from flask import Blueprint, current_app, jsonify
from sqlalchemy import func

from backend.data.reference_loader import (
    RIWAYAT_GONDOK_CONFIG,
    RIWAYAT_GONDOK_VALUES,
    STATUS_PERBANDINGAN,
    GROWTH_CHART_LEGEND_ITEMS,
    tbu_boys,
    tbu_girls,
)
from backend.models import db, Pengisian

# ==========================================
# SECTION: Blueprint - referensi lintas halaman
# ==========================================

main_bp = Blueprint("main", __name__)

# MENYEDIAKAN STATISTIK RINGKAS UNTUK HALAMAN BERANDA
# Alur   : 1. ambil pengisian TERBARU tiap balita (supaya satu balita cuma dihitung
#             sekali walau sudah isi kuesioner berkali-kali).
#          2. hitung total balita yang terdata, serta jumlah balita per status
#             pertumbuhan (Normal/Tinggi/Pendek/Sangat Pendek) berdasarkan pengisian
#             terbarunya masing-masing. Status "Tinggi" dihitung terpisah dari
#             "Normal" supaya kartu beranda tidak menghitung dua kali.
# Output : JSON {"total", "normal", "tinggi", "pendek", "sangat_pendek"} untuk animasi
#          counter di frontend/assets/js/pages/index.js.
# Guna   : index.html (dipanggil lewat fetch saat halaman beranda dimuat).
@main_bp.route("/questionnaire/pengisian/stats", methods=["GET"])
def get_submission_stats():
    try:
        latest_sub = db.session.query(
            Pengisian.id_balita,
            func.max(Pengisian.tanggal_pengisian).label("max_date"),
        ).group_by(Pengisian.id_balita).subquery()
        latest_pengisians = db.session.query(Pengisian).join(
            latest_sub,
            (Pengisian.id_balita == latest_sub.c.id_balita)
            & (Pengisian.tanggal_pengisian == latest_sub.c.max_date),
        ).all()
        seen = set()
        unique_latest = []
        for p in latest_pengisians:
            if p.id_balita not in seen:
                seen.add(p.id_balita)
                unique_latest.append(p)
        total = len(unique_latest)
        normal = sum(1 for p in unique_latest if p.status_pertumbuhan == "Normal")
        tinggi = sum(1 for p in unique_latest if p.status_pertumbuhan == "Tinggi")
        pendek = sum(1 for p in unique_latest if p.status_pertumbuhan == "Pendek")
        sangat_pendek = sum(
            1 for p in unique_latest if p.status_pertumbuhan == "Sangat Pendek"
        )
        return jsonify({
            "total": total,
            "normal": normal,
            "tinggi": tinggi,
            "pendek": pendek,
            "sangat_pendek": sangat_pendek,
        })
    except Exception:
        current_app.logger.exception("Gagal mengambil statistik pengisian")
        return jsonify({"error": "Gagal mengambil statistik"}), 500

_INDONESIAN_TO_ENGLISH_MONTHS = {
    "Januari": "January",
    "Februari": "February",
    "Maret": "March",
    "April": "April",
    "Mei": "May",
    "Juni": "June",
    "Juli": "July",
    "Agustus": "August",
    "September": "September",
    "Oktober": "October",
    "November": "November",
    "Desember": "December",
}

# UBAH NAMA BULAN INDONESIA JADI INGGRIS
# Alur   : ganti tiap nama bulan Indonesia di dalam teks tanggal dengan nama bulan Inggris,
#          biar bisa dibaca oleh parser tanggal (dateutil.parser).
# Output : teks tanggal yang nama bulannya sudah berbahasa Inggris.
# Guna   : dipakai di kuesioner.py (restore_child_identity) dan summary.py (search_child).
def translate_indonesian_date(date_str):
    for indo, eng in _INDONESIAN_TO_ENGLISH_MONTHS.items():
        date_str = date_str.replace(indo, eng)
    return date_str

# MENGAMBIL REFERENSI RIWAYAT GONDOK
# Alur   : 1. menerima request dari halaman analisis maupun halaman summary.
#          2. mengambil konfigurasi pilihan riwayat gondok yang sudah dimuat dari file JSON.
# Output : JSON referensi riwayat gondok.
# Guna   : analysis.js dan summary.js.
@main_bp.route("/reference/riwayat_gondok", methods=["GET"])
def get_goiter_history_reference():
    return jsonify(RIWAYAT_GONDOK_CONFIG)

# MENGAMBIL REFERENSI PERTUMBUHAN WHO
# Alur   : 1. menerima request dari halaman analisis atau komponen grafik pertumbuhan.
#          2. untuk tiap bulan usia (0-60) dan tiap jenis kelamin, ambil parameter
#             L/M/S standar WHO, lalu hitung median (M) dan tinggi pada garis +1 SD
#             memakai rumus LMS untuk menurunkan nilai SD.
# Output : JSON { "Laki-laki": [{m, h, sd}, ...], "Perempuan": [...] }.
# Guna   : dashboard_admin.js, analysis.js dan summary.js.
@main_bp.route("/reference/growth-reference", methods=["GET"])
def get_growth_reference():
    def _build(tbu_table):
        rows = []
        for month in sorted(tbu_table.keys()):
            data = tbu_table[month]
            L, M, S = data['L'], data['M'], data['S']
            median = M
            if L == 0:
                height_plus1sd = M * math.exp(S)
            else:
                height_plus1sd = M * ((1 + L * S) ** (1 / L))
            rows.append({
                'm': month,
                'h': round(float(median), 2),
                'sd': round(float(height_plus1sd - median), 2),
            })
        return rows

    return jsonify({
        'Laki-laki': _build(tbu_boys),
        'Perempuan': _build(tbu_girls),
    })

# MENGAMBIL REFERENSI LEGENDA GRAFIK PERTUMBUHAN
# Alur   : 1. menerima request dari halaman yang menampilkan grafik tinggi badan
#             (analysis.js, summary.js, dashboard_admin.js).
#          2. mengambil daftar item legenda (garis -3 SD s.d. +3 SD, median, dan
#             garis riwayat) yang sudah dimuat dari file JSON.
# Output : JSON daftar item legenda grafik pertumbuhan.
# Guna   : main.js.
@main_bp.route("/reference/growth-chart-legend", methods=["GET"])
def get_growth_chart_legend():
    return jsonify(GROWTH_CHART_LEGEND_ITEMS)

# MEMBANDINGKAN STATUS PERTUMBUHAN DENGAN KATEGORI RISIKO
# Alur   : cari kombinasi status pertumbuhan + label kategori risiko di matriks status_perbandingan.json.
# Output : 1. kombinasinya ada - dict berisi label, keterangan, dan level.
#          2. kombinasinya tidak ada - None.
# Guna   : calculate_and_store_prediction (kuesioner.py), get_pengisian_by_id (analysis.py), dan get_riwayat_detai (dashboard_data.py).
def build_comparison(status_pertumbuhan, kategori_risiko):
    info = STATUS_PERBANDINGAN.get(status_pertumbuhan, {}).get(kategori_risiko['label'])
    if info is None:
        return None
    return {
        'status_pertumbuhan': status_pertumbuhan,
        'kategori_risiko': kategori_risiko['label'],
        'label': info['label'],
        'keterangan': info['keterangan'],
        'level': info['level'],
    }