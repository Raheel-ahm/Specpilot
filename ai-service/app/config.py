import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _int_env(name: str, default: int, minimum: int = 1) -> int:
    try:
        val = int(os.getenv(name, str(default)))
        return val if val >= minimum else default
    except (TypeError, ValueError):
        return default


AI_SERVICE_HOST = os.getenv("AI_SERVICE_HOST", "127.0.0.1")
AI_SERVICE_PORT = _int_env("AI_SERVICE_PORT", 8000)
AI_SERVICE_SECRET = os.getenv("AI_SERVICE_SECRET", "")

TESSERACT_CMD = os.getenv("TESSERACT_CMD", "").strip()
OCR_LANGUAGE = os.getenv("OCR_LANGUAGE", "eng").strip() or "eng"
OCR_LOW_CONFIDENCE_THRESHOLD = _int_env("OCR_LOW_CONFIDENCE_THRESHOLD", 65, minimum=1)

MAX_FILE_SIZE_MB = _int_env("MAX_FILE_SIZE_MB", 15)
MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024
MAX_PDF_PAGES = _int_env("MAX_PDF_PAGES", 100)
PDF_OCR_DPI = _int_env("PDF_OCR_DPI", 220, minimum=72)
PDF_MIN_SELECTABLE_CHARS = _int_env("PDF_MIN_SELECTABLE_CHARS", 25, minimum=1)

MAX_EXCEL_SHEETS = _int_env("MAX_EXCEL_SHEETS", 20)
MAX_EXCEL_ROWS_PER_SHEET = _int_env("MAX_EXCEL_ROWS_PER_SHEET", 5000)
MAX_IMAGE_DIMENSION = _int_env("MAX_IMAGE_DIMENSION", 8192)
MAX_IMAGE_PIXELS = _int_env("MAX_IMAGE_PIXELS", 40_000_000)
MAX_ZIP_UNCOMPRESSED_BYTES = _int_env("MAX_ZIP_UNCOMPRESSED_MB", 100) * 1024 * 1024
MAX_ZIP_ENTRIES = _int_env("MAX_ZIP_ENTRIES", 2000)
MAX_DOCX_OCR_IMAGES = _int_env("MAX_DOCX_OCR_IMAGES", 15, minimum=0)

SPACY_MODEL = os.getenv("SPACY_MODEL", "en_core_web_sm").strip() or "en_core_web_sm"


def _float_env(name: str, default: float, minimum: float = 0.0, maximum: float = 1.0) -> float:
    try:
        val = float(os.getenv(name, str(default)))
        return val if minimum <= val <= maximum else default
    except (TypeError, ValueError):
        return default


NLP_DUPLICATE_THRESHOLD = _float_env("NLP_DUPLICATE_THRESHOLD", 0.85, minimum=0.1, maximum=1.0)
