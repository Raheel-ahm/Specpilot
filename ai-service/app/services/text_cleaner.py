import re
import unicodedata

# Control characters to strip (preserve \n and \t)
_CONTROL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]")
_MULTI_SPACE_RE = re.compile(r"[ \t]{2,}")
_MULTI_NEWLINE_RE = re.compile(r"\n{3,}")
_HYPHEN_BREAK_RE = re.compile(r"([A-Za-z]{2,})-\n([a-z]{2,})")

# Lines that should always keep their own line break (headings, bullets, numbered items, key: value, IDs, tables)
_STRUCTURAL_LINE_RE = re.compile(
    r"^(?:"
    r"(?:Sheet|Page|Row|Line|Table|Section|Embedded Image)\s+\S+"
    r"|(?:FR|NFR|REQ|UC|TC|BR|SR)[-_]?\d+"
    r"|[-*•●▪]\s+"
    r"|\(\d{1,3}\)\s*(?=[A-Za-z])"
    r"|\d{1,3}[.)](?:\s+|(?=[A-Za-z]))"
    r"|[A-Za-z0-9 _/-]{2,40}:\s+\S+"
    r"|\|.*\|"
    r"|#+\s+"
    r")",
    re.IGNORECASE,
)


def clean_extracted_text(raw_text: str, is_ocr: bool = False) -> str:
    """
    Normalize extracted text while preserving requirement IDs, numbers,
    negations, punctuation, headings, paragraph boundaries, and table/page/row references.
    """
    if not raw_text:
        return ""

    # 1. Unicode NFKC normalization (fixes ligatures like fi/fl, smart quotes/spaces)
    text = unicodedata.normalize("NFKC", raw_text)

    # 2. Normalize line endings
    text = text.replace("\r\n", "\n").replace("\r", "\n")

    # 3. Remove invalid control characters & zero-width artifacts
    text = _CONTROL_RE.sub("", text)
    text = text.replace("\u200b", "").replace("\ufeff", "")

    # 4. Trim per-line horizontal whitespace without dropping structural indentation
    lines = [_MULTI_SPACE_RE.sub(" ", line).strip() for line in text.split("\n")]
    text = "\n".join(lines)

    # 5. Rejoin safe OCR word hyphenation across line breaks (e.g., "require-\nments" -> "requirements")
    if is_ocr:
        text = _HYPHEN_BREAK_RE.sub(r"\1\2", text)
        text = _reflow_ocr_paragraphs(text)

    # 6. Collapse 3+ blank lines to at most 2 (preserve paragraph boundaries)
    text = _MULTI_NEWLINE_RE.sub("\n\n", text)

    return text.strip()


def _reflow_ocr_paragraphs(text: str) -> str:
    """Safely join soft OCR line breaks inside prose paragraphs while keeping structural lines intact."""
    paragraphs = re.split(r"\n{2,}", text)
    cleaned_paragraphs: list[str] = []

    for para in paragraphs:
        raw_lines = [ln.strip() for ln in para.split("\n") if ln.strip()]
        if len(raw_lines) <= 1:
            if raw_lines:
                cleaned_paragraphs.append(raw_lines[0])
            continue

        merged: list[str] = [raw_lines[0]]
        for ln in raw_lines[1:]:
            prev = merged[-1]
            # Keep break if either line is structural or previous line ends a sentence/heading
            if (
                _STRUCTURAL_LINE_RE.match(ln)
                or _STRUCTURAL_LINE_RE.match(prev)
                or prev.endswith((".", "!", "?", ":", ";"))
                or len(prev) < 30
            ):
                merged.append(ln)
            else:
                merged[-1] = f"{prev} {ln}"

        cleaned_paragraphs.append("\n".join(merged))

    return "\n\n".join(cleaned_paragraphs)


def has_meaningful_text(text: str) -> bool:
    if not text:
        return False
    alnum = re.findall(r"[A-Za-z0-9]", text)
    return len(alnum) >= 3
