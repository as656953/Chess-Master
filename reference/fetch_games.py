import json, sys, time, datetime as dt
USER = "magmuscarlsun"
DAYS = 10
cutoff = time.time() - DAYS*86400
games = []
for f in ["data/2026-11.json", "data/2026-12.json"]:
    games += json.load(open(f))["games"]
recent = sorted([g for g in games if g.get("end_time", 0) >= cutoff and g.get("rules") == "chess"], key=lambda g: g["end_time"])
json.dump(recent, open("data/recent.json", "w"))
open("games.pgn", "w").write("\n\n".join(g["pgn"] for g in recent if g.get("pgn")))
print("total Nov+Dec:", len(games), "| last", DAYS, "days:", len(recent))
if recent:
    f = lambda t: dt.datetime.fromtimestamp(t).strftime("%Y-%m-%d %H:%M")
    print("range:", f(recent[0]["end_time"]), "->", f(recent[-1]["end_time"]))
from collections import Counter
print("time classes:", Counter(g["time_class"] for g in recent))
print("time controls:", Counter(g["time_control"] for g in recent))
res = Counter()
for g in recent:
    me = "white" if g["white"]["username"].lower() == USER else "black"
    res[(me, g[me]["result"])] += 1
print("results:", res)
