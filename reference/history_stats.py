"""Engine-free stats over the full game history. Writes history.json."""
import glob, json, re, datetime as dt
from collections import Counter, defaultdict

USER = "magmuscarlsun"
WIN, DRAWS = {"win"}, {"agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"}

games = []
for f in sorted(glob.glob("data/all/*.json")):
    games += [g for g in json.load(open(f))["games"] if g.get("rules") == "chess"]
games.sort(key=lambda g: g["end_time"])


def outcome(r):
    return "W" if r in WIN else "D" if r in DRAWS else "L"


def clocks(pgn):
    return [int(h) * 3600 + int(m) * 60 + float(s) for h, m, s in re.findall(r"%clk (\d+):(\d+):([\d.]+)", pgn)]


rows = []
for g in games:
    me = "white" if g["white"]["username"].lower() == USER else "black"
    op = "black" if me == "white" else "white"
    pgn = g.get("pgn", "")
    eco = re.search(r'\[ECOUrl "[^"]*/openings/([^"]+)"', pgn)
    name = eco.group(1) if eco else "Unknown"
    family = re.split(r"-\d|\.\.\.", name)[0].strip("-")
    family = "-".join(family.split("-")[:4])
    cl = clocks(pgn)
    mine = cl[0::2] if me == "white" else cl[1::2]
    nmoves = len(cl) // 2
    rows.append({
        "t": g["end_time"], "date": dt.datetime.fromtimestamp(g["end_time"]).strftime("%Y-%m-%d"),
        "tc": g["time_class"], "control": g["time_control"], "color": me,
        "res": outcome(g[me]["result"]), "how": g[me]["result"] if outcome(g[me]["result"]) != "W" else g[op]["result"],
        "rating": g[me]["rating"], "opp_rating": g[op]["rating"], "family": family.replace("-", " "),
        "moves": nmoves, "min_clock": min(mine) if mine else None, "rated": g.get("rated", True),
    })


def wdl(rs):
    c = Counter(r["res"] for r in rs)
    n = len(rs) or 1
    return {"n": len(rs), "W": c["W"], "D": c["D"], "L": c["L"], "score": round((c["W"] + 0.5 * c["D"]) / n * 100, 1)}


out = {"total": len(rows), "first": rows[0]["date"], "last": rows[-1]["date"]}
out["by_tc"] = {tc: wdl([r for r in rows if r["tc"] == tc]) for tc in Counter(r["tc"] for r in rows)}
out["by_control"] = {k: v for k, v in Counter(r["control"] for r in rows).most_common(8)}
out["by_color"] = {c: wdl([r for r in rows if r["color"] == c]) for c in ("white", "black")}
out["loss_how"] = Counter(r["how"] for r in rows if r["res"] == "L").most_common()
out["win_how"] = Counter(r["how"] for r in rows if r["res"] == "W").most_common()

# openings by color, min 15 games
op = defaultdict(list)
for r in rows:
    op[(r["color"], r["family"])].append(r)
out["openings"] = sorted(
    [{"color": c, "name": f, **wdl(rs)} for (c, f), rs in op.items() if len(rs) >= 15],
    key=lambda x: -x["n"])[:24]

# monthly rating (blitz + rapid + bullet last rating of month) and volume
monthly = defaultdict(lambda: defaultdict(list))
for r in rows:
    monthly[r["date"][:7]][r["tc"]].append(r)
out["monthly"] = [{"month": m, "games": sum(len(v) for v in d.values()),
                   **{tc: d[tc][-1]["rating"] for tc in d}, **{tc + "_score": wdl(d[tc])["score"] for tc in d}}
                  for m, d in sorted(monthly.items())]

# time trouble: share of losses where my clock dropped under 10s
for tc in ("blitz", "rapid", "bullet"):
    rs = [r for r in rows if r["tc"] == tc and r["min_clock"] is not None]
    if not rs:
        continue
    low = [r for r in rs if r["min_clock"] < 10]
    out.setdefault("time_trouble", {})[tc] = {
        "games": len(rs), "hit_under_10s": len(low), "score_when_low": wdl(low)["score"],
        "score_when_not": wdl([r for r in rs if r["min_clock"] >= 10])["score"]}

# rating gap
for lab, f in (("vs_higher", lambda r: r["opp_rating"] > r["rating"] + 50),
               ("vs_similar", lambda r: abs(r["opp_rating"] - r["rating"]) <= 50),
               ("vs_lower", lambda r: r["opp_rating"] < r["rating"] - 50)):
    out.setdefault("rating_gap", {})[lab] = wdl([r for r in rows if f(r)])

# game length
for lab, lo, hi in (("<=25 moves", 0, 25), ("26-40", 26, 40), ("41-60", 41, 60), (">60", 61, 999)):
    out.setdefault("length", {})[lab] = wdl([r for r in rows if lo <= r["moves"] <= hi])

# session tilt: result after a loss vs after a win (same day, within 30 min)
after = {"after_loss": [], "after_win": []}
for a, b in zip(rows, rows[1:]):
    if b["t"] - a["t"] < 1800 and a["res"] != "D":
        after["after_loss" if a["res"] == "L" else "after_win"].append(b)
out["tilt"] = {k: wdl(v) for k, v in after.items()}

json.dump(out, open("history.json", "w"), indent=1)
print(json.dumps({k: out[k] for k in ("total", "first", "last", "by_tc", "by_color", "loss_how", "time_trouble", "rating_gap", "length", "tilt")}, indent=1))
print("OPENINGS"); [print(o) for o in out["openings"]]
print("MONTHLY"); [print(m) for m in out["monthly"]]
