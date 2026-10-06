"""Offline fixture check. Python standard library; no API, credentials or app writes."""
import csv
import hashlib
import json
import math
from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_EVEN
from pathlib import Path

ROOT = Path(__file__).resolve().parent
START = "2026-05-12T00:00:00Z"
END = "2026-05-12T16:00:00Z"
Q = Decimal("0.00000001")


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def rounded(value):
    return float(value.quantize(Q, rounding=ROUND_HALF_EVEN))


def derive(rows):
    groups = defaultdict(list)
    seen = set()
    previous_order = None
    previous_time = None
    previous_source_row = -1
    for row in rows:
        time = row["block_time"]
        dt = datetime.strptime(time, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
        assert START <= time < END, "event outside fixed window"
        order = (int(row["block_number"]), int(row["log_index"]))
        identity = (row["tx_hash"], order[1])
        assert identity not in seen, "duplicate event"
        assert previous_order is None or order > previous_order, "event order"
        assert previous_time is None or dt >= previous_time, "time order"
        assert int(row["source_row"]) > previous_source_row, "source row order"
        assert row["source_kind"] == "on_chain_event", "unsupported source"
        assert len(row["tx_hash"]) == 66 and row["tx_hash"].startswith("0x")
        int(row["tx_hash"][2:], 16)
        flows = [int(row[name]) for name in ("amount0In", "amount0Out", "amount1In", "amount1Out")]
        assert all(value >= 0 for value in flows)
        u_in, u_out, w_in, w_out = flows
        assert ((u_in > 0 and w_out > 0 and u_out == w_in == 0)
                or (w_in > 0 and u_out > 0 and u_in == w_out == 0)), "complex/non-swap flow"
        usdc = Decimal(abs(u_in - u_out)) / Decimal(10**6)
        weth = Decimal(abs(w_in - w_out)) / Decimal(10**18)
        price = usdc / weth
        assert price.is_finite() and price > 0
        key = dt.replace(minute=0, second=0).strftime("%Y-%m-%dT%H:%M:%SZ")
        groups[key].append((price, weth, row))
        seen.add(identity)
        previous_order, previous_time = order, dt
        previous_source_row = int(row["source_row"])

    expected = [f"2026-05-12T{hour:02d}:00:00Z" for hour in range(16)]
    assert list(groups) == expected, "missing hour; never fill forward"
    candles = []
    provenance = []
    for time, swaps in groups.items():
        prices = [swap[0] for swap in swaps]
        high_index = prices.index(max(prices))
        low_index = prices.index(min(prices))
        candle_id = "weth-usdc-" + time.replace("-", "").replace(":", "")
        candle = {"candle_id": candle_id, "time": time,
                  "open": rounded(prices[0]), "high": rounded(max(prices)),
                  "low": rounded(min(prices)), "close": rounded(prices[-1]),
                  "volume": rounded(sum((swap[1] for swap in swaps), Decimal(0))),
                  "closed": True}
        assert candle["high"] >= max(candle["open"], candle["close"])
        assert candle["low"] <= min(candle["open"], candle["close"])
        assert all(math.isfinite(candle[field]) for field in ("open", "high", "low", "close", "volume"))
        candles.append(candle)
        anchors = {}
        for field, index in (("open", 0), ("high", high_index), ("low", low_index), ("close", len(swaps)-1)):
            row = swaps[index][2]
            anchors[field] = {name: row[name] for name in ("source_row", "block_time", "block_number", "log_index", "tx_hash")}
        provenance.append({"candle_id": candle_id, "swap_count": len(swaps), "anchors": anchors})
    return {"fixture_id": "weth-usdc-uniswap-v2-20260512-1h", "symbol": "WETH/USDC",
            "timeframe": "1h", "timezone": "UTC", "provider": "Chainticks",
            "exchange": "Uniswap V2 (Ethereum)", "data_status": "HISTORICAL",
            "candles": candles, "visible_range": {"from": candles[0]["time"], "to": candles[-1]["time"]},
            "visible_indicators": [], "user_annotations": []}, provenance


def main():
    manifest = json.loads((ROOT / "manifest.json").read_text())
    assert digest(ROOT / "source-swaps.csv") == manifest["files"]["source-swaps.csv"]["sha256"]
    assert digest(ROOT / "candles.json") == manifest["files"]["candles.json"]["sha256"]
    rows = list(csv.DictReader((ROOT / "source-swaps.csv").open()))
    fixture, provenance = derive(rows)
    assert fixture == json.loads((ROOT / "candles.json").read_text()), "OHLC/volume reproduction mismatch"
    assert provenance == manifest["candle_provenance"], "anchor reproduction mismatch"
    assert len(fixture["candles"]) == 16 <= 300 and len(rows) == 502
    candles = fixture["candles"]
    level = candles[7]["low"]
    assert level == manifest["candidate_level"]["price"] == 2290
    assert manifest["candidate_level"]["anchor_candle_id"] == candles[7]["candle_id"]
    for case_id, index in (("E17", 10), ("E18", 11)):
        expected = manifest["expected_facts"][case_id]
        candle = candles[index]
        for field in ("candle_id", "open", "high", "low", "close", "closed"):
            assert expected[field] == candle[field], f"{case_id} {field} mismatch"
        assert expected["level"] == level
    assert candles[10]["open"] < level < candles[10]["high"] and candles[10]["close"] < level
    assert candles[11]["open"] < level < candles[11]["close"] <= candles[11]["high"]
    review = manifest["human_review"]
    if review["status"] == "PENDING":
        assert review["reviewed_by"] is None and review["reviewed_at"] is None
    else:
        assert review["status"] in ("APPROVED", "REJECTED", "NEEDS_CHANGES")
        assert review["reviewed_by"] and review["reviewed_at"], "review identity/date missing"
    assert manifest["runtime_enabled"] is False
    print(json.dumps({"status": "PASS", "events": len(rows), "candles": len(candles),
                      "checks": ["hashes", "event identity/order", "UTC window", "simple swap flows",
                                 "16 occupied hours", "OHLC/volume reproduction", "field provenance", "E17/E18 inequalities"],
                      "human_review": review["status"], "chain_completeness": "NOT_VERIFIED"}, indent=2))


if __name__ == "__main__":
    main()
