(() => {
  'use strict';

  const EXCEL_ORDER = ['MD', 'PD', 'TD', 'OP', 'FR', 'EF'];
  const IND_INFO = {
    MD: { name: 'Kebutuhan Mental', idCode: 'KM' },
    PD: { name: 'Kebutuhan Fisik', idCode: 'KF' },
    TD: { name: 'Kebutuhan Waktu', idCode: 'KW' },
    OP: { name: 'Performansi', idCode: 'P' },
    FR: { name: 'Tingkat Frustrasi', idCode: 'TF' },
    EF: { name: 'Tingkat Usaha', idCode: 'TU' },
  };
  const PAIRS = [
    ['MD', 'PD'], ['MD', 'TD'], ['MD', 'OP'], ['MD', 'EF'], ['MD', 'FR'],
    ['PD', 'TD'], ['PD', 'OP'], ['PD', 'EF'], ['PD', 'FR'],
    ['TD', 'OP'], ['TD', 'EF'], ['TD', 'FR'],
    ['OP', 'EF'], ['OP', 'FR'],
    ['EF', 'FR'],
  ];

  const state = {
    responses: [],
    summary: null,
    eventSource: null,
  };

  const $ = (id) => document.getElementById(id);

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatNum(num, digits = 2) {
    return Number(num || 0).toLocaleString('id-ID', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  }

  function badgeClass(cat) {
    if (cat === 'Sangat Tinggi') return 'badge-very-high';
    if (cat === 'Tinggi') return 'badge-high';
    if (cat === 'Sedang') return 'badge-medium';
    return 'badge-low';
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
    }, 4000);
  }

  /* ================= Auth View Switching ================= */
  function showLoginView() {
    disconnectSSE();
    $('adminView').hidden = true;
    $('loginView').hidden = false;
    $('adminPassword').focus();
  }

  function showAdminView() {
    $('loginView').hidden = true;
    $('adminView').hidden = false;
    loadResponses();
    connectSSE();
  }

  async function checkSession() {
    try {
      const res = await fetch('/api/admin/me', { cache: 'no-store' });
      const data = await res.json();
      if (data.ok && data.authenticated) {
        showAdminView();
      } else {
        showLoginView();
      }
    } catch (_) {
      showLoginView();
    }
  }

  async function handleLogin(e) {
    e.preventDefault();
    const errBox = $('loginError');
    const btn = $('loginBtn');
    errBox.hidden = true;
    btn.disabled = true;

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: $('adminPassword').value }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Password salah.');
      }
      $('adminPassword').value = '';
      showAdminView();
      showToast('Berhasil masuk ke panel admin.', 'success');
    } catch (err) {
      errBox.textContent = err.message;
      errBox.hidden = false;
      $('adminPassword').select();
    } finally {
      btn.disabled = false;
    }
  }

  async function handleLogout() {
    try {
      await fetch('/api/admin/logout', { method: 'POST' });
    } catch (_) {}
    state.responses = [];
    state.summary = null;
    showLoginView();
    showToast('Anda telah keluar dari panel admin.', 'info');
  }

  /* ================= Data Loading & Real-Time SSE ================= */
  async function loadResponses() {
    try {
      const res = await fetch('/api/responses', { cache: 'no-store' });
      if (res.status === 401) {
        showLoginView();
        return;
      }
      const data = await res.json();
      if (!data.ok) return;
      state.responses = data.responses || [];
      state.summary = data.summary;
      if (data.excel_file) {
        $('excelPathLabel').textContent = `File aktif: ${data.excel_file}`;
      }
      renderDashboard();
    } catch (err) {
      console.error('Gagal memuat data:', err);
    }
  }

  function connectSSE() {
    disconnectSSE();
    const pill = $('livePill');
    const label = $('liveLabel');

    if (!window.EventSource) {
      pill.classList.add('offline');
      label.textContent = 'Polling Mode';
      return;
    }

    const es = new EventSource('/api/stream');
    state.eventSource = es;

    es.addEventListener('connected', () => {
      pill.classList.add('connected');
      pill.classList.remove('offline');
      label.textContent = 'Live Real-Time';
    });
    es.addEventListener('new_response', (ev) => {
      loadResponses();
      try {
        const d = JSON.parse(ev.data);
        if (d.entry) {
          label.textContent = `Masuk: ${d.entry.code}`;
          showToast(
            `Responden baru: ${d.entry.nama} (${d.entry.code}) — Skor ${formatNum(d.entry.score)}`,
            'success'
          );
          setTimeout(() => (label.textContent = 'Live Real-Time'), 3200);
        }
      } catch (_) {}
    });
    es.addEventListener('deleted_response', () => loadResponses());
    es.onerror = () => {
      pill.classList.remove('connected');
      pill.classList.add('offline');
      label.textContent = 'Menyambung ulang...';
    };
  }

  function disconnectSSE() {
    if (state.eventSource) {
      state.eventSource.close();
      state.eventSource = null;
    }
  }

  /* ================= Rendering Dashboard ================= */
  function renderDashboard() {
    const s = state.summary;
    const total = s ? s.total : 0;
    $('kpiTotal').textContent = total;
    $('kpiAvg').textContent = formatNum(s ? s.avg_score : 0);

    if (total === 0) {
      $('kpiAvgCat').textContent = 'Belum ada data';
      $('kpiDominant').textContent = '-';
      $('kpiDominantSub').textContent = 'Berdasarkan total produk';
      $('kpiRange').textContent = '-';
    } else {
      const avg = s.avg_score;
      const avgCat = avg > 80 ? 'Sangat Tinggi' : avg > 60 ? 'Tinggi' : avg > 40 ? 'Sedang' : 'Di bawah Sedang';
      $('kpiAvgCat').textContent = `Kategori: ${avgCat}`;
      $('kpiDominant').textContent = s.dominant_indicator ? s.dominant_indicator.code : '-';
      $('kpiDominantSub').textContent = s.dominant_indicator
        ? `${s.dominant_indicator.name} (total ${s.dominant_indicator.total_product})`
        : '-';
      $('kpiRange').textContent = `${formatNum(s.min_score)} – ${formatNum(s.max_score)}`;
    }

    // Indicator chart
    const stats = (s && s.indicator_stats) || [];
    const maxAvgProd = Math.max(50, ...stats.map((x) => x.avg_product));
    $('indicatorChart').innerHTML =
      total === 0
        ? '<p class="empty-cell">Belum ada data untuk ditampilkan.</p>'
        : stats
            .map((x) => {
              const pct = Math.min(100, (x.avg_product / maxAvgProd) * 100);
              return `
                <div class="bar-row">
                  <div class="bar-label" title="${esc(x.name)}">${x.code} · ${esc(x.name)}</div>
                  <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
                  <div class="bar-val">${formatNum(x.avg_product, 1)}</div>
                </div>`;
            })
            .join('');

    // Category chart
    const cats = (s && s.categories) || {};
    const catDefs = [
      ['Sangat Tinggi', 'cat-vh'],
      ['Tinggi', 'cat-h'],
      ['Sedang', 'cat-m'],
      ['Di bawah Sedang', 'cat-l'],
    ];
    $('categoryChart').innerHTML =
      total === 0
        ? '<p class="empty-cell">Belum ada data untuk ditampilkan.</p>'
        : catDefs
            .map(([label, cls]) => {
              const cnt = cats[label] || 0;
              const pct = total > 0 ? (cnt / total) * 100 : 0;
              return `
                <div class="bar-row">
                  <div class="bar-label">${label}</div>
                  <div class="bar-track"><div class="bar-fill ${cls}" style="width:${pct}%"></div></div>
                  <div class="bar-val">${cnt} org</div>
                </div>`;
            })
            .join('');

    renderTable();
  }

  function renderTable() {
    const q = $('searchInput').value.trim().toLowerCase();
    const cat = $('categoryFilter').value;

    const filtered = state.responses.filter((r) => {
      if (cat && r.category !== cat) return false;
      if (!q) return true;
      return (
        r.code.toLowerCase().includes(q) ||
        r.nama.toLowerCase().includes(q) ||
        (r.unit_display || '').toLowerCase().includes(q) ||
        (r.pekerjaan || '').toLowerCase().includes(q)
      );
    });

    if (filtered.length === 0) {
      $('rekapBody').innerHTML =
        '<tr><td colspan="15" class="empty-cell">' +
        (state.responses.length === 0
          ? 'Belum ada data responden masuk.'
          : 'Tidak ada data yang cocok dengan filter pencarian.') +
        '</td></tr>';
      return;
    }

    $('rekapBody').innerHTML = filtered
      .map(
        (r) => `
          <tr>
            <td><strong>${esc(r.code)}</strong></td>
            <td>${esc(r.nama)}</td>
            <td>${esc(r.unit_display || r.pekerjaan)}</td>
            <td class="num">${r.products.MD}</td>
            <td class="num">${r.products.PD}</td>
            <td class="num">${r.products.TD}</td>
            <td class="num">${r.products.OP}</td>
            <td class="num">${r.products.FR}</td>
            <td class="num">${r.products.EF}</td>
            <td class="num"><strong>${r.total_product}</strong></td>
            <td class="num score-cell">${formatNum(r.score)}</td>
            <td><span class="badge ${badgeClass(r.category)}">${esc(r.category)}</span></td>
            <td>${esc(r.tanggal)}</td>
            <td class="num">${r.usia}</td>
            <td class="center">
              <button type="button" class="btn btn-outline btn-sm" style="padding:4px 9px;font-size:.78rem" data-detail="${esc(r.code)}">Detail</button>
              <button type="button" class="btn btn-danger-ghost" data-delete="${esc(r.code)}">Hapus</button>
            </td>
          </tr>`
      )
      .join('');
  }

  /* ================= Detail Modal & Delete ================= */
  function showDetailModal(entry) {
    $('modalEyebrow').textContent = `Detail Lembar ${entry.code}`;
    $('modalTitle').textContent = `${entry.nama} (${entry.code})`;

    const rowsHtml = EXCEL_ORDER.map((code) => {
      const w = entry.weights[code];
      const r = entry.ratings[code];
      const p = entry.products[code];
      const nums = (entry.pair_numbers && entry.pair_numbers[code]) || [];
      return `
        <tr>
          <td class="num"><strong>${code}</strong></td>
          <td>${esc(IND_INFO[code].name)}</td>
          <td class="num">${w}</td>
          <td class="num">${r}</td>
          <td>${w === 0 ? 'Bobot 0, produk = 0' : `${w} × ${r} = ${p}`}</td>
          <td class="num"><strong>${p}</strong></td>
          <td>${nums.length ? nums.join(', ') : '-'}</td>
        </tr>`;
    }).join('');

    const maxProd = Math.max(100, ...EXCEL_ORDER.map((c) => Number(entry.products[c] || 0)));
    const barChartHtml = EXCEL_ORDER.map((code) => {
      const val = Number(entry.products[code] || 0);
      const pct = Math.min(100, (val / maxProd) * 100);
      return `
        <div class="bar-row">
          <div class="bar-label">${code} (${IND_INFO[code].idCode})</div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
          <div class="bar-val">${val}</div>
        </div>`;
    }).join('');

    const pairTableRows = PAIRS.map(([a, b], idx) => {
      const ch = entry.pilihan[idx];
      const chosen = ch === 'A' ? a : b;
      return `
        <tr>
          <td class="num">${idx + 1}</td>
          <td>${esc(IND_INFO[a].name)} (${a})</td>
          <td>${esc(IND_INFO[b].name)} (${b})</td>
          <td class="num"><strong>${ch}</strong></td>
          <td class="num"><span class="code-chip">${chosen}</span></td>
        </tr>`;
    }).join('');

    $('modalBody').innerHTML = `
      <div class="result-banner">
        <div>
          <div style="font-size:0.86rem;opacity:.86">${esc(entry.unit_display || entry.pekerjaan)} • ${esc(entry.tanggal)} • Usia ${entry.usia} tahun</div>
          <div style="margin-top:6px"><span class="badge ${badgeClass(entry.category)}" style="font-size:.86rem">${esc(entry.category)}</span></div>
        </div>
        <div style="text-align:right">
          <div style="font-size:0.78rem;opacity:.85">Skor NASA-TLX (WWL ÷ 15)</div>
          <div class="result-score-big">${formatNum(entry.score)}</div>
          <div style="font-size:0.78rem;opacity:.85">Total produk: ${entry.total_product}</div>
        </div>
      </div>

      <h4 style="margin:0 0 8px;color:var(--blue-900)">Perhitungan Step by Step</h4>
      <div class="table-wrap" style="margin-bottom:16px">
        <table class="data-table compact-table">
          <thead>
            <tr>
              <th class="num">Kode</th>
              <th>Indikator</th>
              <th class="num">Bobot</th>
              <th class="num">Rating</th>
              <th>Uraian</th>
              <th class="num">Produk</th>
              <th>No. Pasangan</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
            <tr style="background:#f1f5f9;font-weight:700">
              <td colspan="2">Total</td>
              <td class="num">15</td>
              <td class="num">-</td>
              <td>Total produk ÷ 15 = ${entry.total_product} ÷ 15 = ${formatNum(entry.score)}</td>
              <td class="num">${entry.total_product}</td>
              <td>Bobot valid</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h4 style="margin:0 0 8px;color:var(--blue-900)">Kontribusi Produk per Indikator</h4>
      <div class="chart-box" style="min-height:auto;margin-bottom:16px">${barChartHtml}</div>

      <details class="accordion-card" style="border:1px solid var(--blue-100);border-radius:10px">
        <summary class="accordion-summary" style="padding:10px 14px">
          <strong>Lihat 15 Pilihan Perbandingan Berpasangan (Bagian A)</strong>
          <span class="accordion-chevron">▾</span>
        </summary>
        <div class="table-wrap" style="border:0;border-top:1px solid var(--blue-100);border-radius:0">
          <table class="data-table compact-table">
            <thead>
              <tr>
                <th class="num">No</th>
                <th>Indikator A</th>
                <th>Indikator B</th>
                <th class="num">Pilihan</th>
                <th class="num">Terpilih</th>
              </tr>
            </thead>
            <tbody>${pairTableRows}</tbody>
          </table>
        </div>
      </details>
    `;

    $('modalFooter').innerHTML = `
      <a class="btn btn-outline btn-sm" href="/api/export/xlsx">Download Excel (.xlsx)</a>
      <button type="button" class="btn btn-primary btn-sm" id="modalOkBtn">Tutup</button>
    `;
    $('modalOkBtn').onclick = closeModal;
    $('detailModal').hidden = false;
  }

  function closeModal() {
    $('detailModal').hidden = true;
  }

  async function deleteRespondent(code) {
    if (!confirm(`Hapus data responden ${code}? File Excel real-time juga akan diperbarui.`)) return;
    try {
      const res = await fetch(`/api/responses/${encodeURIComponent(code)}`, { method: 'DELETE' });
      if (res.status === 401) {
        showLoginView();
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Gagal menghapus data.');
      showToast(`Responden ${code} dihapus dan Excel diperbarui.`, 'success');
      loadResponses();
    } catch (err) {
      showToast(`Gagal menghapus: ${err.message}`, 'error');
    }
  }

  function init() {
    $('loginForm').addEventListener('submit', handleLogin);
    $('logoutBtn').addEventListener('click', handleLogout);
    $('searchInput').addEventListener('input', renderTable);
    $('categoryFilter').addEventListener('change', renderTable);
    $('closeModalBtn').addEventListener('click', closeModal);
    $('detailModal').addEventListener('click', (e) => {
      if (e.target === $('detailModal')) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('detailModal').hidden) closeModal();
    });
    $('rekapBody').addEventListener('click', (e) => {
      const dBtn = e.target.closest('[data-detail]');
      if (dBtn) {
        const entry = state.responses.find((r) => r.code === dBtn.dataset.detail);
        if (entry) showDetailModal(entry);
        return;
      }
      const delBtn = e.target.closest('[data-delete]');
      if (delBtn) deleteRespondent(delBtn.dataset.delete);
    });

    checkSession();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
