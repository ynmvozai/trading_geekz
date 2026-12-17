# Velas de 1 min de Dukascopy (BID) por año: SYM_YYYY.csv.gz (t en segundos UTC). Divisor calibrado contra las velas de 5 min.
import lzma, struct, sys, gzip, datetime as dt, urllib.request, urllib.error, concurrent.futures as cf, time, os
name, dsym, out, ref = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
start, end = dt.date(2017, 1, 1), dt.date(2026, 10, 31)
def get(d):
    url = f"https://datafeed.dukascopy.com/datafeed/{dsym}/{d.year}/{d.month-1:02d}/{d.day:02d}/BID_candles_min_1.bi5"
    for i in range(5):
        try:
            r = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=20).read()
            if not r: return d, []
            raw = lzma.decompress(r)
            return d, [struct.unpack(">5if", raw[k:k+24]) for k in range(0, len(raw), 24)]
        except urllib.error.HTTPError as e:
            if e.code == 404: return d, []
            time.sleep(2 + i * 3)
        except Exception: time.sleep(2 + i * 3)
    return d, None
# referencia 5 min para el divisor
refc = {}
with gzip.open(ref, "rt") as f:
    next(f)
    for line in f:
        a = line.split(","); refc[int(a[0])] = float(a[4])
days = [start + dt.timedelta(n) for n in range((end - start).days + 1)]
res = {}; fails = 0; t0 = time.time()
with cf.ThreadPoolExecutor(16) as ex:
    for k, (d, rows) in enumerate(ex.map(get, days)):
        res[d] = rows; fails += rows is None
        if k % 500 == 0: print(name, k, len(days), round(time.time() - t0), "s", flush=True)
div = None
for d in sorted(res):
    if not res[d]: continue
    base = int(dt.datetime(d.year, d.month, d.day, tzinfo=dt.timezone.utc).timestamp())
    for t, o, c, l, h, v in res[d]:
        ts = base + t
        if ts % 300 == 240 and (ts - 240) in refc and refc[ts - 240] > 0:
            div = 10 ** round(__import__("math").log10(c / refc[ts - 240])); break
    if div: break
by = {}
for d in sorted(res):
    if not res[d]: continue
    base = int(dt.datetime(d.year, d.month, d.day, tzinfo=dt.timezone.utc).timestamp())
    for t, o, c, l, h, v in res[d]:
        if v == 0 and o == c == h == l: continue
        by.setdefault(d.year, []).append(f"{base+t},{o/div},{h/div},{l/div},{c/div},{v:.3f}\n")
for y, L in by.items():
    with gzip.open(f"{out}/{name}_{y}.csv.gz", "wt") as f: f.write("t,o,h,l,c,v\n"); f.writelines(L)
print(name, "FIN días", len(days), "fallos", fails, "divisor", div, {y: len(L) for y, L in by.items()}, round(time.time() - t0), "s", flush=True)
