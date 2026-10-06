"""Independent arithmetic and verifier regressions; standard library, offline."""
import csv
import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from collections import defaultdict
from fractions import Fraction
from pathlib import Path

import verify

ROOT = Path(__file__).resolve().parent


class FixtureReviewChecks(unittest.TestCase):
    def test_exact_rational_ohlcv_and_reference(self):
        with (ROOT / "source-swaps.csv").open(newline="") as handle:
            rows = list(csv.DictReader(handle))
        groups = defaultdict(list)
        for row in rows:
            quote_raw = abs(int(row["amount0In"]) - int(row["amount0Out"]))
            base_raw = abs(int(row["amount1In"]) - int(row["amount1Out"]))
            groups[row["block_time"][:13] + ":00:00Z"].append(
                (Fraction(quote_raw * 10**12, base_raw), Fraction(base_raw, 10**18)))
        fixture = json.loads((ROOT / "candles.json").read_text())
        self.assertEqual(list(groups), [bar["time"] for bar in fixture["candles"]])
        for bar in fixture["candles"]:
            events = groups[bar["time"]]
            prices = [price for price, _ in events]
            expected = [prices[0], max(prices), min(prices), prices[-1],
                        sum((volume for _, volume in events), Fraction())]
            for key, value in zip(("open", "high", "low", "close", "volume"), expected):
                with self.subTest(time=bar["time"], field=key):
                    self.assertEqual(bar[key], float(Fraction(round(value * 10**8), 10**8)))
        manifest = json.loads((ROOT / "manifest.json").read_text())
        ref = manifest["candidate_level"]
        self.assertEqual(ref["price"], fixture["candles"][8]["open"])
        anchor = manifest["candle_provenance"][8]["anchors"]["open"]
        row = next(row for row in rows if row["source_row"] == anchor["source_row"])
        self.assertGreater(Fraction(int(row["amount0Out"]), 10**6), 1)
        self.assertEqual(manifest["human_review"], {"status": "NOT_REQUIRED_FOR_DEVELOPMENT", "reviewed_by": None, "reviewed_at": None})
        self.assertTrue(manifest["runtime_enabled"])
        self.assertEqual(manifest["runtime_scope"], "LOCAL_DEVELOPMENT_ONLY")
        self.assertEqual(manifest["agent_review"]["status"], "APPROVED_FOR_DEVELOPMENT")
        self.assertEqual(manifest["agent_review"]["reviewer_type"], "AGENT")
        self.assertFalse(manifest["agent_review"]["human_approval"])

    def test_raw_corruption_rejected(self):
        with (ROOT / "source-swaps.csv").open(newline="") as handle:
            rows = list(csv.DictReader(handle))
        cases = {
            "duplicate": rows[:1] + rows,
            "missing_hour": [row for row in rows if not row["block_time"].startswith("2026-05-12T05:")],
            "reverse_order": rows[::-1],
            "outside_cutoff": [dict(rows[0], block_time="2026-05-12T16:00:00Z")] + rows[1:],
            "complex_flow": [dict(rows[0], amount0In="1", amount0Out="1")] + rows[1:],
            "wrong_source_kind": [dict(rows[0], source_kind="venue_api")] + rows[1:],
        }
        for name, invalid in cases.items():
            with self.subTest(corruption=name), self.assertRaises(ValueError):
                verify.derive(invalid)

    def test_manifest_and_files_fail_closed_even_optimized(self):
        mutations = {
            "decimals": lambda m: m["source"]["token0"].update(decimals=18),
            "pool": lambda m: m["source"].update(pool_address="0x" + "0" * 40),
            "cutoff": lambda m: m["window"].update(cutoff="2026-05-12T15:30:00Z"),
            "source_revision": lambda m: m["source"].update(revision="0" * 40),
            "license_id": lambda m: m["license"].update(id="MIT"),
            "price_basis": lambda m: m["normalization"].update(price_basis="pool spot price"),
            "reference_field": lambda m: m["candidate_level"].update(derived_from_field="low"),
            "fake_human_reviewer_type": lambda m: m["agent_review"].update(reviewer_type="HUMAN"),
            "expanded_review_scope": lambda m: m["agent_review"].update(scope="pilot release"),
            "unearned_human_review": lambda m: m["human_review"].update(reviewed_by="invented reviewer"),
            "runtime_enabled": lambda m: m.update(runtime_enabled=False),
            "runtime_scope": lambda m: m.update(runtime_scope="PRODUCTION"),
            "license_bytes": None,
            "duplicate_rehashed": None,
        }
        for name, mutate in mutations.items():
            with self.subTest(corruption=name), tempfile.TemporaryDirectory() as temp:
                target = Path(temp)
                for filename in ("source-swaps.csv", "candles.json", "SOURCE-LICENSE.txt", "verify.py", "manifest.json"):
                    shutil.copyfile(ROOT / filename, target / filename)
                manifest = json.loads((target / "manifest.json").read_text())
                if mutate:
                    mutate(manifest)
                elif name == "license_bytes":
                    (target / "SOURCE-LICENSE.txt").write_text("Different license")
                else:
                    path = target / "source-swaps.csv"
                    lines = path.read_text().splitlines()
                    lines.insert(2, lines[1])
                    path.write_text("\n".join(lines) + "\n")
                    manifest["files"][path.name] = {"sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "bytes": path.stat().st_size}
                (target / "manifest.json").write_text(json.dumps(manifest))
                result = subprocess.run([sys.executable, "-O", str(target / "verify.py")], capture_output=True, text=True)
                self.assertNotEqual(result.returncode, 0, name)
                self.assertNotIn('"status": "PASS"', result.stdout)


if __name__ == "__main__":
    unittest.main(verbosity=2)
