// ==========================================
// SECTION: HTML Utilities
// ==========================================
/*
 * MENGAMANKAN TEKS SEBELUM DISISIPKAN KE HTML
 * Alur   :
 *   1. Menerima teks biasa.
 *   2. Memasukkannya ke elemen sementara sebagai textContent (bukan innerHTML) supaya karakter berbahaya otomatis diubah oleh browser.
 * Output :
 *   1. Mengembalikan versi teks yang aman disisipkan ke dalam HTML.
 *   2. Mencegah serangan XSS.
 */
function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str || '';
  return div.innerHTML;
}

// ==========================================
// SECTION: Modal Hapus Data (URL Query Param)
// ==========================================
/*
 * MODAL SUKSES PENGHAPUSAN DATA
 * Alur   :
 *   1. Dijalankan begitu file dimuat.
 *   2. Mengecek query param URL, apakah ada "delete_success=1" (tandanya permintaan hapus data sudah dikonfirmasi lewat email).
 * Output :
 *   1. Modal notifikasi sukses ditampilkan berisi email yang dihapus.
 *   2. Query param "delete_success" dan "email" dibersihkan dari URL supaya modal tidak muncul lagi kalau halaman di-refresh.
 */
(function () {
  const params = new URLSearchParams(window.location.search);
  const deleteSuccess = params.get('delete_success');
  const email = params.get('email');
  if (deleteSuccess === '1') {
    const emailText = document.getElementById('deletedEmailText');
    if (emailText) emailText.textContent = email;
    const modalEl = document.getElementById('deleteSuccessModal');
    if (modalEl) {
      const modal = new bootstrap.Modal(modalEl);
      modal.show();
      const url = new URL(window.location.href);
      url.searchParams.delete('delete_success');
      url.searchParams.delete('email');
      window.history.replaceState({}, document.title, url.pathname);
    }
  }
})();

/*
 * MODAL ERROR TAUTAN PENGHAPUSAN DATA
 * Alur   :
 *   1. Dijalankan begitu file dimuat.
 *   2. Mengecek query param URL, apakah ada "delete_error" bernilai "expired" atau "invalid" (tandanya tautan konfirmasi penghapusan bermasalah).
 * Output :
 *   1. Modal notifikasi error ditampilkan dengan pesan sesuai jenis  masalahnya (kedaluwarsa atau tidak valid).
 *   2. Query param "delete_error" dibersihkan dari URL supaya modal tidak muncul lagi kalau halaman di-refresh.
 */
(function () {
  const params = new URLSearchParams(window.location.search);
  const deleteError = params.get('delete_error');
  if (deleteError === 'expired' || deleteError === 'invalid') {
    const messages = {
      expired: 'Tautan konfirmasi penghapusan data ini sudah kedaluwarsa. Tautan hanya berlaku selama 15 menit sejak email konfirmasi dikirim. Silakan ajukan permintaan penghapusan data kembali untuk mendapatkan tautan konfirmasi yang baru.',
      invalid: 'Tautan konfirmasi penghapusan data ini tidak valid atau sudah pernah digunakan sebelumnya. Jika Anda masih ingin menghapus data, silakan ajukan permintaan penghapusan data kembali untuk mendapatkan tautan konfirmasi yang baru.'
    };
    const textEl = document.getElementById('deleteErrorText');
    if (textEl) textEl.textContent = messages[deleteError];
    const modalEl = document.getElementById('deleteErrorModal');
    if (modalEl) {
      const modal = new bootstrap.Modal(modalEl);
      modal.show();
      const url = new URL(window.location.href);
      url.searchParams.delete('delete_error');
      window.history.replaceState({}, document.title, url.pathname);
    }
  }
})();

// ==========================================
// SECTION: Hero (Statistik Kontributor)
// ==========================================
/*
 * MENGANIMASIKAN ANGKA STATISTIK
 * Alur   :
 *   1. Menerima elemen tujuan dan nilai akhir.
 *   2. Menaikkan angka bertahap dari 0 memakai requestAnimationFrame, sedikit demi sedikit tiap frame sampai durasi animasi habis.
 * Output :
 *   1. Teks pada elemen berubah bertahap dari 0 sampai nilai akhir.
 *   2. Teks dipastikan berhenti tepat di nilai akhir tersebut.
 */
function animateCounter(el, endValue, duration = 1000) {
  if (!el) return;
  const start = 0;
  const startTime = performance.now();
  // Menjalankan satu langkah animasi angka
  function step(now) {
    const progress = Math.min((now - startTime) / duration, 1);
    const current = Math.floor(start + (endValue - start) * progress);
    el.textContent = current;
    if (progress < 1) {
      requestAnimationFrame(step);
    } else {
      el.textContent = endValue;
    }
  }
  requestAnimationFrame(step);
}

/*
 * MENAMPILKAN STATISTIK JUMLAH KONTRIBUTOR
 * Alur   :
 *   1. Dipanggil saat halaman selesai dimuat.
 *   2. Mengambil data statistik (normal, tinggi, pendek, sangat pendek) dari  endpoint "/pengisian/stats".
 * Output :
 *   1. Tiap angka statistik ditampilkan dengan animasi hitung naik.
 *   2. Kalau permintaan gagal, error dicatat di console tanpa mengganggu tampilan halaman.
 */
document.addEventListener('DOMContentLoaded', function () {
  fetch('/questionnaire/pengisian/stats')
    .then(response => {
      if (!response.ok) {
        throw new Error('Gagal mengambil data statistik, status: ' + response.status);
      }
      return response.json();
    })
    .then(stats => {
      animateCounter(document.getElementById('tinggi-count'), stats.tinggi);
      animateCounter(document.getElementById('normal-count'), stats.normal);
      animateCounter(document.getElementById('pendek-count'), stats.pendek);
      animateCounter(document.getElementById('severe-count'), stats.sangat_pendek);
    })
    .catch(error => console.error('Gagal mengambil statistik:', error));
});

// ==========================================
// SECTION: News (Berita Stunting)
// ==========================================
/*
 * MEMFORMAT TANGGAL PUBLIKASI BERITA
 * Alur   :
 *   1. Menerima tanggal publikasi mentah.
 *   2. Mencoba mengubahnya menjadi objek Date dan mengecek apakah valid.
 * Output :
 *   1. Mengembalikan tanggal dalam format Indonesia (mis. "9 September 2026").
 *   2. Mengembalikan teks kosong kalau tanggalnya tidak valid/kosong.
 */
function formatNewsDate(pubDate) {
  if (!pubDate) return '';
  const d = new Date(pubDate);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
}

/*
 * MENAMPILKAN KARTU BERITA SEPUTAR STUNTING
 * Alur   :
 *   1. Dipanggil saat halaman selesai dimuat (kalau ada wadah kartu berita di halaman).
 *   2. Mengambil daftar berita dari endpoint "/api/news/stunting".
 * Output :
 *   1. Maksimal 4 berita pertama ditampilkan sebagai kartu, masing-masing berisi judul, sumber, tanggal, dan tautan "Read More".
 *   2. Kalau tidak ada berita, ditampilkan pesan "belum ada berita".
 *   3. Kalau permintaan gagal, ditampilkan pesan "gagal memuat".
 */
document.addEventListener('DOMContentLoaded', function () {
  const container = document.getElementById('newsCardsContainer');
  if (!container) return;
  fetch('/api/news/stunting')
    .then(response => {
      if (!response.ok) {
        throw new Error('Gagal mengambil berita, status: ' + response.status);
      }
      return response.json();
    })
    .then(items => {
      if (!Array.isArray(items) || items.length === 0) {
        container.innerHTML = '<p class="col-12 text-center">Belum ada berita yang tersedia.</p>';
        return;
      }
      container.innerHTML = items.slice(0, 4).map(item => {
        const tanggal = formatNewsDate(item.pub_date);
        const sub = [item.source, tanggal].filter(Boolean).join(' • ');
        return `
        <div class="col-lg-3" data-aos="fade-up" data-aos-delay="100">
          <div class="service-card news-card">
            <div>
              <h3>${escapeHtml(item.title)}</h3>
              ${sub ? `<p class="news-card-meta">${escapeHtml(sub)}</p>` : ''}
              <a href="${item.link}" target="_blank" rel="noopener noreferrer" class="read-more">
                Read More <i class="bi bi-arrow-right"></i>
              </a>
            </div>
          </div>
        </div>
      `;
      }).join('');
    })
    .catch(error => {
      console.error('Gagal mengambil berita:', error);
      container.innerHTML = '<p class="col-12 text-center">Gagal memuat berita terbaru.</p>';
    });
});

// ==========================================
// SECTION: Contact Form
// ==========================================
/*
 * MENGIRIM FORM KONTAK
 * Alur   :
 *   1. Pengguna mengisi dan menekan tombol kirim pada form kontak.
 *   2. Data (nama, email, subjek, pesan) dikumpulkan.
 *   3. Data dikirim ke endpoint "/contact" lewat fetch.
 *   4. Tombol kirim dinonaktifkan sesaat supaya tidak terkirim dobel.
 * Output :
 *   1. Kalau berhasil, pesan konfirmasi terkirim ditampilkan dan form dikosongkan kembali.
 *   2. Kalau server mengembalikan error, pesan error ditampilkan lewat alert.
 *   3. Kalau terjadi masalah jaringan, muncul alert peringatan jaringan.
 *   4. Tombol kirim diaktifkan kembali setelah proses selesai.
 */
const contactForm = document.querySelector('.php-email-form');

if (contactForm) {
  contactForm.addEventListener('submit', function (e) {
    e.preventDefault();
    const formData = new FormData(this);
    const data = {
      name: formData.get('name'),
      email: formData.get('email'),
      subject: formData.get('subject'),
      message: formData.get('message')
    };
    const sentMessage = this.querySelector('.sent-message');
    const submitBtn = this.querySelector('button[type="submit"]');
    sentMessage.style.display = 'none';
    submitBtn.disabled = true;
    fetch('/contact', {
      method: 'POST',
      body: new URLSearchParams(data)
    })
      .then(response => response.json())
      .then(result => {
        if (result.message) {
          sentMessage.style.display = 'block';
          this.reset();
        } else {
          alert(result.error || 'Terjadi kesalahan.');
        }
        submitBtn.disabled = false;
      })
      .catch(error => {
        alert('Terjadi kesalahan jaringan. Silakan coba lagi.');
        console.error('Error:', error);
        submitBtn.disabled = false;
      });
  });
}
