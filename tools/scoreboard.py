"""The council's scoreboard (2026-10-03): which reviewer found what got FIXED, per dollar.

Reads every reports/<sitting>/outcomes.json (written by Claude after fixing a
sitting's findings: each group of duplicate findings, its outcome and what it
was worth) with that sitting's ledger.json and scorecard.json, and writes
reports/scoreboard.md. Run:  python3 tools/scoreboard.py

Value points: high 3, medium 2, low 1, none 0 — counted only for groups that
were fixed. "Alone" = no other reviewer raised that group. A reviewer's cost is
its own rounds (review + votes).
"""
import json, os, glob, sys
# The console may not be UTF-8 (a Windows code page): print what it can rather than stop.
try: sys.stdout.reconfigure(errors="replace")
except Exception: pass
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
R = os.path.join(HERE, "reports")
# critical counted too (2026-12-20, whole-code review C26): a fixed critical finding added 0.
PTS = {"critical": 4, "high": 3, "medium": 2, "low": 1, "none": 0}
# UTF-8 everywhere (B25/D12): Windows' default encoding stopped on a curly quote.
def load(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)
skipped = []
rows, limits = {}, []
for oc in sorted(glob.glob(os.path.join(R, "*", "outcomes.json"))):
    d = os.path.dirname(oc); name = os.path.basename(d)
    # A sitting with no readable ledger is listed as skipped, not the end of the scoreboard (C27).
    try:
        o = load(oc)
        ledger = [l for l in load(os.path.join(d, "ledger.json")) if isinstance(l, dict) and l.get("member")]
    except (OSError, ValueError) as e:
        skipped.append(f"{name}: {e.__class__.__name__}"); continue
    models = {}
    for l in ledger:
        if l.get("round") in (1, 2):
            models.setdefault(l["member"], l.get("model"))
    for m, model in models.items():
        key = f"{m} ({model})"
        r = rows.setdefault(key, {"sittings": 0, "usd": 0.0, "groups": 0, "fixed": 0, "value": 0, "alone": 0, "aloneValue": 0, "notKept": 0, "unknown": 0})
        r["sittings"] += 1
        mine = [l for l in ledger if l["member"] == m and l.get("round") in (1, 2)]
        r["usd"] += sum((l.get("usd") or 0) for l in mine)
        # A charge nobody knows is not a $0 one (2026-12-20 self-review D39): its ratio is marked, not inflated.
        r["unknown"] += sum(1 for l in mine if l.get("chargeUnknown") or l.get("usageMissing") or l.get("priced") is False)
        # A sitting whose earlier ledger was set aside leaves its spend unknown for every seat in it (B10).
        r["unknown"] += sum(1 for l in ledger if l.get("member") == "council" and l.get("chargeUnknown"))
        for g in o.get("groups", []):
            if m not in (g.get("authors") or []): continue
            r["groups"] += 1
            alone = g["authors"] == [m]
            if g.get("outcome") == "fixed":
                v = PTS.get(g.get("value"), 0)
                r["fixed"] += 1; r["value"] += v
                if alone: r["alone"] += 1; r["aloneValue"] += v
            elif g.get("outcome") in ("dismissed", "decided"):
                r["notKept"] += 1
    sc = os.path.join(d, "scorecard.json")
    # One unreadable scorecard is listed, not the end of the scoreboard (2026-12-20 self-review B32/D40).
    if os.path.exists(sc):
        try:
            for m, lim in (load(sc).get("limits") or {}).items():
                limits.append((name, m, lim))
        except Exception as e:
            skipped.append(f"{name}: scorecard.json {e.__class__.__name__} (its limits are left out; its outcomes and cost are counted)")
out = ["# Council scoreboard", "", "Written by tools/scoreboard.py from each sitting's outcomes.json. Value: critical 4 · high 3 · medium 2 · low 1, fixed findings only. Alone = no other reviewer raised it. A seat with no recorded cost (a plan seat that reports none) has no value per dollar and is listed last.", "",
       "| Reviewer | Sittings | Cost | Issues raised | Fixed | Fix value | Fixed alone | Alone value | Value per $ | Alone value per $ | Not kept |",
       "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|"]
# No invented per-dollar figure for a $0 seat (B24/A40/C28/D11): it was value / 1e-9.
per = lambda v, u, unk=0: (f"{v/u:.1f}" + (f" (incomplete: {unk} charge(s) unknown)" if unk else "")) if u > 0 else "n/a"
# Rows with a charge nobody knows are ranked after every fully priced one (C29): their value per dollar is high only because a cost is missing.
for k, r in sorted(rows.items(), key=lambda kv: (kv[1]["usd"] <= 0, kv[1]["unknown"] > 0, -(kv[1]["value"] / kv[1]["usd"] if kv[1]["usd"] > 0 else kv[1]["value"]))):
    u = r["usd"]
    # The Cost column says so too (C28/D17): an unknown charge looked like a true $0.
    cost = f"${u:.2f}" + (f" + {r['unknown']} unknown" if r["unknown"] else "")
    out.append(f"| {k} | {r['sittings']} | {cost} | {r['groups']} | {r['fixed']} | {r['value']} | {r['alone']} | {r['aloneValue']} | {per(r['value'], u, r['unknown'])} | {per(r['aloneValue'], u, r['unknown'])} | {r['notKept']} |")
if skipped:
    out += ["", "Skipped or partly read: " + "; ".join(skipped)]
if limits:
    out += ["", "## Limits (round 1)", "", "| Sitting | Reviewer | Findings / cap | Output / max tokens | Seconds / timeout | Cut off or retried |", "|---|---|---|---|---|---|"]
    for name, m, l in limits:
        flag = lambda b: " **HIT**" if b else ""
        out.append(f"| {name} | {m} | {l.get('findingsWritten')}/{l.get('findingCap')}{flag(l.get('hitFindingCap'))} | {l.get('outputTokens')}/{l.get('maxTokens')}{flag((l.get('outputShare') or 0) >= 0.85)} | {l.get('seconds')}/{l.get('timeoutSec')}{flag((l.get('timeShare') or 0) >= 0.85)} | {'yes' if l.get('cutOff') or l.get('failedOrRetried') else ''} |")
with open(os.path.join(R, "scoreboard.md"), "w", encoding="utf-8") as f:
    f.write("\n".join(out) + "\n")
print("\n".join(out))
