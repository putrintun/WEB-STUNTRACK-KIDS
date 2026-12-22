# ==========================================
# SECTION: Imports
# ==========================================

from flask import Blueprint, request, jsonify, current_app, copy_current_request_context
from flask_mail import Message, Mail
import threading

from backend.emails.utils import attach_logo, render_email_template

# ==========================================
# SECTION: Blueprint
# ==========================================

contact_bp = Blueprint('contact', __name__)

# ==========================================
# SECTION: Routes & API Logic
# ==========================================

# MENANGANI PERMINTAAN FORMULIR CONTACT
# Alur   : 1. mengambil name, email, subject, dan message dari form.
#          2. memvalidasi bahwa seluruh field wajib sudah terisi.
#          3. jika lengkap, menyiapkan fungsi pengiriman email lalu menjalankannya di background thread.
# Output : 1. JSON pesan error dengan status 400 jika ada field yang kosong.
#          2. JSON pesan sukses dengan status 200 jika email berhasil disiapkan untuk dikirim.
# Guna   : index.js (form kontak pada index.html).
@contact_bp.route('/contact', methods=['POST'])
def contact():
    data = request.form
    name = data.get('name')
    email = data.get('email')
    subject = data.get('subject')
    message = data.get('message')
    if not all([name, email, subject, message]):
        return jsonify({'error': 'All fields are required'}), 400

    # MENGIRIM EMAIL NOTIFIKASI ADMIN DAN PENGIRIM
    # Alur   : 1. membuat email notifikasi untuk admin lalu mengirimkannya.
    #          2. membuat email terima kasih untuk pengirim lalu mengirimkannya.
    #          3. dijalankan dengan konteks request yang disalin (copy_current_request_context) agar bisa berjalan di thread terpisah.
    # Output : kedua email terkirim; kegagalan pengiriman hanya dicatat ke log tanpa menghentikan proses lain.
    # Guna   : fungsi contact (dijalankan sebagai thread terpisah saat form kontak disubmit).
    @copy_current_request_context
    def send_emails():
        mail = Mail(current_app)
        try:
            admin_msg = Message(
                subject=f"Pesan Baru dari Formulir Kontak: {subject}",
                recipients=[current_app.config['CONTACT_NOTIFICATION_EMAIL']],
                html=render_email_template(
                    'kontak_notifikasi_admin.html',
                    name=name, email=email, subject=subject, message=message,
                )
            )
            attach_logo(admin_msg)
            mail.send(admin_msg)
            thank_you_msg = Message(
                subject="Terima Kasih Telah Menghubungi StunTrack",
                recipients=[email],
                html=render_email_template(
                    'kontak_notifikasi_pengirim.html',
                    name=name, subject=subject, message=message,
                )
            )
            attach_logo(thank_you_msg)
            mail.send(thank_you_msg)
        except Exception as e:
            print(f"Email sending failed: {str(e)}")
    threading.Thread(target=send_emails).start()
    return jsonify({'message': 'Message sent successfully'}), 200