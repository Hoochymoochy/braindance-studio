"""
DEPRECATED: discovery GPU/Ollama pipeline now lives on the posting_clips backend.

Prefer:
  cd ../posting_clips
  python -m discovery.pipeline --once
  # or just run the FastAPI server (ENABLE_DISCOVERY_WORKER=true)

This shim forwards to posting_clips.discovery.pipeline for one release.
"""

from __future__ import annotations

import runpy
import sys
from pathlib import Path

POSTING = Path(__file__).resolve().parent.parent / "posting_clips"
if str(POSTING) not in sys.path:
    sys.path.insert(0, str(POSTING))

if __name__ == "__main__":
    print(
        "[deprecated] generate_clips/discovery_worker.py → use posting_clips "
        "`python -m discovery.pipeline` or the FastAPI discovery thread.",
        file=sys.stderr,
    )
    sys.argv[0] = str(POSTING / "discovery" / "pipeline.py")
    runpy.run_path(str(POSTING / "discovery" / "pipeline.py"), run_name="__main__")
