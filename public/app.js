(() => {
  'use strict';

  // Definisi 6 indikator NASA-TLX (sesuai PDF Lampiran hal. 86-88)
  const INDICATORS_FORM = [
    {
      code: 'MD',
      idCode: 'KM',
      name: 'Kebutuhan Mental',
      question: 'Seberapa besar usaha mental yang dibutuhkan untuk menyelesaikan pekerjaan ini?',
      desc: 'Tuntutan aktivitas mental dan perseptual (berpikir, memutuskan, menghitung, mengingat, melihat, mencari). Apakah pekerjaan mudah atau sulit, sederhana atau kompleks, longgar atau ketat?',
      bands: [
        [0, 25, 'Pekerjaan tidak perlu mengingat dan mencari, sederhana dan penuh toleransi.'],
        [26, 50, 'Pekerjaan perlu mengingat atau mencari, mudah, sederhana dan pasti.'],
        [51, 75, 'Pekerjaan perlu mengingat atau mencari, mudah, kompleks dan pasti.'],
        [76, 100, 'Pekerjaan perlu mengingat dan mencari, sulit, kompleks dan pasti.'],
      ],
    },
    {
      code: 'PD',
      idCode: 'KF',
      name: 'Kebutuhan Fisik',
      question: 'Seberapa besar usaha fisik yang dibutuhkan untuk menyelesaikan pekerjaan ini?',
      desc: 'Aktivitas fisik yang dibutuhkan (mendorong, menarik, memutar, mengontrol, menjalankan, dan lainnya). Apakah pekerjaan mudah atau sulit, pelan atau cepat, tenang atau buru-buru?',
      bands: [
        [0, 25, 'Tidak membutuhkan kegiatan fisik; ringan, lambat, dan cukup istirahat.'],
        [26, 50, 'Membutuhkan kegiatan fisik; ringan, cepat, dan cukup istirahat.'],
        [51, 75, 'Membutuhkan kegiatan fisik; ringan, cepat, dan tidak cukup istirahat.'],
        [76, 100, 'Membutuhkan kegiatan fisik; berat, cepat, dan tidak cukup istirahat.'],
      ],
    },
    {
      code: 'TD',
      idCode: 'KW',
      name: 'Kebutuhan Waktu',
      question: 'Seberapa besar tekanan waktu yang dirasakan berkaitan dengan waktu untuk menyelesaikan pekerjaan ini?',
      desc: 'Tekanan waktu selama pekerjaan atau elemen pekerjaan berlangsung. Apakah pekerjaan perlahan dan santai, atau cepat dan melelahkan?',
      bands: [
        [0, 25, 'Pekerjaan tersebut santai.'],
        [26, 50, 'Pekerjaan tersebut perlahan.'],
        [51, 75, 'Pekerjaan tersebut cepat.'],
        [76, 100, 'Pekerjaan tersebut melelahkan.'],
      ],
    },
    {
      code: 'OP',
      idCode: 'P',
      name: 'Performansi',
      question: 'Seberapa besar tingkat keberhasilan Anda dalam mencapai target pekerjaan ini?',
      desc: 'Tingkat keberhasilan dan kepuasan terhadap performansi Anda dalam mencapai target pekerjaan.',
      bands: [
        [0, 25, 'Sangat tidak puas dalam memenuhi target pekerjaan.'],
        [26, 50, 'Tidak puas dalam memenuhi target pekerjaan.'],
        [51, 75, 'Puas dalam memenuhi target pekerjaan.'],
        [76, 100, 'Sangat puas dalam memenuhi target pekerjaan.'],
      ],
    },
    {
      code: 'EF',
      idCode: 'TU',
      name: 'Tingkat Usaha',
      question: 'Seberapa besar kerja mental dan fisik yang dibutuhkan untuk menyelesaikan pekerjaan ini?',
      desc: 'Besar usaha mental dan fisik yang dikeluarkan untuk mencapai level performansi Anda.',
      bands: [
        [0, 25, 'Tidak membutuhkan kerja mental dan fisik yang tinggi.'],
        [26, 50, 'Membutuhkan kerja mental dan fisik yang ringan.'],
        [51, 75, 'Membutuhkan kerja mental dan fisik yang sedang.'],
        [76, 100, 'Membutuhkan kerja mental dan fisik yang tinggi.'],
      ],
    },
    {
      code: 'FR',
      idCode: 'TF',
      name: 'Tingkat Frustrasi',
      question: 'Seberapa besar kecemasan, perasaan tertekan, dan stres yang dirasakan untuk menyelesaikan pekerjaan ini?',
      desc: 'Rasa tidak aman, putus asa, tersinggung, stres, dan terganggu dibanding perasaan aman, puas, nyaman, dan kepuasan diri.',
      bands: [
        [0, 25, 'Merasa aman, puas, nyaman, dan memiliki kepuasan diri selama bekerja.'],
        [26, 50, 'Merasa aman, nyaman, tidak terganggu, namun tidak puas menyelesaikan pekerjaan.'],
        [51, 75, 'Merasa aman, nyaman, namun terganggu dan tidak puas menyelesaikan pekerjaan.'],
        [76, 100, 'Merasa tidak aman, putus asa, tersinggung, dan terganggu.'],
      ],
    },
  ];

  const IND_MAP = Object.fromEntries(INDICATORS_FORM.map((i) => [i.code, i]));

  // 15 pasangan perbandingan berpasangan (PDF hal. 89)
  const PAIRS = [
    ['MD', 'PD'], ['MD', 'TD'], ['MD', 'OP'], ['MD', 'EF'], ['MD', 'FR'],
    ['PD', 'TD'], ['PD', 'OP'], ['PD', 'EF'], ['PD', 'FR'],
    ['TD', 'OP'], ['TD', 'EF'], ['TD', 'FR'],
    ['OP', 'EF'], ['OP', 'FR'],
    ['EF', 'FR'],
  ];

  const state = {
    pairChoices: Array(15).fill(null),
    ratings: {},
  };

  const $ = (id) => document.getElementById(id);

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function bandDescription(code, val) {
    const ind = IND_MAP[code];
    for (const [lo, hi, text] of ind.bands) {
      if (val >= lo && val <= hi) return `${lo}–${hi}: ${text}`;
    }
    return '';
  }

  function showToast(message, type = 'info') {
    const wrap = $('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    wrap.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, 3800);
  }

  function setDefaultDate() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    $('tanggal').value = `${yyyy}-${mm}-${dd}`;
  }

  /* ================= Render Form ================= */
  function renderIndicatorDefinitions() {
    $('indicatorDefGrid').innerHTML = INDICATORS_FORM.map(
      (ind) => `
        <div class="def-item">
          <strong>
            <span>${esc(ind.name)}</span>
            <span class="code-chip">${ind.code} / ${ind.idCode}</span>
          </strong>
          <p>${esc(ind.desc)}</p>
        </div>`
    ).join('');
  }

  function renderPairs() {
    $('pairsContainer').innerHTML = PAIRS.map(([a, b], i) => {
      const ia = IND_MAP[a];
      const ib = IND_MAP[b];
      return `
        <div class="pair-row" id="pairRow${i}">
          <div class="pair-num">${i + 1}</div>
          <label class="pair-option">
            <input type="radio" name="pair_${i}" value="A" data-pair-index="${i}">
            <span class="pair-box">
              <span class="opt-title">${esc(ia.name)}</span>
              <span class="opt-code">${ia.code} / ${ia.idCode}</span>
            </span>
          </label>
          <div class="pair-vs">VS</div>
          <label class="pair-option">
            <input type="radio" name="pair_${i}" value="B" data-pair-index="${i}">
            <span class="pair-box">
              <span class="opt-title">${esc(ib.name)}</span>
              <span class="opt-code">${ib.code} / ${ib.idCode}</span>
            </span>
          </label>
        </div>`;
    }).join('');

    $('pairsContainer').addEventListener('change', (e) => {
      const input = e.target;
      if (input.matches('input[type="radio"][data-pair-index]')) {
        const idx = Number(input.dataset.pairIndex);
        state.pairChoices[idx] = input.value;
        $(`pairRow${idx}`).classList.remove('missing');
        updateProgress();
      }
    });
  }

  function renderRatings() {
    const tickValues = Array.from({ length: 21 }, (_, idx) => idx * 5);
    const labelValues = Array.from({ length: 11 }, (_, idx) => idx * 10);

    $('ratingsContainer').innerHTML = INDICATORS_FORM.map((ind, idx) => {
      const ticksHtml = tickValues
        .map((v) => {
          const cls = v === 50 ? 'mid' : v % 10 === 0 ? 'major' : '';
          return `<button type="button" class="ruler-tick-btn ${cls}" data-code="${ind.code}" data-val="${v}" title="Pilih nilai ${v}" aria-label="${esc(ind.name)} nilai ${v}"></button>`;
        })
        .join('');

      const labelsHtml = labelValues
        .map((v) => {
          if (v === 0) return `<span>Rendah<br>0</span>`;
          if (v === 100) return `<span>Tinggi<br>100</span>`;
          return `<span>${v}</span>`;
        })
        .join('');

      return `
        <div class="rating-card" id="ratingCard_${ind.code}">
          <div class="rating-head">
            <div>
              <h4 class="rating-title">
                <span>${idx + 1}. ${esc(ind.name)}</span>
                <span class="code-chip">${ind.code} / ${ind.idCode}</span>
              </h4>
              <p class="rating-q">${esc(ind.question)}</p>
            </div>
            <div class="rating-value-box">
              <span class="rating-state" id="ratingState_${ind.code}">Belum diisi</span>
              <input type="number" class="rating-num-input" id="ratingNum_${ind.code}" min="0" max="100" step="1" placeholder="0-100" data-code="${ind.code}" aria-label="Nilai ${esc(ind.name)}">
            </div>
          </div>

          <div class="ruler-wrap">
            <div class="ruler-ticks" id="ruler_${ind.code}">${ticksHtml}</div>
            <div class="ruler-labels">${labelsHtml}</div>
            <input type="range" class="rating-range" id="ratingRange_${ind.code}" min="0" max="100" step="5" value="50" data-code="${ind.code}" aria-label="Slider ${esc(ind.name)}">
          </div>

          <div class="scale-band-hint" id="ratingHint_${ind.code}">
            Klik garis skala atau geser slider (0–100) untuk melihat keterangan skala.
          </div>
        </div>`;
    }).join('');

    $('ratingsContainer').addEventListener('click', (e) => {
      const btn = e.target.closest('.ruler-tick-btn');
      if (!btn) return;
      setRatingValue(btn.dataset.code, Number(btn.dataset.val));
    });

    $('ratingsContainer').addEventListener('input', (e) => {
      const el = e.target;
      if (el.matches('.rating-range')) {
        setRatingValue(el.dataset.code, Number(el.value));
      } else if (el.matches('.rating-num-input')) {
        if (el.value === '') {
          delete state.ratings[el.dataset.code];
          refreshRatingCard(el.dataset.code);
          updateProgress();
          return;
        }
        const raw = Number(el.value);
        if (!Number.isNaN(raw)) {
          const clamped = Math.max(0, Math.min(100, raw));
          setRatingValue(el.dataset.code, clamped, false);
        }
      }
    });
  }

  function setRatingValue(code, val, updateNumInput = true) {
    state.ratings[code] = val;
    if (updateNumInput) $(`ratingNum_${code}`).value = val;
    $(`ratingRange_${code}`).value = Math.round(val / 5) * 5;
    refreshRatingCard(code);
    updateProgress();
  }

  function refreshRatingCard(code) {
    const card = $(`ratingCard_${code}`);
    const stateBadge = $(`ratingState_${code}`);
    const hint = $(`ratingHint_${code}`);
    const ruler = $(`ruler_${code}`);
    const val = state.ratings[code];

    ruler.querySelectorAll('.ruler-tick-btn').forEach((b) => {
      b.classList.toggle('active', val !== undefined && Number(b.dataset.val) === Math.round(val / 5) * 5);
    });

    if (val === undefined) {
      card.classList.remove('filled');
      stateBadge.classList.remove('set');
      stateBadge.textContent = 'Belum diisi';
      hint.innerHTML = 'Klik garis skala atau geser slider (0–100) untuk melihat keterangan skala.';
      return;
    }

    card.classList.add('filled');
    card.classList.remove('missing');
    stateBadge.classList.add('set');
    stateBadge.textContent = `Nilai: ${val}`;
    hint.innerHTML = `<strong>Skala terpilih:</strong> ${esc(bandDescription(code, val))}`;
  }

  function renderGuideTab() {
    $('guideContainer').innerHTML = INDICATORS_FORM.map(
      (ind, idx) => `
        <div class="guide-card">
          <h4>
            <span>${idx + 1}. ${esc(ind.name)}</span>
            <span class="code-chip">${ind.code} / ${ind.idCode}</span>
          </h4>
          <p class="card-desc">${esc(ind.desc)}</p>
          <ul>
            ${ind.bands
              .map(([lo, hi, text]) => `<li><strong>${lo}–${hi}:</strong> ${esc(text)}</li>`)
              .join('')}
          </ul>
        </div>`
    ).join('');
  }

  /* ================= Progress ================= */
  function getIdentityComplete() {
    return (
      $('tanggal').value.trim() !== '' &&
      $('nama').value.trim() !== '' &&
      $('pekerjaan').value.trim() !== '' &&
      $('usia').value.trim() !== '' &&
      Number($('usia').value) >= 15 &&
      Number($('usia').value) <= 80
    );
  }

  function updateProgress() {
    const answeredPairs = state.pairChoices.filter((ch) => ch === 'A' || ch === 'B').length;
    $('pairProgressChip').textContent = `${answeredPairs} / 15 pasangan terjawab`;

    const idDone = getIdentityComplete();
    const ratedCount = Object.keys(state.ratings).length;

    $('stepIdentity').classList.toggle('done', idDone);
    $('stepIdentityText').textContent = idDone ? 'Sudah lengkap' : 'Belum lengkap';

    $('stepPairs').classList.toggle('done', answeredPairs === 15);
    $('stepPairsText').textContent = `${answeredPairs} / 15 pasangan`;

    $('stepRatings').classList.toggle('done', ratedCount === 6);
    $('stepRatingsText').textContent = `${ratedCount} / 6 indikator`;

    const totalUnits = 1 + 15 + 6;
    const doneUnits = (idDone ? 1 : 0) + answeredPairs + ratedCount;
    const pct = Math.round((doneUnits / totalUnits) * 100);
    $('overallProgressFill').style.width = `${pct}%`;
    $('overallProgressPct').textContent = `${pct}%`;

    const msg = $('formStatusMsg');
    msg.classList.remove('error');
    if (pct === 100) {
      msg.textContent = 'Semua bagian sudah lengkap — siap dikirim!';
    } else {
      msg.textContent = `Progres pengisian ${pct}%. Lengkapi semua bagian sebelum mengirim.`;
    }
  }

  function resetForm(keepDate = true) {
    $('tlxForm').reset();
    if (keepDate) setDefaultDate();
    state.pairChoices = Array(15).fill(null);
    state.ratings = {};
    document.querySelectorAll('.pair-row.missing').forEach((el) => el.classList.remove('missing'));
    document.querySelectorAll('.rating-card.missing').forEach((el) => el.classList.remove('missing'));
    INDICATORS_FORM.forEach((ind) => {
      $(`ratingNum_${ind.code}`).value = '';
      $(`ratingRange_${ind.code}`).value = 50;
      refreshRatingCard(ind.code);
    });
    updateProgress();
  }

  /* ================= Submit (hanya pesan terima kasih) ================= */
  async function handleSubmit(e) {
    e.preventDefault();
    const statusMsg = $('formStatusMsg');

    if (!getIdentityComplete()) {
      statusMsg.textContent = 'Mohon lengkapi Identitas Responden (nama, pekerjaan, tanggal, dan usia 15–80 tahun).';
      statusMsg.classList.add('error');
      showToast('Lengkapi identitas responden terlebih dahulu.', 'error');
      $('nama').focus();
      return;
    }

    const firstMissingPair = state.pairChoices.findIndex((x) => x !== 'A' && x !== 'B');
    if (firstMissingPair !== -1) {
      state.pairChoices.forEach((x, idx) => {
        $(`pairRow${idx}`).classList.toggle('missing', x !== 'A' && x !== 'B');
      });
      statusMsg.textContent = `Pasangan nomor ${firstMissingPair + 1} di Bagian A belum dipilih.`;
      statusMsg.classList.add('error');
      $(`pairRow${firstMissingPair}`).scrollIntoView({ behavior: 'smooth', block: 'center' });
      showToast('Pilih semua 15 pasangan di Bagian A.', 'error');
      return;
    }

    const missingRatings = INDICATORS_FORM.filter((ind) => state.ratings[ind.code] === undefined);
    if (missingRatings.length > 0) {
      missingRatings.forEach((ind) => $(`ratingCard_${ind.code}`).classList.add('missing'));
      statusMsg.textContent = `Indikator "${missingRatings[0].name}" di Bagian B belum diberi rating.`;
      statusMsg.classList.add('error');
      $(`ratingCard_${missingRatings[0].code}`).scrollIntoView({ behavior: 'smooth', block: 'center' });
      showToast('Berikan rating 0–100 untuk semua 6 indikator.', 'error');
      return;
    }

    const payload = {
      tanggal: $('tanggal').value,
      nama: $('nama').value.trim(),
      pekerjaan: $('pekerjaan').value.trim(),
      unit: $('unit').value.trim(),
      usia: Number($('usia').value),
      pilihan: state.pairChoices.slice(),
      ratings: { ...state.ratings },
    };

    const btn = $('submitBtn');
    btn.disabled = true;
    statusMsg.classList.remove('error');
    statusMsg.textContent = 'Mengirim jawaban Anda...';

    try {
      const res = await fetch('/api/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Gagal menyimpan jawaban.');
      }

      resetForm(true);
      $('thanksMessage').textContent =
        data.message || 'Jawaban kuesioner Anda telah berhasil disimpan. Terima kasih atas partisipasi Anda.';
      $('thankYouModal').hidden = false;
    } catch (err) {
      statusMsg.textContent = `Gagal mengirim: ${err.message}`;
      statusMsg.classList.add('error');
      showToast(`Gagal mengirim: ${err.message}`, 'error');
    } finally {
      btn.disabled = false;
    }
  }

  function closeThankYou() {
    $('thankYouModal').hidden = true;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function switchTab(tabName) {
    document.querySelectorAll('.tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach((p) => {
      p.classList.toggle('active', p.id === `tab-${tabName}`);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function init() {
    setDefaultDate();
    renderIndicatorDefinitions();
    renderPairs();
    renderRatings();
    renderGuideTab();
    updateProgress();

    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    ['tanggal', 'nama', 'pekerjaan', 'unit', 'usia'].forEach((id) => {
      $(id).addEventListener('input', updateProgress);
    });

    $('tlxForm').addEventListener('submit', handleSubmit);
    $('resetFormBtn').addEventListener('click', () => {
      resetForm(true);
      showToast('Formulir dikosongkan.', 'info');
    });
    $('newRespondentBtn').addEventListener('click', closeThankYou);
    $('thankYouModal').addEventListener('click', (e) => {
      if (e.target === $('thankYouModal')) closeThankYou();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('thankYouModal').hidden) closeThankYou();
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
