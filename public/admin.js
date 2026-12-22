(() => {
  'use strict';

  const EXCEL_ORDER = ['MD', 'PD', 'TD', 'OP', 'FR', 'EF'];
  const IND_INFO = {
    MD: { name: 'Kebutuhan Mental', idCode: 'KM' },
    PD: { name: 'Kebutuhan Fisik', idCode: 'KF' },
    TD: { name: 'Kebutuhan Waktu', idCode: 'KW' },
    OP: { name: 'Performansi', idCode: 'P' },
    FR: { name: 'Tingkat Frustrasi', idCode: 'TF' },
    EF: { name: 'Usaha', idCode: 'TU' },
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
    pollTimer: null,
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

  function showLoginView(message = '') {
    stopPolling();
    $('loginView').hidden = false;
    $('dashboardView').hidden = true;
    $('adminHeaderActions').hidden = true;
    if (message) {
      $('loginError').textContent = message;
      $('loginError').hidden = false;
    } else {
      $('loginError').hidden = true;
    }
  }

  function showDashboardView() {
    $('loginView').hidden = true;
    $('dashboardView').hidden = false;
    $('adminHeaderActions').hidden = false;
    loadResponses();
    startPolling();
  }

  function startPolling() {
    stopPolling();
    state.pollTimer = setInterval(() => {
      if (!document.hidden && !$('dashboardView').hidden) {
        loadResponses(true);
      }
    }, 10000);
  }

  function stopPolling() {
    if (state.pollTimer) {
      clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
  }

  async function checkSession() {
    try {
      const res = await fetch('/api/admin/check', { cache: 'no-store' });
      const data = await res.json();
      if (!data.passwordConfigured) {
        showLoginView('ADMIN_PASSWORD belum diatur di Environment Variables server / Vercel.');
        return;
      }
      if (data.authenticated) {
        showDashboardView();
      } else {
        showLoginView();
      }
    } catch {
      showLoginView('Tidak dapat terhubung ke server.');
    }
  }

  async function handleLogin(e) {
    e.preventDefault();
    const pwd = $('adminPasswordInput').value;
    const btn = $('loginBtn');
    $('loginError').hidden = true;
    btn.disabled = true;

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: pwd }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Login gagal.');
      }
      $('adminPasswordInput').value = '';
      showDashboardView();
      showToast('Berhasil masuk ke Dashboard Admin.', 'success');
    } catch (err) {
      $('loginError').textContent = err.message;
      $('loginError').hidden = false;
    } finally {
      btn.disabled = false;
    }
  }

  async function handleLogout() {
    await fetch('/api/admin/logout', { method: 'POST' });
    showLoginView();
    showToast('Anda telah keluar dari panel admin.', 'info');
  }

  async function loadResponses(silent = false) {
    try {
      const res = await fetch('/api/admin/responses', { cache: 'no-store' });
      if (res.status === 401) {
        showLoginView('Sesi berakhir. Silakan login kembali.');
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Gagal memuat data.');
      }

      state.responses = data.responses || [];
      state.summary = data.summary;

      const modeLabel =
        data.storageMode === 'google_sheets'
          ? 'Sumber data: Google Sheets Real-Time (sinkronisasi otomatis)'
          : 'Sumber data: Penyimpanan Lokal (data/responses.json + output/Hasil_Kuesioner_NASA_TLX.xlsx)';
      $('storageModeText').textContent = modeLabel;

      if (data.sheetsUrl) {
        $('openSheetsBtn').href = data.sheetsUrl;
        $('openSheetsBtn').hidden = false;
      } else {
        $('openSheetsBtn').hidden = true;
      }

      const now = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      $('lastSyncText').textContent = `Diperbarui otomatis setiap 10 detik • Sinkron terakhir: ${now}`;
      $('syncLabel').textContent = 'Real-Time Aktif';
      $('syncPill').classList.add('connected');
      $('syncPill').classList.remove('offline');

      renderDashboard();
      if (!silent) showToast('Data rekap diperbarui.', 'info');
    } catch (err) {
      $('syncLabel').textContent = 'Gangguan Koneksi';
      $('syncPill').classList.remove('connected');
      $('syncPill').classList.add('offline');
      if (!silent) showToast(`Gagal memuat: ${err.message}`, 'error');
    }
  }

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
        String(r.code || '').toLowerCase().includes(q) ||
        String(r.nama || '').toLowerCase().includes(q) ||
        String(r.unit_display || '').toLowerCase().includes(q) ||
        String(r.pekerjaan || '').toLowerCase().includes(q)
      );
    });

    if (filtered.length === 0) {
      $('rekapBody').innerHTML =
        '<tr><td colspan="15" class="empty-cell">' +
        (state.responses.length === 0
          ? 'Belum ada responden yang mengisi kuesioner.'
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
          <div style="font-size:0.86rem;opacity:.88">${esc(entry.unit_display || entry.pekerjaan)} • ${esc(entry.tanggal)} • Usia ${entry.usia} tahun</div>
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
              <td>${entry.total_product} ÷ 15 = ${formatNum(entry.score)}</td>
              <td class="num">${entry.total_product}</td>
              <td>Bobot valid</td>
            </tr>
          </tbody>
        </table>
      </div>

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
    $('detailModal').hidden = false;
  }

  async function deleteRespondent(code) {
    if (!confirm(`Hapus data responden ${code}? Spreadsheet & file Excel akan ikut diperbarui.`)) return;
    try {
      const res = await fetch(`/api/admin/responses?code=${encodeURIComponent(code)}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Gagal menghapus data.');
      showToast(`Responden ${code} berhasil dihapus.`, 'success');
      loadResponses(true);
    } catch (err) {
      showToast(`Gagal menghapus: ${err.message}`, 'error');
    }
  }

  function init() {
    $('loginForm').addEventListener('submit', handleLogin);
    $('logoutBtn').addEventListener('click', handleLogout);
    $('refreshBtn').addEventListener('click', () => loadResponses(false));
    $('copyFormLinkBtn').addEventListener('click', async () => {
      const url = `${window.location.origin}/`;
      try {
        await navigator.clipboard.writeText(url);
        showToast(`Link kuesioner disalin: ${url}`, 'success');
      } catch {
        prompt('Salin link kuesioner untuk responden:', url);
      }
    });
    $('searchInput').addEventListener('input', renderTable);
    $('categoryFilter').addEventListener('change', renderTable);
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
    $('closeModalBtn').addEventListener('click', () => ($('detailModal').hidden = true));
    $('modalOkBtn').addEventListener('click', () => ($('detailModal').hidden = true));
    $('detailModal').addEventListener('click', (e) => {
      if (e.target === $('detailModal')) $('detailModal').hidden = true;
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('detailModal').hidden) $('detailModal').hidden = true;
    });

    checkSession();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
