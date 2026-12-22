// ==========================================
// SECTION: Utilities
// ==========================================
/*
 * MENGHAPUS PESAN ALERT
 * Alur   : Menyembunyikan kotak pesan error dan kotak pesan sukses.
 * Output : Seluruh pesan alert pada halaman disembunyikan.
 */
function clearAlerts() {
  document.getElementById('errorBox').style.display = 'none';
  document.getElementById('successBox').style.display = 'none';
}

/*
 * MENGATUR STATUS LOADING TOMBOL
 * Alur   :
 *   1. Menerima tombol, status loading, dan teks asli.
 *   2. Jika status loading aktif, tombol dinonaktifkan dan isinya diganti
 *      dengan indikator loading.
 *   3. Jika status tidak aktif, teks asli dikembalikan.
 * Output : Tombol menampilkan indikator loading atau teks asli sesuai status
 *          yang diberikan.
 */
function setBtnLoading(btn, loading, originalText) {
  btn.disabled = loading;
  btn.innerHTML = loading
    ? '<span class="spinner-border spinner-border-sm-inline spinner-border" role="status"></span> Memproses...'
    : originalText;
}

/*
 * MENAMPILKAN PESAN ERROR
 * Alur   :
 *   1. Menyembunyikan kotak pesan sukses.
 *   2. Mengisi kotak pesan error dengan teks yang diterima.
 *   3. Menampilkannya.
 * Output : Kotak pesan error tampil dengan pesan yang diberikan.
 */
function showError(msg) {
  const box = document.getElementById('errorBox');
  document.getElementById('successBox').style.display = 'none';
  box.textContent = msg;
  box.style.display = 'block';
}

/*
 * MENAMPILKAN PESAN SUKSES
 * Alur   :
 *   1. Menyembunyikan kotak pesan error.
 *   2. Mengisi kotak pesan sukses dengan teks yang diterima.
 *   3. Menampilkannya.
 * Output : Kotak pesan sukses tampil dengan pesan yang diberikan.
 */
function showSuccess(msg) {
  const box = document.getElementById('successBox');
  document.getElementById('errorBox').style.display = 'none';
  box.textContent = msg;
  box.style.display = 'block';
}

// ==========================================
// SECTION: Session Check
// ==========================================
/*
 * MENGECEK SESI ADMIN SAAT HALAMAN DIMUAT
 * Alur   :
 *   1. Meminta status sesi admin ke server.
 *   2. Jika admin sudah login, pengguna langsung diarahkan ke halaman dashboard.
 * Output :
 *   1. Pengguna yang sudah login diarahkan ke admin-dashboard.html.
 *   2. Jika belum, halaman login tetap ditampilkan.
 */
fetch('/api/admin/session').then(r => r.json()).then(d => {
  if (d.logged_in) window.location.href = 'admin-dashboard.html';
}).catch(() => {});

// ==========================================
// SECTION: Login
// ==========================================
let currentLoginId = null;

/*
 * MENANGANI SUBMIT FORM LOGIN
 * Alur   :
 *   1. Mencegah submit default.
 *   2. Membersihkan alert.
 *   3. Mengirim email dan password ke server.
 *   4. Jika login gagal, pesan error ditampilkan.
 *   5. Jika berhasil, ID login disimpan.
 *   6. Email tersamar ditampilkan.
 *   7. Tampilan berpindah ke step verifikasi OTP.
 * Output :
 *   1. Step verifikasi OTP ditampilkan dengan pesan kode terkirim.
 *   2. Pesan error ditampilkan jika login gagal atau terjadi kesalahan koneksi.
 */
document.getElementById('loginForm').addEventListener('submit', async function (e) {
  e.preventDefault();
  clearAlerts();
  const btn = document.getElementById('loginBtn');
  setBtnLoading(btn, true, 'Masuk');
  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: document.getElementById('email').value.trim(),
        password: document.getElementById('password').value
      })
    });
    const data = await res.json();
    if (!res.ok) {
      showError(data.error || 'Login gagal.');
      setBtnLoading(btn, false, 'Masuk');
      return;
    }
    currentLoginId = data.login_id;
    document.getElementById('maskedEmail').textContent = data.masked_email;
    document.getElementById('step1').classList.remove('active');
    document.getElementById('step2').classList.add('active');
    showSuccess('Kode verifikasi telah dikirim ke email Anda.');
    setBtnLoading(btn, false, 'Masuk');
  } catch (err) {
    showError('Terjadi kesalahan koneksi. Silakan coba lagi.');
    setBtnLoading(btn, false, 'Masuk');
  }
});

/*
 * MENAMPILKAN/MENYEMBUNYIKAN TEKS PASSWORD
 * Alur   :
 *   1. Mendeteksi status field password saat ini.
 *   2. Mengubah tipe input dan ikon mata sesuai status tersembunyi atau terlihat.
 * Output : Teks password ditampilkan atau disembunyikan beserta ikon mata yang sesuai.
 */
document.getElementById('togglePassword').addEventListener('click', function () {
  const input = document.getElementById('password');
  const icon = document.getElementById('togglePasswordIcon');
  const isHidden = input.type === 'password';
  input.type = isHidden ? 'text' : 'password';
  icon.classList.toggle('bi-eye', !isHidden);
  icon.classList.toggle('bi-eye-slash', isHidden);
});

// ==========================================
// SECTION: OTP Verification
// ==========================================
/*
 * MENANGANI SUBMIT FORM KODE OTP
 * Alur   :
 *   1. Mencegah submit default.
 *   2. Membersihkan alert.
 *   3. Mengirim ID login dan kode OTP ke server untuk verifikasi.
 *   4. Jika verifikasi gagal, pesan error ditampilkan.
 *   5. Jika berhasil, pesan sukses ditampilkan.
 *   6. Pengguna diarahkan ke dashboard setelah jeda singkat.
 * Output :
 *   1. Pengguna diarahkan ke admin-dashboard.html setelah verifikasi berhasil.
 *   2. Pesan error ditampilkan jika verifikasi gagal atau terjadi kesalahan koneksi.
 */
document.getElementById('otpForm').addEventListener('submit', async function (e) {
  e.preventDefault();
  clearAlerts();
  const btn = document.getElementById('verifyBtn');
  setBtnLoading(btn, true, 'Verifikasi & Masuk');
  try {
    const res = await fetch('/api/admin/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        login_id: currentLoginId,
        code: document.getElementById('otpCode').value.trim()
      })
    });
    const data = await res.json();
    if (!res.ok) {
      showError(data.error || 'Verifikasi gagal.');
      setBtnLoading(btn, false, 'Verifikasi & Masuk');
      return;
    }
    showSuccess('Login berhasil! Mengarahkan ke dashboard...');
    setTimeout(() => { window.location.href = 'admin-dashboard.html'; }, 700);
  } catch (err) {
    showError('Terjadi kesalahan koneksi. Silakan coba lagi.');
    setBtnLoading(btn, false, 'Verifikasi & Masuk');
  }
});
