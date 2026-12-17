# XRP/USDT: Strateji ve zaman dilimi analizi (17 Aralık 2025 → 17 Aralık 2026)

Sayfadan bağımsız, çevrimdışı geri test. Amaç: XRP için en iyi stratejileri ve takip edilmesi gereken mum periyodunu (kaç dakikalık veri) belirlemek, Perry Kaufman'ın yöntemlerini (Verimlilik Oranı, KAMA, gürültü filtresi) değerlendirmek ve bulgularla sayfadaki öğrenen botu iyileştirmek.

## Yöntem

- **Veri:** Binance XRPUSDT, 1 dakikalık mumlar, 1 Ekim 2025 → 17 Aralık 2026 (636.843 mum, eksik yok). 3 dakikadan 1 güne kadar 12 periyot bu veriden üretildi.
- **Test dönemi:** 17.12.2025 → 17.12.2026. **IS** = ilk 6 ay, **OOS** = son 6 ay.
- **Maliyet:** Taraf başına %0,1 komisyon + %0,01 kayma (gidiş-dönüş %0,22).
- **Karar anı:** Mum kapanışında; getiri bir sonraki mumdan itibaren. İleriye bakış yok. Yalnızca alım yönlü (spot).
- **34 strateji yapılandırması:** SMA/EMA kesişimleri, MACD, RSI, Bollinger, Donchian, sayfadaki karma skor ve Kaufman yöntemleri. Kaufman tarafında fiyat > KAMA, KAMA dönüşü + k·σ gürültü filtresi ve EMA + ER filtresi denendi.
- **Piyasa koşulu:** XRP bu dönemde **−%62** düştü (IS −%37, OOS −%40). Karşılaştırma için BTC −%49, ETH −%53.

## 1. Kaç dakikalık veri? Zaman dilimi teşhisi

| Periyot | Kaufman ER(10) | Medyan mum hareketi | Gidiş-dönüş maliyet / medyan hareket | Kârlı strateji |
|---|---|---|---|---|
| 1 dk | 0,32 | %0,04 | **6,1×** | 0/34 |
| 3 dk | 0,31 | %0,06 | 3,5× | 0/34 |
| 5 dk | 0,31 | %0,08 | 2,7× | 0/34 |
| 15 dk | 0,31 | %0,14 | 1,6× | 1/34 |
| 30 dk | 0,31 | %0,19 | 1,1× | 0/34 |
| 1 saat | 0,32 | %0,28 | 0,8× | 0/34 |
| 4 saat | 0,32 | %0,56 | 0,4× | 0/34 |
| 8 saat | 0,32 | %0,88 | 0,25× | 3/34 |
| 12 saat | 0,33 | %1,05 | 0,21× | 0/34 |
| 1 gün | 0,34 | %1,47 | 0,15× | 2/34 |

**Bulgular:**

- **5 dakika ve altı kesinlikle kaybettiriyor.** Komisyon, tipik mum hareketinin 3–6 katı. 1 dakikada stratejilerin medyanı sermayenin neredeyse tamamını kaybetti.
- **Kaufman ER periyotla neredeyse değişmiyor** (0,31–0,34). XRP'nin gürültü/trend oranı ölçekten bağımsız. Yani uzun periyodun avantajı "daha az gürültü" değil, **maliyetin harekete oranının küçülmesi**. 12 saatte gecikme-1 otokorelasyonu +0,16 ile belirgin bir momentum izi var.
- **Önerilen aralık: 4–12 saat (240–720 dakika).** Bu aralık üç coinde de tutarlı sonuç verdi. 1 saat yalnızca XRP'de iyi çalıştı (öğrenen botta +%17); BTC ve ETH'de çalışmadı. 1 gün ise sinyal sayısını gereğinden fazla azaltıyor.

## 2. En iyi stratejiler (yalnızca alım, %0,22 gidiş-dönüş maliyet)

| Periyot | Strateji | Yıl | IS | OOS | En büyük düşüş |
|---|---|---|---|---|---|
| 15 dk | Donchian 55/20 | +%9,1 | +%8,1 | +%1,0 | −%28,8 |
| 8 saat | **Kaufman KAMA 20 + 1σ filtre** | +%4,1 | −%4,2 | +%8,7 | −%27,1 |
| 1 gün | Bollinger 20/2,5 | +%3,5 | +%20,1 | −%13,8 | −%16,6 |
| 8 saat | SMA 10/50 | +%3,2 | −%1,9 | +%5,2 | −%32,3 |
| 8 saat | EMA 9/21 + Kaufman ER > 0,2 | +%1,4 | −%2,5 | +%4,1 | −%26,6 |

**Dürüst değerlendirme:** −%62'lik bir yılda yalnızca alım yapan hiçbir tek strateji gerçek anlamda kârlı değildi. En iyileri sermayeyi yaklaşık korudu. İlk 6 ayın en iyisini seçip son 6 ayda uygulamak da tutmadı:
- IS lideri Bollinger (1 gün): +%20 → OOS −%14.
- Aylık "son 90 günün en iyisini seç" yaklaşımı her periyotta zarar etti (−%42 ile −%92 arası).

Geçmişteki kazananı körü körüne izlemek bu piyasada işe yaramadı.

**Kısa yön serbest olsaydı (bilgi amaçlı, vadeli işlem):** Yüksek kâr mümkündü. 8 saatte **Kaufman KAMA 20 + 1σ: +%117** (IS +%26, OOS +%73, en büyük düşüş −%41); SMA 10/50: +%110. İki yarıda da kârlı strateji oranı periyot uzadıkça arttı: 1 saatte 0/28, 8 saatte 8/28, 1 günde 12/28. Fonlama ücreti ve likidasyon riski bu hesaba dahil değil.

## 3. Sayfadaki öğrenen botun iyileştirilmesi

Sayfadaki öğrenen bot birebir simüle edildi (`learnsim.mjs`). İyileştirmeler tek tek eklendi:

| Varyant | Ne eklendi |
|---|---|
| V0 | Eski sayfa: 5 strateji + ML, ağırlıklı oylama |
| V1 | + **Nakit** uzmanı (hiçbir şey çalışmazken "dışarıda kal" seçeneği) |
| V2 | + Kaufman uzmanları: KAMA + gürültü filtresi, EMA + ER filtresi |
| V3 | + ML'e Kaufman özellikleri: yönlü ER, KAMA'ya uzaklık, KAMA eğimi |
| V4 | + Maliyet duyarlı etiket: ML, "gidiş-dönüş komisyonundan fazla yükselir mi?" sorusunu öğrenir |
| V5 | + Zaman tutarlı hafıza: skor unutma hızı takvim süresine göre |
| V7 | + **Kaufman rejim kapısı:** alım için ER(20) > eşik ve fiyat > KAMA; kapı kapanınca çıkış |

**XRP, yeni yapılandırma (V7, ER > 0,4) ve eski sayfa (V0):**

| Periyot | V0 (eski) | V7 (yeni) | Al-tut |
|---|---|---|---|
| 1 saat | −%19,3 | **+%17,0** (en büyük düşüş −%11) | −%61 |
| 4 saat | −%37,7 | **+%6,3** | −%61 |
| 8 saat | −%16,2 | **+%6,6** | −%62 |
| 12 saat | −%0,8 | **+%13,2** | −%62 |
| 1 gün | −%42,0 | **−%16,2** | −%62 |

Sağlamlık kontrolü: XRP, BTC ve ETH × 5 periyot = 15 kombinasyonun **14'ünde** V7, V0'dan iyi çıktı. ER eşiği 0,4, 0,3'ten 13/15 kombinasyonda daha iyiydi.

Sayfanın kendi kodunda (1 yıl ön eğitim, 4 saatlik mum) XRP sonucu **+%10,6** oldu; simülasyon +%8,7 vermişti. Fark, sayfanın canlı son fiyatı ve "şu andan 365 gün önce" başlangıcını kullanmasından kaynaklanıyor. Bu sonuç alınırken her uzman tek başına zarar etti (en iyisi −%19), ama bot Nakit uzmanına %39 güven vermeyi öğrendi.

**Günlük hisse/endeks verisinde sınır:** 14 varlıkta (BIST, ABD, emtia, döviz) V7'nin rejim kapısı fazla seçici kaldı. Düşüşleri 14/14 varlıkta azalttı, ama ortalama getiriyi %8,9'dan %2,3'e düşürdü. Bu verilerde en iyisi kapısız V2 oldu: ortalama **+%15,0**, ortalama en büyük düşüş −%15,1 (V0: +%8,9 / −%18,5). Bu yüzden sayfada iki profil var:

| Profil | Kullanıldığı yer | Yapılandırma |
|---|---|---|
| Kripto | Binance mumları, 1 sa – 1 gün (varsayılan 4 sa) | V7, ER > 0,4 |
| Günlük piyasa | Hisse, endeks, döviz, emtia (günlük) | V2: Kaufman uzmanları + Nakit, kapı yok |

## Sınırlar

- Tek bir yıl ve tek bir piyasa rejimi (sert düşüş) test edildi. Yükselen bir kripto piyasasında kapı fazla temkinli kalabilir.
- Parametreler (ER 0,4, 4 saat varsayılanı) aynı dönemin verisiyle seçildi. Üç coinde tutarlı olmaları güven veriyor, ama gelecekteki sonucu garanti etmez.
- ML'in yön tahmini isabeti %50–55: tek başına zayıf. Botun değeri, uzmanlar arasındaki güven ayarından ve Kaufman kapısından geliyor.
- Yatırım tavsiyesi değildir.

## Yeniden üretmek

```bash
cd analysis/xrp
node fetch.mjs                     # XRP 1 dk mumları (~2 dk)
node backtest.mjs && node report.mjs
node learnsim.mjs                  # öğrenen bot varyantları
node fetch1h.mjs BTCUSDT && DATA=btcusdt_1h.bin BARMIN=60 SET=robust TFS=60,240,480,720,1440 node learnsim.mjs
node longshort.mjs                 # kısa yön (bilgi amaçlı)
```
