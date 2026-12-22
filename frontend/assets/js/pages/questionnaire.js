// ==========================================
// SECTION: Global State & Constants
// ==========================================
const MAX_BALITA_PER_PENGISIAN = 4;
const TB_BALITA_MIN = 40;
const TB_BALITA_MAX = 130;
const BB_BALITA_MIN = 1;
const BB_BALITA_MAX = 40;
const GENERAL_VARIABLES = ['X1', 'X2', 'X3', 'X4', 'X6', 'X7', 'X8', 'X9'];
const REPEATED_VARIABLES = ['X5', 'X10'];
let existingParentData = null;
let verifiedParentEmail = null;
let balitaCount = 1;
let kuesionerData = [];
let skalaData = [];
let balitaData = [];
let savedAnswers = {};

// Daftar ID section & pemetaan section yang ditampilkan pada tiap langkah kuesioner
const SECTION_IDS = ['pendahuluan', 'petunjuk-pengisian', 'orang-tua', 'balita', 'kuesioner', 'selesai'];

const STEP_SECTIONS = {
  0: ['pendahuluan', 'petunjuk-pengisian'],
  1: ['orang-tua'],
  2: ['balita'],
  3: ['kuesioner'],
  4: ['selesai']
};

const tbHistoryCache = new Map();

let restoreModalState = {
  entryEl: null,
  existingBalitaId: null,
  payload: null,
};

let restoreModalInstance = null;
let lastOpenedBalitaDateInput = null;

// Singkatan skala jawaban untuk tampilan mobile
const SKALA_ABBR = {
  'Sangat Tidak Setuju': 'STS',
  'Tidak Setuju': 'TS',
  'Netral': 'N',
  'Setuju': 'S',
  'Sangat Setuju': 'SS'
};

// ==========================================
// SECTION: General Utilities
// ==========================================
/*
 * MENGIRIM REQUEST JSON KE SERVER
 * Alur   :
 *   1. Menerima URL, metode, payload, dan konteks error.
 *   2. Mengirim data dalam format JSON.
 *   3. Memeriksa respons dari server.
 * Output : Data JSON hasil respons atau error jika request gagal.
 */
async function submitJSON(url, method, payload, errorContext) {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(`Failed to ${errorContext}: ${errorData.error || response.statusText}`);
  }
  return response.json();
}

/*
 * MENGUBAH FORMAT TANGGAL
 * Alur   :
 *   1. Menerima teks tanggal.
 *   2. Mengubahnya menjadi objek tanggal melalui fungsi parsing.
 *   3. Menyusunnya kembali dalam format YYYY-MM-DD jika tanggal dinyatakan valid.
 * Output : Tanggal dalam format YYYY-MM-DD atau nilai awal jika tidak valid.
 */
function convertDateFormat(dateString) {
  if (!dateString) return dateString;
  const parsed = parseDate(dateString);
  if (!parsed || isNaN(parsed)) return dateString;
  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/*
 * MENGHITUNG USIA BALITA DALAM BULAN
 * Alur   :
 *   1. Menghitung selisih tahun dan bulan antara tanggal lahir dengan tanggal acuan.
 *   2. Mengurangi satu bulan jika tanggal hari belum tercapai.
 * Output : Usia balita dalam jumlah bulan.
 */
function calculateAgeInMonths(birthDateString, atDateString) {
  const birthDate = new Date(birthDateString);
  const atDate = atDateString ? new Date(atDateString) : new Date();
  let months = (atDate.getFullYear() - birthDate.getFullYear()) * 12 + (atDate.getMonth() - birthDate.getMonth());
  if (atDate.getDate() < birthDate.getDate()) months--;
  return Math.max(0, months);
}

/*
 * MENGHITUNG USIA BALITA
 * Alur   :
 *   1. Menghitung usia dalam bulan menggunakan tanggal lahir.
 *   2. Mengubahnya menjadi jumlah tahun dengan pembulatan ke bawah.
 * Output : Usia balita dalam satuan tahun.
 */
function calculateAge(birthDateString) {
  return Math.floor(calculateAgeInMonths(birthDateString) / 12);
}

/*
 * MEMFORMAT USIA DALAM BULAN
 * Alur   :
 *   1. Menerima jumlah bulan.
 *   2. Menghitung jumlah tahun dan sisa bulan.
 *   3. Menyusunnya menjadi teks usia yang mudah dibaca.
 * Output : Teks usia dalam format tahun dan bulan atau jumlah bulan.
 */
function formatUsiaBulan(totalMonths) {
  const months = Number(totalMonths) || 0;
  const years = Math.floor(months / 12);
  const remainingMonths = months % 12;
  return years > 0 ? `${years} tahun ${remainingMonths} bulan` : `${months} bulan`;
}

/*
 * MENORMALISASI IDENTITAS BALITA
 * Alur   :
 *   1. Membersihkan nama dari spasi berlebih.
 *   2. Mengubahnya menjadi huruf kecil.
 *   3. Menggabungkannya dengan tanggal lahir sebagai kunci.
 * Output : Kunci identitas yang konsisten untuk pemeriksaan duplikasi balita.
 */
function normalizeKey(nama, tanggalLahir) {
  const n = (nama || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const t = (tanggalLahir || '').trim();
  return `${n}|${t}`;
}

// ==========================================
// SECTION: Progress & Section Navigation
// ==========================================
/*
 * MEMPERBARUI PROGRESS BAR KUESIONER
 * Alur   :
 *   1. Menerima nomor langkah aktif.
 *   2. Menandai indikator progress sampai langkah tersebut sebagai aktif.
 *   3. Menyesuaikan lebar progress bar berdasarkan jumlah langkah yang telah aktif.
 * Output : Indikator progress dan lebar progress bar diperbarui sesuai langkah kuesioner yang sedang ditampilkan.
 */
function updateProgressbar(step) {
  const progressSteps = document.querySelectorAll('.progress-step');
  const progress = document.getElementById('progress');
  progressSteps.forEach((progressStep, idx) => {
    progressStep.classList.toggle('progress-step-active', idx <= step);
  });
  const progressActive = document.querySelectorAll('.progress-step-active');
  progress.style.width = ((progressActive.length - 1) / (progressSteps.length - 1)) * 100 + '%';
}

/*
 * MENAMPILKAN SECTION SESUAI LANGKAH KUESIONER
 * Alur   :
 *   1. Menerima nomor langkah.
 *   2. Menyembunyikan seluruh section.
 *   3. Menampilkan section yang sesuai dengan pemetaan langkah.
 *   4. Memperbarui progress bar sebelum halaman digulir ke bagian atas.
 * Output : Hanya section untuk langkah yang dipilih ditampilkan dan posisi halaman diarahkan ke bagian atas.
 */
function showSection(step) {
  SECTION_IDS.forEach(id => document.getElementById(id).style.display = 'none');
  (STEP_SECTIONS[step] || []).forEach(id => document.getElementById(id).style.display = 'block');
  updateProgressbar(step);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/*
 * MERESET PENGISIAN KE SECTION ORANG TUA
 * Alur   :
 *   1. Menghapus sesi orang tua dan balita.
 *   2. Mengosongkan form kuesioner.
 *   3. Membuat kembali satu form balita.
 *   4. Menonaktifkan tombol lanjut kuesioner.
 * Output : Proses pengisian kembali ke tahap data orang tua dalam kondisi awal.
 */
function resetToOrangTuaSection() {
  existingParentData = null;
  verifiedParentEmail = null;
  const emailInputEl = document.getElementById('emailInput');
  if (emailInputEl) {
    emailInputEl.disabled = false;
    emailInputEl.value = '';
  }
  const tanggalLahirEl = document.querySelector('input[name="tanggal_lahir"]');
  if (tanggalLahirEl) {
    tanggalLahirEl.disabled = false;
    tanggalLahirEl.value = '';
  }
  const gondokChecked = document.querySelector('input[name="riwayat_gondok"]:checked');
  if (gondokChecked) gondokChecked.checked = false;
  checkFormValidity();
  document.getElementById('balitaContainer').innerHTML = '';
  balitaCount = 0;
  addNewBalitaEntry();
  updateAddButtonVisibility();
  syncRemoveButtons();
  checkBalitaFormValidity();
  savedAnswers = {};
  balitaData = [];
  const generalQuestionsEl = document.getElementById('generalQuestions');
  const balitaTabsEl = document.getElementById('balitaTabs');
  const balitaTabContentEl = document.getElementById('balitaTabContent');
  if (generalQuestionsEl) generalQuestionsEl.innerHTML = '';
  if (balitaTabsEl) balitaTabsEl.innerHTML = '';
  if (balitaTabContentEl) balitaTabContentEl.innerHTML = '';
  const nextBtnKuesionerEl = document.getElementById('nextBtnKuesioner');
  if (nextBtnKuesionerEl) nextBtnKuesionerEl.disabled = true;
  if (lanjutkanBalitaBtn) lanjutkanBalitaBtn.disabled = true;
}

/*
 * NAVIGASI MELALUI INDIKATOR PROGRESS
 * Alur   :
 *   1. Pengguna memilih indikator progress yang sudah aktif.
 *   2. Sistem mengecek langkah aktif.
 *   3. Menampilkan section yang dipilih.
 * Output : Section kuesioner berpindah sesuai indikator progress yang dipilih.
 */
document.querySelectorAll('.progress-step').forEach((step, index) => {
  step.addEventListener('click', () => {
    if (!step.classList.contains('progress-step-active')) return;
    const currentActiveSteps = document.querySelectorAll('.progress-step-active').length - 1;
    if (index === 1 && currentActiveSteps > 1) {
      resetToOrangTuaSection();
    }
    showSection(index);
  });
});

/*
 * KONFIRMASI SAAT MENINGGALKAN HALAMAN KUESIONER
 * Alur   : Setiap link navigasi internal diberi pemeriksaan sebelum halaman ditinggalkan.
 * Output : Dialog konfirmasi ditampilkan dan navigasi dibatalkan jika pengguna memilih untuk tetap berada di halaman.
 */
document.querySelectorAll('a[href^="/"]').forEach(link => {
  link.addEventListener('click', function (e) {
    if (!confirm('Apakah Anda ingin meninggalkan halaman ini? Pengisian tidak akan disimpan.')) {
      e.preventDefault();
    }
  });
});

// ==========================================
// SECTION: Introduction
// ==========================================
/*
 * MENGAMBIL TOMBOL LANJUT PENDAHULUAN
 * Alur   : Mengambil elemen tombol lanjut dari section pendahuluan.
 * Output : Elemen tombol tersedia untuk proses persetujuan dan navigasi.
 */
const proceedBtn = document.getElementById('proceedBtn');

/*
 * MEMVALIDASI PERSETUJUAN PENGGUNA
 * Alur   : Perubahan checkbox persetujuan diperiksa setiap kali pengguna mencentang atau menghapus centang.
 * Output : Tombol lanjut diaktifkan hanya ketika persetujuan telah diberikan.
 */
document.getElementById('agreementCheckbox').addEventListener('change', function () {
  proceedBtn.disabled = !this.checked;
});

/*
 * LANJUT DARI PENDAHULUAN KE DATA ORANG TUA
 * Alur   : Pengguna menekan tombol lanjut setelah memberikan persetujuan.
 * Output : Section data orang tua ditampilkan.
 */
proceedBtn.addEventListener('click', function () {
  showSection(1);
});

// ==========================================
// SECTION: Parent Information
// ==========================================
/*
 * MENGAMBIL ELEMEN FORM ORANG TUA
 * Alur   : Mengambil form, tombol lanjut, dan field email yang digunakan selama proses validasi data orang tua.
 * Output : Elemen form dapat digunakan oleh proses validasi dan navigasi.
 */
const orangTuaForm = document.getElementById('orangTuaForm');

const lanjutkanBtn = document.getElementById('lanjutkanBtn');
const emailField = document.getElementById('emailInput');

/*
 * MEMVALIDASI FORM ORANG TUA
 * Alur   :
 *   1. Memeriksa kelengkapan seluruh field wajib.
 *   2. Memeriksa pilihan riwayat gondok.
 *   3. Memeriksa kesesuaian format email pada form orang tua.
 * Output :
 *   1. Tombol "Lanjutkan" diaktifkan jika seluruh data valid.
 *   2. Tombol "Lanjutkan" dinonaktifkan jika masih terdapat data yang belum sesuai.
 */
function checkFormValidity() {
  const requiredFilled = [...orangTuaForm.querySelectorAll('input[required], select[required]')]
    .every(field => field.value.trim());
  const gondokChecked = [...orangTuaForm.querySelectorAll('input[name="riwayat_gondok"]')]
    .some(radio => radio.checked);
  const emailValid = !emailField.value || emailField.checkValidity();
  lanjutkanBtn.disabled = !(requiredFilled && gondokChecked && emailValid);
}

/*
 * MENJALANKAN VALIDASI FORM ORANG TUA OTOMATIS
 * Alur   : Perubahan input dan pilihan pada form memicu fungsi validasi.
 * Output : Status tombol lanjut selalu menyesuaikan kondisi data terbaru.
 */
['input', 'change'].forEach(evt => orangTuaForm.addEventListener(evt, checkFormValidity));

/*
 * MEMERIKSA FORMAT EMAIL SAAT DIISI
 * Alur   : Setiap perubahan pada field email diperiksa menggunakan validasi bawaan browser.
 * Output : Pesan validasi ditampilkan jika format email tidak sesuai.
 */
emailField.addEventListener('input', function () {
  if (this.value && !this.checkValidity()) {
    this.reportValidity();
  }
});

// Menjalankan validasi awal saat halaman dimuat
checkFormValidity();

/*
 * MENGAMBIL DATA ORANG TUA
 * Alur   : Mengambil nilai nama, tanggal lahir, pekerjaan, alamat, pendidikan, email, dan riwayat gondok dari elemen form orang tua.
 * Output : Objek berisi seluruh data orang tua yang akan digunakan dalam proses penyimpanan atau pembaruan data.
 */
function getOrangTuaData() {
  return {
    nama_orang_tua: document.querySelector('input[name="nama_responden"]').value || null,
    tanggal_lahir: convertDateFormat(document.querySelector('input[name="tanggal_lahir"]').value),
    pekerjaan: document.querySelector('select[name="pekerjaan"]').value,
    alamat: document.querySelector('input[name="alamat"]').value,
    pendidikan: document.querySelector('select[name="pendidikan"]').value,
    email: document.querySelector('input[name="email"]').value,
    riwayat_gondok: document.querySelector('input[name="riwayat_gondok"]:checked').value
  };
}

/*
 * MENGAMBIL EMAIL ORANG TUA SAAT INI
 * Alur   : Mengambil nilai email yang sedang diisi pada field email.
 * Output : Teks email saat ini setelah dibersihkan dari spasi berlebih.
 */
function getCurrentParentEmail() {
  return emailField.value.trim();
}

/*
 * MENGAMBIL EMAIL ORANG TUA YANG DIHARAPKAN
 * Alur   :
 *   1. Memeriksa apakah terdapat data orang tua yang sudah terdaftar.
 *   2. Jika tidak ada, email yang sedang diisi pada form digunakan.
 * Output :
 *   1. Email orang tua yang terdaftar.
 *   2. Email yang sedang diisi jika belum ada data yang terdaftar.
 */
function getExpectedParentEmail() {
  return existingParentData?.parent?.email || getCurrentParentEmail();
}

/*
 * KEMBALI DARI DATA ORANG TUA KE PENDAHULUAN
 * Alur   :
 *   1. Pengguna menekan tombol kembali.
 *   2. Data sesi balita dan kuesioner yang sedang diproses direset.
 * Output : Section kembali ke pendahuluan dengan data pengisian direset.
 */
document.getElementById('kembaliBtnOrangTua').addEventListener('click', function () {
  existingParentData = null;
  balitaCount = 1;
  verifiedParentEmail = null;
  document.getElementById('balitaContainer').innerHTML = `
    <div class="balita-entry mb-3 p-3 border rounded" style="position: relative;">
      <h5 style="font-family: 'Mont-HeavyDEMO', var(--heading-font);">Balita 1</h5>
      <hr>
      <div class="row gy-3">
        <div class="col-md-6">
          <input type="text" name="balita_nama[]" class="form-control" placeholder="Nama Lengkap Balita" required>
        </div>
        <div class="col-md-6">
          <div class="input-group">
            <input type="text" name="balita_tanggal_lahir[]" class="form-control date-input" placeholder="Tanggal Lahir" required readonly>
            <span class="input-group-text" style="cursor: pointer;">
              <i class="bi bi-calendar"></i>
            </span>
          </div>
        </div>
        <div class="col-md-3">
          <input type="number" step="0.1" min="40" max="130" name="balita_tinggi_badan[]" class="form-control" placeholder="Tinggi Badan (cm)" required>
        </div>
        <div class="col-md-3">
          <input type="number" step="0.1" min="1" max="40" name="balita_berat_badan[]" class="form-control" placeholder="Berat Badan (kg)" required>
        </div>
        <div class="col-md-6">
          <div class="d-flex align-items-center">
            <label class="me-3">Jenis Kelamin:</label>
            <div class="d-flex align-items-center">
              <div class="me-3">
                <input type="radio" id="jk_laki_0" name="balita_jenis_kelamin[0]" value="Laki-laki" required>
                <label for="jk_laki_0" class="ms-1">Laki-laki</label>
              </div>
              <div>
                <input type="radio" id="jk_perempuan_0" name="balita_jenis_kelamin[0]" value="Perempuan" required>
                <label for="jk_perempuan_0" class="ms-1">Perempuan</label>
              </div>
            </div>
          </div>
          <small class="text-muted">* Pilih jenis kelamin balita.</small>
        </div>
      </div>
    </div>
  `;
  syncRemoveButtons();
  emailField.disabled = false;
  emailField.value = '';
  const tanggalInput = document.querySelector('input[name="tanggal_lahir"]');
  if (tanggalInput) {
    tanggalInput.disabled = false;
    tanggalInput.value = '';
  }
  checkFormValidity();
  emailField.focus();
  showSection(0);
});

/*
 * LANJUT DARI DATA ORANG TUA KE DATA BALITA
 * Alur   :
 *   1. Pengguna menekan tombol "Lanjutkan" setelah mengisi data orang tua.
 *   2. Jika email yang sama sudah pernah diverifikasi pada sesi ini, sistem langsung menampilkan section balita.
 *   3. Jika belum, sistem memeriksa ke server apakah email tersebut sudah terdaftar.
 *   4. Bila sudah, modal konfirmasi identitas ditampilkan agar pengguna memverifikasi datanya sebelum melanjutkan.
 * Output :
 *   1. Jika email baru atau belum pernah diverifikasi dan tidak ditemukan di server, section balita langsung ditampilkan.
 *   2. Jika email sudah terdaftar di server, modal "emailExistsModal" ditampilkan untuk konfirmasi identitas.
 *   3. Jika terjadi kesalahan saat memeriksa ke server, kesalahan dicatat di console dan pengguna tetap diarahkan ke section balita seperti pengguna baru.
 */
lanjutkanBtn.addEventListener('click', async function () {
  if (lanjutkanBtn.disabled) return;
  const email = emailField.value.trim();
  if (existingParentData && verifiedParentEmail === email) {
    showBalitaSection();
    return;
  }
  if (email && emailField.checkValidity()) {
    try {
      const response = await fetch(`/questionnaire/identitas_orang_tua/check_email/${encodeURIComponent(email)}`);
      const data = await response.json();
      if (data.exists) {
        existingParentData = data;
        populateEmailExistsModal(data);
        new bootstrap.Modal(document.getElementById('emailExistsModal'), { backdrop: 'static', keyboard: false }).show();
        return;
      }
    } catch (error) {
      console.error('Error checking email:', error);
    }
  }
  showBalitaSection();
  if (existingParentData) {
    populateBalitaSection(existingParentData);
  }
});

/*
 * MERESET DATA ORANG TUA DAN BALITA
 * Alur   :
 *   1. Mengosongkan seluruh data orang tua (nama, email, tanggal lahir, pekerjaan, alamat, pendidikan, dan riwayat gondok).
 *   2. Mengaktifkan kembali field yang sebelumnya dinonaktifkan.
 * Output : Form kembali ke kondisi awal dan dapat diisi dengan data baru.
 */
function resetOrangTuaBalitaInputs() {
  existingParentData = null;
  const balitaEntries = document.querySelectorAll('#balitaContainer .balita-entry');
  balitaCount = balitaEntries.length > 0 ? balitaEntries.length : 1;
  emailField.disabled = false;
  emailField.value = '';
  const tanggalInput = document.querySelector('input[name="tanggal_lahir"]');
  if (tanggalInput) {
    tanggalInput.disabled = false;
    tanggalInput.value = '';
  }
  const gondokChecked = document.querySelector('input[name="riwayat_gondok"]:checked');
  if (gondokChecked) gondokChecked.checked = false;
  ['input[name="nama_responden"]', 'select[name="pekerjaan"]', 'input[name="alamat"]', 'select[name="pendidikan"]'].forEach(selector => {
    const fieldEl = document.querySelector(selector);
    if (fieldEl) fieldEl.value = '';
  });
  document.querySelectorAll('#balitaContainer input').forEach(inp => {
    if (inp.name && (inp.name.includes('balita_nama') || inp.name.includes('balita_tanggal_lahir') || inp.name.includes('balita_jenis_kelamin') || inp.name.includes('balita_tinggi_badan') || inp.name.includes('balita_berat_badan'))) {
      inp.disabled = false;
    }
  });
  checkBalitaFormValidity();
  updateAddButtonVisibility();
  syncRemoveButtons();
}

/*
 * MENGISI FORM ORANG TUA DENGAN DATA TERSIMPAN
 * Alur   :
 *   1. Menerima data orang tua yang telah terdaftar.
 *   2. Mengisikan tanggal lahir, email, dan riwayat gondok ke form.
 *   3. Menonaktifkan field identitas yang telah diverifikasi.
 * Output : Form orang tua terisi dengan data tersimpan dan siap digunakan.
 */
function prefillOrangTuaForm(parent) {
  const tanggalLahirInput = document.querySelector('input[name="tanggal_lahir"]');
  tanggalLahirInput.value = formatTanggalIndo(parent.tanggal_lahir);
  tanggalLahirInput.disabled = true;
  const emailInput = document.querySelector('input[name="email"]');
  emailInput.value = parent.email;
  emailInput.disabled = true;
  const gondokRadio = document.querySelector(`input[name="riwayat_gondok"][value="${parent.riwayat_gondok}"]`);
  if (gondokRadio && !document.querySelector('input[name="riwayat_gondok"]:checked')) {
    gondokRadio.checked = true;
  }
}

/*
 * MERESET SESI EMAIL DAN DATA BALITA
 * Alur   :
 *   1. Menjalankan reset data orang tua dan balita.
 *   2. Menghapus email yang telah diverifikasi.
 *   3. Mengembalikan tampilan ke section orang tua.
 *   4. Memperbarui progress bar.
 * Output : Sesi verifikasi dibatalkan dan pengguna kembali ke tahap orang tua.
 */
function resetEmailSessionAndBalita() {
  resetOrangTuaBalitaInputs();
  verifiedParentEmail = null;
  if (lanjutkanBtn) lanjutkanBtn.disabled = true;
  document.getElementById('balita').style.display = 'none';
  document.getElementById('orang-tua').style.display = 'block';
  updateProgressbar(1);
}

// ==========================================
// SECTION: Email & Birth Date Validation
// ==========================================
/*
 * MENAMPILKAN DATA EMAIL YANG SUDAH TERDAFTAR
 * Alur   :
 *   1. Menerima data orang tua dan balita dari server.
 *   2. Menyusun informasi identitas orang tua dan daftar balita ke dalam odal.
 * Output : Modal berisi informasi akun dan balita yang terkait dengan email yang telah terdaftar.
 */
function populateEmailExistsModal(data) {
  const parentInfo = document.getElementById('parentInfo');
  const childrenInfo = document.getElementById('childrenInfo');
  parentInfo.innerHTML = `
    <div class="verif-note">
      <i class="bi bi-info-circle-fill"></i>
      <span>Email yang Anda masukkan sudah terdaftar. Periksa kembali data di bawah ini.</span>
    </div>
    <div class="verif-section">
      <div class="verif-section-title"><i class="bi bi-person-fill"></i>Data Orang Tua</div>
      <div class="verif-info-grid">
        <div class="verif-info-item">
          <span class="verif-info-label">Nama</span>
          <span class="verif-info-value">${escapeHtml(data.parent?.nama_orang_tua) || 'Tidak ada'}</span>
        </div>
        <div class="verif-info-item">
          <span class="verif-info-label">Email</span>
          <span class="verif-info-value">${escapeHtml(data.parent?.email) || 'Tidak ada'}</span>
        </div>
        <div class="verif-info-item">
          <span class="verif-info-label">Tanggal Lahir</span>
          <span class="verif-info-value">${data.parent?.tanggal_lahir ? formatTanggalIndo(data.parent.tanggal_lahir) : 'Tidak ada'}</span>
        </div>
      </div>
    </div>
  `;
  let childrenHtml = `
    <div class="verif-section">
      <div class="verif-section-title"><i class="bi bi-people-fill"></i>Data Balita Terdaftar</div>
  `;
  if (data.children && data.children.length > 0) {
    childrenHtml += '<div class="verif-child-list">';
    data.children.forEach(child => {
      const isBoy = (child.jenis_kelamin || '').toLowerCase().startsWith('l');
      childrenHtml += `
        <div class="verif-child-card">
          <div class="verif-child-avatar ${isBoy ? 'is-boy' : ''}">
            <i class="bi ${isBoy ? 'bi-gender-male' : 'bi-gender-female'}"></i>
          </div>
          <div class="verif-child-body">
            <div class="verif-child-name">${escapeHtml(child.nama_balita)}</div>
            <div class="verif-child-gender">${child.jenis_kelamin}</div>
          </div>
        </div>
      `;
    });
    childrenHtml += '</div>';
  } else {
    childrenHtml += '<p class="verif-empty-state">Tidak ada balita terdaftar.</p>';
  }
  childrenHtml += '</div>';
  childrenInfo.innerHTML = childrenHtml;
}

/*
 * KONFIRMASI IDENTITAS ORANG TUA TERDAFTAR
 * Alur   :
 *   1. Pengguna menyatakan bahwa email yang ditemukan merupakan miliknya.
 *   2. Sistem menyiapkan proses verifikasi tanggal lahir balita.
 * Output : Modal verifikasi tanggal lahir balita ditampilkan.
 */
document.getElementById('yaItuSayaBtn').addEventListener('click', function () {
  const emailModalEl = document.getElementById('emailExistsModal');
  const emailModal = emailModalEl ? bootstrap.Modal.getInstance(emailModalEl) : null;
  if (emailModal) emailModal.hide();
  balitaCount = 1;
  populateBirthDateModal(existingParentData?.children || []);
  const restoreEl = document.getElementById('restoreBalitaModal');
  if (restoreEl) {
    const restoreInstance = bootstrap.Modal.getInstance(restoreEl);
    if (restoreInstance) restoreInstance.hide();
  }
  const birthModalEl = document.getElementById('birthDateModal');
  if (birthModalEl) {
    bootstrap.Modal.getOrCreateInstance(birthModalEl, {
      backdrop: 'static',
      keyboard: false
    }).show();
  }
});

/*
 * MENOLAK IDENTITAS ORANG TUA YANG DITEMUKAN
 * Alur   : Pengguna memilih bahwa data email yang ditemukan bukan miliknya.
 * Output : Data sesi verifikasi dikembalikan agar pengguna dapat memasukkan identitas yang sesuai.
 */
document.getElementById('bukanSayaBtn').addEventListener('click', function () {
  alert('Silahkan ubah email karena sudah digunakan oleh orang lain.');
  resetOrangTuaBalitaInputs();
  checkFormValidity();
  const emailModalEl = document.getElementById('emailExistsModal');
  const emailModal = emailModalEl ? bootstrap.Modal.getInstance(emailModalEl) : null;
  if (emailModal) emailModal.hide();
  emailField.focus();
});

/*
 * MENAMPILKAN FORM VERIFIKASI TANGGAL LAHIR BALITA
 * Alur   :
 *   1. Menerima daftar balita yang terdaftar.
 *   2. Membangun elemen input tanggal lahir untuk setiap balita.
 *   3. Memasang datepicker pada input yang telah dibuat.
 * Output : Modal verifikasi menampilkan daftar balita beserta input tanggal
 *          lahir untuk proses pemeriksaan identitas.
 */
function populateBirthDateModal(children) {
  const inputsDiv = document.getElementById('birthDateInputs');
  let birthDateHtml = '';
  if (children.length > 0) {
    birthDateHtml = `
      <div class="verif-note">
        <i class="bi bi-info-circle-fill"></i>
        <span>Masukkan tanggal lahir balita untuk memverifikasi data.</span>
      </div>
      <div class="verif-child-list">
    `;
    children.forEach((child, index) => {
      const isBoy = (child.jenis_kelamin || '').toLowerCase().startsWith('l');
      birthDateHtml += `
        <div class="verif-child-card">
          <div class="verif-child-avatar ${isBoy ? 'is-boy' : ''}">
            <i class="bi ${isBoy ? 'bi-gender-male' : 'bi-gender-female'}"></i>
          </div>
          <div class="verif-child-body">
            <div class="verif-child-name">${escapeHtml(child.nama_balita)}</div>
            <div class="verif-child-gender">${child.jenis_kelamin}</div>
          </div>
          <div class="verif-child-date">
            <div class="input-group">
              <input type="text" class="form-control date-input" id="birthDate_${index}" data-expected="${child.tanggal_lahir}" placeholder="Tanggal Lahir" required readonly>
              <span class="input-group-text" style="cursor: pointer;">
                <i class="bi bi-calendar"></i>
              </span>
            </div>
          </div>
        </div>
      `;
    });
    birthDateHtml += '</div>';
  } else {
    birthDateHtml = '<p class="verif-empty-state">Tidak ada balita terdaftar.</p>';
  }
  inputsDiv.innerHTML = birthDateHtml;
  setTimeout(() => {
    document.querySelectorAll('#birthDateInputs .date-input').forEach(input => {
      input.addEventListener("click", () => window.customDatepicker.showDatepicker(input));
    });
    document.querySelectorAll('#birthDateInputs .input-group-text').forEach(span => {
      span.addEventListener("click", () => {
        const input = span.closest('.input-group').querySelector('.date-input');
        window.customDatepicker.showDatepicker(input);
      });
    });
  }, 100);
}

/*
 * MEMVERIFIKASI TANGGAL LAHIR BALITA
 * Alur   : Tanggal lahir yang dimasukkan pengguna dibandingkan dengan data balita yang telah tersimpan.
 * Output :
 *   1. Verifikasi berhasil jika tanggal lahir sesuai.
 *   2. Pengguna diminta memperbaiki data jika tanggal lahir tidak sesuai.
 */
document.getElementById('verifyBirthDatesBtn').addEventListener('click', function () {
  const inputs = document.querySelectorAll('#birthDateInputs input[type="text"]');
  const allCorrect = [...inputs].every(input => {
    const expectedDate = new Date(input.getAttribute('data-expected'));
    const inputDate = parseDate(input.value);
    return expectedDate && inputDate &&
      expectedDate.getFullYear() === inputDate.getFullYear() &&
      expectedDate.getMonth() === inputDate.getMonth() &&
      expectedDate.getDate() === inputDate.getDate();
  });
  if (!allCorrect) {
    alert('Tanggal lahir tidak sesuai. Silahkan coba lagi.');
    return;
  }
  bootstrap.Modal.getInstance(document.getElementById('birthDateModal')).hide();
  prefillOrangTuaForm(existingParentData.parent);
  verifiedParentEmail = existingParentData?.parent?.email || getCurrentParentEmail();
  showBalitaSection();
  populateBalitaSection(existingParentData);
});

/*
 * MENANGANI INTERAKSI PADA MODAL TANGGAL LAHIR
 * Alur   :
 *   1. Klik pada area modal diperiksa untuk menentukan elemen yang dipilih pengguna.
 *   2. Jika tombol "Batal" dipilih, sesi verifikasi direset dan pesan untuk menggunakan email lain ditampilkan.
 * Output : Interaksi modal diproses sesuai elemen yang diklik.
 */
document.getElementById('birthDateModal').addEventListener('click', function (e) {
  const btn = e.target.closest('button');
  if (!btn) return;
  const isBatalButton = (btn.getAttribute('data-bs-dismiss') === 'modal') &&
    (btn.textContent || '').trim().toLowerCase() === 'batal';
  if (isBatalButton) {
    resetEmailSessionAndBalita();
    alert('Silahkan ubah email karena sudah digunakan oleh orang lain.');
    emailField.focus();
  }
});

/*
 * MENGAJUKAN PERMINTAAN PENGHAPUSAN DATA
 * Alur   :
 *   1. Pengguna menekan tombol hapus data.
 *   2. Sistem mengirimkan permintaan penghapusan berdasarkan email yang digunakan.
 * Output : Permintaan penghapusan diproses dan pengguna diarahkan sesuai hasil.
 */
document.getElementById('hapusDataBtn').addEventListener('click', function () {
  if (!confirm('Penghapusan ini akan menghapus data orang tua, seluruh data balita, serta semua riwayat pengisian yang terkait. Apakah Anda yakin ingin melanjutkan dan mengirimkan permintaan konfirmasi melalui email?')) {
    return;
  }
  const hapusBtn = this;
  const verifyBtn = document.getElementById('verifyBirthDatesBtn');
  const batalBtn = document.querySelector('#birthDateModal button[data-bs-dismiss="modal"]');
  hapusBtn.disabled = true;
  hapusBtn.textContent = 'Memproses...';
  if (verifyBtn) verifyBtn.disabled = true;
  if (batalBtn) batalBtn.disabled = true;
  requestHapusDataEmail()
    .catch(err => {
      console.error(err);
      alert('Gagal mengajukan hapus data. Silahkan coba lagi.');
    })
    .finally(() => {
      hapusBtn.disabled = false;
      hapusBtn.textContent = 'Hapus Data';
      if (verifyBtn) verifyBtn.disabled = false;
    });
});

/*
 * MENGAJUKAN PERMINTAAN PENGHAPUSAN DATA
 * Alur   :
 *   1. Mengambil email yang telah diverifikasi atau email yang sedang digunakan.
 *   2. Mengirim permintaan penghapusan ke server.
 * Output : Pengguna menerima pemberitahuan proses penghapusan dan diarahkan kembali ke halaman utama.
 */
function requestHapusDataEmail() {
  const email = getExpectedParentEmail();
  if (!email) {
    alert('Email orang tua tidak tersedia.');
    return;
  }
  return fetch('/questionnaire/request-delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email })
  })
    .then(r => r.json())
    .then(d => {
      alert(d.message || 'Permintaan penghapusan data telah diproses. Silakan cek email Anda untuk melakukan konfirmasi.');
      window.location.href = '/';
    });
}

// ==========================================
// SECTION: Child Data
// ==========================================
/*
 * MENAMPILKAN SECTION DATA BALITA
 * Alur   :
 *   1. Menyembunyikan section orang tua.
 *   2. Menampilkan section balita.
 *   3. Memperbarui progress bar ke langkah data balita.
 *   4. Menggulir halaman ke bagian atas.
 * Output : Section data balita tampil sebagai langkah aktif berikutnya.
 */
function showBalitaSection() {
  document.getElementById('orang-tua').style.display = 'none';
  document.getElementById('balita').style.display = 'block';
  updateProgressbar(2);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/*
 * MENAMPILKAN DATA BALITA YANG TERDAFTAR
 * Alur   :
 *   1. Menerima data balita dari server.
 *   2. Menghilangkan data identitas ganda.
 *   3. Menyaring balita yang masih berada dalam batas usia.
 *   4. Menampilkan data sesuai batas maksimal pengisian.
 * Output : Section balita terisi dengan balita yang dapat dianalisis.
 */
function populateBalitaSection(data) {
  const container = document.getElementById('balitaContainer');
  container.innerHTML = '';
  balitaCount = 0;
  const uniqueChildrenMap = new Map();
  data.children.forEach(child => {
    const key = child.nama_balita.trim().toLowerCase() + '|' + child.tanggal_lahir;
    if (!uniqueChildrenMap.has(key)) {
      uniqueChildrenMap.set(key, child);
    }
  });
  const uniqueChildren = Array.from(uniqueChildrenMap.values());
  const eligibleChildren = uniqueChildren.filter(child => !isOverFiveYears(child.tanggal_lahir));
  function renderChildren(children) {
    children.forEach(child => {
      balitaCount++;
      container.appendChild(createExistingBalitaEntryElement(child, balitaCount));
    });
  }
  function finalizeAfterRender() {
    checkBalitaFormValidity();
    updateAddButtonVisibility();
    syncRemoveButtons();
  }
  if (eligibleChildren.length > MAX_BALITA_PER_PENGISIAN) {
    openBalitaLimitSelectionModal(eligibleChildren, MAX_BALITA_PER_PENGISIAN, (selectedChildren) => {
      renderChildren(selectedChildren);
      finalizeAfterRender();
    });
    return;
  }
  renderChildren(eligibleChildren);
  if (eligibleChildren.length >= MAX_BALITA_PER_PENGISIAN) {
    showMaxBalitaInfoModal();
  } else {
    addNewBalitaEntry();
  }
  finalizeAfterRender();
}

// Referensi elemen form balita
const balitaForm = document.getElementById('balitaForm');
const lanjutkanBalitaBtn = document.getElementById('lanjutkanBalitaBtn');

// Memvalidasi form balita setiap ada perubahan input
balitaForm.addEventListener('input', checkBalitaFormValidity);
balitaForm.addEventListener('change', checkBalitaFormValidity);

// Menjalankan validasi awal saat halaman dimuat
checkBalitaFormValidity();
syncRemoveButtons();

/*
 * MEMPERBARUI VISIBILITAS TOMBOL TAMBAH BALITA
 * Alur   : Membandingkan jumlah balita saat ini dengan batas maksimal yang diperbolehkan dalam satu pengisian.
 * Output : Tombol tambah disembunyikan saat batas tercapai dan ditampilkan kembali jika jumlah masih di bawah batas.
 */
function updateAddButtonVisibility() {
  const addButton = document.getElementById('addBalitaBtn');
  if (addButton) {
    if (balitaCount >= MAX_BALITA_PER_PENGISIAN) {
      addButton.style.display = 'none';
    } else {
      addButton.style.display = 'inline-block';
    }
  }
}

/*
 * MEMBANGUN FORM BALITA YANG SUDAH TERDAFTAR
 * Alur   :
 *   1. Menerima data balita.
 *   2. Membuat elemen form berisi identitas dan input antropometri.
 *   3. Memasang validasi riwayat tinggi badan.
 * Output : Elemen form balita yang telah terisi identitas dan siap digunakan.
 */
function createExistingBalitaEntryElement(child, displayIndex) {
  const newBalita = document.createElement('div');
  newBalita.className = 'balita-entry mb-3 p-3 border rounded';
  newBalita.style.position = 'relative';
  newBalita.setAttribute('data-existing-balita', 'true');
  newBalita.innerHTML = `
    <h5 style="font-family: 'Mont-HeavyDEMO', var(--heading-font);">Balita ${displayIndex}</h5>
    <hr>
    <div class="row gy-3">
      <div class="col-md-6">
        <input type="text" name="balita_nama[]" class="form-control" placeholder="Nama Lengkap Balita" value="${escapeHtml(child.nama_balita)}" disabled required>
      </div>
      <div class="col-md-6">
        <input type="text" name="balita_tanggal_lahir[]" class="form-control" placeholder="Tanggal Lahir" value="${formatTanggalIndo(child.tanggal_lahir)}" disabled required>
      </div>
      <div class="col-md-3">
        <input type="number" step="0.1" min="40" max="130" name="balita_tinggi_badan[]" class="form-control" placeholder="Tinggi Badan (cm)" required>
      </div>
      <div class="col-md-3">
        <input type="number" step="0.1" min="1" max="40" name="balita_berat_badan[]" class="form-control" placeholder="Berat Badan (kg)" required>
      </div>
      <div class="col-md-6">
        <div class="d-flex align-items-center">
          <label class="me-3">Jenis Kelamin:</label>
          <div class="d-flex align-items-center">
            <div class="me-3">
              <input type="radio" id="jk_laki_${displayIndex - 1}" name="balita_jenis_kelamin[${displayIndex - 1}]" value="Laki-laki" ${child.jenis_kelamin === 'Laki-laki' ? 'checked' : ''} disabled required>
              <label for="jk_laki_${displayIndex - 1}" class="ms-1">Laki-laki</label>
            </div>
            <div>
              <input type="radio" id="jk_perempuan_${displayIndex - 1}" name="balita_jenis_kelamin[${displayIndex - 1}]" value="Perempuan" ${child.jenis_kelamin === 'Perempuan' ? 'checked' : ''} disabled required>
              <label for="jk_perempuan_${displayIndex - 1}" class="ms-1">Perempuan</label>
            </div>
          </div>
        </div>
        <small class="text-muted">* Pilih jenis kelamin balita.</small>
      </div>
    </div>
    <button type="button" class="btn btn-danger btn-sm mt-2 balita-remove-btn" title="Tidak sertakan balita ini dalam pengisian kali ini (data tetap tersimpan)" style="border-radius: 50%; width: 30px; height: 30px; padding: 0; display: flex; align-items: center; justify-content: center; background-color: #EAA0A3; border-color: #EAA0A3; position: absolute; top: 5px; right: 15px;"><i class="bi bi-x" style="font-weight: bold;"></i></button>
    <small class="text-muted d-block mt-2"><i class="bi bi-info-circle"></i> Balita ini sudah pernah terdaftar. Klik &times; jika balita ini tidak ikut diukur pada pengisian kali ini &mdash; data balita tetap tersimpan di sistem.</small>
  `;
  attachTbHistoryValidation(newBalita, child.id_balita, child.tanggal_lahir);
  return newBalita;
}

/*
 * MENAMBAHKAN FORM BALITA BARU
 * Alur   :
 *   1. Membuat elemen form balita baru berdasarkan nomor urut saat ini.
 *   2. Menambahkannya ke container.
 *   3. Memperbarui jumlah balita.
 *   4. Memasang datepicker.
 * Output : Satu form balita baru ditambahkan ke halaman.
 */
function addNewBalitaEntry() {
  const container = document.getElementById('balitaContainer');
  const index = balitaCount;
  const newBalita = document.createElement('div');
  newBalita.className = 'balita-entry mb-3 p-3 border rounded';
  newBalita.style.position = 'relative';
  newBalita.innerHTML = `
    <h5 style="font-family: 'Mont-HeavyDEMO', var(--heading-font);">Balita ${index + 1}</h5>
    <hr>
    <div class="row gy-3">
      <div class="col-md-6">
        <input type="text" name="balita_nama[]" class="form-control" placeholder="Nama Lengkap Balita" required>
      </div>
      <div class="col-md-6">
        <div class="input-group">
          <input type="text" name="balita_tanggal_lahir[]" class="form-control date-input" placeholder="Tanggal Lahir" required readonly>
          <span class="input-group-text" style="cursor: pointer;">
            <i class="bi bi-calendar"></i>
          </span>
        </div>
      </div>
      <div class="col-md-3">
        <input type="number" step="0.1" min="40" max="130" name="balita_tinggi_badan[]" class="form-control" placeholder="Tinggi Badan (cm)" required>
      </div>
      <div class="col-md-3">
        <input type="number" step="0.1" min="1" max="40" name="balita_berat_badan[]" class="form-control" placeholder="Berat Badan (kg)" required>
      </div>
      <div class="col-md-6">
        <div class="d-flex align-items-center">
          <label class="me-3">Jenis Kelamin:</label>
          <div class="d-flex align-items-center">
            <div class="me-3">
              <input type="radio" id="jk_laki_${index}" name="balita_jenis_kelamin[${index}]" value="Laki-laki" required>
              <label for="jk_laki_${index}" class="ms-1">Laki-laki</label>
            </div>
            <div>
              <input type="radio" id="jk_perempuan_${index}" name="balita_jenis_kelamin[${index}]" value="Perempuan" required>
              <label for="jk_perempuan_${index}" class="ms-1">Perempuan</label>
            </div>
          </div>
        </div>
        <small class="text-muted">* Pilih jenis kelamin balita.</small>
      </div>
    </div>
    <button type="button" class="btn btn-danger btn-sm mt-2 balita-remove-btn" style="border-radius: 50%; width: 30px; height: 30px; padding: 0; display: flex; align-items: center; justify-content: center; background-color: #EAA0A3; border-color: #EAA0A3; position: absolute; top: 5px; right: 15px;"><i class="bi bi-x" style="font-weight: bold;"></i></button>
  `;
  container.appendChild(newBalita);
  balitaCount++;
  attachDatepickerToEntry(newBalita);
  return newBalita;
}

/*
 * MEMASANG DATEPICKER PADA INPUT TANGGAL BALITA
 * Alur   :
 *   1. Menerima elemen form balita.
 *   2. Mencari input tanggal dan ikon kalender.
 *   3. Memasang event untuk membuka datepicker.
 * Output : Input tanggal balita dapat membuka datepicker saat dipilih.
 */
function attachDatepickerToEntry(entryEl) {
  if (!entryEl || !window.customDatepicker) return;
  const dateInput = entryEl.querySelector('.date-input[name="balita_tanggal_lahir[]"]');
  const iconSpan = entryEl.querySelector('.input-group-text');
  if (dateInput && dateInput.dataset.datepickerBound !== 'true') {
    dateInput.addEventListener('click', () => window.customDatepicker.showDatepicker(dateInput));
    dateInput.dataset.datepickerBound = 'true';
  }
  if (iconSpan && iconSpan.dataset.datepickerBound !== 'true') {
    iconSpan.addEventListener('click', () => {
      const input = iconSpan.closest('.input-group').querySelector('.date-input');
      if (input) window.customDatepicker.showDatepicker(input);
    });
    iconSpan.dataset.datepickerBound = 'true';
  }
}

/*
 * MEMPERBARUI NOMOR URUT BALITA
 * Alur   :
 *   1. Mengambil seluruh elemen balita.
 *   2. Memberikan nomor urut baru.
 *   3. Menyesuaikan nama serta ID radio jenis kelamin berdasarkan urutan.
 * Output : Setiap form balita memiliki nomor dan kelompok radio yang sesuai.
 */
function updateBalitaNumbers() {
  const entries = document.querySelectorAll('.balita-entry');
  entries.forEach((entry, index) => {
    const h5 = entry.querySelector('h5');
    if (h5) h5.textContent = `Balita ${index + 1}`;
    const lakiRadio = entry.querySelector('input[type="radio"][value="Laki-laki"]');
    const perempuanRadio = entry.querySelector('input[type="radio"][value="Perempuan"]');
    if (lakiRadio && perempuanRadio) {
      const groupName = `balita_jenis_kelamin[${index}]`;
      const lakiId = `jk_laki_${index}`;
      const perempuanId = `jk_perempuan_${index}`;
      lakiRadio.name = groupName;
      lakiRadio.id = lakiId;
      perempuanRadio.name = groupName;
      perempuanRadio.id = perempuanId;
      const lakiLabel = entry.querySelector(`label[for^="jk_laki_"]`);
      const perempuanLabel = entry.querySelector(`label[for^="jk_perempuan_"]`);
      if (lakiLabel) lakiLabel.setAttribute('for', lakiId);
      if (perempuanLabel) perempuanLabel.setAttribute('for', perempuanId);
    }
  });
}

/*
 * MENAMBAHKAN DATA BALITA
 * Alur   :
 *   1. Memeriksa batas maksimal jumlah balita.
 *   2. Menambahkan form baru.
 *   3. Memperbarui validasi serta visibilitas tombol tambah.
 * Output : Form balita baru ditampilkan jika jumlah belum mencapai batas.
 */
function addBalita() {
  if (balitaCount >= MAX_BALITA_PER_PENGISIAN) {
    alert(`Maksimal penambahan balita adalah ${MAX_BALITA_PER_PENGISIAN}.`);
    return;
  }
  addNewBalitaEntry();
  checkBalitaFormValidity();
  updateAddButtonVisibility();
  syncRemoveButtons();
}

/*
 * MENYELARASKAN TOMBOL SILANG PADA SEMUA FORM BALITA
 * Alur   :
 *   1. Mengambil seluruh form balita yang ada di container.
 *   2. Menambahkan tombol silang pada form yang belum punya (misalnya Balita 1 bawaan halaman).
 *   3. Menampilkan tombol silang pada semua form, termasuk saat hanya ada satu form.
 * Output : Setiap form balita punya tombol silang yang selalu terlihat.
 */
function syncRemoveButtons() {
  const entries = document.querySelectorAll('#balitaContainer .balita-entry');
  entries.forEach(entry => {
    let removeBtn = entry.querySelector('.balita-remove-btn');
    if (!removeBtn) {
      removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'btn btn-danger btn-sm mt-2 balita-remove-btn';
      removeBtn.style.cssText = 'border-radius: 50%; width: 30px; height: 30px; padding: 0; display: flex; align-items: center; justify-content: center; background-color: #EAA0A3; border-color: #EAA0A3; position: absolute; top: 5px; right: 15px;';
      removeBtn.innerHTML = '<i class="bi bi-x" style="font-weight: bold;"></i>';
      entry.appendChild(removeBtn);
    }
    removeBtn.style.display = 'flex';
  });
}

/*
 * MENGHAPUS BALITA DARI PENGISIAN
 * Alur   :
 *   1. Menentukan apakah data berasal dari balita yang sudah terdaftar.
 *   2. Meminta konfirmasi jika diperlukan.
 *   3. Menghapus elemen form.
 *   4. Menyiapkan satu form kosong jika form yang dihapus adalah form terakhir.
 *   5. Memperbarui nomor serta validasi.
 * Output : Balita tidak lagi disertakan dalam pengisian saat ini dan form balita tidak pernah kosong.
 */
function removeBalita(button) {
  const entry = button.parentElement;
  const isExistingBalita = entry.getAttribute('data-existing-balita') === 'true';
  if (isExistingBalita) {
    const confirmed = confirm('Balita ini tidak akan disertakan dalam pengisian kali ini. Data balita tidak akan dihapus dari sistem, hanya tidak ikut dianalisis untuk pengisian sekarang. Lanjutkan?');
    if (!confirmed) return;
  }
  entry.remove();
  balitaCount--;
  if (balitaCount === 0) addNewBalitaEntry();
  updateBalitaNumbers();
  checkBalitaFormValidity();
  updateAddButtonVisibility();
  syncRemoveButtons();
}

/*
 * MENGAMBIL TOMBOL TAMBAH BALITA
 * Alur   : Mengambil elemen tombol tambah balita dari dokumen.
 * Output : Tombol dapat digunakan untuk menambahkan entri balita baru.
 */
const addBalitaButton = document.getElementById('addBalitaBtn');

if (addBalitaButton) addBalitaButton.addEventListener('click', addBalita);

/*
 * MENANGANI PENGHAPUSAN ENTRI BALITA
 * Alur   : Setiap klik pada dokumen diperiksa untuk mencari tombol hapus entri
 *          balita yang dipilih pengguna.
 * Output : Fungsi penghapusan dijalankan pada entri yang sesuai.
 */
document.addEventListener('click', (event) => {
  const removeButton = event.target.closest('.balita-remove-btn');
  if (removeButton) removeBalita(removeButton);
});

/*
 * MENAMPILKAN INFORMASI BATAS JUMLAH BALITA
 * Alur   :
 *   1. Membuat modal informasi jika elemen modal belum tersedia.
 *   2. Mengisi batas maksimal balita.
 *   3. Menampilkan modal kepada pengguna.
 * Output : Modal yang menjelaskan batas jumlah balita dalam satu pengisian.
 */
function showMaxBalitaInfoModal() {
  let modalEl = document.getElementById('maxBalitaInfoModal');
  if (!modalEl) {
    const wrapper = document.createElement('div');
    wrapper.innerHTML = `
      <div class="modal fade" id="maxBalitaInfoModal" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content" style="border-radius: 15px; border: none; box-shadow: 0 10px 30px rgba(0,0,0,0.2);">
            <div class="modal-header" style="background: #212E48; color: white; border-radius: 15px 15px 0 0; border-bottom: none;">
              <h5 class="modal-title" style="font-family: 'Mont-HeavyDEMO', var(--heading-font); font-size: 1.3rem; color: white; padding-left: 10px;">
                Batas Maksimal Balita per Pengisian
              </h5>
            </div>
            <div class="modal-body" style="padding: 1.5rem;">
              <p>Setiap pengisian kuesioner dapat mencakup maksimal <strong id="maxBalitaInfoCount"></strong> balita untuk dianalisis.</p>
              <p>Jumlah balita yang terdaftar telah mencapai batas tersebut. Jika terdapat balita yang tidak ingin dianalisis pada pengisian kali ini, Anda dapat menghapusnya dari form menggunakan tombol silang. Data balita tersebut <strong>tetap tersimpan</strong> di dalam sistem dan dapat digunakan kembali pada pengisian berikutnya.</p>
              <p class="mb-0">Jika ingin menganalisis lebih dari 4 balita, Anda dapat melakukan pengisian terpisah untuk balita lainnya.</p>
            </div>
            <div class="modal-footer" style="padding: 1.25rem 1.5rem; justify-content: center;">
              <button type="button" class="btn" data-bs-dismiss="modal" style="border-radius: 25px; padding: 10px 30px; background-color: #EAA0A3; border-color: #EAA0A3; color: white; font-weight: 500;">Saya Mengerti</button>
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrapper);
    modalEl = document.getElementById('maxBalitaInfoModal');
  }
  modalEl.querySelector('#maxBalitaInfoCount').textContent = MAX_BALITA_PER_PENGISIAN;
  const modal = new bootstrap.Modal(modalEl, { backdrop: 'static', keyboard: false });
  modal.show();
}

/*
 * MENAMPILKAN PILIHAN BALITA SAAT JUMLAH MELEBIHI BATAS
 * Alur   :
 *   1. Menerima daftar balita dan batas maksimal.
 *   2. Menampilkan checklist.
 *   3. Memperbarui jumlah pilihan.
 *   4. Mengirim balita terpilih saat pengguna menekan tombol lanjutkan.
 * Output : Daftar balita terpilih diteruskan ke proses pengisian berikutnya.
 */
function openBalitaLimitSelectionModal(eligibleChildren, maxCount, onConfirm) {
  const existingModal = document.getElementById('balitaLimitSelectionModal');
  if (existingModal) existingModal.remove();
  const checklistItemsHtml = eligibleChildren.map((child, idx) => `
    <div class="form-check mb-2 p-2 border rounded d-flex align-items-center">
      <input class="form-check-input balita-select-checkbox ms-2 me-3" type="checkbox" style="width: 1.25em; height: 1.25em;" value="${idx}" id="balitaSelect_${idx}">
      <label class="form-check-label w-100 mb-0" for="balitaSelect_${idx}">
        <strong>${escapeHtml(child.nama_balita)}</strong><br>
        <small class="text-muted">${formatTanggalIndo(child.tanggal_lahir)}${child.jenis_kelamin ? ' &middot; ' + child.jenis_kelamin : ''}</small>
      </label>
    </div>
  `).join('');
  const wrapper = document.createElement('div');
  wrapper.innerHTML = `
    <div class="modal fade" id="balitaLimitSelectionModal" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
        <div class="modal-content" style="border-radius: 15px; border: none; box-shadow: 0 10px 30px rgba(0,0,0,0.2);">
          <div class="modal-header" style="background: #212E48; color: white; border-radius: 15px 15px 0 0; border-bottom: none;">
            <h5 class="modal-title" style="font-family: 'Mont-HeavyDEMO', var(--heading-font); font-size: 1.4rem; color: white; padding-left: 10px;">
              Batas Maksimal Balita per Pengisian
            </h5>
          </div>
          <div class="modal-body" style="padding: 1.5rem;">
            <p>Setiap pengisian kuesioner hanya dapat mencakup maksimal <strong>${maxCount} balita</strong> untuk dianalisis. Kami menemukan <strong>${eligibleChildren.length} balita</strong> terdaftar pada akun ini, sehingga Anda perlu memilih balita mana saja yang ingin disertakan pada pengisian kali ini.</p>
            <p>Balita yang tidak dipilih tidak akan hilang dari sistem, Anda dapat melakukan pengisian kuesioner tersendiri untuk balita tersebut kapan saja. Silahkan pilih balita mana saja (maksimal ${maxCount}) yang ingin disertakan pada pengisian kali ini:</p>
            <div id="balitaSelectionChecklist">
              ${checklistItemsHtml}
            </div>
            <div class="text-end mt-2">
              <span id="balitaSelectionCounter" style="font-size: 0.85rem; font-weight: 600; color: #212E48; background-color: rgba(234, 160, 163, 0.2); border: 1px solid #EAA0A3; border-radius: 20px; padding: 4px 14px; display: inline-block;"></span>
            </div>
          </div>
          <div class="modal-footer" style="padding: 1.5rem; justify-content: center;">
            <button type="button" class="btn" id="balitaSelectionConfirmBtn" disabled style="border-radius: 25px; padding: 10px 30px; background-color: #EAA0A3; border-color: #EAA0A3; color: white; font-weight: 500;">Lanjutkan</button>
          </div>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(wrapper);
  const modalEl = document.getElementById('balitaLimitSelectionModal');
  const checkboxes = Array.from(modalEl.querySelectorAll('.balita-select-checkbox'));
  const counterEl = modalEl.querySelector('#balitaSelectionCounter');
  const confirmBtn = modalEl.querySelector('#balitaSelectionConfirmBtn');
  function refreshState() {
    const checkedCount = checkboxes.filter(cb => cb.checked).length;
    counterEl.textContent = `${checkedCount}/${maxCount} dipilih`;
    checkboxes.forEach(cb => {
      if (!cb.checked) cb.disabled = checkedCount >= maxCount;
    });
    confirmBtn.disabled = checkedCount === 0;
  }
  checkboxes.forEach(cb => cb.addEventListener('change', refreshState));
  refreshState();
  const modalInstance = new bootstrap.Modal(modalEl, { backdrop: 'static', keyboard: false });
  confirmBtn.addEventListener('click', () => {
    const selectedChildren = [];
    checkboxes.forEach(cb => {
      if (cb.checked) selectedChildren.push(eligibleChildren[parseInt(cb.value, 10)]);
    });
    modalInstance.hide();
    onConfirm(selectedChildren);
  });
  modalEl.addEventListener('hidden.bs.modal', () => {
    modalEl.remove();
  }, { once: true });
  modalInstance.show();
}

// ==========================================
// SECTION: Growth Validation
// ==========================================
/*
 * MEMVALIDASI FORM DATA BALITA
 * Alur   :
 *   1. Memeriksa keberadaan form.
 *   2. Memeriksa kelengkapan field wajib.
 *   3. Memeriksa rentang tinggi dan berat badan.
 *   4. Memeriksa kewajaran usia.
 *   5. Memeriksa riwayat tinggi badan.
 *   6. Memeriksa pilihan jenis kelamin untuk setiap balita.
 * Output : Tombol "Lanjutkan" diaktifkan hanya jika seluruh data balita valid.
 */
function checkBalitaFormValidity() {
  const balitaEntries = balitaForm.querySelectorAll('.balita-entry');
  let isValid = balitaEntries.length > 0;
  const requiredFields = balitaForm.querySelectorAll('input[required]');
  requiredFields.forEach(field => {
    if (!field.value.trim()) {
      isValid = false;
    }
  });
  balitaForm.querySelectorAll('input[name="balita_tinggi_badan[]"]').forEach(input => {
    if (!isTBBBReasonable(input, TB_BALITA_MIN, TB_BALITA_MAX, 'cm', 'Tinggi badan', '40–130')) {
      isValid = false;
      return;
    }
    const entryEl = input.closest('.balita-entry');
    if (entryEl && !isTBNotDecreasing(input, entryEl)) isValid = false;
  });
  balitaForm.querySelectorAll('input[name="balita_berat_badan[]"]').forEach(input => {
    if (!isTBBBReasonable(input, BB_BALITA_MIN, BB_BALITA_MAX, 'kg', 'Berat badan', '1-40')) isValid = false;
  });
  balitaForm.querySelectorAll('input[name="balita_tanggal_lahir[]"]').forEach(input => {
    if (!isUmurBalitaReasonable(input)) isValid = false;
  });
  const genderRadios = balitaForm.querySelectorAll('input[name^="balita_jenis_kelamin"]');
  const genderGroups = {};
  genderRadios.forEach(radio => {
    const group = radio.name;
    if (!genderGroups[group]) genderGroups[group] = [];
    genderGroups[group].push(radio);
  });
  for (const group in genderGroups) {
    const checked = genderGroups[group].some(radio => radio.checked);
    if (!checked) {
      isValid = false;
      break;
    }
  }
  lanjutkanBalitaBtn.disabled = !isValid;
}

/*
 * MEMASANG VALIDASI RIWAYAT TINGGI BADAN
 * Alur   :
 *   1. Mengambil riwayat tinggi badan.
 *   2. Mencari nilai tinggi badan maksimum pada pengisian sebelumnya.
 *   3. Menyimpan nilai tersebut sebagai batas pembanding untuk input saat ini.
 * Output : Form balita memiliki batas tinggi badan berdasarkan riwayat sebelumnya.
 */
async function attachTbHistoryValidation(entry, idBalita, tanggalLahir) {
  if (!entry || !idBalita || !tanggalLahir) return;
  const history = await fetchTbHistory(idBalita);
  if (!Array.isArray(history) || history.length === 0) return;
  const currentAgeMonths = calculateAgeInMonths(tanggalLahir);
  let maxTb = null;
  let maxTbAgeLabel = '';
  history.forEach(h => {
    if (h.tb_balita == null || !h.tanggal_pengisian) return;
    const ageAtP = calculateAgeInMonths(tanggalLahir, h.tanggal_pengisian);
    if (ageAtP < currentAgeMonths && (maxTb === null || h.tb_balita > maxTb)) {
      maxTb = h.tb_balita;
      maxTbAgeLabel = h.umur || formatUsiaBulan(ageAtP);
    }
  });
  if (maxTb !== null) {
    entry.dataset.tbMinRequired = maxTb;
    entry.dataset.tbMinRequiredAgeLabel = maxTbAgeLabel;
  } else {
    delete entry.dataset.tbMinRequired;
    delete entry.dataset.tbMinRequiredAgeLabel;
  }
  checkBalitaFormValidity();
}

/*
 * MENGAMBIL RIWAYAT TINGGI BADAN BALITA
 * Alur   :
 *   1. Memeriksa cache terlebih dahulu.
 *   2. Mengambil riwayat pengisian dari server jika data belum tersedia.
 *   3. Menyimpannya dalam cache untuk penggunaan berikutnya.
 * Output : Data riwayat tinggi badan balita dalam bentuk Promise.
 */
function fetchTbHistory(idBalita) {
  if (tbHistoryCache.has(idBalita)) return tbHistoryCache.get(idBalita);
  const promise = fetch(`/questionnaire/pengisian/balita/${idBalita}`)
    .then(r => r.ok ? r.json() : [])
    .catch(() => []);
  tbHistoryCache.set(idBalita, promise);
  return promise;
}

/*
 * MEMVALIDASI RENTANG TINGGI DAN BERAT BADAN
 * Alur   :
 *   1. Membaca nilai input.
 *   2. Membandingkannya dengan batas minimum dan maksimum.
 *   3. Menampilkan pesan validasi jika nilai tidak sesuai.
 * Output : Nilai true jika berada dalam rentang dan false jika tidak valid.
 */
function isTBBBReasonable(input, min, max, unitLabel, fieldLabel, rangeText) {
  const raw = input.value.trim();
  if (raw === '') {
    input.classList.remove('is-invalid');
    return true;
  }
  const val = parseFloat(raw);
  const reasonable = !isNaN(val) && val >= min && val <= max;
  let feedback = input.nextElementSibling;
  if (!feedback || !feedback.classList.contains('invalid-feedback')) {
    feedback = document.createElement('div');
    feedback.className = 'invalid-feedback';
    input.insertAdjacentElement('afterend', feedback);
  }
  if (reasonable) {
    input.classList.remove('is-invalid');
  } else {
    input.classList.add('is-invalid');
    feedback.innerHTML = `${fieldLabel} tidak valid.<br>Masukkan nilai ${rangeText} ${unitLabel}.`;
  }
  return reasonable;
}

/*
 * MEMVALIDASI TINGGI BADAN TIDAK MENURUN
 * Alur   :
 *   1. Membandingkan tinggi badan yang diinput dengan tinggi badan sebelumnya
 *      yang menjadi nilai minimum.
 *   2. Memberikan pesan jika nilai saat ini lebih kecil.
 * Output : Nilai true jika tinggi badan tidak menurun dan false jika tidak.
 */
function isTBNotDecreasing(input, entry) {
  const raw = input.value.trim();
  const minRequired = entry?.dataset?.tbMinRequired ? parseFloat(entry.dataset.tbMinRequired) : null;
  if (raw === '' || minRequired === null || isNaN(minRequired)) return true;
  const val = parseFloat(raw);
  if (isNaN(val)) return true;
  let feedback = input.nextElementSibling;
  if (!feedback || !feedback.classList.contains('invalid-feedback')) {
    feedback = document.createElement('div');
    feedback.className = 'invalid-feedback';
    input.insertAdjacentElement('afterend', feedback);
  }
  if (val < minRequired) {
    input.classList.add('is-invalid');
    feedback.innerHTML = `Tinggi badan tidak valid.<br>Lebih kecil dari sebelumnya.<br>(${minRequired} cm pada usia ${entry.dataset.tbMinRequiredAgeLabel}).`;
    return false;
  }
  input.classList.remove('is-invalid');
  return true;
}

/*
 * MEMERIKSA BATAS USIA BALITA
 * Alur   :
 *   1. Membuat tanggal ulang tahun kelima berdasarkan tanggal lahir.
 *   2. Membandingkannya dengan tanggal acuan.
 * Output : Nilai true jika usia telah lebih dari 5 tahun dan false jika masih
 *          berada dalam rentang usia yang dapat dianalisis.
 */
function isOverFiveYears(birthDateString, atDateString) {
  const birthDate = new Date(birthDateString);
  if (isNaN(birthDate.getTime())) return false;
  const atDate = atDateString ? new Date(atDateString) : new Date();
  const fifthBirthday = new Date(birthDate.getTime());
  fifthBirthday.setFullYear(fifthBirthday.getFullYear() + 5);
  return atDate.getTime() > fifthBirthday.getTime();
}

/*
 * MEMVALIDASI KEWAJARAN USIA BALITA
 * Alur   :
 *   1. Mengubah tanggal lahir ke format yang dapat dihitung.
 *   2. Menentukan usia balita.
 *   3. Memeriksa apakah tanggal dan usia berada dalam rentang yang  diperbolehkan.
 * Output : Nilai true jika usia valid dan false jika usia melebihi 5 tahun atau tanggal lahir tidak sesuai.
 */
function isUmurBalitaReasonable(input) {
  const raw = input.value.trim();
  const wrapper = input.closest('.input-group') || input;
  let feedback = wrapper.nextElementSibling;
  if (!feedback || !feedback.classList.contains('invalid-feedback-umur')) {
    feedback = document.createElement('div');
    feedback.className = 'invalid-feedback invalid-feedback-umur';
    wrapper.insertAdjacentElement('afterend', feedback);
  }
  if (raw === '') {
    input.classList.remove('is-invalid');
    feedback.style.display = 'none';
    return true;
  }
  const birthDate = convertDateFormat(raw);
  const age = calculateAge(birthDate);
  const reasonable = !isNaN(age) && age >= 0 && !isOverFiveYears(birthDate);
  if (reasonable) {
    input.classList.remove('is-invalid');
    feedback.style.display = 'none';
  } else {
    input.classList.add('is-invalid');
    feedback.innerHTML = `Tanggal lahir tidak valid.<br>Usia balita maksimal 5 tahun (usia saat ini: ${age} tahun).`;
    feedback.style.display = 'block';
  }
  return reasonable;
}

// ==========================================
// SECTION: Balita Restore Modal
// ==========================================
/*
 * MERESET STATE MODAL PEMULIHAN
 * Alur   : Mengosongkan elemen balita, ID balita yang tersimpan, dan payload yang digunakan selama proses pemulihan data.
 * Output : State modal kembali ke kondisi awal.
 */
function resetRestoreModalState() {
  restoreModalState.entryEl = null;
  restoreModalState.existingBalitaId = null;
  restoreModalState.payload = null;
}

/*
 * MENGISI DATA PADA MODAL PEMULIHAN
 * Alur   :
 *   1. Mengambil data identitas balita dan pengisian terakhir dari payload.
 *   2. Menampilkannya pada field informasi modal.
 * Output : Modal menampilkan identitas dan data pengukuran terakhir balita.
 */
function setRestoreModalFields(payload) {
  const b = payload?.balita || {};
  const p = payload?.latest_pengisian || {};
  document.getElementById('restoreNama').textContent = b.nama_balita || '-';
  document.getElementById('restoreTanggalLahir').textContent = b.tanggal_lahir ? formatTanggalIndo(b.tanggal_lahir) : '-';
  document.getElementById('restoreJenisKelamin').textContent = b.jenis_kelamin || '-';
  document.getElementById('restoreTinggi').textContent = p.tb_balita != null ? `${p.tb_balita} cm` : '-';
  document.getElementById('restoreBerat').textContent = p.bb_balita != null ? `${p.bb_balita} kg` : '-';
  document.getElementById('restoreTerakhirDiisi').textContent = p.tanggal_pengisian ? formatTanggalIndo(p.tanggal_pengisian) : '-';
}

/*
 * MEMBUKA MODAL PEMULIHAN DATA BALITA
 * Alur   :
 *   1. Menyimpan state balita yang sedang diperiksa.
 *   2. Mengisi informasi modal.
 *   3. Menentukan apakah usia balita masih valid.
 *   4. Menampilkan tombol dan pesan sesuai kondisi tersebut.
 * Output : Modal pemulihan tampil dengan pilihan tindakan yang sesuai.
 */
function openRestoreModal(payload, entryEl) {
  resetRestoreModalState();
  restoreModalState.entryEl = entryEl;
  restoreModalState.existingBalitaId = payload?.balita?.id_balita || null;
  restoreModalState.payload = payload;
  setRestoreModalFields(payload);
  const tanggalLahirBalita = payload?.balita?.tanggal_lahir;
  const isOverAge = !!tanggalLahirBalita && isOverFiveYears(tanggalLahirBalita);
  const introText = document.getElementById('restoreBalitaIntroText');
  const overAgeAlert = document.getElementById('restoreOverAgeAlert');
  const confirmHint = document.getElementById('restoreConfirmHintText');
  const useBtnEl = restoreUseBtn();
  const notBtnEl = restoreNotBtn();
  const understandBtnEl = document.getElementById('restoreUnderstandBtn');
  if (isOverAge) {
    if (introText) introText.style.display = 'none';
    if (overAgeAlert) overAgeAlert.style.display = 'block';
    if (confirmHint) confirmHint.style.display = 'none';
    if (useBtnEl) useBtnEl.style.display = 'none';
    if (notBtnEl) notBtnEl.style.display = 'none';
    if (understandBtnEl) understandBtnEl.style.display = 'inline-block';
  } else {
    if (introText) introText.style.display = '';
    if (overAgeAlert) overAgeAlert.style.display = 'none';
    if (confirmHint) confirmHint.style.display = '';
    if (useBtnEl) useBtnEl.style.display = 'inline-block';
    if (notBtnEl) notBtnEl.style.display = 'inline-block';
    if (understandBtnEl) understandBtnEl.style.display = 'none';
  }
  const modalEl = document.getElementById('restoreBalitaModal');
  restoreModalInstance = new bootstrap.Modal(modalEl, { backdrop: 'static', keyboard: false });
  modalEl.addEventListener('hidden.bs.modal', () => {
    resetRestoreModalState();
  }, { once: true });
  const notBtn = restoreNotBtn();
  // Menangani event modal
  const handler = () => {
    const entry = restoreModalState.entryEl;
    if (entry) {
      delete entry.dataset.tbMinRequired;
      delete entry.dataset.tbMinRequiredAgeLabel;
      const namaInput = entry.querySelector('input[name="balita_nama[]"]');
      const tanggalInput = entry.querySelector('input[name="balita_tanggal_lahir[]"]');
      const tinggiInput = entry.querySelector('input[name="balita_tinggi_badan[]"]');
      const beratInput = entry.querySelector('input[name="balita_berat_badan[]"]');
      if (namaInput) namaInput.value = '';
      if (tanggalInput) tanggalInput.value = '';
      if (tinggiInput) tinggiInput.value = '';
      if (beratInput) beratInput.value = '';
      entry.querySelectorAll('input[name^="balita_jenis_kelamin"]').forEach(r => r.checked = false);
    }
    const modal = bootstrap.Modal.getInstance(document.getElementById('restoreBalitaModal'));
    if (modal) modal.hide();
    checkBalitaFormValidity();
  };
  if (notBtn) {
    if (notBtn._bbPrevHandler) {
      notBtn.removeEventListener('click', notBtn._bbPrevHandler);
    }
    notBtn._bbPrevHandler = handler;
    notBtn.addEventListener('click', handler);
  }
  const understandBtn = document.getElementById('restoreUnderstandBtn');
  if (understandBtn) {
    if (understandBtn._bbPrevHandler) {
      understandBtn.removeEventListener('click', understandBtn._bbPrevHandler);
    }
    understandBtn._bbPrevHandler = handler;
    understandBtn.addEventListener('click', handler);
  }
  const useBtn = restoreUseBtn();
  // Menangani aksi penggunaan data
  const useHandler = () => {
    const entry = restoreModalState.entryEl;
    if (entry) {
      const namaInput = entry.querySelector('input[name="balita_nama[]"]');
      const tanggalInput = entry.querySelector('input[name="balita_tanggal_lahir[]"]');
      const key = normalizeKey(namaInput?.value || '', tanggalInput?.value || '');
      const otherEntries = Array.from(document.querySelectorAll('#balitaContainer .balita-entry')).filter(e => e !== entry);
      const alreadyShownElsewhere = otherEntries.some(e => {
        const n = e.querySelector('input[name="balita_nama[]"]')?.value || '';
        const t = e.querySelector('input[name="balita_tanggal_lahir[]"]')?.value || '';
        return normalizeKey(n, t) === key;
      });
      if (alreadyShownElsewhere) {
        alert('Data balita ini sudah tercantum pada pengisian lain pada form ini. Setiap balita hanya dapat dicantumkan satu kali.');
        if (namaInput) namaInput.value = '';
        if (tanggalInput) tanggalInput.value = '';
        const modalBlocked = bootstrap.Modal.getInstance(document.getElementById('restoreBalitaModal'));
        if (modalBlocked) modalBlocked.hide();
        checkBalitaFormValidity();
        return;
      }
      entry.setAttribute('data-existing-balita', 'true');
      const b = restoreModalState.payload?.balita || {};
      if (namaInput) {
        if (b.nama_balita) namaInput.value = b.nama_balita;
        namaInput.disabled = true;
      }
      if (tanggalInput) {
        tanggalInput.disabled = true;
      }
      const jkRadios = entry.querySelectorAll('input[name^="balita_jenis_kelamin"]');
      jkRadios.forEach(radio => {
        if (b.jenis_kelamin) {
          radio.checked = (radio.value === b.jenis_kelamin);
        }
        radio.disabled = true;
      });
      if (!entry.querySelector('.existing-balita-hint')) {
        const hint = document.createElement('small');
        hint.className = 'text-muted d-block mt-2 existing-balita-hint';
        hint.innerHTML = '<i class="bi bi-info-circle"></i> Balita ini sudah terdaftar. Jika tidak ikut dianalisis pada pengisian kali ini, data balita akan tetap tersimpan sebagai riwayat pada sistem.';
        entry.appendChild(hint);
      }
      if (restoreModalState.existingBalitaId && b.tanggal_lahir) {
        attachTbHistoryValidation(entry, restoreModalState.existingBalitaId, b.tanggal_lahir);
      }
    }
    const modal = bootstrap.Modal.getInstance(document.getElementById('restoreBalitaModal'));
    if (modal) modal.hide();
    checkBalitaFormValidity();
  };
  if (useBtn) {
    if (useBtn._bbPrevHandler) {
      useBtn.removeEventListener('click', useBtn._bbPrevHandler);
    }
    useBtn._bbPrevHandler = useHandler;
    useBtn.addEventListener('click', useHandler);
  }
  restoreModalInstance.show();
}

/*
 * MEMERIKSA DATA BALITA YANG SUDAH TERDAFTAR
 * Alur   :
 *   1. Membaca nama dan tanggal lahir.
 *   2. Memeriksa duplikasi pada form.
 *   3. Meminta data balita yang sesuai ke server jika orang tua telah terverifikasi.
 * Output : Modal pemulihan ditampilkan jika data balita yang sama ditemukan.
 */
async function handleBalitaRestoreIfNeeded(entryEl) {
  const namaInput = entryEl.querySelector('input[name="balita_nama[]"]');
  const tanggalInput = entryEl.querySelector('input[name="balita_tanggal_lahir[]"]');
  const nama = namaInput?.value || '';
  const tanggal = tanggalInput?.value || '';
  checkBalitaFormValidity();
  if (!nama.trim() || !tanggal.trim()) return;
  const key = normalizeKey(nama, tanggal);
  const entries = Array.from(document.querySelectorAll('#balitaContainer .balita-entry'));
  const duplicate = entries.some(e => {
    if (e === entryEl) return false;
    const n = e.querySelector('input[name="balita_nama[]"]')?.value || '';
    const t = e.querySelector('input[name="balita_tanggal_lahir[]"]')?.value || '';
    return normalizeKey(n, t) === key;
  });
  if (duplicate) {
    alert('Balita dengan nama dan tanggal lahir yang sama sudah tersedia pada form ini. Setiap balita hanya dapat diinput satu kali. Silahkan masukkan identitas balita yang berbeda.');
    if (namaInput) namaInput.value = '';
    if (tanggalInput) tanggalInput.value = '';
    checkBalitaFormValidity();
    return;
  }
  const parentIdOrangTua = existingParentData?.parent?.id_orang_tua;
  if (!parentIdOrangTua) {
    return;
  }
  const restoreUrl = `/questionnaire/identitas_balita/restore?id_orang_tua=${encodeURIComponent(parentIdOrangTua)}&nama=${encodeURIComponent(nama)}&tanggal_lahir=${encodeURIComponent(tanggal)}`;
  try {
    const r = await fetch(restoreUrl);
    if (!r.ok) return;
    const payload = await r.json();
    if (!payload?.found) return;
    openRestoreModal(payload, entryEl);
  } catch (e) {
    console.error('restore error', e);
  }
}

/*
 * MEMBANGUN MODAL PEMULIHAN DATA BALITA
 * Alur   :
 *   1. Membuat elemen div sebagai wadah modal.
 *   2. Mengisi struktur HTML modal.
 *   3. Elemen tersebut akan ditambahkan ke halaman.
 * Output : Elemen modal pemulihan data balita siap digunakan.
 */
const restoreModalEl = document.createElement('div');

restoreModalEl.innerHTML = `
  <div class="modal fade" id="restoreBalitaModal" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
      <div class="modal-content u-br-15px_bd-none_bs-0-10px-30px-rgba-0-0-0-0">
        <div class="modal-header u-babcc695">
          <h5 class="modal-title u-7743785a">
            <i class="bi bi-people-fill me-2 u-c-white"></i>Data Balita Ditemukan
          </h5>
        </div>
        <div class="modal-body u-p-1-5rem_maxh-60vh_ovy-auto">
          <p class="mb-3" id="restoreBalitaIntroText">Kami menemukan data balita dengan identitas yang sama. Silahkan pastikan apakah data berikut adalah balita Anda sebelum melanjutkan.</p>
          <div class="verif-note" style="display:none;" id="restoreOverAgeAlert">
            <span>Anak ini sudah berusia lebih dari 5 tahun sehingga berada di luar rentang usia yang dapat dianalisis oleh sistem. Data pengisian sebelumnya tetap tersimpan sebagai riwayat, tetapi pengisian baru untuk anak ini tidak dapat dilanjutkan.</span>
          </div>
          <div class="verif-note" style="display:none;" id="restoreBalitaFoundInfo"></div>
          <div class="verif-section">
            <div class="verif-section-title"><i class="bi bi-clipboard2-pulse-fill"></i>Data Balita</div>
            <div class="verif-info-grid">
              <div class="verif-info-item">
                <span class="verif-info-label">Nama</span>
                <span class="verif-info-value" id="restoreNama"></span>
              </div>
              <div class="verif-info-item">
                <span class="verif-info-label">Tanggal Lahir</span>
                <span class="verif-info-value" id="restoreTanggalLahir"></span>
              </div>
              <div class="verif-info-item">
                <span class="verif-info-label">Jenis Kelamin</span>
                <span class="verif-info-value" id="restoreJenisKelamin"></span>
              </div>
              <div class="verif-info-item">
                <span class="verif-info-label">Tinggi Badan Terakhir</span>
                <span class="verif-info-value" id="restoreTinggi"></span>
              </div>
              <div class="verif-info-item">
                <span class="verif-info-label">Berat Badan Terakhir</span>
                <span class="verif-info-value" id="restoreBerat"></span>
              </div>
              <div class="verif-info-item">
                <span class="verif-info-label">Pengisian Terakhir</span>
                <span class="verif-info-value" id="restoreTerakhirDiisi"></span>
              </div>
            </div>
          </div>
        </div>
        <div class="modal-footer u-p-1-5rem-2rem_jc-center_fw2-wrap_gap-10px">
          <button type="button" class="btn u-42e2db19" data-restore-action="use" id="restoreUseBtn">Ya, Gunakan Data Ini</button>
          <button type="button" class="btn btn-outline-secondary u-br-25px_p-10px-30px_fw-500" data-restore-action="not" id="restoreNotBtn">Batal</button>
          <button type="button" class="btn u-42e2db19" data-restore-action="understand" id="restoreUnderstandBtn" style="display:none;">Saya Mengerti</button>
        </div>
      </div>
    </div>
  </div>
`;

/*
 * MENAMBAHKAN MODAL PEMULIHAN KE HALAMAN
 * Alur   : Elemen modal yang telah dibuat dimasukkan ke dalam body dokumen.
 * Output : Modal pemulihan data balita tersedia pada DOM.
 */
document.body.appendChild(restoreModalEl);

/*
 * MENGAMBIL TOMBOL "GUNAKAN DATA INI" PADA MODAL PEMULIHAN
 * Alur   : Mengambil elemen tombol penggunaan data dari modal pemulihan setiap kali dibutuhkan, karena modal dapat dibangun ulang.
 * Output : Elemen tombol "Ya, Gunakan Data Ini" pada modal pemulihan.
 */
const restoreUseBtn = () => document.getElementById('restoreUseBtn');

/*
 * MENGAMBIL TOMBOL "BATAL" PADA MODAL PEMULIHAN
 * Alur   : Mengambil elemen tombol batal dari modal pemulihan setiap kali dibutuhkan, karena modal dapat dibangun ulang.
 * Output : Elemen tombol "Batal" pada modal pemulihan.
 */
const restoreNotBtn = () => document.getElementById('restoreNotBtn');

/*
 * MEMERIKSA DATA BALITA SETELAH INPUT SELESAI
 * Alur   : Ketika field nama atau tanggal lahir kehilangan fokus, sistem memeriksa kemungkinan adanya data balita yang sudah terdaftar.
 * Output : Proses pemulihan data balita dijalankan jika data yang sesuai ditemukan.
 */
document.getElementById('balitaContainer').addEventListener('blur', function (e) {
  const target = e.target;
  if (!target.matches) return;
  if (target.matches('input[name="balita_nama[]"], input[name="balita_tanggal_lahir[]"]')) {
    const entryEl = target.closest('.balita-entry');
    if (entryEl) handleBalitaRestoreIfNeeded(entryEl);
  }
}, true);

// ==========================================
// SECTION: Balita Datepicker Tracking
// ==========================================
/*
 * MENCATAT INPUT TANGGAL LAHIR YANG DIBUKA
 * Alur   : Klik pada input tanggal lahir atau ikon kalender di dalam container balita ditangkap untuk mengetahui input yang sedang digunakan.
 * Output : Referensi input tanggal lahir terakhir disimpan untuk proses lanjutan.
 */
document.getElementById('balitaContainer').addEventListener('click', function (e) {
  const dateInput = e.target.closest('input.date-input[name="balita_tanggal_lahir[]"]');
  const iconSpan = e.target.closest('.input-group-text');
  if (dateInput) {
    lastOpenedBalitaDateInput = dateInput;
  } else if (iconSpan) {
    const relatedInput = iconSpan.closest('.input-group')?.querySelector('input[name="balita_tanggal_lahir[]"]');
    if (relatedInput) lastOpenedBalitaDateInput = relatedInput;
  }
}, true)

/*
 * MEMANTAU PENUTUPAN DATEPICKER
 * Alur   :
 *   1. Mengambil elemen modal datepicker.
 *   2. Memasang MutationObserver untuk memantau perubahan atribut tampilannya.
 * Output : Penutupan datepicker dapat dideteksi untuk memicu pemeriksaan data.
 */
const datepickerModalEl = document.getElementById('datepicker-modal');
if (datepickerModalEl) {
  const datepickerObserver = new MutationObserver(() => {
    const isHidden = getComputedStyle(datepickerModalEl).display === 'none';
    if (isHidden && lastOpenedBalitaDateInput) {
      const capturedInput = lastOpenedBalitaDateInput;
      lastOpenedBalitaDateInput = null;
      setTimeout(() => {
        const entryEl = capturedInput.closest('.balita-entry');
        if (entryEl) handleBalitaRestoreIfNeeded(entryEl);
      }, 50);
    }
  });
  datepickerObserver.observe(datepickerModalEl, { attributes: true, attributeFilter: ['style'] });
}

// ==========================================
// SECTION: Balita Navigation
// ==========================================
/*
 * KEMBALI DARI DATA BALITA KE DATA ORANG TUA
 * Alur   : Pengguna menekan tombol kembali dan sistem mereset data balita sebelum menampilkan section orang tua.
 * Output : Section data orang tua ditampilkan dengan data balita yang direset.
 */
document.getElementById('kembaliBtnBalita').addEventListener('click', function () {
  resetToOrangTuaSection();
  showSection(1);
});

/*
 * LANJUT DARI DATA BALITA KE KUESIONER
 * Alur   :
 *   1. Pengguna menekan tombol "Lanjutkan" setelah mengisi data seluruh balita.
 *   2. Memeriksa bahwa usia setiap balita tidak lebih dari 5 tahun.
 *   3. Memeriksa bahwa tinggi badan serta berat badan berupa angka positif.
 *   4. Jika ada balita yang tidak memenuhi syarat, proses dihentikan dan pesan berisi nama balita yang bermasalah ditampilkan.
 * Output :
 *   1. Jika ada balita berusia lebih dari 5 tahun, alert berisi daftar nama & usia balita tersebut ditampilkan dan proses dihentikan.
 *   2. Jika ada tinggi/berat badan yang tidak valid, alert berisi daftar nama balita tersebut ditampilkan dan proses dihentikan.
 *   3. Jika semua data valid, section kuesioner ditampilkan.
 *   4. Progress bar diperbarui.
 *   5. Halaman digulir ke atas.
 *   6. Data pertanyaan kuesioner dimuat.
 */
lanjutkanBalitaBtn.addEventListener('click', function () {
  if (!lanjutkanBalitaBtn.disabled) {
    const balitaEntries = document.querySelectorAll('.balita-entry');
    let ageValid = true;
    let invalidAgeChildren = [];
    balitaEntries.forEach(entry => {
      const tanggalLahirRaw = entry.querySelector('input[name="balita_tanggal_lahir[]"]').value;
      const tanggalLahir = convertDateFormat(tanggalLahirRaw);
      const age = calculateAge(tanggalLahir);
      if (isOverFiveYears(tanggalLahir)) {
        ageValid = false;
        const childName = entry.querySelector('input[name="balita_nama[]"]').value;
        invalidAgeChildren.push(`${childName} (${age} tahun)`);
      }
    });
    if (!ageValid) {
      alert(`Usia balita yang diinput lebih dari 5 tahun (maksimal 5 tahun). Silahkan periksa data berikut:\n- ${invalidAgeChildren.join('\n- ')}`);
      return;
    }
    let ukuranValid = true;
    let invalidUkuranChildren = [];
    balitaEntries.forEach(entry => {
      const tinggiBadan = parseFloat(entry.querySelector('input[name="balita_tinggi_badan[]"]').value);
      const beratBadan = parseFloat(entry.querySelector('input[name="balita_berat_badan[]"]').value);
      if (!(tinggiBadan > 0) || !(beratBadan > 0)) {
        ukuranValid = false;
        const childName = entry.querySelector('input[name="balita_nama[]"]').value;
        invalidUkuranChildren.push(childName || '(nama belum diisi)');
      }
    });
    if (!ukuranValid) {
      alert(`Tinggi badan dan berat badan harus berupa angka positif (lebih dari 0). Silahkan periksa data berikut:\n- ${invalidUkuranChildren.join('\n- ')}`);
      return;
    }
    document.getElementById('balita').style.display = 'none';
    document.getElementById('kuesioner').style.display = 'block';
    updateProgressbar(3);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    loadKuesionerData();
  }
});

// ==========================================
// SECTION: Questionnaire
// ==========================================
/*
 * MEMUAT DATA KUESIONER DAN SKALA JAWABAN
 * Alur   :
 *   1. Mengambil data pertanyaan dan skala jawaban secara bersamaan dari server.
 *   2. Mengambil data balita.
 *   3. Membangun tampilan kuesioner.
 *   4. Memulihkan jawaban.
 *   5. Memeriksa kelengkapan jawaban.
 * Output : Kuesioner tampil lengkap dengan skala jawaban dan status tombol lanjut sesuai kelengkapan pengisian.
 */
async function loadKuesionerData() {
  try {
    const [kuesionerResponse, skalaResponse] = await Promise.all([
      fetch('/questionnaire'),
      fetch('/questionnaire/skala')
    ]);
    if (!kuesionerResponse.ok || !skalaResponse.ok) {
      throw new Error('Failed to load kuesioner data');
    }
    kuesionerData = await kuesionerResponse.json();
    skalaData = await skalaResponse.json();
    balitaData = getBalitaData();
    populateKuesionerTabs();
    loadSavedAnswers();
    const allQuestionsAnswered = checkAllQuestionsAnswered();
    document.getElementById('nextBtnKuesioner').disabled = !allQuestionsAnswered;
  } catch (error) {
    console.error('Error loading kuesioner data:', error);
    alert('Gagal memuat data kuesioner. Silahkan coba lagi.');
  }
}

/*
 * MENGAMBIL DATA BALITA UNTUK KUESIONER
 * Alur   :
 *   1. Membaca seluruh form balita.
 *   2. Memvalidasi keberadaan identitas dan antropometri.
 *   3. Membentuk objek data balita termasuk ID jika balita telah terdaftar.
 * Output : Array data balita yang digunakan dalam proses pengisian kuesioner.
 */
function getBalitaData() {
  const balitaEntries = document.querySelectorAll('.balita-entry');
  const balitas = [];
  balitaEntries.forEach((entry, index) => {
    const nama = entry.querySelector('input[name="balita_nama[]"]').value;
    const tanggalLahir = convertDateFormat(entry.querySelector('input[name="balita_tanggal_lahir[]"]').value);
    const tinggiBadan = entry.querySelector('input[name="balita_tinggi_badan[]"]').value;
    const beratBadan = entry.querySelector('input[name="balita_berat_badan[]"]').value;
    const jenisKelamin = entry.querySelector(`input[name="balita_jenis_kelamin[${index}]"]:checked`)?.value;
    if (!(nama && tanggalLahir && tinggiBadan && beratBadan && jenisKelamin)) return;
    const balita = {
      nama: nama,
      tanggal_lahir: tanggalLahir,
      tinggi_badan: parseFloat(tinggiBadan),
      berat_badan: parseFloat(beratBadan),
      jenis_kelamin: jenisKelamin
    };
    const existingChild = existingParentData?.children.find(c => c.nama_balita === nama && c.tanggal_lahir === tanggalLahir);
    if (existingChild) {
      balita.existing_id = existingChild.id_balita;
    }
    balitas.push(balita);
  });
  return balitas;
}

/*
 * MENAMPILKAN KUESIONER BERDASARKAN VARIABEL
 * Alur   :
 *   1. Mengelompokkan pertanyaan berdasarkan variabel.
 *   2. Membangun pertanyaan umum.
 *   3. Membuat tab untuk setiap balita.
 *   4. Memasang fitur auto-scroll.
 * Output : Seluruh pertanyaan kuesioner tampil dalam kelompok variabel dan tab balita sesuai data pengisian.
 */
function populateKuesionerTabs() {
  const generalContainer = document.getElementById('generalQuestions');
  const tabsContainer = document.getElementById('balitaTabs');
  const contentContainer = document.getElementById('balitaTabContent');
  generalContainer.innerHTML = '';
  tabsContainer.innerHTML = '';
  contentContainer.innerHTML = '';
  const variabelGroups = {};
  kuesionerData.forEach(item => {
    if (!variabelGroups[item.id_variabel]) variabelGroups[item.id_variabel] = [];
    variabelGroups[item.id_variabel].push(item);
  });
  let generalContent = '';
  GENERAL_VARIABLES.forEach(variabelId => {
    if (!variabelGroups[variabelId]) return;
    generalContent += buildCategoryBlock(variabelId, variabelGroups[variabelId], 'q_general', true);
  });
  generalContainer.innerHTML = generalContent;
  balitaData.forEach((balita, index) => {
    tabsContainer.appendChild(buildBalitaTab(balita, index));
    contentContainer.appendChild(buildBalitaPane(index, variabelGroups));
  });
  attachAutoScrollToRadios();
}

/*
 * MEMBANGUN TAB BALITA
 * Alur   :
 *   1. Menerima data balita dan nomor urut.
 *   2. Membuat elemen tab navigasi dengan nama balita dan status aktif untuk tab pertama.
 * Output : Elemen tab balita yang dapat digunakan untuk berpindah antarbalita.
 */
function buildBalitaTab(balita, index) {
  const tab = document.createElement('li');
  tab.className = 'nav-item';
  tab.role = 'presentation';
  tab.innerHTML = `
    <a class="nav-link ${index === 0 ? 'active show' : ''}" id="balita-tab-${index}" data-bs-toggle="tab" data-bs-target="#balita-pane-${index}" role="tab" aria-controls="balita-pane-${index}" aria-selected="${index === 0 ? 'true' : 'false'}">
      <h4>${escapeHtml(balita.nama)}</h4>
    </a>
  `;
  return tab;
}

/*
 * MEMBANGUN PANEL KUESIONER BALITA
 * Alur   :
 *   1. Membuat panel untuk satu balita.
 *   2. Memasukkan variabel yang jawabannya perlu diisi secara khusus untuk setiap balita.
 * Output : Elemen panel berisi pertanyaan kuesioner untuk balita tersebut.
 */
function buildBalitaPane(index, variabelGroups) {
  const pane = document.createElement('div');
  pane.className = `tab-pane fade ${index === 0 ? 'show active' : ''}`;
  pane.id = `balita-pane-${index}`;
  pane.role = 'tabpanel';
  pane.setAttribute('aria-labelledby', `balita-tab-${index}`);
  let content = '';
  REPEATED_VARIABLES.forEach(variabelId => {
    if (!variabelGroups[variabelId]) return;
    content += buildCategoryBlock(variabelId, variabelGroups[variabelId], `q_${index}`, false);
  });
  pane.innerHTML = content;
  return pane;
}

/*
 * MEMBANGUN BLOK KATEGORI KUESIONER
 * Alur   :
 *   1. Menerima ID variabel dan daftar pertanyaan.
 *   2. Menentukan nama variabel.
 *   3. Mengelompokkan pertanyaan berdasarkan indikator.
 *   4. Membangun elemen HTML untuk setiap kelompok.
 * Output : HTML blok variabel berisi indikator dan item pertanyaan.
 */
function buildCategoryBlock(variabelId, questions, radioNamePrefix, showDataCategory) {
  const categoryName = getVariabelName(variabelId);
  const dataAttr = showDataCategory ? ` data-category="${categoryName}"` : '';
  let html = `
    <div class="kv-var-card"${dataAttr}>
      <h4 class="kv-var-title">${categoryName}</h4>
      <div class="kv-var-body">
  `;
  groupByIndikator(questions).forEach(group => {
    html += `
      <div class="kv-indikator">
        <div class="kv-indikator-title">${group.label}</div>
        <div class="kv-indikator-questions">
    `;
    group.items.forEach(question => {
      html += buildQuestionItem(question, `${radioNamePrefix}_${question.id_item}`);
    });
    html += `</div></div>`;
  });
  html += `
      </div>
    </div>
  `;
  return html;
}

/*
 * MENGAMBIL NAMA VARIABEL
 * Alur   :
 *   1. Menerima ID variabel X1 sampai X10.
 *   2. Mencocokkannya dengan nama variabel yang digunakan pada tampilan kuesioner.
 * Output : Nama variabel dalam bentuk teks atau ID jika tidak ditemukan.
 */
function getVariabelName(idVariabel) {
  const variabels = {
    'X1': 'Pengetahuan Ibu',
    'X2': 'Tingkat Ekonomi',
    'X3': 'Pola Asuh',
    'X4': 'Layanan Kesehatan',
    'X5': 'Pola Makan Anak',
    'X6': 'Status Gizi Orang Tua',
    'X7': 'Lingkungan',
    'X8': 'Peran Pemerintah Daerah',
    'X9': 'Dukungan Keluarga',
    'X10': 'Status Gizi Anak'
  };
  return variabels[idVariabel] || idVariabel;
}

/*
 * MENGELOMPOKKAN PERTANYAAN BERDASARKAN INDIKATOR
 * Alur   :
 *   1. Membaca setiap pertanyaan.
 *   2. Mengelompokkan berdasarkan ID indikator.
 *   3. Mempertahankan urutan berdasarkan kemunculan pertama.
 * Output : Array kelompok indikator yang berisi label dan daftar pertanyaan.
 */
function groupByIndikator(questions) {
  const groups = {};
  const order = [];
  questions.forEach(question => {
    if (!groups[question.id_indikator]) {
      groups[question.id_indikator] = {
        id_indikator: question.id_indikator,
        label: question.indikator,
        items: [],
      };
      order.push(question.id_indikator);
    }
    groups[question.id_indikator].items.push(question);
  });
  return order.map(id => groups[id]);
}

/*
 * MEMBANGUN ITEM PERTANYAAN
 * Alur   :
 *   1. Menerima data pertanyaan dan nama radio.
 *   2. Membangun teks pertanyaan beserta seluruh pilihan skala jawaban dan singkatannya.
 * Output : HTML satu item pertanyaan yang siap ditampilkan pada kuesioner.
 */
function buildQuestionItem(question, radioName) {
  let html = `
    <div class="question-item kv-question">
      <p class="kv-question-text">${question.pertanyaan}</p>
      <div class="skala-options">
  `;
  skalaData.forEach(skala => {
    html += `
      <div class="form-check">
        <input class="form-check-input" type="radio" name="${radioName}" id="${radioName}_${skala.id_skala}" value="${skala.id_skala}" required>
        <label class="form-check-label" for="${radioName}_${skala.id_skala}">
          <span class="skala-full">${skala.skala}</span>
          <span class="skala-abbr">${SKALA_ABBR[skala.skala] || skala.skala}</span>
        </label>
      </div>
    `;
  });
  html += `
      </div>
    </div>
  `;
  return html;
}

/*
 * MEMASANG AUTO-SCROLL PADA PILIHAN JAWABAN
 * Alur   :
 *   1. Memasang event pada seluruh radio jawaban.
 *   2. Menyimpan jawaban yang dipilih.
 *   3. Menggulir ke pertanyaan berikutnya.
 *   4. Memperbarui status kelengkapan kuesioner.
 * Output : Jawaban tersimpan dan pengguna diarahkan otomatis ke pertanyaan
 *          berikutnya setelah memilih jawaban.
 */
function attachAutoScrollToRadios() {
  const allRadioButtons = document.querySelectorAll('#generalQuestions input[type="radio"], #balitaTabContent input[type="radio"]');
  allRadioButtons.forEach(radio => {
    radio.addEventListener('change', function () {
      savedAnswers[this.name] = this.value;
      scrollToNextQuestion(this.closest('.question-item'));
      checkAllQuestionsAnswered();
      setTimeout(() => {
        document.getElementById('nextBtnKuesioner').disabled = !checkAllQuestionsAnswered();
      }, 100);
    });
  });
}

/*
 * MENGGULIR KE PERTANYAAN BERIKUTNYA
 * Alur   :
 *   1. Menentukan posisi pertanyaan yang sedang dijawab dalam container.
 *   2. Menggulir ke pertanyaan berikutnya.
 *   3. Jika pertanyaan pada bagian saat ini telah selesai, berpindah ke tab balita berikutnya.
 * Output : Pertanyaan berikutnya ditampilkan pada posisi yang mudah dilihat.
 */
function scrollToNextQuestion(questionItem) {
  const container = questionItem.closest('#generalQuestions') || questionItem.closest('.tab-pane');
  const allQuestions = container.querySelectorAll('.question-item');
  const currentIndex = Array.from(allQuestions).indexOf(questionItem);
  if (currentIndex < allQuestions.length - 1) {
    allQuestions[currentIndex + 1].scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  if (container.id === 'generalQuestions') {
    const firstTab = document.querySelector('#balitaTabs .nav-link');
    if (firstTab) {
      firstTab.click();
      setTimeout(scrollToFirstQuestionInActiveTab, 300);
    }
    return;
  }
  const allTabPanes = document.querySelectorAll('#balitaTabContent .tab-pane');
  const currentTabIndex = Array.from(allTabPanes).indexOf(container);
  if (currentTabIndex < allTabPanes.length - 1) {
    const nextTabLink = document.querySelectorAll('#balitaTabs .nav-link')[currentTabIndex + 1];
    if (nextTabLink) {
      nextTabLink.click();
      setTimeout(scrollToFirstQuestionInActiveTab, 300);
    }
  }
}

/*
 * MENGGULIR KE PERTANYAAN PERTAMA TAB AKTIF
 * Alur   : Mencari pertanyaan pertama pada tab balita yang sedang aktif setelah perpindahan tab selesai.
 * Output : Halaman diarahkan ke pertanyaan pertama pada tab aktif.
 */
function scrollToFirstQuestionInActiveTab() {
  const firstQuestion = document.querySelector('#balitaTabContent .tab-pane.active .question-item');
  if (firstQuestion) firstQuestion.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/*
 * MEMUAT KEMBALI JAWABAN TERSIMPAN
 * Alur   : Mencocokkan nama dan nilai radio pada form dengan jawaban yang tersimpan dalam state halaman.
 * Output : Pilihan jawaban sebelumnya kembali tercentang pada kuesioner.
 */
function loadSavedAnswers() {
  const allRadioButtons = document.querySelectorAll('#generalQuestions input[type="radio"], #balitaTabContent input[type="radio"]');
  allRadioButtons.forEach(radio => {
    if (savedAnswers[radio.name] === radio.value) radio.checked = true;
  });
}

/*
 * MEMERIKSA KELENGKAPAN JAWABAN KUESIONER
 * Alur   :
 *   1. Menghitung jumlah pertanyaan dan jumlah pertanyaan yang telah dijawab.
 *   2. Menghitung persentase penyelesaian kuesioner.
 * Output : Progress kuesioner diperbarui dan fungsi menghasilkan true jika seluruh pertanyaan telah dijawab.
 */
function checkAllQuestionsAnswered() {
  const allRadioButtons = document.querySelectorAll('#generalQuestions input[type="radio"], #balitaTabContent input[type="radio"]');
  const totalQuestions = document.querySelectorAll('#generalQuestions .question-item, #balitaTabContent .question-item').length;
  const answeredQuestions = new Set();
  allRadioButtons.forEach(radio => {
    if (radio.checked) answeredQuestions.add(radio.closest('.question-item'));
  });
  const progressPercentage = totalQuestions > 0 ? (answeredQuestions.size / totalQuestions) * 100 : 0;
  const progressBar = document.getElementById('questionnaireProgress');
  const progressText = document.getElementById('progressText');
  if (progressBar && progressText) {
    progressBar.style.width = progressPercentage + '%';
    progressBar.setAttribute('aria-valuenow', progressPercentage);
    progressText.textContent = Math.round(progressPercentage) + '%';
  }
  return answeredQuestions.size === totalQuestions;
}

/*
 * KEMBALI DARI KUESIONER KE DATA BALITA
 * Alur   : Pengguna menekan tombol kembali pada section kuesioner.
 * Output : Section data balita ditampilkan kembali.
 */
document.getElementById('kembaliBtnKuesioner').addEventListener('click', () => showSection(2));

/*
 * LANJUT DARI KUESIONER KE SECTION SELESAI
 * Alur   : Pengguna menekan tombol lanjut setelah seluruh pertanyaan selesai.
 * Output : Section selesai ditampilkan dan tombol submit diaktifkan.
 */
document.getElementById('nextBtnKuesioner').addEventListener('click', function () {
  if (this.disabled) return;
  showSection(4);
  document.getElementById('submitBtn').disabled = false;
});

// ==========================================
// SECTION: Completion & Submission
// ==========================================
/*
 * KEMBALI DARI SECTION SELESAI KE KUESIONER
 * Alur   : Pengguna menekan tombol kembali pada section selesai.
 * Output : Section kuesioner ditampilkan kembali.
 */
document.getElementById('kembaliBtnSelesai').addEventListener('click', () => showSection(3));

/*
 * MENJALANKAN PROSES SUBMIT KUESIONER
 * Alur   :
 *   1. Pengguna menekan tombol submit.
 *   2. Tombol dinonaktifkan dan proses penyimpanan data dijalankan.
 * Output : Proses submit berjalan dan overlay ditampilkan selama proses.
 */
document.getElementById('submitBtn').addEventListener('click', function () {
  if (this.disabled) return;
  this.disabled = true;
  this.textContent = 'Submitting...';
  const submitOverlay = document.getElementById('submitOverlay');
  if (submitOverlay) submitOverlay.classList.add('active');
  submitKuesioner().finally(() => {
    if (window.location.pathname.includes('questionnaire.html')) {
      this.disabled = false;
      this.textContent = 'Submit';
      if (submitOverlay) submitOverlay.classList.remove('active');
    }
  });
});

/*
 * MENYIMPAN DAN MENYELESAIKAN PENGISIAN KUESIONER
 * Alur   :
 *   1. Mengumpulkan dan memvalidasi jawaban.
 *   2. Memeriksa duplikasi usia.
 *   3. Menyimpan data orang tua, balita, dan pengisian.
 *   4. Mengirim email hasil.
 *   5. Mengarahkan pengguna ke halaman analisis.
 * Output :
 *   1. Data berhasil tersimpan.
 *   2. Hasil dikirim melalui email.
 *   3. Pengguna diarahkan ke halaman analisis.
 *   4. Jika gagal, pesan error ditampilkan.
 */
async function submitKuesioner() {
  try {
    const allAnswers = collectAllAnswers();
    if (allAnswers.length !== getExpectedAnswerCount()) {
      alert('Mohon lengkapi semua pertanyaan untuk semua balita.');
      return;
    }
    const duplicates = await findDuplicateUsia();
    const resolved = await resolveDuplicateUsia(duplicates);
    if (!resolved) return;
    const { pengisianToDelete, balitaToSkip } = resolved;
    const idOrangTua = await saveOrangTuaData();
    const { pengisianIds } = await saveBalitaAndPengisian(idOrangTua, allAnswers, pengisianToDelete, balitaToSkip);
    alert('Data berhasil disimpan! Terima kasih atas partisipasi Anda.');
    updateProgressbar(4);
    await sendConsolidatedEmail(pengisianIds);
    const idParams = pengisianIds.map(id => `id=${id}`).join('&');
    window.location.replace(`/analysis.html?${idParams}`);
  } catch (error) {
    console.error('Error submitting kuesioner:', error);
    alert('Gagal menyimpan data. Silahkan coba lagi.');
  }
}

/*
 * MENGUMPULKAN SELURUH JAWABAN KUESIONER
 * Alur   :
 *   1. Mengambil jawaban variabel umum dan jawaban variabel yang diisi untuk setiap balita.
 *   2. Menyusunnya menjadi satu array.
 * Output : Array jawaban lengkap beserta ID item, ID skala, dan indeks balita.
 */
function collectAllAnswers() {
  const allAnswers = [];
  GENERAL_VARIABLES.forEach(variabelId => {
    kuesionerData.filter(q => q.id_variabel === variabelId).forEach(question => {
      const selectedRadio = document.querySelector(`input[name="q_general_${question.id_item}"]:checked`);
      if (selectedRadio) {
        allAnswers.push({ id_item: question.id_item, id_skala: parseInt(selectedRadio.value) });
      }
    });
  });
  balitaData.forEach((balita, balitaIndex) => {
    REPEATED_VARIABLES.forEach(variabelId => {
      kuesionerData.filter(q => q.id_variabel === variabelId).forEach(question => {
        const selectedRadio = document.querySelector(`input[name="q_${balitaIndex}_${question.id_item}"]:checked`);
        if (selectedRadio) {
          allAnswers.push({ id_item: question.id_item, id_skala: parseInt(selectedRadio.value), balita_index: balitaIndex });
        }
      });
    });
  });
  return allAnswers;
}

/*
 * MENGHITUNG JUMLAH JAWABAN YANG DIHARAPKAN
 * Alur   : Menghitung jumlah pertanyaan umum dan pertanyaan yang berulang untuk setiap balita berdasarkan data kuesioner yang dimuat.
 * Output : Jumlah total jawaban yang harus tersedia sebelum pengiriman.
 */
function getExpectedAnswerCount() {
  const totalGeneralQuestions = kuesionerData.filter(q => GENERAL_VARIABLES.includes(q.id_variabel)).length;
  const totalRepeatedQuestions = kuesionerData.filter(q => REPEATED_VARIABLES.includes(q.id_variabel)).length;
  return totalGeneralQuestions + (balitaData.length * totalRepeatedQuestions);
}

/*
 * MEMERIKSA DUPLIKASI PENGISIAN BERDASARKAN USIA
 * Alur   :
 *   1. Memeriksa setiap balita yang telah terdaftar melalui endpoint server.
 *   2. Menentukan apakah pengisian pada usia saat ini sudah pernah dilakukan.
 * Output : Array balita yang memiliki pengisian pada usia yang sama.
 */
async function findDuplicateUsia() {
  const duplicates = [];
  for (let i = 0; i < balitaData.length; i++) {
    const balita = balitaData[i];
    if (!balita.existing_id) continue;
    try {
      const checkResp = await fetch(`/questionnaire/pengisian/check-usia/${balita.existing_id}`);
      if (!checkResp.ok) continue;
      const checkData = await checkResp.json();
      if (checkData.has_duplicate) duplicates.push({ index: i, nama: balita.nama, checkData });
    } catch (e) {
      console.error('Gagal memeriksa duplikasi usia:', e);
    }
  }
  return duplicates;
}

/*
 * MENANGANI DUPLIKASI PENGISIAN BERDASARKAN USIA
 * Alur   :
 *   1. Menerima daftar duplikasi.
 *   2. Menampilkan konfirmasi sesuai jumlah balita.
 *   3. Menentukan data lama yang akan dihapus atau balita yang dilewati berdasarkan pilihan pengguna.
 * Output : Daftar pengisian yang perlu dihapus dan balita yang tidak dikirim.
 */
async function resolveDuplicateUsia(duplicates) {
  const pengisianToDelete = {};
  const balitaToSkip = new Set();
  if (duplicates.length === 0) return { pengisianToDelete, balitaToSkip };
  if (balitaData.length === 1) {
    const dup = duplicates[0];
    const lanjutkan = await confirmDuplicateUsia(dup.nama, dup.checkData);
    if (!lanjutkan) {
      const params = new URLSearchParams({
        isi_lagi_notice: '1',
        nama_balita: dup.nama || '',
        next_fill_date: formatTanggalIndo(dup.checkData.next_fill_date) || '',
        next_fill_age: formatUsiaBulan(dup.checkData.next_fill_age)
      });
      window.location.href = `/?${params.toString()}`;
      return null;
    }
    pengisianToDelete[dup.index] = dup.checkData.duplicate.id_pengisian;
    return { pengisianToDelete, balitaToSkip };
  }
  const allDuplicated = duplicates.length === balitaData.length;
  const choice = await confirmMultiDuplicateUsia(duplicates, allDuplicated);
  if (choice === 'cancel') {
    window.location.href = '/';
    return null;
  }
  if (choice === 'all') {
    duplicates.forEach(dup => { pengisianToDelete[dup.index] = dup.checkData.duplicate.id_pengisian; });
    return { pengisianToDelete, balitaToSkip };
  }
  duplicates.forEach(dup => balitaToSkip.add(dup.index));
  if (balitaToSkip.size === balitaData.length) {
    alert('Semua balita sudah pernah dianalisis pada umur saat ini, sehingga tidak ada data yang dikirim.');
    window.location.href = '/';
    return null;
  }
  return { pengisianToDelete, balitaToSkip };
}

/*
 * MENGONFIRMASI DUPLIKASI USIA SATU BALITA
 * Alur   :
 *   1. Menampilkan informasi pengisian sebelumnya.
 *   2. Menghentikan sementara overlay submit.
 *   3. Menunggu pilihan pengguna untuk mengganti atau membatalkan pengisian.
 * Output : Promise menghasilkan true jika pengguna melanjutkan dan false jika  pengguna membatalkan.
 */
function confirmDuplicateUsia(namaBalita, checkData) {
  return new Promise((resolve) => {
    const modalEl = document.getElementById('duplicateUsiaModal');
    const textEl = document.getElementById('duplicateUsiaText');
    const yaBtn = document.getElementById('duplicateUsiaYaBtn');
    const tidakBtn = document.getElementById('duplicateUsiaTidakBtn');
    const tanggalLama = formatTanggalIndo(checkData?.duplicate?.tanggal_pengisian) || '-';
    const usia = formatUsiaBulan(checkData?.age_months_now);
    textEl.innerHTML = `Balita <strong>${escapeHtml(namaBalita)}</strong> sudah pernah melakukan pengisian pada tanggal <strong>${tanggalLama}</strong> untuk usia <strong>${usia}</strong>. Jika Anda melanjutkan, data pengisian pada tanggal tersebut akan dihapus dan digantikan dengan data pengisian yang baru. <strong>Apakah Anda yakin ingin melanjutkan?</strong>`;
    const modalInstance = new bootstrap.Modal(modalEl, { backdrop: 'static', keyboard: false });
    const submitOverlayEl = document.getElementById('submitOverlay');
    const overlayWasActive = !!(submitOverlayEl && submitOverlayEl.classList.contains('active'));
    if (overlayWasActive) submitOverlayEl.classList.remove('active');
    // Mengambil overlay pemulihan
    const restoreOverlay = () => {
      if (overlayWasActive && submitOverlayEl) submitOverlayEl.classList.add('active');
    };
    let resolved = false;
    // Membersihkan event modal
    const cleanup = () => {
      yaBtn.removeEventListener('click', onYa);
      tidakBtn.removeEventListener('click', onTidak);
      modalEl.removeEventListener('hidden.bs.modal', onHidden);
    };
    // Menangani pilihan Ya
    const onYa = () => {
      resolved = true;
      modalInstance.hide();
      cleanup();
      restoreOverlay();
      resolve(true);
    };
    // Menangani pilihan Tidak
    const onTidak = () => {
      resolved = true;
      modalInstance.hide();
      cleanup();
      resolve(false);
    };
    // Menangani event modal ditutup
    const onHidden = () => {
      cleanup();
      if (!resolved) {
        restoreOverlay();
        resolve(false);
      }
    };
    yaBtn.addEventListener('click', onYa);
    tidakBtn.addEventListener('click', onTidak);
    modalEl.addEventListener('hidden.bs.modal', onHidden, { once: true });
    modalInstance.show();
  });
}

/*
 * MENGONFIRMASI DUPLIKASI USIA BEBERAPA BALITA
 * Alur   :
 *   1. Menampilkan daftar balita yang telah dianalisis pada usia yang sama.
 *   2. Menunggu pengguna memilih: memperbarui semua, mengirim hanya yang belum dianalisis, atau membatalkan.
 * Output : Promise menghasilkan pilihan "all", "partial", atau "cancel".
 */
function confirmMultiDuplicateUsia(duplicates, allDuplicated) {
  return new Promise((resolve) => {
    const modalEl = document.getElementById('multiDuplicateUsiaModal');
    const titleEl = document.getElementById('multiDuplicateUsiaModalTitle');
    const introEl = document.getElementById('multiDuplicateUsiaIntroText');
    const listEl = document.getElementById('multiDuplicateUsiaList');
    const kirimGantiBtn = document.getElementById('multiDuplicateKirimGantiBtn');
    const kirimBelumBtn = document.getElementById('multiDuplicateKirimBelumBtn');
    const batalkanBtn = document.getElementById('multiDuplicateBatalkanBtn');
    kirimBelumBtn.style.display = allDuplicated ? 'none' : '';
    titleEl.textContent = allDuplicated
      ? 'Semua Balita Sudah Pernah Dianalisis'
      : 'Beberapa Balita Sudah Pernah Dianalisis';
    introEl.textContent = allDuplicated
      ? 'Semua balita sudah dianalisis pada umur yang sama dengan umur mereka saat ini:'
      : 'Beberapa balita sudah dianalisis pada umur yang sama dengan umur mereka saat ini:';
    listEl.innerHTML = duplicates.map(dup => {
      const tanggalLama = formatTanggalIndo(dup.checkData?.duplicate?.tanggal_pengisian) || '-';
      const usia = formatUsiaBulan(dup.checkData?.age_months_now);
      return `<li><strong>${escapeHtml(dup.nama)}</strong> &mdash; sudah diisi pada ${tanggalLama} untuk usia ${usia}</li>`;
    }).join('');
    const modalInstance = new bootstrap.Modal(modalEl, { backdrop: 'static', keyboard: false });
    const submitOverlayEl = document.getElementById('submitOverlay');
    const overlayWasActive = !!(submitOverlayEl && submitOverlayEl.classList.contains('active'));
    if (overlayWasActive) submitOverlayEl.classList.remove('active');
    // Mengambil overlay pemulihan
    const restoreOverlay = () => {
      if (overlayWasActive && submitOverlayEl) submitOverlayEl.classList.add('active');
    };
    let resolved = false;
    // Membersihkan event modal
    const cleanup = () => {
      kirimGantiBtn.removeEventListener('click', onKirimGanti);
      kirimBelumBtn.removeEventListener('click', onKirimBelum);
      batalkanBtn.removeEventListener('click', onBatalkan);
      modalEl.removeEventListener('hidden.bs.modal', onHidden);
    };
    // Menangani pilihan kirim dan ganti
    const onKirimGanti = () => {
      resolved = true;
      modalInstance.hide();
      cleanup();
      restoreOverlay();
      resolve('all');
    };
    // Menangani pilihan kirim nanti
    const onKirimBelum = () => {
      resolved = true;
      modalInstance.hide();
      cleanup();
      restoreOverlay();
      resolve('partial');
    };
    // Menangani pembatalan
    const onBatalkan = () => {
      resolved = true;
      modalInstance.hide();
      cleanup();
      resolve('cancel');
    };
    // Menangani event modal ditutup
    const onHidden = () => {
      cleanup();
      if (!resolved) {
        restoreOverlay();
        resolve('cancel');
      }
    };
    kirimGantiBtn.addEventListener('click', onKirimGanti);
    kirimBelumBtn.addEventListener('click', onKirimBelum);
    batalkanBtn.addEventListener('click', onBatalkan);
    modalEl.addEventListener('hidden.bs.modal', onHidden, { once: true });
    modalInstance.show();
  });
}

/*
 * MEMBANGUN MODAL KONFIRMASI DUPLIKASI USIA
 * Alur   : Membuat elemen modal untuk menampilkan informasi bahwa pengisian pada usia balita yang sama telah ditemukan.
 * Output : Elemen modal duplikasi usia siap ditampilkan.
 */
const duplicateUsiaModalEl = document.createElement('div');

duplicateUsiaModalEl.innerHTML = `
  <div class="modal fade" id="duplicateUsiaModal" tabindex="-1" aria-hidden="true" data-bs-backdrop="static" data-bs-keyboard="false">
    <div class="modal-dialog modal-lg modal-dialog-centered">
      <div class="modal-content u-br-15px_bd-none_bs-0-10px-30px-rgba-0-0-0-0">
        <div class="modal-header u-babcc695">
          <h5 class="modal-title u-7743785a">
            Pengisian Sudah Pernah Dilakukan
          </h5>
        </div>
        <div class="modal-body" style="padding: 1.75rem 1.5rem;">
          <p id="duplicateUsiaText" style="margin-bottom: 0;"></p>
        </div>
        <div class="modal-footer u-p-1-5rem-2rem_jc-center_fw2-wrap_gap-10px">
          <button type="button" class="btn u-42e2db19" id="duplicateUsiaYaBtn">Ya, Lanjutkan &amp; Ganti</button>
          <button type="button" class="btn btn-outline-secondary u-br-25px_p-10px-30px_fw-500" id="duplicateUsiaTidakBtn">Tidak</button>
        </div>
      </div>
    </div>
  </div>
`;

/*
 * MENAMBAHKAN MODAL DUPLIKASI USIA KE HALAMAN
 * Alur   : Elemen modal duplikasi usia dimasukkan ke dalam body dokumen.
 * Output : Modal duplikasi usia tersedia pada DOM.
 */
document.body.appendChild(duplicateUsiaModalEl);

/*
 * MEMBANGUN MODAL KONFIRMASI DUPLIKASI BEBERAPA BALITA
 * Alur   : Membuat elemen modal untuk menangani kondisi beberapa balita memiliki pengisian pada usia yang sama.
 * Output : Elemen modal duplikasi beberapa balita siap digunakan.
 */
const multiDuplicateUsiaModalEl = document.createElement('div');

multiDuplicateUsiaModalEl.innerHTML = `
  <div class="modal fade" id="multiDuplicateUsiaModal" tabindex="-1" aria-hidden="true" data-bs-backdrop="static" data-bs-keyboard="false">
    <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
      <div class="modal-content u-br-15px_bd-none_bs-0-10px-30px-rgba-0-0-0-0">
        <div class="modal-header u-babcc695">
          <h5 class="modal-title u-7743785a" id="multiDuplicateUsiaModalTitle">
            Beberapa Balita Sudah Pernah Dianalisis
          </h5>
        </div>
        <div class="modal-body" style="padding: 1.75rem 1.5rem;">
          <p id="multiDuplicateUsiaIntroText" style="margin-bottom: 0.75rem;">Beberapa balita sudah pernah dianalisis pada umur yang sama dengan umur mereka saat ini:</p>
          <ul id="multiDuplicateUsiaList" style="margin-bottom: 1rem; padding-left: 1.25rem;"></ul>
        </div>
        <div class="modal-footer u-p-1-5rem-2rem_jc-center_fw2-wrap_gap-10px">
          <button type="button" class="btn" id="multiDuplicateKirimGantiBtn" style="border-radius: 25px; padding: 10px 20px; background-color: #EAA0A3; border-color: #EAA0A3; color: white; font-weight: 500;">Kirim Semua &amp; Perbarui yang Sudah Dianalisis</button>
          <button type="button" class="btn kuesioner-btn-outline-pink" id="multiDuplicateKirimBelumBtn" style="border-radius: 25px; padding: 10px 20px; font-weight: 500;">Kirim Hanya yang Belum Dianalisis</button>
          <button type="button" class="btn btn-outline-secondary" id="multiDuplicateBatalkanBtn" style="border-radius: 25px; padding: 10px 20px; font-weight: 500;">Batalkan Semua</button>
        </div>
      </div>
    </div>
  </div>
`;

/*
 * MENAMBAHKAN MODAL DUPLIKASI BEBERAPA BALITA KE HALAMAN
 * Alur   : Elemen modal yang telah dibangun dimasukkan ke dalam body dokumen.
 * Output : Modal tersedia pada DOM dan dapat ditampilkan saat diperlukan.
 */
document.body.appendChild(multiDuplicateUsiaModalEl);

/*
 * MENYIMPAN DATA ORANG TUA
 * Alur   :
 *   1. Mengambil data orang tua.
 *   2. Memperbarui data yang sudah terdaftar atau membuat data orang tua baru melalui server.
 * Output : ID orang tua yang digunakan untuk proses penyimpanan berikutnya.
 */
async function saveOrangTuaData() {
  const orangTuaData = getOrangTuaData();
  if (existingParentData) {
    const updateData = { ...orangTuaData };
    delete updateData.tanggal_lahir;
    delete updateData.email;
    await submitJSON(`/questionnaire/identitas_orang_tua/${existingParentData.parent.id_orang_tua}`, 'PUT', updateData, 'update orang tua data');
    return existingParentData.parent.id_orang_tua;
  }
  const orangTuaResult = await submitJSON('/questionnaire/identitas_orang_tua', 'POST', orangTuaData, 'submit orang tua data');
  return orangTuaResult.id_orang_tua;
}

/*
 * MENYIMPAN DATA BALITA DAN PENGISIAN
 * Alur   :
 *   1. Memproses setiap balita yang tidak dilewati.
 *   2. Membuat data balita baru jika diperlukan.
 *   3. Menghapus pengisian lama jika dipilih untuk diperbarui.
 *   4. Menyimpan pengisian dan jawaban ke server.
 * Output : Array ID pengisian yang berhasil disimpan.
 */
async function saveBalitaAndPengisian(idOrangTua, allAnswers, pengisianToDelete, balitaToSkip) {
  const pengisianIds = [];
  for (let i = 0; i < balitaData.length; i++) {
    if (balitaToSkip.has(i)) continue;
    const balita = balitaData[i];
    let idBalita = balita.existing_id;
    if (!idBalita) {
      const balitaPayload = {
        nama_balita: balita.nama,
        tanggal_lahir: balita.tanggal_lahir,
        jenis_kelamin: balita.jenis_kelamin,
        id_orang_tua: idOrangTua
      };
      const balitaResult = await submitJSON('/questionnaire/identitas_balita', 'POST', balitaPayload, 'submit balita data');
      idBalita = balitaResult.id_balita;
    }
    const balitaAnswers = allAnswers.filter(answer => answer.balita_index === undefined || answer.balita_index === i);
    if (pengisianToDelete[i]) {
      try {
        const deleteResponse = await fetch(`/questionnaire/pengisian/${pengisianToDelete[i]}`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id_orang_tua: idOrangTua })
        });
        if (!deleteResponse.ok) {
          const errorData = await deleteResponse.json().catch(() => ({}));
          throw new Error(errorData.error || 'Gagal menghapus pengisian lama');
        }
      } catch (e) {
        console.error('Gagal menghapus pengisian lama:', e);
      }
    }
    const pengisianPayload = {
      id_balita: idBalita,
      tb_balita: balita.tinggi_badan,
      bb_balita: balita.berat_badan,
      details: balitaAnswers
    };
    const pengisianResult = await submitJSON('/questionnaire/pengisian', 'POST', pengisianPayload, 'submit pengisian data');
    pengisianIds.push(pengisianResult.id_pengisian);
  }
  return { pengisianIds };
}

/*
 * MENGIRIM EMAIL HASIL PENGISIAN
 * Alur   :
 *   1. Mengambil email orang tua dan ID pengisian yang berhasil disimpan.
 *   2. Mengirimkannya ke endpoint email hasil pengisian.
 * Output :
 *   1. Permintaan pengiriman email hasil dikirim ke server.
 *   2. Kegagalan dicatat pada console tanpa menghentikan proses utama.
 */
async function sendConsolidatedEmail(pengisianIds) {
  try {
    const orangTuaData = getOrangTuaData();
    await fetch('/questionnaire/pengisian/send-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pengisian_ids: pengisianIds,
        email: orangTuaData.email
      })
    });
  } catch (emailError) {
    console.error('Failed to send consolidated email:', emailError);
  }
}