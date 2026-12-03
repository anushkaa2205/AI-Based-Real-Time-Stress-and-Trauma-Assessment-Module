"""Complaint organising endpoint (4 Dec 2026).

Recorded model answers; synthetic, non-graphic text only.
"""

from __future__ import annotations

import json

import pytest

from app.text.extract import EXTRACT_SCHEMA, FIELDS, NATURE, shape_extraction
from app.text.llm import LLMError
from tests.test_text import RecordedLLM, make_client, post  # noqa: F401  (fixture re-used)

ACCOUNT = (
    "Last Tuesday evening, near the village well in Rampur, two men from the next lane "
    "shouted insults at my father and said they would burn our crops if we went to the "
    "police. My neighbour Sunita saw it. I have a photo of the broken gate. "
    "Please call me on [PHONE]."
)

RAW = {
    "when": {"status": "PROVIDED", "quotes": ["Last Tuesday evening"], "confidence": 0.9},
    "where": {
        "status": "PROVIDED",
        "quotes": ["near the village well in Rampur"],
        "confidence": 0.85,
    },
    "who": {
        "status": "PROVIDED",
        "quotes": ["two men from the next lane", "my father", "an invented person"],
        "confidence": 0.8,
    },
    "nature": {
        "status": "PROVIDED",
        "categories": [
            {"category": "INSULT_OR_HUMILIATION", "quote": "shouted insults"},
            {"category": "THREAT", "quote": "said they would burn our crops"},
            {"category": "PHYSICAL_HARM", "quote": "beat him badly"},
            {"category": "NOT_A_CATEGORY", "quote": "shouted insults"},
        ],
        "confidence": 0.8,
    },
    "evidence": {
        "status": "MISSING",
        "quotes": ["I have a photo of the broken gate", "[PHONE]"],
        "confidence": 0.7,
    },
    "context": {"status": "PROVIDED", "quotes": ["they came back every night"], "confidence": 0.6},
}


class DictLLM(RecordedLLM):
    def __init__(self, raw=None, error=None):
        super().__init__(None, error)
        self.raw = raw if raw is not None else {}


def test_schema_covers_every_field_and_allows_nothing_else():
    assert EXTRACT_SCHEMA["required"] == FIELDS
    assert EXTRACT_SCHEMA["additionalProperties"] is False
    cats = EXTRACT_SCHEMA["properties"]["nature"]["properties"]["categories"]["items"]
    assert cats["properties"]["category"]["enum"] == NATURE
    # Rule 10: no caste or community category, ever.
    assert not any("CASTE" in c or "COMMUNITY" in c for c in NATURE)


def test_only_verbatim_quotes_survive_and_unsupported_fields_fall_back():
    out = shape_extraction(RAW, ACCOUNT, "recorded:test-model")
    f = out["fields"]
    # A relative date is kept as the person's words, with the status the model gave.
    assert f["when"] == {
        "status": "PROVIDED",
        "quotes": ["Last Tuesday evening"],
        "confidence": 0.9,
    }
    # An invented person is dropped (rule 12).
    assert f["who"]["quotes"] == ["two men from the next lane", "my father"]
    # Categories need a real quote and a known name; no duplicates.
    assert f["nature"]["categories"] == [
        {"category": "INSULT_OR_HUMILIATION", "quote": "shouted insults"},
        {"category": "THREAT", "quote": "said they would burn our crops"},
    ]
    # Words were found although the model said MISSING → PARTIAL.
    # The privacy placeholder is never quoted.
    assert f["evidence"] == {
        "status": "PARTIAL",
        "quotes": ["I have a photo of the broken gate"],
        "confidence": 0.7,
    }
    # Nothing verifiable left → MISSING with no quotes and no confidence.
    assert f["context"] == {"status": "MISSING", "quotes": [], "confidence": 0.0}
    assert out["dropped"] == 5
    for name in FIELDS:
        for q in f[name]["quotes"]:
            assert q in ACCOUNT


def test_garbage_model_output_becomes_all_missing():
    out = shape_extraction({"when": "yesterday", "nature": {"categories": "x"}}, ACCOUNT, "v")
    assert all(out["fields"][n]["status"] == "MISSING" for n in FIELDS)
    assert all(out["fields"][n]["quotes"] == [] for n in FIELDS)


def test_endpoint_returns_checked_fields(make_client):  # noqa: F811
    llm = DictLLM(RAW)
    client = make_client(llm)
    res = post(
        client, "/v1/extract/complaint", {"requestId": "r1", "text": ACCOUNT, "languageHint": "en"}
    )
    assert res.status_code == 200
    body = res.json()
    assert set(body["fields"]) == set(FIELDS)
    assert body["modelVersion"] == "recorded:test-model@extract-v1"
    assert llm.last_user == {"language": "en", "account": ACCOUNT}


@pytest.mark.parametrize(
    ("payload", "status"),
    [({"text": ""}, 400), ({"text": "x" * 8001}, 413), ({}, 400)],
)
def test_endpoint_validates_input(make_client, payload, status):  # noqa: F811
    client = make_client(DictLLM(RAW))
    assert post(client, "/v1/extract/complaint", payload).status_code == status


def test_endpoint_needs_a_signature(make_client):  # noqa: F811
    client = make_client(DictLLM(RAW))
    assert client.post("/v1/extract/complaint", json={"text": ACCOUNT}).status_code == 401


def test_model_unavailable_is_a_clean_503(make_client):  # noqa: F811
    client = make_client(DictLLM(error=LLMError("down")))
    res = post(client, "/v1/extract/complaint", {"text": ACCOUNT})
    assert res.status_code == 503
    assert res.json()["code"] == "MODEL_UNAVAILABLE"
    assert ACCOUNT not in json.dumps(res.json())
