import os
import sys
from pathlib import Path

os.environ.setdefault("ENGINE_TOKEN", "test-token-0123456789-abcdefghij")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
