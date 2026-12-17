# Yahoo günlük OHLCV (5 yıl) -> y5_<sembol>.bin  (lib.mjs biçimi: t,o,h,l,c,v)
import json, struct, sys, urllib.request, urllib.parse, pathlib
SYMS = sys.argv[1:]
here = pathlib.Path(__file__).parent
for s in SYMS:
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(s)}?range=5y&interval=1d"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; piyasa-pulsu/1.0)"})
    r = json.load(urllib.request.urlopen(req, timeout=30))["chart"]["result"][0]
    ts, q = r["timestamp"], r["indicators"]["quote"][0]
    rows = []
    for i, t in enumerate(ts):
        c = q["close"][i]
        if c is None:
            continue
        o, hi, lo, v = (q[k][i] for k in ("open", "high", "low", "volume"))
        rows.append((t // 86400 * 86400 * 1000, o or c, hi or c, lo or c, c, v or 0))
    buf = b"".join(struct.pack("<6d", *row) for row in rows)
    name = "y5_" + "".join(ch if ch.isalnum() else "_" for ch in s) + ".bin"
    (here / name).write_bytes(buf)
    print(s, len(rows), "gün")
