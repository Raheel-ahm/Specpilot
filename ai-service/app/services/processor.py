import os
import time
from pathlib import Path
from PIL import Image, ImageSequence
from .docx_extractor import extract_docx
from .excel_extractor import extract_xls, extract_xlsx
from .image_preprocess import load_safe_pil_image
from .ocr_engine import run_ocr_on_pil_image
from .pdf_extractor import extract_pdf
from .text_cleaner import clean_extracted_text, has_meaningful_text
from .text_extractor import extract_csv, extract_txt

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".tif", ".tiff", ".bmp"}


def extract_image(file_bytes: bytes, ext: str) -> dict:
    """Extract text from PNG, JPG, JPEG, TIFF (including multi-page TIFF), and BMP using OpenCV + Tesseract OCR."""
    # Check multi-frame TIFF support safely
    if ext in (".tif", ".tiff"):
        import io
        from PIL import ImageOps
        from .. import config

        try:
            with Image.open(io.BytesIO(file_bytes)) as img:
                frames = []
                for idx, frame in enumerate(ImageSequence.Iterator(img), start=1):
                    if idx > config.MAX_PDF_PAGES:
                        break
                    w, h = frame.size
                    if w > config.MAX_IMAGE_DIMENSION or h > config.MAX_IMAGE_DIMENSION:
                        raise ValueError(f"TIFF frame {idx} exceeds maximum image dimensions.")
                    frames.append(ImageOps.exif_transpose(frame.copy()).convert("RGB"))
        except ValueError:
            raise
        except Exception as exc:
            raise ValueError("Unable to decode TIFF image. The file may be corrupted.") from exc

        if not frames:
            raise ValueError("TIFF image contains no readable frames.")

        sections = []
        raw_parts = []
        clean_parts = []
        confidences = []
        warnings = []
        needs_review = False

        for idx, frame in enumerate(frames, start=1):
            ocr_res = run_ocr_on_pil_image(frame, enable_osd=True)
            cleaned = clean_extracted_text(ocr_res["rawText"], is_ocr=True)
            if ocr_res["confidence"] is not None:
                confidences.append(ocr_res["confidence"])
            if ocr_res["lowConfidence"]:
                needs_review = True
                warnings.extend([f"Page {idx}: {w}" for w in ocr_res["warnings"]])
            sections.append(
                {
                    "pageNumber": idx,
                    "sourceRef": f"Image Page {idx} (OCR)",
                    "extractionMethod": "ocr_image",
                    "rawText": ocr_res["rawText"],
                    "cleanedText": cleaned,
                    "ocrConfidence": ocr_res["confidence"],
                    "lowConfidence": ocr_res["lowConfidence"],
                    "warnings": ocr_res["warnings"],
                }
            )
            if ocr_res["rawText"]:
                raw_parts.append(ocr_res["rawText"])
            if cleaned:
                clean_parts.append(cleaned)

        full_raw = "\n\n".join(raw_parts).strip()
        full_cleaned = "\n\n".join(clean_parts).strip()
        mean_conf = round(sum(confidences) / len(confidences), 2) if confidences else None

        if not has_meaningful_text(full_cleaned):
            needs_review = True
            warnings.append("OCR could not extract meaningful readable text from this TIFF image.")

        return {
            "extractionMethod": "ocr_image",
            "rawText": full_raw,
            "cleanedText": full_cleaned,
            "ocrConfidence": mean_conf,
            "needsReview": needs_review,
            "warnings": warnings,
            "pageCount": len(sections),
            "sections": sections,
        }

    # Standard single-frame images (PNG, JPG, JPEG, BMP)
    pil_img, meta = load_safe_pil_image(file_bytes)
    ocr_res = run_ocr_on_pil_image(pil_img, enable_osd=True)
    cleaned = clean_extracted_text(ocr_res["rawText"], is_ocr=True)
    warnings = list(ocr_res["warnings"])
    needs_review = bool(ocr_res["lowConfidence"])

    if not has_meaningful_text(cleaned):
        needs_review = True
        if not any("No readable text" in w for w in warnings):
            warnings.append("OCR could not extract meaningful readable text from this image. Manual review required.")

    return {
        "extractionMethod": "ocr_image",
        "rawText": ocr_res["rawText"],
        "cleanedText": cleaned,
        "ocrConfidence": ocr_res["confidence"],
        "needsReview": needs_review,
        "warnings": warnings,
        "pageCount": 1,
        "imageMeta": meta,
        "preprocessingApplied": ocr_res["preprocessingApplied"],
        "sections": [
            {
                "pageNumber": 1,
                "sourceRef": f"Image ({meta['orientedWidth']}x{meta['orientedHeight']}px, OCR)",
                "extractionMethod": "ocr_image",
                "rawText": ocr_res["rawText"],
                "cleanedText": cleaned,
                "ocrConfidence": ocr_res["confidence"],
                "lowConfidence": ocr_res["lowConfidence"],
                "warnings": warnings,
            }
        ],
    }


def process_document_bytes(filename: str, file_bytes: bytes) -> dict:
    start = time.perf_counter()
    ext = Path(os.path.basename(filename or "")).suffix.lower()

    if ext == ".doc":
        raise ValueError(
            "Legacy .doc files are not supported directly for security reasons. Please save or convert the file to .docx and upload again."
        )

    if ext == ".pdf":
        result = extract_pdf(file_bytes)
    elif ext == ".docx":
        result = extract_docx(file_bytes)
    elif ext == ".xlsx":
        result = extract_xlsx(file_bytes)
    elif ext == ".xls":
        result = extract_xls(file_bytes)
    elif ext == ".txt":
        result = extract_txt(file_bytes)
    elif ext == ".csv":
        result = extract_csv(file_bytes)
    elif ext in IMAGE_EXTENSIONS:
        result = extract_image(file_bytes, ext)
    else:
        raise ValueError(
            f"Unsupported file format '{ext or 'unknown'}'. Supported formats: PDF, DOCX, XLSX, XLS, TXT, CSV, PNG, JPG, JPEG, TIF, TIFF, BMP."
        )

    duration_ms = int((time.perf_counter() - start) * 1000)
    status = "Needs Review" if result.get("needsReview") else "Completed"

    return {
        "success": True,
        "status": status,
        "fileType": ext.lstrip(".").upper(),
        "extractionMethod": result["extractionMethod"],
        "rawText": result["rawText"],
        "cleanedText": result["cleanedText"],
        "ocrConfidence": result.get("ocrConfidence"),
        "needsReview": bool(result.get("needsReview")),
        "warnings": result.get("warnings", []),
        "pageCount": result.get("pageCount", len(result.get("sections", []))),
        "sections": result.get("sections", []),
        "processingDurationMs": duration_ms,
    }
