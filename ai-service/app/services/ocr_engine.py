import os
import shutil
from pathlib import Path
from PIL import Image
import pytesseract
from pytesseract import Output
from .. import config
from .image_preprocess import preprocess_for_ocr

_STANDARD_WINDOWS_CANDIDATES = [
    r"C:\Program Files\Tesseract-OCR\tesseract.exe",
    r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
]


def configure_tesseract() -> str | None:
    """Resolve Tesseract executable from TESSERACT_CMD env var, PATH, or standard Windows install path."""
    if config.TESSERACT_CMD:
        if Path(config.TESSERACT_CMD).is_file():
            pytesseract.pytesseract.tesseract_cmd = config.TESSERACT_CMD
            return config.TESSERACT_CMD

    on_path = shutil.which("tesseract")
    if on_path:
        pytesseract.pytesseract.tesseract_cmd = on_path
        return on_path

    local_app = os.environ.get("LOCALAPPDATA", "")
    candidates = list(_STANDARD_WINDOWS_CANDIDATES)
    if local_app:
        candidates.append(str(Path(local_app) / "Programs" / "Tesseract-OCR" / "tesseract.exe"))

    for candidate in candidates:
        if Path(candidate).is_file():
            pytesseract.pytesseract.tesseract_cmd = candidate
            return candidate

    return None


def get_tesseract_status() -> dict:
    cmd = configure_tesseract()
    if not cmd:
        return {
            "available": False,
            "version": None,
            "languages": [],
            "englishReady": False,
            "message": "Tesseract OCR executable not found. Configure TESSERACT_CMD or add Tesseract to PATH.",
        }
    try:
        version = str(pytesseract.get_tesseract_version())
        languages = pytesseract.get_languages(config="")
        return {
            "available": True,
            "version": version,
            "languages": languages,
            "englishReady": config.OCR_LANGUAGE in languages or "eng" in languages,
            "message": "Tesseract OCR is available.",
        }
    except Exception as exc:
        return {
            "available": False,
            "version": None,
            "languages": [],
            "englishReady": False,
            "message": f"Tesseract OCR verification failed: {exc}",
        }


def _extract_with_confidence(pil_img: Image.Image, lang: str, psm: int = 3) -> dict:
    """Run pytesseract.image_to_data to obtain real text and genuine per-word confidence."""
    tess_config = f"--oem 3 --psm {psm}"
    data = pytesseract.image_to_data(
        pil_img,
        lang=lang,
        config=tess_config,
        output_type=Output.DICT,
    )

    lines_map: dict[tuple[int, int, int], list[str]] = {}
    confidences: list[float] = []

    count = len(data.get("text", []))
    for i in range(count):
        word = (data["text"][i] or "").strip()
        try:
            conf = float(data["conf"][i])
        except (TypeError, ValueError):
            conf = -1.0

        if not word:
            continue

        key = (
            int(data["block_num"][i]),
            int(data["par_num"][i]),
            int(data["line_num"][i]),
        )
        lines_map.setdefault(key, []).append(word)
        if conf >= 0:
            confidences.append(conf)

    # Reconstruct paragraphs preserving block/paragraph breaks
    paragraphs: list[str] = []
    current_para_key = None
    current_lines: list[str] = []

    for (block_num, par_num, _line_num) in sorted(lines_map.keys()):
        para_key = (block_num, par_num)
        line_text = " ".join(lines_map[(block_num, par_num, _line_num)])
        if current_para_key is not None and para_key != current_para_key:
            paragraphs.append("\n".join(current_lines))
            current_lines = []
        current_para_key = para_key
        current_lines.append(line_text)

    if current_lines:
        paragraphs.append("\n".join(current_lines))

    raw_text = "\n\n".join(paragraphs).strip()
    mean_conf = round(sum(confidences) / len(confidences), 2) if confidences else None
    min_conf = round(min(confidences), 2) if confidences else None
    word_count = len(confidences)

    return {
        "rawText": raw_text,
        "meanConfidence": mean_conf,
        "minConfidence": min_conf,
        "wordCount": word_count,
    }


def _score_candidate(res: dict) -> float:
    """Rank OCR passes by meaningful recognized words weighted by confidence."""
    words = res.get("wordCount") or 0
    conf = res.get("meanConfidence") or 0.0
    if words == 0:
        return 0.0
    return conf * (1.0 + min(words, 40) / 40.0)


def run_ocr_on_pil_image(
    pil_img: Image.Image,
    enable_osd: bool = True,
    lang: str | None = None,
) -> dict:
    """
    Preprocess an image copy and run Tesseract OCR with genuine confidence tracking.
    Also tests 90/180/270 rotations if initial pass yields very low confidence/words
    (handles rotated images when OSD cannot determine orientation on short text).
    """
    cmd = configure_tesseract()
    if not cmd:
        raise RuntimeError(
            "Tesseract OCR is not installed or configured on this server. Set TESSERACT_CMD or install Tesseract OCR."
        )

    use_lang = lang or config.OCR_LANGUAGE
    gray_img, thresh_img, steps = preprocess_for_ocr(pil_img, enable_osd=enable_osd)

    pass_gray = _extract_with_confidence(gray_img, use_lang, psm=3)
    pass_thresh = _extract_with_confidence(thresh_img, use_lang, psm=3)

    best = pass_gray if _score_candidate(pass_gray) >= _score_candidate(pass_thresh) else pass_thresh
    chosen_variant = "enhanced_grayscale" if best is pass_gray else "adaptive_threshold"

    # If text is still very weak/short, probe 90/180/270-degree orientations safely
    if (best["wordCount"] < 3 or (best["meanConfidence"] or 0) < 55.0) and enable_osd:
        for angle in (90, 270, 180):
            rot = gray_img.rotate(-angle, expand=True)
            probe = _extract_with_confidence(rot, use_lang, psm=3)
            if _score_candidate(probe) > _score_candidate(best) * 1.25 and probe["wordCount"] >= 2:
                best = probe
                chosen_variant = f"rotated_{angle}deg_grayscale"
                steps.append(f"fallback_rotation_{angle}deg")

    warnings: list[str] = []
    mean_conf = best["meanConfidence"]
    low_confidence = False

    if not best["rawText"]:
        low_confidence = True
        warnings.append("No readable text could be recognized by OCR.")
    elif mean_conf is not None and mean_conf < config.OCR_LOW_CONFIDENCE_THRESHOLD:
        low_confidence = True
        warnings.append(
            f"Low OCR confidence ({mean_conf:.1f}% < {config.OCR_LOW_CONFIDENCE_THRESHOLD}% threshold). Manual review recommended."
        )

    return {
        "rawText": best["rawText"],
        "confidence": mean_conf,
        "minConfidence": best["minConfidence"],
        "wordCount": best["wordCount"],
        "lowConfidence": low_confidence,
        "preprocessingApplied": steps,
        "selectedVariant": chosen_variant,
        "warnings": warnings,
    }
