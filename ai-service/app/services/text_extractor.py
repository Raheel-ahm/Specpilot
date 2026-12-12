import csv
import io
from .. import config
from .text_cleaner import clean_extracted_text, has_meaningful_text

_ENCODINGS = ("utf-8-sig", "utf-8", "utf-16", "cp1252", "latin-1")


def _decode_text_bytes(file_bytes: bytes) -> tuple[str, str]:
    if not file_bytes:
        raise ValueError("The uploaded text file is empty.")

    # Reject binary files containing NUL bytes unless UTF-16 BOM is explicitly present
    has_utf16_bom = file_bytes.startswith((b"\xff\xfe", b"\xfe\xff"))
    if not has_utf16_bom and b"\x00" in file_bytes[:65536]:
        raise ValueError("The uploaded file appears to contain binary data rather than readable text.")

    for enc in _ENCODINGS:
        try:
            decoded = file_bytes.decode(enc)
            return decoded, enc
        except UnicodeDecodeError:
            continue

    raise ValueError("Unable to decode text file using supported character encodings.")


def extract_txt(file_bytes: bytes) -> dict:
    decoded, encoding = _decode_text_bytes(file_bytes)
    lines = decoded.replace("\r\n", "\n").replace("\r", "\n").split("\n")

    numbered_lines = [
        f"Line {idx}: {ln.strip()}"
        for idx, ln in enumerate(lines, start=1)
        if ln.strip()
    ]
    raw_text = decoded.strip()
    structured_raw = "\n".join(numbered_lines)
    cleaned_text = clean_extracted_text(raw_text, is_ocr=False)

    if not has_meaningful_text(cleaned_text):
        raise ValueError("The uploaded text file does not contain meaningful readable text.")

    return {
        "extractionMethod": "plain_text",
        "rawText": structured_raw,
        "cleanedText": cleaned_text,
        "ocrConfidence": None,
        "needsReview": False,
        "warnings": [],
        "encoding": encoding,
        "pageCount": 1,
        "sections": [
            {
                "pageNumber": 1,
                "sourceRef": f"Lines 1-{len(lines)} ({encoding})",
                "extractionMethod": "plain_text",
                "rawText": structured_raw,
                "cleanedText": cleaned_text,
                "ocrConfidence": None,
                "lowConfidence": False,
                "warnings": [],
            }
        ],
    }


def extract_csv(file_bytes: bytes) -> dict:
    decoded, encoding = _decode_text_bytes(file_bytes)
    sample = decoded[:4096]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel

    reader = csv.reader(io.StringIO(decoded), dialect)
    headers: list[str] = []
    rows_out: list[str] = []
    warnings: list[str] = []
    data_rows = 0

    for row_num, row in enumerate(reader, start=1):
        if row_num > config.MAX_EXCEL_ROWS_PER_SHEET:
            warnings.append(
                f"CSV exceeded {config.MAX_EXCEL_ROWS_PER_SHEET} rows and was truncated."
            )
            break

        cells = [c.strip() for c in row]
        if not any(cells):
            continue

        if not headers:
            headers = [c if c else f"Column {i + 1}" for i, c in enumerate(cells)]
            continue

        data_rows += 1
        row_lines = [f"Row {row_num}:"]
        for c_idx, val in enumerate(cells):
            if not val:
                continue
            col_name = headers[c_idx] if c_idx < len(headers) else f"Column {c_idx + 1}"
            row_lines.append(f"{col_name}: {val}")
        if len(row_lines) > 1:
            rows_out.append("\n".join(row_lines))

    if not rows_out and headers:
        rows_out.append("Row 1:\n" + "\n".join(f"Column {i + 1}: {h}" for i, h in enumerate(headers)))
        data_rows = 1

    raw_text = "\n\n".join(rows_out).strip()
    cleaned_text = clean_extracted_text(raw_text, is_ocr=False)

    if not has_meaningful_text(cleaned_text):
        raise ValueError("The uploaded CSV file does not contain meaningful readable data.")

    return {
        "extractionMethod": "csv_table",
        "rawText": raw_text,
        "cleanedText": cleaned_text,
        "ocrConfidence": None,
        "needsReview": False,
        "warnings": warnings,
        "encoding": encoding,
        "pageCount": 1,
        "sections": [
            {
                "pageNumber": 1,
                "sourceRef": f"CSV ({data_rows} data rows, {encoding})",
                "extractionMethod": "csv_table",
                "rawText": raw_text,
                "cleanedText": cleaned_text,
                "ocrConfidence": None,
                "lowConfidence": False,
                "warnings": warnings,
            }
        ],
    }
