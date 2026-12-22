# ==========================================
# SECTION: Imports
# ==========================================

from flask import Blueprint, jsonify

from backend.data.reference_loader import (
    STATUS_PERTUMBUHAN_CONFIG,
    PENJELASAN_TREN,
    STATUS_RISIKO_CONFIG,
    FAKTOR_RISIKO_EXPLANATIONS,
)

from backend.models import Pengisian
from backend.routes.main import build_comparison

# ==========================================
# SECTION: Blueprint
# ==========================================

analysis_bp = Blueprint("analysis", __name__, url_prefix="/analysis")

# MENGAMBIL DATA PENGISIAN BERDASARKAN ID
# Alur   : 1. menerima id pengisian dari halaman analisis.
#          2. mengambil data pengisian beserta snapshot hasil analisis yang tersimpan.
#          3. sekalian ambil identitas balita (lewat relasi pengisian.balita) dan riwayat_gondok orang tuanya (lewat relasi balita.orang_tua),
# Output : 1. ditemukan - JSON data pengisian, ditambah field 'analysis' 
#          2, (None kalau belum ada hasil analisis tersimpan)
#          3. field 'balita' (identitas balita + riwayat_gondok orang tuanya).
#          2. tidak ditemukan - JSON error 404.
# Guna   : analysis.js.
@analysis_bp.route("/pengisian/<id_pengisian>", methods=["GET"])
def get_submission_by_id_analysis(id_pengisian):
    pengisian = Pengisian.query.get(id_pengisian)
    if not pengisian:
        return jsonify({'error': 'Pengisian tidak ditemukan'}), 404
    balita = pengisian.balita
    kategori = next(
        (row for row in STATUS_RISIKO_CONFIG['statuses'] if row['label'] == pengisian.status_risiko),
        None,
    )
    if pengisian.nilai_prediksi is None or kategori is None:
        analysis = None
    else:
        kontribusi_risiko = [
            {
                'variable': f.id_variabel,
                'weighted': f.skor_komposit,
                'z_score': f.skor_zscore,
                'kontribusi': f.kontribusi,
            }
            for f in pengisian.faktor_risikos
            if f.kontribusi is not None
        ]
        analysis = {
            'kontribusi_risiko': kontribusi_risiko,
            'perbandingan': build_comparison(pengisian.status_pertumbuhan, kategori),
            'prediksi_keseluruhan': {
                'z_score': pengisian.nilai_prediksi,
                'label': kategori['label'],
                'warna': {'accent': kategori['accent'], 'bg': kategori['bg']},
            },
        }
    return jsonify({
        'id_pengisian': pengisian.id_pengisian,
        'id_balita': pengisian.id_balita,
        'tanggal_pengisian': str(pengisian.tanggal_pengisian),
        'usia_bulan': pengisian.usia_bulan,
        'tb_balita': pengisian.tb_balita,
        'bb_balita': pengisian.bb_balita,
        'nilai_tbu': pengisian.nilai_tbu,
        'status_pertumbuhan': pengisian.status_pertumbuhan,
        'analysis': analysis,
        'balita': {
            'id_balita': balita.id_balita,
            'nama_balita': balita.nama_balita,
            'tanggal_lahir': str(balita.tanggal_lahir),
            'jenis_kelamin': balita.jenis_kelamin,
            'id_orang_tua': balita.id_orang_tua,
            'riwayat_gondok': balita.orang_tua.riwayat_gondok,
        },
    })

# ==========================================
# SECTION: Referensi
# ==========================================

# MENGAMBIL REFERENSI KATEGORI STATUS PERTUMBUHAN
# Alur   : 1. menerima request dari halaman analisis (pil status, glosarium kategori pada cetak PDF).
#          2. mengambil konfigurasi kategori status pertumbuhan (Normal/Tinggi/Pendek/Sangat Pendek)
#             beserta deskripsi dan warnanya yang sudah dimuat dari file JSON.
# Output : JSON referensi status pertumbuhan.
# Guna   : analysis.js.
@analysis_bp.route("/reference/status-pertumbuhan", methods=["GET"])
def get_growth_status_reference():
    return jsonify(STATUS_PERTUMBUHAN_CONFIG)

# MENGAMBIL REFERENSI TEKS BADGE TREN STATUS PERTUMBUHAN
# Alur   : 1. menerima request dari halaman analisis (badge membaik/memburuk/stabil).
#          2. mengambil teks badge "belum ada riwayat" beserta ambang batas dan teks
#             tiap kategori tren yang sudah dimuat dari file JSON.
# Output : JSON referensi teks & ambang batas badge tren.
# Guna   : analysis.js.
@analysis_bp.route("/reference/penjelasan-tren", methods=["GET"])
def get_trend_explanation_reference():
    return jsonify(PENJELASAN_TREN)

# MENGAMBIL REFERENSI KATEGORI RISIKO STUNTING
# Alur   : 1. menerima request dari halaman analisis (gauge interaktif Rendah/Sedang/Tinggi).
#          2. mengambil konfigurasi kategori risiko beserta deskripsi, warna, dan posisi
#             gauge-nya yang sudah dimuat dari file JSON.
# Output : JSON referensi kategori risiko.
# Guna   : analysis.js.
@analysis_bp.route("/reference/status-risiko", methods=["GET"])
def get_risk_status_reference():
    return jsonify(STATUS_RISIKO_CONFIG)

# MENGAMBIL PENJELASAN FAKTOR RISIKO
# Alur   : 1. menerima request dari halaman analisis.
#          2. kembalikan penjelasan_faktor_risiko.json yang sudah dimuat dari
#             backend/data/reference_loader.py.
# Output : JSON penjelasan faktor risiko (nama variabel serta saran naik/turun) per X1-X10.
# Guna   : analysis.js.
@analysis_bp.route("/reference/penjelasan-faktor-risiko", methods=["GET"])
def get_risk_factor_explanations_analysis():
    return jsonify(FAKTOR_RISIKO_EXPLANATIONS)