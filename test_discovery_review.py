"""Tests for discovery schedule buffer and review decline transitions."""

from __future__ import annotations

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import pytest

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from db import next_scheduled_at


def test_next_scheduled_at_without_supabase_is_now_plus_buffer():
    now = datetime(2026, 9, 23, 18, 0, 0, tzinfo=timezone.utc)
    with patch("db.get_supabase", return_value=None):
        iso = next_scheduled_at(buffer_hours=2, now=now)
    got = datetime.fromisoformat(iso)
    assert got == now + timedelta(hours=2)


def test_next_scheduled_at_follows_furthest_scheduled_clip():
    now = datetime(2026, 9, 23, 18, 0, 0, tzinfo=timezone.utc)
    future = now + timedelta(hours=5)

    class _Res:
        def __init__(self, data):
            self.data = data

    class _Q:
        def select(self, *_a, **_k):
            return self

        def order(self, *_a, **_k):
            return self

        def limit(self, *_a, **_k):
            return self

        def execute(self):
            return _Res([
                {"scheduled_at": future.isoformat(), "updated_at": None, "posted": False},
                {"scheduled_at": None, "updated_at": (now - timedelta(hours=1)).isoformat(), "posted": True},
            ])

    class _SB:
        def table(self, name):
            assert name == "clips"
            return _Q()

    with patch("db.get_supabase", return_value=_SB()):
        iso = next_scheduled_at(buffer_hours=2, now=now)
    got = datetime.fromisoformat(iso)
    assert got == future + timedelta(hours=2)


def test_decline_clip_bad_rejects():
    from discovery_review import decline_candidate

    cand = {
        "id": str(uuid4()),
        "status": "awaiting_review",
        "caption": "old",
        "title": "Set",
        "source_comments": [{"text": "41:00 fire"}],
        "start_time": "00:41:00",
    }
    updated = {**cand, "status": "rejected_clip", "decline_reason": "clip_bad"}

    with patch("discovery_review.get_discovery_candidate", return_value=cand), patch(
        "discovery_review.update_discovery_candidate", return_value=updated
    ) as upd:
        out = decline_candidate(cand["id"], "clip_bad")

    assert out["status"] == "rejected_clip"
    upd.assert_called_once()
    kwargs = upd.call_args.kwargs
    assert kwargs["status"] == "rejected_clip"
    assert kwargs["decline_reason"] == "clip_bad"


def test_decline_caption_bad_regenerates_and_stays_in_review():
    from discovery_review import decline_candidate

    cand = {
        "id": str(uuid4()),
        "status": "awaiting_review",
        "caption": "old caption",
        "title": "Fred Again Boiler Room",
        "source_comments": [{"text": "41:00 this drop"}, {"text": "41:15 insane"}],
        "start_time": "00:41:00",
    }
    updated = {
        **cand,
        "status": "awaiting_review",
        "caption": "fresh caption",
        "decline_reason": "caption_bad",
    }

    with patch("discovery_review.get_discovery_candidate", return_value=cand), patch(
        "discovery_review.regenerate_caption", return_value="fresh caption"
    ), patch(
        "discovery_review.update_discovery_candidate", return_value=updated
    ) as upd:
        out = decline_candidate(cand["id"], "caption_bad")

    assert out["status"] == "awaiting_review"
    assert out["caption"] == "fresh caption"
    assert upd.call_args.kwargs["caption"] == "fresh caption"


def test_decline_rejects_invalid_reason():
    from discovery_review import decline_candidate

    cand = {"id": "x", "status": "awaiting_review"}
    with patch("discovery_review.get_discovery_candidate", return_value=cand):
        with pytest.raises(ValueError):
            decline_candidate("x", "nope")


def test_decline_rejects_wrong_status():
    from discovery_review import decline_candidate

    cand = {"id": "x", "status": "queued"}
    with patch("discovery_review.get_discovery_candidate", return_value=cand):
        with pytest.raises(ValueError):
            decline_candidate("x", "clip_bad")
