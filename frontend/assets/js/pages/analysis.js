// ==========================================
// SECTION: Global State & Constants
// ==========================================
const printCache = {};
const chartRenderPromises = {};
const gondokAlertPromises = {};
let riwayatGondokConfigPromise = null;
let growthReferenceData = null;
let growthChartLegendItems = null;
let statusPertumbuhanConfig = { statuses: [] };
let risikoReference = { statuses: [] };
let statusTrenConfig = null;
let explanations = {};

// Gaya tampilan per level kesesuaian (dari backend: perbandingan.level)
const PERBANDINGAN_LEVEL_STYLE = {
  aman: { color: '#1FA454', bg: '#E5F7EA', icon: 'bi-check-circle-fill', eyebrow: 'Perlu Dipertahankan' },
  pantau: { color: '#2D9CDB', bg: '#E3F3FC', icon: 'bi-binoculars-fill', eyebrow: 'Perlu Dipantau' },
  waspada: { color: '#E8B93A', bg: '#FDF3DC', icon: 'bi-exclamation-circle-fill', eyebrow: 'Perlu Diwaspadai' },
  telusuri: { color: '#2D9CDB', bg: '#E3F3FC', icon: 'bi-search-heart-fill', eyebrow: 'Perlu Ditelusuri' },
  perhatian: { color: '#E8B93A', bg: '#FDF3DC', icon: 'bi-flag-fill', eyebrow: 'Perlu Penanganan Bertahap' },
  darurat: { color: '#F08C1C', bg: '#FFF1DE', icon: 'bi-exclamation-triangle-fill', eyebrow: 'Perlu Penanganan Intensif' },
  'sangat telusuri': { color: '#2D9CDB', bg: '#E3F3FC', icon: 'bi-search-heart-fill', eyebrow: 'Sangat Perlu Ditelusuri' },
  'sangat perhatian': { color: '#E8B93A', bg: '#FDF3DC', icon: 'bi-flag-fill', eyebrow: 'Sangat Perlu Penanganan Bertahap' },
  'sangat darurat': { color: '#F08C1C', bg: '#FFF1DE', icon: 'bi-exclamation-triangle-fill', eyebrow: 'Sangat Perlu Penanganan Intensif' }
};

// Warna aksen untuk pil Status Pertumbuhan, mengikuti kategori TB/U (WHO)
const STATUS_STUNTING_WARNA = {
  'Normal': '#1FA454',
  'Tinggi': '#1FA454',
  'Pendek': '#E8B93A',
  'Sangat Pendek': '#F08C1C'
};

// ==========================================
// SECTION: Reference Data & Fetch Helpers
// ==========================================
/*
 * MENGAMBIL DATA JSON DARI SERVER DENGAN AMAN
 * Alur   :
 *   1. Mengirim permintaan ke URL yang diberikan.
 *   2. Memeriksa jenis konten respons untuk memastikan isinya benar-benar JSON (bukan halaman error HTML dari server).
 * Output :
 *   1. Data JSON hasil respons.
 *   2. Error dilempar kalau respons bukan JSON atau status permintaan gagal.
 */
async function fetchJson(url, options = {}) {
  const response = await fetch(url, options);
  const contentType = response.headers.get('content-type') || '';
  const raw = await response.text();
  let payload = null;
  if (contentType.includes('application/json')) {
    try {
      payload = raw ? JSON.parse(raw) : null;
    } catch (_) {
      throw new Error(`Respons JSON dari ${url} tidak valid.`);
    }
  } else {
    throw new Error(`Server mengembalikan halaman HTML untuk ${url} (HTTP ${response.status}). Pastikan backend STUNTRACK yang dijalankan adalah versi terbaru.`);
  }
  if (!response.ok) {
    const error = new Error(payload?.error || `Gagal mengambil data (HTTP ${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return payload;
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
    riwayatGondokConfigPromise = fetchJson('/reference/riwayat_gondok');
  }
  return riwayatGondokConfigPromise;
}

/*
 * MENGAMBIL KONFIGURASI REFERENSI STATUS PERTUMBUHAN
 * Alur   : Mengirim permintaan ke server untuk mengambil daftar status pertumbuhan (Normal/Pendek/Sangat Pendek) beserta deskripsi dan warnanya.
 * Output :
 *   1. Data disimpan ke variabel global untuk dipakai kartu analisis & cetak PDF.
 *   2. Dikosongkan kalau permintaan gagal.
 */
function fetchStatusPertumbuhanConfig() {
  return fetchJson('/analysis/reference/status-pertumbuhan')
    .then(data => {
      statusPertumbuhanConfig = data;
      return data;
    })
    .catch(err => {
      console.error("Gagal mengambil referensi status pertumbuhan dari backend:", err);
      return null;
    });
}

/*
 * MENGAMBIL KAMUS STATUS PERTUMBUHAN BERDASARKAN LABELNYA
 * Alur   : Menyusun kamus cari-cepat dari daftar status pertumbuhan yang sudah diambil dari server (Normal/Pendek/Sangat Pendek).
 * Output :
 *   1. Object { "Normal": {...}, "Pendek": {...}, ... } beserta deskripsi dan warnanya.
 *   2. Kosong kalau data belum tersedia.
 */
function getStatusPertumbuhanByLabel() {
  const byLabel = {};
  (statusPertumbuhanConfig.statuses || []).forEach(row => { byLabel[row.label] = row; });
  return byLabel;
}

/*
 * MENGAMBIL PERINGKAT KEPARAHAN STATUS PERTUMBUHAN
 * Alur   : Mengambil field tren_rank tiap status pertumbuhan dari backend (Sangat Pendek paling rendah,
 *          Normal & Tinggi disamakan di peringkat teratas karena keduanya bukan kategori stunting).
 * Output :
 *   1. Angka peringkat: makin besar berarti makin baik (mis. Normal = Tinggi > Pendek > Sangat Pendek).
 *   2. null kalau labelnya tidak dikenali / data belum tersedia.
 * Guna   : membandingkan kategori tren membaik/stabil/memburuk antar dua pengisian.
 */
function getStatusPertumbuhanRank(label) {
  const statuses = statusPertumbuhanConfig.statuses || [];
  if (!statuses.length || !label) return null;
  const row = statuses.find(item => item.label === label);
  return row && row.tren_rank !== undefined ? row.tren_rank : null;
}

/*
 * MENGAMBIL KONFIGURASI REFERENSI KATEGORI RISIKO STUNTING
 * Alur   : Mengirim permintaan ke server untuk mengambil daftar kategori risiko (Rendah/Sedang/Tinggi) beserta deskripsi, warna, dan posisi gauge-nya.
 * Output :
 *   1. Data disimpan ke variabel global untuk dipakai gauge interaktif.
 *   2. Dikosongkan kalau permintaan gagal.
 */
function fetchRisikoReference() {
  return fetchJson('/analysis/reference/status-risiko')
    .then(data => {
      risikoReference = data;
      return data;
    })
    .catch(err => {
      console.error("Gagal mengambil referensi kategori risiko dari backend:", err);
      return null;
    });
}

/*
 * MENGAMBIL KAMUS KATEGORI RISIKO BERDASARKAN LABELNYA
 * Alur   : Menyusun kamus cari-cepat dari daftar kategori risiko yang sudah diambil dari server (Rendah/Sedang/Tinggi).
 * Output :
 *   1. Object { "Rendah": {...}, "Sedang": {...}, "Tinggi": {...} } beserta deskripsi, warna, dan posisi gauge-nya.
 *   2. Kosong kalau data belum tersedia.
 */
function getRisikoByLabel() {
  const byLabel = {};
  (risikoReference.statuses || []).forEach(row => { byLabel[row.label] = row; });
  return byLabel;
}

/*
 * MENGAMBIL PENJELASAN FAKTOR RISIKO STUNTING
 * Alur   : Mengirim permintaan ke server untuk mengambil penjelasan tiap faktor risiko stunting.
 * Output :
 *   1. Data penjelasan disimpan ke variabel global "explanations" untuk dipakai saat menampilkan kartu faktor risiko.
 *   2. Dikosongkan kalau permintaan gagal.
 */
function fetchFaktorRisikoExplanations() {
  return fetch('/analysis/reference/penjelasan-faktor-risiko')
    .then(res => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then(data => {
      explanations = data;
      return data;
    })
    .catch(err => {
      console.error("Gagal mengambil penjelasan faktor risiko stunting dari backend:", err);
      explanations = {};
      return null;
    });
}

/*
 * MENGAMBIL KONFIGURASI REFERENSI BADGE TREN STATUS PERTUMBUHAN
 * Alur   : Mengirim permintaan ke server untuk mengambil teks & ambang batas badge tren (membaik/memburuk/stabil/belum ada riwayat).
 * Output :
 *   1. Data disimpan ke variabel global untuk dipakai badge tren.
 *   2. Dikosongkan kalau permintaan gagal.
 */
function fetchStatusTrenConfig() {
  return fetchJson('/analysis/reference/penjelasan-tren')
    .then(data => {
      statusTrenConfig = data;
      return data;
    })
    .catch(err => {
      console.error("Gagal mengambil referensi badge tren dari backend:", err);
      return null;
    });
}

// ==========================================
// SECTION: Initialization
// ==========================================
/*
 * MENJALANKAN INISIALISASI HALAMAN ANALISIS
 * Alur   :
 *   1. Dijalankan begitu halaman selesai dimuat.
 *   2. Mengambil data referensi pertumbuhan WHO dan penjelasan faktor risiko
 *      dari backend secara bersamaan.
 * Output : Setelah kedua data siap (berhasil maupun gagal), data analisis untuk
 *          balita yang diminta mulai dimuat dan ditampilkan.
 */
document.addEventListener('DOMContentLoaded', function () {
  Promise.allSettled([
    fetchGrowthReference(),
    fetchGrowthChartLegend(),
    fetchFaktorRisikoExplanations(),
    fetchStatusPertumbuhanConfig(),
    fetchRisikoReference(),
    fetchStatusTrenConfig(),
  ]).then(() => {
    loadAnalysisData();
  });
});

/*
 * MENYEGARKAN ULANG ANIMASI SCROLL (AOS)
 * Alur   : Dijalankan begitu halaman selesai dimuat, karena konten analisis dibangun secara dinamis setelah pustaka AOS pertama kali menyala.
 * Output : Elemen-elemen konten analisis yang baru ditambahkan ikut mendapat animasi muncul saat digulir.
 */
document.addEventListener('DOMContentLoaded', function () {
  if (typeof AOS !== 'undefined') {
    AOS.refresh();
    AOS.init({
      duration: 600,
      easing: 'ease-in-out',
      once: true,
      mirror: false
    });
  }
});

// ==========================================
// SECTION: Analysis Data
// ==========================================
/*
 * MENGARAHKAN PENGGUNA KE HALAMAN 404
 * Alur   : Dipanggil saat data analisis yang diminta tidak ditemukan.
 * Output : Pengguna dialihkan ke halaman 404.
 */
function redirectTo404() {
  window.location.replace('/404.html');
}

/*
 * MEMUAT DATA ANALISIS SESUAI PARAMETER URL
 * Alur   :
 *   1. Membaca seluruh parameter "id" pada URL.
 *   2. Menentukan alur selanjutnya berdasarkan jumlah id.
 * Output :
 *   1. Kalau tidak ada id, pengguna diarahkan ke halaman 404.
 *   2. Kalau hanya ada satu id, analisis tunggal langsung ditampilkan.
 *   3. Kalau ada beberapa id, tab analisis untuk tiap balita dibangun.
 */
function loadAnalysisData() {
  const urlParams = new URLSearchParams(window.location.search);
  const ids = urlParams.getAll("id");
  if (ids.length === 0) {
    redirectTo404();
    return;
  }
  if (ids.length === 1) {
    loadSingleAnalysis(ids[0]);
    return;
  }
  populateTabs(ids);
}

// ==========================================
// SECTION: Tab Rendering
// ==========================================
/*
 * MEMBANGUN TAB ANALISIS UNTUK BEBERAPA BALITA
 * Alur   :
 *   1. Menerima daftar id pengisian.
 *   2. Mengambil data pengisian (beserta identitas balitanya, sudah tergabung dalam satu response) tiap id dari server.
 *   3. Menyaring balita yang unik (menghindari duplikat) setelah semua data selesai diambil, dengan urutan mengikuti urutan id di URL.
 *   4. Membangun tab dan konten analisis untuk tiap balita tersebut.
 * Output :
 *   1. Tab dan panel analisis tampil untuk tiap balita yang unik.
 *   2. Pengguna diarahkan ke halaman 404 kalau seluruh permintaan data gagal (status 404) atau tidak ada balita yang ditemukan.
 */
function populateTabs(ids) {
  const tabsContainer = document.getElementById('balitaTabs');
  const contentContainer = document.getElementById('balitaTabContent');
  tabsContainer.innerHTML = '';
  contentContainer.innerHTML = '';
  const uniqueBalitas = new Map();
  const promises = ids.map(id => fetchJson(`/analysis/pengisian/${id}`).then(pengisianData => ({ pengisianData, id })).catch(err => {
    console.error("Error fetching pengisian data:", err);
    return err;
  }));
  Promise.all(promises).then(results => {
    results.forEach(result => {
      if (!result || !result.pengisianData) return;
      const balitaId = result.pengisianData.id_balita;
      if (!uniqueBalitas.has(balitaId)) uniqueBalitas.set(balitaId, result);
    });
    if (uniqueBalitas.size === 0 || results.every(result => result instanceof Error && result.status === 404)) {
      redirectTo404();
      return;
    }
    let index = 0;
    uniqueBalitas.forEach(({ pengisianData, id }) => {
      const balita = pengisianData.balita;
      const namaBalita = balita.nama_balita;
      const tab = document.createElement('li');
      tab.className = 'nav-item';
      tab.role = 'presentation';
      tab.innerHTML = `
        <a class="nav-link ${index === 0 ? 'active show' : ''}" id="balita-tab-${index}" data-bs-toggle="tab" data-bs-target="#balita-pane-${index}" role="tab" aria-controls="balita-pane-${index}" aria-selected="${index === 0 ? 'true' : 'false'}">
          <h4>${escapeHtml(namaBalita)}</h4>
        </a>
      `;
      tabsContainer.appendChild(tab);
      const pane = document.createElement('div');
      pane.className = `tab-pane fade ${index === 0 ? 'show active' : ''}`;
      pane.id = `balita-pane-${index}`;
      pane.role = 'tabpanel';
      pane.setAttribute('aria-labelledby', `balita-tab-${index}`);
      pane.appendChild(generateAnalysisContent(id, pengisianData, balita));
      contentContainer.appendChild(pane);
      initTooltips(pane);
      setTimeout(() => {
        loadFaktorRisikoForPane(id, `faktor-risiko-content-${id}`, pengisianData);
        renderGrowthChartFor(id);
        loadRiwayatGondokAlert(id, balita.riwayat_gondok);
      }, 100);
      index++;
    });
  });
}

// ==========================================
// SECTION: Analysis Rendering
// ==========================================
/*
 * MEMUAT ANALISIS UNTUK SATU PENGISIAN
 * Alur   :
 *   1. Mengambil data pengisian (beserta identitas balitanya, sudah tergabung dalam satu response) dari server.
 *   2. Membangun konten analisisnya.
 * Output :
 *   1. Konten analisis balita tampil pada halaman.
 *   2. Pengguna diarahkan ke halaman 404 kalau data yang diminta tidak ditemukan (status 404).
 */
function loadSingleAnalysis(idPengisian) {
  const contentContainer = document.getElementById('balitaTabContent');
  contentContainer.innerHTML = '';
  fetchJson(`/analysis/pengisian/${idPengisian}`)
    .then(pengisianData => {
      const balitaData = pengisianData.balita;
      contentContainer.appendChild(generateAnalysisContent(idPengisian, pengisianData, balitaData));
      initTooltips(contentContainer);
      loadFaktorRisikoForPane(idPengisian, `faktor-risiko-content-${idPengisian}`, pengisianData);
      renderGrowthChartFor(idPengisian);
      loadRiwayatGondokAlert(idPengisian, balitaData.riwayat_gondok);
    })
    .catch(err => {
      console.error("Error fetching pengisian data:", err);
      if (err.status === 404) {
        redirectTo404();
      }
    });
}

/*
 * MEMBANGUN KONTEN ANALISIS SATU BALITA
 * Alur   :
 *   1. Menerima data pengisian dan identitas balita.
 *   2. Menghitung usia, selisih tinggi badan terhadap median WHO, serta menentukan gambar dan warna sesuai status pertumbuhan.
 *   3. Mengisi seluruh data tersebut ke template konten analisis.
 *   4. Menyimpannya ke cache untuk keperluan cetak PDF.
 * Output : Elemen konten analisis lengkap yang siap ditambahkan ke halaman.
 */
function generateAnalysisContent(idPengisian, pengisianData, balitaData) {
  const gender = balitaData.jenis_kelamin;
  const stunting = pengisianData.status_pertumbuhan;
  let stuntingImageSrc = "";
  if (stunting === "Normal" || stunting === "Tinggi") {
    stuntingImageSrc = gender === "Laki-laki" ? "/assets/img/BG-GOOD.png" : "/assets/img/GG-GOOD.png";
  } else if (stunting === "Pendek" || stunting === "Sangat Pendek") {
    stuntingImageSrc = gender === "Laki-laki" ? "/assets/img/BG-BAD.png" : "/assets/img/GG-BAD.png";
  }
  const birthDate = new Date(balitaData.tanggal_lahir);
  const fillingDate = new Date(pengisianData.tanggal_pengisian);
  const ageInMonths = (fillingDate.getFullYear() - birthDate.getFullYear()) * 12 + (fillingDate.getMonth() - birthDate.getMonth());
  const years = Math.floor(ageInMonths / 12);
  const months = ageInMonths % 12;
  const ageStr = years > 0 ? `${years} tahun ${months} bulan` : `${ageInMonths} bulan`;
  const statusPertumbuhanByLabel = getStatusPertumbuhanByLabel();
  const keteranganStunting = statusPertumbuhanByLabel[stunting]?.keterangan || "";
  const statusColor = statusPertumbuhanByLabel[stunting] || { bg: "#F1F2F4", accent: "#8C97A3", glow: "rgba(140,151,163,0.16)" };
  const genderKey = gender === "Laki-laki" ? "Laki-laki" : "Perempuan";
  const clampedAge = Math.max(0, Math.min(60, ageInMonths));
  const actualHeightVal = parseFloat(pengisianData.tb_balita) || 0;
  const medianAtAge = Math.round(getMedianHeight(genderKey, clampedAge) * 100) / 100;
  const heightDiff = Math.round((actualHeightVal - medianAtAge) * 100) / 100;
  let diffColor, diffIcon, diffLabel;
  if (heightDiff >= -1) {
    diffColor = "#1FA454"; diffIcon = "bi-check-circle-fill";
    diffLabel = "sehat pada usia yang sama berdasarkan standar WHO.";
  } else if (heightDiff >= -3) {
    diffColor = "#E8B93A"; diffIcon = "bi-exclamation-circle-fill";
    diffLabel = "berada di bawah batas standar.";
  } else {
    diffColor = "#F08C1C"; diffIcon = "bi-exclamation-triangle-fill";
    diffLabel = "berada jauh di bawah standar.";
  }
  printCache[idPengisian] = {
    nama: balitaData.nama_balita || "N/A",
    tglPengisian: formatTanggalIndo(pengisianData.tanggal_pengisian),
    tglLahir: formatTanggalIndo(balitaData.tanggal_lahir),
    jenisKelamin: balitaData.jenis_kelamin || "N/A",
    umur: ageStr || "N/A",
    tinggi: pengisianData.tb_balita || "N/A",
    berat: pengisianData.bb_balita || "N/A",
    status: pengisianData.status_pertumbuhan || "-",
    keterangan: keteranganStunting,
    statusColor: statusColor,
    diffLabel: diffLabel,
    medianAtAge: medianAtAge,
    actualHeightVal: actualHeightVal,
    clampedAge: clampedAge
  };
  const tpl = document.getElementById('tpl-analysis-content');
  const node = tpl.content.firstElementChild.cloneNode(true);
  node.id = `analysis-content-${idPengisian}`;
  node.style.setProperty('--accent-color', statusColor.accent);
  node.style.setProperty('--glow-color', statusColor.glow);
  node.querySelector('.js-nama-balita').textContent = balitaData.nama_balita || "N/A";
  node.querySelector('.js-tgl-pengisian').textContent = formatTanggalIndo(pengisianData.tanggal_pengisian) || "N/A";
  node.querySelector('.js-jenis-kelamin').textContent = balitaData.jenis_kelamin || "N/A";
  node.querySelector('.js-tinggi-badan').textContent = pengisianData.tb_balita ? pengisianData.tb_balita + " cm" : "N/A";
  node.querySelector('.js-tgl-lahir').textContent = formatTanggalIndo(balitaData.tanggal_lahir) || "N/A";
  node.querySelector('.js-umur').textContent = ageStr || "N/A";
  node.querySelector('.js-berat-badan').textContent = pengisianData.bb_balita ? pengisianData.bb_balita + " kg" : "N/A";
  node.querySelector('.js-zoom-in').addEventListener('click', () => zoomGrowthChart(`growth-chart-${idPengisian}`, 1.3));
  node.querySelector('.js-zoom-out').addEventListener('click', () => zoomGrowthChart(`growth-chart-${idPengisian}`, 0.77));
  node.querySelector('.js-zoom-reset').addEventListener('click', () => resetGrowthChartZoom(`growth-chart-${idPengisian}`));
  node.querySelector('.js-diff-label').textContent = diffLabel;
  node.querySelector('.js-clamped-age').textContent = clampedAge;
  node.querySelector('.js-median-who').textContent = `${medianAtAge} cm`;
  node.querySelector('.js-actual-height').textContent = `${actualHeightVal} cm`;
  const canvas = node.querySelector('.js-growth-canvas');
  canvas.id = `growth-chart-${idPengisian}`;
  canvas.dataset.idBalita = balitaData.id_balita || pengisianData.id_balita;
  canvas.dataset.idPengisian = idPengisian;
  canvas.dataset.gender = genderKey;
  canvas.dataset.birthdate = balitaData.tanggal_lahir || '';
  canvas.dataset.currentAge = clampedAge;
  canvas.dataset.currentValue = actualHeightVal;
  canvas.dataset.currentDate = pengisianData.tanggal_pengisian || '';
  canvas.dataset.color = statusColor.accent;
  canvas.dataset.bg = statusColor.bg;
  canvas.dataset.status = pengisianData.status_pertumbuhan || '';
  node.querySelector('.js-growth-legend').id = `growth-chart-legend-${idPengisian}`;
  const img = node.querySelector('.js-stunting-img');
  if (stuntingImageSrc) {
    img.src = stuntingImageSrc;
    img.style.display = 'block';
  }
  const statusPertumbuhanValue = pengisianData.status_pertumbuhan || "-";
  const statusTextEl = node.querySelector('.js-status-text');
  statusTextEl.textContent = `Balita ${statusPertumbuhanValue}`;
  statusTextEl.classList.toggle('js-status-text--wrap', statusPertumbuhanValue.trim().includes(' '));
  node.querySelector('.js-status-desc').textContent = keteranganStunting;
  node.querySelector('.js-status-badges').id = `status-badges-${idPengisian}`;
  node.querySelector('.js-gondok-alert').id = `riwayat-gondok-alert-${idPengisian}`;
  node.querySelector('.js-btn-pdf').addEventListener('click', function () {
    simpanAnalisisSebagaiPDF(idPengisian, this);
  });
  node.querySelector('.js-faktor-risiko-content').id = `faktor-risiko-content-${idPengisian}`;
  node.querySelector('.js-perbandingan-content').id = `perbandingan-content-${idPengisian}`;
  node.querySelector('.js-prediksi-y-content').id = `prediksi-y-content-${idPengisian}`;
  return node;
}

// ==========================================
// SECTION: Growth Chart
// ==========================================
/*
 * MERENDER GRAFIK PERTUMBUHAN BALITA
 * Alur   :
 *   1. Mengambil riwayat pengisian balita dari server (hasil disimpan sebagai cache Promise supaya tidak diminta berulang).
 *   2. Menyusun titik data riwayat & data saat ini.
 *   3. Menggabungkannya dengan garis referensi WHO untuk digambar sebagai grafik.
 * Output : Grafik tinggi badan beserta legendanya tampil pada canvas yang sesuai.
 */
function renderGrowthChartFor(idPengisian) {
  const canvas = document.getElementById(`growth-chart-${idPengisian}`);
  if (!canvas) return Promise.resolve();
  if (chartRenderPromises[idPengisian]) return chartRenderPromises[idPengisian];
  canvas.dataset.rendered = "true";
  const idBalita = canvas.dataset.idBalita;
  const birthDate = canvas.dataset.birthdate;
  const genderKey = canvas.dataset.gender;
  const currentAge = parseInt(canvas.dataset.currentAge, 10);
  const currentValue = parseFloat(canvas.dataset.currentValue);
  const currentDateStr = canvas.dataset.currentDate;
  const accentColor = canvas.dataset.color || "#2d465e";
  const statusBgColor = canvas.dataset.bg || "#F1F2F4";
  const currentStatus = canvas.dataset.status || '';
  const renderPromise = fetchJson(`/questionnaire/pengisian/balita/${idBalita}`)
    .catch(err => {
      console.error('Gagal mengambil riwayat pengisian balita untuk grafik:', err);
      return [];
    })
    .then(historyRaw => {
      const historyList = Array.isArray(historyRaw) ? historyRaw : (historyRaw.data || []);
      renderStatusBadges(idPengisian, historyList, {
        idBalita, birthDate, genderKey, currentAge, currentValue, currentDateStr, currentStatus, accentColor, statusBgColor
      });
      const historyPoints = historyList
        .filter(item => String(item.id_pengisian) !== String(idPengisian))
        .map(item => {
          const age = ageInMonthsFromDates(birthDate, item.tanggal_pengisian);
          const value = parseFloat(item.tb_balita);
          if (age === null || isNaN(value)) return null;
          return { age, value };
        })
        .filter(Boolean);
      const who = buildWhoGrowthReferenceDatasets(genderKey);
      const { labels } = who;
      const historyData = who.allMonths.map(m => {
        const match = historyPoints.filter(p => p.age === m);
        return match.length ? match[match.length - 1].value : null;
      });
      const currentData = who.allMonths.map(m => m === currentAge ? currentValue : null);
      const actualData = who.allMonths.map((m, i) => historyData[i] !== null ? historyData[i] : currentData[i]);
      const actualPointColors = who.allMonths.map(m => '#2d465e');
      const actualPointRadius = who.allMonths.map((m, i) => actualData[i] === null ? 0 : (m === currentAge ? 7 : 3));
      new Chart(canvas.getContext('2d'), {
        type: 'line',
        data: {
          labels: labels,
          datasets: [
            ...who.datasets,
            ...buildGrowthActualLineDatasets('Riwayat Pengukuran & Tinggi Saat Ini', actualData, actualPointRadius, actualPointColors)
          ]
        },
        options: buildGrowthChartOptions()
      });
      renderGrowthChartLegend(`growth-chart-legend-${idPengisian}`, `growth-chart-${idPengisian}`, buildGrowthChartLegendItems('Riwayat Pengukuran & Tinggi Saat Ini'));
    });
  chartRenderPromises[idPengisian] = renderPromise;
  return renderPromise;
}

// ==========================================
// SECTION: Status Badges (Tren)
// ==========================================
/*
 * MENCOCOKKAN SELISIH PERINGKAT TREN DENGAN ATURAN TEKS DARI BACKEND
 * Alur   :
 *   1. Menerima selisih peringkat kategori status pertumbuhan (rankDiff) antara pengisian saat ini
 *      dengan pengisian sebelumnya (positif = membaik, 0 = sama/stabil, negatif = memburuk).
 *   2. Mencari aturan (rentang min-max) yang cocok pada konfigurasi tren dari server.
 * Output :
 *   1. Teks badge tren yang sesuai.
 *   2. Kosong kalau tidak ada aturan yang cocok / konfigurasi belum tersedia.
 */
function resolveTrenText(rankDiff) {
  const rules = statusTrenConfig?.rules || [];
  const rule = rules.find(r => {
    const passMin = r.min === null || r.min === undefined || (r.min_inclusive ? rankDiff >= r.min : rankDiff > r.min);
    const passMax = r.max === null || r.max === undefined || (r.max_inclusive ? rankDiff <= r.max : rankDiff < r.max);
    return passMin && passMax;
  });
  return rule ? rule.keterangan : '';
}

/*
 * MERENDER BADGE TREN STATUS PERTUMBUHAN
 * Alur   : Membandingkan kategori status_pertumbuhan (Sangat Pendek/Pendek/Normal) pengisian saat ini
 *          dengan pengisian sebelumnya (kalau ada), lalu memetakan selisih peringkatnya ke teks tren.
 * Output :
 *   1. Badge "membaik"/"memburuk"/"stabil" ditampilkan kalau ada riwayat pengisian sebelumnya.
 *   2. Badge "perbarui data bulan depan" ditampilkan kalau belum ada riwayat pengisian sebelumnya.
 */
function renderStatusBadges(idPengisian, historyList, ctx) {
  const container = document.getElementById(`status-badges-${idPengisian}`);
  if (!container) return;
  const { currentDateStr, currentStatus, accentColor, statusBgColor } = ctx;
  const currentDate = new Date(currentDateStr);
  const others = historyList
    .filter(item => String(item.id_pengisian) !== String(idPengisian))
    .map(item => ({ ...item, _date: new Date(item.tanggal_pengisian) }))
    .filter(item => !isNaN(item._date));
  others.sort((a, b) => b._date - a._date);
  let badgesHtml = '';
  const prevEntry = !isNaN(currentDate)
    ? others.find(item => item._date < currentDate)
    : others[0];
  if (prevEntry) {
    const prevRank = getStatusPertumbuhanRank(prevEntry.status_pertumbuhan);
    const currRank = getStatusPertumbuhanRank(currentStatus);
    if (prevRank !== null && currRank !== null) {
      const rankDiff = currRank - prevRank;
      let bg, color, text;
      bg = statusBgColor || '#F1F2F4';
      color = accentColor || '#5a6674';
      text = resolveTrenText(rankDiff);
      badgesHtml += `<span class="d-inline-flex align-items-center rounded-pill px-3 py-1" style="background:${bg};color:${color};font-size:0.76rem;font-weight:700;"></i>${text}</span>`;
      if (printCache[idPengisian]) printCache[idPengisian].trend = { text, color };
    }
  } else {
    const belumAdaRiwayat = statusTrenConfig?.belum_ada_riwayat || { keterangan: '', color: '#5a6674' };
    badgesHtml += `<span class="d-inline-flex align-items-center rounded-pill px-3 py-1" style="background:#F1F2F4;color:${belumAdaRiwayat.color};font-size:0.76rem;font-weight:700;"></i>${belumAdaRiwayat.keterangan}</span>`;
    if (printCache[idPengisian]) printCache[idPengisian].trend = { text: belumAdaRiwayat.keterangan, color: belumAdaRiwayat.color };
  }
  container.innerHTML = badgesHtml;
}

// ==========================================
// SECTION: Riwayat Gondok Orang Tua
// ==========================================
/*
 * MEMUAT DAN MENAMPILKAN RIWAYAT GONDOK ORANG TUA
 * Alur   :
 *   1. Mengambil konfigurasi referensi riwayat gondok dari server.
 *   2. Mencocokkan nilai riwayat_gondok (sudah ikut terbawa di response identitas_balita) dengan konfigurasi tersebut.
 * Output :
 *   1. Kartu peringatan riwayat gondok tampil sesuai kondisi orang tua.
 *   2. Datanya disimpan ke cache untuk keperluan cetak PDF.
 */
function loadRiwayatGondokAlert(idPengisian, riwayatGondok) {
  const el = document.getElementById(`riwayat-gondok-alert-${idPengisian}`);
  if (!el) return Promise.resolve();
  const p = getRiwayatGondokConfig()
    .then(config => {
        const raw = (riwayatGondok || '').toString().trim().toLowerCase();
        const normalized = raw === 'ya' ? 'Ya' : 'Tidak';
        const info = config.values[normalized] || config.values.Tidak;
        const hasGondok = normalized === 'Ya';
        const gondokTitle = info.label;
        const gondokDesc = info.keterangan;
        const gondokColor = info.color;
        const gondokBg = info.background;
        if (printCache[idPengisian]) {
          printCache[idPengisian].gondok = { hasGondok, title: gondokTitle, desc: gondokDesc, color: gondokColor, bg: gondokBg };
        }
        el.innerHTML = `
        <div class="rounded-4 p-3 p-md-4 position-relative overflow-hidden" style="background:#ffffff;border:1px solid ${gondokColor}30;">
          <div class="position-absolute top-0 start-0 w-100 h-100" style="opacity:0.5;pointer-events:none;background-image:radial-gradient(${gondokColor}22 1.6px, transparent 1.6px);background-size:26px 26px;"></div>
          <div class="position-relative d-flex align-items-center gap-3">
            <div class="d-flex align-items-center justify-content-center flex-shrink-0" style="width:50px;height:50px;border-radius:50%;background:${gondokBg};">
              <i class="bi ${hasGondok ? 'bi-exclamation-triangle-fill' : 'bi-shield-fill-check'}" style="color:${gondokColor};font-size:1.35rem;"></i>
            </div>
            <div style="min-width:0;">
              <span class="d-inline-flex align-items-center gap-1 rounded-pill px-2 py-1" style="background:${gondokBg};color:${gondokColor};font-size:0.68rem;font-weight:700;">
                <i class="bi bi-info-circle-fill"></i>Riwayat Gondok Keluarga
              </span>
              <div class="mt-1" style="font-size:0.95rem;font-weight:800;color:#2d465e;">${gondokTitle}</div>
            </div>
          </div>
          <p class="mb-0 mt-2 position-relative" style="color:#5a6674;font-size:0.82rem;line-height:1.65;">${gondokDesc}</p>
        </div>`;
    })
    .catch(err => console.error("Error rendering riwayat gondok alert:", err));
  gondokAlertPromises[idPengisian] = p;
  return p;
}

// ==========================================
// SECTION: PDF Export
// ==========================================
/*
 * MENYIMPAN ANALISIS SEBAGAI PDF
 * Alur   :
 *   1. Menunggu grafik pertumbuhan dan data riwayat gondok selesai dimuat.
 *   2. Mengambil gambar dari grafik pertumbuhan & grafik faktor risiko.
 *   3. Menyusun seluruh data yang tersimpan di cache menjadi satu tampilan
 *      cetak (struk).
 * Output : Jendela cetak (print) browser terbuka menampilkan laporan analisis
 *          yang siap disimpan sebagai PDF.
 */
async function simpanAnalisisSebagaiPDF(idPengisian, triggerBtn) {
  const data = printCache[idPengisian];
  if (!data) {
    window.print();
    return;
  }
  const originalBtnHtml = triggerBtn ? triggerBtn.innerHTML : null;
  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.innerHTML = '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>Menyiapkan PDF...';
  }
  try {
    await renderGrowthChartFor(idPengisian);
  } catch (e) {
    console.error('Gagal menunggu render grafik untuk PDF:', e);
  }
  try {
    if (gondokAlertPromises[idPengisian]) await gondokAlertPromises[idPengisian];
  } catch (e) {
    console.error('Gagal menunggu data riwayat gondok untuk PDF:', e);
  }
  const chartCanvas = document.getElementById(`growth-chart-${idPengisian}`);
  let chartImg = '';
  try {
    if (chartCanvas) chartImg = chartCanvas.toDataURL('image/png', 1.0);
  } catch (e) {
    chartImg = '';
  }
  const faktorChartCanvas = document.getElementById(`faktor-chart-${idPengisian}`);
  let faktorChartImg = '';
  try {
    if (faktorChartCanvas) faktorChartImg = faktorChartCanvas.toDataURL('image/png', 1.0);
  } catch (e) {
    faktorChartImg = '';
  }
  const tanggalCetak = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'
  }).format(new Date());
  const hexToRgba = (hex, alpha) => {
    const h = hex.replace('#', '');
    const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
    const num = parseInt(full, 16);
    return `rgba(${(num >> 16) & 255},${(num >> 8) & 255},${num & 255},${alpha})`;
  };
  const rowKV = (icon, label, value) => `
    <div style="display:flex;align-items:center;gap:10px;padding:9px 10px;background:#F7F9FB;border-radius:10px;">
      <div style="width:26px;height:26px;border-radius:50%;background:#EAA0A3;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
        <i class="bi ${icon}" style="color:#fff;font-size:12px;"></i>
      </div>
      <div style="min-width:0;">
        <div style="font-size:8.5px;font-weight:700;color:#8C97A3;letter-spacing:0.5px;text-transform:uppercase;">${label}</div>
        <div style="font-size:11.5px;font-weight:700;color:#2d465e;">${value}</div>
      </div>
    </div>`;
  const dashed = `<div style="border-top:1px dashed #C9D3DC;margin:20px 0;"></div>`;
  const eyebrow = (text, icon) => `
    <div style="display:flex;align-items:center;gap:9px;margin-bottom:12px;">
      <div style="width:26px;height:26px;border-radius:8px;background:#2d465e;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
        <i class="bi ${icon}" style="color:#fff;font-size:12px;"></i>
      </div>
      <div style="font-size:20px;font-weight:800;color:#2d465e;letter-spacing:0.3px;">${text}</div>
    </div>`;
  const faktorColor = (nilai) => (nilai < 0 ? '#1FA454' : '#F08C1C');
  const faktorList = (list, isNaik) => {
    if (!list || list.length === 0) return '';
    return list.map(f => {
      const color = faktorColor(f.nilai);
      const border = f.nilai < 0 ? '#BFE8CC' : '#F6D9AE';
      return `
        <div style="margin-bottom:10px;padding:12px 14px;background:#fff;border:1px solid ${border};border-radius:12px;page-break-inside:avoid;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
            <div style="display:flex;align-items:center;gap:7px;min-width:0;">
              <i class="bi ${isNaik ? 'bi-arrow-up-short' : 'bi-arrow-down-short'}" style="color:${color};font-size:16px;flex-shrink:0;"></i>
              <span style="font-size:11.5px;font-weight:700;color:#2d465e;">${f.nama}</span>
            </div>
            <div style="display:flex;flex-direction:column;align-items:flex-end;gap:2px;">
              <span style="font-size:10.5px;font-weight:800;color:${color};white-space:nowrap;">${f.nilai >= 0 ? '+' : ''}${Number(f.nilai).toFixed(2)}</span>
            </div>
          </div>
          <div style="border-top:1px dashed ${border};margin:9px 0 8px;"></div>
          <div style="font-size:10px;color:#5a6674;line-height:1.6;">${f.desc || ''}</div>
        </div>`;
    }).join('');
  };
  const perbandinganBlock = data.perbandingan ? `
    ${dashed}
    ${eyebrow('Perbandingan Status Pertumbuhan &amp; Prediksi Risiko', 'bi-clipboard2-pulse-fill')}
    <div style="background:${data.perbandingan.style.bg};border:1px solid ${data.perbandingan.style.color}33;border-radius:14px;padding:16px;page-break-inside:avoid;">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
        <i class="bi ${data.perbandingan.style.icon}" style="color:${data.perbandingan.style.color};font-size:15px;line-height:1;"></i>
        <div style="font-size:12.5px;font-weight:800;color:#2d465e;flex:1;min-width:0;">${data.perbandingan.label}</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
        <div style="flex:1;min-width:140px;background:#fff;border:1px solid ${(data.perbandingan.warnaStunting || '#2d465e')}40;border-radius:10px;padding:8px 10px;">
          <div style="font-size:8px;font-weight:700;color:#8C97A3;text-transform:uppercase;letter-spacing:0.4px;">Status Pertumbuhan</div>
          <div style="font-size:11px;font-weight:800;color:${data.perbandingan.warnaStunting || '#2d465e'};">${data.perbandingan.status_pertumbuhan}</div>
        </div>
        <div style="flex:1;min-width:140px;background:#fff;border:1px solid ${data.perbandingan.warnaRisiko.accent}40;border-radius:10px;padding:8px 10px;">
          <div style="font-size:8px;font-weight:700;color:#8C97A3;text-transform:uppercase;letter-spacing:0.4px;">Risiko Stunting</div>
          <div style="font-size:11px;font-weight:800;color:${data.perbandingan.warnaRisiko.accent};">${data.perbandingan.kategori_risiko}</div>
        </div>
      </div>
      <div style="font-size:10px;color:#5a6674;line-height:1.7;text-align:justify;">${data.perbandingan.keterangan}</div>
    </div>` : '';
  const prediksiYPct = data.prediksiY
    ? Math.max(0, Math.min(100, ((Math.max(-2.5, Math.min(2.5, Number(data.prediksiY.z_score))) + 2.5) / 5) * 100))
    : 50;
  const prediksiYBlock = data.prediksiY ? `
    <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;background:#F7F9FB;border-radius:14px;padding:14px 16px;margin-bottom:14px;page-break-inside:avoid;">
      <div style="text-align:center;min-width:110px;">
        <div style="font-size:22px;font-weight:800;color:${data.prediksiY.warna.accent};">${data.prediksiY.z_score >= 0 ? '+' : ''}${Number(data.prediksiY.z_score).toFixed(2)}</div>
        <span style="display:inline-block;margin-top:3px;padding:3px 11px;border-radius:20px;background:${data.prediksiY.warna.accent};color:#fff;font-size:9px;font-weight:700;">RISIKO ${data.prediksiY.label.toUpperCase()}</span>
      </div>
      <div style="flex:1;min-width:200px;">
        <div style="position:relative;padding-top:12px;">
          <div style="position:absolute;left:${prediksiYPct}%;top:0;transform:translateX(-50%);width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:7px solid #2d465e;"></div>
          <div style="height:10px;border-radius:20px;overflow:hidden;background:linear-gradient(90deg,#1FA454 0%,#1FA454 30%,#E8B93A 30%,#E8B93A 70%,#F08C1C 70%,#F08C1C 100%);"></div>
        </div>
        <div style="position:relative;margin-top:5px;font-size:9px;font-weight:700;color:#5a6674;height:12px;">
          <span style="position:absolute;left:15%;transform:translateX(-50%);">Rendah</span>
          <span style="position:absolute;left:50%;transform:translateX(-50%);">Sedang</span>
          <span style="position:absolute;left:85%;transform:translateX(-50%);">Tinggi</span>
        </div>
      </div>
    </div>` : '';
  const statusPertumbuhanGlosarium = (statusPertumbuhanConfig.statuses || [])
    .map(row => `<li><span style="color:${row.accent};font-weight:700;">${row.label}</span> — ${row.keterangan}</li>`)
    .join('');
  const trendBlock = data.trend ? `
    <div style="text-align:center;margin-top:14px;">
      <span style="display:inline-block;padding:5px 14px;border-radius:20px;background:rgba(255,255,255,0.65);color:${data.trend.color};font-size:10.5px;font-weight:700;">${data.trend.text}</span>
    </div>` : '';
  const faktorChartBlock = faktorChartImg ? `
    <div style="background:#fff;border:1px solid #E7EBEF;border-radius:14px;padding:10px;margin-bottom:14px;page-break-inside:avoid;">
      <img src="${faktorChartImg}" style="width:100%;border-radius:8px;" />
    </div>` : '';
  const faktorSection = (data.faktorNaik && data.faktorNaik.length) || (data.faktorTurun && data.faktorTurun.length) ? `
    ${dashed}
    ${eyebrow('Prediksi Risiko Stunting', 'bi-graph-up')}
    ${prediksiYBlock}
    ${eyebrow('Faktor Risiko Stunting', 'bi-bar-chart-line-fill')}
    ${faktorChartBlock}
    <div style="font-size:9.5px;color:#8C97A3;margin-bottom:14px;line-height:1.6;">
      Warna dan panah pada tiap kartu menunjukkan arah pengaruhnya terhadap risiko stunting:
      <ul style="margin:6px 0 0;padding-left:16px;">
        <li><strong style="color:#F08C1C;">Oranye &uarr;</strong> = menaikkan risiko</li>
        <li><strong style="color:#1FA454;">h=Hijau &darr;</strong> = menurunkan risiko</li>
      </ul>
    </div>
    ${data.faktorNaik && data.faktorNaik.length ? `
      <div style="display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:700;color:#F08C1C;margin-bottom:8px;">
        <i class="bi bi-exclamation-triangle-fill"></i>Faktor yang Meningkatkan Risiko
      </div>
      ${faktorList(data.faktorNaik, true)}` : ''}
    ${data.faktorTurun && data.faktorTurun.length ? `
      <div style="display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:700;color:#1FA454;margin:14px 0 8px;">
        <i class="bi bi-shield-fill-check"></i>Faktor yang Menurunkan Risiko
      </div>
      ${faktorList(data.faktorTurun, false)}` : ''}
  ` : '';
  const receiptHtml = `
    <div style="font-family:'Poppins',sans-serif;max-width:720px;margin:0 auto;border-radius:20px;overflow:hidden;color:#2d465e;border:1px solid #E7EBEF;">
      <!-- Header: bg putih polos (logo tidak selalu bisa dimuat saat cetak, jadi hindari bg gelap) -->
      <div style="background:#ffffff;padding:24px;position:relative;overflow:hidden;border-bottom:1px solid #E7EBEF;">
        <div style="position:relative;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
          <div style="display:flex;align-items:center;gap:12px;">
            <img src="assets/img/LOGO.png" alt="StunTrack" style="height:34px;" />
          </div>
          <span style="display:inline-flex;align-items:center;gap:6px;padding:5px 12px;border-radius:20px;background:#F7F9FB;color:#2d465e;font-size:9.5px;font-weight:600;">
            <i class="bi bi-calendar-check"></i>${tanggalCetak}
          </span>
        </div>
      </div>
      <div style="padding:24px;background:#fff;">
      <!-- Data Balita -->
      ${eyebrow('Data Balita', 'bi-person-vcard-fill')}
      <div style="margin-bottom:8px;">
        ${rowKV('bi-person-fill', 'Nama Balita', escapeHtml(data.nama))}
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        ${rowKV('bi-gender-ambiguous', 'Jenis Kelamin', data.jenisKelamin)}
        ${rowKV('bi-cake2-fill', 'Tanggal Lahir', data.tglLahir)}
        ${rowKV('bi-hourglass-split', 'Umur', data.umur)}
        ${rowKV('bi-calendar-event-fill', 'Tanggal Pengisian', data.tglPengisian)}
        ${rowKV('bi-arrows-vertical', 'Tinggi Badan', data.tinggi + ' cm')}
        ${rowKV('bi-speedometer2', 'Berat Badan', data.berat + ' kg')}
      </div>
      ${dashed}
      <!-- Status Pertumbuhan & Glosarium Kategori: sebelahan kanan-kiri -->
      <div style="display:flex;gap:14px;align-items:stretch;flex-wrap:wrap;">
        <div style="flex:1 1 0;min-width:220px;text-align:center;page-break-inside:avoid;position:relative;overflow:hidden;background:${data.statusColor.bg};border-radius:16px;padding:26px 16px;">
          <div style="position:absolute;width:130px;height:130px;border-radius:50%;background:${hexToRgba(data.statusColor.accent, 0.14)};top:-60px;right:-40px;"></div>
          <div style="position:absolute;width:70px;height:70px;border-radius:50%;background:${hexToRgba(data.statusColor.accent, 0.16)};bottom:-30px;left:-20px;"></div>
          <div style="position:relative;">
            <span style="display:inline-flex;align-items:center;gap:6px;padding:4px 14px;border-radius:20px;background:${data.statusColor.accent};color:#fff;font-size:10.5px;font-weight:700;letter-spacing:0.5px;">
              <i class="bi bi-shield-fill-check"></i>STATUS PERTUMBUHAN
            </span>
            <div style="font-size:26px;font-weight:800;margin:12px 0 2px;">Balita ${data.status}</div>
            <div style="font-size:11.5px;color:#5a6674;line-height:1.6;">${data.keterangan}</div>
            ${trendBlock}
          </div>
        </div>
        <div style="flex:1 1 0;min-width:220px;background:#F7F9FB;border-radius:12px;padding:14px 16px;">
          <div style="font-size:10px;font-weight:700;color:#2d465e;margin-bottom:8px;">Keterangan Kategori Status Pertumbuhan:</div>
          <ul style="margin:0;padding-left:16px;font-size:10px;color:#5a6674;line-height:1.8;">
            ${statusPertumbuhanGlosarium}
          </ul>
        </div>
      </div>
      ${dashed}
      <!-- Grafik Tinggi Badan -->
      ${eyebrow('Grafik Tinggi Badan Berdasarkan Umur', 'bi-bar-chart-line-fill')}
      <div style="background:#F7F9FB;border-radius:14px;padding:14px 16px;">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
          <div style="font-size:11.5px;color:#2d465e;">Tinggi badan balita <strong>${data.diffLabel}</strong></div>
        </div>
        <div style="display:flex;gap:16px;flex-wrap:wrap;margin-bottom:${chartImg ? '12px' : '0'};">
          <div style="font-size:10px;color:#8C97A3;">Median WHO (${data.clampedAge} bln): <strong style="color:#465a6b;">${data.medianAtAge} cm</strong></div>
          <div style="font-size:10px;color:#8C97A3;">Tinggi Balita: <strong style="color:#465a6b;">${data.actualHeightVal} cm</strong></div>
        </div>
        ${chartImg
      ? `<img src="${chartImg}" style="width:100%;border-radius:10px;background:#F7F9FB;page-break-inside:avoid;" />`
      : `<div style="text-align:center;padding:24px 12px;background:#F7F9FB;border-radius:10px;font-size:10px;color:#8C97A3;">Grafik belum tersedia untuk laporan ini.</div>`}
      </div>
      <div style="background:#F7F9FB;border-radius:12px;padding:12px 14px;margin-top:10px;font-size:9.5px;color:#5a6674;line-height:1.8;">
        <strong style="color:#2d465e;">Cara membaca grafik:</strong>
        Garis putus-putus abu-abu adalah <em>median WHO</em>, yaitu rata-rata tinggi badan balita sehat pada usia yang sama —
        dipakai sebagai acuan standar pertumbuhan. Garis merah (-3 SD) sampai hijau tua (+3 SD) menunjukkan rentang sebaran tinggi badan
        balita sehat pada umumnya; makin dekat atau di bawah garis merah, makin berisiko stunting. Titik/garis biru tua menunjukkan
        riwayat pengukuran dan tinggi badan balita saat ini.
      </div>
      ${data.gondok ? `
      <div style="text-align:center;background:${data.gondok.bg};border-radius:14px;padding:16px;margin-top:16px;">
        <div style="font-size:12px;font-weight:800;color:${data.gondok.color};line-height:1.3;text-transform:uppercase;letter-spacing:0.4px;">${data.gondok.title}</div>
        <div style="font-size:10px;color:#5a6674;line-height:1.7;margin-top:6px;text-align:center;">${data.gondok.desc}</div>
      </div>` : ''}
      ${faktorSection}
      ${perbandinganBlock}
      ${dashed}
      <div style="text-align:center;">
        <img src="assets/img/LOGO.png" alt="StunTrack" style="height:20px;opacity:0.5;margin-bottom:6px;" />
        <div style="font-size:9px;color:#8C97A3;letter-spacing:0.3px;">Laporan ini dibuat otomatis oleh StunTrack untuk membantu pemantauan tumbuh kembang balita.</div>
      </div>
      </div>
    </div>
  `;
  let root = document.getElementById('pdf-receipt-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'pdf-receipt-root';
    document.body.appendChild(root);
  }
  root.innerHTML = receiptHtml;
  window.print();
  if (triggerBtn) {
    triggerBtn.disabled = false;
    triggerBtn.innerHTML = originalBtnHtml;
  }
}

// ==========================================
// SECTION: Risk Score Gauge (Prediksi Y)
// ==========================================
/*
 * MENYUSUN DESKRIPSI & POSISI TIAP ZONA GAUGE RISIKO
 * Alur   : Menyusun kamus cari-cepat dari referensi kategori risiko yang sudah diambil dari server.
 * Output : Object { Rendah: { pct, color, desc }, Sedang: {...}, Tinggi: {...}}.
 */
function getRiskGaugeZones() {
  const zones = {};
  Object.entries(getRisikoByLabel()).forEach(([label, row]) => {
    zones[label] = { pct: row.gauge_pct, color: row.accent, desc: row.keterangan };
  });
  return zones;
}

/*
 * MENGAKTIFKAN INTERAKSI PADA GAUGE RISIKO
 * Alur   :
 *   1. Memasang event hover dan klik pada zona serta label gauge Rendah/Sedang/Tinggi.
 *   2. Menentukan zona mana yang perlu disorot berdasarkan interaksi tersebut.
 * Output :
 *   1. Tooltip penjelasan zona muncul saat kursor diarahkan ke sana.
 *   2. Zona yang diklik tetap tersorot (terkunci) sampai diklik lagi.
 *   3. Zona hasil skor tersorot secara default saat kartu baru tampil.
 */
function initRiskGaugeInteractivity(scopeEl, idPengisian, activeLabel) {
  const tooltipEl = scopeEl.querySelector(`#risk-tooltip-${idPengisian}`);
  const zoneEls = Array.from(scopeEl.querySelectorAll('.risk-gauge-zone'));
  const labelEls = Array.from(scopeEl.querySelectorAll('.risk-gauge-label'));
  if (!tooltipEl || (!zoneEls.length && !labelEls.length)) return;
  let pinnedZone = null;
  const riskGaugeZones = getRiskGaugeZones();
  // Menyorot zona gauge yang aktif dan menampilkan tooltipnya
  function paint(zone) {
    labelEls.forEach((label) => {
      const isActive = label.dataset.zone === zone;
      const data = riskGaugeZones[label.dataset.zone];
      label.style.color = isActive ? data.color : '';
      label.style.transform = `translateX(-50%) ${isActive ? 'scale(1.12)' : 'scale(1)'}`;
    });
    zoneEls.forEach((zoneEl) => {
      zoneEl.classList.toggle('is-active', zoneEl.dataset.zone === zone);
    });
    if (zone && riskGaugeZones[zone]) {
      const data = riskGaugeZones[zone];
      tooltipEl.textContent = data.desc;
      tooltipEl.style.background = data.color;
      tooltipEl.style.left = data.pct + '%';
      tooltipEl.classList.add('is-visible');
      // Geser posisi tooltip via JS agar tidak terpotong keluar kartu, dengan ukuran/lebar yang tetap konsisten untuk ketiga zona (Rendah/Sedang/Tinggi) di semua ukuran layar.
      requestAnimationFrame(() => {
        const wrap = tooltipEl.parentElement;
        if (!wrap) return;
        const wrapRect = wrap.getBoundingClientRect();
        const tipRect = tooltipEl.getBoundingClientRect();
        const half = tipRect.width / 2;
        const idealCenter = wrapRect.left + (wrapRect.width * data.pct) / 100;
        const minCenter = wrapRect.left + half + 4;
        const maxCenter = wrapRect.right - half - 4;
        const clampedCenter = Math.min(Math.max(idealCenter, minCenter), maxCenter);
        const leftPct = ((clampedCenter - wrapRect.left) / wrapRect.width) * 100;
        tooltipEl.style.left = leftPct + '%';
      });
    } else {
      tooltipEl.classList.remove('is-visible');
    }
  }
  [...zoneEls, ...labelEls].forEach((el) => {
    el.addEventListener('mouseenter', () => paint(el.dataset.zone));
    el.addEventListener('mouseleave', () => paint(pinnedZone));
    el.addEventListener('click', () => {
      pinnedZone = pinnedZone === el.dataset.zone ? null : el.dataset.zone;
      paint(pinnedZone || activeLabel);
    });
  });
  // Highlight zona aktif (sesuai hasil skor) secara default saat kartu pertama kali tampil
  paint(activeLabel);
}

/*
 * MERENDER VISUAL SKOR PREDIKSI RISIKO STUNTING
 * Alur   :
 *   1. Menerima data prediksi risiko keseluruhan.
 *   2. Menentukan ikon dan posisi penunjuk pada gauge berdasarkan skor z-nya.
 * Output :
 *   1. Kartu skor beserta gauge Rendah/Sedang/Tinggi yang interaktif tampil.
 *   2. Datanya disimpan ke cache untuk keperluan cetak PDF.
 */
function renderPrediksiY(idPengisian, contentId, prediksiKeseluruhan) {
  const element = document.getElementById(contentId);
  if (!element) return;
  if (!prediksiKeseluruhan) {
    element.innerHTML = '';
    return;
  }
  const { z_score, label, warna } = prediksiKeseluruhan;
  const iconByLabel = {
    Tinggi: 'bi-exclamation-triangle-fill',
    Sedang: 'bi-exclamation-circle-fill',
    Rendah: 'bi-shield-fill-check'
  };
  const icon = iconByLabel[label] || 'bi-graph-up-arrow';
  const clamped = Math.max(-2.5, Math.min(2.5, z_score));
  const pct = ((clamped + 2.5) / 5) * 100;
  const html = `
    <div class="mb-3">
      <h4 class="mb-2 text-center u-ff-Mont-HeavyDEMO-var-headi" style="color:#2d465e;font-weight:800;">Prediksi Risiko Stunting</h4>
      <p class="text-center mb-0 u-c-var-muted_fs-0-88rem">
        Skor ini merupakan gabungan dari seluruh faktor pada kuesioner, lalu dikategorikan berdasarkan seberapa jauh skornya menyimpang dari rata-rata populasi acuan
      </p>
    </div>
    <div class="rounded-4 p-4 mb-4 position-relative overflow-hidden" style="background:linear-gradient(135deg,#F7F9FB 0%,#EEF2F6 100%);border:1px solid #E7EBEF;box-shadow:0 6px 20px rgba(45,70,94,0.05);">
      <div class="position-absolute top-0 start-0 w-100 h-100" style="opacity:0.6;pointer-events:none;
        background-image:
          radial-gradient(${warna.accent}22 1.6px, transparent 1.6px),
          radial-gradient(${warna.accent}16 1.4px, transparent 1.4px);
        background-size: 32px 32px, 50px 50px;
        background-position: 6px 8px, 26px 30px;"></div>
      <div class="d-flex flex-column flex-lg-row align-items-stretch gap-4 position-relative">
        <div class="risk-score-card d-flex flex-column align-items-center justify-content-center text-center flex-shrink-0 rounded-4 p-3" style="background:#ffffff;border:1px solid #E7EBEF;">
          <div class="u-c-var-muted_fs-0-88rem mb-2" style="font-weight:700;letter-spacing:0.6px;text-transform:uppercase;">Skor Risiko (Z)</div>
          <div class="mb-2" style="font-family:'Mont-HeavyDEMO', var(--heading-font);font-size:34px;font-weight:800;color:${warna.accent};line-height:1.15;">${z_score >= 0 ? '+' : ''}${Number(z_score).toFixed(2)}</div>
          <span class="d-inline-flex align-items-center gap-1 rounded-pill px-3 py-1" style="background:${warna.accent};color:#fff;font-size:0.9rem;font-weight:700;letter-spacing:0.8px;box-shadow:0 4px 12px ${warna.accent}45;">
            <i class="bi ${icon}"></i>Risiko ${label}
          </span>
        </div>
        <div class="d-none d-lg-block flex-shrink-0" style="width:1px;align-self:stretch;background:#DCE3EA;"></div>
        <div class="risk-gauge-panel flex-grow-1 w-100 d-flex flex-column justify-content-center">
          <div class="risk-gauge-track-wrap position-relative" style="padding-top:18px;">
            <div class="position-absolute" style="left:${pct}%;top:0;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;z-index:3;pointer-events:none;transition:left 0.2s ease;">
              <div style="width:14px;height:14px;border-radius:50%;background:#2d465e;border:3px solid #fff;box-shadow:0 2px 8px rgba(45,70,94,0.4);"></div>
              <div style="width:2px;height:10px;background:#2d465e;"></div>
            </div>
            <div class="risk-gauge-tooltip" id="risk-tooltip-${idPengisian}"></div>
            <div class="risk-gauge-bar position-relative" style="height:14px;border-radius:20px;overflow:hidden;background:linear-gradient(90deg,#1FA454 0%,#1FA454 30%,#E8B93A 30%,#E8B93A 70%,#F08C1C 70%,#F08C1C 100%);box-shadow:inset 0 1px 3px rgba(0,0,0,0.08);">
              <div class="risk-gauge-zone" data-zone="Rendah" style="position:absolute;left:0;top:0;width:30%;height:100%;"></div>
              <div class="risk-gauge-zone" data-zone="Sedang" style="position:absolute;left:30%;top:0;width:40%;height:100%;"></div>
              <div class="risk-gauge-zone" data-zone="Tinggi" style="position:absolute;left:70%;top:0;width:30%;height:100%;"></div>
            </div>
          </div>
          <div class="position-relative mt-2 u-c-var-muted_fs-0-88rem" style="font-weight:700;height:18px;">
            <span class="risk-gauge-label position-absolute" data-zone="Rendah" style="left:15%;transform:translateX(-50%);">Rendah</span>
            <span class="risk-gauge-label position-absolute" data-zone="Sedang" style="left:50%;transform:translateX(-50%);">Sedang</span>
            <span class="risk-gauge-label position-absolute" data-zone="Tinggi" style="left:85%;transform:translateX(-50%);">Tinggi</span>
          </div>
        </div>
      </div>
    </div>`;
  element.innerHTML = html;
  initRiskGaugeInteractivity(element, idPengisian, label);
  if (printCache[idPengisian]) {
    printCache[idPengisian].prediksiY = { z_score, label, warna };
  }
}

// ==========================================
// SECTION: Risk Factor Formatting
// ==========================================
/*
 * MEMFORMAT ANGKA KONTRIBUSI FAKTOR RISIKO
 * Alur   : Menerima nilai kontribusi mentah.
 * Output : Teks angka dengan 2 desimal, diberi tanda "+" di depan kalau nilainya positif.
 */
function formatKontribusi(v) {
  return (v >= 0 ? '+' : '') + v.toFixed(2);
}

// ==========================================
// SECTION: Risk Factor Rendering
// ==========================================
/*
 * MEMBANGUN KARTU SATU FAKTOR RISIKO
 * Alur   :
 *   1. Mencari penjelasan faktor tersebut dari variabel "explanations".
 *   2. Menentukan warna dan ikon sesuai arah pengaruhnya (menaikkan atau menurunkan risiko).
 * Output : Markup HTML satu kartu berisi ikon, nama, deskripsi, dan badge nilai kontribusi faktor tersebut.
 */
function buildFaktorCardHTML(varData, arah, kontribusiLabel) {
  const exp = explanations[varData.variable];
  if (!exp) return '';
  const label = kontribusiLabel || 'Kontribusi';
  const isNaik = arah === 'naik';
  const borderColor = isNaik ? '#F6D9AE' : '#BFE8CC';
  const iconBg = isNaik ? '#FFF1DE' : '#E5F7EA';
  const iconColor = isNaik ? '#F08C1C' : '#1FA454';
  const iconClass = isNaik ? 'bi-graph-up-arrow' : 'bi-graph-down-arrow';
  const desc = isNaik ? exp.meningkatkan : exp.menurunkan;
  return `
    <div class="h-100 rounded-4 d-flex flex-column" style="background: #ffffff; border: 1px solid ${borderColor}; padding: 1.5rem; box-shadow: 0 6px 18px -12px rgba(30,40,60,0.18);">
      <div class="d-flex align-items-center mb-3">
        <span class="d-inline-flex align-items-center justify-content-center me-2 flex-shrink-0" style="width:38px;height:38px;border-radius:10px;background:${iconBg};">
          <i class="bi ${iconClass}" style="color:${iconColor};font-size:1.05rem;"></i>
        </span>
        <h5 class="mb-0" style="color:#2d465e;font-weight:700;font-size:1.02rem;">${exp.keterangan}</h5>
      </div>
      <p class="mb-3" style="color:#5a6674; font-size:0.92rem; line-height:1.55;">${desc}</p>
      <div class="mt-auto d-flex flex-wrap gap-2">
        <span class="badge rounded-pill" style="background:${iconBg};color:${iconColor};font-size:0.72rem;font-weight:600;padding:0.4em 0.9em;font-variant-numeric:tabular-nums;">${label}: ${formatKontribusi(varData.kontribusi)}</span>
      </div>
    </div>
  `;
}

/*
 * MEMBANGUN SATU BARIS GRID KARTU FAKTOR RISIKO
 * Alur   :
 *   1. Menerima daftar faktor risiko.
 *   2. Membangun kartu untuk masing-masing faktor menggunakan buildFaktorCardHTML.
 * Output : Markup HTML satu baris grid berisi beberapa kartu faktor risiko.
 */
function buildFaktorRowHTML(list, arah, extraClass, rowId, kontribusiLabel) {
  const idAttr = rowId ? ` id="${rowId}"` : '';
  return `<div${idAttr} class="faktor-grid${extraClass ? ' ' + extraClass : ''}">` +
    list.map(varData => buildFaktorCardHTML(varData, arah, kontribusiLabel)).join('') +
    '</div>';
}

/*
 * MEMBANGUN JUDUL BAGIAN DAFTAR FAKTOR RISIKO
 * Alur   : Menerima teks judul dan kelas margin atas opsional.
 * Output : Markup HTML judul/heading untuk bagian daftar faktor risiko.
 */
function buildFaktorHeadingHTML(text, marginTopClass) {
  const mt = marginTopClass || 'mt-4';
  return `
    <div class="d-flex align-items-center justify-content-center mb-4 ${mt}">
      <h4 class="mb-0 u-ff-Mont-HeavyDEMO-var-headi" style="color: #2d465e; font-weight: 700;">${text}</h4>
    </div>`;
}

/*
 * MEMBANGUN PESAN KOSONG DAFTAR FAKTOR RISIKO
 * Alur   : Menerima teks pesan yang akan ditampilkan.
 * Output : Markup HTML pesan kosong saat tidak ada faktor risiko pada kategori tersebut.
 */
function buildFaktorEmptyNoteHTML(text) {
  return `
    <div class="text-center py-4 px-3 rounded-4 mb-2" style="background:#F7F9FB;border:1px dashed #C9D3DC;">
      <i class="bi bi-info-circle" style="color:#8C97A3;font-size:1.3rem;"></i>
      <p class="mb-0 mt-2" style="color:#5a6674;font-size:0.92rem;">${text}</p>
    </div>`;
}

/*
 * MEMBANGUN TOMBOL "LIHAT FAKTOR LAINNYA"
 * Alur   : Menerima id elemen yang akan dibuka/ditutup dan jumlah faktor tambahan yang tersembunyi.
 * Output : Markup HTML tombol "Lihat X Faktor Lainnya" untuk membuka daftar faktor risiko tambahan.
 */
function buildFaktorLihatLainnyaHTML(extraId, count) {
  return `
    <div class="text-center mt-3">
      <button type="button" class="btn btn-sm btn-outline-secondary rounded-pill px-3" data-shared-action="toggle-faktor-extra" data-target-id="${extraId}" data-count="${count}">
        <i class="bi bi-chevron-down me-1"></i>Lihat ${count} Faktor Lainnya
      </button>
    </div>`;
}

/*
 * MEMISAHKAN FAKTOR RISIKO BERDASARKAN ARAH PENGARUH
 * Alur   :
 *   1. Memisahkan seluruh faktor risiko menjadi dua kelompok: yang menaikkan (kontribusi positif) dan yang menurunkan (kontribusi negatif) risiko.
 *   2. Mengurutkan tiap kelompok dari pengaruh terbesar.
 * Output : Objek berisi kelompok lengkap serta 3 faktor teratas dan sisanya untuk masing-masing arah pengaruh.
 */
function splitFaktorRisiko(semuaKontribusi) {
  const influentialAll = semuaKontribusi.filter(k => k.kontribusi > 0).sort((a, b) => b.kontribusi - a.kontribusi);
  const nonInfluentialAll = semuaKontribusi.filter(k => k.kontribusi < 0).sort((a, b) => a.kontribusi - b.kontribusi);
  return {
    influentialAll,
    nonInfluentialAll,
    influential: influentialAll.slice(0, 3),
    nonInfluential: nonInfluentialAll.slice(0, 3),
    influentialExtra: influentialAll.slice(3),
    nonInfluentialExtra: nonInfluentialAll.slice(3)
  };
}

/*
 * MEMBANGUN BLOK HTML SATU ARAH PENGARUH FAKTOR RISIKO
 * Alur   :
 *   1. Membangun judul bagian.
 *   2. Menampilkan 3 kartu faktor teratas.
 *   3. Kalau ada faktor tambahan, kartu tambahan dan tombol "Lihat Lainnya" ikut dibangun.
 *   4. Kalau tidak ada faktor sama sekali, pesan kosong ditampilkan sebagai gantinya.
 * Output : Markup HTML lengkap untuk satu arah pengaruh (naik atau turun).
 */
function buildFaktorDirectionHTML(top3, extra, arah, extraId, kontribusiLabel, headingText, emptyText, headingMarginTop) {
  let html = buildFaktorHeadingHTML(headingText, headingMarginTop);
  if (top3.length === 0) {
    html += buildFaktorEmptyNoteHTML(emptyText);
  } else {
    html += buildFaktorRowHTML(top3, arah, null, null, kontribusiLabel);
    if (extra.length > 0) {
      html += buildFaktorRowHTML(extra, arah, 'faktor-extra-row d-none', extraId, kontribusiLabel);
      html += buildFaktorLihatLainnyaHTML(extraId, extra.length);
    }
  }
  return html;
}

// ==========================================
// SECTION: Risk Factor Chart
// ==========================================
/*
 * MERENDER GRAFIK BATANG KONTRIBUSI FAKTOR RISIKO
 * Alur   :
 *   1. Mengurutkan daftar faktor risiko dari kontribusi terbesar.
 *   2. Menentukan warna tiap batang sesuai arah pengaruhnya.
 *   3. Menggambarnya sebagai grafik batang horizontal.
 * Output : Grafik batang kontribusi tiap faktor risiko tampil pada canvas yang sesuai.
 */
function renderFaktorRisikoChart(canvasId, kontribusiRisiko, opts) {
  opts = opts || {};
  const datasetLabel = opts.datasetLabel || 'Kontribusi terhadap Risiko Stunting';
  const tooltipPrefix = opts.tooltipPrefix || 'Kontribusi';
  const axisLabel = opts.axisLabel || 'Kontribusi terhadap Risiko Stunting (Y)';
  const canvas = document.getElementById(canvasId);
  if (!canvas || typeof Chart === 'undefined') return;
  const sorted = [...kontribusiRisiko].sort((a, b) => b.kontribusi - a.kontribusi);
  const labels = sorted.map(k => (explanations[k.variable] && explanations[k.variable].keterangan) || k.variable);
  const values = sorted.map(k => k.kontribusi);
  const colors = values.map(v => v >= 0 ? '#F08C1C' : '#1FA454');
  new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels: labels,
      datasets: [{
        label: datasetLabel,
        data: values,
        backgroundColor: colors,
        borderRadius: 4,
        barThickness: 18
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => `${tooltipPrefix}: ${formatKontribusi(ctx.raw)}`
          }
        }
      },
      scales: {
        x: {
          title: { display: true, text: axisLabel, font: { size: 11 } },
          ticks: { font: { size: 11 } },
          grid: { color: '#eef1f4' }
        },
        y: {
          ticks: { font: { size: 11 } },
          grid: { display: false }
        }
      }
    }
  });
}

/*
 * MENAMPILKAN/MENYEMBUNYIKAN FAKTOR RISIKO TAMBAHAN
 * Alur   : Dipanggil saat tombol "Lihat X Faktor Lainnya" diklik.
 * Output :
 *   1. Baris faktor risiko tambahan tampil atau tersembunyi.
 *   2. Label tombol berganti antara "Lihat X Faktor Lainnya" dan "Sembunyikan Faktor Lainnya".
 */
function toggleFaktorExtra(elementId, btn) {
  const el = document.getElementById(elementId);
  if (!el) return;
  const willShow = el.classList.contains('d-none');
  el.classList.toggle('d-none');
  const count = btn.getAttribute('data-count');
  btn.innerHTML = willShow
    ? '<i class="bi bi-chevron-up me-1"></i>Sembunyikan Faktor Lainnya'
    : `<i class="bi bi-chevron-down me-1"></i>Lihat ${count} Faktor Lainnya`;
}

// ==========================================
// SECTION: Risk Factor Data
// ==========================================
/*
 * MEMUAT DAN MENAMPILKAN FAKTOR RISIKO STUNTING SATU PANE
 * Alur   :
 *   1. Membaca hasil analisis yang sudah tersimpan sebagai snapshot pada data pengisian.
 *   2. Memisahkan faktor risiko berdasarkan arah pengaruh.
 *   3. Merender kartu perbandingan, skor prediksi, grafik, dan daftar kartu faktor risikonya.
 * Output :
 *   1. Seluruh bagian faktor risiko tampil pada pane yang sesuai.
 *   2. Pesan peringatan tampil kalau hasil analisis belum tersedia.
 */
function loadFaktorRisikoForPane(idPengisian, contentId, pengisianData) {
  const data = pengisianData && pengisianData.analysis;
  if (!data) {
    const element = document.getElementById(contentId);
    if (element) {
      element.innerHTML = `
        <div class="alert alert-warning rounded-4 border-0" role="alert">
          Hasil analisis belum tersedia untuk pengisian ini.
        </div>`;
    }
    return;
  }
  const semuaKontribusi = data.kontribusi_risiko || [];
  const { influentialAll, nonInfluentialAll, influential, nonInfluential, influentialExtra, nonInfluentialExtra } = splitFaktorRisiko(semuaKontribusi);
  renderPerbandingan(idPengisian, `perbandingan-content-${idPengisian}`, data.perbandingan, data.prediksi_keseluruhan);
  renderPrediksiY(idPengisian, `prediksi-y-content-${idPengisian}`, data.prediksi_keseluruhan);
  if (printCache[idPengisian]) {
    const mapFaktor = (isNaik) => k => {
      const exp = explanations[k.variable];
      return {
        nama: (exp && exp.keterangan) || k.label || k.variable,
        nilai: k.kontribusi,
        desc: exp ? (isNaik ? exp.meningkatkan : exp.menurunkan) : ''
      };
    };
    printCache[idPengisian].faktorNaik = influentialAll.map(mapFaktor(true));
    printCache[idPengisian].faktorTurun = nonInfluentialAll.map(mapFaktor(false));
  }
  let content = `
    <div class="d-flex align-items-center justify-content-center mb-3">
      <h4 class="mb-0 u-ff-Mont-HeavyDEMO-var-headi" style="color: #2d465e; font-weight: 700;">Faktor Risiko Stunting</h4>
    </div>
    <p class="text-center mb-3" style="color:#5a6674;font-size:0.85rem;">
      Nilai <strong style="color:#F08C1C;">positif (+)</strong> berarti faktor tersebut <strong>meningkatkan</strong> risiko stunting,
      sedangkan nilai <strong style="color:#1FA454;">negatif (-)</strong> berarti faktor tersebut <strong>menurunkan</strong> risiko stunting.
    </p>
    <div class="rounded-4 p-3 p-md-4" style="background:#ffffff;border:1px solid #E7EBEF;">
      <div style="position:relative;height:360px;">
        <canvas id="faktor-chart-${idPengisian}"></canvas>
      </div>
    </div>
    `;
  content += buildFaktorDirectionHTML(
    influential, influentialExtra, 'naik', `faktor-extra-naik-${idPengisian}`, 'Kontribusi',
    'Faktor yang Meningkatkan Risiko Terbesar terhadap Kondisi Stunting',
    'Tidak ditemukan faktor yang meningkatkan risiko stunting pada hasil ini.'
  );
  content += buildFaktorDirectionHTML(
    nonInfluential, nonInfluentialExtra, 'turun', `faktor-extra-turun-${idPengisian}`, 'Kontribusi',
    'Faktor yang Menurunkan Risiko Terbesar terhadap Kondisi Stunting',
    'Tidak ditemukan faktor yang menurunkan risiko stunting pada hasil ini.'
  );
  const element = document.getElementById(contentId);
  if (element) {
    element.innerHTML = content;
    renderFaktorRisikoChart(`faktor-chart-${idPengisian}`, semuaKontribusi);
  } else {
    console.error("Element not found for contentId:", contentId);
  }
}

// ==========================================
// SECTION: Perbandingan Status Gizi & Risiko
// ==========================================
/*
 * MERENDER KARTU PERBANDINGAN STATUS PERTUMBUHAN & RISIKO
 * Alur   :
 *   1. Menerima data perbandingan antara status pertumbuhan (standar WHO) dengan kategori risiko stunting hasil kuesioner.
 *   2. Menentukan gaya tampilan sesuai tingkat kesesuaiannya.
 * Output :
 *   1. Kartu perbandingan status pertumbuhan & risiko tampil.
 *   2. Datanya disimpan ke cache untuk keperluan cetak PDF.
 */
function renderPerbandingan(idPengisian, contentId, perbandingan, prediksiKeseluruhan) {
  const element = document.getElementById(contentId);
  if (!element) return;
  if (!perbandingan || !prediksiKeseluruhan) {
    element.innerHTML = '';
    return;
  }
  const style = PERBANDINGAN_LEVEL_STYLE[perbandingan.level] || PERBANDINGAN_LEVEL_STYLE.perhatian;
  const warnaRisiko = prediksiKeseluruhan.warna || { accent: style.color, bg: style.bg };
  const warnaStunting = STATUS_STUNTING_WARNA[perbandingan.status_pertumbuhan] || style.color;
  const statCard = (icon, label, value, color) => `
    <div class="flex-fill d-flex align-items-center gap-2 rounded-3 px-3 py-2" style="background:#ffffff;border:1px solid ${color}40;min-width:0;">
      <div class="d-flex align-items-center justify-content-center flex-shrink-0" style="width:34px;height:34px;border-radius:10px;background:${color}1a;">
        <i class="bi ${icon}" style="color:${color};font-size:1rem;"></i>
      </div>
      <div style="min-width:0;">
        <div style="font-size:0.64rem;font-weight:700;color:#8C97A3;text-transform:uppercase;letter-spacing:0.4px;">${label}</div>
        <div style="font-size:0.9rem;font-weight:800;color:${color};line-height:1.3;">${value}</div>
      </div>
    </div>`;
  const html = `
    <div class="rounded-4 p-3 p-md-4 h-100 d-flex flex-column justify-content-center position-relative overflow-hidden" style="background:#ffffff;border:1px solid ${style.color}30;box-shadow:0 6px 20px rgba(45,70,94,0.06);">
      <div class="position-relative">
        <div class="d-flex align-items-center gap-2 mb-3">
          <i class="bi ${style.icon} flex-shrink-0" style="color:${style.color};font-size:1.2rem;line-height:1;"></i>
          <div class="flex-grow-1" style="min-width:0;">
            <div class="d-flex align-items-center flex-wrap gap-2">
              <h3 class="mb-0 flex-grow-1" style="color:#2d465e;font-weight:800;font-size:1.2rem;min-width:0;">${perbandingan.label}</h3>
            </div>
          </div>
        </div>
        <div class="d-flex flex-column flex-sm-row gap-2 mb-3">
          ${statCard('bi-rulers', 'Status Pertumbuhan', perbandingan.status_pertumbuhan, warnaStunting)}
          ${statCard('bi-graph-up-arrow', 'Kategori Risiko Stunting', perbandingan.kategori_risiko, warnaRisiko.accent)}
        </div>
        <p class="mb-0" style="color:#465a6b;font-size:0.88rem;line-height:1.65;text-align:justify;">${perbandingan.keterangan}</p>
      </div>
    </div>`;
  element.innerHTML = html;
  if (printCache[idPengisian]) {
    printCache[idPengisian].perbandingan = { ...perbandingan, warnaRisiko, warnaStunting, style };
  }
}
