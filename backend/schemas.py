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
