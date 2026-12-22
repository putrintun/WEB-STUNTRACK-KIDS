# ==========================================
# SECTION: Imports
# ==========================================

import html
import re
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime

from flask import Blueprint, jsonify

# ==========================================
# SECTION: Blueprint
# ==========================================

news_bp = Blueprint("news", __name__, url_prefix="/api/news")

# ==========================================
# SECTION: Referensi Data
# ==========================================

_CACHE = {"data": None, "timestamp": 0}
_CACHE_TTL_SECONDS = 30 * 60
_RSS_URL = (
    "https://news.google.com/rss/search?q=stunting%20indonesia"
    "&hl=id-ID&gl=ID&ceid=ID:id"
)
_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 Chrome/124 Safari/537.36"
    )
}

# ==========================================
# SECTION: Helper Functions
# ==========================================

# MEMBERSIHKAN TAG HTML DARI TEKS BERITA
# Alur   : 1. mengembalikan string kosong jika input kosong.
#          2. menghapus seluruh tag HTML dari teks menggunakan regex.
#          3. meng-unescape entitas HTML (seperti &amp;) menjadi karakter aslinya.
#          4. merapikan spasi berlebih menjadi satu spasi dan menghapus spasi di awal/akhir.
# Output : string teks bersih tanpa tag HTML; string kosong jika input kosong.
# Guna   : fungsi _fetch_stunting_news.
def _clean_html(raw_html):
    if not raw_html:
        return ""
    text = re.sub(r"<[^>]+>", "", raw_html)
    text = html.unescape(text)
    return re.sub(r"\s+", " ", text).strip()

# MENGHAPUS NAMA SUMBER DARI AKHIR JUDUL BERITA
# Alur   : 1. mengembalikan judul asli jika sumber tidak diketahui.
#          2. memeriksa apakah judul diakhiri dengan salah satu pemisah (strip, en dash, atau em dash) diikuti nama sumber.
#          3. jika cocok, memotong akhiran tersebut dari judul.
# Output : string judul tanpa akhiran nama sumber; judul asli jika tidak ada sumber atau tidak cocok pola.
# Guna   : fungsi _fetch_stunting_news.
def _clean_title(title, source):
    if not source:
        return title
    for dash in (" - ", " – ", " — "):
        suffix = f"{dash}{source}"
        if title.endswith(suffix):
            return title[: -len(suffix)].strip()
    return title

# MEM-PARSING TANGGAL TERBIT BERITA
# Alur   : mencoba mem-parsing string tanggal (format RFC 2822) menjadi objek datetime.
# Output : objek datetime hasil parsing, atau 0 jika format tidak valid.
# Guna   : fungsi _fetch_stunting_news.
def _parse_date(date):
    try:
        return parsedate_to_datetime(date)
    except Exception:
        return 0

# MENGAMBIL DAN MEMPROSES BERITA STUNTING DARI GOOGLE NEWS RSS
# Alur   : 1. melakukan request ke Google News RSS menggunakan header User-Agent kustom.
#          2. mem-parsing XML hasil response.
#          3. mengambil field judul, link, sumber, tanggal terbit, dan deskripsi dari setiap item, dibatasi sejumlah limit.
#          4. mengurutkan hasil berdasarkan tanggal terbit terbaru.
# Output : list berisi dict berita (title, link, source, pub_date, description) terurut dari yang terbaru.
# Guna   : fungsi get_stunting_news.
def _fetch_stunting_news(limit=8):
    req = urllib.request.Request(_RSS_URL, headers=_HEADERS)
    with urllib.request.urlopen(req, timeout=8) as response:
        xml_data = response.read()
    root = ET.fromstring(xml_data)
    items = []
    for item in root.findall("./channel/item"):
        if len(items) >= limit:
            break
        raw_title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        pub_date = (item.findtext("pubDate") or "").strip()
        source_el = item.find("source")
        source = (
            source_el.text.strip() if source_el is not None and source_el.text else ""
        )
        description = _clean_html(item.findtext("description"))
        if not raw_title or not link:
            continue
        items.append(
            {
                "title": _clean_title(raw_title, source),
                "link": link,
                "source": source,
                "pub_date": pub_date,
                "description": description,
            }
        )
    items.sort(key=lambda x: _parse_date(x["pub_date"]), reverse=True)
    return items

# ==========================================
# SECTION: Routes & API Logic
# ==========================================

# MENGIRIM DATA BERITA STUNTING KE FRONTEND
# Alur   : 1. memeriksa apakah cache masih berlaku (belum kedaluwarsa).
#          2. jika masih berlaku, langsung mengembalikan data dari cache.
#          3. jika tidak, mengambil berita baru dari RSS lalu menyimpannya ke cache.
#          4. jika pengambilan gagal, mengembalikan data cache lama jika ada, atau pesan error jika tidak ada cache.
# Output : 1. JSON berisi list berita stunting (dari cache atau hasil fetch terbaru).
#          2. JSON pesan error dengan kode 502 jika gagal dan tidak ada cache tersedia.
# Guna   : index.js.
@news_bp.route("/stunting", methods=["GET"])
def get_stunting_news():
    now = time.time()
    if _CACHE["data"] is not None and (now - _CACHE["timestamp"]) < _CACHE_TTL_SECONDS:
        return jsonify(_CACHE["data"])
    try:
        items = _fetch_stunting_news()
        _CACHE["data"] = items
        _CACHE["timestamp"] = now
        return jsonify(items)
    except (urllib.error.URLError, ET.ParseError, TimeoutError) as e:
        if _CACHE["data"] is not None:
            return jsonify(_CACHE["data"])
        return jsonify({"error": f"Gagal mengambil berita: {str(e)}"}), 502