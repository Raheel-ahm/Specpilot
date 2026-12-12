import io
import pymupdf as fitz
from PIL import Image
from .. import config
from .ocr_engine import run_ocr_on_pil_image
from .text_cleaner import clean_extracted_text, has_meaningful_text


def extract_pdf(file_bytes: bytes) -> dict:
    """
    Extract text from Digital, Scanned, or Mixed PDFs page-by-page using PyMuPDF,
    routing only scanned/low-text pages to Tesseract OCR to avoid duplicate text.
    """
    try:
        doc = fitz.open(stream=file_bytes, filetype="pdf")
    except Exception as exc:
        raise ValueError("Unable to open PDF document. The file may be corrupted or invalid.") from exc

    try:
        if doc.is_encrypted or doc.needs_pass:
            raise ValueError(
                "This PDF is encrypted or password-protected. Please upload an unlocked copy."
            )

        page_count = doc.page_count
        if page_count == 0:
            raise ValueError("The uploaded PDF contains no pages.")
        if page_count > config.MAX_PDF_PAGES:
            raise ValueError(
                f"PDF exceeds maximum supported page limit ({page_count} > {config.MAX_PDF_PAGES} pages)."
            )

        pages_output: list[dict] = []
        raw_parts: list[str] = []
        cleaned_parts: list[str] = []
        warnings: list[str] = []
        native_pages = 0
        ocr_pages = 0
        ocr_confidences: list[float] = []
        needs_review = False

        dpi_scale = config.PDF_OCR_DPI / 72.0
        matrix = fitz.Matrix(dpi_scale, dpi_scale)

        for idx in range(page_count):
            page_num = idx + 1
            page = doc.load_page(idx)

            # Extract digital selectable text preserving block/paragraph boundaries
            blocks = page.get_text("blocks", sort=True)
            block_texts = [
                b[4].strip()
                for b in blocks
                if len(b) >= 5 and isinstance(b[4], str) and b[4].strip()
            ]
            native_raw = "\n\n".join(block_texts).strip()
            if not native_raw:
                native_raw = (page.get_text("text") or "").strip()

            alnum_count = sum(ch.isalnum() for ch in native_raw)

            if alnum_count >= config.PDF_MIN_SELECTABLE_CHARS:
                native_pages += 1
                cleaned_page = clean_extracted_text(native_raw, is_ocr=False)
                pages_output.append(
                    {
                        "pageNumber": page_num,
                        "sourceRef": f"Page {page_num}",
                        "extractionMethod": "native_pdf",
                        "rawText": native_raw,
                        "cleanedText": cleaned_page,
                        "ocrConfidence": None,
                        "lowConfidence": False,
                        "warnings": [],
                    }
                )
                raw_parts.append(f"--- Page {page_num} ---\n{native_raw}")
                cleaned_parts.append(f"--- Page {page_num} ---\n{cleaned_page}")
            else:
                # Scanned or image-only page -> render to image copy & run Tesseract OCR
                ocr_pages += 1
                pix = page.get_pixmap(matrix=matrix, alpha=False)
                pil_img = Image.open(io.BytesIO(pix.tobytes("png"))).convert("RGB")
                ocr_res = run_ocr_on_pil_image(pil_img, enable_osd=True)

                ocr_raw = ocr_res["rawText"]
                # If OCR returned nothing but native had a tiny bit of text, keep native
                final_raw = ocr_raw if ocr_raw else native_raw
                cleaned_page = clean_extracted_text(final_raw, is_ocr=True)
                page_warnings = list(ocr_res["warnings"])

                if ocr_res["confidence"] is not None:
                    ocr_confidences.append(ocr_res["confidence"])
                if ocr_res["lowConfidence"]:
                    needs_review = True
                    warnings.append(
                        f"Page {page_num}: " + (page_warnings[0] if page_warnings else "Low OCR confidence.")
                    )

                pages_output.append(
                    {
                        "pageNumber": page_num,
                        "sourceRef": f"Page {page_num} (OCR)",
                        "extractionMethod": "ocr_pdf",
                        "rawText": final_raw,
                        "cleanedText": cleaned_page,
                        "ocrConfidence": ocr_res["confidence"],
                        "lowConfidence": ocr_res["lowConfidence"],
                        "warnings": page_warnings,
                    }
                )
                if final_raw:
                    raw_parts.append(f"--- Page {page_num} (OCR) ---\n{final_raw}")
                if cleaned_page:
                    cleaned_parts.append(f"--- Page {page_num} (OCR) ---\n{cleaned_page}")

        full_raw = "\n\n".join(raw_parts).strip()
        full_cleaned = "\n\n".join(cleaned_parts).strip()

        if native_pages > 0 and ocr_pages > 0:
            method = "mixed_pdf_ocr"
        elif ocr_pages > 0:
            method = "ocr_pdf"
        else:
            method = "native_pdf"

        overall_confidence = (
            round(sum(ocr_confidences) / len(ocr_confidences), 2) if ocr_confidences else None
        )

        if not has_meaningful_text(full_cleaned):
            raise ValueError(
                "No meaningful readable text could be extracted from this PDF document."
            )

        return {
            "extractionMethod": method,
            "rawText": full_raw,
            "cleanedText": full_cleaned,
            "ocrConfidence": overall_confidence,
            "needsReview": needs_review,
            "warnings": warnings,
            "pageCount": page_count,
            "nativePages": native_pages,
            "ocrPages": ocr_pages,
            "sections": pages_output,
        }
    finally:
        doc.close()
