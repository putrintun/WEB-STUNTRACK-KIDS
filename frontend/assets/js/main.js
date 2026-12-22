// ==========================================
// SECTION: Global State
// ==========================================
let currentDateInput = null; // input tanggal yang sedang aktif dipakai datepicker
let currentDate = new Date();

// ==========================================
// SECTION: Escape HTML
// ==========================================
/*
 * MENGAMANKAN TEKS SEBELUM DISISIPKAN KE HTML
 * Alur   :
 *   1. Menerima nilai apa pun (nama, email, dan data isian pengguna lainnya).
 *   2. Mengubahnya menjadi string.
 *   3. Mengganti karakter khusus HTML (& < > " ') dengan entitas yang aman.
 * Output : Teks yang aman dipakai pada innerHTML maupun pada nilai atribut HTML.
 * Guna   : analysis.js dan questionnaire.js (setiap data isian pengguna yang ditampilkan lewat innerHTML).
 */
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

// ==========================================
// SECTION: Navigation & Scroll UI
// ==========================================
(function () {
  "use strict";
  /*
   * EFEK HEADER SAAT HALAMAN DIGULIR
   * Alur   :
   *   1. Dipanggil saat halaman selesai dimuat atau tiap kali halaman digulir.
   *   2. Mengecek posisi gulir saat ini.
   * Output :
   *   1. Header mendapat efek "scrolled" kalau sudah digulir lebih dari 100px.
   *   2. Efek dilepas kalau belum digulir sejauh itu.
   */
  function toggleScrolled() {
    const selectBody = document.querySelector('body');
    const selectHeader = document.querySelector('#header');
    if (!selectBody || !selectHeader) return;
    if (!selectHeader.classList.contains('scroll-up-sticky') && !selectHeader.classList.contains('sticky-top') && !selectHeader.classList.contains('fixed-top')) return;
    window.scrollY > 100 ? selectBody.classList.add('scrolled') : selectBody.classList.remove('scrolled');
  }
  document.addEventListener('scroll', toggleScrolled);
  window.addEventListener('load', toggleScrolled);
  const mobileNavToggleBtn = document.querySelector('.mobile-nav-toggle');

  /*
   * BUKA/TUTUP MENU MOBILE
   * Alur   : Dipanggil saat tombol ikon menu (hamburger) ditekan.
   * Output :
   *   1. Menu navigasi mobile terbuka atau tertutup.
   *   2. Ikon berganti antara hamburger dan silang (X).
   */
  function mobileNavToogle() {
    document.querySelector('body').classList.toggle('mobile-nav-active');
    mobileNavToggleBtn.classList.toggle('bi-list');
    mobileNavToggleBtn.classList.toggle('bi-x');
  }
  if (mobileNavToggleBtn) {
    mobileNavToggleBtn.addEventListener('click', mobileNavToogle);

  }
  /*
   * MENUTUP MENU MOBILE OTOMATIS SAAT MEMILIH LINK
   * Alur   : Pengguna mengklik salah satu link di dalam menu navigasi.
   * Output : Jika menu mobile sedang terbuka, menu langsung tertutup supaya
   *          halaman tujuan terlihat.
   */
  document.querySelectorAll('#navmenu a').forEach(navmenu => {
    navmenu.addEventListener('click', () => {
      if (document.querySelector('.mobile-nav-active')) {
        mobileNavToogle();
      }
    });
  });

  /*
   * BUKA/TUTUP SUBMENU (DROPDOWN) DI NAVIGASI
   * Alur   : Pengguna mengklik menu yang punya submenu (tombol panah dropdown).
   * Output :
   *   1. Daftar submenu tampil atau tersembunyi.
   *   2. Klik ini tidak ikut memicu aksi menu lain.
   */
  document.querySelectorAll('.navmenu .toggle-dropdown').forEach(navmenu => {
    navmenu.addEventListener('click', function (e) {
      e.preventDefault();
      this.parentNode.classList.toggle('active');
      this.parentNode.nextElementSibling.classList.toggle('dropdown-active');
      e.stopImmediatePropagation();
    });
  });
  let scrollTop = document.querySelector('.scroll-top');

  /*
   * TOMBOL "KEMBALI KE ATAS" - STATUS TAMPIL
   * Alur   :
   *   1. Dipanggil saat halaman dimuat dan tiap kali digulir.
   *   2. Mengecek posisi gulir saat ini.
   * Output :
   *   1. Tombol muncul kalau sudah digulir jauh (>100px).
   *   2. Tombol tersembunyi kalau belum digulir sejauh itu.
   */
  function toggleScrollTop() {
    if (scrollTop) {
      window.scrollY > 100 ? scrollTop.classList.add('active') : scrollTop.classList.remove('active');
    }
  }
  if (scrollTop) {
    scrollTop.addEventListener('click', (e) => {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
  window.addEventListener('load', toggleScrollTop);
  document.addEventListener('scroll', toggleScrollTop);

  /*
   * ANIMASI MUNCUL SAAT SCROLL (AOS)
   * Alur   : Dipanggil begitu halaman selesai dimuat.
   * Output :
   *   1. Pustaka animasi AOS dinyalakan.
   *   2. Elemen-elemen di halaman muncul dengan animasi halus saat mulai terlihat di layar.
   */
  function aosInit() {
    if (typeof AOS === 'undefined') return;
    AOS.init({
      duration: 600,
      easing: 'ease-in-out',
      once: true,
      mirror: false
    });
  }
  window.addEventListener('load', aosInit);

  /*
   * LOMPAT OTOMATIS KE BAGIAN HALAMAN SESUAI LINK
   * Alur   :
   *   1. Dipanggil saat halaman selesai dimuat.
   *   2. Mengecek apakah alamat URL menunjuk ke bagian tertentu, misalnya
   *      "...#tentang".
   * Output : Kalau bagian itu ada di halaman, tampilan otomatis digulir halus ke
   *          sana tanpa menabrak header.
   */
  window.addEventListener('load', function (e) {
    if (window.location.hash) {
      if (document.querySelector(window.location.hash)) {
        setTimeout(() => {
          let section = document.querySelector(window.location.hash);
          let scrollMarginTop = getComputedStyle(section).scrollMarginTop;
          window.scrollTo({
            top: section.offsetTop - parseInt(scrollMarginTop),
            behavior: 'smooth'
          });
        }, 100);
      }
    }
  });

  let navmenulinks = document.querySelectorAll('.navmenu a');
  
  /*
   * MENANDAI MENU YANG SEDANG AKTIF SESUAI SCROLL
   * Alur   :
   *   1. Dipanggil saat halaman dimuat dan tiap kali digulir.
   *   2. Membandingkan posisi gulir saat ini dengan posisi tiap bagian
   *      halaman.
   * Output :
   *   1. Link menu yang sesuai bagian yang sedang terlihat diberi tanda
   *      "aktif".
   *   2. Link menu lainnya dihapus tanda aktifnya.
   */
  function navmenuScrollspy() {
    navmenulinks.forEach(navmenulink => {
      if (!navmenulink.hash) return;
      let section = document.querySelector(navmenulink.hash);
      if (!section) return;
      let position = window.scrollY + 200;
      if (position >= section.offsetTop && position <= (section.offsetTop + section.offsetHeight)) {
        document.querySelectorAll('.navmenu a.active').forEach(link => link.classList.remove('active'));
        navmenulink.classList.add('active');
      } else {
        navmenulink.classList.remove('active');
      }
    });
  }
  window.addEventListener('load', navmenuScrollspy);
  document.addEventListener('scroll', navmenuScrollspy);

  /*
   * BUKA/TUTUP JAWABAN FAQ
   * Alur   : Pengguna mengklik judul pertanyaan FAQ.
   * Output :
   *   1. Jawaban FAQ tampil kalau tadinya tertutup.
   *   2. Jawaban FAQ tersembunyi kalau tadinya terbuka.
   */
  document.querySelectorAll('.faq-item h3, .faq-item .faq-toggle').forEach((faqItem) => {
    faqItem.addEventListener('click', () => {
      faqItem.parentNode.classList.toggle('faq-active');
    });
  });

})();

// ==========================================
// SECTION: Date & Age Utilities
// ==========================================
/*
 * MEMBUAT TANGGAL YANG DIPASTIKAN VALID
 * Alur   : Menerima angka tahun, bulan, dan tanggal.
 * Output :
 *   1. Mengembalikan objek Date kalau kombinasinya benar-benar ada di kalender.
 *   2. Mengembalikan kosong (null) kalau tidak (misalnya 31 Februari).
 */
function createValidDate(year, month, day) {
  const date = new Date(year, month, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

/*
 * MENGUBAH TEKS TANGGAL JADI OBJEK DATE
 * Alur   :
 *   1. Menerima teks tanggal.
 *   2. Mencocokkan teks dengan format ISO, misalnya "2026-09-09".
 *   3. Jika belum cocok, mencocokkan dengan format Indonesia, misalnya "9 September 2026".
 *   4. Jika belum cocok, mencocokkan dengan format garis miring, misalnya "9/9/2026".
 * Output :
 *   1. Mengembalikan objek Date kalau formatnya cocok.
 *   2. Mengembalikan kosong (null) kalau tidak dikenali.
 */
function parseDate(dateString) {
  if (!dateString || typeof dateString !== 'string') return null;
  const value = dateString.trim();
  if (!value) return null;
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  if (isoMatch) {
    return createValidDate(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
  }
  const indoMatch = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(value);
  if (indoMatch) {
    const monthNames = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];
    const monthIndex = monthNames.findIndex(
      month => month.toLowerCase() === indoMatch[2].toLowerCase()
    );
    if (monthIndex !== -1) {
      return createValidDate(Number(indoMatch[3]), monthIndex, Number(indoMatch[1]));
    }
  }
  const slashMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(value);
  if (slashMatch) {
    const year = slashMatch[3].length === 2 ? 2000 + Number(slashMatch[3]) : Number(slashMatch[3]);
    return createValidDate(year, Number(slashMatch[2]) - 1, Number(slashMatch[1]));
  }
  return null;
}

/*
 * MENGAMBIL TANGGAL HARI INI
 * Alur   :
 *   1. Mengambil tanggal & waktu saat ini.
 *   2. Menolkan jamnya (00:00:00).
 * Output : Mengembalikan objek Date untuk hari ini dengan jam sudah dinolkan,
 *          supaya gampang dibandingkan dengan tanggal lain.
 */
function getToday() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
}

/*
 * MENGUBAH TANGGAL KE FORMAT INDONESIA
 * Alur   : Menerima tanggal berupa objek Date atau teks.
 * Output : Mengembalikan teks tanggal format Indonesia, misalnya "9 September
 *          2026".
 */
function formatTanggalIndo(dateInput) {
  if (!dateInput || dateInput === 'N/A') return 'N/A';
  const date = dateInput instanceof Date ? dateInput : parseDate(String(dateInput));
  if (!date || Number.isNaN(date.getTime())) return dateInput;
  const monthNames = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];
  return `${date.getDate()} ${monthNames[date.getMonth()]} ${date.getFullYear()}`;
}

/*
 * MENGHITUNG USIA BALITA DALAM BULAN
 * Alur   : Menerima tanggal lahir dan tanggal pengukuran.
 * Output :
 *   1. Mengembalikan usia dalam bulan (dibatasi 0-60 bulan).
 *   2. Kosong (null) kalau salah satu tanggal tidak valid.
 */
function ageInMonthsFromDates(birthDateStr, measureDateStr) {
  const birth = new Date(birthDateStr);
  const measure = new Date(measureDateStr);
  if (isNaN(birth) || isNaN(measure)) return null;
  let months = (measure.getFullYear() - birth.getFullYear()) * 12 + (measure.getMonth() - birth.getMonth());
  return Math.max(0, Math.min(60, months));
}

// ==========================================
// SECTION: Shared UI Utilities
// ==========================================
/*
 * MENYALAKAN TOOLTIP (KETERANGAN SAAT DIHOVER)
 * Alur   : Dipanggil setelah bagian halaman tertentu selesai dibuat/diperbarui (menerima elemen pembatas pencarian, atau seluruh halaman kalau tidak diisi).
 * Output : Elemen-elemen yang butuh tooltip akan menampilkan keterangan kecil saat kursor diarahkan ke atasnya.
 */
function initTooltips(root) {
  const scope = root || document;
  scope.querySelectorAll('[data-bs-toggle="tooltip"]').forEach(el => {
    if (typeof bootstrap !== 'undefined' && !bootstrap.Tooltip.getInstance(el)) {
      new bootstrap.Tooltip(el);
    }
  });
}

// ==========================================
// SECTION: Datepicker
// ==========================================
/*
 * KUMPULAN ELEMEN DATEPICKER DI HALAMAN
 * Alur   : Mencari elemen-elemen datepicker (modal, tombol, dropdown, dsb) berdasarkan id-nya di halaman.
 * Output : Mengembalikan satu objek berisi semua elemen itu, supaya fungsi lain tinggal pakai tanpa mencari ulang satu per satu.
 */
function getDatepickerElements() {
  return {
    modal: document.getElementById('datepicker-modal'),
    overlay: document.getElementById('datepicker-overlay'),
    prevMonth: document.getElementById('prev-month'),
    nextMonth: document.getElementById('next-month'),
    monthSelect: document.getElementById('datepicker-month'),
    yearSelect: document.getElementById('datepicker-year'),
    days: document.getElementById('datepicker-days'),
    cancel: document.getElementById('datepicker-cancel')
  };
}

/*
 * MEMBATASI BULAN YANG DITAMPILKAN DATEPICKER
 * Alur   : Mengecek bulan/tahun yang sedang ditampilkan datepicker saat ini.
 * Output : Bulan itu dipaksa tetap berada di antara Januari 1900 dan bulan yang sedang berjalan (tidak boleh kurang atau lebih dari itu).
 */
function clampCurrentDateToToday() {
  const today = getToday();
  const firstAllowedDate = new Date(1900, 0, 1);
  const currentMonth = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
  if (currentMonth < firstAllowedDate) {
    currentDate = firstAllowedDate;
  } else if (currentMonth > new Date(today.getFullYear(), today.getMonth(), 1)) {
    currentDate = new Date(today.getFullYear(), today.getMonth(), 1);
  }
}

/*
 * MENGGAMBAR ULANG TAMPILAN KALENDER
 * Alur   : Dipanggil setiap kali kalender perlu diperbarui, misalnya setelah ganti bulan/tahun.
 * Output : Dropdown bulan/tahun dan kotak-kotak tanggal di kalender digambar ulang sesuai bulan yang sedang aktif.
 */
function renderCalendar() {
  const elements = getDatepickerElements();
  if (!elements.monthSelect || !elements.yearSelect || !elements.days) return;
  const monthNames = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];
  const today = getToday();
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth();
  clampCurrentDateToToday();
  elements.monthSelect.innerHTML = '';
  monthNames.forEach((month, index) => {
    const option = document.createElement('option');
    option.value = index;
    option.textContent = month;
    option.selected = index === currentDate.getMonth();
    option.disabled = currentDate.getFullYear() === currentYear && index > currentMonth;
    elements.monthSelect.appendChild(option);
  });
  elements.yearSelect.innerHTML = '';
  for (let year = currentYear; year >= 1900; year--) {
    const option = document.createElement('option');
    option.value = year;
    option.textContent = year;
    option.selected = year === currentDate.getFullYear();
    elements.yearSelect.appendChild(option);
  }
  elements.days.innerHTML = '';
  const firstDay = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
  const lastDay = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0);
  const selectedDate = currentDateInput ? parseDate(currentDateInput.value) : null;
  const leadingDays = firstDay.getDay();
  const totalCells = 42;
  for (let index = leadingDays - 1; index >= 0; index--) {
    const day = new Date(currentDate.getFullYear(), currentDate.getMonth(), -index);
    appendDayElement(elements.days, day, true);
  }
  for (let day = 1; day <= lastDay.getDate(); day++) {
    const date = new Date(currentDate.getFullYear(), currentDate.getMonth(), day);
    const isDisabled = date > today;
    const isSelected = selectedDate && date.toDateString() === selectedDate.toDateString();
    const isToday = date.toDateString() === today.toDateString();
    appendDayElement(elements.days, date, isDisabled, isSelected, isToday);
  }
  const renderedCells = leadingDays + lastDay.getDate();
  for (let day = 1; renderedCells + day <= totalCells; day++) {
    const date = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, day);
    appendDayElement(elements.days, date, true);
  }
}

/*
 * SATU KOTAK TANGGAL DI KALENDER
 * Alur   : Dibuat satu per satu untuk tiap tanggal di kalender (menerima tanggal & status disabled/selected/today).
 * Output :
 *   1. Elemen tombol tanggal ditambahkan ke kalender.
 *   2. Kalau kotak ini boleh diklik dan diklik, input tanggal otomatis terisi.
 *   3. Kalender langsung tertutup setelah tanggal dipilih.
 */
function appendDayElement(container, date, disabled = false, selected = false, today = false) {
  const dayElement = document.createElement('button');
  dayElement.type = 'button';
  dayElement.className = 'day';
  dayElement.textContent = date.getDate();
  dayElement.setAttribute('aria-label', formatTanggalIndo(date));
  if (disabled) {
    dayElement.classList.add('disabled');
    dayElement.disabled = true;
  } else {
    dayElement.addEventListener('click', () => {
      if (!currentDateInput) return;
      currentDateInput.value = formatTanggalIndo(date);
      currentDateInput.dispatchEvent(new Event('input', { bubbles: true }));
      currentDateInput.dispatchEvent(new Event('change', { bubbles: true }));
      hideDatepicker();
    });
  }
  if (selected) dayElement.classList.add('selected');
  if (today) dayElement.classList.add('today');
  container.appendChild(dayElement);
}

/*
 * MENUTUP KALENDER DATEPICKER
 * Alur   : Dipanggil saat pengguna selesai atau membatalkan pemilihan tanggal.
 * Output :
 *   1. Modal kalender disembunyikan.
 *   2. Tanda "datepicker terbuka" di body dilepas.
 *   3. Input yang tadi aktif dilupakan.
 */
function hideDatepicker() {
  const elements = getDatepickerElements();
  if (!elements.modal) return;
  elements.modal.classList.remove('show');
  elements.modal.style.display = 'none';
  currentDateInput = null;
  document.body.classList.remove('datepicker-open');
}

/*
 * MEMBUKA KALENDER DATEPICKER
 * Alur   :
 *   1. Dipanggil saat pengguna mau memilih tanggal pada sebuah input (menerima elemen input tujuan).
 *   2. Mengambil tanggal awal dari isi input, atau hari ini kalau kosong.
 *   3. Menggambar kalender sesuai tanggal awal itu.
 * Output :
 *   1. Modal kalender muncul di layar.
 *   2. Body halaman ditandai sedang dalam mode datepicker terbuka.
 */
function showDatepicker(input) {
  if (!input) return;
  const elements = getDatepickerElements();
  if (!elements.modal) return;
  currentDateInput = input;
  currentDate = parseDate(input.value) || getToday();
  clampCurrentDateToToday();
  renderCalendar();
  elements.modal.style.display = 'block';
  requestAnimationFrame(() => elements.modal.classList.add('show'));
  document.body.classList.add('datepicker-open');
}

/*
 * MEMASANG SEMUA TOMBOL & AKSI DATEPICKER
 * Alur   :
 *   1. Dijalankan sekali saat halaman siap.
 *   2. Menyiapkan klik pada input tanggal/ikon di halaman untuk membuka  kalender.
 *   3. Menyiapkan tombol bulan sebelumnya/berikutnya.
 *   4. Menyiapkan dropdown pilih bulan/tahun.
 *   5. Menyiapkan tombol batal & klik area luar modal untuk menutup.
 *   6. Menyiapkan tombol Escape di keyboard untuk menutup.
 * Output : Kalender bisa dibuka, digeser bulan/tahunnya, dan ditutup dengan berbagai cara.
 */
function initializeDatepicker() {
  const elements = getDatepickerElements();
  if (!elements.modal || !elements.overlay || !elements.prevMonth || !elements.nextMonth ||
    !elements.monthSelect || !elements.yearSelect || !elements.days || !elements.cancel) {
    return;
  }
  document.addEventListener('click', event => {
    const input = event.target.closest('.date-input');
    const icon = event.target.closest('.input-group-text');
    if (!input && !icon) return;
    const dateInput = input || icon.closest('.input-group')?.querySelector('.date-input');
    if (dateInput) {
      event.preventDefault();
      showDatepicker(dateInput);
    }
  });
  elements.prevMonth.addEventListener('click', () => {
    currentDate = new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1);
    clampCurrentDateToToday();
    renderCalendar();
  });
  elements.nextMonth.addEventListener('click', () => {
    currentDate = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1);
    clampCurrentDateToToday();
    renderCalendar();
  });
  elements.monthSelect.addEventListener('change', event => {
    currentDate = new Date(currentDate.getFullYear(), Number(event.target.value), 1);
    clampCurrentDateToToday();
    renderCalendar();
  });
  elements.yearSelect.addEventListener('change', event => {
    currentDate = new Date(Number(event.target.value), currentDate.getMonth(), 1);
    clampCurrentDateToToday();
    renderCalendar();
  });
  elements.cancel.addEventListener('click', hideDatepicker);
  elements.overlay.addEventListener('click', hideDatepicker);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && elements.modal.classList.contains('show')) {
      hideDatepicker();
    }
  });
}

/*
 * MENYALAKAN DATEPICKER SAAT HALAMAN SIAP
 * Alur   : Dipicu begitu seluruh elemen HTML halaman selesai dimuat (DOMContentLoaded).
 * Output : Semua tombol dan aksi datepicker otomatis terpasang dan siap dipakai.
 */
document.addEventListener('DOMContentLoaded', initializeDatepicker);

// ==========================================
// SECTION: Growth Reference Data
// ==========================================
/*
 * MENGAMBIL DATA REFERENSI PERTUMBUHAN DARI SERVER
 * Alur   : Mengirim permintaan ke server untuk mengambil data standar pertumbuhan WHO.
 * Output :
 *   1. Data disimpan ke variabel global untuk dipakai grafik.
 *   2. Data dikosongkan (null) kalau permintaan gagal.
 */
function fetchGrowthReference() {
  return fetch('/reference/growth-reference')
    .then(res => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then(data => {
      growthReferenceData = data;
      return data;
    })
    .catch(err => {
      console.error("Gagal mengambil growth reference dari backend:", err);
      growthReferenceData = null;
      return null;
    });
}

/*
 * MENGAMBIL REFERENSI LEGENDA GRAFIK DARI SERVER
 * Alur   : Mengirim permintaan ke server untuk mengambil daftar item legenda grafik pertumbuhan (garis SD, median, garis riwayat).
 * Output :
 *   1. Data disimpan ke variabel global untuk dipakai legenda grafik.
 *   2. Data dikosongkan (null) kalau permintaan gagal.
 */
function fetchGrowthChartLegend() {
  return fetch('/reference/growth-chart-legend')
    .then(res => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then(data => {
      growthChartLegendItems = data;
      return data;
    })
    .catch(err => {
      console.error("Gagal mengambil legenda grafik dari backend:", err);
      growthChartLegendItems = null;
      return null;
    });
}

// ==========================================
// SECTION: Growth Reference Calculations
// ==========================================
/*
 * MENCARI NILAI DI ANTARA DUA TITIK DATA REFERENSI
 * Alur   : Menerima jenis kelamin, usia (bulan), dan nama kolom data yang dicari (misalnya 'sd').
 * Output :
 *   1. Mengembalikan nilai hasil perkiraan (interpolasi) di antara dua titik data referensi terdekat.
 *   2. Mengembalikan kosong kalau tidak ditemukan.
 */
function interpolateGrowthField(gender, month, field) {
  const source = growthReferenceData;
  if (!source) return null;
  const data = source[gender] || source["Laki-laki"];
  if (!data || data.length === 0) return null;
  const m = Math.max(0, Math.min(60, month));
  for (let i = 0; i < data.length - 1; i++) {
    if (m >= data[i].m && m <= data[i + 1].m) {
      const a = data[i][field], b = data[i + 1][field];
      if (a == null || b == null) return null;
      const t = (m - data[i].m) / ((data[i + 1].m - data[i].m) || 1);
      return a + t * (b - a);
    }
  }
  const last = data[data.length - 1];
  return last[field] != null ? last[field] : null;
}

/*
 * MENGAMBIL TINGGI BADAN RATA-RATA (MEDIAN)
 * Alur   : Menerima jenis kelamin dan usia (bulan).
 * Output : Mengembalikan tinggi badan median standar WHO untuk usia tersebut.
 */
function getMedianHeight(gender, month) {
  const source = growthReferenceData;
  if (!source) return null;
  const data = source[gender] || source["Laki-laki"];
  if (!data || data.length === 0) return null;
  const m = Math.max(0, Math.min(60, month));
  for (let i = 0; i < data.length - 1; i++) {
    if (m >= data[i].m && m <= data[i + 1].m) {
      const t = (m - data[i].m) / ((data[i + 1].m - data[i].m) || 1);
      return data[i].h + t * (data[i + 1].h - data[i].h);
    }
  }
  return data[data.length - 1].h;
}

/*
 * MENGAMBIL NILAI STANDAR DEVIASI TINGGI BADAN
 * Alur   : Menerima jenis kelamin dan usia (bulan).
 * Output :
 *   1. Mengembalikan nilai SD dari data referensi.
 *   2. Mengembalikan perkiraan 4% dari median kalau data SD-nya tidak tersedia.
 */
function getSDValue(gender, month) {
  const sd = interpolateGrowthField(gender, month, 'sd');
  if (sd != null) return sd;
  const median = getMedianHeight(gender, month);
  return median != null ? median * 0.04 : null;
}

/*
 * MENGHITUNG TINGGI BADAN PADA GARIS SD TERTENTU
 * Alur   : Menerima jenis kelamin, usia (bulan), dan nilai z (misalnya -2).
 * Output : Mengembalikan perkiraan tinggi badan pada garis SD tersebut.
 */
function getZScoreHeight(gender, month, z) {
  if (z === 0) return getMedianHeight(gender, month);
  const direct = interpolateGrowthField(gender, month, `z${z}`);
  if (direct != null) return direct;
  const median = getMedianHeight(gender, month);
  const sdValue = getSDValue(gender, month);
  if (median == null || sdValue == null) return null;
  return median + z * sdValue;
}

// ==========================================
// SECTION: Growth Chart
// ==========================================
/*
 * MENYUSUN GARIS REFERENSI WHO UNTUK GRAFIK
 * Alur   : Menerima jenis kelamin sebagai acuan data.
 * Output : Mengembalikan data 7 garis referensi (median dan -3 SD s.d. +3 SD) yang siap dipakai Chart.js.
 */
function buildWhoGrowthReferenceDatasets(genderKey) {
  const allMonths = [];
  for (let m = 0; m <= 60; m++) allMonths.push(m);
  const labels = allMonths.map(m => `${m}`);
  const medianData = allMonths.map(m => Math.round(getMedianHeight(genderKey, m) * 10) / 10);
  const roundZ = (m, z) => Math.round(getZScoreHeight(genderKey, m, z) * 10) / 10;
  const sdMinus3 = allMonths.map(m => roundZ(m, -3));
  const sdMinus2 = allMonths.map(m => roundZ(m, -2));
  const sdMinus1 = allMonths.map(m => roundZ(m, -1));
  const sdPlus1 = allMonths.map(m => roundZ(m, 1));
  const sdPlus2 = allMonths.map(m => roundZ(m, 2));
  const sdPlus3 = allMonths.map(m => roundZ(m, 3));
  return {
    allMonths,
    labels,
    datasets: [
      { label: '-3 SD', data: sdMinus3, borderColor: 'rgba(214,40,57,0.45)', borderWidth: 1.25, pointRadius: 0, fill: false, tension: 0.35, order: 2 },
      { label: '-2 SD', data: sdMinus2, borderColor: 'rgba(240,140,28,0.45)', borderWidth: 1.25, pointRadius: 0, fill: false, tension: 0.35, order: 2 },
      { label: '-1 SD', data: sdMinus1, borderColor: 'rgba(240,140,28,0.45)', borderWidth: 1.25, pointRadius: 0, fill: false, tension: 0.35, order: 2 },
      { label: 'Median', data: medianData, borderColor: 'rgba(140,151,163,0.55)', borderWidth: 2, borderDash: [6, 4], pointRadius: 0, fill: false, tension: 0.35, order: 2 },
      { label: '+1 SD', data: sdPlus1, borderColor: 'rgba(139,201,142,0.45)', borderWidth: 1.25, pointRadius: 0, fill: false, tension: 0.35, order: 2 },
      { label: '+2 SD', data: sdPlus2, borderColor: 'rgba(31,164,84,0.45)', borderWidth: 1.25, pointRadius: 0, fill: false, tension: 0.35, order: 2 },
      { label: '+3 SD', data: sdPlus3, borderColor: 'rgba(13,122,61,0.45)', borderWidth: 1.25, pointRadius: 0, fill: false, tension: 0.35, order: 2 }
    ]
  };
}

/*
 * MENGATUR KONFIGURASI GRAFIK PERTUMBUHAN
 * Alur   : Dipanggil saat grafik pertumbuhan dibuat.
 * Output : Mengembalikan pengaturan tampilan grafik (tooltip, zoom/geser, sumbu, dan gaya garis kotak kalender).
 */
function buildGrowthChartOptions() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      title: { display: false },
      legend: { display: false },
      tooltip: {
        filter: (item) => !(item.dataset && (item.dataset._isHalo || item.dataset._isActiveHalo)),
        callbacks: {
          title: (items) => items.length ? `Usia ${items[0].label} bulan` : ''
        }
      },
      zoom: {
        pan: { enabled: true, mode: 'x' },
        zoom: {
          wheel: { enabled: true, speed: 0.08 },
          pinch: { enabled: true },
          mode: 'x'
        },
        limits: { x: { min: 'original', max: 'original' } }
      }
    },
    scales: {
      y: { title: { display: true, text: 'Tinggi (cm)', font: { size: 11 } }, ticks: { font: { size: 11 } } },
      x: {
        title: { display: true, text: 'Usia (bulan)', font: { size: 11 } },
        ticks: {
          font: { size: 11 },
          autoSkip: false,
          // hanya tampilkan label pada kelipatan 6 bulan (6, 12, ..., 60)
          callback: function (value) {
            const label = this.getLabelForValue(value);
            const m = parseInt(label, 10);
            return (m > 0 && m % 6 === 0) ? label : null;
          }
        },
        grid: {
          // garis lebih tebal & gelap pada usia ulang tahun (1, 2, 3, 4, 5 tahun)
          color: (ctx) => {
            const m = ctx.tick ? parseInt(ctx.tick.label, 10) : NaN;
            return [12, 24, 36, 48, 60].includes(m) ? 'rgba(45,70,94,0.4)' : 'rgba(0,0,0,0.06)';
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
 * MENYUSUN DAFTAR ITEM LEGENDA GRAFIK
 * Alur   :
 *   1. Menerima label garis riwayat aktual.
 *   2. Menyalin daftar item legenda yang sudah diambil dari server.
 *   3. Mengisi label item garis riwayat (item terakhir) dengan label tersebut.
 * Output : Mengembalikan daftar label, warna, dan keterangan untuk tiap garis SD yang akan ditampilkan di legenda.
 */
function buildGrowthChartLegendItems(actualLineLabel) {
  const items = (growthChartLegendItems || []).map(item => ({ ...item }));
  const actualLineItem = items[items.length - 1];
  if (actualLineItem) actualLineItem.label = actualLineLabel;
  return items;
}

/*
 * MENYUSUN GARIS RIWAYAT TINGGI BADAN ASLI
 * Alur   : Menerima label, data titik tinggi badan, dan gaya titiknya.
 * Output : Mengembalikan dua garis grafik:
 *   1. Garis riwayat tinggi badan yang asli.
 *   2. Garis "halo" putih di belakangnya supaya lebih menonjol.
 */
function buildGrowthActualLineDatasets(label, data, pointRadius, pointBackgroundColor) {
  return [
    {
      label,
      data,
      borderColor: '#2d465e',
      borderWidth: 2.25,
      pointRadius,
      pointBackgroundColor,
      pointBorderColor: '#ffffff',
      pointBorderWidth: 1.5,
      pointHoverRadius: 6,
      spanGaps: true,
      showLine: true,
      tension: 0.25,
      fill: false,
      order: -1,
      _haloIndex: 8
    },
    {
      label: 'Riwayat (halo)',
      data,
      borderColor: '#ffffff',
      borderWidth: 4,
      pointRadius: 0,
      spanGaps: true,
      showLine: true,
      tension: 0.25,
      fill: false,
      order: 0,
      _isHalo: true
    }
  ];
}

/*
 * TOMBOL LEGENDA GRAFIK YANG BISA DIKLIK
 * Alur   : Dipanggil setelah grafik dibuat (menerima id elemen wadah legenda, id canvas grafik, dan daftar item legenda).
 * Output :
 *   1. Baris tombol legenda tampil di bawah grafik.
 *   2. Ikon info pada tiap tombol punya tooltip penjelasan.
 *   3. Tiap tombol bisa diklik untuk sembunyikan/tampilkan garis.
 */
function renderGrowthChartLegend(containerId, chartCanvasId, items) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = items.map((item, index) => {
    const lineStyle = item.dashed
      ? `background-image: repeating-linear-gradient(to right, ${item.color} 0 5px, transparent 5px 9px); background-color: transparent;`
      : `background-color: ${item.color};`;
    const swatch = item.hasPoint
      ? `<span style="position:relative; display:inline-block; width:22px; height:12px; flex-shrink:0;">
              <span style="position:absolute; top:50%; left:0; right:0; height:2px; transform:translateY(-50%); background-color:${item.color};"></span>
              <span style="position:absolute; top:50%; left:50%; width:8px; height:8px; border-radius:50%; background:${item.color}; border:1.5px solid #fff; box-shadow:0 0 0 1px ${item.color}; transform:translate(-50%,-50%);"></span>
          </span>`
      : `<span style="display:inline-block; width:22px; height:2px; flex-shrink:0; ${lineStyle}"></span>`;
    const tip = item.keterangan
      ? `<i class="bi bi-question-circle-fill info-tip ms-1" data-bs-toggle="tooltip" data-bs-placement="top" title="${item.keterangan}" data-shared-action="stop-propagation"></i>`
      : '';
    return `<button type="button" class="growth-legend-item d-inline-flex align-items-center" style="gap:5px; margin:0 10px 6px 0; font-size:10.5px; color:#465a6b;" data-shared-action="toggle-growth-dataset" data-chart-id="${chartCanvasId}" data-dataset-index="${index}">${swatch}<span>${item.label}</span>${tip}</button>`;
  }).join('');
  initTooltips(container);
}

/*
 * SEMBUNYIKAN/TAMPILKAN SATU GARIS GRAFIK
 * Alur   : Dipanggil saat tombol legenda diklik (menerima id grafik, urutan garis, dan tombol yang diklik).
 * Output :
 *   1. Garis grafik itu disembunyikan atau ditampilkan lagi.
 *   2. Garis "halo" pasangannya (kalau ada) ikut berubah statusnya.
 *   3. Tampilan tombol legenda ikut berubah menandai status itu.
 */
function toggleGrowthDataset(chartCanvasId, datasetIndex, btnEl) {
  const chart = Chart.getChart(chartCanvasId);
  if (!chart) return;
  const meta = chart.getDatasetMeta(datasetIndex);
  meta.hidden = meta.hidden === null ? !chart.data.datasets[datasetIndex].hidden : !meta.hidden;
  const haloIndex = chart.data.datasets[datasetIndex]._haloIndex;
  if (haloIndex !== undefined) {
    const haloMeta = chart.getDatasetMeta(haloIndex);
    haloMeta.hidden = meta.hidden;
  }
  chart.update();
  btnEl.classList.toggle('legend-hidden', !!meta.hidden);
}

/*
 * MEMPERBESAR/MEMPERKECIL GRAFIK
 * Alur   : Menerima id grafik dan faktor perbesaran.
 * Output : Tampilan grafik diperbesar atau diperkecil sesuai faktor tersebut.
 */
function zoomGrowthChart(chartCanvasId, factor) {
  const chart = Chart.getChart(chartCanvasId);
  if (chart && typeof chart.zoom === 'function') chart.zoom(factor);
}

/*
 * MENGEMBALIKAN GRAFIK KE UKURAN NORMAL
 * Alur   : Menerima id grafik.
 * Output : Perbesaran/geseran grafik direset kembali ke tampilan awal.
 */
function resetGrowthChartZoom(chartCanvasId) {
  const chart = Chart.getChart(chartCanvasId);
  if (chart && typeof chart.resetZoom === 'function') chart.resetZoom();
}

// ==========================================
// SECTION: Delegated Click Handler
// ==========================================
/*
 * SATU PEMANTAU KLIK UNTUK SEMUA TOMBOL BER-ATRIBUT DATA-SHARED-ACTION
 * Alur   :
 *   1. Dipasang sekali untuk seluruh halaman, jadi tidak perlu pasang pemantau klik terpisah di tiap tombol.
 *   2. Mengecek atribut "data-shared-action" pada elemen yang diklik.
 *   3. Kalau aksinya "toggle-faktor-extra", buka/tutup info tambahan.
 *   4. Kalau aksinya "toggle-growth-dataset", tampil/sembunyikan garis grafik pertumbuhan.
 * Output : Aksi yang cocok dengan tombol yang diklik langsung dijalankan.
 */
document.addEventListener('click', (event) => {
  const stopTarget = event.target.closest('[data-shared-action="stop-propagation"]');
  if (stopTarget) {
    event.stopPropagation();
    return;
  }
  const actionTarget = event.target.closest('[data-shared-action]');
  if (!actionTarget) return;
  switch (actionTarget.dataset.sharedAction) {
    case 'toggle-faktor-extra':
      toggleFaktorExtra(actionTarget.dataset.targetId, actionTarget);
      break;
    case 'toggle-growth-dataset':
      toggleGrowthDataset(
        actionTarget.dataset.chartId,
        Number(actionTarget.dataset.datasetIndex),
        actionTarget
      );
      break;
    default:
      break;
  }
});

// ==========================================
// SECTION: Global Exports
// ==========================================
/*
 * MENGEKSPOS FUNGSI KE WINDOW AGAR BISA DIPAKAI FILE/SCRIPT LAIN
 * Alur   :
 *   1. Fungsi-fungsi ini sudah selesai dibuat.
 *   2. Fungsi-fungsi tersebut "ditempel" ke objek window (ruang global).
 * Output : Kode HTML inline atau file JavaScript lain di halaman jadi bisa memanggil:
 *   1. window.fetchGrowthReference()
 *   2. window.fetchGrowthChartLegend()
 *   3. window.customDatepicker.showDatepicker()
 *   4. window.customDatepicker.hideDatepicker()
 *   5. window.customDatepicker.parseDate()
 */
window.fetchGrowthReference = fetchGrowthReference;

window.fetchGrowthChartLegend = fetchGrowthChartLegend;

window.customDatepicker = {
  showDatepicker,
  hideDatepicker,
  parseDate,
};