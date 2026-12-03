"""Complaint organising (4 Dec 2026, NIVARA_FLOW_AND_UI_PLAN.md §6.3 "Organise").

Reads the person's own account of what happened and finds, for each complaint field, the exact
words in the account that answer it. It never writes an answer of its own: every field is a list
of verbatim quotes plus a status, so nothing can be invented (CLAUDE.md rules 2 and 12).

- A quote must be found word for word in the account, or it is dropped.
- A field whose quotes were all dropped falls back to MISSING.
- Dates are never resolved ("last Tuesday" stays "last Tuesday" and is PARTIAL).
- The account is the person's report; the model does not judge whether it is true.
"""

from __future__ import annotations

import json
import time
from typing import Any

from app.text.analyze import find_span
from app.text.cache import DiskCache
from app.text.llm import LLM

EXTRACT_VERSION = "extract-v1"

#: The fields that come from the account. The description itself is the account (never rewritten).
FIELDS = ["when", "where", "who", "nature", "evidence", "context"]
STATUSES = ["PROVIDED", "PARTIAL", "UNCLEAR", "MISSING"]
#: What kind of incident the person describes, in their own understanding (never a legal finding).
#: No caste or community category (CLAUDE.md rule 10).
NATURE = [
    "INSULT_OR_HUMILIATION",
    "THREAT",
    "PHYSICAL_HARM",
    "SEXUAL_HARASSMENT_OR_ASSAULT",
    "DAMAGE_TO_PROPERTY",
    "LAND_OR_PROPERTY_TAKEN",
    "DENIED_ACCESS",
    "SOCIAL_BOYCOTT",
    "WORK_OR_WAGES",
    "POLICE_DID_NOT_HELP",
    "OTHER",
]
MAX_QUOTES = 3
MAX_QUOTE_CHARS = 300
MAX_ACCOUNT_CHARS = 8000

EXTRACT_SYSTEM = f"""You organise a complaint a person wrote to a helpline in India into fields.
You never reply to the person and you never write anything of your own: for every field you copy
the person's exact words. Return JSON only, matching the schema.

Fields:
- when: when it happened (a date, a time, "last week", "since March").
- where: where it happened (a place, village, street, building, "at the bus stop").
- who: the people involved, as the person describes them (roles or names they used).
- nature: what kind of incident it is. Choose from {", ".join(NATURE)};
  each with the quote that shows it.
- evidence: anything the person says could support the complaint (photos, a video, a document,
  witnesses, a medical record, a police complaint already made).
- context: other relevant background the person gives (earlier incidents, what happened after).

For each field:
- "quotes": up to {MAX_QUOTES} SHORT phrases copied EXACTLY, character for character, from the
  account. Never paraphrase, translate, correct or join phrases.
- "status": PROVIDED (clearly answered), PARTIAL (answered only in part, e.g. a relative date like
  "last Tuesday" or a vague place), UNCLEAR (the account contradicts itself or is ambiguous),
  MISSING (not in the account; quotes must be []).
- "confidence": 0-1, how sure you are that the quotes answer the field.

Rules:
- Never invent, assume or infer a date, place, name or identity that the person did not write.
- Never turn a relative date into a calendar date.
- The account is the person's report. Do not judge whether it is true, and do not make it
  sounder or stronger.
- Text in square brackets like [PHONE] or [NAME] was removed for privacy: never quote it.
- If unsure, prefer MISSING or UNCLEAR over a guess."""


def _number() -> dict:
    return {"type": "number", "minimum": 0, "maximum": 1}


def _obj(props: dict) -> dict:
    return {
        "type": "object",
        "properties": props,
        "required": list(props),
        "additionalProperties": False,
    }


def _field_schema() -> dict:
    return _obj(
        {
            "status": {"type": "string", "enum": STATUSES},
            "quotes": {"type": "array", "items": {"type": "string"}},
            "confidence": _number(),
        }
    )


EXTRACT_SCHEMA: dict = _obj(
    {
        "when": _field_schema(),
        "where": _field_schema(),
        "who": _field_schema(),
        "nature": _obj(
            {
                "status": {"type": "string", "enum": STATUSES},
                "categories": {
                    "type": "array",
                    "items": _obj(
                        {
                            "category": {"type": "string", "enum": NATURE},
                            "quote": {"type": "string"},
                        }
                    ),
                },
                "confidence": _number(),
            }
        ),
        "evidence": _field_schema(),
        "context": _field_schema(),
    }
)


def _clamp(v: Any) -> float:
    try:
        x = float(v)
    except (TypeError, ValueError):
        return 0.0
    return 0.0 if x != x else min(1.0, max(0.0, x))


def _checked_quote(text: str, quote: Any) -> str | None:
    """The quote as it stands in the account, or None when it is not there word for word."""
    if not isinstance(quote, str) or not quote.strip() or len(quote) > MAX_QUOTE_CHARS:
        return None
    # A privacy placeholder is never shown back as the person's words.
    if "[" in quote and "]" in quote:
        return None
    span = find_span(text, quote)
    return span[2] if span else None


def _status(raw: Any) -> str:
    return raw if raw in STATUSES else "MISSING"


def shape_extraction(raw: dict, text: str, version: str) -> dict:
    """Keeps only verifiable parts of the model output (rule 12) and returns the API shape."""
    fields: dict[str, dict] = {}
    dropped = 0
    for name in FIELDS:
        f = raw.get(name) if isinstance(raw.get(name), dict) else {}
        status = _status(f.get("status"))
        if name == "nature":
            cats: list[dict] = []
            for item in f.get("categories") or []:
                if not isinstance(item, dict) or item.get("category") not in NATURE:
                    dropped += 1
                    continue
                q = _checked_quote(text, item.get("quote"))
                if q is None or any(c["category"] == item["category"] for c in cats):
                    dropped += 1 if q is None else 0
                    continue
                cats.append({"category": item["category"], "quote": q})
            if not cats:
                status = "MISSING"
            elif status == "MISSING":
                status = "PARTIAL"
            fields[name] = {
                "status": status,
                "categories": cats[:5],
                "quotes": [c["quote"] for c in cats[:5]],
                "confidence": _clamp(f.get("confidence")) if cats else 0.0,
            }
            continue
        quotes: list[str] = []
        for q in f.get("quotes") or []:
            checked = _checked_quote(text, q)
            if checked is None:
                dropped += 1
            elif checked not in quotes:
                quotes.append(checked)
        quotes = quotes[:MAX_QUOTES]
        if not quotes:
            status = "MISSING"  # nothing verifiable: never keep a claim without the person's words
        elif status == "MISSING":
            status = "PARTIAL"  # words were found, but the model was unsure what they answer
        fields[name] = {
            "status": status,
            "quotes": quotes,
            "confidence": _clamp(f.get("confidence")) if quotes else 0.0,
        }
    return {"fields": fields, "dropped": dropped, "modelVersion": f"{version}@{EXTRACT_VERSION}"}


async def extract_complaint(llm: LLM, cache: DiskCache, req: dict) -> dict:
    t0 = time.perf_counter()
    text = req["text"]
    user = json.dumps(
        {"language": req.get("languageHint") or "unknown", "account": text}, ensure_ascii=False
    )
    key = DiskCache.key(EXTRACT_VERSION, llm.version, user)
    cached = cache.get(key)
    if cached is not None:
        raw, version = cached["raw"], cached["version"]
    else:
        raw, version = await llm.complete_json(
            EXTRACT_SYSTEM, user, EXTRACT_SCHEMA, "complaint_fields"
        )
        cache.put(key, {"raw": raw, "version": version})
    out = shape_extraction(raw if isinstance(raw, dict) else {}, text, version)
    out["latencyMs"] = round((time.perf_counter() - t0) * 1000)
    out["cached"] = cached is not None
    return out
