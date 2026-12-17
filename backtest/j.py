# Backtest J (REGLAS_J.md): barrido de la sesión anterior en zona semanal/mensual, velas de 5 min.
import json, os, sys, datetime as dt
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import f as F, h15 as H15
F.COST.setdefault("SOL", ("pct", 0.001))   # Solana: velas de Binance (data.binance.vision), comisión 0,1 %
BAR = int(os.environ.get("BAR", "300")); NEAR = 0.0015; FAR = float(os.environ.get("FAR", "1e9")); MAXH = 24 * 3600
SESS = [("asia", {6, 0, 1, 2, 3}, 20 * 60, 23 * 60), ("london", {0, 1, 2, 3, 4}, 2 * 60, 5 * 60), ("ny", {0, 1, 2, 3, 4}, 7 * 60, 12 * 60 + 30)]

def sess_of(ts):   # vela que EMPIEZA en ts (5 min) pertenece a la sesión si empieza dentro
    n = dt.datetime.fromtimestamp(ts, F.NY); m = n.hour * 60 + n.minute
    for sid, days, a, b in SESS:
        if n.weekday() in days and a <= m < b: return sid, n.date().isoformat()
    return None

def trades_long(A, name, sgn):
    t, o, h, l, c = (A[k] for k in "tohlc"); n = len(t)
    sd = [F.shifted(x) for x in t]
    wk = [x.isocalendar()[:2] for x in sd]; mo = [(x.year, x.month) for x in sd]
    def prev(keys):
        out = [None] * n; cur = None; hi = lo = None; last = None
        for i in range(n):
            if keys[i] != cur:
                if cur is not None: last = (hi, lo)
                cur = keys[i]; hi, lo = h[i], l[i]
            else: hi, lo = max(hi, h[i]), min(lo, l[i])
            out[i] = last
        return out
    PW, PM = prev(wk), prev(mo)
    out = []; prev_s = None; cur_s = None; cur_hl = None; taken = set()
    for i in range(n):
        s = sess_of(t[i])
        if s != cur_s:
            if cur_s is not None and cur_hl is not None: prev_s = (cur_s, cur_hl)
            cur_s = s; cur_hl = [h[i], l[i]] if s else None
        elif s: cur_hl[0] = max(cur_hl[0], h[i]); cur_hl[1] = min(cur_hl[1], l[i])
        if not s or prev_s is None or s in taken: continue
        psl = prev_s[1][1]; psh = prev_s[1][0]
        if not (l[i] < psl and c[i] > psl): continue
        lv = []
        if PW[i] and PW[i][1] - FAR * abs(PW[i][1]) <= l[i] <= PW[i][1] + NEAR * abs(PW[i][1]): lv.append("semanal")
        if PM[i] and PM[i][1] - FAR * abs(PM[i][1]) <= l[i] <= PM[i][1] + NEAR * abs(PM[i][1]): lv.append("mensual")
        if not lv: continue
        entry, stop = c[i], l[i]; risk = entry - stop
        if risk <= 0: continue
        taken.add(s)
        # recorrido para todas las metas a la vez
        tg = {"2R": entry + 2 * risk, "1R": entry + risk, "1.5R": entry + 1.5 * risk, "3R": entry + 3 * risk}
        if psh - entry >= risk: tg["sesion"] = psh
        res = {}
        j = i + 1; t_end = t[i] + BAR + MAXH
        open_ = set(tg)
        while j < n and open_ and t[j] < t_end:
            for k in list(open_):
                if l[j] <= stop: res[k] = (-1.0, "stop"); open_.discard(k)
                elif h[j] >= tg[k]: res[k] = ((tg[k] - entry) / risk, "meta"); open_.discard(k)
            j += 1
        last_c = c[min(j, n - 1) - 1] if j > i + 1 else entry
        for k in open_: res[k] = ((last_c - entry) / risk, "tiempo")
        kind, cv = F.COST[name]; cost = cv if kind == "pts" else cv * abs(entry)
        ts = t[i]
        out.append({"sym": name, "dir": sgn, "nivel": "los dos" if len(lv) == 2 else lv[0], "ses": s[0], "t": ts,
                    "riesgo_pct": 100 * risk / abs(entry), "cR": cost / risk,
                    "R": {k: v[0] for k, v in res.items()}, "salida": res["2R"][1],
                    "periodo": 1 if ts < H15.P2 else 2, "mitad": 1 + sum(ts >= x for x in H15.HALF)})
    return out

def st(xs, key="2R"):
    xs = [x for x in xs if key in x["R"]]
    if not xs: return {"n": 0}
    rn = [x["R"][key] - x["cR"] for x in xs]; rb = [x["R"][key] for x in xs]
    return {"n": len(xs), "acierto_%": round(100 * sum(r > 0 for r in rb) / len(xs), 1), "R_bruto": round(sum(rb) / len(xs), 3),
            "R_neto": round(sum(rn) / len(xs), 3), "riesgo_mediano_%": round(sorted(x["riesgo_pct"] for x in xs)[len(xs) // 2], 3)}

if __name__ == "__main__":
    src, dst = sys.argv[1], sys.argv[2]; os.makedirs(dst, exist_ok=True); tr = []
    for name in [x for x in os.environ.get("SYMS", ",".join(F.COST)).split(",") if x]:
        A = H15.load15(src, name)
        if not A["t"]: print("sin datos", name); continue
        a = trades_long(A, name, 1); b = trades_long(F.mirror(A), name, -1); tr += a + b
        print(name, "velas", len(A["t"]), "compras", len(a), "ventas", len(b), flush=True)
    R = {}
    P = lambda p: [x for x in tr if x["periodo"] == p]
    for p, lab in ((1, "2017–2021"), (2, "2022–2026")):
        for key in ("2R", "1R", "1.5R", "3R", "sesion"): R[f"TODOS meta {key} · {lab}"] = st(P(p), key)
        for g, fl in [(m, (lambda m: lambda x: x["sym"] == m)(m)) for m in F.COST] + [(v, (lambda v: lambda x: x["nivel"] == v)(v)) for v in ("semanal", "mensual", "los dos")] + \
                [(s, (lambda s: lambda x: x["ses"] == s)(s)) for s in ("asia", "london", "ny")] + [("compras", lambda x: x["dir"] == 1), ("ventas", lambda x: x["dir"] == -1)]:
            R[f"{g} 2R · {lab}"] = st([x for x in P(p) if fl(x)])
    for m, lab in enumerate(("2017–jun 2019", "jul 2019–2021", "2022–may 2024", "jun 2024–oct 2026"), 1):
        R[f"mitad {lab}"] = st([x for x in tr if x["mitad"] == m])
    a, b = R["TODOS meta 2R · 2017–2021"], R["TODOS meta 2R · 2022–2026"]
    R["veredicto"] = {"aprueba": bool(a.get("n", 0) >= 50 and b.get("n", 0) >= 50 and a["R_neto"] > 0 and b["R_neto"] > 0)}
    for k, v in R.items(): print("%-36s" % k, json.dumps(v, ensure_ascii=False))
    json.dump(R, open(os.path.join(dst, "resumen_j.json"), "w"), indent=1, ensure_ascii=False)
    with open(os.path.join(dst, "trades_j.csv"), "w") as fh:
        fh.write("sym,dir,nivel,ses,t,riesgo_pct,costo_R,R_2R,R_1R,R_3R,salida\n")
        for x in tr: fh.write(f'{x["sym"]},{x["dir"]},{x["nivel"]},{x["ses"]},{x["t"]},{x["riesgo_pct"]:.4f},{x["cR"]:.4f},{x["R"]["2R"]:.3f},{x["R"]["1R"]:.3f},{x["R"]["3R"]:.3f},{x["salida"]}\n')
