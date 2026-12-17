"""Fetch Bitcoin and stock (VOO, SOFI, RKLB) prices in MXN and write prices.json for the app.

Runs on a schedule in GitHub Actions. Every source is optional: if one fails,
the previous value in prices.json is kept so the app never goes blank.
"""
import csv, io, json, urllib.request
from datetime import datetime, timezone

UA = {"User-Agent": "Mozilla/5.0 (finanzas price bot)"}

# app key -> US ticker (priced in USD, converted to MXN)
STOCKS = {"sp500": "VOO", "sofi": "SOFI", "rklb": "RKLB"}


def get(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read().decode()


def yahoo_closes(symbol):
    j = json.loads(get(f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range=1mo&interval=1d"))
    res = j["chart"]["result"][0]
    closes = [c for c in res["indicators"]["quote"][0]["close"] if c is not None]
    return closes, res["meta"].get("regularMarketPrice") or closes[-1]


def stooq_closes(symbol):
    rows = list(csv.DictReader(io.StringIO(get(f"https://stooq.com/q/d/l/?s={symbol}&i=d"))))
    closes = [float(r["Close"]) for r in rows[-23:] if r.get("Close")]
    return closes, closes[-1]


def first(*fns):
    for fn in fns:
        try:
            return fn()
        except Exception as e:  # keep going, try the next source
            print("source failed:", e)
    return None


def main():
    try:
        out = json.load(open("prices.json"))
    except Exception:
        out = {}

    fx = first(lambda: yahoo_closes("MXN=X")[1],
               lambda: json.loads(get("https://open.er-api.com/v6/latest/USD"))["rates"]["MXN"])
    for key, ticker in STOCKS.items():
        q = first(lambda t=ticker: yahoo_closes(t), lambda t=ticker: stooq_closes(t.lower() + ".us"))
        if q and fx:
            closes, last = q
            prev = closes[-2] if len(closes) > 1 else last
            out[key] = {
                "ticker": ticker, "usd": round(last, 2), "usdmxn": round(fx, 4),
                "mxn": round(last * fx, 2), "chg": round((last / prev - 1) * 100, 2),
                "spark": [round(c * fx, 2) for c in closes[-22:]],
            }

    btc = first(lambda: json.loads(get(
        "https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=mxn&days=30&interval=daily")))
    spot = first(lambda: json.loads(get(
        "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=mxn&include_24hr_change=true"))["bitcoin"])
    if btc and spot:
        out["btc"] = {"mxn": round(spot["mxn"]), "chg": round(spot.get("mxn_24h_change", 0), 2),
                      "spark": [round(p[1]) for p in btc["prices"]]}

    out["updated"] = datetime.now(timezone.utc).isoformat(timespec="minutes")
    json.dump(out, open("prices.json", "w"), separators=(",", ":"))
    print("ok", {k: v.get("mxn") for k, v in out.items() if isinstance(v, dict)})


if __name__ == "__main__":
    main()
