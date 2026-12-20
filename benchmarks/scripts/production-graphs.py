from pathlib import Path
from statistics import median
import json
import matplotlib.pyplot as plt

root = Path(__file__).resolve().parents[1]
performance = json.loads((root / "production-performance.json").read_text())
queue = json.loads((root / "production-queue-results.json").read_text())
cache_off = [r for r in performance["load"] if not r["cacheEnabled"]]
cache_on = [r for r in performance["load"] if r["cacheEnabled"]]
sync = [r for r in queue["queue"] if r["mode"] == "sync"]
async_jobs = [r for r in queue["queue"] if r["mode"] == "async"]
queries = performance["mongo"][0]["queries"]
plots = [
    ("Feed P95 latency (ms)", ("Redis off", "Redis on"), [median(r["p95"] for r in cache_off), median(r["p95"] for r in cache_on)]),
    ("Feed throughput (requests/s)", ("Redis off", "Redis on"), [median(r["rps"] for r in cache_off), median(r["rps"] for r in cache_on)]),
    ("Global feed documents examined", ("Natural scan", "Indexed"), [median(r["docsExamined"] for r in queries if r["type"] == "global" and r["mode"] == mode) for mode in ("natural", "indexed")]),
    ("Upload acknowledgement P50 (ms)", ("Inline", "BullMQ"), [median(r["ackMs"]["p50"] for r in sync), median(r["ackMs"]["p50"] for r in async_jobs)]),
]
fig, axes = plt.subplots(2, 2, figsize=(11, 7), layout="constrained")
fig.suptitle("StudyBuddy production-hardening retest", fontsize=16, fontweight="bold")
for ax, (title, labels, data) in zip(axes.flat, plots):
    bars = ax.bar(labels, data, color=["#73849b", "#2b8b7d"], width=.57)
    ax.set_title(title, fontsize=12, pad=12)
    ax.set_ylim(0, max(data) * 1.20)
    ax.bar_label(bars, labels=[f"{value:,.1f}" if value < 10000 else f"{value:,.0f}" for value in data], padding=4)
    ax.spines[["top", "right"]].set_visible(False)
    ax.grid(axis="y", alpha=.18)
    ax.set_axisbelow(True)
fig.savefig(root / "graphs" / "production-retest.png", dpi=160)
