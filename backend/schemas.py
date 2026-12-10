"""
Pydantic models (the exact JSON shapes we ask Gemini for) and the rules that
are enforced IN CODE on Gemini's answer, not just in the prompt.
"""

import re
from typing import Literal

from pydantic import BaseModel


class ImageAnalysis(BaseModel):
    """What Gemini Vision must return for an uploaded image.

    No default values here on purpose: Gemini's response schema does not support them.
    """

    visible_features: list[str]
    possible_categories: list[str]
    possible_object_names: list[str]  # may be empty
    confidence: Literal["low", "medium", "high"]
    search_clues: list[str]
    limitations: list[str]
    needs_user_input: bool
    question_for_user: str | None


# ---------- rule helpers ----------

# Catalog IDs such as "M31", "M 42", "NGC 224", "IC 1396", "Messier 31", "UGC 454", "HD 209458".
CATALOG_ID = re.compile(r"\b(?:M|NGC|IC|Messier|Caldwell|UGC|PGC|HD|HIP|Abell)\s?-?\d+", re.IGNORECASE)

DEFAULT_QUESTION = (
    "I could not identify a specific object from the image alone. "
    "Do you know the object's name, or where the image comes from (telescope, website or photographer)?"
)

# LaTeX that sometimes slips into answers, and the plain words to use instead.
LATEX_REPLACEMENTS = {
    r"R_{\oplus}": "Earth radii", r"R_\oplus": "Earth radii",
    r"M_{\oplus}": "Earth masses", r"M_\oplus": "Earth masses",
    r"R_{\odot}": "Solar radii", r"R_\odot": "Solar radii",
    r"M_{\odot}": "Solar masses", r"M_\odot": "Solar masses",
    r"L_{\odot}": "Solar luminosities", r"L_\odot": "Solar luminosities",
    r"^\circ": " degrees", r"\sim": "~", r"\times": "x",
}


def looks_like_catalog_id(text: str) -> bool:
    return bool(CATALOG_ID.search(text))


def plain_text(text: str) -> str:
    """Turn LaTeX bits into plain words and drop dollar-sign math markers."""
    for latex, words in LATEX_REPLACEMENTS.items():
        text = text.replace(latex, words)
    return text.replace("$", "").strip()


# ---------- the rules ----------

def clean_text(analysis: ImageAnalysis) -> ImageAnalysis:
    """Plain text everywhere; drop empty or duplicate object names."""
    for field in ("visible_features", "possible_categories", "search_clues", "limitations"):
        setattr(analysis, field, [plain_text(item) for item in getattr(analysis, field) if item.strip()])
    names, seen = [], set()
    for name in analysis.possible_object_names:
        name = " ".join(plain_text(name).split())
        if name and name.lower() not in seen:
            seen.add(name.lower())
            names.append(name)
    analysis.possible_object_names = names
    if analysis.question_for_user:
        analysis.question_for_user = plain_text(analysis.question_for_user) or None
    return analysis


def clamp_confidence(analysis: ImageAnalysis, user_named_object: bool) -> tuple[ImageAnalysis, list[str]]:
    """A catalog ID seen only in a picture is an unverified candidate, so confidence
    is capped at "medium". Not applied when the user typed the object name themselves."""
    notes = []
    mentions_catalog_id = any(
        looks_like_catalog_id(text) for text in analysis.possible_categories + analysis.possible_object_names
    )
    if analysis.confidence == "high" and mentions_catalog_id and not user_named_object:
        analysis.confidence = "medium"
        notes.append(
            "Confidence lowered from 'high' to 'medium': a specific catalog ID "
            "cannot be confirmed from an image alone."
        )
    return analysis, notes


def require_user_input_if_no_candidate(
    analysis: ImageAnalysis, user_object_name: str | None
) -> tuple[ImageAnalysis, list[str]]:
    """If there is no candidate name at all, ask the user for the name or image source."""
    notes = []
    if user_object_name:
        analysis.needs_user_input = False
        analysis.question_for_user = None
    elif not analysis.possible_object_names:
        analysis.needs_user_input = True
        analysis.question_for_user = analysis.question_for_user or DEFAULT_QUESTION
        notes.append("No candidate object name was found, so the user is asked for the name or image source.")
    elif analysis.needs_user_input:
        analysis.question_for_user = analysis.question_for_user or DEFAULT_QUESTION
    else:
        analysis.question_for_user = None
    return analysis, notes


def apply_rules(analysis: ImageAnalysis, user_object_name: str | None) -> tuple[ImageAnalysis, list[str]]:
    """Run all rules on a COPY of Gemini's answer. Returns (fixed analysis, notes about what changed)."""
    analysis = clean_text(analysis.model_copy(deep=True))
    analysis, cap_notes = clamp_confidence(analysis, user_named_object=bool(user_object_name))
    analysis, input_notes = require_user_input_if_no_candidate(analysis, user_object_name)
    return analysis, cap_notes + input_notes


# ======================================================================
# AI Scientist report (agent.py)
# ======================================================================

class Finding(BaseModel):
    """One statement in the report.

    kind = "retrieved"      -> a fact taken from tool results; evidence MUST list the tool
                               call ids (e.g. "call_2") whose results contain it
    kind = "interpretation" -> Gemini's own reasoning; evidence may list the calls it builds on
    """

    statement: str
    kind: Literal["retrieved", "interpretation"]
    evidence: list[str]


class AgentReport(BaseModel):
    """The final research report Gemini must return (structured output).

    Gemini writes only this text. The actual data tables ("retrieved_data") are
    attached by the backend from the real tool results, never written by Gemini.
    """

    title: str
    summary: str
    findings: list[Finding]
    comparison_notes: list[str]
    missing_data: list[str]
    limitations: list[str]
    suggested_follow_ups: list[str]


# Web links in text. Trailing punctuation (".", ",", ")" ...) is not part of the link.
URL_PATTERN = re.compile(r"https?://[^\s<>\"'\]]+")
URL_TRAILING = ".,;:!?)"


def _normalise_url(url: str) -> str:
    return url.rstrip("/").lower()


def _remove_unknown_urls(text: str, allowed: set[str], notes: list[str]) -> str:
    """Remove every link that is not in `allowed` (links found in the real tool results)."""

    def replace(match: re.Match) -> str:
        url = match.group(0)
        trailing = ""
        while url and url[-1] in URL_TRAILING:  # "...edu/)." -> keep ")." outside the link
            trailing = url[-1] + trailing
            url = url[:-1]
        if _normalise_url(url) in allowed:
            return url + trailing
        host = url.split("/")[2] if url.count("/") >= 2 else url
        notes.append(f"Removed a link to {host} from the report: it did not come from any tool result.")
        return "[link removed]" + trailing

    return URL_PATTERN.sub(replace, text)


# Spectral-type words. Letter classes are matched case-sensitively ("M dwarf", "G-type", "K2 V"),
# so ordinary words such as "a type of" are not caught.
SPECTRAL_CLASS = re.compile(r"\b[OBAFGKM](?:\d(?:\.\d)?)?[\s-]?(?:dwarfs?|type|class|stars?|V)\b")
SPECTRAL_WORDS = re.compile(r"\b(?:red|orange|yellow) dwarfs?\b|\bsun-like stars?\b", re.IGNORECASE)
MEASURED_MASS = re.compile(r"\bmeasured\b", re.IGNORECASE)
# Mass provenance values (pl_bmassprov) that are measurements; anything else is not.
MEASURED_PROVENANCE = {"Mass", "Msini", "Msin(i)/sin(i)"}


def _mentions_spectral_type(text: str) -> bool:
    return bool(SPECTRAL_CLASS.search(text) or SPECTRAL_WORDS.search(text))


def _mentioned(text: str, planets: list[dict]) -> list[dict]:
    """The planets (or host stars) named in the text."""
    lower = text.lower()
    return [p for p in planets if p.get("pl_name", "").lower() in lower or (p.get("hostname") or "\0").lower() in lower]


def _spectral_type_supported(text: str, planets: list[dict]) -> bool:
    """True if a spectral type was retrieved (st_spectype not null) for a star the text is about."""
    about = _mentioned(text, planets) or planets
    return any(p.get("st_spectype") for p in about)


def _fix_mass_wording(text: str, planets: list[dict], notes: list[str], where: str) -> str:
    """If the text calls a mass "measured" but the data says it was estimated (or does not say
    how it was obtained), add the correct wording from the data's provenance."""
    if not (MEASURED_MASS.search(text) and "mass" in text.lower()):
        return text
    for planet in _mentioned(text, planets) or planets:
        if planet.get("pl_bmasse") is None or planet.get("pl_bmassprov") in MEASURED_PROVENANCE:
            continue
        basis = planet.get("mass_basis") or "mass value (method not stated in the retrieved data)"
        if basis.lower() in text.lower():
            continue  # already says it correctly
        text = f"{text.rstrip()} (Correction from the retrieved data: the mass of {planet['pl_name']} is {basis}.)"
        notes.append(f"{where}: called a mass 'measured', but for {planet['pl_name']} the archive gives "
                     f"'{planet.get('pl_bmassprov') or 'no provenance'}'; the correct wording was added.")
    return text


def _sentences(text: str) -> list[str]:
    return [part for part in re.split(r"(?<=[.!?])\s+", text.strip()) if part]


def _label_unsupported_spectral(text: str, planets: list[dict], notes: list[str], where: str) -> str:
    """Summary / comparison notes: a sentence stating a spectral type with no retrieved
    st_spectype behind it is labelled "Interpretation:"."""
    fixed = []
    # A sentence that names no planet ("Its star is...") is about the planets named elsewhere in the text.
    context = _mentioned(text, planets) or planets
    for sentence in _sentences(text):
        about = _mentioned(sentence, planets) or context
        if (_mentions_spectral_type(sentence) and not any(p.get("st_spectype") for p in about)
                and not sentence.lower().startswith("interpretation:")):
            sentence = f"Interpretation: {sentence}"
            notes.append(f"{where}: a spectral type was stated without a retrieved st_spectype, "
                         "so the sentence is labelled as interpretation.")
        fixed.append(sentence)
    return " ".join(fixed)


def apply_report_rules(
    report: AgentReport,
    valid_evidence_ids: set[str],
    allowed_urls: set[str],
    planets_by_call: dict[str, list[dict]] | None = None,
) -> tuple[AgentReport, list[str]]:
    """Check Gemini's report IN CODE. Works on a copy; returns (fixed report, notes about changes).

    1. Plain text everywhere (LaTeX turned into words, e.g. R_\\oplus -> Earth radii).
    2. Links: any URL that does not appear in a tool result is removed (and noted).
    3. Evidence: ids that do not belong to a successful tool call of this session are dropped.
       A "retrieved" finding left with no valid evidence becomes an "interpretation" (and is noted).
    4. Mass wording: "measured" for a mass whose provenance is an estimate (or unknown) gets
       the correct wording from the data added (planets_by_call = planet rows per call id).
    5. Spectral types: a "retrieved" finding naming a spectral type with no retrieved st_spectype
       becomes an "interpretation"; in the summary and comparison notes the sentence is
       labelled "Interpretation:".
    """
    report = report.model_copy(deep=True)
    notes: list[str] = []
    allowed = {_normalise_url(url) for url in allowed_urls}

    def clean(text: str) -> str:
        return _remove_unknown_urls(plain_text(text), allowed, notes)

    planets_by_call = planets_by_call or {}
    all_planets = [p for rows in planets_by_call.values() for p in rows]

    report.title = clean(report.title)
    report.summary = clean(report.summary)
    report.summary = _fix_mass_wording(report.summary, all_planets, notes, "Summary")
    report.summary = _label_unsupported_spectral(report.summary, all_planets, notes, "Summary")
    for field in ("comparison_notes", "missing_data", "limitations", "suggested_follow_ups"):
        setattr(report, field, [clean(item) for item in getattr(report, field) if item.strip()])
    report.comparison_notes = [
        _label_unsupported_spectral(
            _fix_mass_wording(item, all_planets, notes, "Comparison note"), all_planets, notes, "Comparison note"
        )
        for item in report.comparison_notes
    ]

    findings = []
    for number, finding in enumerate(report.findings, start=1):
        finding.statement = clean(finding.statement)
        if not finding.statement:
            continue
        ids = list(dict.fromkeys(e.strip() for e in finding.evidence if e.strip()))  # no repeats
        valid = [e for e in ids if e in valid_evidence_ids]
        unknown = [e for e in ids if e not in valid_evidence_ids]
        if unknown:
            notes.append(
                f"Finding {number}: evidence {', '.join(unknown)} removed "
                "(not a successful tool call in this session)."
            )
        finding.evidence = valid
        if finding.kind == "retrieved" and not valid:
            finding.kind = "interpretation"
            notes.append(
                f"Finding {number} was marked 'retrieved' but has no valid tool call as evidence, "
                "so it is shown as an interpretation instead."
            )
        evidence_planets = [p for call_id in valid for p in planets_by_call.get(call_id, [])]
        finding.statement = _fix_mass_wording(finding.statement, evidence_planets or all_planets, notes,
                                              f"Finding {number}")
        if (finding.kind == "retrieved" and _mentions_spectral_type(finding.statement)
                and not _spectral_type_supported(finding.statement, evidence_planets)):
            finding.kind = "interpretation"
            notes.append(
                f"Finding {number} states a spectral type, but no st_spectype was retrieved for it, "
                "so it is shown as an interpretation instead."
            )
        findings.append(finding)
    report.findings = findings

    return report, list(dict.fromkeys(notes))  # no repeated notes
