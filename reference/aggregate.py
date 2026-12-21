"""Aggregate analysis.json (engine pass) into patterns. Writes patterns.json."""
import json
from collections import Counter, defaultdict

A = json.load(open("analysis.json"))
um = [(g, m) for g in A for m in g["moves"] if m["mover"] == "user"]
out = {"games": len(A), "user_moves": len(um)}

# ACPL per game and overall (exclude moves where game was already decided: |eval|>800 before)
def acpl(ms):
    ms = [m for m in ms if abs(min(max(m["cp_before"], -1000), 1000)) < 800]
    return round(sum(m["cpl"] for m in ms) / len(ms), 1) if ms else None
out["acpl"] = acpl([m for _, m in um])

labels = Counter(m["label"] for _, m in um if m["label"])
out["labels"] = labels
out["per_game"] = {k: round(v / len(A), 2) for k, v in labels.items()}

# by phase
ph = defaultdict(list)
for _, m in um:
    ph[m["phase"]].append(m)
out["by_phase"] = {p: {"moves": len(ms), "acpl": acpl(ms), "blunders": sum(m["label"] == "blunder" for m in ms),
                       "blunder_rate_per_100": round(100 * sum(m["label"] == "blunder" for m in ms) / len(ms), 2)}
                   for p, ms in ph.items()}

# by clock bucket
def bucket(c):
    if c is None: return "?"
    return "<10s" if c < 10 else "10-30s" if c < 30 else "30-60s" if c < 60 else "1-2m" if c < 120 else ">2m"
cb = defaultdict(list)
for _, m in um:
    cb[bucket(m["clock"])].append(m)
out["by_clock"] = {b: {"moves": len(ms), "acpl": acpl(ms),
                       "blunder_rate_per_100": round(100 * sum(m["label"] == "blunder" for m in ms) / len(ms), 2)}
                   for b, ms in cb.items()}

# time spent in opening: clock left after move 10 / 15
spent = []
for g in A:
    ms = [m for m in g["moves"] if m["mover"] == "user"]
    if len(ms) > 15 and ms[14]["clock"] is not None:
        spent.append(ms[14]["clock"])
out["avg_clock_after_move15"] = round(sum(spent) / len(spent), 1) if spent else None

# hung material: blunder where engine's best reply is a capture
hung = Counter(m["best_reply_captures"] for _, m in um if m["label"] == "blunder" and m["best_reply_captures"])
out["blunders_allowing_capture"] = hung
out["blunders_total"] = labels.get("blunder", 0)

# missed opponent blunders: opp move was blunder, user's reply was mistake/blunder
missed = []
for g in A:
    ms = g["moves"]
    for a, b in zip(ms, ms[1:]):
        if a["mover"] == "opp" and a["label"] == "blunder" and b["label"] in ("blunder", "mistake"):
            missed.append((g, b))
opp_bl = sum(1 for g in A for m in g["moves"] if m["mover"] == "opp" and m["label"] == "blunder")
out["opp_blunders"] = opp_bl
out["missed_punish"] = len(missed)

# winning positions thrown: user had >= +300 at some point and did not win
thrown = [g for g in A if g["result"] != "win" and any(m["mover"] == "user" and m["cp_before"] >= 300 for m in g["moves"])]
out["games_with_+3_not_won"] = len(thrown)
out["thrown_how"] = Counter(g["result"] for g in thrown)
out["games_lost"] = sum(1 for g in A if g["result"] not in ("win", "agreed", "repetition", "stalemate", "insufficient", "timevsinsufficient", "50move"))

# worst moments: biggest win-chance drops that turned the result
cands = sorted(((g, m) for g, m in um if m["label"] == "blunder"), key=lambda x: -x[1]["win_drop"])
worst, seen = [], set()
for g, m in cands:
    if g["url"] in seen or not (m["cp_before"] > -150):  # was not already lost
        continue
    seen.add(g["url"])
    worst.append({"url": g["url"], "color": g["color"], "result": g["result"], "opp_rating": g["opp_rating"],
                  "opening": g["opening"][:60], **{k: m[k] for k in ("move_no", "fen", "san", "best", "pv", "cp_before",
                  "cp_after", "clock", "phase", "best_reply_captures")}})
    if len(worst) >= 20:
        break
out["worst"] = worst
json.dump(out, open("patterns.json", "w"), indent=1, default=str)
print(json.dumps({k: v for k, v in out.items() if k != "worst"}, indent=1, default=str))
for w in worst[:12]:
    print(w["move_no"], w["color"], w["san"], "best", w["best"], w["cp_before"], "->", w["cp_after"], "clk", w["clock"], w["phase"], w["best_reply_captures"], "|", " ".join(w["pv"]), "|", w["fen"])
