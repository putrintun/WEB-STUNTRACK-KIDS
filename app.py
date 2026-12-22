# ==========================================
# SECTION: Imports
# ==========================================

from flask import Flask, send_file, send_from_directory
from backend.config import Config, mail
from backend.models import db
from flask_migrate import Migrate
from backend.routes.survei.questionnaire import questionnaire_bp
from backend.routes.survei.analysis import analysis_bp
from backend.routes.survei.summary import summary_bp
from backend.routes.main import main_bp
from backend.routes.informasi.contact import contact_bp
from backend.routes.admin.auth import admin_auth_bp, ensure_default_admin
from backend.routes.admin.dashboard_analytics import admin_dashboard_analytics_bp
from backend.routes.admin.dashboard_data import admin_dashboard_data_bp
from backend.routes.informasi.news import news_bp
import os
import webbrowser
import time
import threading


# ==========================================
# SECTION: Configuration
# ==========================================

app = Flask(__name__)
app.config.from_object(Config)

db.init_app(app)
migrate = Migrate(app, db)
mail.init_app(app)

DATABASE_PATH = os.path.join(os.path.dirname(__file__), 'backend', 'StunTrack.db')

with app.app_context():
    db_is_new = not os.path.exists(DATABASE_PATH)
    db.create_all()
    ensure_default_admin(app)

app.register_blueprint(questionnaire_bp)
app.register_blueprint(analysis_bp)
app.register_blueprint(summary_bp)
app.register_blueprint(main_bp)
app.register_blueprint(contact_bp)
app.register_blueprint(admin_auth_bp)
app.register_blueprint(admin_dashboard_analytics_bp)
app.register_blueprint(admin_dashboard_data_bp)
app.register_blueprint(news_bp)


# ==========================================
# SECTION: Routes & API Logic
# ==========================================

# MENAMBAHKAN HEADER KEAMANAN PADA SETIAP RESPONSE
# Alur   : 1. menetapkan header X-Content-Type-Options agar browser tidak menebak tipe konten.
#          2. menetapkan header Referrer-Policy agar informasi referrer yang dikirim lebih terbatas.
#          3. menetapkan header X-Frame-Options agar halaman tidak bisa ditampilkan dalam iframe dari domain lain.
# Output : response yang sama dengan tambahan header keamanan (hanya diisi jika belum ada).
# Guna   : diterapkan otomatis ke seluruh response aplikasi (dijalankan oleh Flask setelah setiap request).
@app.after_request
def add_security_headers(response):
    response.headers.setdefault('X-Content-Type-Options', 'nosniff')
    response.headers.setdefault('Referrer-Policy', 'strict-origin-when-cross-origin')
    response.headers.setdefault('X-Frame-Options', 'SAMEORIGIN')
    return response

# MENAMPILKAN HALAMAN UTAMA APLIKASI
# Alur   : menerima request pada root URL, lalu mengirimkan file index.html.
# Output : file frontend/index.html.
# Guna   : diakses langsung oleh browser saat membuka alamat utama aplikasi.
@app.route('/')
def home():
    return send_file('frontend/index.html')

# MENYAJIKAN FILE ASSET FRONTEND (CSS, JS, GAMBAR, DLL)
# Alur   : menerima path file yang diminta, lalu mengambilkan file tersebut dari folder frontend/assets.
# Output : file asset yang diminta.
# Guna   : dipakai oleh seluruh halaman HTML frontend yang mereferensikan file di folder assets.
@app.route('/assets/<path:filename>')
def serve_assets(filename):
    return send_from_directory('frontend/assets', filename)

# MENYAJIKAN FILE APAPUN DI DALAM FOLDER FRONTEND
# Alur   : menerima path file yang diminta, lalu mengambilkan file tersebut dari folder frontend.
# Output : file frontend yang diminta.
# Guna   : diakses langsung oleh browser untuk mengambil file frontend secara umum.
@app.route('/frontend/<path:filename>')
def serve_frontend(filename):
    return send_from_directory('frontend', filename)

# MENAMPILKAN HALAMAN INDEX MELALUI PATH /frontend/
# Alur   : menerima request pada path /frontend/, lalu mengirimkan file index.html.
# Output : file frontend/index.html.
# Guna   : diakses langsung oleh browser saat membuka alamat /frontend/.
@app.route('/frontend/')
def serve_index():
    return send_file('frontend/index.html')

# MENYAJIKAN HALAMAN KUESIONER
# Alur   : menerima request pada path /questionnaire.html, lalu mengirimkan file questionnaire.html.
# Output : file frontend/questionnaire.html.
# Guna   : diakses langsung oleh browser saat membuka halaman kuesioner.
@app.route('/questionnaire.html')
def serve_kuesioner():
    return send_file('frontend/questionnaire.html')

# MENYAJIKAN HALAMAN RINGKASAN
# Alur   : menerima request pada path /summary.html, lalu mengirimkan file summary.html.
# Output : file frontend/summary.html.
# Guna   : diakses langsung oleh browser saat membuka halaman ringkasan.
@app.route('/summary.html')
def serve_summary():
    return send_file('frontend/summary.html')

# MENYAJIKAN HALAMAN ANALISIS
# Alur   : menerima request pada path /analysis.html, lalu mengirimkan file analysis.html.
# Output : file frontend/analysis.html.
# Guna   : diakses langsung oleh browser saat membuka halaman analisis.
@app.route('/analysis.html')
def serve_analysis():
    return send_file('frontend/analysis.html')

# MENYAJIKAN HALAMAN LOGIN ADMIN
# Alur   : menerima request pada path /admin-login.html, lalu mengirimkan file admin-login.html.
# Output : file frontend/admin-login.html.
# Guna   : diakses langsung oleh browser saat membuka halaman login admin.
@app.route('/admin-login.html')
def serve_admin_login():
    return send_file('frontend/admin-login.html')

# MENYAJIKAN HALAMAN DASHBOARD ADMIN
# Alur   : menerima request pada path /admin-dashboard.html, lalu mengirimkan file admin-dashboard.html.
# Output : file frontend/admin-dashboard.html.
# Guna   : diakses langsung oleh browser saat membuka halaman dashboard admin.
@app.route('/admin-dashboard.html')
def serve_admin_dashboard():
    return send_file('frontend/admin-dashboard.html')

# MENANGANI HALAMAN YANG TIDAK DITEMUKAN
# Alur   : menangkap seluruh error 404 pada aplikasi, lalu mengirimkan file 404.html sebagai pengganti.
# Output : file frontend/404.html beserta kode status 404.
# Guna   : otomatis dijalankan Flask saat pengguna mengakses alamat yang tidak terdaftar.
@app.errorhandler(404)
def page_not_found(e):
    return send_file('frontend/404.html'), 404

# ==========================================
# SECTION: Helper Functions
# ==========================================

# MEMBUKA APLIKASI SECARA OTOMATIS DI BROWSER
# Alur   : 1. menunggu sejenak (1 detik) agar server sempat siap.
#          2. membuka alamat aplikasi di browser default.
# Output : tab/jendela browser terbuka menampilkan aplikasi.
# Guna   : dipanggil saat aplikasi pertama kali dijalankan (blok if __name__ == '__main__').
def open_browser():
    time.sleep(1)
    webbrowser.open('http://localhost:5000/')

if __name__ == '__main__':
    try:
        from livereload import Server

        server = Server(app.wsgi_app)
        server.watch('frontend/**/*.html')
        server.watch('frontend/assets/css/**/*.css')
        server.watch('frontend/assets/js/**/*.js')
        server.watch('backend/**/*.py')
        threading.Thread(target=open_browser).start()
        server.serve(host='0.0.0.0', port=5000, debug=True)
    except ImportError:
        print("Tip: install 'livereload' (pip install livereload) biar browser auto-refresh saat file diubah.")
        threading.Thread(target=open_browser).start()
        app.run(host='0.0.0.0', port=5000, debug=True)