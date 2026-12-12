import io
import zipfile
from docx import Document
from docx.oxml.table import CT_Tbl
from docx.oxml.text.paragraph import CT_P
from docx.table import Table
from docx.text.paragraph import Paragraph
from .. import config
from ..security import validate_zip_archive_safety
from .image_preprocess import load_safe_pil_image
from .ocr_engine import get_tesseract_status, run_ocr_on_pil_image
from .text_cleaner import clean_extracted_text, has_meaningful_text

_EMBEDDED_IMG_EXTS = (".png", ".jpg", ".jpeg", ".bmp", ".tif", ".tiff")


def _format_paragraph(para: Paragraph) -> tuple[str, str]:
    text = (para.text or "").strip()
    if not text:
        return "", ""

    style_name = (para.style.name if para.style else "") or ""
    lower_style = style_name.lower()

    if lower_style.startswith("heading"):
        return f"Heading: {text}", "heading"
    if "list bullet" in lower_style:
        return f"- {text}", "list"
    if "list number" in lower_style:
        return f"* {text}", "list"

    # Also detect XML numbering properties (numPr) even when style is Normal
    p_pr = para._p.pPr
    if p_pr is not None and p_pr.numPr is not None:
        return f"- {text}", "list"

    return text, "paragraph"


def _format_table(table: Table, table_idx: int) -> str:
    rows_text: list[str] = [f"Table {table_idx}:"]
    headers: list[str] = []

    for r_idx, row in enumerate(table.rows):
        cells = [" ".join(cell.text.split()).strip() for cell in row.cells]
        if not any(cells):
            continue
        if r_idx == 0:
            headers = cells
            rows_text.append("Columns: " + " | ".join(headers))
        else:
            if headers and len(headers) == len(cells):
                pairs = [
                    f"{headers[c] or f'Col {c + 1}'}: {cells[c]}"
                    for c in range(len(cells))
                    if cells[c]
                ]
                rows_text.append(f"Row {r_idx}: " + " ; ".join(pairs))
            else:
                rows_text.append(f"Row {r_idx}: " + " | ".join(cells))

    return "\n".join(rows_text) if len(rows_text) > 1 else ""


def extract_docx(file_bytes: bytes) -> dict:
    """
    Extract headings, paragraphs, lists, tables in exact document reading order from .docx,
    plus optional OCR on embedded images when Tesseract is available.
    Macros and embedded executables are never executed.
    """
    validate_zip_archive_safety(file_bytes, label="DOCX")

    try:
        doc = Document(io.BytesIO(file_bytes))
    except Exception as exc:
        raise ValueError("Unable to parse Word (.docx) document. The file may be corrupted.") from exc

    sections: list[dict] = []
    raw_blocks: list[str] = []
    warnings: list[str] = []
    ocr_confidences: list[float] = []
    needs_review = False
    current_section_title = "Document Body"
    current_lines: list[str] = []
    table_counter = 0

    def flush_section():
        nonlocal current_lines
        if not current_lines:
            return
        sec_raw = "\n".join(current_lines).strip()
        sec_clean = clean_extracted_text(sec_raw, is_ocr=False)
        sections.append(
            {
                "pageNumber": len(sections) + 1,
                "sourceRef": current_section_title,
                "extractionMethod": "word_docx",
                "rawText": sec_raw,
                "cleanedText": sec_clean,
                "ocrConfidence": None,
                "lowConfidence": False,
                "warnings": [],
            }
        )
        current_lines = []

    for child in doc.element.body.iterchildren():
        if isinstance(child, CT_P):
            para = Paragraph(child, doc)
            formatted, kind = _format_paragraph(para)
            if not formatted:
                continue
            if kind == "heading":
                flush_section()
                current_section_title = (para.text or "Section").strip()[:120]
            current_lines.append(formatted)
            raw_blocks.append(formatted)
        elif isinstance(child, CT_Tbl):
            table_counter += 1
            table = Table(child, doc)
            tbl_text = _format_table(table, table_counter)
            if tbl_text:
                current_lines.append(tbl_text)
                raw_blocks.append(tbl_text)

    flush_section()

    # Optional OCR on embedded requirement diagrams/images inside word/media/*
    embedded_ocr_used = False
    if config.MAX_DOCX_OCR_IMAGES > 0 and get_tesseract_status().get("available"):
        try:
            with zipfile.ZipFile(io.BytesIO(file_bytes), "r") as zf:
                media_entries = [
                    name
                    for name in zf.namelist()
                    if name.startswith("word/media/") and name.lower().endswith(_EMBEDDED_IMG_EXTS)
                ]
                for img_idx, entry_name in enumerate(media_entries[: config.MAX_DOCX_OCR_IMAGES], start=1):
                    try:
                        img_bytes = zf.read(entry_name)
                        pil_img, _ = load_safe_pil_image(img_bytes)
                        ocr_res = run_ocr_on_pil_image(pil_img, enable_osd=True)
                        if has_meaningful_text(ocr_res["rawText"]):
                            embedded_ocr_used = True
                            img_clean = clean_extracted_text(ocr_res["rawText"], is_ocr=True)
                            if ocr_res["confidence"] is not None:
                                ocr_confidences.append(ocr_res["confidence"])
                            if ocr_res["lowConfidence"]:
                                needs_review = True
                                warnings.append(f"Embedded Image {img_idx}: Low OCR confidence.")
                            ref = f"Embedded Image {img_idx} ({entry_name.split('/')[-1]})"
                            raw_blocks.append(f"[{ref}]\n{ocr_res['rawText']}")
                            sections.append(
                                {
                                    "pageNumber": len(sections) + 1,
                                    "sourceRef": ref,
                                    "extractionMethod": "ocr_embedded_image",
                                    "rawText": ocr_res["rawText"],
                                    "cleanedText": img_clean,
                                    "ocrConfidence": ocr_res["confidence"],
                                    "lowConfidence": ocr_res["lowConfidence"],
                                    "warnings": ocr_res["warnings"],
                                }
                            )
                    except Exception:
                        continue
        except Exception:
            pass

    full_raw = "\n\n".join(raw_blocks).strip()
    full_cleaned = "\n\n".join(s["cleanedText"] for s in sections if s["cleanedText"]).strip()

    if not has_meaningful_text(full_cleaned):
        raise ValueError("No readable text content was found in this Word (.docx) document.")

    return {
        "extractionMethod": "word_docx_with_ocr" if embedded_ocr_used else "word_docx",
        "rawText": full_raw,
        "cleanedText": full_cleaned,
        "ocrConfidence": (
            round(sum(ocr_confidences) / len(ocr_confidences), 2) if ocr_confidences else None
        ),
        "needsReview": needs_review,
        "warnings": warnings,
        "pageCount": len(sections),
        "sections": sections,
    }
