# Backtest K (REGLAS_K.md): variantes de J con stop holgado / confirmación / piso de riesgo.
import json, os, sys, datetime as dt
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import f as F, h15 as H15, j as J
NEAR = J.NEAR; MAXH = J.MAXH; BAR = 300

def atr1h(A):   # ATR14 de horas cerradas, alineado a cada vela de 5 min
    t, h, l, c = A["t"], A["h"], A["l"], A["c"]; n = len(t); out = [None] * n
    cur = None; hh = ll = cc = None; pc = None; trs = []; val = None
    for i in range(n):
        b = t[i] // 3600
        if b != cur:
            if cur is not None:
                tr = hh - ll if pc is None else max(hh - ll, abs(hh - pc), abs(ll - pc)); pc = cc
                trs.append(tr); trs = trs[-14:]
                if len(trs) == 14: val = sum(trs) / 14
            cur = b; hh, ll = h[i], l[i]
        else: hh, ll = max(hh, h[i]), min(ll, l[i])
        cc = c[i]; out[i] = val
    return out

def trades_long(A, name, sgn, mode):
    t, o, h, l, c = (A[k] for k in "tohlc"); n = len(t)
    sd = [F.shifted(x) for x in t]; wk = [x.isocalendar()[:2] for x in sd]; mo = [(x.year, x.month) for x in sd]
    def prev(keys):
        out = [None] * n; cur = None; hi = lo = None; last = None
        for i in range(n):
            if keys[i] != cur:
                if cur is not None: last = (hi, lo)
                cur = keys[i]; hi, lo = h[i], l[i]
            else: hi, lo = max(hi, h[i]), min(lo, l[i])
            out[i] = last
        return out
    PW, PM = prev(wk), prev(mo); AT = atr1h(A)
    out = []; prev_s = None; cur_s = None; cur_hl = None; taken = set(); busy = -1
    for i in range(n):
        s = J.sess_of(t[i])
        if s != cur_s:
            if cur_s is not None and cur_hl is not None: prev_s = (cur_s, cur_hl)
            cur_s = s; cur_hl = [h[i], l[i]] if s else None
        elif s: cur_hl[0] = max(cur_hl[0], h[i]); cur_hl[1] = min(cur_hl[1], l[i])
        if not s or prev_s is None or s in taken or i <= busy: continue
        psl, psh = prev_s[1][1], prev_s[1][0]
        if not (l[i] < psl and c[i] > psl): continue
        lv = []
        if PW[i] and l[i] <= PW[i][1] + NEAR * abs(PW[i][1]): lv.append("semanal")
        if PM[i] and l[i] <= PM[i][1] + NEAR * abs(PM[i][1]): lv.append("mensual")
        if not lv or AT[i] is None: continue
        e = i
        if mode in ("K2", "K3"):
            e = None
            for k in range(i + 1, min(n, i + 13)):
                if c[k] > h[i]: e = k; break
            if e is None: continue
        lo = min(l[i:e + 1]); entry = c[e]
        stop = lo - 0.5 * AT[i] if mode in ("K1", "K3") else lo
        risk = entry - stop
        if risk <= 0: continue
        if mode == "K4" and risk / abs(entry) < 0.0015: continue
        taken.add(s); busy = e
        tg = {"2R": entry + 2 * risk, "1R": entry + risk, "3R": entry + 3 * risk}
        if psh - entry >= risk: tg["sesion"] = psh
        res = {}; j = e + 1; t_end = t[e] + BAR + MAXH; open_ = set(tg)
        while j < n and open_ and t[j] < t_end:
            for k in list(open_):
                if l[j] <= stop: res[k] = (-1.0, "stop"); open_.discard(k)
                elif h[j] >= tg[k]: res[k] = ((tg[k] - entry) / risk, "meta"); open_.discard(k)
            j += 1
        last_c = c[min(j, n - 1) - 1] if j > e + 1 else entry
        for k in open_: res[k] = ((last_c - entry) / risk, "tiempo")
        kind, cv = F.COST[name]; cost = cv if kind == "pts" else cv * abs(entry); ts = t[e]
        out.append({"sym": name, "dir": sgn, "nivel": "los dos" if len(lv) == 2 else lv[0], "ses": s[0], "t": ts,
                    "riesgo_pct": 100 * risk / abs(entry), "cR": cost / risk, "R": {k: v[0] for k, v in res.items()},
                    "periodo": 1 if ts < H15.P2 else 2, "mitad": 1 + sum(ts >= x for x in H15.HALF)})
    return out

if __name__ == "__main__":
    srcs, dst = sys.argv[1].split(","), sys.argv[2]; os.makedirs(dst, exist_ok=True)
    data = {}
    for src in srcs:
        for name in F.COST:
            if name in data: continue
            A = H15.load15(src, name)
            if A["t"]: data[name] = A
    print("mercados", list(data), flush=True)
    ALL = {}
    for mode in ("K1", "K2", "K3", "K4"):
        tr = []
        for name, A in data.items(): tr += trades_long(A, name, 1, mode) + trades_long(F.mirror(A), name, -1, mode)
        R = {}
        for p, lab in ((1, "2017–2021"), (2, "2022–2026")):
            P = [x for x in tr if x["periodo"] == p]
            for key in ("2R", "1R", "3R", "sesion"): R[f"meta {key} · {lab}"] = J.st(P, key)
            for m in data: R[f"{m} 2R · {lab}"] = J.st([x for x in P if x["sym"] == m])
            for s in ("asia", "london", "ny"): R[f"{s} 2R · {lab}"] = J.st([x for x in P if x["ses"] == s])
        for m in (1, 2, 3, 4): R[f"mitad {m}"] = J.st([x for x in tr if x["mitad"] == m])
        ok = all(R[k].get("n", 0) >= 50 and R[k]["R_neto"] > 0 for k in ("meta 2R · 2017–2021", "meta 2R · 2022–2026", "mitad 1", "mitad 2", "mitad 3", "mitad 4"))
        R["veredicto"] = {"aprueba": ok}; ALL[mode] = R
        print("=====", mode, flush=True)
        for k, v in R.items(): print("%-28s" % k, json.dumps(v, ensure_ascii=False), flush=True)
    json.dump(ALL, open(os.path.join(dst, "resumen_k.json"), "w"), indent=1, ensure_ascii=False)
