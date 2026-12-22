# ==========================================
# SECTION: Imports
# ==========================================

from __future__ import annotations

from dateutil import parser
from flask import Blueprint, jsonify, request

from backend.models import IdentitasBalita, IdentitasOrangTua, Pengisian
from backend.routes.main import translate_indonesian_date

# ==========================================
# SECTION: Blueprint
# ==========================================

summary_bp = Blueprint("summary", __name__, url_prefix="/summary")

# ==========================================
# SECTION: Riwayat dan Identitas Summary
# ==========================================

# MENCARI DATA BALITA BESERTA DATA ORANG TUANYA
# Alur   : 1. menerima nama balita, tanggal lahir balita, dan tanggal lahir orang tua dari query string.
#          2. mem-parsing tanggal dan mencari balita yang sesuai.
#          3. mengambil pengisian terakhir untuk melengkapi informasi summary.
# Output : JSON berisi data balita dan orang tua yang sesuai dengan parameter pencarian.
# Guna   : summary.js.
@summary_bp.route("/identitas_balita/search", methods=["GET"])
def search_child():
    nama = request.args.get("nama")
    tanggal_balita = request.args.get("tanggal_balita")
    tanggal_orang_tua = request.args.get("tanggal_orang_tua")
    if not nama or not tanggal_balita or not tanggal_orang_tua:
        return jsonify({
            "error": "nama, tanggal_balita, and tanggal_orang_tua are required"
        }), 400
    try:
        tanggal_balita_parsed = parser.parse(translate_indonesian_date(tanggal_balita)).date()
        tanggal_orang_tua_parsed = parser.parse(translate_indonesian_date(tanggal_orang_tua)).date()
    except Exception as e:
        return jsonify({"error": f"Invalid date format: {str(e)}"}), 400
    balita = (
        IdentitasBalita.query.join(IdentitasOrangTua)
        .filter(
            IdentitasBalita.nama_balita.ilike(f"%{nama.strip()}%"),
            IdentitasBalita.tanggal_lahir == tanggal_balita_parsed,
            IdentitasOrangTua.tanggal_lahir == tanggal_orang_tua_parsed,
        )
        .first()
    )
    if not balita:
        return jsonify({"error": "No matching balita found"}), 404
    orang_tua = balita.orang_tua
    latest_pengisian = (
        Pengisian.query.filter_by(id_balita=balita.id_balita)
        .order_by(Pengisian.tanggal_pengisian.desc())
        .first()
    )
    return jsonify({
        "balita": {
            "id_balita": balita.id_balita,
            "nama_balita": balita.nama_balita,
            "tanggal_lahir": str(balita.tanggal_lahir),
            "jenis_kelamin": balita.jenis_kelamin,
            "tinggi_badan": latest_pengisian.tb_balita if latest_pengisian else None,
            "berat_badan": latest_pengisian.bb_balita if latest_pengisian else None,
            "status_pertumbuhan": (
                latest_pengisian.status_pertumbuhan if latest_pengisian else None
            ),
        },
        "orang_tua": {
            "nama_orang_tua": orang_tua.nama_orang_tua,
            "tanggal_lahir": str(orang_tua.tanggal_lahir),
            "email": orang_tua.email,
            "pekerjaan": orang_tua.pekerjaan,
            "pendidikan": orang_tua.pendidikan,
            "riwayat_gondok": orang_tua.riwayat_gondok,
            "alamat": orang_tua.alamat,
        },
    })
