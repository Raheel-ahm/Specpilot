import re
from spacy.matcher import PhraseMatcher
from .nlp_model import get_nlp

# Configurable ambiguity dictionary (Phase 6 Section 9)
AMBIGUITY_DICTIONARY: dict[str, dict] = {
    "fast": {
        "ambiguityType": "Unmeasurable performance requirement",
        "explanation": "No measurable speed or latency target is specified.",
        "clarificationQuestion": "What is the exact maximum acceptable execution or response time (e.g., in milliseconds or seconds)?",
        "contextGuard": "performance_metric",
    },
    "quickly": {
        "ambiguityType": "Unmeasurable performance requirement",
        "explanation": "No measurable response-time limit is specified.",
        "clarificationQuestion": "What is the maximum acceptable response time?",
        "contextGuard": "performance_metric",
    },
    "promptly": {
        "ambiguityType": "Vague timing requirement",
        "explanation": "No concrete timing window or SLA is defined.",
        "clarificationQuestion": "Within what exact duration (seconds, minutes, or hours) must this action complete?",
        "contextGuard": "performance_metric",
    },
    "as soon as possible": {
        "ambiguityType": "Vague timing requirement",
        "explanation": "'As soon as possible' cannot be objectively tested without a time bound.",
        "clarificationQuestion": "What is the maximum allowable delay or target completion time?",
        "contextGuard": "performance_metric",
    },
    "user-friendly": {
        "ambiguityType": "Subjective quality description",
        "explanation": "'User-friendly' is subjective and cannot be objectively verified.",
        "clarificationQuestion": "Which measurable usability criteria or accessibility standards (e.g., WCAG 2.1 AA, max clicks per task) define usability?",
        "contextGuard": "usability_metric",
    },
    "easy to use": {
        "ambiguityType": "Subjective quality description",
        "explanation": "'Easy to use' lacks objective acceptance criteria.",
        "clarificationQuestion": "What measurable task-completion time, onboarding threshold, or UI standard is required?",
        "contextGuard": "usability_metric",
    },
    "efficient": {
        "ambiguityType": "Missing measurable constraints",
        "explanation": "'Efficient' does not specify resource, throughput, or latency thresholds.",
        "clarificationQuestion": "Which concrete throughput, CPU/memory, or response-time target defines efficiency?",
        "contextGuard": "performance_metric",
    },
    "efficiently": {
        "ambiguityType": "Missing measurable constraints",
        "explanation": "'Efficiently' does not specify a testable performance or resource metric.",
        "clarificationQuestion": "What concrete throughput, resource, or latency threshold is required?",
        "contextGuard": "performance_metric",
    },
    "flexible": {
        "ambiguityType": "Subjective quality description",
        "explanation": "'Flexible' does not define which workflows, configurations, or extensions must be supported.",
        "clarificationQuestion": "Which specific configuration options, formats, or extension points must be supported?",
        "contextGuard": None,
    },
    "reliable": {
        "ambiguityType": "Missing measurable constraints",
        "explanation": "'Reliable' does not define an uptime percentage, MTBF, or recovery target.",
        "clarificationQuestion": "What availability SLA (e.g., 99.9% uptime) or fault-tolerance target is required?",
        "contextGuard": "reliability_metric",
    },
    "secure": {
        "ambiguityType": "Missing measurable security specification",
        "explanation": "'Secure' does not specify the required authentication, encryption, or access-control mechanism.",
        "clarificationQuestion": "Which specific security controls or standards (e.g., JWT HttpOnly, bcrypt cost 12, RBAC, TLS 1.3) must be enforced?",
        "contextGuard": "security_control",
    },
    "securely": {
        "ambiguityType": "Missing measurable security specification",
        "explanation": "'Securely' does not define concrete cryptographic or access-control requirements.",
        "clarificationQuestion": "Which concrete security mechanism (encryption algorithm, hashing work factor, or authorization policy) must be used?",
        "contextGuard": "security_control",
    },
    "appropriate": {
        "ambiguityType": "Vague qualifier",
        "explanation": "'Appropriate' leaves acceptance criteria open to interpretation.",
        "clarificationQuestion": "What exact criteria or business rules determine what is considered appropriate?",
        "contextGuard": None,
    },
    "sufficient": {
        "ambiguityType": "Missing measurable constraints",
        "explanation": "'Sufficient' does not define a quantitative minimum threshold.",
        "clarificationQuestion": "What exact numerical minimum or capacity threshold is required?",
        "contextGuard": "numeric_bound",
    },
    "reasonable": {
        "ambiguityType": "Subjective qualifier",
        "explanation": "'Reasonable' is subjective and untestable without defined bounds.",
        "clarificationQuestion": "What specific numerical range or limit is considered acceptable?",
        "contextGuard": "numeric_bound",
    },
    "if necessary": {
        "ambiguityType": "Unclear condition",
        "explanation": "'If necessary' does not specify the exact triggering condition.",
        "clarificationQuestion": "Under what exact system state or business condition should this behavior occur?",
        "contextGuard": None,
    },
    "as required": {
        "ambiguityType": "Unclear condition",
        "explanation": "'As required' leaves the triggering criteria undefined.",
        "clarificationQuestion": "Which specific rule, role, or event determines when this action is required?",
        "contextGuard": None,
    },
    "and so on": {
        "ambiguityType": "Open-ended enumeration",
        "explanation": "'And so on' leaves the full list of required items incomplete.",
        "clarificationQuestion": "What is the complete, closed list of supported items or cases?",
        "contextGuard": None,
    },
    "etc.": {
        "ambiguityType": "Open-ended enumeration",
        "explanation": "'Etc.' leaves scope boundaries ambiguous for implementation and testing.",
        "clarificationQuestion": "Can you list every specific item or format that must be included in scope?",
        "contextGuard": None,
    },
    "etc": {
        "ambiguityType": "Open-ended enumeration",
        "explanation": "'Etc' leaves scope boundaries incomplete.",
        "clarificationQuestion": "Can you specify the exact complete set of supported items?",
        "contextGuard": None,
    },
    "minimal": {
        "ambiguityType": "Missing measurable constraints",
        "explanation": "'Minimal' does not provide a testable upper bound.",
        "clarificationQuestion": "What is the exact maximum allowable value or limit?",
        "contextGuard": "numeric_bound",
    },
    "maximum possible": {
        "ambiguityType": "Missing measurable constraints",
        "explanation": "'Maximum possible' is unbounded and cannot be verified in testing.",
        "clarificationQuestion": "What specific target maximum or ceiling value should the system support?",
        "contextGuard": "numeric_bound",
    },
}

# Context guards that suppress false positives when concrete measurable targets are present
_PERFORMANCE_METRIC_RE = re.compile(
    r"\b\d+(?:\.\d+)?\s*(?:ms|millisecond|milliseconds|sec|second|seconds|s|min|minute|minutes|hour|hours|req/s|rps|tps|mb/s)\b",
    re.IGNORECASE,
)
_RELIABILITY_METRIC_RE = re.compile(
    r"\b(?:99(?:\.\d+)?%|uptime|mtbf|mttr|rpo|rto|\d+\s*(?:minutes?|hours?|seconds?)\s*(?:downtime|recovery))\b",
    re.IGNORECASE,
)
_SECURITY_CONTROL_RE = re.compile(
    r"\b(?:jwt|oauth|openid|bcrypt|argon2|hmac|sha-?256|aes-?\d*|tls|https|ssl|csrf|rbac|httponly|mfa|2fa|otp|gridfs|token|encrypted|role-based)\b",
    re.IGNORECASE,
)
_USABILITY_METRIC_RE = re.compile(
    r"\b(?:wcag|aria|clicks?|steps?|\d+\s*(?:seconds?|minutes?))\b",
    re.IGNORECASE,
)
_NUMERIC_BOUND_RE = re.compile(
    r"\b(?:at least|at most|within|maximum|minimum|under|below|less than|no more than|>=|<=|<|>)\s*\d+",
    re.IGNORECASE,
)
_VAGUE_PRONOUN_START_RE = re.compile(r"^(?:it|they|this|that|these|those)\b", re.IGNORECASE)

_phrase_matcher_cache = None


def _get_phrase_matcher():
    global _phrase_matcher_cache
    if _phrase_matcher_cache is not None:
        return _phrase_matcher_cache
    nlp = get_nlp()
    matcher = PhraseMatcher(nlp.vocab, attr="LOWER")
    for phrase in AMBIGUITY_DICTIONARY.keys():
        matcher.add(phrase, [nlp.make_doc(phrase)])
    _phrase_matcher_cache = matcher
    return matcher


def _is_guarded_by_context(guard_type: str | None, sentence_text: str) -> bool:
    if not guard_type:
        return False
    if guard_type == "performance_metric":
        return bool(_PERFORMANCE_METRIC_RE.search(sentence_text))
    if guard_type == "reliability_metric":
        return bool(_RELIABILITY_METRIC_RE.search(sentence_text))
    if guard_type == "security_control":
        return bool(_SECURITY_CONTROL_RE.search(sentence_text))
    if guard_type == "usability_metric":
        return bool(_USABILITY_METRIC_RE.search(sentence_text))
    if guard_type == "numeric_bound":
        return bool(_NUMERIC_BOUND_RE.search(sentence_text))
    return False


def detect_ambiguities(doc, sentence_text: str, identified_actor: str | None = None) -> list[dict]:
    """
    Detect vague wording and structural ambiguities using spaCy PhraseMatcher
    plus dependency-based checks, with context awareness to reduce false positives.
    """
    flags: list[dict] = []
    seen_keys: set[tuple[str, str]] = set()

    def add_flag(ambiguity_type: str, phrase: str, explanation: str, question: str, rule_id: str):
        key = (ambiguity_type.lower(), phrase.lower())
        if key in seen_keys:
            return
        seen_keys.add(key)
        flags.append(
            {
                "ambiguityType": ambiguity_type,
                "phrase": phrase,
                "explanation": explanation,
                "clarificationQuestion": question,
                "ruleId": rule_id,
            }
        )

    # 1. spaCy PhraseMatcher lookup against configurable ambiguity dictionary
    matcher = _get_phrase_matcher()
    matches = matcher(doc)
    for match_id, start, end in matches:
        phrase_key = doc.vocab.strings[match_id]
        entry = AMBIGUITY_DICTIONARY.get(phrase_key)
        if not entry:
            continue
        matched_span = doc[start:end].text
        if _is_guarded_by_context(entry.get("contextGuard"), sentence_text):
            continue
        add_flag(
            ambiguity_type=entry["ambiguityType"],
            phrase=matched_span,
            explanation=entry["explanation"],
            question=entry["clarificationQuestion"],
            rule_id=f"DICT_{phrase_key.upper().replace(' ', '_').replace('-', '_').replace('.', '')}",
        )

    # Also catch trailing "etc." which tokenizer sometimes splits into "etc" + "."
    if re.search(r"\betc\.", sentence_text, re.IGNORECASE) and ("open-ended enumeration", "etc.") not in seen_keys:
        entry = AMBIGUITY_DICTIONARY["etc."]
        add_flag(
            ambiguity_type=entry["ambiguityType"],
            phrase="etc.",
            explanation=entry["explanation"],
            question=entry["clarificationQuestion"],
            rule_id="DICT_ETC",
        )

    # 2. Unclear pronoun reference at sentence start (e.g., "It shall allow...", "They must...")
    stripped = re.sub(r"^(?:(?:FR|NFR|REQ|UC|TC|BR|SR)[-_]?\d+[:.)\s-]+|[-*•]\s+|\d+[.)]\s+)", "", sentence_text).strip()
    pron_match = _VAGUE_PRONOUN_START_RE.match(stripped)
    if pron_match:
        pron = pron_match.group(0)
        # Exclude existential/dummy "It is required..." if an explicit actor follows
        if not (pron.lower() == "it" and re.match(r"^it\s+is\s+(?:required|mandatory)\s+that\b", stripped, re.IGNORECASE)):
            add_flag(
                ambiguity_type="Unclear pronoun reference",
                phrase=pron,
                explanation=f"The pronoun '{pron}' has no clear antecedent within this standalone requirement.",
                question=f"Which specific system component, role, or entity does '{pron}' refer to?",
                rule_id="STRUCT_UNCLEAR_PRONOUN",
            )

    # 3. Undefined actor in passive-voice requirements (e.g., "Reports shall be exported.")
    has_passive = any(tok.dep_ in ("nsubjpass", "auxpass") for tok in doc)
    has_agent_by = any(tok.lower_ == "by" and tok.dep_ == "agent" for tok in doc)
    if has_passive and not has_agent_by and not identified_actor:
        add_flag(
            ambiguity_type="Undefined actor",
            phrase="passive voice (no actor specified)",
            explanation="Passive phrasing does not state which user role or system component performs the action.",
            question="Who (which user role or system module) is responsible for performing this action?",
            rule_id="STRUCT_UNDEFINED_ACTOR",
        )

    return flags
