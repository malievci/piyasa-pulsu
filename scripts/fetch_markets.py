#!/usr/bin/env python3
"""
Piyasa Pulsu — veri toplayıcı.

Yahoo Finance'in herkese açık grafik uç noktasından günlük kapanış verilerini çeker:
  - data/markets.json: sayfanın açılışta okuduğu özet (son 2 yıl)
  - data/hist/<sembol>.json: geri testler için uzun geçmiş (son 7 yıl: 5 yıllık test +
    1 yıl ön eğitim + gösterge ısınması). Sayfa bunu yalnızca geri test başlatılınca yükler.
Yalnızca Python standart kütüphanesini kullanır; ek paket gerekmez.

Ortam değişkenleri:
  PREVIOUS_DATA_URL  Yayındaki markets.json adresi. Bir sembol bu çalıştırmada
                     çekilemezse son bilinen değeri buradan alınır (isteğe bağlı).
  OUTPUT             Çıktı yolu (varsayılan: data/markets.json); uzun geçmiş
                     aynı klasörün hist/ alt klasörüne yazılır.
"""
from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

# Not: Yahoo, tam bir tarayıcı User-Agent'ını çerezsiz görünce 429 döndürüyor;
# kısa bir istemci adı sorunsuz çalışıyor.
UA = "Mozilla/5.0 (compatible; piyasa-pulsu/1.0)"
TROY_OUNCE_G = 31.1034768
SHORT_DAYS = 731      # markets.json: son 2 yıl
LONG_DAYS = 7 * 366   # data/hist: son 7 yıl

# (grup kimliği, başlık, [(sembol, ad, birim)])
# Birim: fiyatın yanında gösterilecek para birimi işareti; endeks ve paritelerde boş.
VOLUME_GROUPS = {"bist", "us"}  # hacim yalnızca hisselerde saklanır (dosya boyutu)

GROUPS = [
    ("indices", "Endeksler", [
        ("XU100.IS", "BIST 100", ""),
        ("XU030.IS", "BIST 30", ""),
        ("^GSPC", "S&P 500", ""),
        ("^IXIC", "Nasdaq Bileşik", ""),
        ("^DJI", "Dow Jones", ""),
        ("^GDAXI", "DAX", ""),
        ("^FTSE", "FTSE 100", ""),
        ("^N225", "Nikkei 225", ""),
        ("^VIX", "VIX Volatilite", ""),
    ]),
    ("fx", "Döviz", [
        ("USDTRY=X", "Dolar / TL", ""),
        ("EURTRY=X", "Euro / TL", ""),
        ("GBPTRY=X", "Sterlin / TL", ""),
        ("CHFTRY=X", "İsviçre Frangı / TL", ""),
        ("JPYTRY=X", "Japon Yeni / TL", ""),
        ("EURUSD=X", "Euro / Dolar", ""),
        ("GBPUSD=X", "Sterlin / Dolar", ""),
        ("USDJPY=X", "Dolar / Yen", ""),
        ("DX-Y.NYB", "Dolar Endeksi (DXY)", ""),
    ]),
    ("commodities", "Emtia & Altın", [
        ("GC=F", "Altın (ons)", "$"),
        ("GRAM-ALTIN", "Gram Altın", "₺"),
        ("SI=F", "Gümüş (ons)", "$"),
        ("GRAM-GUMUS", "Gram Gümüş", "₺"),
        ("PL=F", "Platin (ons)", "$"),
        ("BZ=F", "Brent Petrol", "$"),
        ("CL=F", "WTI Petrol", "$"),
        ("NG=F", "Doğal Gaz", "$"),
        ("HG=F", "Bakır", "$"),
    ]),
    ("bist", "BIST Hisseleri", [
        ("THYAO.IS", "Türk Hava Yolları", "₺"),
        ("ASELS.IS", "Aselsan", "₺"),
        ("GARAN.IS", "Garanti BBVA", "₺"),
        ("AKBNK.IS", "Akbank", "₺"),
        ("YKBNK.IS", "Yapı Kredi", "₺"),
        ("ISCTR.IS", "İş Bankası (C)", "₺"),
        ("KCHOL.IS", "Koç Holding", "₺"),
        ("SAHOL.IS", "Sabancı Holding", "₺"),
        ("BIMAS.IS", "BİM Mağazalar", "₺"),
        ("TUPRS.IS", "Tüpraş", "₺"),
        ("EREGL.IS", "Ereğli Demir Çelik", "₺"),
        ("SISE.IS", "Şişecam", "₺"),
        ("FROTO.IS", "Ford Otosan", "₺"),
        ("TCELL.IS", "Turkcell", "₺"),
        ("PGSUS.IS", "Pegasus", "₺"),
    ]),
    ("us", "ABD Hisseleri", [
        ("AAPL", "Apple", "$"),
        ("MSFT", "Microsoft", "$"),
        ("NVDA", "NVIDIA", "$"),
        ("GOOGL", "Alphabet", "$"),
        ("AMZN", "Amazon", "$"),
        ("META", "Meta Platforms", "$"),
        ("TSLA", "Tesla", "$"),
        ("AVGO", "Broadcom", "$"),
        ("JPM", "JPMorgan Chase", "$"),
        ("BRK-B", "Berkshire Hathaway", "$"),
    ]),
]

# Türetilmiş varlıklar: ons fiyatı (USD) × USD/TRY ÷ 31,1035
DERIVED = {
    "GRAM-ALTIN": ("GC=F", "USDTRY=X"),
    "GRAM-GUMUS": ("SI=F", "USDTRY=X"),
}


def rnd(v: float | None) -> float | None:
    if v is None:
        return None
    a = abs(v)
    return round(v, 2 if a >= 100 else 4 if a >= 1 else 6)


def short_code(symbol: str) -> str:
    for suffix in (".IS", "=X", "=F", ".NYB"):
        symbol = symbol.replace(suffix, "")
    return symbol.lstrip("^")


def fetch_chart(symbol: str) -> dict | None:
    q = urllib.parse.quote(symbol, safe="")
    for host in ("query1", "query2"):
        url = (
            f"https://{host}.finance.yahoo.com/v8/finance/chart/{q}"
            "?range=10y&interval=1d&includePrePost=false"
        )
        for attempt in range(3):
            try:
                req = urllib.request.Request(
                    url, headers={"User-Agent": UA, "Accept": "application/json"}
                )
                with urllib.request.urlopen(req, timeout=20) as r:
                    payload = json.load(r)
                result = (payload.get("chart") or {}).get("result") or []
                if result:
                    return result[0]
                break
            except urllib.error.HTTPError as e:
                if e.code == 404:
                    break
                time.sleep(2 * (attempt + 1))
            except Exception:  # ağ hatası, zaman aşımı, bozuk JSON
                time.sleep(2 * (attempt + 1))
    return None


def local_day(ts: int, offset: int) -> str:
    return datetime.fromtimestamp(ts + offset, timezone.utc).strftime("%Y-%m-%d")


def parse(symbol: str, res: dict) -> dict | None:
    meta = res.get("meta") or {}
    stamps = res.get("timestamp") or []
    quote = ((res.get("indicators") or {}).get("quote") or [{}])[0]
    closes = quote.get("close") or []
    offset = int(meta.get("gmtoffset") or 0)

    volumes = quote.get("volume") or [None] * len(stamps)
    rows = [(int(t), float(c), int(v or 0)) for t, c, v in zip(stamps, closes, volumes) if c is not None]
    hist = [[t, c] for t, c, _ in rows]
    vol = [v for _, _, v in rows]  # günlük işlem hacmi (hisse rotasyonundaki hacim onayı için)
    price = meta.get("regularMarketPrice")
    if price is None and hist:
        price = hist[-1][1]
    if price is None:
        return None
    mtime = int(meta.get("regularMarketTime") or (hist[-1][0] if hist else time.time()))
    today = local_day(mtime, offset)

    # Önceki kapanış: piyasa saatinin gününden önceki son günlük kapanış.
    prev = None
    for t, c in reversed(hist):
        if local_day(t, offset) < today:
            prev = c
            break
    if prev is None:
        prev = meta.get("chartPreviousClose")

    # Geçmişin son noktası güncel fiyatı göstersin.
    if hist and local_day(hist[-1][0], offset) == today:
        hist[-1][1] = float(price)
    else:
        hist.append([mtime, float(price)])
        vol.append(int(meta.get("regularMarketVolume") or 0))

    year_ago = mtime - 365 * 86400
    values = [c for t, c in hist if t >= year_ago] or [float(price)]
    return {
        "price": rnd(float(price)),
        "prev": rnd(float(prev)) if prev is not None else None,
        "chgPct": round((price / prev - 1) * 100, 3) if prev else None,
        "dayHigh": rnd(meta.get("regularMarketDayHigh")),
        "dayLow": rnd(meta.get("regularMarketDayLow")),
        "high52": rnd(meta.get("fiftyTwoWeekHigh") or max(values)),
        "low52": rnd(meta.get("fiftyTwoWeekLow") or min(values)),
        "currency": meta.get("currency"),
        "exchange": meta.get("fullExchangeName") or meta.get("exchangeName"),
        "time": mtime,
        "hist": [[t, rnd(c)] for t, c in hist],
        "vol": vol,
    }


def derive(base: dict, fx: dict) -> dict:
    """Ons fiyatını (USD) gram TL fiyatına çevirir; tarihleri gün bazında eşler."""
    fx_by_day = {}
    for t, v in fx["hist"]:
        fx_by_day[datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m-%d")] = v
    days_sorted = sorted(fx_by_day)

    def fx_on(day: str) -> float | None:
        # O günün kuru yoksa en yakın önceki günün kuru
        lo, hi = 0, len(days_sorted) - 1
        best = None
        while lo <= hi:
            mid = (lo + hi) // 2
            if days_sorted[mid] <= day:
                best = days_sorted[mid]
                lo = mid + 1
            else:
                hi = mid - 1
        return fx_by_day.get(best) if best else None

    hist = []
    for t, v in base["hist"]:
        rate = fx_on(datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m-%d"))
        if rate:
            hist.append([t, rnd(v * rate / TROY_OUNCE_G)])
    price = base["price"] * fx["price"] / TROY_OUNCE_G
    prev = (
        base["prev"] * fx["prev"] / TROY_OUNCE_G
        if base.get("prev") and fx.get("prev")
        else None
    )
    if hist:
        hist[-1][1] = rnd(price)
    year_ago = time.time() - 365 * 86400
    values = [v for t, v in hist if t >= year_ago] or [price]
    return {
        "price": rnd(price),
        "prev": rnd(prev),
        "chgPct": round((price / prev - 1) * 100, 3) if prev else None,
        "dayHigh": None,
        "dayLow": None,
        "high52": rnd(max(values)),
        "low52": rnd(min(values)),
        "currency": "TRY",
        "exchange": "Hesaplanan (ons × USD/TRY ÷ 31,1035)",
        "time": max(base["time"], fx["time"]),
        "hist": hist,
    }


def hist_file(symbol: str) -> str:
    """Uzun geçmiş dosyasının adı (sayfadaki histFile() ile aynı kural)."""
    return "".join(ch if ch.isalnum() else "_" for ch in symbol) + ".json"


def trimmed(data: dict, days: int) -> dict:
    """Geçmişi son `days` güne indirir (hacim dizisi de aynı hizada kesilir)."""
    hist = data.get("hist") or []
    cut = time.time() - days * 86400
    k = next((i for i, (t, _) in enumerate(hist) if t >= cut), len(hist))
    out = {**data, "hist": hist[k:]}
    if data.get("vol") is not None:
        out["vol"] = data["vol"][k:]
    return out


def previous_hist(symbol: str) -> dict | None:
    """Bu çalıştırmada çekilemeyen sembolün yayındaki uzun geçmişi."""
    url = os.environ.get("PREVIOUS_DATA_URL", "").strip()
    if not url:
        return None
    base = url.rsplit("/", 1)[0]
    try:
        req = urllib.request.Request(f"{base}/hist/{hist_file(symbol)}", headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.load(r)
    except Exception:
        return None


def load_previous() -> dict:
    url = os.environ.get("PREVIOUS_DATA_URL", "").strip()
    if not url:
        return {}
    try:
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=20) as r:
            old = json.load(r)
        return {
            item["symbol"]: item
            for g in old.get("groups", [])
            for item in g.get("items", [])
        }
    except Exception as e:
        print(f"Önceki veri alınamadı ({e}); yedek olmadan devam ediliyor.")
        return {}


def main() -> int:
    try:  # Windows konsolunda Türkçe karakterler için
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass
    out_path = os.environ.get("OUTPUT", os.path.join("data", "markets.json"))
    previous = load_previous()

    fetched: dict[str, dict] = {}
    symbols = [s for _, _, items in GROUPS for s, _, _ in items if s not in DERIVED]
    for i, sym in enumerate(symbols, 1):
        res = fetch_chart(sym)
        parsed = parse(sym, res) if res else None
        if parsed:
            fetched[sym] = parsed
            print(f"[{i:>2}/{len(symbols)}] {sym:<10} {parsed['price']}")
        else:
            print(f"[{i:>2}/{len(symbols)}] {sym:<10} ALINAMADI")
        time.sleep(0.35)

    for sym, (base, fx) in DERIVED.items():
        if base in fetched and fx in fetched:
            fetched[sym] = derive(fetched[base], fetched[fx])

    ok = sum(1 for s in fetched if s not in DERIVED)
    if ok == 0:
        print("Hiçbir sembol alınamadı; yayındaki veri korunuyor.", file=sys.stderr)
        return 1

    # Uzun geçmiş dosyaları (geri testler için) ve markets.json için kısaltılmış kopya
    hist_dir = os.path.join(os.path.dirname(out_path) or ".", "hist")
    os.makedirs(hist_dir, exist_ok=True)
    all_syms = [s for _, _, items in GROUPS for s, _, _ in items]
    long_ok = 0
    for sym in all_syms:
        if sym in fetched:
            long = trimmed(fetched[sym], LONG_DAYS)
            doc_h = {"symbol": sym, "hist": long["hist"]}
            if long.get("vol") is not None and any(long["vol"]):
                doc_h["vol"] = long["vol"]
            fetched[sym] = trimmed(fetched[sym], SHORT_DAYS)
        else:
            doc_h = previous_hist(sym)
            if doc_h is None:
                continue
        with open(os.path.join(hist_dir, hist_file(sym)), "w", encoding="utf-8") as f:
            json.dump(doc_h, f, ensure_ascii=False, separators=(",", ":"))
        long_ok += 1
    print(f"Uzun geçmiş: {long_ok}/{len(all_syms)} dosya -> {hist_dir}")

    groups = []
    stale = 0
    for gid, title, items in GROUPS:
        out_items = []
        for sym, name, unit in items:
            data = fetched.get(sym)
            is_stale = False
            if data is None and sym in previous:
                data = {k: v for k, v in previous[sym].items()
                        if k not in ("symbol", "code", "name", "unit", "stale")}
                is_stale = True
                stale += 1
            if data is None:
                continue
            if gid not in VOLUME_GROUPS or not any(data.get("vol") or []):
                data = {k: v for k, v in data.items() if k != "vol"}
            out_items.append({
                "symbol": sym,
                "code": short_code(sym),
                "name": name,
                "unit": unit,
                **data,
                **({"stale": True} if is_stale else {}),
            })
        groups.append({"id": gid, "title": title, "items": out_items})

    doc = {
        "updated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": "Yahoo Finance (günlük kapanış + son fiyat, gecikmeli olabilir)",
        "groups": groups,
    }
    os.makedirs(os.path.dirname(out_path) or ".", exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
    size_kb = os.path.getsize(out_path) / 1024
    print(f"\n{ok}/{len(symbols)} sembol alındı, {stale} eski veriden. "
          f"{out_path} yazıldı ({size_kb:.0f} KB).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
