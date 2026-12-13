import re
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from .. import config

_REQ_ID_STRIP_RE = re.compile(r"^(?:FR|NFR|REQ|UC|TC|BR|SR|US)[-_]?\d+(?:\.\d+)*[:.)\s-]+", re.IGNORECASE)
_LEADING_LIST_NUM_RE = re.compile(r"^(?:[-*•●▪]\s+|\(\d{1,3}\)\s*(?=[A-Za-z])|\d{1,3}[.)](?:\s+|(?=[A-Za-z])))")
_OCR_NOISE_RE = re.compile(r"[|¦¬¤]+")
_NON_ALNUM_RE = re.compile(r"[^a-z0-9\s]")
_SPACE_RE = re.compile(r"\s+")
_NEGATION_RE = re.compile(r"\b(?:not|never|cannot|can't|must not|shall not|should not|no longer|without)\b", re.IGNORECASE)


def normalize_for_duplicate_check(text: str) -> str:
    """
    Normalize text for comparison while preserving negation words, numbers, and requirement meaning.
    Safely removes insignificant leading list numbering, requirement ID prefixes, line breaks,
    obvious OCR symbol artifacts, extra whitespace, and punctuation differences.
    """
    cleaned = (text or "").replace("\r\n", " ").replace("\r", " ").replace("\n", " ").strip()
    cleaned = _OCR_NOISE_RE.sub(" ", cleaned)
    # Strip leading list numbering and/or requirement IDs (e.g. "6.The system...", "REQ-005: ...")
    for _ in range(2):
        prev = cleaned
        cleaned = _LEADING_LIST_NUM_RE.sub("", cleaned).strip()
        cleaned = _REQ_ID_STRIP_RE.sub("", cleaned).strip()
        if cleaned == prev:
            break
    cleaned = cleaned.lower()
    cleaned = (
        cleaned.replace("mustn't", "must not")
        .replace("shan't", "shall not")
        .replace("can't", "cannot")
        .replace("won't", "will not")
        .replace("shouldn't", "should not")
        .replace("don't", "do not")
        .replace("doesn't", "does not")
    )
    cleaned = _NON_ALNUM_RE.sub(" ", cleaned)
    cleaned = _SPACE_RE.sub(" ", cleaned).strip()
    return cleaned


def _has_negation(text: str) -> bool:
    return bool(_NEGATION_RE.search(text or ""))


def detect_duplicates_in_project(
    candidates: list[dict],
    threshold: float | None = None,
) -> dict:
    """
    Detect exact duplicates and near-duplicates within a single authorized project
    using normalized exact matching + scikit-learn TF-IDF vectorization & cosine similarity.
    Never auto-deletes or auto-merges candidates.
    """
    sim_threshold = (
        float(threshold)
        if threshold is not None and 0.1 <= float(threshold) <= 1.0
        else config.NLP_DUPLICATE_THRESHOLD
    )

    active = [c for c in candidates if (c.get("text") or "").strip()]
    matches_by_id: dict[str, list[dict]] = {str(c["id"]): [] for c in candidates}

    if len(active) < 2:
        return {
            "threshold": sim_threshold,
            "matchesById": matches_by_id,
            "duplicatePairsCount": 0,
        }

    norm_texts = [normalize_for_duplicate_check(c["text"]) for c in active]
    neg_flags = [_has_negation(c["text"]) for c in active]
    ids = [str(c["id"]) for c in active]
    req_codes = [str(c.get("candidateCode") or c["id"]) for c in active]
    doc_ids = [str(c.get("documentId") or "") for c in active]
    actors = [(c.get("actor") or "").strip().lower() for c in active]

    # Compute actual TF-IDF cosine similarity matrix via scikit-learn
    try:
        vectorizer = TfidfVectorizer(
            lowercase=True,
            ngram_range=(1, 2),
            sublinear_tf=True,
            token_pattern=r"(?u)\b[a-zA-Z0-9_]+\b",
        )
        tfidf_matrix = vectorizer.fit_transform(norm_texts)
        sim_matrix = cosine_similarity(tfidf_matrix)
    except ValueError:
        sim_matrix = None

    pair_count = 0
    n = len(active)
    for i in range(n):
        for j in range(i + 1, n):
            if ids[i] == ids[j]:
                continue
            is_exact = bool(norm_texts[i] and norm_texts[i] == norm_texts[j])
            cosine_score = round(float(sim_matrix[i, j]), 4) if sim_matrix is not None else (1.0 if is_exact else 0.0)

            if not is_exact and cosine_score < sim_threshold:
                continue

            pair_count += 1
            polarity_conflict = neg_flags[i] != neg_flags[j]
            actor_diff = bool(actors[i] and actors[j] and actors[i] != actors[j])
            cross_doc = bool(doc_ids[i] and doc_ids[j] and doc_ids[i] != doc_ids[j])

            method = "exact_normalized" if is_exact else "tfidf_cosine"
            match_type = "exact_duplicate" if is_exact else "near_duplicate"
            score = 1.0 if is_exact else cosine_score

            note_parts = []
            if is_exact:
                note_parts.append("Exact textual match after whitespace/punctuation normalization.")
            else:
                note_parts.append(
                    f"TF-IDF cosine textual similarity ({round(score * 100, 1)}%) meets threshold ({round(sim_threshold * 100, 1)}%)."
                )
            if cross_doc:
                note_parts.append("Found across different source documents.")
            if polarity_conflict:
                note_parts.append("Warning: Opposite polarity/negation detected — verify carefully before merging.")
            if actor_diff:
                note_parts.append("Note: Different actors identified — verify whether these are distinct requirements.")

            note = " ".join(note_parts)

            matches_by_id[ids[i]].append(
                {
                    "relatedRequirementId": ids[j],
                    "relatedCandidateCode": req_codes[j],
                    "similarityScore": score,
                    "method": method,
                    "matchType": match_type,
                    "crossDocument": cross_doc,
                    "polarityConflict": polarity_conflict,
                    "actorDifference": actor_diff,
                    "note": note,
                }
            )
            matches_by_id[ids[j]].append(
                {
                    "relatedRequirementId": ids[i],
                    "relatedCandidateCode": req_codes[i],
                    "similarityScore": score,
                    "method": method,
                    "matchType": match_type,
                    "crossDocument": cross_doc,
                    "polarityConflict": polarity_conflict,
                    "actorDifference": actor_diff,
                    "note": note,
                }
            )

    # Sort each candidate's matches by highest similarity first
    for cid in matches_by_id:
        matches_by_id[cid].sort(key=lambda m: (-m["similarityScore"], m["relatedCandidateCode"]))

    return {
        "threshold": sim_threshold,
        "matchesById": matches_by_id,
        "duplicatePairsCount": pair_count,
    }
