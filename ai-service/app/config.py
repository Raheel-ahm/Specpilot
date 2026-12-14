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


def _float_env(name: str, default: float, minimum: float = 0.0, maximum: float = 1.0) -> float:
    try:
        val = float(os.getenv(name, str(default)))
        return val if minimum <= val <= maximum else default
    except (TypeError, ValueError):
        return default


AI_SERVICE_HOST = os.getenv("AI_SERVICE_HOST", "127.0.0.1")
AI_SERVICE_PORT = _int_env("AI_SERVICE_PORT", 8000)
AI_SERVICE_SECRET = os.getenv("AI_SERVICE_SECRET", "")

# spaCy NLP & TF-IDF Duplicate Detection
SPACY_MODEL = os.getenv("SPACY_MODEL", "en_core_web_sm").strip() or "en_core_web_sm"
NLP_DUPLICATE_THRESHOLD = _float_env("NLP_DUPLICATE_THRESHOLD", 0.85, minimum=0.1, maximum=1.0)

# Local ML Models (Qwen consultation, Whisper, etc.)
MODEL_DIR = os.getenv("MODEL_DIR", "./app/ml/weights").strip()
WHISPER_MODEL = os.getenv("WHISPER_MODEL", "base").strip()
QWEN_MODEL_DIR = os.getenv("QWEN_MODEL_DIR", "").strip()
