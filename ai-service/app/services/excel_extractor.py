import io
from openpyxl import load_workbook
import xlrd
from .. import config
from ..security import validate_zip_archive_safety
from .text_cleaner import clean_extracted_text, has_meaningful_text


def _stringify_cell(val) -> str:
    if val is None:
        return ""
    text = str(val).strip()
    return text


def _build_structured_sheet_text(sheet_name: str, headers: list[str], rows: list[tuple[int, list[str]]]) -> str:
    lines: list[str] = [f"Sheet: {sheet_name}"]
    for row_num, values in rows:
        lines.append(f"\nRow {row_num}:")
        for col_idx, cell_val in enumerate(values):
            if not cell_val:
                continue
            col_label = (
                headers[col_idx]
                if col_idx < len(headers) and headers[col_idx]
                else f"Column {col_idx + 1}"
            )
            lines.append(f"{col_label}: {cell_val}")
    return "\n".join(lines).strip()


def extract_xlsx(file_bytes: bytes) -> dict:
    """
    Extract multi-sheet structured requirement records from .xlsx workbooks using openpyxl.
    Never executes macros, formulas, or external links.
    Distinguishes cached formula values from unavailable calculated values.
    """
    validate_zip_archive_safety(file_bytes, label="XLSX workbook")

    try:
        wb_values = load_workbook(io.BytesIO(file_bytes), data_only=True, read_only=True)
        wb_formulas = load_workbook(io.BytesIO(file_bytes), data_only=False, read_only=True)
    except Exception as exc:
        raise ValueError("Unable to open Excel (.xlsx) workbook. The file may be corrupted or encrypted.") from exc

    try:
        sheet_names = wb_values.sheetnames
        if not sheet_names:
            raise ValueError("The uploaded Excel workbook contains no sheets.")

        warnings: list[str] = []
        if len(sheet_names) > config.MAX_EXCEL_SHEETS:
            warnings.append(
                f"Workbook has {len(sheet_names)} sheets; processed the first {config.MAX_EXCEL_SHEETS} sheets."
            )
            sheet_names = sheet_names[: config.MAX_EXCEL_SHEETS]

        sections: list[dict] = []
        raw_parts: list[str] = []
        cleaned_parts: list[str] = []
        uncached_formula_count = 0

        for idx, sheet_name in enumerate(sheet_names, start=1):
            ws_val = wb_values[sheet_name]
            ws_frm = wb_formulas[sheet_name]

            val_iter = ws_val.iter_rows(values_only=True)
            frm_iter = ws_frm.iter_rows(values_only=True)

            headers: list[str] = []
            structured_rows: list[tuple[int, list[str]]] = []
            row_limit_hit = False

            for row_num, (val_row, frm_row) in enumerate(zip(val_iter, frm_iter), start=1):
                if row_num > config.MAX_EXCEL_ROWS_PER_SHEET:
                    row_limit_hit = True
                    break

                processed_cells: list[str] = []
                for c_idx in range(max(len(val_row), len(frm_row))):
                    v = val_row[c_idx] if c_idx < len(val_row) else None
                    f = frm_row[c_idx] if c_idx < len(frm_row) else None
                    is_formula = isinstance(f, str) and f.startswith("=")

                    if v is not None and str(v).strip() != "":
                        processed_cells.append(_stringify_cell(v))
                    elif is_formula:
                        uncached_formula_count += 1
                        processed_cells.append("[formula value unavailable - cached value missing]")
                    else:
                        processed_cells.append("")

                if not any(processed_cells):
                    continue

                if not headers:
                    headers = [
                        c if c else f"Column {i + 1}"
                        for i, c in enumerate(processed_cells)
                    ]
                    continue

                structured_rows.append((row_num, processed_cells))

            if row_limit_hit:
                warnings.append(
                    f"Sheet '{sheet_name}' exceeded {config.MAX_EXCEL_ROWS_PER_SHEET} rows and was truncated."
                )

            if not structured_rows and headers:
                # Single-row sheet with only header/values
                structured_rows.append((1, headers))
                headers = [f"Column {i + 1}" for i in range(len(headers))]

            if not structured_rows:
                continue

            sheet_raw = _build_structured_sheet_text(sheet_name, headers, structured_rows)
            sheet_clean = clean_extracted_text(sheet_raw, is_ocr=False)

            sections.append(
                {
                    "pageNumber": idx,
                    "sheetName": sheet_name,
                    "sourceRef": f"Sheet: {sheet_name} ({len(structured_rows)} rows)",
                    "extractionMethod": "excel_xlsx",
                    "rawText": sheet_raw,
                    "cleanedText": sheet_clean,
                    "ocrConfidence": None,
                    "lowConfidence": False,
                    "warnings": [],
                }
            )
            raw_parts.append(sheet_raw)
            cleaned_parts.append(sheet_clean)

        if uncached_formula_count > 0:
            warnings.append(
                f"{uncached_formula_count} formula cell(s) had no cached value and were flagged without executing formulas."
            )

        full_raw = "\n\n".join(raw_parts).strip()
        full_cleaned = "\n\n".join(cleaned_parts).strip()

        if not has_meaningful_text(full_cleaned):
            raise ValueError("No readable tabular requirement data was found in this Excel (.xlsx) workbook.")

        return {
            "extractionMethod": "excel_xlsx",
            "rawText": full_raw,
            "cleanedText": full_cleaned,
            "ocrConfidence": None,
            "needsReview": uncached_formula_count > 0,
            "warnings": warnings,
            "pageCount": len(sections),
            "sections": sections,
        }
    finally:
        wb_values.close()
        wb_formulas.close()


def extract_xls(file_bytes: bytes) -> dict:
    """Extract multi-sheet structured records from legacy Excel (.xls) workbooks using xlrd."""
    try:
        wb = xlrd.open_workbook(file_contents=file_bytes)
    except Exception as exc:
        raise ValueError("Unable to open legacy Excel (.xls) workbook. The file may be corrupted or encrypted.") from exc

    sheet_names = wb.sheet_names()
    if not sheet_names:
        raise ValueError("The uploaded Excel (.xls) workbook contains no sheets.")

    warnings: list[str] = []
    if len(sheet_names) > config.MAX_EXCEL_SHEETS:
        warnings.append(
            f"Workbook has {len(sheet_names)} sheets; processed the first {config.MAX_EXCEL_SHEETS} sheets."
        )
        sheet_names = sheet_names[: config.MAX_EXCEL_SHEETS]

    sections: list[dict] = []
    raw_parts: list[str] = []
    cleaned_parts: list[str] = []

    for idx, sheet_name in enumerate(sheet_names, start=1):
        sheet = wb.sheet_by_name(sheet_name)
        max_rows = min(sheet.nrows, config.MAX_EXCEL_ROWS_PER_SHEET)
        if sheet.nrows > config.MAX_EXCEL_ROWS_PER_SHEET:
            warnings.append(
                f"Sheet '{sheet_name}' exceeded {config.MAX_EXCEL_ROWS_PER_SHEET} rows and was truncated."
            )

        headers: list[str] = []
        structured_rows: list[tuple[int, list[str]]] = []

        for r in range(max_rows):
            cells = []
            for c in range(sheet.ncols):
                cell = sheet.cell(r, c)
                if cell.ctype == xlrd.XL_CELL_EMPTY:
                    cells.append("")
                elif cell.ctype == xlrd.XL_CELL_NUMBER and float(cell.value).is_integer():
                    cells.append(str(int(cell.value)))
                else:
                    cells.append(_stringify_cell(cell.value))

            if not any(cells):
                continue

            if not headers:
                headers = [c if c else f"Column {i + 1}" for i, c in enumerate(cells)]
                continue

            structured_rows.append((r + 1, cells))

        if not structured_rows and headers:
            structured_rows.append((1, headers))
            headers = [f"Column {i + 1}" for i in range(len(headers))]

        if not structured_rows:
            continue

        sheet_raw = _build_structured_sheet_text(sheet_name, headers, structured_rows)
        sheet_clean = clean_extracted_text(sheet_raw, is_ocr=False)

        sections.append(
            {
                "pageNumber": idx,
                "sheetName": sheet_name,
                "sourceRef": f"Sheet: {sheet_name} ({len(structured_rows)} rows)",
                "extractionMethod": "excel_xls",
                "rawText": sheet_raw,
                "cleanedText": sheet_clean,
                "ocrConfidence": None,
                "lowConfidence": False,
                "warnings": [],
            }
        )
        raw_parts.append(sheet_raw)
        cleaned_parts.append(sheet_clean)

    full_raw = "\n\n".join(raw_parts).strip()
    full_cleaned = "\n\n".join(cleaned_parts).strip()

    if not has_meaningful_text(full_cleaned):
        raise ValueError("No readable tabular requirement data was found in this legacy Excel (.xls) workbook.")

    return {
        "extractionMethod": "excel_xls",
        "rawText": full_raw,
        "cleanedText": full_cleaned,
        "ocrConfidence": None,
        "needsReview": False,
        "warnings": warnings,
        "pageCount": len(sections),
        "sections": sections,
    }
