import re
from spacy.matcher import DependencyMatcher, Matcher
from .ambiguity_detector import detect_ambiguities
from .nlp_model import get_nlp

_REQ_ID_PREFIX_RE = re.compile(r"^((?:FR|NFR|REQ|UC|TC|BR|SR|US)[-_]?\d+(?:\.\d+)*)\s*[:.)-]?\s*(.*)$", re.IGNORECASE)
_BULLET_PREFIX_RE = re.compile(r"^(?:[-*•●▪]\s+|\((\d{1,3})\)\s*(?=[A-Za-z])|(\d{1,3})[.)](?:\s+|(?=[A-Za-z])))(.*)$")
_LEADING_LIST_NUM_RE = re.compile(r"^(?:[-*•●▪]\s+|\(\d{1,3}\)\s*(?=[A-Za-z])|\d{1,3}[.)](?:\s+|(?=[A-Za-z])))")
_OCR_TRAILING_PIPE_RE = re.compile(r"[,;:.]\s*[|¦¬¤]+$")
_OCR_STRAY_SYMBOLS_RE = re.compile(r"[|¦¬¤]+")
_OCR_TRAILING_JUNK_RE = re.compile(r"[_~]+$")
_PAGE_MARKER_RE = re.compile(r"^---\s*Page\s+\d+.*---$", re.IGNORECASE)
_TABLE_META_RE = re.compile(r"^(?:Table\s+\d+:|Columns:|Heading:|Sheet:\s+.+|Row\s+\d+:)$", re.IGNORECASE)
_EXCEL_ROW_RE = re.compile(r"^Row\s+(\d+):$", re.IGNORECASE)
_EXCEL_SHEET_RE = re.compile(r"^Sheet:\s+(.+)$", re.IGNORECASE)
_KV_LINE_RE = re.compile(r"^([A-Za-z0-9 _/-]{2,40}):\s+(.+)$")

_ENABLER_LEMMAS = {"allow", "enable", "permit", "let", "support", "provide"}
_MODAL_LEMMAS = {"shall", "must", "should", "can", "may", "will", "need", "require"}
_CONSTRAINT_RE = re.compile(
    r"\b(?:\d+(?:\.\d+)?\s*(?:ms|millisecond|milliseconds|sec|second|seconds|min|minute|minutes|hour|hours|days?|%|mb|gb|kb|characters?|bytes?|attempts?|pages?)|bcrypt|jwt|oauth|tls|https|iso|ieee|wcag)\b",
    re.IGNORECASE,
)

_matcher_cache = None
_dep_matcher_cache = None


def _get_matchers():
    global _matcher_cache, _dep_matcher_cache
    if _matcher_cache is not None and _dep_matcher_cache is not None:
        return _matcher_cache, _dep_matcher_cache

    nlp = get_nlp()
    matcher = Matcher(nlp.vocab)

    # Explicit modal requirement rules
    matcher.add("REQ_SHALL_MUST", [[{"LOWER": {"IN": ["shall", "must"]}}, {"LOWER": "not", "OP": "?"}, {"POS": {"IN": ["VERB", "AUX"]}}]])
    matcher.add("REQ_SHOULD_BE_ABLE", [[{"LOWER": {"IN": ["should", "must", "shall", "will"]}}, {"LOWER": "not", "OP": "?"}, {"LOWER": "be"}, {"LOWER": "able"}, {"LOWER": "to"}, {"POS": "VERB"}]])
    matcher.add("REQ_REQUIRED_TO", [[{"LEMMA": "be"}, {"LOWER": "required"}, {"LOWER": "to"}, {"POS": "VERB"}]])
    matcher.add("REQ_NEEDS_TO", [[{"LEMMA": "need"}, {"LOWER": "to"}, {"POS": "VERB"}]])
    matcher.add("REQ_ROLE_CAN_SHOULD", [[{"LOWER": {"IN": ["system", "application", "platform", "portal", "manager", "engineer", "client", "user", "users", "admin", "administrator", "customers", "customer"]}}, {"LOWER": {"IN": ["shall", "must", "should", "can", "will"]}}, {"LOWER": "not", "OP": "?"}, {"POS": {"IN": ["VERB", "AUX"]}}]])
    matcher.add("REQ_ALLOW_ENABLE", [[{"LEMMA": {"IN": ["allow", "enable", "permit"]}}, {"POS": {"IN": ["DET", "ADJ", "NOUN", "PROPN"]}, "OP": "+"}, {"LOWER": "to"}, {"POS": "VERB"}]])
    matcher.add("REQ_MUST_NOT", [[{"LOWER": {"IN": ["must", "shall", "should"]}}, {"LOWER": {"IN": ["not", "never"]}}]])

    # DependencyMatcher patterns (subject -> modal -> action verb)
    dep_matcher = DependencyMatcher(nlp.vocab)
    dep_matcher.add(
        "DEP_MODAL_ACTION",
        [
            [
                {"RIGHT_ID": "verb", "RIGHT_ATTRS": {"POS": "VERB"}},
                {"LEFT_ID": "verb", "REL_OP": ">", "RIGHT_ID": "modal", "RIGHT_ATTRS": {"LOWER": {"IN": ["shall", "must", "should", "can", "will"]}}},
                {"LEFT_ID": "verb", "REL_OP": ">", "RIGHT_ID": "subj", "RIGHT_ATTRS": {"DEP": {"IN": ["nsubj", "nsubjpass"]}}},
            ]
        ],
    )
    dep_matcher.add(
        "DEP_ENABLER_ACTOR_ACTION",
        [
            [
                {"RIGHT_ID": "enabler", "RIGHT_ATTRS": {"LEMMA": {"IN": ["allow", "enable", "permit"]}}},
                {"LEFT_ID": "enabler", "REL_OP": ">", "RIGHT_ID": "action", "RIGHT_ATTRS": {"POS": "VERB", "DEP": {"IN": ["xcomp", "ccomp"]}}},
            ]
        ],
    )

    _matcher_cache = matcher
    _dep_matcher_cache = dep_matcher
    return matcher, dep_matcher


_PHRASAL_VERB_PAIRS = {
    ("log", "in"),
    ("log", "out"),
    ("sign", "in"),
    ("sign", "out"),
    ("sign", "up"),
    ("back", "up"),
    ("set", "up"),
    ("check", "in"),
    ("check", "out"),
    ("opt", "in"),
    ("opt", "out"),
    ("shut", "down"),
    ("clean", "up"),
    ("look", "up"),
    ("fill", "out"),
    ("fill", "in"),
    ("turn", "on"),
    ("turn", "off"),
    ("scale", "up"),
    ("scale", "down"),
    ("follow", "up"),
    ("carry", "out"),
}

_PERF_VERBS = {"respond", "load", "render", "process", "complete", "execute", "handle", "serve", "return", "scale"}
_PERF_SPEED_RE = re.compile(
    r"\b(?:quickly|fast|rapidly|immediately|promptly|efficiently|efficient|real[\s-]?time|as soon as possible|high throughput|low latency)\b",
    re.IGNORECASE,
)
_PERF_TIME_BOUND_RE = re.compile(
    r"\b(?:within|under|less than|at most|no more than|<=?)\s+\d+(?:\.\d+)?\s*(?:ms|millisecond|milliseconds|sec|secs|second|seconds|min|mins|minute|minutes)\b",
    re.IGNORECASE,
)
_USABILITY_RE = re.compile(
    r"\b(?:user[\s-]?friendly|easy to use|intuitive|usability|wcag|accessibility|accessible|minimal training|responsive design)\b",
    re.IGNORECASE,
)
_NFR_QUALITY_RE = re.compile(
    r"\b(?:non-functional|performance|latency|response time|load time|uptime|availability|99\.\d+%|scalability|scalable|throughput|concurrent (?:users|sessions|requests)|fault[\s-]?tolerant|disaster recovery|reliable|reliability|maintainability|portability|interoperability|bcrypt|encrypt(?:ed|ion)?|tls\s*1\.\d|https|ssl|unauthorized access|role-based access|access control|sql injection|xss|csrf|gdpr|hipaa|iso\s*\d+|ieee\s*\d+)\b",
    re.IGNORECASE,
)


def _clean_ocr_artifacts(text: str) -> str:
    """
    Safely clean leading list numbering and obvious OCR punctuation/symbol artifacts
    from normalized text and NLP analysis input without modifying raw extracted text,
    requirement meaning, numbers, percentages, versions, requirement IDs, or negation.
    """
    cleaned = (text or "").replace("\r\n", " ").replace("\r", " ").replace("\n", " ").strip()
    cleaned = _LEADING_LIST_NUM_RE.sub("", cleaned).strip()
    if _OCR_TRAILING_PIPE_RE.search(cleaned):
        cleaned = _OCR_TRAILING_PIPE_RE.sub(".", cleaned)
    cleaned = _OCR_STRAY_SYMBOLS_RE.sub(" ", cleaned)
    cleaned = _OCR_TRAILING_JUNK_RE.sub("", cleaned)
    cleaned = re.sub(r"\s+([,.;:!?])", r"\1", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def _extract_phrasal_action(doc, verb_tok) -> str | None:
    """Extract verb lemma including spaCy dependency-parsed phrasal verb particle (e.g., 'log in')."""
    if verb_tok is None or verb_tok.pos_ != "VERB":
        return None
    base = verb_tok.lemma_.lower()
    # 1. Standard spaCy dependency particle child (dep_ == "prt")
    prt = next((c for c in verb_tok.children if c.dep_ == "prt"), None)
    if prt is not None:
        return f"{base} {prt.lower_}"
    # 2. Safe adjacent-token fallback when a known phrasal particle is tagged ADP/ADV without a noun pobj
    next_i = verb_tok.i + 1
    if next_i < len(doc):
        nxt = doc[next_i]
        if (base, nxt.lower_) in _PHRASAL_VERB_PAIRS:
            has_pobj = any(c.dep_ == "pobj" for c in nxt.children)
            if not has_pobj:
                return f"{base} {nxt.lower_}"
    return base


def _classify_requirement_category(
    doc,
    clean_text: str,
    detected_req_id: str | None,
    ambiguity_flags: list[dict],
    sheet_name: str = "",
) -> str:
    """
    Context-aware preliminary classification ('Functional' vs 'Non-Functional').
    Recognizes clear performance, usability, reliability, scalability, and security quality attributes
    while preserving Functional requirements (e.g., user actions like login, upload, reset password).
    """
    if detected_req_id and detected_req_id.upper().startswith("NFR"):
        return "Non-Functional"

    combined = f"{clean_text} {sheet_name}".strip()
    if "non-functional" in sheet_name.lower():
        return "Non-Functional"

    # 1. Ambiguity-derived quality attributes (performance, usability, efficiency)
    amb_types = {str(f.get("ambiguityType") or "").lower() for f in (ambiguity_flags or [])}
    if any(
        t in amb_types
        for t in (
            "unmeasurable performance requirement",
            "subjective usability requirement",
            "vague efficiency requirement",
        )
    ):
        return "Non-Functional"

    # 2. Usability / accessibility quality requirements (e.g., "The application should be user-friendly.")
    if _USABILITY_RE.search(combined):
        return "Non-Functional"

    # 3. Performance / response-time context (e.g., "respond quickly", "respond within 2 seconds")
    verb_lemmas = {t.lemma_.lower() for t in doc if t.pos_ == "VERB"}
    if verb_lemmas.intersection(_PERF_VERBS) and (
        _PERF_SPEED_RE.search(clean_text) or _PERF_TIME_BOUND_RE.search(clean_text)
    ):
        return "Non-Functional"

    # 4. Explicit non-functional quality attributes (uptime, latency, encryption, unauthorized access, etc.)
    if _NFR_QUALITY_RE.search(combined):
        return "Non-Functional"

    return "Functional"


def _clean_phrase(span_or_tokens) -> str | None:
    if not span_or_tokens:
        return None
    if isinstance(span_or_tokens, str):
        text = span_or_tokens.strip()
    elif hasattr(span_or_tokens, "text"):
        text = span_or_tokens.text.strip()
    else:
        text = " ".join(t.text for t in span_or_tokens).strip()
    text = _OCR_STRAY_SYMBOLS_RE.sub(" ", text)
    text = re.sub(r"\s+", " ", text).strip(" ,.;:-|¦~_")
    return text if text else None


def _get_noun_phrase_for_token(doc, token) -> str | None:
    if token is None:
        return None
    for chunk in doc.noun_chunks:
        if chunk.start <= token.i < chunk.end:
            return _clean_phrase(chunk)
    subtree_tokens = [
        t for t in token.subtree if t.dep_ in ("det", "amod", "compound", "nummod") or t.i == token.i
    ]
    subtree_tokens.sort(key=lambda t: t.i)
    return _clean_phrase(subtree_tokens)


def _extract_actor_action_object(doc) -> tuple[str | None, str | None, str | None]:
    """
    Use spaCy dependency parsing to identify actor, action, and object where possible.
    Returns None for unavailable fields rather than inventing values.
    """
    root = None
    for tok in doc:
        if tok.dep_ == "ROOT":
            root = tok
            break

    if root is None:
        return None, None, None

    actor = None
    action = None
    obj = None

    # Handle enabler construction: "The system shall allow registered users to upload documents."
    enabler_tok = None
    if root.lemma_.lower() in _ENABLER_LEMMAS:
        enabler_tok = root
    else:
        for child in root.children:
            if child.lemma_.lower() in _ENABLER_LEMMAS and child.pos_ == "VERB":
                enabler_tok = child
                break

    if enabler_tok is not None:
        # Look for xcomp / ccomp child verb (e.g., "upload")
        xcomp = next(
            (c for c in enabler_tok.children if c.dep_ in ("xcomp", "ccomp") and c.pos_ == "VERB"),
            None,
        )
        enabler_dobj = next(
            (c for c in enabler_tok.children if c.dep_ in ("dobj", "obj", "nsubj")),
            None,
        )
        if xcomp is not None:
            # Actor is the beneficiary object of "allow" (or subject of xcomp), e.g., "registered users"
            xcomp_subj = next((c for c in xcomp.children if c.dep_ in ("nsubj", "nsubjpass")), None)
            if xcomp_subj is not None:
                actor = _get_noun_phrase_for_token(doc, xcomp_subj)
            elif enabler_dobj is not None and enabler_dobj.dep_ in ("dobj", "obj"):
                actor = _get_noun_phrase_for_token(doc, enabler_dobj)
            action = _extract_phrasal_action(doc, xcomp)
            xcomp_obj = next((c for c in xcomp.children if c.dep_ in ("dobj", "obj", "attr")), None)
            if xcomp_obj is not None:
                obj = _get_noun_phrase_for_token(doc, xcomp_obj)
            else:
                prep = next((c for c in xcomp.children if c.dep_ == "prep"), None)
                if prep is not None:
                    pobj = next((p for p in prep.children if p.dep_ == "pobj"), None)
                    if pobj is not None:
                        obj = _get_noun_phrase_for_token(doc, pobj)
            return actor, action, obj

    # Handle "be able to <verb>" / "be required to <verb>" / "need to <verb>"
    target_verb = root
    if root.lemma_.lower() in ("be", "need", "require", "have"):
        # Check for adjective "able" -> xcomp verb, or direct xcomp verb
        able_adj = next((c for c in root.children if c.lower_ == "able"), None)
        if able_adj is not None:
            able_xcomp = next((c for c in able_adj.children if c.dep_ == "xcomp" and c.pos_ == "VERB"), None)
            if able_xcomp is not None:
                target_verb = able_xcomp
        else:
            direct_xcomp = next((c for c in root.children if c.dep_ == "xcomp" and c.pos_ == "VERB"), None)
            if direct_xcomp is not None:
                target_verb = direct_xcomp

    # Subject / Actor
    subj = next((c for c in root.children if c.dep_ == "nsubj"), None)
    passive_subj = next((c for c in root.children if c.dep_ == "nsubjpass"), None)

    if subj is not None:
        subj_phrase = _get_noun_phrase_for_token(doc, subj)
        if subj_phrase and subj.pos_ != "PRON":
            actor = subj_phrase
    elif passive_subj is not None:
        if root.lemma_.lower() == "require" and target_verb is not root:
            # "The application is required to log..." -> passive_subj is the obligated actor
            subj_phrase = _get_noun_phrase_for_token(doc, passive_subj)
            if subj_phrase and passive_subj.pos_ != "PRON":
                actor = subj_phrase
        else:
            # In true passive voice, check for explicit "by <agent>"
            agent_prep = next((c for c in root.children if c.dep_ == "agent"), None)
            if agent_prep is not None:
                agent_obj = next((p for p in agent_prep.children if p.dep_ == "pobj"), None)
                if agent_obj is not None:
                    actor = _get_noun_phrase_for_token(doc, agent_obj)
            # Passive subject becomes the object being acted upon
            obj = _get_noun_phrase_for_token(doc, passive_subj)

    if target_verb.pos_ == "VERB":
        action = _extract_phrasal_action(doc, target_verb)

    if obj is None:
        dobj = next((c for c in target_verb.children if c.dep_ in ("dobj", "obj", "attr")), None)
        if dobj is not None:
            obj = _get_noun_phrase_for_token(doc, dobj)
        else:
            prep = next((c for c in target_verb.children if c.dep_ == "prep"), None)
            if prep is not None:
                pobj = next((p for p in prep.children if p.dep_ == "pobj"), None)
                if pobj is not None:
                    obj = _get_noun_phrase_for_token(doc, pobj)

    return actor, action, obj


def _extract_conditions(doc) -> list[str]:
    conditions: list[str] = []
    for tok in doc:
        if tok.lower_ in ("if", "when", "whenever", "unless", "until", "before", "after") and tok.dep_ in ("mark", "advmod", "prep"):
            head = tok.head
            clause = " ".join(t.text for t in sorted(head.subtree, key=lambda x: x.i)).strip()
            if clause and len(clause) <= 180 and clause not in conditions:
                conditions.append(clause)
    return conditions[:5]


def analyze_single_sentence(
    sentence_text: str,
    *,
    is_bullet: bool = False,
    is_table_or_excel_row: bool = False,
    explicit_req_id: str | None = None,
    low_confidence_ocr: bool = False,
    source_meta: dict | None = None,
) -> dict:
    """
    Run full spaCy linguistic analysis (tokenization, POS, lemmatization, dependency parsing, NER),
    explainable rule-based requirement candidate detection, ambiguity detection, and quality indicators
    on a single sentence.
    """
    nlp = get_nlp()
    matcher, dep_matcher = _get_matchers()

    raw_sentence = sentence_text.strip()
    # Clean leading list numbering and obvious OCR punctuation artifacts ONLY for normalized/parse text
    # (preserving originalSentence and raw OCR extraction untouched for full traceability)
    cleaned_sentence = _clean_ocr_artifacts(raw_sentence)
    parse_text = cleaned_sentence
    req_id_match = _REQ_ID_PREFIX_RE.match(cleaned_sentence)
    detected_req_id = explicit_req_id
    if req_id_match:
        detected_req_id = detected_req_id or req_id_match.group(1).upper()
        if req_id_match.group(2).strip():
            parse_text = req_id_match.group(2).strip()

    doc = nlp(parse_text)

    # Full linguistic features
    tokens_summary = [
        {
            "text": t.text,
            "lemma": t.lemma_,
            "pos": t.pos_,
            "tag": t.tag_,
            "dep": t.dep_,
            "head": t.head.text,
        }
        for t in doc[:60]
    ]
    entities = [{"text": ent.text, "label": ent.label_} for ent in doc.ents]
    modals = sorted({t.text.lower() for t in doc if t.tag_ == "MD" or t.lemma_.lower() in _MODAL_LEMMAS})
    negations = sorted({t.text.lower() for t in doc if t.dep_ == "neg" or t.lower_ in ("never", "cannot", "without")})
    conditions = _extract_conditions(doc)
    constraints = list(dict.fromkeys(m.group(0) for m in _CONSTRAINT_RE.finditer(raw_sentence)))[:8]

    actor, action, obj = _extract_actor_action_object(doc)

    # Explainable requirement identification rules
    matched_rules: list[str] = []
    reasons: list[str] = []

    for match_id, _s, _e in matcher(doc):
        rname = doc.vocab.strings[match_id]
        if rname not in matched_rules:
            matched_rules.append(rname)

    for match_id, _toks in dep_matcher(doc):
        rname = doc.vocab.strings[match_id]
        if rname not in matched_rules:
            matched_rules.append(rname)

    if detected_req_id:
        matched_rules.append("EXPLICIT_REQ_ID_PREFIX")
        reasons.append(f"Explicit requirement identifier detected ({detected_req_id}).")

    if any(r in matched_rules for r in ("REQ_SHALL_MUST", "REQ_MUST_NOT", "REQ_SHOULD_BE_ABLE", "REQ_REQUIRED_TO", "REQ_NEEDS_TO", "REQ_ROLE_CAN_SHOULD")):
        reasons.append("Explicit requirement modal pattern matched.")

    if "REQ_ALLOW_ENABLE" in matched_rules or "DEP_ENABLER_ACTOR_ACTION" in matched_rules:
        reasons.append("System capability / actor-enabling dependency pattern matched.")

    if "DEP_MODAL_ACTION" in matched_rules and not reasons:
        reasons.append("Subject-modal-action dependency structure matched.")

    word_tokens = [t for t in doc if not t.is_punct and not t.is_space]
    has_verb = any(t.pos_ == "VERB" for t in doc)
    is_question = parse_text.endswith("?")

    # Action-oriented bullet or structured spreadsheet/table row without explicit modal
    if is_table_or_excel_row and len(word_tokens) >= 3 and has_verb and not is_question:
        if "STRUCTURED_ROW_ACTION" not in matched_rules:
            matched_rules.append("STRUCTURED_ROW_ACTION")
            reasons.append("Action-oriented requirement extracted from structured spreadsheet/table row.")

    if is_bullet and len(word_tokens) >= 4 and not is_question:
        if not (has_verb and (action or obj)) and word_tokens[0].text[0].isupper():
            # Imperative bullets like "Validate client tokens..." can be mis-tagged as PROPN by en_core_web_sm
            imp_doc = nlp("Please " + parse_text[0].lower() + parse_text[1:])
            imp_first_verb = next((t for t in imp_doc[1:3] if t.pos_ == "VERB"), None)
            if imp_first_verb is not None:
                has_verb = True
                if action is None:
                    action = _extract_phrasal_action(imp_doc, imp_first_verb)
                if obj is None:
                    imp_dobj = next((c for c in imp_first_verb.children if c.dep_ in ("dobj", "obj")), None)
                    if imp_dobj is not None:
                        obj = _get_noun_phrase_for_token(imp_doc, imp_dobj)
        if has_verb and (action or obj):
            if "BULLET_ACTION_STATEMENT" not in matched_rules:
                matched_rules.append("BULLET_ACTION_STATEMENT")
                reasons.append("Action-oriented requirement statement identified in bullet/numbered list.")

    # Decide candidate status conservatively (avoid false positives on headings, questions, pure commentary)
    is_candidate = False
    uncertain = False

    strong_rules = {
        "REQ_SHALL_MUST",
        "REQ_MUST_NOT",
        "REQ_SHOULD_BE_ABLE",
        "REQ_REQUIRED_TO",
        "REQ_NEEDS_TO",
        "REQ_ROLE_CAN_SHOULD",
        "REQ_ALLOW_ENABLE",
        "DEP_MODAL_ACTION",
        "DEP_ENABLER_ACTOR_ACTION",
        "EXPLICIT_REQ_ID_PREFIX",
    }

    if len(word_tokens) >= 4 and not is_question:
        if any(r in strong_rules for r in matched_rules):
            # Guard against purely informational "should" / "can" non-requirements like "You can read more in Chapter 2"
            if (
                set(matched_rules).issubset({"DEP_MODAL_ACTION"})
                and modals == ["can"]
                and not detected_req_id
                and not is_bullet
                and not is_table_or_excel_row
            ):
                is_candidate = False
            else:
                is_candidate = True
        elif ("STRUCTURED_ROW_ACTION" in matched_rules or "BULLET_ACTION_STATEMENT" in matched_rules) and action:
            is_candidate = True
            uncertain = True

    if is_candidate and (low_confidence_ocr or (not actor and not detected_req_id and not any(r in ("REQ_SHALL_MUST", "REQ_MUST_NOT") for r in matched_rules))):
        uncertain = True

    ambiguities = detect_ambiguities(doc, parse_text, identified_actor=actor) if is_candidate else []
    preliminary_category = (
        _classify_requirement_category(
            doc,
            parse_text,
            detected_req_id,
            ambiguities,
            sheet_name=str((source_meta or {}).get("sheetName") or ""),
        )
        if is_candidate
        else "Functional"
    )

    normalized_sentence = " ".join(parse_text.split())
    quality_indicators = {
        "requirementPatternDetected": any(r in strong_rules for r in matched_rules),
        "actorIdentified": bool(actor),
        "actionIdentified": bool(action),
        "objectIdentified": bool(obj),
        "ambiguousWordingDetected": len(ambiguities) > 0,
        "potentialDuplicateDetected": False,  # Populated during project-wide duplicate scan
        "sourceReferenceAvailable": bool(source_meta and (source_meta.get("sourceRef") or source_meta.get("pageNumber"))),
        "lowConfidenceOcrSource": bool(low_confidence_ocr),
        "uncertainCandidate": bool(uncertain),
    }

    return {
        "isCandidate": is_candidate,
        "originalSentence": raw_sentence,
        "normalizedSentence": normalized_sentence,
        "detectedRequirementId": detected_req_id,
        "preliminaryCategory": preliminary_category,
        "actor": actor,
        "action": action,
        "object": obj,
        "matchedRules": matched_rules,
        "identificationReason": " ".join(reasons) if reasons else "No requirement pattern matched.",
        "uncertain": uncertain,
        "linguisticAnalysis": {
            "tokenCount": len(word_tokens),
            "tokens": tokens_summary,
            "modals": modals,
            "negations": negations,
            "conditions": conditions,
            "constraints": constraints,
            "entities": entities,
            "hasNegation": len(negations) > 0,
        },
        "ambiguityFlags": ambiguities,
        "qualityIndicators": quality_indicators,
        "source": source_meta or {},
    }


def _segment_structured_sheet(text: str, default_sheet: str, page_number: int, source_ref: str) -> list[dict]:
    """Segment Excel / CSV structured text row-by-row without combining unrelated rows."""
    units: list[dict] = []
    sheet_name = default_sheet or ""
    current_row_num = None
    current_fields: dict[str, str] = {}

    def flush_row():
        nonlocal current_fields, current_row_num
        if not current_fields or current_row_num is None:
            return
        req_id = None
        desc_parts = []
        for k, v in current_fields.items():
            kl = k.lower()
            if "id" in kl and not req_id and len(v) <= 24:
                req_id = v
            elif any(w in kl for w in ("desc", "requirement", "statement", "feature", "story", "summary", "detail", "criteria")):
                desc_parts.append(v)
        if desc_parts:
            core_text = " ".join(desc_parts)
        else:
            # Fallback to longest descriptive cell value in row
            non_id_vals = [v for k, v in current_fields.items() if "id" not in k.lower() and len(v.split()) >= 3]
            core_text = " — ".join(non_id_vals) if non_id_vals else " | ".join(f"{k}: {v}" for k, v in current_fields.items())

        sentence = f"{req_id}: {core_text}" if (req_id and not core_text.upper().startswith(req_id.upper())) else core_text
        units.append(
            {
                "text": sentence.strip(),
                "isBullet": False,
                "isTableOrExcelRow": True,
                "explicitReqId": req_id,
                "source": {
                    "pageNumber": page_number,
                    "paragraphRef": f"Row {current_row_num}",
                    "sheetName": sheet_name,
                    "rowRef": f"Row {current_row_num}",
                    "sourceRef": f"Sheet: {sheet_name}, Row {current_row_num}" if sheet_name else f"{source_ref}, Row {current_row_num}",
                },
            }
        )
        current_fields = {}

    for raw_line in text.split("\n"):
        line = raw_line.strip()
        if not line:
            continue
        sh_m = _EXCEL_SHEET_RE.match(line)
        if sh_m:
            flush_row()
            sheet_name = sh_m.group(1).strip()
            current_row_num = None
            continue
        row_m = _EXCEL_ROW_RE.match(line)
        if row_m:
            flush_row()
            current_row_num = int(row_m.group(1))
            continue
        kv_m = _KV_LINE_RE.match(line)
        if kv_m and current_row_num is not None:
            current_fields[kv_m.group(1).strip()] = kv_m.group(2).strip()

    flush_row()
    return units


def _segment_prose_and_lists(text: str, page_number: int, source_ref: str) -> list[dict]:
    """Segment prose paragraphs, bullet/numbered lists, and Word tables cleanly using spaCy."""
    nlp = get_nlp()
    units: list[dict] = []
    paragraphs = [p.strip() for p in re.split(r"\n{2,}", text) if p.strip()]
    para_idx = 0
    bullet_idx = 0

    for para in paragraphs:
        lines = [ln.strip() for ln in para.split("\n") if ln.strip()]
        if not lines:
            continue

        # Handle Word Table blocks ("Table 1:\nColumns: ...\nRow 1: Requirement ID: FR-401 ; Description: ...")
        if lines[0].lower().startswith("table "):
            for ln in lines[1:]:
                if ln.lower().startswith("columns:"):
                    continue
                row_match = re.match(r"^Row\s+(\d+):\s*(.+)$", ln, re.IGNORECASE)
                if row_match:
                    rnum = row_match.group(1)
                    body = row_match.group(2)
                    parts = [p.strip() for p in body.split(";") if p.strip()]
                    req_id = None
                    desc = None
                    for part in parts:
                        kv = _KV_LINE_RE.match(part)
                        if kv:
                            k, v = kv.group(1).lower(), kv.group(2).strip()
                            if "id" in k and not req_id:
                                req_id = v
                            elif any(w in k for w in ("desc", "requirement", "statement", "feature")):
                                desc = v
                    sentence = f"{req_id}: {desc}" if (req_id and desc) else (desc or body)
                    units.append(
                        {
                            "text": sentence.strip(),
                            "isBullet": False,
                            "isTableOrExcelRow": True,
                            "explicitReqId": req_id,
                            "source": {
                                "pageNumber": page_number,
                                "paragraphRef": f"{lines[0].rstrip(':')} Row {rnum}",
                                "sheetName": "",
                                "rowRef": f"Row {rnum}",
                                "sourceRef": f"{source_ref} — {lines[0].rstrip(':')} Row {rnum}",
                            },
                        }
                    )
            continue

        # Process individual lines if bulleted, numbered, or requirement-ID prefixed
        prose_buffer: list[str] = []

        def flush_prose():
            nonlocal para_idx, prose_buffer
            if not prose_buffer:
                return
            para_idx += 1
            joined = " ".join(prose_buffer)
            prose_buffer = []
            doc = nlp(joined)
            for sent in doc.sents:
                stext = sent.text.strip()
                if not stext:
                    continue
                units.append(
                    {
                        "text": stext,
                        "isBullet": False,
                        "isTableOrExcelRow": False,
                        "explicitReqId": None,
                        "source": {
                            "pageNumber": page_number,
                            "paragraphRef": f"Paragraph {para_idx}",
                            "sheetName": "",
                            "rowRef": "",
                            "sourceRef": f"{source_ref}, Paragraph {para_idx}" if source_ref else f"Page {page_number}, Paragraph {para_idx}",
                        },
                    }
                )

        for ln in lines:
            if _PAGE_MARKER_RE.match(ln) or _TABLE_META_RE.match(ln):
                flush_prose()
                continue
            if ln.lower().startswith("heading:"):
                flush_prose()
                continue

            b_match = _BULLET_PREFIX_RE.match(ln)
            if b_match:
                flush_prose()
                bullet_idx += 1
                item_text = (b_match.group(3) or "").strip()
                if item_text:
                    units.append(
                        {
                            "text": item_text,
                            "isBullet": True,
                            "isTableOrExcelRow": False,
                            "explicitReqId": None,
                            "source": {
                                "pageNumber": page_number,
                                "paragraphRef": f"List Item {bullet_idx}",
                                "sheetName": "",
                                "rowRef": "",
                                "sourceRef": f"{source_ref}, List Item {bullet_idx}" if source_ref else f"Page {page_number}, List Item {bullet_idx}",
                            },
                        }
                    )
                continue

            if _REQ_ID_PREFIX_RE.match(ln):
                flush_prose()
                para_idx += 1
                units.append(
                    {
                        "text": ln,
                        "isBullet": False,
                        "isTableOrExcelRow": False,
                        "explicitReqId": None,
                        "source": {
                            "pageNumber": page_number,
                            "paragraphRef": f"Paragraph {para_idx}",
                            "sheetName": "",
                            "rowRef": "",
                            "sourceRef": f"{source_ref}, Paragraph {para_idx}" if source_ref else f"Page {page_number}, Paragraph {para_idx}",
                        },
                    }
                )
                continue

            prose_buffer.append(ln)

        flush_prose()

    return units


def analyze_extracted_document(
    *,
    sections: list[dict] | None = None,
    cleaned_text: str = "",
    extraction_method: str = "",
) -> dict:
    """
    Process actual extracted document sections using spaCy to segment sentences,
    perform linguistic analysis, identify requirement candidates, and flag ambiguities.
    """
    all_units: list[dict] = []

    effective_sections = sections or []
    if not effective_sections and cleaned_text:
        effective_sections = [
            {
                "pageNumber": 1,
                "sheetName": "",
                "sourceRef": "Page 1",
                "extractionMethod": extraction_method,
                "cleanedText": cleaned_text,
                "lowConfidence": False,
                "ocrConfidence": None,
            }
        ]

    for sec in effective_sections:
        sec_text = (sec.get("cleanedText") or "").strip()
        if not sec_text:
            continue
        page_num = int(sec.get("pageNumber") or 1)
        sheet_name = sec.get("sheetName") or ""
        source_ref = sec.get("sourceRef") or (f"Sheet: {sheet_name}" if sheet_name else f"Page {page_num}")
        sec_method = (sec.get("extractionMethod") or extraction_method or "").lower()
        low_conf = bool(sec.get("lowConfidence"))

        if sec_method in ("excel_xlsx", "excel_xls", "csv_table") or sheet_name:
            units = _segment_structured_sheet(sec_text, sheet_name, page_num, source_ref)
        else:
            units = _segment_prose_and_lists(sec_text, page_num, source_ref)

        for u in units:
            u["lowConfidenceOcr"] = low_conf
            u["ocrConfidence"] = sec.get("ocrConfidence")
            all_units.append(u)

    candidates: list[dict] = []
    analyzed_sentences_count = 0

    for u in all_units:
        analyzed_sentences_count += 1
        res = analyze_single_sentence(
            u["text"],
            is_bullet=u["isBullet"],
            is_table_or_excel_row=u["isTableOrExcelRow"],
            explicit_req_id=u["explicitReqId"],
            low_confidence_ocr=u.get("lowConfidenceOcr", False),
            source_meta=u["source"],
        )
        if res["isCandidate"]:
            res["ocrConfidence"] = u.get("ocrConfidence")
            candidates.append(res)

    return {
        "totalSentencesAnalyzed": analyzed_sentences_count,
        "candidateCount": len(candidates),
        "ambiguousCount": sum(1 for c in candidates if c["ambiguityFlags"]),
        "candidates": candidates,
    }
