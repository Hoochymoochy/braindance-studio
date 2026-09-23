"""Tests for time-based comment clustering (discovery path)."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from comment_entries import cluster_comment_entries


def _c(text: str, likes: int = 0, cid: str = "") -> dict:
    return {"text": text, "like_count": likes, "id": cid or text}


def test_nearby_comments_merge_into_one_cluster():
    comments = [
        _c("41:00 this drop!", likes=10, cid="1"),
        _c("41:20 insane energy", likes=5, cid="2"),
        _c("55:00 different moment", likes=8, cid="3"),
    ]
    clusters = cluster_comment_entries(
        comments,
        top_n=5,
        duration_sec=30,
        cluster_gap_sec=45,
    )
    assert len(clusters) == 2
    first = next(c for c in clusters if c["entry_timestamp"].endswith("41:00"))
    assert first["cluster_size"] == 2
    assert first["like_count"] == 15  # sum
    assert first["duration_sec"] <= 60
    # Window spans first ts → last ts + duration, capped
    assert first["entry_timestamp"] == "00:41:00"
    assert first["end_timestamp"] == "00:41:50"  # 41:20 + 30s
    assert len(first["comments"]) == 2


def test_cluster_window_capped_at_60s():
    comments = [
        _c("10:00 a", likes=1, cid="a"),
        _c("10:40 b", likes=1, cid="b"),  # within 45s of previous → same cluster
    ]
    clusters = cluster_comment_entries(
        comments,
        top_n=1,
        duration_sec=30,
        cluster_gap_sec=45,
        max_clip_sec=60,
    )
    assert len(clusters) == 1
    assert clusters[0]["duration_sec"] == 60
    assert clusters[0]["entry_timestamp"] == "00:10:00"
    assert clusters[0]["end_timestamp"] == "00:11:00"


def test_far_apart_comments_stay_separate():
    comments = [
        _c("01:00 fire", likes=3, cid="1"),
        _c("05:00 colder", likes=9, cid="2"),
    ]
    clusters = cluster_comment_entries(comments, top_n=5, cluster_gap_sec=45)
    assert len(clusters) == 2
    # Ranked by likes sum — second has more
    assert clusters[0]["entry_timestamp"] == "00:05:00"
    assert clusters[1]["entry_timestamp"] == "00:01:00"


def test_top_n_limits_discovery_previews():
    comments = [
        _c(f"{i*2}:00 moment", likes=100 - i, cid=str(i))
        for i in range(1, 8)
    ]
    clusters = cluster_comment_entries(comments, top_n=2, cluster_gap_sec=45)
    assert len(clusters) == 2
    assert clusters[0]["rank"] == 1
    assert clusters[1]["rank"] == 2


def test_tracklists_filtered_out_of_clusters():
    comments = [
        _c("TRACKLIST: 0:00 Song A 1:00 Song B 2:00 Song C", likes=999, cid="tl"),
        _c("12:30 this slapssss", likes=4, cid="ok"),
    ]
    clusters = cluster_comment_entries(comments, top_n=5)
    assert len(clusters) == 1
    assert "slapssss" in clusters[0]["text"]
