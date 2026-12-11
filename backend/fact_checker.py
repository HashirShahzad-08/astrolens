"""Report Fact-Checker (Extra feature 1) - plain Python, deterministic, NO Gemini.

After Gemini writes a report, this file checks every NUMBER in it against the real
tool results (retrieved_data). It never changes the report; it only returns results.

How one number is checked, step by step:
  1. Find the numbers in the summary, each finding and each comparison note.
     Skipped: call ids (call_1), list numbering ("1. "), numbers inside object names
     (TRAPPIST-1 e), ordinals (1st), years that match no retrieved discovery year,
     and Earth's own reference value ("closest to 1 Earth radius").
  2. Work out WHO the number is about (the planet/object named just before it in the
     same sentence, or the one right after its unit: "20.35 days for Kepler-1417 b") and
     WHAT it is (radius, mass, period... from the unit after it, e.g. "Earth radii", or a
     word before it, e.g. "period of"; "top 10" / "sample of 10" make it a count; a signed
     number right after a value, "0.996 Earth radii +0.05 / -0.05", is its uncertainty).
  3. VERIFIED  = it equals a retrieved value for that object and quantity, within the
                 precision it is written at (0.92 means anything from 0.915 to 0.925),
                 or a ratio/difference/count the tools computed themselves (a count can
                 also be how many planets a search returned or asked for), or a value
                 the sentence says is shared ("identical", "same", "all"...) that 2 or more
                 retrieved planets really have.
     DERIVED   = it equals a ratio or difference of two retrieved values of the same
                 quantity (we show which two values).
     UNVERIFIED = anything else. If it matches a different planet or quantity, the note
                 says what it matched instead. Earth's own values ("Earth's orbital period
                 of 365.25 days") stay unverified: they are never in the retrieved data.

retrieved_data looks like: {"call_1": {"tool": ..., "arguments": ..., "result": {...}, "source": {...}}}
"""

import re

# ----------------------------------------------------------------------
# 1. What each retrieved field measures ("quantity")
# ----------------------------------------------------------------------
# Only fields listed here are treated as facts. Tool arguments are not, except a search's "limit"
# (how many planets it asked for), which collect_facts adds as a count.
FIELD_QUANTITY = {
    # NASA Exoplanet Archive columns
    "pl_rade": "radius", "st_rad": "radius",
    "pl_bmasse": "mass",
    "pl_orbper": "period",
    "pl_eqt": "temperature", "st_teff": "temperature",
    "pl_insol": "insolation",
    "sy_dist": "distance",
    "disc_year": "year",
    "ra": "position", "dec": "position", "ra_deg": "position", "dec_deg": "position",
    "pl_radeerr1": "radius uncertainty", "pl_radeerr2": "radius uncertainty",
    "pl_bmasseerr1": "mass uncertainty", "pl_bmasseerr2": "mass uncertainty",
    # numbers that compare_exoplanets / search_exoplanets computed themselves
    "radius_ratio_vs_smallest": "ratio", "period_ratio_vs_shortest": "ratio",
    "distance_from_1_earth_radius": "radius",  # a difference, in Earth radii
    "rank_by_earth_radius_closeness": "rank",
    "smallest_radius": "radius", "shortest_period": "period",
    "total_matches": "count", "count": "count", "distance_count": "count", "total_hits": "count",
    "limit (search argument)": "count",  # how many planets a search asked for (added in collect_facts)
    # SIMBAD (inside its "distances" and "magnitudes" lists)
    "distances.value": "distance",
    "distances.plus_error": "distance uncertainty", "distances.minus_error": "distance uncertainty",
    "magnitudes.magnitude": "magnitude", "magnitudes.error": "magnitude uncertainty",
}

# Which side of an uncertainty a field is: "+" upper, "-" lower.
UNCERTAINTY_SIDE = {
    "pl_radeerr1": "+", "pl_radeerr2": "-", "pl_bmasseerr1": "+", "pl_bmasseerr2": "-",
    "distances.plus_error": "+", "distances.minus_error": "-",
}

# Quantities whose values can be divided or subtracted to make "derived" numbers.
BASE_QUANTITIES = {"radius", "mass", "period", "temperature", "insolation", "distance"}

# Fields for a quantity when the words around the number say "star" or "equilibrium".
STAR_FIELDS = {"radius": {"st_rad"}, "temperature": {"st_teff"}}
PLANET_FIELDS = {"radius": {"pl_rade", "distance_from_1_earth_radius", "smallest_radius"},
                 "temperature": {"pl_eqt"}}

# ----------------------------------------------------------------------
# 2. Words in the report that tell us the quantity
# ----------------------------------------------------------------------
# Units right AFTER the number (checked first, in this order).
UNITS_AFTER = [
    (r"solar[- ]radi", "radius"),
    (r"earth[- ]?radi|r⊕", "radius"),
    (r"earth[- ]?mass|m⊕", "mass"),
    (r"(?:times )?(?:earth'?s? )?(?:insolation|flux)|s⊕", "insolation"),
    (r"times\b|x\b|×|-?fold\b", "ratio"),
    (r"%|percent\b|per cent\b", "percent"),
    (r"days?\b", "period"),
    (r"hours?\b|years?\b(?! old)", "other unit"),  # the archive gives periods in days
    (r"k\b|kelvin\b", "temperature"),
    (r"parsecs?\b|pc\b", "distance"),
    (r"light[- ]?years?\b|ly\b", "light-years"),  # the archive gives parsecs: no match
    (r"degrees?\b|°", "position"),
    (r"mag(?:nitudes?)?\b", "magnitude"),
    (r"(?:\w+ )?(?:planets?|exoplanets?|matches|results|candidates|distances|measurements)\b", "count"),
]

# Words BEFORE the number (the closest one wins).
WORDS_BEFORE = [
    (r"insolation|irradiance|stellar flux", "insolation"),
    (r"temperature|hotter|cooler|warmer|colder", "temperature"),
    (r"radius|radii|size|larger|smaller|bigger", "radius"),
    (r"mass|masses|heavier|lighter|massive", "mass"),
    (r"period|orbits?|orbital", "period"),
    (r"distance|away|farther|further", "distance"),
    (r"ratio", "ratio"),
    (r"discovered|discovery", "year"),
    (r"magnitude", "magnitude"),
    (r"right ascension|declination|\bra\b|\bdec\b", "position"),
    (r"rank(?:ed|s)?|position", "rank"),
]
UNCERTAINTY_WORDS = r"uncertaint|error|±|\+/-|plus or minus"
# Words just BEFORE a number that make it a count of results: "top 10", "sample of 10", "out of 214".
COUNT_BEFORE = r"\b(?:top|first|sample of|out of|total of|set of|list of)\s*$"
# Words in a sentence saying several planets have the SAME value: "share an identical mass of 0.972".
SHARED_WORDS = r"\b(?:identical|same|share[sd]?|sharing|all|each|both)\b"
# Earth itself named next to a number ("Earth's orbital period of 365.25 days"),
# but not Earth used as a unit ("1.0 Earth radii", "Earth-sized").
EARTH_WORD = r"\bearth\b(?![- ]?(?:radi|mass|siz|like))"
# Words that join a unit to the planet it belongs to: "20.35 days FOR Kepler-1417 b".
UNIT_LINK = r"\s+(?:for|of|at|on)\s+(?:the\s+)?(?:planet\s+)?"
COMPARISON_WORDS = (r"larger|smaller|bigger|more|less|longer|shorter|higher|lower|hotter|cooler|"
                    r"warmer|colder|heavier|lighter|difference|differ|apart|than|closer|farther|further")

# A number: optional sign, then digits (1,234 allowed), then optional decimals.
# The look-behind skips numbers glued to letters, '_' or '-' (call_1, K2-18, TOI-700).
NUMBER = re.compile(r"(?<![\w.\-−+])(?P<sign>[+\-−±]\s?)?(?P<num>\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(?![\w.]*\d)(?![A-Za-z]{2,}(?<!st|nd|rd|th))")
LIST_NUMBER = re.compile(r"(?:^|\n)\s*\(?\d+[.)]\s")
YEAR_RANGE = (1800, 2100)


# ----------------------------------------------------------------------
# 3. Collect the facts from retrieved_data
# ----------------------------------------------------------------------
def collect_facts(retrieved_data: dict) -> list[dict]:
    """Every number in the tool results that we know the meaning of.

    One fact = {call_id, object, field, value, quantity}. "object" is the planet
    (pl_name) or SIMBAD object name, or None for numbers about the whole result
    (total_matches, count).
    """
    facts = []
    for call_id, record in (retrieved_data or {}).items():
        result = (record or {}).get("result")
        if not isinstance(result, dict):
            continue
        top_object = result.get("name") if result.get("found") and isinstance(result.get("name"), str) else None
        _walk(result, call_id, top_object, "", facts)
        # A search's "limit" (how many planets it asked for) is a count too: "the top 10 search sample".
        limit = ((record or {}).get("arguments") or {}).get("limit")
        if str((record or {}).get("tool", "")).startswith("search") and isinstance(limit, int) \
                and not isinstance(limit, bool):
            facts.append({"call_id": call_id, "object": None, "field": "limit (search argument)",
                          "value": float(limit), "quantity": "count", "host": None})
    return facts


def _walk(node, call_id, obj, list_name, facts):
    if isinstance(node, dict):
        if isinstance(node.get("pl_name"), str):  # a planet row: its numbers belong to this planet
            obj = node["pl_name"]
        for key, value in node.items():
            if key in ("source", "arguments", "units"):
                continue
            if isinstance(value, bool) or value is None:
                continue
            if isinstance(value, (int, float)):
                field = f"{list_name}.{key}" if f"{list_name}.{key}" in FIELD_QUANTITY else key
                if field in FIELD_QUANTITY:
                    facts.append({"call_id": call_id, "object": None if FIELD_QUANTITY[field] == "count" else obj,
                                  "field": field, "value": float(value), "quantity": FIELD_QUANTITY[field],
                                  "host": node.get("hostname")})
            elif isinstance(value, list):
                if key == "planets":  # "3 planets" can be checked against how many were returned
                    facts.append({"call_id": call_id, "object": None, "field": "number of planets returned",
                                  "value": float(len(value)), "quantity": "count", "host": None})
                if key in ("ties", "radii"):  # repeats of values already collected
                    continue
                for item in value:
                    _walk(item, call_id, obj, key, facts)
            elif isinstance(value, dict):
                _walk(value, call_id, obj, list_name, facts)


def object_names(retrieved_data: dict, facts: list[dict]) -> dict[str, set]:
    """Names that may appear in the report -> the objects they stand for.

    Planet names, host star names (stand for all their planets) and SIMBAD names.
    """
    names: dict[str, set] = {}
    for fact in facts:
        if fact["object"]:
            names.setdefault(fact["object"], set()).add(fact["object"])
            if fact.get("host"):
                names.setdefault(fact["host"], set()).add(fact["object"])
    for record in (retrieved_data or {}).values():
        result = (record or {}).get("result")
        if isinstance(result, dict) and result.get("found") and isinstance(result.get("name"), str):
            for alias in (result.get("query_name"), result.get("name")):
                if isinstance(alias, str) and alias.strip():
                    names.setdefault(alias, set()).add(result["name"])
    return names


# ----------------------------------------------------------------------
# 4. Find the numbers and their context in one piece of report text
# ----------------------------------------------------------------------
def _name_pattern(name: str) -> re.Pattern:
    """'TRAPPIST-1 e' matches 'TRAPPIST-1 e' or 'TRAPPIST-1e'; 'M 31' matches 'M31'."""
    parts = [re.escape(part) for part in name.split()]
    return re.compile(r"(?<![\w-])" + r"\s*".join(parts) + r"(?![\w-])", re.IGNORECASE)


def find_mentions(text: str, names: dict[str, set]) -> tuple[str, list[dict]]:
    """Find object names in the text. Returns the text with names blanked out (so the
    '1' in 'TRAPPIST-1' is not read as a number) and the list of mentions."""
    mentions, masked = [], text
    for name in sorted(names, key=len, reverse=True):  # longest first: 'TRAPPIST-1 e' before 'TRAPPIST-1'
        for match in _name_pattern(name).finditer(masked):
            mentions.append({"start": match.start(), "end": match.end(), "objects": names[name], "name": name})
            masked = masked[:match.start()] + "#" * (match.end() - match.start()) + masked[match.end():]
    mentions.sort(key=lambda m: m["start"])
    return masked, mentions


def _tolerance(written: str) -> float:
    """Half a unit of the last written digit: '0.92' -> 0.005, '6' -> 0.5."""
    decimals = len(written.split(".")[1]) if "." in written else 0
    return 0.5 * 10 ** -decimals + 1e-9


def _quantity_after(after: str):
    after = after.lstrip().lower()
    for pattern, quantity in UNITS_AFTER:
        if re.match(pattern, after):
            return quantity
    return None


def _unit_words(text: str):
    """If text starts with a unit ("Earth radii", "days", "K"), return (its quantity, the text after it)."""
    stripped = text.lstrip().lower()
    for pattern, quantity in UNITS_AFTER:
        match = re.match(rf"(?:{pattern})[\w⊕']*", stripped)
        if match:
            return quantity, stripped[match.end():]
    return None, text.lower()


# Units that measure one planet (not "times", "%" or a count of planets).
def _is_planet_unit(quantity) -> bool:
    return quantity is not None and quantity not in ("ratio", "percent", "count")


def _quantity_before(window: str):
    """The quantity word closest to the number in the text just before it."""
    best, best_position = None, -1
    lowered = window.lower()
    for pattern, quantity in WORDS_BEFORE:
        for match in re.finditer(pattern, lowered):
            if match.start() > best_position:
                best, best_position = quantity, match.start()
    return best


def _right_after_value(masked: str, last, start: int) -> bool:
    """True if only a unit (or nothing) stands between the previous number and this one:
    the "+0.05" in "0.996 Earth radii +0.05" is that value's uncertainty."""
    if not last:
        return False
    between = masked[last["end"]:start]
    if between.strip() in ("", "("):
        return True
    unit, rest = _unit_words(between)
    return _is_planet_unit(unit) and rest.strip() in ("", "(")


def extract_numbers(text: str, names: dict[str, set]) -> tuple[list[dict], list[dict]]:
    """All numbers in one piece of text, with who/what they are about.

    Returns (numbers to check, ignored numbers with the reason).
    """
    masked, mentions = find_mentions(text, names)
    list_starts = {m.end() - 1 for m in LIST_NUMBER.finditer(masked)}
    # Sentence boundaries: after . ! ? ; followed by a space and a capital letter (or a blanked-out
    # name, "#"), or a new line.
    cuts = [0] + [m.end() for m in re.finditer(r"(?<=[.!?;])\s+(?=[A-Z#(\"'])|\n", masked)] + [len(masked)]
    sentences = list(zip(cuts, cuts[1:]))
    numbers, ignored = [], []
    previous = {}  # per sentence: the last number's quantity and end, so "0.92 and 0.79 Earth radii" works
    carried_objects: set = set()  # objects named in the last sentence that named any

    for match in NUMBER.finditer(masked):
        written, sign = match.group("num"), (match.group("sign") or "").strip().replace("−", "-")
        start, end = match.start(), match.end()
        sentence_start, sentence_end = next(((s, e) for s, e in sentences if s <= start < e), (0, len(masked)))
        after = masked[end:end + 40]
        if re.match(r"(st|nd|rd|th)\b", after):
            ignored.append({"text": text[start:end], "reason": "ordinal (1st, 2nd...), not a measurement"})
            continue
        if any(start <= s <= end + 1 for s in list_starts) and re.match(r"[.)]\s", after):
            ignored.append({"text": text[start:end], "reason": "list numbering"})
            continue
        value = float(written.replace(",", ""))
        if sign == "-":
            value = -value

        # Who: the object(s) named before the number in this sentence, with no other
        # number in between ("TRAPPIST-1 e and TRAPPIST-1 d have radii of 0.92 and 0.79"
        # gives 0.92 both names; the closest one, TRAPPIST-1 d, is listed first).
        in_sentence = [m for m in mentions if sentence_start <= m["start"] < sentence_end]
        before = [m for m in in_sentence if m["end"] <= start]
        owners: list[str] = []
        for mention in reversed(before):
            between = masked[mention["end"]:start]
            if mention is before[-1] or not NUMBER.search(between):
                owners += [o for o in sorted(mention["objects"]) if o not in owners]
        # "TF-1 e is larger than TF-1 d and was discovered in 2017": the name after "than"
        # is only what it is compared with, so the sentence's subject (first name) counts too.
        if before and re.search(r"\b(than|to|with|vs\.?|versus)\s*$", masked[sentence_start:before[-1]["start"]].lower()):
            owners += [o for o in sorted(before[0]["objects"]) if o not in owners]
        if not owners:  # "With 0.92 Earth radii, TRAPPIST-1 e ...": the first name after it
            later = [m for m in in_sentence if m["start"] >= end]
            if later:
                owners = sorted(later[0]["objects"])
        if not owners and carried_objects:  # "It has ..." refers to the planet in the last sentence
            owners = sorted(carried_objects)
        # "...from 0.58 days for K2-229 b to 20.35 days for Kepler-1417 b": a number followed by its
        # unit and then "for/of/at/on <planet>" belongs to THAT planet, not to one named earlier.
        later = [m for m in in_sentence if m["start"] >= end]
        if later:
            unit, rest = _unit_words(masked[end:later[0]["start"]])
            if _is_planet_unit(unit) and re.fullmatch(UNIT_LINK, rest):
                owners = sorted(later[0]["objects"])
        if in_sentence:
            carried_objects = set().union(*(m["objects"] for m in in_sentence))
        sentence_objects = set().union(*(m["objects"] for m in in_sentence)) if in_sentence else set()

        # What: unit after the number, else a word before it, else the previous number's quantity.
        last = previous.get(sentence_start)
        window_start = last["end"] if last else sentence_start
        window = masked[window_start:start]
        quantity = _quantity_after(after) or _quantity_before(window)
        if quantity is None and last and not re.search(r"[A-Za-z]{4,}", window.replace("and", "")):
            quantity = last["quantity"]  # "0.92 and 0.79 Earth radii"
        if quantity is None and last and last["quantity"] and window.strip() in ("", "(", "/", ",", "and"):
            quantity = last["quantity"]

        context_before = masked[max(sentence_start, start - 30):start].rstrip()
        # A count of results: "the top 10 search sample", "a sample of 10", "out of 214 matching".
        if not sign and _quantity_after(after) is None and re.search(COUNT_BEFORE, context_before.lower() + " "):
            quantity = "count"

        # Uncertainty? "(+0.12 / -0.11)", "± 0.1", "with an uncertainty of 0.1", or a signed number
        # right after a value and its unit: "0.996 Earth radii +0.05 / -0.05".
        uncertainty_side = None
        if sign == "±" or re.search(UNCERTAINTY_WORDS + r"[^.]{0,15}$", context_before.lower()):
            uncertainty_side = "either"
        elif sign in ("+", "-") and (context_before.endswith(("(", "/", ",")) or _right_after_value(masked, last, start)):
            uncertainty_side = sign
        if uncertainty_side:
            base = (last or {}).get("quantity") if quantity in (None, "ratio", "count") else quantity
            quantity = f"{base} uncertainty" if base in BASE_QUANTITIES else "uncertainty"
            value = abs(value)

        # Years: only checked if they could be a retrieved discovery year.
        is_year_like = (sign == "" and "." not in written and "," not in written
                        and YEAR_RANGE[0] <= value <= YEAR_RANGE[1]
                        and quantity in (None, "year", "count", "rank"))
        if is_year_like:
            quantity = "year"

        # Earth's own reference value: "closest to 1 Earth radius", "than 1.0 Earth masses"
        if (value == 1 and re.match(r"\s*earth[- ]?(radi|mass)", after.lower())
                and re.search(r"(to|from|than|vs\.?|versus|of earth'?s?)\s*$", context_before.lower())):
            ignored.append({"text": text[start:end], "reason": "Earth's own reference value, not a measurement"})
            continue

        wording = masked[sentence_start:sentence_end].lower()
        near_before = masked[max(sentence_start, start - 40):start].lower()
        numbers.append({
            # "share an identical mass of 0.972": several planets may have this same value
            "shared_words": bool(re.search(SHARED_WORDS, wording)),
            # "Earth's orbital period of 365.25 days" / "365.25 days for Earth": Earth's own value
            "earth_context": bool(re.search(EARTH_WORD, near_before)
                                  or re.match(r"\s*\S*\s+(?:for|of)\s+(?:the\s+)?earth\b(?![- ]?(?:radi|mass))",
                                              after.lower())),
            "text": text[start:end], "start": start, "end": end, "written": written, "value": value, "quantity": quantity,
            "owners": owners, "sentence_objects": sorted(sentence_objects),
            "uncertainty_side": uncertainty_side,
            "compares": bool(re.search(COMPARISON_WORDS, wording)),
            "context_words": _quantity_before(masked[sentence_start:start]) or _quantity_after(after),
            "star_words": bool(re.search(r"\bstar|stellar|host|solar radi|effective", window.lower() + after.lower()[:15])),
            "planet_words": bool(re.search(r"equilibrium", window.lower())),
        })
        previous[sentence_start] = {"quantity": quantity if not uncertainty_side else (last or {}).get("quantity"),
                                    "end": end}
    return numbers, ignored


# ----------------------------------------------------------------------
# 5. Check one number against the facts
# ----------------------------------------------------------------------
def _fact_ref(fact: dict) -> dict:
    return {"call_id": fact["call_id"], "planet": fact["object"], "field": fact["field"],
            "retrieved_value": fact["value"]}


def _describe_fact(fact: dict) -> str:
    who = f"{fact['object']}'s " if fact["object"] else ""
    return f"{who}{fact['field']} = {_short(fact['value'])} ({fact['call_id']})"


def _verified_note(fact: dict) -> str:
    """Why a number is verified, in words."""
    if fact["quantity"] == "count":
        return f"Count of retrieved results: {fact['field']} = {_short(fact['value'])} ({fact['call_id']})."
    if fact["quantity"].endswith(" uncertainty") and fact["object"]:
        base = fact["quantity"].removesuffix(" uncertainty")
        return (f"Uncertainty of {fact['object']} {base}: "
                f"{fact['field']} = {_short(fact['value'])} ({fact['call_id']}).")
    return f"Matches {_describe_fact(fact)}."


def _short(value: float) -> str:
    return f"{value:.6g}"


def _fields_allowed(number: dict, quantity: str):
    """Narrow 'radius'/'temperature' to the star's or the planet's field when the words say so."""
    if number["star_words"] and quantity in STAR_FIELDS:
        return STAR_FIELDS[quantity]
    if number["planet_words"] and quantity in PLANET_FIELDS:
        return PLANET_FIELDS[quantity]
    return None  # any field of that quantity


def _same_quantity(fact: dict, number: dict) -> bool:
    quantity = number["quantity"]
    if quantity is None:
        return fact["quantity"] not in ("count", "rank", "year")
    if quantity.endswith("uncertainty"):
        if not fact["quantity"].endswith("uncertainty"):
            return False
        if quantity != "uncertainty" and fact["quantity"] != quantity:
            return False
        side = number["uncertainty_side"]
        return side == "either" or UNCERTAINTY_SIDE.get(fact["field"], side) == side
    if fact["quantity"] != quantity:
        return False
    allowed = _fields_allowed(number, quantity)
    return allowed is None or fact["field"] in allowed


def _close(number: dict, value: float) -> bool:
    target = abs(value) if number["quantity"] and number["quantity"].endswith("uncertainty") else value
    return abs(number["value"] - target) <= _tolerance(number["written"])


def _pick(matches: list[dict], evidence: list[str]) -> dict:
    """Prefer facts from the calls the finding cites, then the earliest call."""
    def order(fact):
        number = int(fact["call_id"].split("_")[-1]) if fact["call_id"].split("_")[-1].isdigit() else 0
        return (fact["call_id"] not in evidence, number)
    return sorted(matches, key=order)[0]


def _derived(number: dict, facts: list[dict]):
    """A ratio or difference of two retrieved values of the same field that equals this number."""
    quantity = number["quantity"]
    if quantity in ("ratio", "percent"):
        operation, field_quantity = "ratio", number["context_words"] if number["context_words"] in BASE_QUANTITIES else None
    elif quantity in BASE_QUANTITIES and number["compares"]:
        operation, field_quantity = "difference", quantity
    else:
        return None
    # Both values must belong to two objects named in THIS sentence ("X is 1.17 times larger
    # than Y"). Otherwise, with many planets, some pair would match by pure chance.
    in_sentence = set(number["sentence_objects"])
    if len(in_sentence) < 2:
        return None

    def named_pair(a, b):
        return {a, b} <= in_sentence
    by_field: dict[str, list[dict]] = {}
    for fact in facts:
        if fact["quantity"] in BASE_QUANTITIES and fact["object"] and fact["field"] in FIELD_QUANTITY \
                and not fact["field"].startswith(("smallest", "shortest", "distance_from")) \
                and (field_quantity is None or fact["quantity"] == field_quantity):
            if operation == "difference" and _fields_allowed(number, quantity) and \
                    fact["field"] not in _fields_allowed(number, quantity):
                continue
            by_field.setdefault(fact["field"], []).append(fact)
    for field, field_facts in by_field.items():
        for a in field_facts:
            for b in field_facts:
                if a["object"] == b["object"] or not named_pair(a["object"], b["object"]):
                    continue
                if operation == "ratio":
                    if not b["value"]:
                        continue
                    result = a["value"] / b["value"]
                    if quantity == "percent":
                        result = abs(result - 1) * 100
                    elif result < 1:
                        continue  # "1.5 times" is always the bigger over the smaller
                    symbol = "/"
                else:
                    result = a["value"] - b["value"]
                    if result < 0:
                        continue
                    symbol = "-"
                if abs(number["value"] - result) <= _tolerance(number["written"]):
                    return {
                        "call_id": a["call_id"] if a["call_id"] == b["call_id"] else f"{a['call_id']}, {b['call_id']}",
                        "planet": f"{a['object']} {symbol} {b['object']}",
                        "field": field, "retrieved_value": result, "operation": operation,
                        "from": [_fact_ref(a), _fact_ref(b)],
                        "formula": f"{_short(a['value'])} {symbol} {_short(b['value'])}"
                                   + (" (as a percentage difference)" if quantity == "percent" else ""),
                    }
    return None


def check_number(number: dict, facts: list[dict], evidence: list[str]) -> dict:
    """VERIFIED, DERIVED or UNVERIFIED for one number, with what it matched."""
    # start/end: where the number is in the section's text (text[start:end] == text), so the page
    # can mark exactly these characters without changing the report.
    out = {"text": number["text"], "start": number["start"], "end": number["end"],
           "value": number["value"], "quantity": number["quantity"],
           "status": "unverified", "matched": None, "note": ""}
    owners = set(number["owners"])

    # Light-years / hours: the archive never uses these units, so nothing can match.
    if number["quantity"] in ("light-years", "other unit"):
        out["note"] = "Written in a unit the retrieved data does not use (it uses parsecs and days), so it cannot be checked."
        return out

    def for_owner(fact):
        return fact["object"] is None or not owners or fact["object"] in owners

    same = [f for f in facts if _same_quantity(f, number) and _close(number, f["value"])]
    good = [f for f in same if for_owner(f)]
    if good and (owners or number["quantity"]):
        fact = _pick(good, evidence)
        out.update(status="verified", matched=_fact_ref(fact), note=_verified_note(fact))
        if not owners and fact["object"]:
            out["note"] += " (No object was named nearby, so it was matched by quantity only.)"
        if number["quantity"] is None:
            out["note"] += " (No quantity word nearby, so it was matched for the named object only.)"
        if evidence and fact["call_id"] not in evidence:
            out["note"] += f" Found in {fact['call_id']}, which this finding does not cite."
        return out

    # "Seven planets share an identical mass of 0.972 Earth masses": the sentence says the value is
    # shared, and 2 or more retrieved planets really have exactly this value for this quantity.
    if number["shared_words"] and number["quantity"] in BASE_QUANTITIES:
        sharing = [f for f in same if f["object"]]
        planets = sorted({f["object"] for f in sharing})
        if len(planets) >= 2:
            fact = _pick(sharing, evidence)
            out.update(status="verified", matched={**_fact_ref(fact), "shared_by": planets},
                       note=f"Value shared by {len(planets)} retrieved planets ({', '.join(planets)}): "
                            f"{fact['field']} = {_short(fact['value'])} ({fact['call_id']}).")
            return out

    derived = _derived(number, facts)
    if derived:
        out.update(status="derived", matched=derived,
                   note=f"Derived from retrieved values: {derived['formula']} "
                        f"({derived['field']} of {derived['from'][0]['planet']} and {derived['from'][1]['planet']}).")
        return out

    # Not verified. Did it match something else (another planet, another quantity)?
    elsewhere = [f for f in facts if _close(number, f["value"]) and f["quantity"] not in ("count", "rank")]
    if number["earth_context"] and number["quantity"] != "count":
        # Still UNVERIFIED: Earth's own values are never in the retrieved data. Only the reason differs.
        out["note"] = "Earth reference value, not from the retrieved data."
    elif number["quantity"] == "count":
        out["note"] = ("No retrieved count (planets returned, search limit or total matches) "
                       "equals this number.")
    elif good:  # matched, but neither the object nor the quantity was clear
        out["note"] = (f"Equals {_describe_fact(_pick(good, evidence))}, but no object or quantity is named "
                       "nearby, so it cannot be tied to that value.")
    elif elsewhere:
        fact = _pick(elsewhere, evidence)
        expected = f"{', '.join(sorted(owners)) or 'the object'} {number['quantity'] or 'value'}"
        out["note"] = f"Not a retrieved {expected}. It matches {_describe_fact(fact)} instead."
    else:
        out["note"] = "Not found in the retrieved data."
    return out


# ----------------------------------------------------------------------
# 6. Check a whole report
# ----------------------------------------------------------------------
def fact_check_report(report: dict, retrieved_data: dict) -> dict:
    """Check every number in a finished AgentReport (as a dict). Never changes the report."""
    facts = collect_facts(retrieved_data)
    names = object_names(retrieved_data, facts)
    disc_years = {f["value"] for f in facts if f["quantity"] == "year"}

    sections = [("summary", report.get("summary") or "", [])]
    for i, finding in enumerate(report.get("findings") or [], start=1):
        sections.append((f"finding {i}", finding.get("statement") or "", list(finding.get("evidence") or [])))
    for i, note in enumerate(report.get("comparison_notes") or [], start=1):
        sections.append((f"comparison note {i}", note or "", []))

    totals = {"checked": 0, "verified": 0, "derived": 0, "unverified": 0, "ignored": 0}
    results = []
    for name, text, evidence in sections:
        numbers, ignored = extract_numbers(text, names)
        checked = []
        for number in numbers:
            if number["quantity"] == "year" and number["value"] not in disc_years:
                ignored.append({"text": number["text"], "reason": "looks like a year, and matches no retrieved discovery year"})
                continue
            result = check_number(number, facts, evidence)
            checked.append(result)
            totals["checked"] += 1
            totals[result["status"]] += 1
        totals["ignored"] += len(ignored)
        results.append({"section": name, "numbers": checked, "ignored": ignored})

    return {
        "ok": True,
        "summary": totals,
        "sections": results,
        "method": "Each number in the report was compared, in Python, with the retrieved tool results "
                  "for the same object and quantity, within the precision it is written at. No AI was used.",
    }


def safe_fact_check(report: dict | None, retrieved_data: dict) -> tuple[dict | None, str | None]:
    """Run the fact-check, but never let a bug in it break the answer.

    Returns (fact_check, note). On failure fact_check says ok=False and note explains it.
    """
    if not report:
        return None, None
    try:
        return fact_check_report(report, retrieved_data), None
    except Exception as error:  # a bug here must not hide the report
        note = f"The fact-check could not run ({type(error).__name__}); the report is shown without it."
        return {"ok": False, "error": type(error).__name__, "note": note, "summary": None, "sections": []}, note
