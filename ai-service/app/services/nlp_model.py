import re
import spacy
from spacy.language import Language
from .. import config

_nlp_instance = None
_load_error: str | None = None

_PROTECTED_ABBREV = {
    "e.g.", "i.e.", "etc.", "vs.", "mr.", "mrs.", "ms.", "dr.", "prof.",
    "fig.", "sec.", "no.", "vol.", "approx.", "min.", "max.", "inc.", "ltd.",
}
_REQ_ID_PREFIX_RE = re.compile(r"^(?:FR|NFR|REQ|UC|TC|BR|SR|US)[-_]?\d+(?:\.\d+)*[:.)-]?", re.IGNORECASE)
_DECIMAL_OR_VER_RE = re.compile(r"^\d+\.\d+")


@Language.component("specpilot_sent_guard")
def specpilot_sent_guard(doc):
    """
    Prevent spaCy from erroneously splitting requirement IDs, decimal numbers,
    version strings (e.g. v1.0), and common technical abbreviations.
    """
    for i, token in enumerate(doc[:-1]):
        lower = token.text.lower()
        nxt = doc[i + 1]

        if lower in _PROTECTED_ABBREV:
            nxt.is_sent_start = False
            continue

        if _REQ_ID_PREFIX_RE.match(token.text):
            nxt.is_sent_start = False
            continue

        # Protect "FR-01:" or "1." at start of a numbered item from splitting off the number
        if i == 0 and re.match(r"^\d+\.?$", token.text):
            nxt.is_sent_start = False
            continue
        if i == 1 and doc[0].text.isdigit() and token.text in (".", ")"):
            nxt.is_sent_start = False
            continue

        # Protect decimals / version numbers like 2.5 or v1.2
        if _DECIMAL_OR_VER_RE.match(token.text) or (
            token.text == "." and i > 0 and doc[i - 1].like_num and nxt.like_num
        ):
            nxt.is_sent_start = False

    return doc


def load_spacy_model():
    """Load the configured spaCy model once during FastAPI startup."""
    global _nlp_instance, _load_error
    if _nlp_instance is not None:
        return _nlp_instance

    try:
        nlp = spacy.load(config.SPACY_MODEL)
        if "specpilot_sent_guard" not in nlp.pipe_names:
            if "parser" in nlp.pipe_names:
                nlp.add_pipe("specpilot_sent_guard", before="parser")
            else:
                nlp.add_pipe("specpilot_sent_guard", last=True)
        _nlp_instance = nlp
        _load_error = None
        return _nlp_instance
    except Exception as exc:
        _load_error = str(exc)
        _nlp_instance = None
        return None


def get_nlp():
    """Return the singleton loaded spaCy model (raises if unavailable)."""
    nlp = load_spacy_model()
    if nlp is None:
        raise RuntimeError(
            f"spaCy model '{config.SPACY_MODEL}' is not loaded. Run: python -m spacy download {config.SPACY_MODEL}"
        )
    return nlp


def get_spacy_status() -> dict:
    nlp = _nlp_instance if _nlp_instance is not None else load_spacy_model()
    if nlp is None:
        return {
            "available": False,
            "model": config.SPACY_MODEL,
            "spacyVersion": spacy.__version__,
            "pipes": [],
            "error": _load_error or "Model not loaded.",
        }
    return {
        "available": True,
        "model": config.SPACY_MODEL,
        "modelVersion": nlp.meta.get("version", ""),
        "spacyVersion": spacy.__version__,
        "pipes": list(nlp.pipe_names),
    }
