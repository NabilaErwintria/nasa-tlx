"""Generator & updater Excel NASA-TLX yang sesuai format Kuesioner_NASA_TLX_27_Responden.xlsx."""

from __future__ import annotations

import os
import tempfile
from pathlib import Path
from typing import Any

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

# Urutan indikator sesuai sheet Rekap & sheet responden Excel acuan (rows 23-28 dan 33-38)
INDICATORS = [
    (
        "MD",
        "KM",
        "Kebutuhan Mental",
        "Seberapa besar usaha mental yang dibutuhkan untuk pekerjaan Anda?",
    ),
    (
        "PD",
        "KF",
        "Kebutuhan Fisik",
        "Seberapa besar usaha fisik yang dibutuhkan untuk pekerjaan Anda?",
    ),
    (
        "TD",
        "KW",
        "Kebutuhan Waktu",
        "Seberapa besar tekanan waktu yang Anda rasakan saat melakukan pekerjaan?",
    ),
    (
        "OP",
        "P",
        "Performansi",
        "Seberapa besar tingkat keberhasilan Anda dalam melakukan pekerjaan?",
    ),
    (
        "FR",
        "TF",
        "Tingkat Frustrasi",
        "Seberapa besar kecemasan, perasaan tertekan, dan stres yang Anda rasakan dalam pekerjaan?",
    ),
    (
        "EF",
        "TU",
        "Usaha",
        "Seberapa besar kerja mental dan fisik yang dibutuhkan untuk menyelesaikan pekerjaan?",
    ),
]

INDICATOR_NAMES = {code: name for code, _, name, _ in INDICATORS}
CODE_ORDER = [code for code, _, _, _ in INDICATORS]

# 15 pasangan perbandingan berpasangan (identik dengan PDF Lampiran hal. 89 & Excel rows 5-19)
PAIRS = [
    ("MD", "PD"),
    ("MD", "TD"),
    ("MD", "OP"),
    ("MD", "EF"),
    ("MD", "FR"),
    ("PD", "TD"),
    ("PD", "OP"),
    ("PD", "EF"),
    ("PD", "FR"),
    ("TD", "OP"),
    ("TD", "EF"),
    ("TD", "FR"),
    ("OP", "EF"),
    ("OP", "FR"),
    ("EF", "FR"),
]

# Styles matching Kuesioner_NASA_TLX_27_Responden.xlsx
FONT_NAME = "Arial"
FONT_NORMAL = Font(name=FONT_NAME, size=10, color="000000")
FONT_BOLD = Font(name=FONT_NAME, size=10, bold=True, color="000000")
FONT_INPUT_BLUE = Font(name=FONT_NAME, size=10, color="0000FF")
FONT_LINK_GREEN = Font(name=FONT_NAME, size=10, color="008000")
FONT_TITLE = Font(name=FONT_NAME, size=11, bold=True, color="0F2A52")

FILL_HEADER = PatternFill(fill_type="solid", fgColor="D9E1F2")
FILL_HIGHLIGHT = PatternFill(fill_type="solid", fgColor="FFF2CC")
FILL_NOTE = PatternFill(fill_type="solid", fgColor="EEF4FF")

THIN_SIDE = Side(style="thin", color="000000")
BORDER_CELL = Border(left=THIN_SIDE, right=THIN_SIDE, top=THIN_SIDE, bottom=THIN_SIDE)

ALIGN_TOP_WRAP = Alignment(vertical="top", wrap_text=True)
ALIGN_CENTER_TOP_WRAP = Alignment(horizontal="center", vertical="top", wrap_text=True)
ALIGN_LEFT_TOP = Alignment(vertical="top", wrap_text=False)


def safe_text(value: Any) -> Any:
    """Mencegah formula injection saat teks diawali =, +, -, atau @."""
    if isinstance(value, str) and value and value[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + value
    return value


def classify_score(score: float) -> str:
    """Klasifikasi beban kerja mengikuti rumus Excel acuan."""
    if score > 80:
        return "Sangat Tinggi"
    if score > 60:
        return "Tinggi"
    if score > 40:
        return "Sedang"
    return "Di bawah Sedang"


def compute_nasa_tlx(pilihan_ab: list[str], ratings: dict[str, float]) -> dict[str, Any]:
    """Menghitung tally bobot, produk, total produk, skor, dan kategori NASA-TLX."""
    if len(pilihan_ab) != 15:
        raise ValueError("Pilihan perbandingan berpasangan harus berjumlah tepat 15.")

    weights = {code: 0 for code in CODE_ORDER}
    pair_numbers = {code: [] for code in CODE_ORDER}
    selected_codes = []

    for idx, choice in enumerate(pilihan_ab):
        c = str(choice).strip().upper()
        if c not in ("A", "B"):
            raise ValueError(f"Pilihan pasangan nomor {idx + 1} harus A atau B.")
        chosen = PAIRS[idx][0] if c == "A" else PAIRS[idx][1]
        weights[chosen] += 1
        pair_numbers[chosen].append(idx + 1)
        selected_codes.append(chosen)

    products = {}
    clean_ratings = {}
    for code in CODE_ORDER:
        val = float(ratings[code])
        if val < 0 or val > 100:
            raise ValueError(f"Rating {code} harus berada pada rentang 0 sampai 100.")
        clean_ratings[code] = int(val) if val.is_integer() else round(val, 2)
        products[code] = round(weights[code] * clean_ratings[code], 2)

    total_product = round(sum(products.values()), 2)
    if float(total_product).is_integer():
        total_product = int(total_product)
    score = round(total_product / 15.0, 2)
    category = classify_score(total_product / 15.0)

    return {
        "weights": weights,
        "ratings": clean_ratings,
        "products": products,
        "pair_numbers": pair_numbers,
        "selected_codes": selected_codes,
        "total_product": total_product,
        "score": score,
        "category": category,
    }


def _set_cell(
    ws,
    row: int,
    col: int,
    value: Any,
    *,
    font: Font = FONT_NORMAL,
    fill: PatternFill | None = None,
    border: Border | None = BORDER_CELL,
    alignment: Alignment = ALIGN_TOP_WRAP,
    number_format: str | None = None,
):
    cell = ws.cell(row=row, column=col, value=value)
    cell.font = font
    if fill is not None:
        cell.fill = fill
    if border is not None:
        cell.border = border
    cell.alignment = alignment
    if number_format:
        cell.number_format = number_format
    return cell


def _build_baca_dulu(ws, total_responses: int, last_updated: str) -> None:
    ws.column_dimensions["A"].width = 112.0
    notes = [
        ("HASIL KUESIONER PENGUKURAN BEBAN KERJA MENTAL (NASA-TLX)", FONT_TITLE),
        (
            "Rumus: Produk = bobot × rating; Skor = jumlah produk ÷ 15. Bobot berasal dari 15 perbandingan berpasangan.",
            FONT_NORMAL,
        ),
        (
            "File ini diperbarui secara otomatis (real-time) setiap kali ada responden baru mengirim kuesioner melalui website.",
            FONT_BOLD,
        ),
        (
            "Struktur workbook mengikuti format Kuesioner_NASA_TLX_27_Responden.xlsx: sheet 'Baca Dulu', 'Rekap', dan satu sheet per responden (R-1, R-2, ...).",
            FONT_NORMAL,
        ),
        (
            "Sheet 'Rekap' menampilkan kode, nama responden, unit/pekerjaan, nilai produk tiap indikator (MD, PD, TD, OP, FR, EF), total produk, skor, kategori, tanggal, dan usia.",
            FONT_NORMAL,
        ),
        (
            "Batas kategori: >80 Sangat Tinggi; >60 s.d. 80 Tinggi; >40 s.d. 60 Sedang; ≤40 Di bawah Sedang.",
            FONT_NORMAL,
        ),
        (
            "Keterangan warna: teks biru = input responden (dapat diubah langsung di Excel), teks hijau = tautan rumus antar-sheet, header biru muda (#D9E1F2), highlight skor/kategori (#FFF2CC).",
            FONT_NORMAL,
        ),
        (
            "Keterangan kode indikator: MD/KM = Kebutuhan Mental, PD/KF = Kebutuhan Fisik, TD/KW = Kebutuhan Waktu, OP/P = Performansi, FR/TF = Tingkat Frustrasi, EF/TU = Usaha.",
            FONT_NORMAL,
        ),
        (f"Total responden tersimpan saat ini: {total_responses} orang.", FONT_BOLD),
        (f"Pembaruan terakhir: {last_updated or '-'}", FONT_NORMAL),
    ]
    for r, (text, font) in enumerate(notes, start=1):
        cell = ws.cell(row=r, column=1, value=text)
        cell.font = font
        cell.alignment = ALIGN_TOP_WRAP
        if r in (4, 5, 7, 8):
            ws.row_dimensions[r].height = 28.0
        else:
            ws.row_dimensions[r].height = 19.0
    ws.views.sheetView[0].showGridLines = True


def _build_rekap(ws, responses: list[dict[str, Any]]) -> None:
    headers = [
        "Kode",
        "Responden",
        "Unit",
        "MD",
        "PD",
        "TD",
        "OP",
        "FR",
        "EF",
        "Total produk",
        "Skor",
        "Kategori",
        "Tanggal",
        "Usia",
    ]
    col_widths = {
        1: 9.0,
        2: 24.0,
        3: 38.0,
        4: 8.0,
        5: 8.0,
        6: 8.0,
        7: 8.0,
        8: 8.0,
        9: 8.0,
        10: 13.0,
        11: 10.0,
        12: 16.0,
        13: 13.0,
        14: 8.0,
    }
    for col_idx, width in col_widths.items():
        ws.column_dimensions[get_column_letter(col_idx)].width = width

    ws.row_dimensions[1].height = 22.0
    for col_idx, text in enumerate(headers, start=1):
        _set_cell(
            ws,
            1,
            col_idx,
            text,
            font=FONT_BOLD,
            fill=FILL_HEADER,
            border=BORDER_CELL,
            alignment=ALIGN_CENTER_TOP_WRAP if col_idx >= 4 else ALIGN_TOP_WRAP,
        )

    for idx, resp in enumerate(responses, start=2):
        code = resp["code"]
        sheet_ref = f"'{code}'"
        unit_display = resp.get("unit_display") or resp.get("pekerjaan") or "-"

        _set_cell(ws, idx, 1, safe_text(code), alignment=ALIGN_TOP_WRAP)
        _set_cell(ws, idx, 2, safe_text(resp["nama"]), alignment=ALIGN_TOP_WRAP)
        _set_cell(ws, idx, 3, safe_text(unit_display), alignment=ALIGN_TOP_WRAP)

        # Cross-sheet links for MD, PD, TD, OP, FR, EF (D33..D38)
        for offset in range(6):
            _set_cell(
                ws,
                idx,
                4 + offset,
                f"={sheet_ref}!D{33 + offset}",
                font=FONT_LINK_GREEN,
                alignment=ALIGN_CENTER_TOP_WRAP,
            )

        # Total produk (D39), Skor (D40), Kategori (D41)
        _set_cell(
            ws,
            idx,
            10,
            f"={sheet_ref}!D39",
            font=FONT_LINK_GREEN,
            alignment=ALIGN_CENTER_TOP_WRAP,
        )
        _set_cell(
            ws,
            idx,
            11,
            f"={sheet_ref}!D40",
            font=FONT_LINK_GREEN,
            alignment=ALIGN_CENTER_TOP_WRAP,
            number_format="0.00",
        )
        _set_cell(
            ws,
            idx,
            12,
            f"={sheet_ref}!D41",
            font=FONT_LINK_GREEN,
            alignment=ALIGN_CENTER_TOP_WRAP,
        )
        _set_cell(ws, idx, 13, safe_text(resp.get("tanggal", "")), alignment=ALIGN_CENTER_TOP_WRAP)
        _set_cell(ws, idx, 14, resp.get("usia", ""), alignment=ALIGN_CENTER_TOP_WRAP)

        if len(str(unit_display)) > 36 or len(str(resp["nama"])) > 24:
            ws.row_dimensions[idx].height = 28.0
        else:
            ws.row_dimensions[idx].height = 19.0

    ws.freeze_panes = "D2"
    ws.auto_filter.ref = f"A1:N{max(1, len(responses) + 1)}"


def _build_respondent_sheet(ws, resp: dict[str, Any]) -> None:
    col_widths = {"A": 8.0, "B": 30.0, "C": 54.0, "D": 20.0, "E": 24.0}
    for letter, width in col_widths.items():
        ws.column_dimensions[letter].width = width

    code = resp["code"]
    nama = safe_text(resp["nama"])
    unit_display = safe_text(resp.get("unit_display") or resp.get("pekerjaan") or "-")
    tanggal = safe_text(resp.get("tanggal", ""))
    usia = resp.get("usia", "")
    pilihan = resp["pilihan"]
    ratings = resp["ratings"]
    pair_numbers = resp.get("pair_numbers") or compute_nasa_tlx(pilihan, ratings)["pair_numbers"]

    # Header identity
    ws.cell(row=1, column=1, value=f"KUESIONER NASA-TLX: {nama} ({code})").font = FONT_BOLD
    ws.cell(row=1, column=1).alignment = ALIGN_LEFT_TOP
    ws.cell(
        row=2,
        column=1,
        value=f"{unit_display} | Tanggal: {tanggal} | Usia: {usia} tahun",
    ).font = FONT_NORMAL
    ws.cell(row=2, column=1).alignment = ALIGN_LEFT_TOP
    ws.cell(
        row=3,
        column=1,
        value="Bagian A (Pembobotan): pada tiap pasangan, pilih yang lebih dominan. Isi A atau B di kolom biru.",
    ).font = FONT_NORMAL
    ws.cell(row=3, column=1).alignment = ALIGN_LEFT_TOP

    # Table A headers (Row 4)
    for col_idx, text in enumerate(
        ["No", "Indikator A", "Indikator B", "Pilihan (A/B)", "Indikator terpilih"], start=1
    ):
        _set_cell(
            ws,
            4,
            col_idx,
            text,
            font=FONT_BOLD,
            fill=FILL_HEADER,
            alignment=ALIGN_CENTER_TOP_WRAP if col_idx in (1, 4, 5) else ALIGN_TOP_WRAP,
        )

    # Table A rows (Rows 5-19)
    for idx, (ind_a, ind_b) in enumerate(PAIRS):
        r = 5 + idx
        _set_cell(ws, r, 1, idx + 1, alignment=ALIGN_CENTER_TOP_WRAP)
        _set_cell(ws, r, 2, f"{INDICATOR_NAMES[ind_a]} ({ind_a})", alignment=ALIGN_TOP_WRAP)
        _set_cell(ws, r, 3, f"{INDICATOR_NAMES[ind_b]} ({ind_b})", alignment=ALIGN_TOP_WRAP)
        _set_cell(ws, r, 4, str(pilihan[idx]).upper(), font=FONT_INPUT_BLUE, alignment=ALIGN_CENTER_TOP_WRAP)
        _set_cell(
            ws,
            r,
            5,
            f'=IF(D{r}="A","{ind_a}",IF(D{r}="B","{ind_b}",""))',
            alignment=ALIGN_CENTER_TOP_WRAP,
        )

    # Bagian B header (Rows 21-22)
    ws.cell(
        row=21,
        column=1,
        value="Bagian B (Rating): beri nilai 0-100 untuk setiap indikator.",
    ).font = FONT_NORMAL
    ws.cell(row=21, column=1).alignment = ALIGN_LEFT_TOP

    for col_idx, text in enumerate(
        ["Kode", "Indikator", "Pertanyaan", "Rating (0-100)", "Keterangan"], start=1
    ):
        _set_cell(
            ws,
            22,
            col_idx,
            text,
            font=FONT_BOLD,
            fill=FILL_HEADER,
            alignment=ALIGN_CENTER_TOP_WRAP if col_idx in (1, 4) else ALIGN_TOP_WRAP,
        )

    # Bagian B rows (Rows 23-28)
    for idx, (ind_code, _id_code, name, question) in enumerate(INDICATORS):
        r = 23 + idx
        ws.row_dimensions[r].height = 28.0
        _set_cell(ws, r, 1, ind_code, alignment=ALIGN_CENTER_TOP_WRAP)
        _set_cell(ws, r, 2, name, alignment=ALIGN_TOP_WRAP)
        _set_cell(ws, r, 3, question, alignment=ALIGN_TOP_WRAP)
        _set_cell(ws, r, 4, ratings[ind_code], font=FONT_INPUT_BLUE, alignment=ALIGN_CENTER_TOP_WRAP)
        _set_cell(ws, r, 5, "Input kuesioner online", alignment=ALIGN_TOP_WRAP)

    # Step-by-step calculation (Rows 30-41)
    ws.cell(row=30, column=1, value="PERHITUNGAN STEP BY STEP").font = FONT_BOLD
    ws.cell(row=30, column=1).alignment = ALIGN_LEFT_TOP
    ws.cell(
        row=31,
        column=1,
        value="Langkah 1. Bobot = berapa kali indikator dipilih di Bagian A.  Langkah 2. Rating diambil dari Bagian B.  Langkah 3. Produk = bobot × rating.",
    ).font = FONT_NORMAL
    ws.cell(row=31, column=1).alignment = ALIGN_LEFT_TOP

    for col_idx, text in enumerate(
        ["Kode", "Bobot (tally)", "Uraian perhitungan", "Produk", "Nomor pasangan terpilih"], start=1
    ):
        _set_cell(
            ws,
            32,
            col_idx,
            text,
            font=FONT_BOLD,
            fill=FILL_HEADER,
            alignment=ALIGN_CENTER_TOP_WRAP if col_idx in (1, 2, 4) else ALIGN_TOP_WRAP,
        )

    for idx, (ind_code, _, _, _) in enumerate(INDICATORS):
        r = 33 + idx
        s = 23 + idx
        nums = pair_numbers.get(ind_code, [])
        nums_str = ", ".join(str(n) for n in nums) if nums else "-"
        _set_cell(ws, r, 1, ind_code, alignment=ALIGN_CENTER_TOP_WRAP)
        _set_cell(ws, r, 2, f"=COUNTIF($E$5:$E$19,A{r})", alignment=ALIGN_CENTER_TOP_WRAP)
        _set_cell(
            ws,
            r,
            3,
            f'=IF(B{r}=0,"Bobot 0, produk = 0",B{r}&" × "&ROUND(D{s},2)&" = "&ROUND(D{r},2))',
            alignment=ALIGN_TOP_WRAP,
        )
        _set_cell(ws, r, 4, f"=B{r}*N(D{s})", alignment=ALIGN_CENTER_TOP_WRAP)
        _set_cell(ws, r, 5, nums_str, alignment=ALIGN_TOP_WRAP)

    # Total row (Row 39)
    ws.row_dimensions[39].height = 28.0
    _set_cell(ws, 39, 1, "Total", font=FONT_BOLD, alignment=ALIGN_CENTER_TOP_WRAP)
    _set_cell(ws, 39, 2, "=SUM(B33:B38)", font=FONT_BOLD, alignment=ALIGN_CENTER_TOP_WRAP)
    _set_cell(
        ws,
        39,
        3,
        '="Langkah 4. Total produk = "&D33&" + "&D34&" + "&D35&" + "&D36&" + "&D37&" + "&D38&" = "&D39',
        font=FONT_BOLD,
        alignment=ALIGN_TOP_WRAP,
    )
    _set_cell(ws, 39, 4, "=SUM(D33:D38)", font=FONT_BOLD, alignment=ALIGN_CENTER_TOP_WRAP)
    _set_cell(ws, 39, 5, '=IF(B39=15,"Bobot valid","Cek: bobot harus 15")', alignment=ALIGN_TOP_WRAP)

    # Skor row (Row 40)
    _set_cell(ws, 40, 1, "Skor", font=FONT_BOLD, alignment=ALIGN_CENTER_TOP_WRAP)
    _set_cell(ws, 40, 2, "Skor = total ÷ 15", alignment=ALIGN_TOP_WRAP)
    _set_cell(ws, 40, 3, '="Langkah 5. "&D39&" ÷ 15 = "&TEXT(D40,"0.00")', alignment=ALIGN_TOP_WRAP)
    _set_cell(
        ws,
        40,
        4,
        "=D39/15",
        font=FONT_BOLD,
        fill=FILL_HIGHLIGHT,
        alignment=ALIGN_CENTER_TOP_WRAP,
        number_format="0.00",
    )

    # Kategori row (Row 41)
    ws.row_dimensions[41].height = 28.0
    _set_cell(ws, 41, 1, "Kategori", font=FONT_BOLD, alignment=ALIGN_CENTER_TOP_WRAP)
    _set_cell(ws, 41, 2, "Langkah 6. Klasifikasi", alignment=ALIGN_TOP_WRAP)
    _set_cell(
        ws,
        41,
        3,
        ">80 Sangat Tinggi; >60 s.d. 80 Tinggi; >40 s.d. 60 Sedang",
        alignment=ALIGN_TOP_WRAP,
    )
    _set_cell(
        ws,
        41,
        4,
        '=IF(D40>80,"Sangat Tinggi",IF(D40>60,"Tinggi",IF(D40>40,"Sedang","Di bawah Sedang")))',
        font=FONT_BOLD,
        fill=FILL_HIGHLIGHT,
        alignment=ALIGN_CENTER_TOP_WRAP,
    )

    # Note row (Row 43, merged A43:E43)
    ws.merge_cells("A43:E43")
    ws.row_dimensions[43].height = 32.0
    note_text = (
        f"Catatan: Data dikirim melalui Kuesioner Web NASA-TLX pada {resp.get('submitted_at', '-')}. "
        "Sel berwarna biru (pilihan A/B dan rating) dapat diubah; seluruh perhitungan menyesuaikan otomatis."
    )
    for col_idx in range(1, 6):
        c = ws.cell(row=43, column=col_idx)
        c.fill = FILL_NOTE
        c.border = BORDER_CELL
        c.font = FONT_NORMAL
        c.alignment = ALIGN_TOP_WRAP
    ws.cell(row=43, column=1, value=note_text)


def build_workbook(responses: list[dict[str, Any]]) -> Workbook:
    """Membuat objek openpyxl Workbook lengkap dari daftar responden."""
    wb = Workbook()
    wb.calculation.calcMode = "auto"
    wb.calculation.fullCalcOnLoad = True

    ws_info = wb.active
    ws_info.title = "Baca Dulu"
    last_updated = responses[-1].get("submitted_at", "-") if responses else "-"
    _build_baca_dulu(ws_info, len(responses), last_updated)

    ws_rekap = wb.create_sheet(title="Rekap")
    _build_rekap(ws_rekap, responses)

    for resp in responses:
        ws_resp = wb.create_sheet(title=resp["code"])
        _build_respondent_sheet(ws_resp, resp)

    return wb


def save_workbook_atomic(responses: list[dict[str, Any]], output_path: Path) -> tuple[bool, str]:
    """Menyimpan workbook secara atomik. Mengembalikan (sukses_ke_file_utama, pesan)."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    wb = build_workbook(responses)

    fd, tmp_name = tempfile.mkstemp(suffix=".xlsx", dir=str(output_path.parent))
    os.close(fd)
    try:
        wb.save(tmp_name)
        os.replace(tmp_name, output_path)
        return True, f"File Excel real-time diperbarui: {output_path.name}"
    except PermissionError:
        # Biasanya terjadi di Windows jika file sedang dibuka di Microsoft Excel
        fallback_path = output_path.with_name(f"{output_path.stem}_TERBARU.xlsx")
        try:
            os.replace(tmp_name, fallback_path)
        except OSError:
            if os.path.exists(tmp_name):
                os.remove(tmp_name)
        return (
            False,
            f"File {output_path.name} sedang dibuka di Excel sehingga dikunci Windows. "
            f"Salinan terbaru disimpan ke {fallback_path.name}, dan tombol Download Excel selalu menyediakan versi terbaru.",
        )
    except Exception:
        if os.path.exists(tmp_name):
            os.remove(tmp_name)
        raise
