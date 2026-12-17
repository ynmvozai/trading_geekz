# Junta trades_j.csv de varias carpetas y saca el resumen de J (misma vara).
import csv, glob, json, sys, datetime as dt
P2 = int(dt.datetime(2022, 1, 1, tzinfo=dt.timezone.utc).timestamp())
HALF = [int(dt.datetime(y, m, 1, tzinfo=dt.timezone.utc).timestamp()) for y, m in ((2019, 7), (2022, 1), (2024, 6))]
tr = [r for p in sys.argv[1:] for r in csv.DictReader(open(p))]
def st(xs, k="R_2R"):
    if not xs: return {"n": 0}
    rb = [float(x[k]) for x in xs]; rn = [float(x[k]) - float(x["costo_R"]) for x in xs]
    return {"n": len(xs), "acierto_%": round(100 * sum(r > 0 for r in rb) / len(xs), 1), "R_bruto": round(sum(rb) / len(xs), 3), "R_neto": round(sum(rn) / len(xs), 3),
            "riesgo_mediano_%": round(sorted(float(x["riesgo_pct"]) for x in xs)[len(xs) // 2], 3)}
R = {}
for p, lab in ((1, "2017–2021"), (2, "2022–2026")):
    P = [x for x in tr if (int(x["t"]) >= P2) + 1 == p]
    for k in ("R_2R", "R_1R", "R_3R"): R[f"TODOS {k} · {lab}"] = st(P, k)
    for g in sorted({x["sym"] for x in tr}): R[f"{g} R_2R · {lab}"] = st([x for x in P if x["sym"] == g])
    for g in ("semanal", "mensual", "los dos"): R[f"{g} R_2R · {lab}"] = st([x for x in P if x["nivel"] == g])
    for g in ("asia", "london", "ny"): R[f"{g} R_2R · {lab}"] = st([x for x in P if x["ses"] == g])
for m in range(1, 5): R[f"mitad {m}"] = st([x for x in tr if 1 + sum(int(x["t"]) >= h for h in HALF) == m])
a, b = R["TODOS R_2R · 2017–2021"], R["TODOS R_2R · 2022–2026"]
R["veredicto"] = {"aprueba": bool(a.get("n", 0) >= 50 and b.get("n", 0) >= 50 and a["R_neto"] > 0 and b["R_neto"] > 0)}
for k, v in R.items(): print("%-32s" % k, json.dumps(v, ensure_ascii=False))
