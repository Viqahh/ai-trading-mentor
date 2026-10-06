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


def require(condition, message):
    if not condition:
        raise ValueError(message)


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
        require(START <= time < END, "event outside fixed window")
        order = (int(row["block_number"]), int(row["log_index"]))
        require(order[0] > 0 and order[1] >= 0, "invalid block/log index")
        identity = (row["tx_hash"], order[1])
        require(identity not in seen, "duplicate event")
        require(previous_order is None or order > previous_order, "event order")
        require(previous_time is None or dt >= previous_time, "time order")
        require(int(row["source_row"]) > previous_source_row, "source row order")
        require(row["source_kind"] == "on_chain_event", "unsupported source")
        require(len(row["tx_hash"]) == 66 and row["tx_hash"].startswith("0x"), 'invalid fixture')
        int(row["tx_hash"][2:], 16)
        flows = [int(row[name]) for name in ("amount0In", "amount0Out", "amount1In", "amount1Out")]
        require(all(value >= 0 for value in flows), 'invalid fixture')
        u_in, u_out, w_in, w_out = flows
        require((u_in > 0 and w_out > 0 and u_out == w_in == 0)
                or (w_in > 0 and u_out > 0 and u_in == w_out == 0), "complex/non-swap flow")
        usdc = Decimal(abs(u_in - u_out)) / Decimal(10**6)
        weth = Decimal(abs(w_in - w_out)) / Decimal(10**18)
        price = usdc / weth
        require(price.is_finite() and price > 0, 'invalid fixture')
        key = dt.replace(minute=0, second=0).strftime("%Y-%m-%dT%H:%M:%SZ")
        groups[key].append((price, weth, row))
        seen.add(identity)
        previous_order, previous_time = order, dt
        previous_source_row = int(row["source_row"])

    expected = [f"2026-05-12T{hour:02d}:00:00Z" for hour in range(16)]
    require(list(groups) == expected, "missing hour; never fill forward")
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
        require(candle["high"] >= max(candle["open"], candle["close"]), 'invalid fixture')
        require(candle["low"] <= min(candle["open"], candle["close"]), 'invalid fixture')
        require(all(math.isfinite(candle[field]) for field in ("open", "high", "low", "close", "volume")), 'invalid fixture')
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
    for name in ("source-swaps.csv", "candles.json", "SOURCE-LICENSE.txt"):
        require(digest(ROOT / name) == manifest["files"][name]["sha256"], f"{name} hash mismatch")
        require((ROOT / name).stat().st_size == manifest["files"][name]["bytes"], f"{name} byte count mismatch")
    source = manifest["source"]
    expected_source = {
        "dataset": "Chainticks DEX Swaps", "revision": "13acfacfa1646555da3a492ed625fcae2f77d39f",
        "partition": "swaps/date=2026-05-12/part-0000.parquet",
        "sha256": "26b3bb298f9ea42b763c2309edd314bf1223e062232b574f51997fee2b0626ca",
        "publisher_lfs_sha256": "26b3bb298f9ea42b763c2309edd314bf1223e062232b574f51997fee2b0626ca",
        "bytes": 789134, "partition_rows": 4719, "selected_events": 502,
        "chain": "ethereum", "source_kind": "on_chain_event",
        "pool_address": "0xb4e16d0168e52d35cacd2c6185b44281ec28c9dc",
        "token0": {"symbol": "USDC", "decimals": 6, "address": "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"},
        "token1": {"symbol": "WETH", "decimals": 18, "address": "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2"},
    }
    for field, expected in expected_source.items():
        require(source[field] == expected, f"source {field} mismatch")
    dataset_url = "https://huggingface.co/datasets/Chainticks/dex-swaps"
    require(source["url"] == dataset_url, "source URL mismatch")
    require(source["download_url"] == f"{dataset_url}/resolve/{source['revision']}/{source['partition']}", "download URL mismatch")
    require(manifest["license"]["id"] == "CC-BY-4.0", "license ID mismatch")
    require(manifest["license"]["url"] == "https://creativecommons.org/licenses/by/4.0/", "license URL mismatch")
    require(manifest["license"]["source_license_url"] == f"{dataset_url}/blob/{source['revision']}/LICENSE", "source license URL mismatch")
    window = manifest["window"]
    require((window["start"], window["end_exclusive"], window["cutoff"], window["candle_count"])
            == (START, END, END, 16), "window/cutoff mismatch")
    normalization = manifest["normalization"]
    require(normalization["price_basis"] == "effective swap execution ratio including pool fee/rounding; not pool spot price or exchange-wide mid", "price basis mismatch")
    require(normalization["volume"] == "sum absolute WETH leg per event; base asset WETH", "volume basis mismatch")
    require(normalization["order"] == ["block_number", "log_index"] and normalization["fill"] == "none", "normalization order/fill mismatch")
    with (ROOT / "source-swaps.csv").open(newline="") as handle:
        rows = list(csv.DictReader(handle))
    fixture, provenance = derive(rows)
    require(fixture == json.loads((ROOT / "candles.json").read_text()), "OHLC/volume reproduction mismatch")
    require(provenance == manifest["candle_provenance"], "anchor reproduction mismatch")
    require(len(fixture["candles"]) == 16 <= 300 and len(rows) == 502, 'invalid fixture')
    candles = fixture["candles"]
    require(manifest["fixture_id"] == fixture["fixture_id"], "fixture ID mismatch")
    level = candles[8]["open"]
    reference = manifest["candidate_level"]
    require(level == reference["price"] == 2292.45439017, "reference price mismatch")
    require(reference["anchor_candle_id"] == candles[8]["candle_id"] and reference["derived_from_field"] == "open", "reference anchor mismatch")
    require(reference["annotation_id"] == "reference-08-open", "reference ID mismatch")
    for case_id, index in (("E17", 10), ("E18", 11)):
        expected = manifest["expected_facts"][case_id]
        candle = candles[index]
        for field in ("candle_id", "open", "high", "low", "close", "closed"):
            require(expected[field] == candle[field], f"{case_id} {field} mismatch")
        require(expected["level"] == level, 'invalid fixture')
    require(candles[10]["open"] < level < candles[10]["high"] and candles[10]["close"] < level, 'invalid fixture')
    require(candles[11]["open"] < level < candles[11]["close"] <= candles[11]["high"], 'invalid fixture')
    review = manifest["human_review"]
    require(review == {"status": "NOT_REQUIRED_FOR_DEVELOPMENT", "reviewed_by": None, "reviewed_at": None}, "development human-review declaration mismatch")
    agent = manifest["agent_review"]
    require(manifest["status"] == "REVIEWED_FOR_DEVELOPMENT" and agent["status"] == "APPROVED_FOR_DEVELOPMENT", "development review status mismatch")
    require(agent["reviewer_type"] == "AGENT" and agent["reviewed_by"] == "Codex (agent)" and agent["human_approval"] is False, "reviewer attribution mismatch")
    require(agent["approved_commit"] == "8c4c49ccd86c5a6ebe6cb2c5f31d278711c53c87", "approved fixture basis mismatch")
    require(agent["reviewed_at"].endswith("Z"), "review timestamp must be UTC")
    datetime.strptime(agent["reviewed_at"], "%Y-%m-%dT%H:%M:%SZ")
    require(agent["scope"] == "TA2 local historical fixture and engineering tests; excludes pilot release and real-model chart evaluation", "review scope mismatch")
    require(manifest["runtime_enabled"] is True and manifest.get("runtime_scope") == "LOCAL_DEVELOPMENT_ONLY", 'invalid fixture runtime scope')
    print(json.dumps({"status": "PASS", "events": len(rows), "candles": len(candles),
                      "checks": ["hashes/bytes including license", "source identity/units", "manifest window/cutoff", "event identity/order", "UTC window", "simple swap flows",
                                 "16 occupied hours", "OHLC/volume reproduction", "field provenance", "E17/E18 inequalities"],
                      "fixture_review": agent["status"], "reviewer_type": agent["reviewer_type"], "human_review": review["status"], "chain_completeness": "NOT_VERIFIED"}, indent=2))


if __name__ == "__main__":
    main()
