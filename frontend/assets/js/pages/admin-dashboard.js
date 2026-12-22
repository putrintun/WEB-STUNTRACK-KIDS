// ==========================================
// SECTION: Global State & Constants
// ==========================================
// Warna badge status pertumbuhan (Normal/Tinggi/Pendek/Sangat Pendek) WHO
const STUNTING_COLORS = { 'Normal': '#1FA454', 'Tinggi': '#1FA454', 'Pendek': '#E8B93A', 'Sangat Pendek': '#F08C1C' };

// Warna badge status perbandingan (aman/pantau/waspada/telusuri/perhatian/darurat + varian "sangat ...")
const PERBANDINGAN_LEVEL_STYLE = {
  aman: { color: '#1FA454', bg: '#E5F7EA', border: '#BFE8CC' },
  pantau: { color: '#2D9CDB', bg: '#E3F3FC', border: '#B8E0F5' },
  waspada: { color: '#E8B93A', bg: '#FDF3DC', border: '#F0DFA0' },
  telusuri: { color: '#2D9CDB', bg: '#E3F3FC', border: '#B8E0F5' },
  perhatian: { color: '#E8B93A', bg: '#FDF3DC', border: '#F0DFA0' },
  darurat: { color: '#F08C1C', bg: '#FFF1DE', border: '#F6D9AE' },
  'sangat telusuri': { color: '#2D9CDB', bg: '#E3F3FC', border: '#B8E0F5' },
  'sangat perhatian': { color: '#E8B93A', bg: '#FDF3DC', border: '#F0DFA0' },
  'sangat darurat': { color: '#F08C1C', bg: '#FFF1DE', border: '#F6D9AE' }
};

const PM_RISIKO_KOLOM = ['Rendah', 'Sedang', 'Tinggi'];

// Warna badge status risiko (Rendah/Sedang/Tinggi) di tabel riwayat
const RISIKO_COLORS = {
  Rendah: { color: '#1FA454', bg: '#E5F7EA', border: '#BFE8CC' },
  Sedang: { color: '#E8B93A', bg: '#FDF3DC', border: '#F0DFA0' },
  Tinggi: { color: '#F08C1C', bg: '#FFF1DE', border: '#F6D9AE' }
};

let growthReferenceData = null;

// Judul, eyebrow, & deskripsi tiap tab yang ditampilkan di header halaman
const PAGE_TITLES = {
  overview: { eyebrow: 'Overview', title: 'Ringkasan Utama', desc: 'Statistik inti seluruh data balita dan orang tua secara real-time' },
  riwayat: { eyebrow: 'Riwayat', title: 'Riwayat Hasil Analisis', desc: 'Daftar hasil analisis dan data pengukuran yang telah tersimpan' },
  manajemen: { eyebrow: 'Kelola Data', title: 'Manajemen Data Orang Tua & Balita', desc: 'Kelola dan perbarui data orang tua serta balita yang terdaftar' }
};

let growthChartBoysInstance = null;
let growthChartGirlsInstance = null;
const RIWAYAT_PAGE_SIZE = 100;
let riwayatDataCache = [];
let riwayatCurrentPage = 1;
let riwayatSortKey = null;
let riwayatSortDir = 1;
let riwayatDetailModalInstance = null;
let riwayatDetailCurrentId = null;
let riwayatDetailCascadeInfo = { satuSatunyaRiwayat: false, satuSatunyaBalita: false };
let ortuDataCache = [];
let ortuSortKey = null;
let ortuSortDir = 1;
const ORTU_PAGE_SIZE = 100;
let ortuCurrentPage = 1;

// ==========================================
// SECTION: Chart.js Default Config
// ==========================================
/*
 * MENGATUR KONFIGURASI DEFAULT CHART.JS
 * Alur   :
 *   1. Memeriksa ketersediaan library Chart.js.
 *   2. Menerapkan pengaturan font, warna, dan tampilan tooltip serta legend secara global.
 * Output : Seluruh chart pada dashboard admin memakai tampilan default yang seragam.
 */
if (window.Chart) {
  Chart.defaults.font.family = "'Poppins', var(--default-font, sans-serif)";
  Chart.defaults.color = '#6c7686';
  Chart.defaults.borderColor = 'rgba(33, 46, 72, 0.07)';
  Chart.defaults.plugins.tooltip.backgroundColor = '#212E48';
  Chart.defaults.plugins.tooltip.titleColor = '#ffffff';
  Chart.defaults.plugins.tooltip.bodyColor = 'rgba(255,255,255,0.9)';
  Chart.defaults.plugins.tooltip.padding = 10;
  Chart.defaults.plugins.tooltip.cornerRadius = 8;
  Chart.defaults.plugins.tooltip.displayColors = true;
  Chart.defaults.plugins.tooltip.boxPadding = 4;
  Chart.defaults.plugins.legend.labels.usePointStyle = true;
  Chart.defaults.plugins.legend.labels.boxWidth = 8;
  Chart.defaults.plugins.legend.labels.padding = 16;
}

// ==========================================
// SECTION: Formatting Utilities
// ==========================================
/*
 * MENGAMANKAN TEKS UNTUK HTML
 * Alur   :
 *   1. Menerima nilai apa pun.
 *   2. Mengubahnya menjadi string.
 *   3. Mengganti karakter khusus HTML dengan entitas yang aman.
 * Output : Teks yang aman disisipkan ke dalam markup HTML.
 */
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

/*
 * MENGUBAH SETIAP KATA MENJADI TITLE CASE
 * Alur   :
 *   1. Menerima teks.
 *   2. Mengubah huruf pertama tiap kata menjadi huruf besar, mis. "sangat telusuri" -> "Sangat Telusuri".
 * Output : Teks dengan huruf pertama tiap kata dikapitalkan.
 */
function toWordTitleCase(text) {
  return (text || '').replace(/\b\w/g, c => c.toUpperCase());
}

/*
 * MEMFORMAT TEKS MENJADI TITLE CASE
 * Alur   :
 *   1. Menerima teks.
 *   2. Mengubahnya menjadi huruf kecil.
 *   3. Mengubah huruf pertama tiap kata menjadi huruf besar.
 * Output : Teks dengan format title case.
 */
function toTitleCase(str) {
  return (str || '').toLowerCase().replace(/\b\p{L}/gu, c => c.toUpperCase());
}

/*
 * MENGUBAH TANGGAL INDONESIA KE FORMAT ISO
 * Alur   :
 *   1. Menerima string tanggal Indonesia.
 *   2. Mem-parsing tanggal tersebut.
 *   3. Menyusun ulang menjadi format ISO (tahun-bulan-tanggal).
 * Output :
 *   1. String tanggal dalam format ISO.
 *   2. String kosong jika tanggal tidak valid.
 */
function indoDateToISO(str) {
  const d = parseDate(str);
  if (!d) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/*
 * MENGUBAH TANGGAL ISO KE FORMAT INDONESIA
 * Alur   :
 *   1. Menerima string tanggal ISO.
 *   2. Mem-parsing tanggal tersebut.
 *   3. Memformat ulang menjadi format tanggal Indonesia.
 * Output :
 *   1. String tanggal dalam format Indonesia.
 *   2. String kosong jika tanggal tidak valid.
 */
function isoToIndoDate(isoString) {
  const d = parseDate(isoString);
  return d ? formatTanggalIndo(d) : '';
}

/*
 * MEMFORMAT USIA DALAM BULAN
 * Alur   :
 *   1. Menerima total usia dalam bulan.
 *   2. Mengonversinya menjadi bagian tahun dan bulan.
 * Output :
 *   1. Teks usia dalam format "X tahun Y bulan".
 *   2. "-" jika nilai tidak valid.
 */
function formatUsiaBulan(usiaBulan) {
  if (usiaBulan === null || usiaBulan === undefined || isNaN(usiaBulan)) return '-';
  const total = Math.max(0, parseInt(usiaBulan, 10));
  const tahun = Math.floor(total / 12);
  const bulan = total % 12;
  const parts = [];
  if (tahun > 0) parts.push(`${tahun} tahun`);
  parts.push(`${bulan} bulan`);
  return parts.join(' ');
}

/*
 * MENGHITUNG UMUR BERDASARKAN TANGGAL LAHIR
 * Alur   :
 *   1. Mem-parsing tanggal lahir.
 *   2. Menghitung selisih tahun dan bulan terhadap tanggal saat ini.
 *   3. Menyesuaikan jika hari belum mencapai tanggal ulang tahun bulan
 *      tersebut.
 * Output :
 *   1. Teks umur dalam format "X tahun Y bulan".
 *   2. "-" jika tanggal tidak valid.
 */
function hitungUmur(tanggalLahirString) {
  const lahir = parseDate ? parseDate(tanggalLahirString) : new Date(tanggalLahirString);
  if (!lahir || isNaN(lahir.getTime())) return '-';
  const now = new Date();
  let tahun = now.getFullYear() - lahir.getFullYear();
  let bulan = now.getMonth() - lahir.getMonth();
  if (now.getDate() < lahir.getDate()) bulan--;
  if (bulan < 0) { tahun--; bulan += 12; }
  if (tahun < 0) return '-';
  const parts = [];
  if (tahun > 0) parts.push(`${tahun} tahun`);
  parts.push(`${bulan} bulan`);
  return parts.join(' ');
}

/*
 * MEMASTIKAN OPSI SELECT TERSEDIA
 * Alur   :
 *   1. Menerima elemen select dan sebuah nilai.
 *   2. Menambahkan opsi baru jika nilai tersebut belum ada dalam daftar opsi.
 * Output : Elemen select dijamin memiliki opsi untuk nilai yang diberikan.
 */
function ensureSelectOption(selectEl, value) {
  if (!value) return;
  const exists = Array.from(selectEl.options).some(o => o.value === value);
  if (!exists) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = value;
    selectEl.appendChild(opt);
  }
}

// ==========================================
// SECTION: Badge Helpers
// ==========================================
/*
 * MENORMALKAN TEKS STATUS PERTUMBUHAN
 * Alur   :
 *   1. Menerima teks status pertumbuhan.
 *   2. Membersihkan spasi dan huruf besar/kecil.
 *   3. Memetakannya ke kode kelas internal yang konsisten
 *      (normal/pendek/sangat/unknown).
 * Output : Kode kelas internal status pertumbuhan.
 */
function classifyStunting(status) {
  const s = (status || '').toString().trim().toLowerCase();
  if (s === 'normal') return 'normal';
  if (s === 'tinggi') return 'normal';
  if (s === 'pendek') return 'pendek';
  if (s === 'sangat pendek') return 'sangat';
  return 'unknown';
}

/*
 * MENENTUKAN CLASS BADGE STATUS PERTUMBUHAN
 * Alur   :
 *   1. Menormalkan teks status.
 *   2. Memetakannya ke nama class CSS badge yang sesuai.
 * Output : Nama class CSS untuk badge status pertumbuhan.
 */
function statusPillClass(status) {
  const key = classifyStunting(status);
  if (key === 'normal') return 'status-normal';
  if (key === 'pendek') return 'status-pendek';
  if (key === 'sangat') return 'status-sangat';
  return 'status-unknown';
}

/*
 * MEMBANGUN BADGE JENIS KELAMIN
 * Alur   :
 *   1. Menentukan apakah jenis kelamin laki-laki.
 *   2. Menyusun markup badge dengan class warna yang sesuai.
 * Output : Markup HTML badge jenis kelamin.
 */
function genderTag(gender) {
  const isLaki = (gender || '').toLowerCase().includes('laki');
  const cls = isLaki ? 'laki' : 'perempuan';
  return `<span class="gender-tag ${cls}">${escapeHtml(gender || '-')}</span>`;
}

/*
 * MEMBANGUN BADGE STATUS PERTUMBUHAN
 * Alur   :
 *   1. Menentukan class badge sesuai status.
 *   2. Menyusun markup badge dengan teks status yang sudah diamankan.
 * Output : Markup HTML badge status pertumbuhan.
 */
function statusPill(status) {
  const cls = statusPillClass(status);
  return `<span class="admin-status-pill ${cls}">${escapeHtml(status || 'N/A')}</span>`;
}

/*
 * MEMBANGUN BADGE STATUS RISIKO
 * Alur   :
 *   1. Mengambil warna sesuai status risiko (Rendah/Sedang/Tinggi) dari prediksi kuesioner.
 *   2. Menyusun markup badge dengan warna tersebut.
 * Output : Markup HTML badge status risiko.
 */
function risikoPill(status) {
  const style = RISIKO_COLORS[status] || { color: '#8C97A3', bg: '#F1F2F4', border: 'var(--admin-line)' };
  return `<span class="admin-status-pill" style="color:${style.color};background:${style.bg};border-color:${style.border};">${escapeHtml(status || 'N/A')}</span>`;
}

/*
 * MEMBANGUN BADGE STATUS PERBANDINGAN
 * Alur   :
 *   1. Mengambil warna sesuai level perbandingan (aman/pantau/waspada/telusuri/perhatian/darurat).
 *   2. Menyusun label dari level (sudah memuat awalan "sangat" dari backend untuk status "Sangat Pendek").
 *   3. Membangun markup badge.
 * Output : Markup HTML badge status perbandingan.
 */
function perbandinganPill(level) {
  const style = PERBANDINGAN_LEVEL_STYLE[level] || { color: '#8C97A3', bg: '#F1F2F4', border: 'var(--admin-line)' };
  const label = level ? toWordTitleCase(level) : 'N/A';
  return `<span class="admin-status-pill" style="color:${style.color};background:${style.bg};border-color:${style.border};">${escapeHtml(label)}</span>`;
}

/*
 * MENENTUKAN WARNA BADGE SKALA LIKERT
 * Alur   :
 *   1. Menerima id skala (1-5).
 *   2. Memetakannya ke warna merah, abu-abu, atau hijau sesuai tingkatannya.
 * Output : Objek warna latar dan teks untuk badge skala.
 */
function skalaBadgeStyle(idSkala) {
  if (idSkala <= 2) return { bg: '#FFF1DE', color: '#F08C1C' };
  if (idSkala === 3) return { bg: '#F1F2F6', color: '#6c7686' };
  return { bg: '#E5F7EA', color: '#1FA454' };
}

// ==========================================
// SECTION: Table Helpers (Sort & Pagination)
// ==========================================
/*
 * MEMPERBARUI IKON PENGURUTAN TABEL
 * Alur   :
 *   1. Memeriksa setiap header kolom yang dapat diurutkan.
 *   2. Menandai kolom aktif.
 *   3. Menyesuaikan ikon panah sesuai arah pengurutan.
 * Output : Ikon pengurutan pada header tabel sesuai kolom dan arah yang sedang aktif.
 */
function updateSortIcons(theadSelector, sortKey, sortDir) {
  document.querySelectorAll(theadSelector).forEach(th => {
    const key = th.dataset.key;
    const icon = th.querySelector('.sort-ic');
    th.classList.toggle('sort-active', key === sortKey);
    icon.className = 'bi sort-ic ' + (key === sortKey ? (sortDir === 1 ? 'bi-caret-up-fill' : 'bi-caret-down-fill') : 'bi-arrow-down-up');
  });
}

/*
 * MERENDER NAVIGASI PAGINATION
 * Alur   :
 *   1. Menghitung rentang nomor halaman yang ditampilkan di sekitar halaman aktif.
 *   2. Menyusun tombol navigasi beserta info jumlah data yang ditampilkan.
 * Output : Markup HTML navigasi pagination dimasukkan ke dalam container.
 */
function renderPaginationBar(containerId, currentPage, pageSize, totalItems, totalPages, gotoFnName) {
  const container = document.getElementById(containerId);
  if (!container) return;
  if (totalPages <= 1) { container.innerHTML = ''; return; }
  const maxShown = 7;
  let start = Math.max(1, currentPage - Math.floor(maxShown / 2));
  let end = Math.min(totalPages, start + maxShown - 1);
  start = Math.max(1, end - maxShown + 1);
  let html = `<div class="pagination-info">Menampilkan ${((currentPage - 1) * pageSize) + 1}&ndash;${Math.min(currentPage * pageSize, totalItems)} dari ${totalItems} data</div>`;
  html += `<button class="pg-btn pg-nav" data-pager="${gotoFnName}" data-page="${currentPage - 1}" ${currentPage === 1 ? 'disabled' : ''}><i class="bi bi-chevron-left"></i></button>`;
  if (start > 1) {
    html += `<button class="pg-btn" data-pager="${gotoFnName}" data-page="1">1</button>`;
    if (start > 2) html += `<span class="pg-ellipsis">&hellip;</span>`;
  }
  for (let p = start; p <= end; p++) {
    html += `<button class="pg-btn ${p === currentPage ? 'active' : ''}" data-pager="${gotoFnName}" data-page="${p}">${p}</button>`;
  }
  if (end < totalPages) {
    if (end < totalPages - 1) html += `<span class="pg-ellipsis">&hellip;</span>`;
    html += `<button class="pg-btn" data-pager="${gotoFnName}" data-page="${totalPages}">${totalPages}</button>`;
  }
  html += `<button class="pg-btn pg-nav" data-pager="${gotoFnName}" data-page="${currentPage + 1}" ${currentPage === totalPages ? 'disabled' : ''}><i class="bi bi-chevron-right"></i></button>`;
  container.innerHTML = html;
}

// ==========================================
// SECTION: Sesi Admin
// ==========================================
/*
 * MEMERIKSA SESI ADMIN SAAT HALAMAN DIMUAT
 * Alur   :
 *   1. Meminta status sesi ke server.
 *   2. Jika belum login, pengguna diarahkan ke halaman login.
 *   3. Jika sesi valid, email admin ditampilkan dan inisialisasi dashboard dijalankan.
 * Output : Dashboard admin hanya dapat diakses oleh admin yang sudah login.
 */
(async function checkSession() {
  try {
    const res = await fetch('/api/admin/session');
    const data = await res.json();
    if (!data.logged_in) { window.location.href = 'admin-login.html'; return; }
    document.getElementById('adminEmailLabel').textContent = data.email;
    initDashboard();
  } catch (e) {
    window.location.href = 'admin-login.html';
  }
})();

/*
 * MENANGANI KLIK TOMBOL LOGOUT
 * Alur   :
 *   1. Pengguna menekan tombol logout.
 *   2. Sesi admin diakhiri di server.
 * Output : Admin diarahkan kembali ke halaman login.
 */
document.getElementById('logoutBtn').addEventListener('click', async function () {
  await fetch('/api/admin/logout', { method: 'POST' });
  window.location.href = 'admin-login.html';
});

// ==========================================
// SECTION: Navigasi Tab Admin
// ==========================================
/*
 * MEMPERBARUI JUDUL HALAMAN SESUAI TAB AKTIF
 * Alur   :
 *   1. Menerima nama tab.
 *   2. Mencari data judul yang sesuai.
 *   3. Mengisi eyebrow, judul, dan deskripsi pada header halaman.
 * Output : Header halaman menampilkan judul sesuai tab yang sedang aktif.
 */
function updatePageTitle(tab) {
  const t = PAGE_TITLES[tab];
  if (!t) return;
  document.getElementById('pageTitleEyebrow').textContent = t.eyebrow;
  document.getElementById('pageTitleHeading').textContent = t.title;
  document.getElementById('pageTitleDesc').textContent = t.desc;
}

/*
 * MENANGANI KLIK PADA TAB NAVIGASI ADMIN
 * Alur   :
 *   1. Pengguna menekan salah satu tab.
 *   2. Tab dan section yang aktif ditukar.
 *   3. Judul halaman diperbarui.
 *   4. Data tab yang dituju dimuat ulang jika diperlukan.
 * Output : Section serta judul halaman berpindah sesuai tab yang dipilih.
 */
document.querySelectorAll('.admin-tab-link').forEach(link => {
  link.addEventListener('click', (e) => {
    e.preventDefault();
    document.querySelectorAll('.admin-tab-link').forEach(l => l.classList.remove('active'));
    document.querySelectorAll('.admin-section').forEach(s => s.classList.remove('active'));
    link.classList.add('active');
    document.getElementById('tab-' + link.dataset.tab).classList.add('active');
    updatePageTitle(link.dataset.tab);
    if (link.dataset.tab === 'riwayat') loadRiwayat().then(updateLastUpdatedBadge);
    if (link.dataset.tab === 'manajemen') loadOrtuData().then(updateLastUpdatedBadge);
  });
});

// ==========================================
// SECTION: Overview
// ==========================================
/*
 * MENGINISIALISASI DASHBOARD ADMIN
 * Alur   :
 *   1. Menjalankan seluruh proses pemuatan data awal dashboard (ringkasan, grafik pertumbuhan, faktor risiko, grafik pekerjaan & pendidikan, opsi filter).
 *   2. Memasang tab status matriks perbandingan.
 * Output : Dashboard admin terisi dengan data terbaru saat pertama dibuka.
 */
async function initDashboard() {
  updateLastUpdatedBadge();
  loadSummary();
  loadGrowthChart();
  loadRiskFactors();
  loadJobChart();
  loadEduChart();
  loadFilterOptions();
  initPmStatusTabs();
  initGrowthChartZoomButtons();
}

// ==========================================
// SECTION: Badge Data Terakhir Diperbarui
// ==========================================
/*
 * MEMFORMAT TANGGAL DAN JAM RINGKAS
 * Alur   :
 *   1. Menerima objek tanggal.
 *   2. Menyusun nama bulan singkat, angka tanggal, jam, dan menit dengan padding dua digit.
 * Output : Teks tanggal+jam ringkas untuk badge "Data terakhir diperbarui".
 */
function formatLastUpdated(date) {
  const monthsShort = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mi = String(date.getMinutes()).padStart(2, '0');
  return `${dd} ${monthsShort[date.getMonth()]} ${date.getFullYear()}, ${hh}:${mi}`;
}

/*
 * MEMPERBARUI BADGE "DATA TERAKHIR DIPERBARUI"
 * Alur   :
 *   1. Mengambil elemen badge.
 *   2. Mengisinya dengan waktu saat ini yang sudah diformat.
 * Output : Badge menandai kapan data dashboard (tab manapun) terakhir diambil dari server.
 */
function updateLastUpdatedBadge() {
  const el = document.getElementById('lastUpdatedValue');
  if (el) el.textContent = formatLastUpdated(new Date());
}

// ==========================================
// SECTION: Ringkasan (Summary Cards)
// ==========================================
/*
 * MEMUAT RINGKASAN DASHBOARD
 * Alur   :
 *   1. Meminta data ringkasan ke server.
 *   2. Menampilkan kartu statistik (jumlah orang tua, balita, pengisian, balita aktif/tidak aktif).
 *   3. Menjalankan animasi angka.
 *   4. Merender matriks perbandingan.
 * Output : Kartu ringkasan dan matriks perbandingan tampil dengan data terbaru.
 */
async function loadSummary() {
  try {
    const res = await fetch('/api/admin/summary');
    const d = await res.json();
    document.getElementById('summaryCards').innerHTML = `
      <div class="stat-card">
        <i class="bi bi-people-fill stat-decor"></i>
        <div class="stat-icon"><i class="bi bi-people-fill"></i></div>
        <div class="stat-body">
          <div class="stat-value"><span class="num" data-end="${d.jumlah_orang_tua}" data-decimals="0">0</span></div>
          <div class="stat-sub">Orang tua yang terdaftar</div>
        </div>
      </div>
      <div class="stat-card">
        <i class="bi bi-emoji-smile-fill stat-decor"></i>
        <div class="stat-icon"><i class="bi bi-emoji-smile-fill"></i></div>
        <div class="stat-body">
          <div class="stat-value"><span class="num" data-end="${d.jumlah_anak}" data-decimals="0">0</span></div>
          <div class="stat-sub">Balita yang terdaftar</div>
        </div>
      </div>
      <div class="stat-card">
        <i class="bi bi-file-earmark-check-fill stat-decor"></i>
        <div class="stat-icon"><i class="bi bi-clipboard2-pulse-fill"></i></div>
        <div class="stat-body">
          <div class="stat-value"><span class="num" data-end="${d.jumlah_pengisian}" data-decimals="0">0</span></div>
          <div class="stat-sub">Total pengisian kuesioner</div>
        </div>
      </div>
      <div class="stat-card">
        <i class="bi bi-check-circle-fill stat-decor"></i>
        <div class="stat-icon"><i class="bi bi-check-circle-fill"></i></div>
        <div class="stat-body">
          <div class="stat-value"><span class="num" data-end="${d.jumlah_balita_aktif}" data-decimals="0">0</span></div>
          <div class="stat-sub">Anak aktif (di bawah 5 tahun)</div>
        </div>
      </div>
      <div class="stat-card">
        <i class="bi bi-slash-circle-fill stat-decor"></i>
        <div class="stat-icon"><i class="bi bi-slash-circle-fill"></i></div>
        <div class="stat-body">
          <div class="stat-value"><span class="num" data-end="${d.jumlah_balita_tidak_aktif}" data-decimals="0">0</span></div>
          <div class="stat-sub">Anak tidak aktif (di atas 5 tahun)</div>
        </div>
      </div>
    `;
    animateStatValues();
    renderPerbandinganMatrix(d.matrix_perbandingan);
  } catch (e) {
    document.getElementById('summaryCards').innerHTML = '<div class="empty-note">Gagal memuat ringkasan.</div>';
    document.getElementById('perbandinganMatrixWrap').innerHTML = '<div class="empty-note">Gagal memuat matriks.</div>';
  }
}

/*
 * MENGANIMASIKAN NILAI STATISTIK
 * Alur   :
 *   1. Mengambil setiap elemen angka pada kartu ringkasan.
 *   2. Menjalankan animasi penghitungan dari 0 menuju nilai akhir dengan fungsi easing.
 * Output : Angka pada kartu ringkasan tampil bertambah secara animasi menuju nilai akhirnya.
 */
function animateStatValues() {
  const els = document.querySelectorAll('#summaryCards .num');
  els.forEach(el => {
    const end = parseFloat(el.dataset.end) || 0;
    const decimals = parseInt(el.dataset.decimals, 10) || 0;
    const duration = 900;
    const start = performance.now();
    // Menangani tick
    function tick(now) {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = end * eased;
      el.textContent = decimals > 0
        ? current.toFixed(decimals)
        : Math.round(current).toLocaleString('id-ID');
      if (progress < 1) requestAnimationFrame(tick);
      else el.textContent = decimals > 0 ? end.toFixed(decimals) : Math.round(end).toLocaleString('id-ID');
    }
    requestAnimationFrame(tick);
  });
}

// ==========================================
// SECTION: Matriks Perbandingan
// ==========================================
/*
 * MEMASANG TAB STATUS PADA MATRIKS PERBANDINGAN
 * Alur   :
 *   1. Mengambil tombol tab "Semua/Aktif/Tidak Aktif".
 *   2. Memasang event klik yang menandai tab aktif.
 *   3. Memuat ulang matriks sesuai status yang dipilih.
 * Output : Matriks perbandingan berubah sesuai tab status yang aktif.
 */
function initPmStatusTabs() {
  const tabs = document.querySelectorAll('.pm-status-tab');
  if (!tabs.length) return;
  tabs.forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.classList.contains('active')) return;
      tabs.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      loadMatrixForStatus(btn.dataset.status);
    });
  });
}

/*
 * MEMUAT ULANG MATRIKS PERBANDINGAN SESUAI STATUS BALITA
 * Alur   :
 *   1. Meminta data matriks perbandingan ke server berdasarkan status balita (Semua/Aktif/Tidak Aktif) yang dipilih.
 *   2. Merendernya.
 * Output : Matriks perbandingan tampil sesuai status balita yang dipilih.
 */
async function loadMatrixForStatus(status) {
  const wrap = document.getElementById('perbandinganMatrixWrap');
  try {
    const res = await fetch('/api/admin/summary?status_balita=' + encodeURIComponent(status));
    const d = await res.json();
    renderPerbandinganMatrix(d.matrix_perbandingan);
  } catch (e) {
    if (wrap) wrap.innerHTML = '<div class="empty-note">Gagal memuat matriks.</div>';
  }
}

/*
 * MERENDER TABEL SILANG STATUS PERTUMBUHAN X PREDIKSI RISIKO
 * Alur   :
 *   1. Menerima data matriks.
 *   2. Menampilkan pesan kosong jika belum ada data.
 *   3. Menyusun header, baris per status pertumbuhan (WHO), dan kolom per level risiko (kuesioner).
 *   4. Menyusun baris/kolom total beserta bar proporsi dan rincian jenis kelamin pada tiap sel.
 * Output : Tabel silang perbandingan status pertumbuhan dan risiko stunting tampil pada halaman overview.
 */
function renderPerbandinganMatrix(matrix) {
  const wrap = document.getElementById('perbandinganMatrixWrap');
  if (!wrap) return;
  if (!matrix || !matrix.rows || !matrix.rows.length) {
    wrap.innerHTML = '<div class="perb-matrix-empty">Belum ada data untuk ditampilkan.</div>';
    return;
  }
  const labelSel = (level) => level || '-';
  // Warna aksen kolom risiko (dipakai di header & juga jadi sumber "1 tempat"
  const RISK_COL_STYLE = {
    Rendah: '#1FA454',
    Sedang: '#E8B93A',
    Tinggi: '#F08C1C'
  };
  // Versi background (tint terang) dari RISK_COL_STYLE & STUNTING_COLORS, dipakai di sel Total
  const RISK_COL_BG = {
    Rendah: '#E5F7EA',
    Sedang: '#FDF3DC',
    Tinggi: '#FFF1DE'
  };
  const STUNTING_BG = {
    'Normal': '#E5F7EA',
    'Tinggi': '#E5F7EA',
    'Pendek': '#FDF3DC',
    'Sangat Pendek': '#FFF1DE'
  };
  const headerCols = PM_RISIKO_KOLOM.map(r => `
    <th class="pm-col-head-cell" style="--pm-col-c:${RISK_COL_STYLE[r] || '#8C97A3'}">
      <span class="pm-col-head">Risiko ${r.toLowerCase()}</span>
    </th>`).join('');
  const grandTotal = matrix.grand_total || 0;
  // Setiap kotak (sel isi maupun total) selalu menampilkan bar proporsi + angka dibuang biar angka bulat tidak tampil "6,00%".
  const formatPct = (value) => value.toLocaleString('id-ID', { maximumFractionDigits: 2 });
  // Lebar bar selalu sama persis dengan angka persentase yang ditampilkan
  const barRow = (pct, color) => `
    <span class="pm-cell-bar-row">
      <span class="pm-cell-bar"><span class="pm-cell-bar-fill" style="width:${pct}%;background:${color};"></span></span>
      <span class="pm-cell-pct">${formatPct(pct)}%</span>
    </span>`;
  // Rincian jenis kelamin, ditaruh sebaris dengan label level/unit 
  const genderInline = (gender) => {
    const laki = gender?.['Laki-laki'] || 0;
    const perempuan = gender?.['Perempuan'] || 0;
    return `
      <span class="pm-gender-inline">
        <span class="pm-gender-male"><i class="bi bi-gender-male"></i>${laki}</span>
        <span class="pm-gender-female"><i class="bi bi-gender-female"></i>${perempuan}</span>
      </span>`;
  };
  const bodyRows = matrix.rows.map(row => {
    const cells = PM_RISIKO_KOLOM.map(risiko => {
      const cell = row.cells[risiko] || { jumlah: 0, level: '', laki_laki: 0, perempuan: 0 };
      // Background kotak tetap abu-abu netral (warna hanya dipakai di sel Total, bukan grid tengah)
      const levelStyle = PERBANDINGAN_LEVEL_STYLE[cell.level] || { color: '#8C97A3', bg: '#F1F2F4' };
      const style = { color: levelStyle.color, bg: '#F5F6FB' };
      const isEmpty = !cell.jumlah;
      const pct = grandTotal ? (cell.jumlah / grandTotal) * 100 : 0;
      return `
        <td class="pm-cell${isEmpty ? ' pm-cell-empty' : ''}" style="--pm-color:${style.color};--pm-bg:${style.bg};">
          <div class="pm-cell-inner">
            <span class="pm-count">${cell.jumlah}</span>
            <span class="pm-level-row">
              <span class="pm-level">${labelSel(cell.level)}</span>
              ${genderInline({ 'Laki-laki': cell.laki_laki, 'Perempuan': cell.perempuan })}
            </span>
            ${barRow(pct, 'var(--pm-color, #2d465e)')}
          </div>
        </td>`;
    }).join('');
    const rowPct = grandTotal ? (row.total / grandTotal) * 100 : 0;
    return `
      <tr>
        <th class="pm-row-label" style="--pm-row-c:${STUNTING_COLORS[row.status_pertumbuhan] || '#8C97A3'}">${row.status_pertumbuhan}</th>
        ${cells}
        <td class="pm-total" style="--pm-color:${STUNTING_COLORS[row.status_pertumbuhan] || 'var(--navy)'};--pm-bg:${STUNTING_BG[row.status_pertumbuhan] || '#F1F2F4'};">
          <div class="pm-cell-inner">
            <span class="pm-total-num">${row.total}</span>
            <span class="pm-level-row">
              ${genderInline(row.total_gender)}
            </span>
            ${barRow(rowPct, STUNTING_COLORS[row.status_pertumbuhan] || 'var(--navy)')}
          </div>
        </td>
      </tr>`;
  }).join('');
  const totalCols = PM_RISIKO_KOLOM.map(r => {
    const count = matrix.col_totals[r] || 0;
    const pct = grandTotal ? (count / grandTotal) * 100 : 0;
    const color = RISK_COL_STYLE[r] || '#8C97A3';
    return `
      <th class="pm-total" style="--pm-color:${color};--pm-bg:${RISK_COL_BG[r] || '#F1F2F4'};">
        <div class="pm-cell-inner">
          <span class="pm-total-num">${count}</span>
          <span class="pm-level-row">
            ${genderInline(matrix.col_totals_gender?.[r])}
          </span>
          ${barRow(pct, color)}
        </div>
      </th>`;
  }).join('');
  wrap.innerHTML = `
    <div class="perb-matrix-scroll-hint"><i class="bi bi-arrow-left-right"></i> Geser untuk melihat semua kolom</div>
    <div class="perb-matrix-scroll">
      <table class="perb-matrix">
        <thead>
          <tr>
            <th class="pm-corner">
              <div class="pm-corner-diag">
                <span class="pm-corner-top">Risiko Stunting</span>
                <span class="pm-corner-bottom">Status Pertumbuhan</span>
              </div>
            </th>
            ${headerCols}
            <th class="pm-col-head-cell pm-total-head-cell" style="--pm-col-c:var(--navy)"><span class="pm-col-head">Total</span></th>
          </tr>
        </thead>
        <tbody>
          ${bodyRows}
          <tr class="pm-total-row">
            <th class="pm-row-label" style="--pm-row-c:var(--navy)">Total</th>
            ${totalCols}
            <td class="pm-total" style="--pm-color:var(--pink-deep);">
              <div class="pm-cell-inner">
                <span class="pm-total-num">${grandTotal}</span>
                <span class="pm-level-row">
                  ${genderInline(matrix.grand_total_gender)}
                </span>
                ${barRow(100, 'var(--pink-deep)')}
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>`;
}

// ==========================================
// SECTION: Grafik Pertumbuhan
// ==========================================
/*
 * MEMUAT GRAFIK PERTUMBUHAN
 * Alur   :
 *   1. Meminta data rata-rata tinggi badan dan referensi pertumbuhan WHO ke server.
 *   2. Membangun grafik untuk balita laki-laki dan perempuan, atau menampilkan pesan kosong jika belum ada data.
 * Output : Grafik pertumbuhan balita laki-laki dan perempuan beserta legendanya tampil pada halaman overview.
 */
async function loadGrowthChart() {
  try {
    const [avgRes] = await Promise.all([
      fetch('/api/admin/growth-average'),
      fetchGrowthReference()
    ]);
    const avgByGender = await avgRes.json();
    const boysData = avgByGender['Laki-laki'] || [];
    const girlsData = avgByGender['Perempuan'] || [];
    const boysHasData = boysData.some(d => d.jumlah_data > 0);
    const girlsHasData = girlsData.some(d => d.jumlah_data > 0);
    const boysWrap = document.getElementById('growthChartBoys').parentElement;
    const girlsWrap = document.getElementById('growthChartGirls').parentElement;
    if (!boysHasData) {
      boysWrap.innerHTML = '<div class="empty-note">Belum ada data pengisian.</div>';
    } else {
      const ctxBoys = document.getElementById('growthChartBoys').getContext('2d');
      growthChartBoysInstance = new Chart(ctxBoys, {
        type: 'line',
        data: buildGrowthChartData('Laki-laki', boysData),
        options: buildAdminGrowthChartOptions('Laki-laki', boysData, 'Laki-laki')
      });
    }
    if (!girlsHasData) {
      girlsWrap.innerHTML = '<div class="empty-note">Belum ada data pengisian.</div>';
    } else {
      const ctxGirls = document.getElementById('growthChartGirls').getContext('2d');
      growthChartGirlsInstance = new Chart(ctxGirls, {
        type: 'line',
        data: buildGrowthChartData('Perempuan', girlsData),
        options: buildAdminGrowthChartOptions('Perempuan', girlsData, 'Perempuan')
      });
    }
    renderAdminGrowthChartLegend([
      { label: '-3 SD', color: '#d9534f', keterangan: 'Batas paling bawah standar WHO. Balita di bawah garis ini termasuk kategori sangat pendek.' },
      { label: '-2 SD', color: '#F08C1C', keterangan: 'Batas kategori pendek (stunting) menurut WHO. Balita di bawah garis ini termasuk pendek.' },
      { label: '-1 SD', color: '#F08C1C', keterangan: 'Sedikit di bawah rata-rata, namun masih dalam rentang wajar.' },
      { label: 'Median WHO', color: '#8C97A3', dashed: true, keterangan: 'Tinggi rata-rata balita sehat pada usia yang sama menurut jenis kelamin, dipakai sebagai acuan standar WHO.' },
      { label: '+1 SD', color: '#8BC98E', keterangan: 'Sedikit di atas rata-rata, menunjukkan pertumbuhan yang baik.' },
      { label: '+2 SD', color: '#1FA454', keterangan: 'Tinggi di atas rata-rata standar WHO.' },
      { label: '+3 SD', color: '#0D7A3D', keterangan: 'Batas paling atas standar WHO.' },
      { label: 'Rata-rata Tinggi Badan', color: '#212E48', keterangan: 'Rata-rata tinggi badan balita terdaftar (sesuai jenis kelamin) pada tiap kelompok usia.' }
    ]);
  } catch (e) { console.error(e); }
}

/*
 * MEMBANGUN DATA GRAFIK PERTUMBUHAN
 * Alur   : Menyusun garis referensi WHO (-3 SD s.d. +3 SD dan median) serta titik rata-rata tinggi badan balita per usia berdasarkan jenis kelamin.
 * Output : Objek data (labels & datasets) siap dipakai oleh Chart.js.
 */
function buildGrowthChartData(genderKey, ageAvgData) {
  const ages = ageAvgData.map(d => d.usia_bulan);
  // Membulatkan nilai ke satu desimal
  const round1 = (v) => Math.round(v * 10) / 10;
  // Mengambil median pada usia tertentu
  const medianAt = (m) => getMedianHeight(genderKey, m);
  // Membangun garis referensi
  const refLine = (z) => ages.map(m => round1(getZScoreHeight(genderKey, m, z)));
  return {
    labels: ageAvgData.map(d => d.usia_bulan + ' bln'),
    datasets: [
      { label: '-3 SD', data: refLine(-3), borderColor: 'rgba(217,83,79,0.5)', borderWidth: 1.25, pointRadius: 0, fill: false, tension: 0.35, order: 2 },
      { label: '-2 SD', data: refLine(-2), borderColor: 'rgba(240,140,28,0.5)', borderWidth: 1.25, pointRadius: 0, fill: false, tension: 0.35, order: 2 },
      { label: '-1 SD', data: refLine(-1), borderColor: 'rgba(240,140,28,0.3)', borderWidth: 1.25, pointRadius: 0, fill: false, tension: 0.35, order: 2 },
      { label: 'Median WHO', data: ages.map(m => round1(medianAt(m))), borderColor: 'rgba(140,151,163,0.5)', borderWidth: 2, borderDash: [6, 4], pointRadius: 0, fill: false, tension: 0.35, order: 2 },
      { label: '+1 SD', data: refLine(1), borderColor: 'rgba(139,201,142,0.5)', borderWidth: 1.25, pointRadius: 0, fill: false, tension: 0.35, order: 2 },
      { label: '+2 SD', data: refLine(2), borderColor: 'rgba(31,164,84,0.5)', borderWidth: 1.25, pointRadius: 0, fill: false, tension: 0.35, order: 2 },
      { label: '+3 SD', data: refLine(3), borderColor: 'rgba(13,122,61,0.5)', borderWidth: 1.25, pointRadius: 0, fill: false, tension: 0.35, order: 2 },
      {
        label: 'Rata-rata Tinggi Badan (cm)',
        data: ageAvgData.map(d => d.rata_rata_tinggi),
        showLine: false,
        borderColor: '#212E48',
        backgroundColor: '#212E48',
        fill: false,
        spanGaps: false,
        pointRadius: 3.5,
        pointBackgroundColor: '#212E48',
        pointBorderColor: '#ffffff',
        pointBorderWidth: 1.5,
        pointHoverRadius: 7,
        pointHoverBackgroundColor: '#212E48',
        pointHoverBorderColor: '#ffffff',
        pointHoverBorderWidth: 2,
        order: -1
      }
    ]
  };
}

/*
 * MEMBANGUN OPSI GRAFIK PERTUMBUHAN ADMIN
 * Alur   :
 *   1. Menyusun konfigurasi tooltip (menampilkan detail SD dan rata-rata balita per usia).
 *   2. Menyusun pengaturan sumbu, termasuk label dan garis penekanan pada usia ulang tahun (12, 24, 36, 48, 60 bulan).
 * Output : Objek opsi Chart.js untuk grafik pertumbuhan admin.
 */
function buildAdminGrowthChartOptions(genderLabel, ageAvgData, genderKey) {
  const round1 = (v) => Math.round(v * 10) / 10;
  return {
    responsive: true, maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    hover: { mode: 'index', intersect: false },
    animation: { duration: 900, easing: 'easeOutQuart' },
    plugins: {
      legend: { display: false },
      zoom: {
        pan: { enabled: true, mode: 'x' },
        zoom: {
          wheel: { enabled: true, speed: 0.08 },
          pinch: { enabled: true },
          mode: 'x'
        },
        limits: { x: { min: 'original', max: 'original' } }
      },
      tooltip: {
        position: 'nearest',
        filter: (item) => item.datasetIndex === 0,
        callbacks: {
          title: (items) => {
            if (!items.length) return '';
            return `Usia ${ageAvgData[items[0].dataIndex].usia_bulan} bulan (${genderLabel})`;
          },
          label: (item) => {
            const d = ageAvgData[item.dataIndex];
            const m = d.usia_bulan;
            const medianWho = getMedianHeight(genderKey, m);
            const sdWho = getSDValue(genderKey, m);
            const lines = [
              `-3 SD: ${round1(medianWho - 3 * sdWho)} cm`,
              `-2 SD: ${round1(medianWho - 2 * sdWho)} cm`,
              `-1 SD: ${round1(medianWho - 1 * sdWho)} cm`,
              `Median WHO: ${round1(medianWho)} cm`,
              `+1 SD: ${round1(medianWho + 1 * sdWho)} cm`,
              `+2 SD: ${round1(medianWho + 2 * sdWho)} cm`,
              `+3 SD: ${round1(medianWho + 3 * sdWho)} cm`,
            ];
            if (d.rata_rata_tinggi !== null) {
              lines.push(`Rata-rata balita (n=${d.jumlah_data}): ${d.rata_rata_tinggi} cm`);
            }
            return lines;
          }
        }
      }
    },
    scales: {
      y: {
        title: { display: true, text: 'Tinggi Badan (cm)' },
        grid: { color: 'rgba(33,46,72,0.06)' }
      },
      x: {
        title: { display: true, text: 'Usia' },
        ticks: {
          autoSkip: false,
          callback: function (value) {
            const label = this.getLabelForValue(value);
            const m = parseInt(label, 10);
            return (m > 0 && m % 6 === 0) ? label : null;
          }
        },
        grid: {
          color: (ctx) => {
            const m = ctx.tick ? parseInt(ctx.tick.label, 10) : NaN;
            return [12, 24, 36, 48, 60].includes(m) ? 'rgba(33,46,72,0.35)' : 'rgba(33,46,72,0.06)';
          },
          lineWidth: (ctx) => {
            const m = ctx.tick ? parseInt(ctx.tick.label, 10) : NaN;
            return [12, 24, 36, 48, 60].includes(m) ? 2 : 1;
          }
        }
      }
    }
  };
}

/*
 * MERENDER LEGENDA GRAFIK PERTUMBUHAN ADMIN
 * Alur   :
 *   1. Menerima daftar item legenda.
 *   2. Menyusun swatch warna (termasuk pola putus-putus untuk median) beserta tooltip penjelasan.
 *   3. Memasang tooltip Bootstrap pada elemen yang dihasilkan.
 * Output : Legenda grafik pertumbuhan tampil dan dapat diklik untuk menyembunyikan/menampilkan dataset.
 */
function renderAdminGrowthChartLegend(items) {
  const container = document.getElementById('growthChartLegend');
  if (!container) return;
  container.innerHTML = items.map((item, index) => {
    const swatchStyle = item.dashed
      ? `background-image: repeating-linear-gradient(to right, ${item.color} 0 5px, transparent 5px 9px); background-color: transparent;`
      : `background-color: ${item.color};`;
    const tip = item.keterangan
      ? `<i class="bi bi-question-circle-fill admin-info-tip" data-bs-toggle="tooltip" data-bs-placement="top" title="${item.keterangan}" data-admin-action="stop-legend-propagation"></i>`
      : '';
    return `<button type="button" class="admin-growth-legend-item" data-admin-action="toggle-growth" data-index="${index}">
              <span class="gl-swatch" style="${swatchStyle}"></span><span class="gl-text">${item.label}</span>${tip}
            </button>`;
  }).join('');
  initTooltips(container);
}

/*
 * MENGUBAH VISIBILITAS DATASET PERTUMBUHAN ADMIN
 * Alur   :
 *   1. Menerima indeks dataset dan tombol legenda yang diklik.
 *   2. Mengubah status tampil/sembunyi dataset pada kedua grafik pertumbuhan (laki-laki dan perempuan).
 * Output :
 *   1. Garis dataset pada grafik pertumbuhan disembunyikan atau ditampilkan kembali.
 *   2. Tombol legenda ditandai sesuai statusnya.
 */
function toggleAdminGrowthDataset(datasetIndex, btnEl) {
  let nowHidden = null;
  [growthChartBoysInstance, growthChartGirlsInstance].forEach(inst => {
    if (!inst) return;
    const meta = inst.getDatasetMeta(datasetIndex);
    meta.hidden = meta.hidden === null ? !inst.data.datasets[datasetIndex].hidden : !meta.hidden;
    inst.update();
    nowHidden = !!meta.hidden;
  });
  if (nowHidden !== null) btnEl.classList.toggle('legend-hidden', nowHidden);
}

/*
 * MENANGANI KLIK TOMBOL ZOOM GRAFIK PERTUMBUHAN (LAKI-LAKI & PEREMPUAN)
 * Alur   :
 *   1. Memasang listener klik pada setiap tombol dengan atribut data-growth- action.
 *   2. Membaca jenis aksi (zoom in, zoom out, atau reset) dan grafik tujuan lewat data-chart-id.
 * Output :
 *   1. Grafik pertumbuhan terkait diperbesar atau diperkecil sesuai tombol yang ditekan.
 *   2. Grafik dikembalikan ke tampilan awal saat tombol reset ditekan.
 */
function initGrowthChartZoomButtons() {
  document.querySelectorAll('[data-growth-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.dataset.growthAction;
      const chartId = button.dataset.chartId;
      if (!chartId) return;
      if (action === 'zoom-in') zoomGrowthChart(chartId, 1.2);
      if (action === 'zoom-out') zoomGrowthChart(chartId, 0.8);
      if (action === 'reset') resetGrowthChartZoom(chartId);
    });
  });
}

// ==========================================
// SECTION: Faktor Risiko
// ==========================================
/*
 * MEMUAT DATA FAKTOR RISIKO STUNTING
 * Alur   :
 *   1. Meminta data faktor risiko teratas ke server.
 *   2. Menggunakan seluruh faktor (terurut dari pengaruh terbesar) dan menyesuaikan tinggi grafik dengan jumlah faktor.
 *   3. Membangun grafik batang horizontal, atau menampilkan pesan kosong jika belum ada data.
 * Output : Grafik batang faktor risiko stunting tampil pada halaman overview.
 */
async function loadRiskFactors() {
  try {
    const res = await fetch('/api/admin/top-risk-factors');
    const { data } = await res.json();
    const ctx = document.getElementById('riskFactorChart').getContext('2d');
    if (!data.length) {
      document.getElementById('riskFactorChart').parentElement.innerHTML = '<div class="empty-note">Belum ada data pengisian.</div>';
      return;
    }
    // Tampilkan semua faktor; tinggi kontainer menyesuaikan jumlah batang agar tetap terbaca
    const chartWrap = document.getElementById('riskFactorChart').parentElement;
    chartWrap.style.height = Math.max(300, data.length * 42 + 70) + 'px';
    new Chart(ctx, {
      type: 'bar',
      data: {
        labels: data.map(d => d.label),
        datasets: [{
          label: 'Besar Pengaruh terhadap Risiko Stunting',
          data: data.map(d => d.importance),
          backgroundColor: '#D9838C',
          hoverBackgroundColor: '#212E48',
          borderRadius: 6,
          borderSkipped: false,
          barPercentage: 0.7
        }]
      },
      options: {
        indexAxis: 'y', responsive: true, maintainAspectRatio: false,
        animation: { duration: 700, easing: 'easeOutQuart' },
        plugins: { legend: { display: false } },
        scales: {
          x: { title: { display: true, text: 'Besar Pengaruh' }, grid: { color: 'rgba(33,46,72,0.06)' } },
          y: { grid: { display: false } }
        }
      }
    });
  } catch (e) { console.error(e); }
}

// ==========================================
// SECTION: Profil Orang Tua (Grafik Pekerjaan & Pendidikan)
// ==========================================
/*
 * MEMUAT GRAFIK PEKERJAAN
 * Alur   :
 *   1. Meminta data distribusi pekerjaan orang tua ke server.
 *   2. Merender grafik doughnut dengan palet warna khusus pekerjaan, atau  menampilkan pesan kosong jika belum ada data.
 * Output : Grafik doughnut distribusi pekerjaan orang tua tampil pada halaman  overview.
 */
async function loadJobChart() {
  try {
    const res = await fetch('/api/admin/parent-job-distribution');
    const { data } = await res.json();
    if (!data.length) { document.getElementById('jobChart').closest('.doughnut-body').innerHTML = '<div class="empty-note">Belum ada data.</div>'; return; }
    const jobPalette = ['#7B4B2A', '#800020', '#F39C00', '#FFB023', '#FFE51F', '#FFF399', '#8AAB29', '#B5CE6A', '#56657C', '#8B9FBE', '#C0CDE1', '#9576C4', '#C6ADEC', '#EAA0A3', '#FFDCDB'];
    renderDoughnut('jobChart', data.map(d => d.pekerjaan), data.map(d => d.jumlah), 'jobChartLegend', jobPalette);
  } catch (e) { console.error(e); }
}

/*
 * MEMUAT GRAFIK PENDIDIKAN
 * Alur   :
 *   1. Meminta data distribusi pendidikan orang tua ke server.
 *   2. Merender grafik doughnut dengan palet warna khusus pendidikan, atau menampilkan pesan kosong jika belum ada data.
 * Output : Grafik doughnut distribusi pendidikan orang tua tampil pada halaman overview.
 */
async function loadEduChart() {
  try {
    const res = await fetch('/api/admin/parent-education-distribution');
    const { data } = await res.json();
    if (!data.length) { document.getElementById('eduChart').closest('.doughnut-body').innerHTML = '<div class="empty-note">Belum ada data.</div>'; return; }
    const eduPalette = ['#7B4B2A', '#DA8C02', '#FFE51F', '#8AAB29', '#56657C', '#9576C4', '#EAA0A3', '#53A9A7'];
    renderDoughnut('eduChart', data.map(d => d.pendidikan), data.map(d => d.jumlah), 'eduChartLegend', eduPalette);
  } catch (e) { console.error(e); }
}

/*
 * MERENDER GRAFIK DOUGHNUT GENERIK
 * Alur   :
 *   1. Menerima label, nilai, dan palet warna.
 *   2. Membangun grafik doughnut beserta legenda kustomnya.
 *   3. Dipakai bersama untuk chart pekerjaan dan pendidikan orang tua.
 * Output : Grafik doughnut dan legendanya tampil pada canvas yang dituju.
 */
function renderDoughnut(canvasId, labels, values, legendId, customPalette) {
  const ctx = document.getElementById(canvasId).getContext('2d');
  const palette = customPalette || ['#212E48', '#D9838C', '#E8B93A', '#1FA454', '#2d465e', '#EAA0A3', '#8BC98E', '#8C97A3', '#d9534f', '#0D7A3D'];
  const colors = labels.map((_, i) => palette[i % palette.length]);
  new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels, datasets: [{
        data: values,
        backgroundColor: colors,
        borderColor: '#ffffff',
        borderWidth: 2,
        hoverOffset: 10
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      cutout: '62%',
      animation: { duration: 700, easing: 'easeOutQuart' },
      plugins: { legend: { display: false }, tooltip: { enabled: true } }
    }
  });
  const legendEl = document.getElementById(legendId);
  if (legendEl) {
    legendEl.innerHTML = labels.map((label, i) => `
      <span class="doughnut-legend-item">
        <span class="dl-dot" style="background:${colors[i]};"></span>
        <span class="dl-label">${label}</span>
        <span class="dl-value">${values[i]}</span>
      </span>
    `).join('');
  }
}

// ==========================================
// SECTION: Riwayat Analisis
// ==========================================
/*
 * MEMUAT RIWAYAT ANALISIS
 * Alur   :
 *   1. Menyusun parameter pencarian dan filter tanggal.
 *   2. Meminta data riwayat ke server.
 *   3. Menyimpannya ke cache.
 *   4. Merender tabel dari halaman pertama.
 * Output : Tabel riwayat analisis terisi dengan data sesuai pencarian dan filter yang aktif.
 */
async function loadRiwayat() {
  const tbody = document.getElementById('riwayatTableBody');
  tbody.innerHTML = '<tr><td colspan="7" class="loading-note">Memuat data...</td></tr>';
  document.getElementById('riwayatPagination').innerHTML = '';
  const params = new URLSearchParams();
  const q = document.getElementById('riwayatSearch').value.trim();
  const dari = indoDateToISO(document.getElementById('riwayatDariFilter').value);
  const sampai = indoDateToISO(document.getElementById('riwayatSampaiFilter').value);
  if (q) params.set('q', q);
  if (dari) params.set('tanggal_dari', dari);
  if (sampai) params.set('tanggal_sampai', sampai);
  try {
    const res = await fetch('/api/admin/riwayat?' + params.toString());
    const { data } = await res.json();
    riwayatDataCache = data;
    riwayatCurrentPage = 1;
    renderRiwayatTable();
  } catch (e) {
    tbody.innerHTML = '<tr><td colspan="7" class="loading-note">Gagal memuat data</td></tr>';
  }
}

/*
 * MERENDER TABEL RIWAYAT
 * Alur   :
 *   1. Mengurutkan data riwayat dari cache jika ada kunci pengurutan aktif.
 *   2. Menampilkan pesan kosong jika tidak ada data.
 *   3. Memotong data sesuai halaman aktif.
 *   4. Menyusun baris tabel.
 * Output : Tabel riwayat, pagination, dan ikon pengurutan tampil sesuai halaman dan urutan yang aktif.
 */
function renderRiwayatTable() {
  const tbody = document.getElementById('riwayatTableBody');
  let data = riwayatDataCache;
  if (riwayatSortKey) {
    const key = riwayatSortKey, dir = riwayatSortDir;
    data = [...data].sort((a, b) => {
      const av = riwayatSortValue(a, key), bv = riwayatSortValue(b, key);
      if (av < bv) return -1 * dir;
      if (av > bv) return 1 * dir;
      return 0;
    });
  }
  if (!data.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="loading-note">Tidak ada data yang cocok</td></tr>';
    document.getElementById('riwayatPagination').innerHTML = '';
    updateSortIcons('#tab-riwayat thead th.th-sort', riwayatSortKey, riwayatSortDir);
    return;
  }
  const totalPages = Math.max(1, Math.ceil(data.length / RIWAYAT_PAGE_SIZE));
  if (riwayatCurrentPage > totalPages) riwayatCurrentPage = totalPages;
  const startIdx = (riwayatCurrentPage - 1) * RIWAYAT_PAGE_SIZE;
  const pageData = data.slice(startIdx, startIdx + RIWAYAT_PAGE_SIZE);
  tbody.innerHTML = pageData.map(r => `
    <tr>
      <td>${formatTanggalIndo(r.tanggal_pengisian)}</td>
      <td>
        <div class="stacked-cell">
          <span class="stacked-main">${toTitleCase(r.nama_balita)}</span>
          <span class="stacked-sub">${genderTag(r.jenis_kelamin)}</span>
        </div>
      </td>
      <td>
        <div class="stacked-cell">
          <span class="stacked-main">${escapeHtml(r.nama_orang_tua ? toTitleCase(r.nama_orang_tua) : 'Anonymous')}</span>
          <span class="stacked-sub">${escapeHtml(r.email || '')}</span>
        </div>
      </td>
      <td>${statusPill(r.status_pertumbuhan)}</td>
      <td>${risikoPill(r.status_risiko)}</td>
      <td>${perbandinganPill(r.status_perbandingan)}</td>
      <td><button class="btn-detail" data-admin-action="show-riwayat" data-id="${escapeHtml(r.id_pengisian)}"><i class="bi bi-eye"></i>Detail</button></td>
    </tr>
  `).join('');
  renderPaginationBar('riwayatPagination', riwayatCurrentPage, RIWAYAT_PAGE_SIZE, data.length, totalPages, 'goRiwayatPage');
  updateSortIcons('#tab-riwayat thead th.th-sort', riwayatSortKey, riwayatSortDir);
}

/*
 * MENENTUKAN NILAI PENGURUTAN RIWAYAT
 * Alur   :
 *   1. Menerima satu baris data riwayat dan kunci pengurutan.
 *   2. Mengembalikan nilai yang sesuai untuk dibandingkan saat pengurutan.
 * Output : Nilai pembanding untuk pengurutan tabel riwayat.
 */
function riwayatSortValue(r, key) {
  switch (key) {
    case 'tanggal_pengisian': return r.tanggal_pengisian || '';
    case 'nama_balita': return (r.nama_balita || '').toLowerCase();
    case 'nama_orang_tua': return (r.nama_orang_tua || 'Anonim').toLowerCase();
    case 'stunting': return ({ 'Normal': 0, 'Tinggi': 0, 'Pendek': 1, 'Sangat Pendek': 2 })[r.status_pertumbuhan] ?? 99;
    case 'status_risiko': return ({ 'Rendah': 0, 'Sedang': 1, 'Tinggi': 2 })[r.status_risiko] ?? 99;
    case 'status_perbandingan': return ({ aman: 0, pantau: 1, telusuri: 2, 'sangat telusuri': 3, waspada: 4, perhatian: 5, 'sangat perhatian': 6, darurat: 7, 'sangat darurat': 8 })[r.status_perbandingan] ?? 99;
    default: return '';
  }
}

/*
 * MENGATUR PENGURUTAN RIWAYAT
 * Alur   :
 *   1. Menerima kunci kolom yang diklik.
 *   2. Membalik arah urutan jika kolom sama dengan sebelumnya atau mengganti
 *      kunci jika kolom berbeda.
 *   3. Kembali ke halaman pertama.
 *   4. Merender ulang tabel.
 * Output : Tabel riwayat terurut ulang sesuai kolom dan arah yang dipilih.
 */
function setRiwayatSort(key) {
  if (riwayatSortKey === key) riwayatSortDir *= -1;
  else { riwayatSortKey = key; riwayatSortDir = 1; }
  riwayatCurrentPage = 1;
  renderRiwayatTable();
}

/*
 * BERPINDAH HALAMAN RIWAYAT
 * Alur   :
 *   1. Menerima nomor halaman yang dipilih.
 *   2. Menyimpannya sebagai halaman aktif.
 *   3. Merender ulang tabel riwayat.
 * Output : Tabel riwayat menampilkan data pada halaman yang dipilih.
 */
function goRiwayatPage(p) {
  riwayatCurrentPage = p;
  renderRiwayatTable();
}

/*
 * MENANGANI FILTER DAN RESET PENCARIAN RIWAYAT
 * Alur   :
 *   1. Pencarian dipicu lewat tombol filter atau tombol Enter pada kolom pencarian.
 *   2. Jika tombol reset ditekan, seluruh input pencarian dan filter tanggal dikosongkan.
 * Output : Tabel riwayat dimuat ulang sesuai input pencarian/filter terbaru.
 */
document.getElementById('riwayatFilterBtn').addEventListener('click', loadRiwayat);

document.getElementById('riwayatSearch').addEventListener('keydown', e => { if (e.key === 'Enter') loadRiwayat(); });

document.getElementById('riwayatResetBtn').addEventListener('click', () => {
  document.getElementById('riwayatSearch').value = '';
  document.getElementById('riwayatDariFilter').value = '';
  document.getElementById('riwayatSampaiFilter').value = '';
  loadRiwayat();
});

/*
 * MERENDER SECTION DETAIL JAWABAN KUESIONER
 * Alur   :
 *   1. Menampilkan pesan kosong jika data tidak tersedia.
 *   2. Menyusun markup berjenjang Variabel -> Indikator -> Item beserta badge  skala dan skor SRS tiap jawaban.
 * Output : Markup HTML detail jawaban kuesioner untuk modal riwayat.
 */
function buildJawabanKuesionerHtml(jawabanKuesioner) {
  if (!jawabanKuesioner || !jawabanKuesioner.length) {
    return '<div class="loading-note">Data jawaban kuesioner tidak tersedia.</div>';
  }
  return `<div class="kuesioner-detail-wrap">${jawabanKuesioner.map(variabel => {
    const indikatorHtml = (variabel.indikators || []).map(indikator => {
      const itemsHtml = (indikator.items || []).map(item => {
        const badge = skalaBadgeStyle(item.id_skala);
        return `
          <div class="kv-item-row">
            <div class="kv-item-q"><span class="kv-item-id">${escapeHtml(item.id_item)}</span>${escapeHtml(item.pertanyaan)}</div>
            <div class="kv-item-answer">
              <span class="kv-skala-badge" style="background:${badge.bg};color:${badge.color};">${escapeHtml(item.id_skala)} &middot; ${escapeHtml(item.skala_label)}</span>
              <span class="kv-skor">SRS ${item.skor_srs ?? '-'}</span>
            </div>
          </div>`;
      }).join('');
      return `
        <div class="kv-indikator">
          <div class="kv-indikator-title"><span class="kv-indikator-id">${escapeHtml(indikator.id_indikator)}</span>${escapeHtml(indikator.label)}</div>
          ${itemsHtml}
        </div>`;
    }).join('');
    return `
      <details class="kuesioner-variabel-group">
        <summary class="kv-summary">
          <span class="kv-id">${escapeHtml(variabel.id_variabel)}</span>
          <span class="kv-label">${escapeHtml(variabel.label)}</span>
          <span class="kv-count">${variabel.jumlah_item} item</span>
          <i class="bi bi-chevron-down kv-chevron"></i>
        </summary>
        <div class="kv-body">${indikatorHtml}</div>
      </details>`;
  }).join('')}</div>`;
}

/*
 * MENAMPILKAN DETAIL RIWAYAT
 * Alur   :
 *   1. Membuka modal detail.
 *   2. Menampilkan status memuat.
 *   3. Meminta data detail pengisian ke server.
 *   4. Menyusun markup hero, metrik, data orang tua, jawaban kuesioner,  prediksi risiko, kontribusi faktor risiko, dan perbandingan status pertumbuhan.
 * Output :
 *   1. Modal detail riwayat terisi lengkap.
 *   2. Pesan error ditampilkan jika gagal memuat data.
 */
async function showRiwayatDetail(idPengisian) {
  riwayatDetailCurrentId = idPengisian;
  riwayatDetailCascadeInfo = { satuSatunyaRiwayat: false, satuSatunyaBalita: false };
  const modal = riwayatDetailModalInstance || (riwayatDetailModalInstance = new bootstrap.Modal(document.getElementById('riwayatDetailModal')));
  const body = document.getElementById('riwayatDetailBody');
  body.innerHTML = '<div class="detail-loading"><i class="bi bi-hourglass-split"></i>Memuat detail...</div>';
  modal.show();
  try {
    const res = await fetch('/api/admin/riwayat/' + encodeURIComponent(idPengisian));
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || ('HTTP ' + res.status));
    }
    const d = await res.json();
    riwayatDetailCascadeInfo = {
      satuSatunyaRiwayat: !!d.satu_satunya_riwayat,
      satuSatunyaBalita: !!d.satu_satunya_balita_ortu,
    };
    const isLaki = (d.balita?.jenis_kelamin || '').toLowerCase().includes('laki');
    const kontribusiHtml = (d.kontribusi_risiko || []).map(k => `
      <tr>
        <td>${k.label}</td>
        <td>${k.weighted ?? '-'}</td>
        <td>${k.z_score ?? '-'}</td>
        <td>${k.kontribusi ?? '-'}</td>
        <td>${k.kontribusi > 0
        ? '<span class="risk-badge up"><i class="bi bi-arrow-up-short"></i>Meningkatkan</span>'
        : '<span class="risk-badge down"><i class="bi bi-arrow-down-short"></i>Menurunkan</span>'}</td>
      </tr>
    `).join('') || '<tr><td colspan="5" class="loading-note">Tidak ada data faktor risiko stunting</td></tr>';
    const jawabanKuesionerHtml = buildJawabanKuesionerHtml(d.jawaban_kuesioner);
    const pk = d.prediksi_keseluruhan;
    const prediksiRisikoHtml = pk ? `
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <div style="flex:1;min-width:140px;background:#F8F9FC;border:1px solid var(--admin-line);border-radius:var(--r-md);padding:12px 14px;text-align:center;">
            <div style="font-size:0.62rem;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:0.04em;">Skor Prediksi</div>
            <div style="font-size:1.1rem;font-weight:800;color:${pk.warna.accent};margin-top:5px;">${pk.z_score >= 0 ? '+' : ''}${Number(pk.z_score).toFixed(2)}</div>
          </div>
          <div style="flex:1;min-width:140px;background:#F8F9FC;border:1px solid var(--admin-line);border-radius:var(--r-md);padding:12px 14px;text-align:center;">
            <div style="font-size:0.62rem;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:0.04em;">Klasifikasi Risiko</div>
            <span style="display:inline-block;margin-top:6px;padding:3px 11px;border-radius:20px;background:${pk.warna.accent};color:#fff;font-size:0.72rem;font-weight:700;">RISIKO ${escapeHtml((pk.label || '').toUpperCase())}</span>
          </div>
        </div>` : '<div class="loading-note">Data prediksi risiko tidak tersedia.</div>';
    // Perbandingan status pertumbuhan (WHO) vs kategori risiko kuesioner
    const pb = d.perbandingan_detail;
    const perbandinganHtml = pb ? `
      <div style="background:#F8F9FC;border:1px solid var(--admin-line);border-radius:var(--r-md);padding:14px 16px;">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap;">
          <div style="font-size:0.85rem;font-weight:800;color:var(--navy);flex:1;min-width:0;">${escapeHtml(pb.label)}</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
          <div style="flex:1;min-width:140px;background:#fff;border:1px solid var(--admin-line);border-radius:10px;padding:8px 10px;">
            <div style="font-size:0.62rem;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:0.04em;">Status Pertumbuhan</div>
            <div style="font-size:0.82rem;font-weight:800;color:var(--navy);">${escapeHtml(pb.status_pertumbuhan)}</div>
          </div>
          <div style="flex:1;min-width:140px;background:#fff;border:1px solid var(--admin-line);border-radius:10px;padding:8px 10px;">
            <div style="font-size:0.62rem;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:0.04em;">Risiko Kuesioner</div>
            <div style="font-size:0.82rem;font-weight:800;color:${(pk && pk.warna && pk.warna.accent) || 'var(--navy)'};">${escapeHtml(pb.kategori_risiko)}</div>
          </div>
        </div>
      </div>` : '<div class="loading-note">Data perbandingan tidak tersedia.</div>';
    body.innerHTML = `
      <div class="detail-hero">
        <div class="detail-avatar ${isLaki ? 'laki' : 'perempuan'}">
          ${(d.balita?.nama_balita || '?').trim().charAt(0).toUpperCase()}
        </div>
        <div class="detail-hero-info">
          <h5>${d.balita?.nama_balita ? toTitleCase(d.balita.nama_balita) : '-'}</h5>
          <div class="detail-sub">${genderTag(d.balita?.jenis_kelamin)} &middot; ${formatUsiaBulan(d.usia_bulan)} &middot; Diisi ${formatTanggalIndo(d.tanggal_pengisian)}</div>
          <div class="detail-sub"><i class="bi bi-calendar-event" style="margin-right:5px;"></i>Lahir ${formatTanggalIndo(d.balita?.tanggal_lahir)}</div>
        </div>
        ${statusPill(d.status_pertumbuhan)}
      </div>
      <div class="detail-metrics">
        <div class="detail-metric"><div class="dm-label">Tinggi Badan</div><div class="dm-value">${d.tb_balita ?? '-'} cm</div></div>
        <div class="detail-metric"><div class="dm-label">Berat Badan</div><div class="dm-value">${d.bb_balita ?? '-'} kg</div></div>
        <div class="detail-metric"><div class="dm-label">Z-Score</div><div class="dm-value">${d.nilai_tbu ?? '-'}</div></div>
      </div>
      <div class="detail-section-title"><i class="bi bi-people-fill"></i>Data Orang Tua</div>
      <div class="detail-info-grid">
        <div class="detail-info-item"><span class="dii-label">Nama</span><span class="dii-value">${d.orang_tua?.nama_orang_tua ? toTitleCase(d.orang_tua.nama_orang_tua) : 'Anonymous'}</span></div>
        <div class="detail-info-item"><span class="dii-label">Tanggal Lahir</span><span class="dii-value">${formatTanggalIndo(d.orang_tua?.tanggal_lahir)}</span></div>
        <div class="detail-info-item"><span class="dii-label">Email</span><span class="dii-value">${d.orang_tua?.email ?? '-'}</span></div>
        <div class="detail-info-item"><span class="dii-label">Pekerjaan</span><span class="dii-value">${d.orang_tua?.pekerjaan ?? '-'}</span></div>
        <div class="detail-info-item"><span class="dii-label">Pendidikan</span><span class="dii-value">${d.orang_tua?.pendidikan ?? '-'}</span></div>
        <div class="detail-info-item"><span class="dii-label">Riwayat Gondok</span><span class="dii-value">${d.orang_tua?.riwayat_gondok ?? '-'}</span></div>
        <div class="detail-info-item full"><span class="dii-label">Alamat</span><span class="dii-value">${d.orang_tua?.alamat ?? '-'}</span></div>
      </div>
      <div class="detail-section-title"><i class="bi bi-list-check"></i>Detail Jawaban Kuesioner</div>
      ${jawabanKuesionerHtml}
      <div class="detail-section-title"><i class="bi bi-graph-up-arrow"></i>Prediksi Risiko Stunting</div>
      ${prediksiRisikoHtml}
      <div class="detail-section-title"><i class="bi bi-bar-chart-fill"></i>Kontribusi Faktor Risiko Stunting</div>
      <div class="risk-table-wrap" style="overflow-x:auto;">
        <table class="admin-table">
          <thead><tr><th>Faktor</th><th>Komposit</th><th>Z-Score</th><th>Kontribusi</th><th>Arah</th></tr></thead>
          <tbody>${kontribusiHtml}</tbody>
        </table>
      </div>
      <div class="detail-section-title"><i class="bi bi-clipboard2-pulse-fill"></i>Perbandingan Status Pertumbuhan &amp; Prediksi Risiko STunting</div>
      ${perbandinganHtml}
    `;
  } catch (e) {
    body.innerHTML = '<div class="detail-error"><i class="bi bi-exclamation-octagon"></i>Gagal memuat detail. Silakan coba lagi.</div>';
  }
}

/*
 * MENGHAPUS HASIL ANALISIS RIWAYAT DARI MODAL DETAIL
 * Alur   :
 *   1. Pengguna menekan tombol hapus.
 *   2. Konfirmasi ditampilkan (dengan peringatan tambahan jika balita atau orang tua akan ikut terhapus).
 *   3. Request hapus dikirim ke server.
 * Output :
 *   1. Riwayat terhapus.
 *   2. Tabel riwayat (dan data orang tua jika terkait) dimuat ulang.
 *   3. Modal detail ditutup.
 */
document.getElementById('riwayatHapusBtn').addEventListener('click', async () => {
  if (!riwayatDetailCurrentId) return;
  let confirmMsg = 'Yakin ingin menghapus hasil analisis ini? Tindakan ini tidak dapat dibatalkan.';
  if (riwayatDetailCascadeInfo.satuSatunyaRiwayat) {
    confirmMsg += ' Riwayat ini merupakan satu-satunya riwayat analisis balita tersebut. Penghapusan riwayat akan menyebabkan data balita ikut terhapus.';
    if (riwayatDetailCascadeInfo.satuSatunyaBalita) {
      confirmMsg += ' Karena balita ini merupakan anak terakhir yang terdaftar pada orang tua tersebut, data orang tua juga akan ikut terhapus secara otomatis.';
    }
  }
  if (!confirm(confirmMsg)) return;
  const btn = document.getElementById('riwayatHapusBtn');
  const originalHtml = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<i class="bi bi-hourglass-split" style="margin-right:6px;"></i>Menghapus...';
  try {
    const res = await fetch('/api/admin/riwayat/' + riwayatDetailCurrentId, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'delete failed');
    if (riwayatDetailModalInstance) riwayatDetailModalInstance.hide();
    riwayatDetailCurrentId = null;
    loadRiwayat();
    if (data.balita_deleted || data.ortu_deleted) {
      if (typeof loadOrtuData === 'function') loadOrtuData();
    }
    alert(data.message || 'Hasil analisis berhasil dihapus.');
  } catch (e) {
    alert('Gagal menghapus hasil analisis. Silakan coba lagi.');
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalHtml;
  }
});

// ==========================================
// SECTION: Data Orang Tua
// ==========================================
/*
 * MEMUAT DATA ORANG TUA
 * Alur   :
 *   1. Menyusun parameter pencarian dan filter pekerjaan/pendidikan.
 *   2. Meminta data orang tua ke server.
 *   3. Menyimpannya ke cache.
 *   4. Merender tabel dari halaman pertama.
 * Output : Tabel data orang tua terisi sesuai pencarian dan filter yang aktif.
 */
async function loadOrtuData() {
  const tbody = document.getElementById('ortuTableBody');
  tbody.innerHTML = '<tr><td colspan="6" class="loading-note">Memuat data...</td></tr>';
  document.getElementById('ortuPagination').innerHTML = '';
  const params = new URLSearchParams();
  const q = document.getElementById('ortuSearch').value.trim();
  const pekerjaan = document.getElementById('ortuPekerjaanFilter').value;
  const pendidikan = document.getElementById('ortuPendidikanFilter').value;
  if (q) params.set('q', q);
  if (pekerjaan) params.set('pekerjaan', pekerjaan);
  if (pendidikan) params.set('pendidikan', pendidikan);
  try {
    const res = await fetch('/api/admin/orangtua?' + params.toString());
    const { data } = await res.json();
    ortuDataCache = data;
    ortuCurrentPage = 1;
    renderOrtuTable();
  } catch (e) {
    tbody.innerHTML = '<tr><td colspan="6" class="loading-note">Gagal memuat data</td></tr>';
  }
}

/*
 * MEMUAT OPSI FILTER
 * Alur   :
 *   1. Meminta daftar pekerjaan dan pendidikan yang tersedia ke server.
 *   2. Menambahkannya sebagai opsi pada select filter data orang tua.
 * Output : Dropdown filter pekerjaan dan pendidikan terisi pilihan sesuai data yang ada.
 */
async function loadFilterOptions() {
  try {
    const res = await fetch('/api/admin/filter-options');
    const d = await res.json();
    const pekerjaanSel = document.getElementById('ortuPekerjaanFilter');
    const pendidikanSel = document.getElementById('ortuPendidikanFilter');
    d.pekerjaan.forEach(p => pekerjaanSel.add(new Option(p, p)));
    d.pendidikan.forEach(p => pendidikanSel.add(new Option(p, p)));
  } catch (e) { console.error(e); }
}

/*
 * MERENDER TABEL ORANG TUA
 * Alur   :
 *   1. Mengurutkan data orang tua dari cache jika ada kunci pengurutan aktif.
 *   2. Menampilkan pesan kosong jika tidak ada data.
 *   3. Memotong data sesuai halaman aktif.
 *   4. Menyusun baris tabel.
 * Output : Tabel data orang tua, pagination, dan ikon pengurutan tampil sesuai halaman dan urutan yang aktif.
 */
function renderOrtuTable() {
  const tbody = document.getElementById('ortuTableBody');
  let data = ortuDataCache;
  if (ortuSortKey) {
    const key = ortuSortKey, dir = ortuSortDir;
    data = [...data].sort((a, b) => {
      const av = (a[key] || (key === 'nama_orang_tua' ? 'Anonymous' : '')).toLowerCase();
      const bv = (b[key] || (key === 'nama_orang_tua' ? 'Anonymous' : '')).toLowerCase();
      if (av < bv) return -1 * dir;
      if (av > bv) return 1 * dir;
      return 0;
    });
  }
  if (!data.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="loading-note">Tidak ada data yang cocok</td></tr>';
    document.getElementById('ortuPagination').innerHTML = '';
    updateSortIcons('#tab-manajemen thead th.th-sort', ortuSortKey, ortuSortDir);
    return;
  }
  const totalPages = Math.max(1, Math.ceil(data.length / ORTU_PAGE_SIZE));
  if (ortuCurrentPage > totalPages) ortuCurrentPage = totalPages;
  const startIdx = (ortuCurrentPage - 1) * ORTU_PAGE_SIZE;
  const pageData = data.slice(startIdx, startIdx + ORTU_PAGE_SIZE);
  tbody.innerHTML = pageData.map(o => `
    <tr>
      <td>${escapeHtml(o.nama_orang_tua ? toTitleCase(o.nama_orang_tua) : 'Anonymous')}</td>
      <td>${escapeHtml(o.email || '-')}</td>
      <td>${escapeHtml(o.pekerjaan || '-')}</td>
      <td>${escapeHtml(o.pendidikan || '-')}</td>
      <td class="col-anak">
        <button class="btn-anak" data-admin-action="open-anak" data-id="${escapeHtml(o.id_orang_tua)}" ${!o.anak.length ? 'disabled' : ''}>
          <span class="anak-label"><i class="bi bi-people"></i>Balita</span>
          <span class="count-dot">${o.anak.length}</span>
        </button>
      </td>
      <td class="col-aksi"><button class="btn-edit" data-admin-action="edit-ortu" data-id="${escapeHtml(o.id_orang_tua)}">Edit</button></td>
    </tr>
  `).join('');
  renderPaginationBar('ortuPagination', ortuCurrentPage, ORTU_PAGE_SIZE, data.length, totalPages, 'goOrtuPage');
  updateSortIcons('#tab-manajemen thead th.th-sort', ortuSortKey, ortuSortDir);
}

/*
 * BERPINDAH HALAMAN DATA ORANG TUA
 * Alur   :
 *   1. Menerima nomor halaman yang dipilih.
 *   2. Menyimpannya sebagai halaman aktif.
 *   3. Merender ulang tabel orang tua.
 * Output : Tabel data orang tua menampilkan data pada halaman yang dipilih.
 */
function goOrtuPage(p) {
  ortuCurrentPage = p;
  renderOrtuTable();
}

/*
 * MENGATUR PENGURUTAN DATA ORANG TUA
 * Alur   :
 *   1. Menerima kunci kolom yang diklik.
 *   2. Membalik arah urutan jika kolom sama dengan sebelumnya atau mengganti kunci jika kolom berbeda.
 *   3. Kembali ke halaman pertama.
 *   4. Merender ulang tabel.
 * Output : Tabel data orang tua terurut ulang sesuai kolom dan arah yang dipilih.
 */
function setOrtuSort(key) {
  if (ortuSortKey === key) ortuSortDir *= -1;
  else { ortuSortKey = key; ortuSortDir = 1; }
  ortuCurrentPage = 1;
  renderOrtuTable();
}

/*
 * MENANGANI FILTER DAN RESET PENCARIAN DATA ORANG TUA
 * Alur   :
 *   1. Pencarian dipicu lewat tombol filter atau tombol Enter pada kolom pencarian.
 *   2. Jika tombol reset ditekan, seluruh input pencarian dan filter pekerjaan/pendidikan dikosongkan.
 * Output : Tabel data orang tua dimuat ulang sesuai input pencarian/filter terbaru.
 */
document.getElementById('ortuFilterBtn').addEventListener('click', loadOrtuData);

document.getElementById('ortuSearch').addEventListener('keydown', e => { if (e.key === 'Enter') loadOrtuData(); });

document.getElementById('ortuResetBtn').addEventListener('click', () => {
  document.getElementById('ortuSearch').value = '';
  document.getElementById('ortuPekerjaanFilter').value = '';
  document.getElementById('ortuPendidikanFilter').value = '';
  loadOrtuData();
});

// ==========================================
// SECTION: Modal Daftar Balita
// ==========================================
/*
 * MERENDER DAFTAR BALITA PADA MODAL
 * Alur   :
 *   1. Menerima data orang tua.
 *   2. Menampilkan namanya pada judul modal.
 *   3. Menyusun kartu tiap balita beserta tombol edit dan hapus.
 * Output : Daftar balita milik orang tua tersebut tampil pada modal.
 */
function renderAnakModalList(o) {
  document.getElementById('anakModalOrtuNama').textContent = '- ' + (o.nama_orang_tua ? toTitleCase(o.nama_orang_tua) : 'Anonymous');
  const body = document.getElementById('anakModalBody');
  body.innerHTML = o.anak.map(a => {
    const isLaki = (a.jenis_kelamin || '').toLowerCase().includes('laki');
    const namaBalitaTC = toTitleCase(a.nama_balita);
    return `
      <div class="anak-list-item">
        <div class="anak-list-avatar ${isLaki ? 'laki' : 'perempuan'}">${(a.nama_balita || '?').trim().charAt(0).toUpperCase()}</div>
        <div class="anak-list-info">
          <div class="ali-nama">${namaBalitaTC}</div>
          <div class="ali-sub">${genderTag(a.jenis_kelamin)}</div>
        </div>
        <div class="anak-list-actions">
          <a href="#" class="anak-action-btn anak-action-edit" data-admin-action="edit-anak" data-id="${escapeHtml(a.id_balita)}" data-nama="${escapeHtml(namaBalitaTC)}" data-tanggal="${escapeHtml(a.tanggal_lahir)}" data-gender="${escapeHtml(a.jenis_kelamin)}" title="Edit"><i class="bi bi-pencil-square"></i></a>
          <a href="#" class="anak-action-btn anak-action-delete" data-admin-action="delete-anak" data-id="${escapeHtml(a.id_balita)}" data-nama="${escapeHtml(namaBalitaTC)}" data-ortu-id="${escapeHtml(o.id_orang_tua)}" title="Hapus"><i class="bi bi-trash3-fill"></i></a>
        </div>
      </div>
    `;
  }).join('') || '<div class="loading-note">Belum ada balita terdaftar</div>';
}

/*
 * MEMBUKA MODAL DAFTAR BALITA
 * Alur   :
 *   1. Mencari data orang tua sesuai id dari cache.
 *   2. Merender daftar balitanya.
 *   3. Menampilkan modal.
 * Output : Modal daftar balita milik orang tua terpilih ditampilkan.
 */
function openAnakModal(idOrangTua) {
  const o = ortuDataCache.find(x => x.id_orang_tua === idOrangTua);
  if (!o) return;
  renderAnakModalList(o);
  new bootstrap.Modal(document.getElementById('anakModal')).show();
}

/*
 * MEMBUKA EDIT BALITA DARI MODAL DAFTAR BALITA
 * Alur   :
 *   1. Menutup modal daftar balita terlebih dahulu.
 *   2. Membuka modal edit balita setelah modal sebelumnya benar-benar tertutup (dengan batas waktu cadangan jika event penutupan tidak terpicu).
 * Output : Modal edit balita tampil setelah modal daftar balita tertutup.
 */
function openEditBalitaFromAnakModal(idBalita, nama, tanggalLahir, jenisKelamin) {
  const anakModalEl = document.getElementById('anakModal');
  const anakModalInstance = bootstrap.Modal.getInstance(anakModalEl);
  if (!anakModalInstance) {
    openEditBalita(idBalita, nama, tanggalLahir, jenisKelamin);
    return;
  }
  let opened = false;
  const openOnce = () => {
    if (opened) return;
    opened = true;
    openEditBalita(idBalita, nama, tanggalLahir, jenisKelamin);
  };
  anakModalEl.addEventListener('hidden.bs.modal', openOnce, { once: true });
  setTimeout(openOnce, 400);
  anakModalInstance.hide();
}

/*
 * MENGHAPUS BALITA DARI MODAL
 * Alur   :
 *   1. Memeriksa apakah balita ini satu-satunya milik orang tuanya.
 *   2. Menampilkan konfirmasi dengan peringatan tambahan jika perlu.
 *   3. Mengirim request hapus ke server.
 *   4. Memperbarui tampilan modal atau menutupnya jika tidak ada balita tersisa.
 * Output :
 *   1. Data balita terhapus.
 *   2. Daftar orang tua dimuat ulang.
 *   3. Modal diperbarui sesuai kondisi terbaru.
 */
async function deleteAnakFromModal(idBalita, namaBalita, idOrangTua) {
  const ortuSebelum = ortuDataCache.find(x => x.id_orang_tua === idOrangTua);
  const anakTerakhir = !!ortuSebelum && ortuSebelum.anak.length === 1;
  let confirmMsg = `Yakin ingin menghapus data balita "${namaBalita}"? Seluruh riwayat hasil analisis balita ini akan ikut terhapus secara permanen.`;
  if (anakTerakhir) {
    confirmMsg += ` Karena balita ini merupakan anak terakhir yang terdaftar pada orang tua tersebut, data orang tua juga akan ikut terhapus secara otomatis.`;
  }
  if (!confirm(confirmMsg)) return;
  try {
    const res = await fetch('/api/admin/balita/' + idBalita, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) { alert(data.error || 'Gagal menghapus data balita.'); return; }
    await loadOrtuData();
    const o = ortuDataCache.find(x => x.id_orang_tua === idOrangTua);
    if (o && o.anak.length) {
      renderAnakModalList(o);
      alert(data.message || `Data balita "${namaBalita}" berhasil dihapus.`);
    } else {
      bootstrap.Modal.getInstance(document.getElementById('anakModal'))?.hide();
      alert(data.message || (data.ortu_deleted
        ? `Data balita "${namaBalita}" berhasil dihapus. Karena balita ini merupakan anak terakhir yang terdaftar pada orang tua tersebut, data orang tua juga akan ikut terhapus secara otomatis.`
        : `Data balita "${namaBalita}" berhasil dihapus.`));
    }
  } catch (e) {
    alert('Gagal menghapus data balita. Silakan coba lagi.');
  }
}

// ==========================================
// SECTION: Edit Orang Tua
// ==========================================
/*
 * MEMBUKA FORM EDIT ORANG TUA
 * Alur   :
 *   1. Mencari data orang tua sesuai id dari cache.
 *   2. Mengisi seluruh field form dengan data tersebut.
 *   3. Memastikan opsi pekerjaan dan pendidikan tersedia.
 *   4. Menampilkan modal edit.
 * Output : Modal edit orang tua tampil terisi dengan data terkini.
 */
function openEditOrtu(idOrangTua) {
  try {
    const o = ortuDataCache.find(x => x.id_orang_tua === idOrangTua);
    if (!o) { alert('Data orang tua tidak ditemukan. Coba muat ulang tabel.'); return; }
    document.getElementById('editOrtuId').value = o.id_orang_tua;
    document.getElementById('editOrtuNama').value = toTitleCase(o.nama_orang_tua);
    document.getElementById('editOrtuEmail').value = o.email;
    document.getElementById('editOrtuTanggalLahir').value = isoToIndoDate(o.tanggal_lahir);
    const pekerjaanSel = document.getElementById('editOrtuPekerjaan');
    const pendidikanSel = document.getElementById('editOrtuPendidikan');
    ensureSelectOption(pekerjaanSel, o.pekerjaan);
    ensureSelectOption(pendidikanSel, o.pendidikan);
    pekerjaanSel.value = o.pekerjaan || '';
    pendidikanSel.value = o.pendidikan || '';
    document.getElementById('editOrtuAlamat').value = o.alamat;
    document.getElementById('editOrtuGondok').value = o.riwayat_gondok;
    document.getElementById('editOrtuError').style.display = 'none';
    new bootstrap.Modal(document.getElementById('editOrtuModal')).show();
  } catch (e) {
    console.error(e);
    alert('Gagal membuka form edit orang tua. Silakan coba lagi.');
  }
}

/*
 * MENYIMPAN PERUBAHAN DATA ORANG TUA
 * Alur   :
 *   1. Mencegah reload form.
 *   2. Menyusun payload dari input form.
 *   3. Mengirim request update ke server.
 *   4. Menampilkan error jika gagal.
 * Output :
 *   1. Data orang tua tersimpan.
 *   2. Modal edit ditutup.
 *   3. Tabel dimuat ulang.
 */
document.getElementById('editOrtuForm').addEventListener('submit', async function (e) {
  e.preventDefault();
  const id = document.getElementById('editOrtuId').value;
  const payload = {
    nama_orang_tua: toTitleCase(document.getElementById('editOrtuNama').value),
    email: document.getElementById('editOrtuEmail').value,
    tanggal_lahir: indoDateToISO(document.getElementById('editOrtuTanggalLahir').value),
    pekerjaan: document.getElementById('editOrtuPekerjaan').value,
    pendidikan: document.getElementById('editOrtuPendidikan').value,
    alamat: document.getElementById('editOrtuAlamat').value,
    riwayat_gondok: document.getElementById('editOrtuGondok').value,
  };
  try {
    const res = await fetch('/api/admin/orangtua/' + id, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) { const el = document.getElementById('editOrtuError'); el.textContent = data.error; el.style.display = 'block'; return; }
    bootstrap.Modal.getInstance(document.getElementById('editOrtuModal')).hide();
    loadOrtuData();
  } catch (err) { console.error(err); }
});

/*
 * MENGHAPUS DATA ORANG TUA
 * Alur   :
 *   1. Mengambil id dan nama orang tua dari form edit.
 *   2. Menampilkan konfirmasi penghapusan.
 *   3. Mengirim request hapus ke server.
 * Output :
 *   1. Data orang tua beserta seluruh balita dan riwayat terkait terhapus.
 *   2. Modal edit ditutup.
 *   3. Tabel dimuat ulang.
 */
async function deleteOrtu() {
  const id = document.getElementById('editOrtuId').value;
  const nama = document.getElementById('editOrtuNama').value || 'orang tua ini';
  if (!id) return;
  if (!confirm(`Yakin ingin menghapus data ${nama}? Seluruh data balita dan riwayat hasil analisis yang terkait akan ikut terhapus secara permanen.`)) return;
  try {
    const res = await fetch('/api/admin/orangtua/' + id, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) { alert(data.error || 'Gagal menghapus data orang tua.'); return; }
    bootstrap.Modal.getInstance(document.getElementById('editOrtuModal'))?.hide();
    loadOrtuData();
  } catch (e) {
    alert('Gagal menghapus data orang tua. Silakan coba lagi.');
  }
}

/*
 * MENGHUBUNGKAN TOMBOL HAPUS PADA MODAL EDIT ORANG TUA
 * Alur   :
 *   1. Mengambil elemen tombol hapus pada modal edit orang tua.
 *   2. Memasang fungsi penghapusan jika tombol tersedia.
 * Output : Tombol hapus pada modal edit orang tua menjalankan proses penghapusan saat diklik.
 */
const editOrtuHapusBtn = document.getElementById('editOrtuHapusBtn');

if (editOrtuHapusBtn) editOrtuHapusBtn.addEventListener('click', deleteOrtu);

// ==========================================
// SECTION: Edit Balita
// ==========================================
/*
 * MEMBUKA FORM EDIT BALITA
 * Alur   :
 *   1. Mengisi field form edit balita dengan data yang diberikan.
 *   2. Menampilkan modal edit balita.
 * Output : Modal edit balita tampil terisi dengan data terkini.
 */
function openEditBalita(idBalita, nama, tanggalLahir, jenisKelamin) {
  document.getElementById('editBalitaId').value = idBalita;
  document.getElementById('editBalitaNama').value = nama;
  document.getElementById('editBalitaTanggalLahir').value = isoToIndoDate(tanggalLahir);
  document.getElementById('editBalitaJenisKelamin').value = jenisKelamin;
  document.getElementById('editBalitaError').style.display = 'none';
  new bootstrap.Modal(document.getElementById('editBalitaModal')).show();
}

/*
 * MENGIRIM REQUEST PERUBAHAN DATA BALITA
 * Alur   :
 *   1. Menyusun payload (menambahkan flag konfirmasi jika diperlukan).
 *   2. Mengirim request update balita ke server.
 * Output : Objek respons dan data hasil parsing JSON dari server.
 */
async function submitEditBalita(id, payload, confirmed) {
  const body = confirmed ? { ...payload, confirm: true } : payload;
  const res = await fetch('/api/admin/balita/' + id, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const data = await res.json();
  return { res, data };
}

/*
 * MENYIMPAN PERUBAHAN DATA BALITA
 * Alur   :
 *   1. Mencegah reload form.
 *   2. Menyusun payload dari input form.
 *   3. Mencoba menyimpan tanpa konfirmasi terlebih dahulu.
 *   4. Jika server meminta konfirmasi, window confirm() ditampilkan lalu request dikirim ulang dengan flag confirm.
 *   5. Server meminta konfirmasi karena seluruh riwayat balita akan menjadi tidak valid, atau karena ada riwayat yang bentrok usia (bulan) akibat tanggal lahir baru.
 *   6. Riwayat dengan tanggal pengisian paling baru pada tiap usia yang bentrok otomatis dipertahankan, sisanya dihapus setelah admin konfirmasi.
 * Output :
 *   1. Data balita tersimpan (atau balita/orang tua ikut terhapus jika dikonfirmasi).
 *   2. Modal edit ditutup.
 *   3. Tabel dimuat ulang.
 */
document.getElementById('editBalitaForm').addEventListener('submit', async function (e) {
  e.preventDefault();
  const id = document.getElementById('editBalitaId').value;
  const namaBalita = document.getElementById('editBalitaNama').value;
  const payload = {
    nama_balita: toTitleCase(namaBalita),
    tanggal_lahir: indoDateToISO(document.getElementById('editBalitaTanggalLahir').value),
    jenis_kelamin: document.getElementById('editBalitaJenisKelamin').value,
  };
  const el = document.getElementById('editBalitaError');
  el.style.display = 'none';
  try {
    let { res, data } = await submitEditBalita(id, payload, false);
    if (res.ok && data.requires_confirmation) {
      let confirmMsg = data.message || `Seluruh riwayat hasil analisis "${namaBalita}" akan menjadi tidak valid terhadap tanggal lahir yang baru karena terdapat pengisian sebelum tanggal lahir baru atau usia balita saat pengisian melebihi 5 tahun. Oleh karena itu, seluruh riwayat tersebut akan dihapus beserta data balita ini.${data.ortu_will_be_deleted ? ' Karena balita ini merupakan anak terakhir yang terdaftar pada orang tua tersebut, data orang tua juga akan ikut terhapus secara otomatis.' : ''}`;
      confirmMsg += ' Lanjutkan simpan perubahan?';
      if (!confirm(confirmMsg)) return;
      ({ res, data } = await submitEditBalita(id, payload, true));
    }
    if (!res.ok) { el.textContent = data.error || 'Gagal memperbarui data balita.'; el.style.display = 'block'; return; }
    bootstrap.Modal.getInstance(document.getElementById('editBalitaModal')).hide();
    if (data.balita_deleted) {
      alert(data.message || (data.ortu_deleted
        ? `Data balita "${namaBalita}" berhasil diperbarui. Seluruh riwayat pengisiannya menjadi tidak valid terhadap tanggal lahir yang baru, sehingga data balita tersebut ikut terhapus. Karena balita ini merupakan anak terakhir yang terdaftar pada orang tua tersebut, data orang tua juga akan ikut terhapus secara otomatis.`
        : `Data balita "${namaBalita}" berhasil diperbarui. Seluruh riwayat pengisiannya menjadi tidak valid terhadap tanggal lahir yang baru, sehingga data balita tersebut ikut terhapus.`));
    } else {
      alert(data.message || 'Data balita berhasil diperbarui.');
    }
    loadOrtuData();
  } catch (err) {
    console.error(err);
    el.textContent = 'Gagal memperbarui data balita. Silakan coba lagi.';
    el.style.display = 'block';
  }
});

// ==========================================
// SECTION: Global Event Delegation
// ==========================================
/*
 * MENANGANI KLIK GLOBAL UNTUK PAGINATION DAN AKSI ADMIN
 * Alur   :
 *   1. Memeriksa setiap klik pada dokumen.
 *   2. Mengenali klik pada tombol pagination, tombol yang menghentikan propagasi tooltip legenda, atau elemen dengan atribut aksi admin.
 *   3. Menjalankan aksi yang sesuai berdasarkan jenisnya.
 * Output : Aksi admin (toggle grafik, lihat detail, buka/edit/hapus modal, dan lainnya) dijalankan sesuai elemen yang diklik.
 */
document.addEventListener('click', (event) => {
  const pager = event.target.closest('[data-pager]');
  if (pager && !pager.disabled) {
    const page = Number(pager.dataset.page);
    if (pager.dataset.pager === 'goRiwayatPage') goRiwayatPage(page);
    if (pager.dataset.pager === 'goOrtuPage') goOrtuPage(page);
    return;
  }
  const stopLegend = event.target.closest('[data-admin-action="stop-legend-propagation"]');
  if (stopLegend) {
    event.stopPropagation();
    return;
  }
  const action = event.target.closest('[data-admin-action]');
  if (!action) return;
  event.preventDefault();
  switch (action.dataset.adminAction) {
    case 'toggle-growth':
      toggleAdminGrowthDataset(Number(action.dataset.index), action);
      break;
    case 'show-riwayat':
      showRiwayatDetail(action.dataset.id);
      break;
    case 'open-anak':
      openAnakModal(action.dataset.id);
      break;
    case 'edit-ortu':
      openEditOrtu(action.dataset.id);
      break;
    case 'edit-anak':
      openEditBalitaFromAnakModal(action.dataset.id, action.dataset.nama, action.dataset.tanggal, action.dataset.gender);
      break;
    case 'delete-anak':
      deleteAnakFromModal(action.dataset.id, action.dataset.nama, action.dataset.ortuId);
      break;
    default:
      break;
  }
});

/*
 * MENANGANI KLIK PADA HEADER KOLOM UNTUK PENGURUTAN TABEL
 * Alur   :
 *   1. Setiap header kolom yang dapat diurutkan dipasangi event klik.
 *   2. Memanggil fungsi pengurutan riwayat atau data orang tua sesuai grup tabelnya.
 * Output : Tabel riwayat atau data orang tua terurut ulang sesuai kolom yang diklik.
 */
document.querySelectorAll('[data-sort-group][data-sort-key]').forEach((header) => {
  header.addEventListener('click', () => {
    const fn = header.dataset.sortGroup === 'riwayat' ? setRiwayatSort : setOrtuSort;
    fn(header.dataset.sortKey);
  });
});
