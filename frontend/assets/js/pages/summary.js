// ==========================================
// SECTION: Global State
// ==========================================
let growthReferenceData = null;
let growthChartLegendItems = null;
let riwayatGondokConfigPromise = null;
let riwayatHeightObserver = null;

// ==========================================
// SECTION: Initialization
// ==========================================
/*
 * MENGINISIALISASI HALAMAN SUMMARY SAAT DIMUAT
 * Alur   :
 *   1. Membaca parameter nama, tanggal lahir balita, dan tanggal lahir orang tua dari URL.
 *   2. Memulai pengambilan data referensi pertumbuhan.
 *   3. Mengambil data identitas balita & orang tua dari server.
 *   4. Jika ditemukan, section summary ditampilkan dan dilanjutkan dengan mengambil riwayat pengisian untuk merender profil serta grafik pertumbuhan.
 * Output :
 *   1. Section summary, profil, riwayat, dan grafik pertumbuhan ditampilkan sesuai data yang berhasil diambil.
 *   2. Jika parameter URL tidak lengkap atau data tidak ditemukan, state "tidak ditemukan" ditampilkan.
 */
document.addEventListener('DOMContentLoaded', function () {
  const growthReferenceReady = Promise.allSettled([fetchGrowthReference(), fetchGrowthChartLegend()]);
  const urlParams = new URLSearchParams(window.location.search);
  const nama = urlParams.get('nama');
  const tanggal = urlParams.get('tanggal');
  const tanggalOrangTua = urlParams.get('tanggal-orang-tua');
  // Validasi kelengkapan parameter URL sebelum mengambil data
  if (!nama || !tanggal || !tanggalOrangTua) {
    const summarySection = document.querySelector('.summary-card .card-body');
    summarySection.innerHTML = '<div class="alert alert-warning" role="alert">Parameter pencarian tidak lengkap. Silakan kembali ke halaman utama dan isi formulir dengan benar.</div>';
    return;
  }
  // Mengambil data identitas balita & orang tua berdasarkan parameter URL
  fetch(`/summary/identitas_balita/search?nama=${encodeURIComponent(nama)}&tanggal_balita=${encodeURIComponent(tanggal)}&tanggal_orang_tua=${encodeURIComponent(tanggalOrangTua)}`)
    .then(response => {
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      return response.json();
    })
    .then(data => {
      if (!data || !data.balita || !data.orang_tua) {
        showNotFoundState();
        return;
      }
      showDataSections();
      updateHeroProfile(data.balita);
      updateOrangTuaProfile(data.orang_tua);
      // Mengambil riwayat pengisian untuk merender profil hero & grafik pertumbuhan
      fetch(`/questionnaire/pengisian/balita/${data.balita.id_balita}`)
        .then(response => {
          if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
          }
          return response.json();
        })
        .then(riwayatData => {
          populateRiwayat(riwayatData);
          updateHeroFromRiwayat(riwayatData, data.balita.jenis_kelamin);
          const genderKey = (data.balita.jenis_kelamin || '').toLowerCase().includes('laki') ? 'Laki-laki' : 'Perempuan';
          growthReferenceReady.then(() => {
            renderGrowthChartSummary(genderKey, data.balita.tanggal_lahir, riwayatData);
          });
        })
        .catch(error => {
          console.error('Error fetching riwayat:', error);
          document.getElementById('riwayat-content').innerHTML = '<div class="alert alert-warning" role="alert">Riwayat pengisian tidak dapat dimuat.</div>';
        });
    })
    .catch(error => {
      console.error('Error fetching data:', error);
      showNotFoundState();
    });
});

// ==========================================
// SECTION: Page State (Not Found)
// ==========================================
/*
 * MENAMPILKAN STATE DATA TIDAK DITEMUKAN
 * Alur   :
 *   1. Menyembunyikan seluruh section data (summary, grafik pertumbuhan, riwayat) beserta judul halaman.
 *   2. Menampilkan state "tidak ditemukan".
 *   3. Mengunci halaman menjadi satu layar penuh.
 * Output : Halaman menampilkan state tidak ditemukan tanpa scroll, mirip halaman 404.
 */
function showNotFoundState() {
  document.getElementById('summary').style.display = 'none';
  document.getElementById('grafik-pertumbuhan').style.display = 'none';
  document.getElementById('riwayat').style.display = 'none';
  const pageTitleEl = document.querySelector('.page-title');
  if (pageTitleEl) pageTitleEl.style.display = 'none';
  const notFoundEl = document.getElementById('not-found-state');
  if (notFoundEl) notFoundEl.style.display = 'flex';
  // Mengunci halaman jadi satu layar penuh tanpa scroll (mirip halaman 404)
  document.documentElement.classList.add('not-found-active');
  document.body.classList.add('not-found-active');
}

/*
 * MENAMPILKAN SECTION DATA
 * Alur   :
 *   1. Menampilkan kembali section summary, grafik pertumbuhan, dan riwayat.
 *   2. Melepas kunci satu layar yang diterapkan saat state tidak ditemukan.
 * Output : Section data tampil dan halaman dapat discroll secara normal.
 */
function showDataSections() {
  document.getElementById('summary').style.display = '';
  document.getElementById('grafik-pertumbuhan').style.display = '';
  document.getElementById('riwayat').style.display = '';
  // Memastikan halaman bisa discroll normal saat data ditemukan
  document.documentElement.classList.remove('not-found-active');
  document.body.classList.remove('not-found-active');
}

/*
 * MENYESUAIKAN TINGGI STATE DATA TIDAK DITEMUKAN
 * Alur   : Dikosongkan karena tinggi dan jarak elemen kini diatur sepenuhnya lewat CSS (.not-found-active) agar halaman terkunci satu layar tanpa scroll dan tanpa perhitungan pixel manual.
 * Output :
 *   1. Tidak ada perubahan tampilan.
 *   2. Fungsi dipertahankan sebagai pemicu event resize.
 */
function adjustNotFoundHeight() {
}

/*
 * MEMANTAU PERUBAHAN UKURAN LAYAR PADA STATE TIDAK DITEMUKAN
 * Alur   : Setiap perubahan ukuran jendela memicu adjustNotFoundHeight.
 * Output : Penyesuaian tinggi state tidak ditemukan tetap berjalan saat ukuran layar berubah.
 */
window.addEventListener('resize', adjustNotFoundHeight);

// ==========================================
// SECTION: Shared Status Helpers
// ==========================================
/*
 * MENENTUKAN CLASS BADGE STATUS
 * Alur   :
 *   1. Menerima status pertumbuhan.
 *   2. Mencocokkannya dengan kategori sangat pendek, pendek, atau normal.
 * Output :
 *   1. Nama class CSS badge yang sesuai dengan status.
 *   2. Class "status-unknown" jika status tidak dikenali.
 */
function getStatusPillClass(status) {
  if (!status) return 'status-unknown';
  const s = status.toString().trim().toLowerCase();
  if (s === 'sangat pendek') return 'status-sangat-pendek';
  if (s === 'pendek') return 'status-pendek';
  if (s === 'normal') return 'status-normal';
  if (s === 'tinggi') return 'status-normal';
  return 'status-unknown';
}

/*
 * MENENTUKAN WARNA AKSEN STATUS
 * Alur   :
 *   1. Mengambil class badge dari status pertumbuhan.
 *   2. Mencocokkannya dengan warna aksen yang sesuai.
 * Output : Kode warna heksadesimal untuk status pertumbuhan yang diberikan.
 */
function getStatusAccentColor(status) {
  const cls = getStatusPillClass(status);
  if (cls === 'status-normal') return '#1FA454';
  if (cls === 'status-pendek') return '#E8B93A';
  if (cls === 'status-sangat-pendek') return '#F08C1C';
  return '#8C97A3';
}

// ==========================================
// SECTION: Hero (Profil Balita)
// ==========================================
/*
 * MEMPERBARUI PROFIL BALITA
 * Alur   :
 *   1. Mengambil nama, jenis kelamin, tanggal lahir, tinggi badan, dan berat badan balita.
 *   2. Memperbarui elemen profil pada bagian hero beserta ikon avatar sesuai jenis kelamin.
 * Output : Bagian hero profil balita menampilkan data terbaru dan ukuran avatar disesuaikan dengan blok teks profil.
 */
function updateHeroProfile(balita) {
  const nama = balita.nama_balita || 'N/A';
  document.getElementById('hero-nama-balita').textContent = nama;
  const genderBadge = document.getElementById('hero-gender-badge');
  const gender = (balita.jenis_kelamin || '').toString();
  const isLaki = gender.toLowerCase().includes('laki');
  genderBadge.querySelector('i').className = 'bi ' + (isLaki ? 'bi-gender-male' : 'bi-gender-female');
  genderBadge.querySelector('span').textContent = gender || 'N/A';
  const avatarEl = document.getElementById('hero-avatar');
  if (avatarEl && gender) {
    avatarEl.querySelector('i').className = 'bi ' + (isLaki ? 'bi-emoji-smile' : 'bi-emoji-smile-fill');
  }
  const birthBadge = document.getElementById('hero-birth-badge');
  birthBadge.querySelector('span').textContent = formatTanggalIndo(balita.tanggal_lahir);
  document.getElementById('hero-stat-tb').textContent = balita.tinggi_badan ? `${balita.tinggi_badan} cm` : '-';
  document.getElementById('hero-stat-bb').textContent = balita.berat_badan ? `${balita.berat_badan} kg` : '-';
  syncHeroAvatarSize();
}

/*
 * MEMPERBARUI PROFIL BERDASARKAN RIWAYAT
 * Alur   :
 *   1. Menghitung jumlah riwayat pengisian.
 *   2. Jika tidak ada riwayat, badge status dan usia disembunyikan.
 *   3. Jika ada, data riwayat terakhir digunakan untuk menampilkan usia dan status pertumbuhan terkini beserta warna aksennya.
 * Output :
 *   1. Badge jumlah pengisian, usia, dan status terakhir pada bagian hero diperbarui.
 *   2. Ukuran avatar disesuaikan ulang.
 */
function updateHeroFromRiwayat(riwayatData, gender) {
  document.getElementById('hero-stat-jumlah').textContent = riwayatData.length;
  const statusBadge = document.getElementById('hero-status-badge');
  const ageBadge = document.getElementById('hero-age-badge');
  // Menyembunyikan badge status & usia jika belum ada riwayat pengisian
  if (riwayatData.length === 0) {
    statusBadge.style.display = 'none';
    ageBadge.style.display = 'none';
    syncHeroAvatarSize();
    return;
  }
  const terakhir = riwayatData[0];
  const statusTerakhir = terakhir.status_pertumbuhan || 'N/A';
  const accent = getStatusAccentColor(statusTerakhir);
  if (terakhir.umur) {
    ageBadge.querySelector('span').textContent = terakhir.umur;
    ageBadge.style.display = 'inline-flex';
  }
  statusBadge.style.background = accent;
  statusBadge.querySelector('span').textContent = `Status Terakhir: ${statusTerakhir}`;
  statusBadge.style.display = 'inline-flex';
  syncHeroAvatarSize();
}

/*
 * MENYAMAKAN TINGGI AVATAR DENGAN BLOK TEKS PROFIL
 * Alur   :
 *   1. Mengukur posisi avatar dan blok teks profil (eyebrow, nama, baris badge).
 *   2. Jika keduanya berada pada baris yang sama (tampilan desktop), tinggi avatar disesuaikan dengan tinggi blok teks agar sisi atas & bawahnya rata.
 *   3. Saat layout menumpuk di layar sempit, ukuran default dari CSS tetap dipakai.
 * Output :
 *   1. Lebar, tinggi, dan ukuran font avatar diperbarui agar sejajar dengan blok teks profil.
 *   2. Dikembalikan ke default CSS jika tidak berada pada baris yang sama.
 */
function syncHeroAvatarSize() {
  const avatarEl = document.getElementById('hero-avatar');
  const infoEl = document.querySelector('.profile-hero-info');
  if (!avatarEl || !infoEl) return;
  avatarEl.style.width = '';
  avatarEl.style.height = '';
  avatarEl.style.fontSize = '';
  const avatarTop = avatarEl.getBoundingClientRect().top;
  const infoTop = infoEl.getBoundingClientRect().top;
  const sameRow = Math.abs(avatarTop - infoTop) < 4;
  if (!sameRow) return;
  const targetHeight = infoEl.offsetHeight;
  if (targetHeight > 0) {
    avatarEl.style.width = targetHeight + 'px';
    avatarEl.style.height = targetHeight + 'px';
    avatarEl.style.fontSize = Math.round(targetHeight * 0.4) + 'px';
  }
}

/*
 * MEMANTAU PERUBAHAN UKURAN LAYAR UNTUK AVATAR PROFIL
 * Alur   : Setiap perubahan ukuran jendela memicu syncHeroAvatarSize.
 * Output : Ukuran avatar tetap sejajar dengan blok teks profil saat ukuran layar berubah.
 */
window.addEventListener('resize', syncHeroAvatarSize);

// ==========================================
// SECTION: Profil Orang Tua
// ==========================================
/*
 * MEMPERBARUI PROFIL ORANG TUA
 * Alur   :
 *   1. Mengambil nama, tanggal lahir, email, pekerjaan, pendidikan, riwayat gondok, dan alamat orang tua.
 *   2. Menampilkannya pada elemen profil orang tua.
 * Output : Bagian profil orang tua menampilkan data terbaru, termasuk badge riwayat gondok.
 */
function updateOrangTuaProfile(orangTua) {
  document.getElementById('nama-orang-tua').textContent = (orangTua.nama_orang_tua || 'ANONIM');
  document.getElementById('tanggal-lahir-orang-tua').textContent = formatTanggalIndo(orangTua.tanggal_lahir);
  document.getElementById('email-orang-tua').textContent = (orangTua.email || 'N/A');
  document.getElementById('pekerjaan-orang-tua').textContent = (orangTua.pekerjaan || 'N/A');
  document.getElementById('pendidikan-orang-tua').textContent = (orangTua.pendidikan || 'N/A');
  renderRiwayatGondokPill(orangTua.riwayat_gondok);
  document.getElementById('alamat-orang-tua').textContent = (orangTua.alamat || 'N/A');
}

/*
 * MENGAMBIL KONFIGURASI REFERENSI RIWAYAT GONDOK
 * Alur   :
 *   1. Memeriksa apakah konfigurasi sudah pernah diminta sebelumnya.
 *   2. Jika belum, permintaan baru dikirim ke backend.
 *   3. Hasilnya disimpan sebagai cache.
 * Output :
 *   1. Promise berisi konfigurasi referensi riwayat gondok.
 *   2. Pada pemanggilan berikutnya, hasil diambil dari cache.
 */
function getRiwayatGondokConfig() {
  if (!riwayatGondokConfigPromise) {
    riwayatGondokConfigPromise = fetch('/reference/riwayat_gondok').then(res => res.json());
  }
  return riwayatGondokConfigPromise;
}

/*
 * MERENDER BADGE RIWAYAT GONDOK
 * Alur   :
 *   1. Menerima nilai riwayat gondok.
 *   2. Menormalkannya menggunakan konfigurasi referensi.
 *   3. Menentukan label dan status ada atau tidaknya riwayat gondok.
 * Output : Badge riwayat gondok pada profil orang tua diperbarui sesuai status.
 */
function renderRiwayatGondokPill(value) {
  const el = document.getElementById('riwayat-gondok-orang-tua');
  if (!el) return;
  getRiwayatGondokConfig().then(config => {
    const v = (value || '').toString().trim().toLowerCase();
    const normalized = v === 'ya' ? 'Ya' : 'Tidak';
    const info = config.values[normalized] || config.values.Tidak;
    const hasGondok = normalized === 'Ya';
    el.className = 'rg-pill ' + (hasGondok ? 'rg-yes' : 'rg-no');
    el.querySelector('span').textContent = info.label;
  });
}

// ==========================================
// SECTION: Grafik Pertumbuhan
// ==========================================
/*
 * MERENDER GRAFIK PERTUMBUHAN RINGKASAN
 * Alur   :
 *   1. Mengubah riwayat pengisian menjadi titik usia & tinggi badan yang valid.
 *   2. Jika tidak ada titik data valid, grafik disembunyikan dan pesan kosong ditampilkan.
 *   3. Jika ada, data riwayat digabung dengan referensi pertumbuhan WHO sesuai jenis kelamin.
 *   4. Grafik dan legendanya dirender.
 * Output :
 *   1. Grafik pertumbuhan beserta legendanya ditampilkan pada canvas.
 *   2. Pesan data kosong ditampilkan jika tidak ada riwayat yang valid.
 */
function renderGrowthChartSummary(genderKey, birthDate, historyList) {
  const canvas = document.getElementById('growth-chart-summary');
  if (!canvas || typeof Chart === 'undefined') return;
  // Mengubah riwayat pengisian menjadi titik usia & tinggi badan yang valid
  const historyPoints = (historyList || [])
    .map(item => {
      const age = ageInMonthsFromDates(birthDate, item.tanggal_pengisian);
      const value = parseFloat(item.tb_balita);
      if (age === null || isNaN(value)) return null;
      return { age, value };
    })
    .filter(Boolean);
  if (historyPoints.length === 0) {
    document.getElementById('growth-chart-summary-empty').style.display = '';
    canvas.style.display = 'none';
    return;
  }
  const who = buildWhoGrowthReferenceDatasets(genderKey);
  const { labels } = who;
  const historyData = who.allMonths.map(m => {
    const match = historyPoints.filter(p => p.age === m);
    return match.length ? match[match.length - 1].value : null;
  });
  const pointRadius = who.allMonths.map((m, i) => historyData[i] === null ? 0 : 3.5);
  new Chart(canvas.getContext('2d'), {
    type: 'line',
    data: {
      labels: labels,
      datasets: [
        ...who.datasets,
        ...buildGrowthActualLineDatasets('Riwayat Pengukuran', historyData, pointRadius, '#2d465e')
      ]
    },
    options: buildGrowthChartOptions()
  });
  renderGrowthChartLegend('growth-chart-legend-summary', 'growth-chart-summary', buildGrowthChartLegendItems('Riwayat Pengukuran'));
}

/*
 * MENANGANI KLIK TOMBOL ZOOM GRAFIK PERTUMBUHAN
 * Alur   :
 *   1. Memasang listener klik pada setiap tombol dengan atribut data-growth-action.
 *   2. Memeriksa jenis aksi (zoom in, zoom out, atau reset).
 * Output :
 *   1. Grafik pertumbuhan diperbesar atau diperkecil sesuai tombol yang ditekan.
 *   2. Grafik dikembalikan ke tampilan awal saat tombol reset ditekan.
 */
document.querySelectorAll('[data-growth-action]').forEach((button) => {
  button.addEventListener('click', () => {
    const action = button.dataset.growthAction;
    if (action === 'zoom-in') zoomGrowthChart('growth-chart-summary', 1.2);
    if (action === 'zoom-out') zoomGrowthChart('growth-chart-summary', 0.8);
    if (action === 'reset') resetGrowthChartZoom('growth-chart-summary');
  });
});

// ==========================================
// SECTION: Riwayat Pengisian
// ==========================================
/*
 * MENGISI RIWAYAT PENGISIAN
 * Alur   :
 *   1. Mengosongkan konten riwayat.
 *   2. Jika tidak ada data riwayat, state kosong ditampilkan.
 *   3. Jika ada, setiap item riwayat dirender ke dalam kartu timeline menggunakan template.
 *   4. Setiap kartu dilengkapi status, tinggi & berat badan, serta tombol untuk melihat detail pengisian.
 * Output :
 *   1. Daftar riwayat pengisian ditampilkan sebagai timeline.
 *   2. Tinggi scroll riwayat dijadwalkan untuk dibatasi.
 */
function populateRiwayat(riwayatData) {
  const riwayatContent = document.getElementById('riwayat-content');
  const emptyEl = document.getElementById('riwayat-content-empty');
  riwayatContent.innerHTML = '';
  if (riwayatData.length === 0) {
    if (emptyEl) emptyEl.style.display = '';
    return;
  }
  if (emptyEl) emptyEl.style.display = 'none';
  const accentMap = {
    'status-normal': '#1FA454',
    'status-pendek': '#E8B93A',
    'status-sangat-pendek': '#F08C1C',
    'status-unknown': '#8C97A3'
  };
  const tpl = document.getElementById('tpl-riwayat-item');
  const timeline = document.createElement('div');
  timeline.className = 'riwayat-timeline';
  riwayatData.forEach(item => {
    const statusText = item.status_pertumbuhan || 'N/A';
    const pillClass = getStatusPillClass(item.status_pertumbuhan);
    const dotColor = accentMap[pillClass] || accentMap['status-unknown'];
    const tb = (item.tb_balita !== null && item.tb_balita !== undefined) ? item.tb_balita : 'N/A';
    const bb = (item.bb_balita !== null && item.bb_balita !== undefined) ? item.bb_balita : 'N/A';
    const node = tpl.content.firstElementChild.cloneNode(true);
    node.style.setProperty('--dot-color', dotColor);
    node.querySelector('.js-rd-day').textContent = formatTanggalIndo(item.tanggal_pengisian);
    node.querySelector('.js-rd-age').textContent = item.umur || 'N/A';
    node.querySelector('.js-tb').textContent = `${tb} cm`;
    node.querySelector('.js-bb').textContent = `${bb} kg`;
    const pillEl = node.querySelector('.js-status-pill');
    pillEl.classList.add(pillClass);
    pillEl.textContent = statusText;
    node.querySelector('.js-btn-cek').addEventListener('click', () => cekRiwayat(item.id_pengisian));
    timeline.appendChild(node);
  });
  riwayatContent.appendChild(timeline);
  scheduleRiwayatHeightCap();
}

/*
 * MENGECEK RIWAYAT PENGISIAN
 * Alur   :
 *   1. Menerima ID pengisian.
 *   2. Mengarahkan pengguna ke halaman analisis untuk pengisian tersebut.
 * Output : Pengguna diarahkan ke halaman analysis.html dengan parameter ID pengisian yang dipilih.
 */
function cekRiwayat(idPengisian) {
  window.location.href = `analysis.html?id=${encodeURIComponent(idPengisian)}`;
}

/*
 * MENJADWALKAN PEMBATASAN TINGGI RIWAYAT
 * Alur   :
 *   1. Menjalankan pembatasan tinggi riwayat secara langsung.
 *   2. Menjadwalkannya ulang setelah frame berikutnya dan setelah font selesai dimuat agar perhitungan tinggi akurat.
 *   3. Observer ukuran sebelumnya diputus.
 *   4. Observer baru dipasang pada elemen timeline riwayat agar pembatasan tinggi diperbarui otomatis saat ukurannya berubah.
 * Output : Tinggi scroll riwayat tetap akurat mengikuti perubahan konten maupun font.
 */
function scheduleRiwayatHeightCap() {
  capRiwayatScrollHeight();
  requestAnimationFrame(() => requestAnimationFrame(capRiwayatScrollHeight));
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(capRiwayatScrollHeight).catch(() => { });
  }
  const timelineEl = document.querySelector('#riwayat-content .riwayat-timeline');
  if (riwayatHeightObserver) riwayatHeightObserver.disconnect();
  if (timelineEl && window.ResizeObserver) {
    riwayatHeightObserver = new ResizeObserver(() => capRiwayatScrollHeight());
    riwayatHeightObserver.observe(timelineEl);
  }
}

/*
 * MEMBATASI TINGGI SCROLL RIWAYAT
 * Alur   :
 *   1. Menghitung jumlah item riwayat.
 *   2. Jika lima atau kurang, batas tinggi scroll dilepas.
 *   3. Jika lebih dari lima, tinggi maksimum dihitung berdasarkan posisi item kelima agar hanya lima item pertama yang terlihat tanpa scroll.
 *   4. Tinggi kartu grafik pertumbuhan disamakan dengan kartu riwayat.
 * Output :
 *   1. Area riwayat dibatasi tingginya dengan scroll saat item lebih dari lima.
 *   2. Area riwayat ditampilkan penuh tanpa scroll jika lima atau kurang.
 */
function capRiwayatScrollHeight() {
  const scrollBody = document.getElementById('riwayat-scroll-body');
  if (!scrollBody) return;
  const timeline = scrollBody.querySelector('.riwayat-timeline');
  const items = timeline ? timeline.querySelectorAll(':scope > .riwayat-item') : [];
  const grafikCard = document.querySelector('#grafik-pertumbuhan .riwayat-card');
  if (items.length <= 5) {
    scrollBody.style.maxHeight = '';
    scrollBody.style.overflowY = 'visible';
    if (grafikCard) { grafikCard.style.maxHeight = ''; grafikCard.style.overflowY = ''; }
    return;
  }
  const paddingTop = parseFloat(getComputedStyle(scrollBody).paddingTop) || 0;
  const paddingBottom = parseFloat(getComputedStyle(scrollBody).paddingBottom) || 0;
  const timelineRect = timeline.getBoundingClientRect();
  const fifthItemRect = items[4].getBoundingClientRect();
  const visibleContentHeight = fifthItemRect.bottom - timelineRect.top;
  scrollBody.style.maxHeight = Math.ceil(visibleContentHeight + paddingTop + paddingBottom) + 'px';
  scrollBody.style.overflowY = 'auto';
  const riwayatCard = document.querySelector('#riwayat .riwayat-card');
  if (riwayatCard && grafikCard) {
    grafikCard.style.maxHeight = riwayatCard.getBoundingClientRect().height + 'px';
    grafikCard.style.overflowY = 'auto';
  }
}

/*
 * MEMANTAU PERUBAHAN UKURAN LAYAR UNTUK TINGGI RIWAYAT
 * Alur   : Setiap perubahan ukuran jendela memicu pembatasan tinggi scroll riwayat jika fungsinya tersedia.
 * Output : Tinggi scroll riwayat tetap sesuai saat ukuran layar berubah.
 */
window.addEventListener('resize', () => { if (typeof capRiwayatScrollHeight === 'function') capRiwayatScrollHeight(); });
