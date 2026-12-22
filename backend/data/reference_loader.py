import json
from pathlib import Path

import openpyxl

# ==========================================
# SECTION: Referensi Data
# ==========================================

_DATA_DIR = Path(__file__).resolve().parent

# --- kuesioner_instrumen.json & kuesioner_skala.json: instrumen kuesioner (variabel/indikator/item + skala jawaban) ---
with open(_DATA_DIR / "kuesioner_instrumen.json", encoding="utf-8") as f:
    _KUESIONER_REFERENCE = json.load(f)
with open(_DATA_DIR / "kuesioner_skala.json", encoding="utf-8") as f:
    _KUESIONER_SCALE_REFERENCE = json.load(f)

# Daftar variabel (X1, X2, dst), indikator (X1.1, dst), item pertanyaan (X1.1.1, dst)
VARIABLE_DEFINITIONS = _KUESIONER_REFERENCE["variables"]
INDICATOR_DEFINITIONS = _KUESIONER_REFERENCE["indicators"]
KUESIONER_ITEMS = _KUESIONER_REFERENCE["items"]
# Daftar skala jawaban (mis. Sangat Setuju - Sangat Tidak Setuju)
SKALA_PENGISIAN = _KUESIONER_SCALE_REFERENCE["scales"]

# Kamus cari-cepat: masukin id_variabel/id_indikator/id_item, keluar datanya
VARIABLE_BY_ID = {v["id_variabel"]: v for v in VARIABLE_DEFINITIONS}
INDICATOR_BY_ID = {v["id_indikator"]: v for v in INDICATOR_DEFINITIONS}
ITEM_BY_ID = {v["id_item"]: v for v in KUESIONER_ITEMS}

# Kamus: satu item pertanyaan itu ikut indikator/variabel id apa
ITEM_TO_INDICATOR = {v["id_item"]: v["id_indikator"] for v in KUESIONER_ITEMS}
ITEM_TO_VARIABLE = {v["id_item"]: v["id_variabel"] for v in KUESIONER_ITEMS}
# Kamus: satu variabel punya item apa aja
ITEMS_BY_VARIABLE = {}
for _item in KUESIONER_ITEMS: ITEMS_BY_VARIABLE.setdefault(_item["id_variabel"], []).append(_item["id_item"])
# Daftar item pertanyaan siap kirim ke frontend (dipakai kuesioner.py)
KUESIONER_ITEMS_WITH_INDIKATOR = [
    {**item, "indikator": INDICATOR_BY_ID[item["id_indikator"]]["keterangan"]}
    for item in KUESIONER_ITEMS
]

# --- penjelasan_riwayat_gondok.json: pilihan jawaban riwayat gondok orang tua ---
with open(_DATA_DIR / "penjelasan_riwayat_gondok.json", encoding="utf-8") as f:
    RIWAYAT_GONDOK_CONFIG = json.load(f)
RIWAYAT_GONDOK_VALUES = RIWAYAT_GONDOK_CONFIG["values"]

# --- parameter_who.xlsx: parameter L/M/S standar WHO untuk TB/U, per usia (bulan) ---
_growth_workbook = openpyxl.load_workbook(
    _DATA_DIR / "parameter_who.xlsx",
    read_only=True,
    data_only=True,
)
tbu_boys = {}
tbu_girls = {}
for row in _growth_workbook["TBU_BOYS"].iter_rows(min_row=2, values_only=True):
    tbu_boys[int(row[0])] = {"L": row[1], "M": row[2], "S": row[3]}
for row in _growth_workbook["TBU_GIRLS"].iter_rows(min_row=2, values_only=True):
    tbu_girls[int(row[0])] = {"L": row[1], "M": row[2], "S": row[3]}

# --- status_pertumbuhan.json: kategori status pertumbuhan balita (Sangat Pendek/Pendek/Normal) ---
with open(_DATA_DIR / "status_pertumbuhan.json", encoding="utf-8") as f:
    STATUS_PERTUMBUHAN_CONFIG = json.load(f)
STATUS_PERTUMBUHAN_LABELS = [
    row["label"] for row in STATUS_PERTUMBUHAN_CONFIG["statuses"]
]

# --- penjelasan_grafik.json: legenda garis SD & garis riwayat pada grafik tinggi badan ---
with open(_DATA_DIR / "penjelasan_grafik.json", encoding="utf-8") as f:
    GROWTH_CHART_LEGEND_CONFIG = json.load(f)
GROWTH_CHART_LEGEND_ITEMS = GROWTH_CHART_LEGEND_CONFIG["items"]

# --- penjelasan_tren.json: teks & ambang batas badge tren (membaik/memburuk/stabil) ---
with open(_DATA_DIR / "penjelasan_tren.json", encoding="utf-8") as f:
    PENJELASAN_TREN = json.load(f)

# --- parameter_model.json: parameter model regresi (mean, std, koefisien) buat prediksi risiko ---
with open(_DATA_DIR / "parameter_model.json", encoding="utf-8") as f:
    _coef_bundle = json.load(f)
SRS_MAPPING = _coef_bundle["srs_mapping"]
COEF_MEAN = _coef_bundle["standardization"]["mean"]
COEF_STD = _coef_bundle["standardization"]["std"]
COEF_Y = _coef_bundle["model_Y"]["coefficients"]
COEF_INTERCEPT = _coef_bundle["model_Y"]["intercept"]

# --- status_risiko.json: kategori tingkat risiko stunting (rendah/sedang/tinggi) ---
# (daftar kategorinya diakses langsung lewat STATUS_RISIKO_CONFIG["statuses"])
with open(_DATA_DIR / "status_risiko.json", encoding="utf-8") as f:
    STATUS_RISIKO_CONFIG = json.load(f)

# --- penjelasan_faktor_risiko.json: penjelasan tiap variabel faktor risiko (X1-X10) ---
with open(_DATA_DIR / "penjelasan_faktor_risiko.json", encoding="utf-8") as f:
    FAKTOR_RISIKO_EXPLANATIONS = json.load(f)

# --- status_perbandingan.json: matriks penjelasan status pertumbuhan x level risiko ---
with open(_DATA_DIR / "status_perbandingan.json", encoding="utf-8") as f:
    STATUS_PERBANDINGAN = json.load(f)