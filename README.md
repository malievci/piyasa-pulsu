# Piyasa Pulsu

BIST, döviz, altın, emtia, ABD hisseleri ve kripto paralar için gerçek piyasa verilerini gösteren statik bir web sitesi. Sunucu gerektirmez; doğrudan **GitHub Pages** üzerinde çalışır.

## Özellikler

- **Öne çıkanlar:** BIST 100, Dolar/TL, Euro/TL, gram altın, Brent ve Bitcoin kartları
- **Kayan fiyat şeridi** ve **sekmeli piyasa tablosu** (endeksler, döviz, emtia, BIST, ABD, kripto); sıralama, tüm piyasalarda arama ve mini grafikler
- **Etkileşimli grafik:** 1A, 3A, 6A, YB ve 1Y aralıkları (kriptoda 1G ile 1Y arası); artı imleçli ipucu ve klavyeyle gezinme
- **Canlı kripto:** Binance WebSocket akışıyla anlık fiyatlar
- **Günün hareketlileri:** en çok yükselen ve düşen hisse ve kriptolar
- **Döviz çevirici:** ECB referans kurlarıyla
- **Al-Sat Botu (oyun):** Sanal sermayeyle, seçilen varlıkta teknik analize göre kendi kendine alıp satan bot. Portföyün anlık değerini, kâr/zararı, "al ve tut" ile karşılaştırmayı ve her işlemin gerekçesini gösterir. Siz **Durdur**'a basana kadar çalışır.
- Açık/koyu tema, mobil uyumlu tasarım, adres çubuğunda paylaşılabilir varlık bağlantısı (ör. `#THYAO.IS`)

## Veri mimarisi

GitHub Pages yalnızca statik dosya sunar. Hisse ve BIST verisi sağlayan servisler tarayıcıdan doğrudan çağrılmaya izin vermediği için (CORS) veri iki katmanda toplanır:

| Veri | Kaynak | Nasıl alınır | Tazelik |
|---|---|---|---|
| Endeks, döviz, emtia, BIST ve ABD hisseleri | Yahoo Finance | GitHub Actions `scripts/fetch_markets.py` betiğini çalıştırıp `data/markets.json` (son 2 yıl, sayfa açılışında) ve `data/hist/<sembol>.json` (son 7 yıl, yalnızca geri test başlatılınca yüklenir) dosyalarını üretir | Hafta içi 15 dakikada bir (kaynakta ayrıca gecikme olabilir) |
| Gram altın ve gram gümüş | Hesaplanan | ons × USD/TRY ÷ 31,1035 | Yukarıdakiyle aynı |
| Kripto | Binance herkese açık verisi | Tarayıcıdan REST ve WebSocket ile | Canlı |
| Çevirici kurları | Frankfurter (ECB) | Tarayıcıdan | Günlük |

Hiçbir API anahtarı gerekmez.

## Al-Sat Botu

| Mod | Varlıklar | Nasıl çalışır |
|---|---|---|
| **Canlı** | Kripto paralar | Binance canlı mum akışına bağlanır. Her mum kapanışında (1 dk, 5 dk, 15 dk ya da 1 saat) analiz yapar ve karar verir; her fiyat hareketinde portföyü yeniden değerler. Siz durdurana kadar çalışır; sayfa yenilenirse kaldığı yerden devam eder (durum tarayıcının `localStorage` alanında saklanır). |
| **Hızlı geri test** | Tüm varlıklar | Geçmiş veriyi (hisse, döviz ve emtiada seçilen son 1, 2, 3 ya da 5 yılın günlük kapanışları; kriptoda son ~41 günün saatlik mumları) hızlandırılmış oynatır. İstediğiniz an durdurabilirsiniz. |

**Varlığa özel sinyaller.** BIMAS, ASELSAN, BTC, ETH ve XRP seçildiğinde strateji listesinin başında o varlığa özel sinyal çıkar (`BIMAS_Signal`, `ASELS_Signal`, `BTC_Signal`, `ETH_Signal + BTC trendi`, `XRP_Signal + BTC trendi`). Sinyaller günlük mumlarla çalışır ve pozisyonu kısmi tutabilir (örn. %50). Geri testte kriptoda da 1–5 yıl seçilebilir; canlı modda günde bir kez, günlük kapanışta karar verirler. Hesap `assets/signals.js` içindedir ve `analysis/xrp/signals.mjs` ile birebir aynıdır. Ayarlar tüm geçmiş veriyle seçildiği için sayfadaki geri test iyimserdir; gerçekçi beklenti, raporun 17. bölümündeki ileriye yürüyen test değerleridir.

### Öğrenen bot (1–5 yıl önceden bugüne)

Bot seçilen süre kadar (1, 2, 3 ya da 5 yıl) önceki güne gider ve bugüne kadar mum mum ilerler. Ön eğitim, bu başlangıçtan önceki 1 yılın verisiyle yapılır. Kriptoda gereken mumlar Binance'ten sayfalanarak çekilir; diğer varlıklarda 7 yıllık geçmiş dosyası kullanılır. **Hiçbir an geleceği görmez:** t anındaki karar yalnızca o ana kadarki kapanışlara dayanır.

- **Dokuz "uzman" dinler:** 5 klasik strateji, Perry Kaufman'ın iki yöntemi (KAMA + gürültü filtresi; EMA + Verimlilik Oranı filtresi), çevrimiçi öğrenen bir lojistik regresyon modeli (ML) ve **Nakit**. Nakit uzmanı, hiçbir strateji çalışmazken "dışarıda kal" seçeneğini öğrenebilmesini sağlar.
- **Güveni kendi besler:** Her uzmanın gerçekleşen getirisini üstel unutmalı bir skorla izler; hafıza mum periyodundan bağımsız olarak takvim süresine göre ayarlanır. Güven ağırlıklarını softmax ile günceller ve ağırlıklı oyla işlem yapar.
- **Kripto profili:** Alımlar Kaufman rejim kapısından geçer (ER(20) > 0,4 ve fiyat > KAMA); kapı kapanınca pozisyondan çıkar. Yeni alım için ayrıca günlük trend onayı gerekir: son kapanmış günlük mum 50 günlük ortalamanın üstünde olmalı ve Supertrend(10,3) yukarı yönde olmalı (yalnızca yeni alımı engeller). ML'in özellikleri arasında yönlü ER, KAMA'ya uzaklık ve KAMA eğimi vardır. Model, "gidiş-dönüş komisyonundan fazla yükselir mi?" sorusunu öğrenir. Mum periyodu seçilebilir: 1 saat ile 1 gün arası, önerilen 8 saat.
- **Günlük piyasa profili** (hisse, endeks, döviz, emtia): "Varsayılan olarak yatırımda" çalışır. Nakit yerine "Al ve tut" uzmanı vardır; bot oy %50'yi geçince alır, ancak oy %20'ye inince satar. Rejim kapısı yoktur, çünkü günlük hisse verisinde fazla seçici kaldı.
- **Ön eğitim** (varsayılan açık): İşleme başlamadan önceki yılın verisiyle, yine geleceği görmeden öğrenir.
- **Risk seviyesi:** Temkinli (varsayılan, az ve seçici işlem), Dengeli ve Atak. Yüksek seviyeler filtreleri gevşetip al/sat eşiklerini yaklaştırır: işlem sayısı 2–3 katına çıkar; geçmiş testlerde ortalama getiri düştü (bkz. `analysis/xrp/RAPOR.md` bölüm 14).
- **Sonuç:** "Seçilen tarihte başlasaydı bugün ne kadar olurdu" hesabını verir; 1 yıldan uzun testlerde yıllık bileşik ortalamayı da gösterir. Bunu al ve tut, her uzmanın tek başına sonucu, maksimum geri çekilme ve modelin yön tahmini isabetiyle karşılaştırır.

Bu yapılandırma çevrimdışı geri testlerle seçildi: [analysis/xrp/RAPOR.md](analysis/xrp/RAPOR.md). Rapor, XRP için 12 zaman dilimi × 34 stratejiyi içerir. Ayrıca XRP/BTC/ETH/SOL ve 14 hisse/endeks üzerinde, 2024–2026 yıllarının her biri ayrı test edilerek yapılan 3 yıllık doğrulamayı kapsar.

Stratejiler: hareketli ortalama kesişimi (9/21), RSI (14), MACD (12/26/9), Bollinger bantları (20, 2σ), Kaufman KAMA + gürültü filtresi, EMA 9/21 + Kaufman ER filtresi ve ilk dört göstergenin oylamasıyla karma skor. Komisyon, zarar durdur ve kâr al ayarlanabilir. Bot yalnızca alım yönlü işlem yapar (açığa satış yok) ve her alımda nakdin tamamını kullanır.

Bot gerçek emir göndermez; tamamen sanal parayla oynanan bir simülasyondur ve yalnızca sayfa açıkken çalışır.

## Rotasyon

`assets/rotation.js` seçilen BIST veya ABD hisseleri arasında momentum rotasyonunu son bir yıl için geri test eder.

Kripto seçeneği BTC dominansına göre geçiş yapar. Dominans için, altcoinlerin BTC cinsinden eşit ağırlıklı endeksi vekil olarak kullanılır.
- Dominans düşüyor ve altcoin piyasası yükselişteyse son 60 günün en güçlü altcoinleri tutulur.
- Değilse BTC 50 günlük ortalamasının üstündeyse BTC tutulur.
- O da değilse nakitte (USDT) beklenir.
- Bugünkü gerçek BTC dominansı CoinGecko'dan bilgi olarak gösterilir.
- Analiz: RAPOR.md bölüm 12.
- **Kural:** Her hafta (veya ay) son 6 ayda (veya 1 ya da 3 ayda) en çok yükselen K hisse eşit ağırlıkla tutulur. Yalnızca alım yapılır, açığa satış yoktur.
- **Karşılaştırma:** Aynı hisselerin eşit ağırlıkla alınıp tutulduğu sepet.
- **Gösterilenler:** Bugünkü sıralama ve sonraki dengelemede yapılacak işlem (Tut / Al / Sat).
- **Dip payı (varsayılan açık):** Sert düşüşten sonra RSI 30'un altından dönen ve zirvesinden en çok düşmüş hisse ayrı bir pay alır; en fazla 30 gün tutulur.
- **Hacim onayı (isteğe bağlı):** Momentum seçimini OBV'si yükselen hisselerle sınırlar. Hacim verisi `fetch_markets.py` tarafından yalnızca hisseler için (`vol`) kaydedilir.
- **Test süresi:** son 1, 2, 3 ya da 5 yıl. Hisselerde 7 yıllık geçmiş dosyaları, kriptoda Binance günlük mumları kullanılır.
- **Varsayılan ayar:** 6 ay, 2 hisse, haftalık, dip payı açık. 3 yıllık analizle seçildi: `analysis/xrp/RAPOR.md` bölüm 10 ve 11.

## Yayınlama (GitHub Pages)

1. GitHub'da yeni bir depo açın ve bu klasörün içeriğini `main` dalına gönderin:
   ```bash
   git init -b main
   git add .
   git commit -m "Piyasa Pulsu"
   git remote add origin https://github.com/<kullanici>/<depo>.git
   git push -u origin main
   ```
2. Depoda **Settings → Pages → Build and deployment → Source** ayarını **GitHub Actions** yapın.
3. **Actions** sekmesinde "Veriyi güncelle ve yayınla" iş akışının çalıştığını görün. İlk çalıştırmayı **Run workflow** ile elle de başlatabilirsiniz.
4. Site `https://<kullanici>.github.io/<depo>/` adresinde yayına girer.

İş akışı her `main` gönderiminde ve zamanlanmış aralıklarla veriyi yeniden çeker. Bir sembol alınamazsa yayındaki son değeri korur ve tabloda "eski" etiketiyle gösterir.

> **Not:** GitHub, zamanlanmış iş akışlarını yoğunluğa göre birkaç dakika geciktirebilir. Ayrıca 60 gün boyunca hiç commit almayan depolarda zamanlanmış iş akışlarını durdurur; bu durumda Actions sekmesinden yeniden etkinleştirmeniz gerekir.

## Yerelde çalıştırma

```bash
python scripts/fetch_markets.py      # data/markets.json ve data/hist/ üretir
python -m http.server 8000           # http://localhost:8000
```

`index.html` dosyasını doğrudan çift tıklayarak (`file://`) açmayın; tarayıcı yerel JSON dosyasını okumayı engeller.

## Özelleştirme

- **Sembol eklemek veya çıkarmak:** `scripts/fetch_markets.py` içindeki `GROUPS` listesini düzenleyin. Yahoo sembollerini kullanın: BIST için `.IS` eki (`SASA.IS`), döviz için `=X` (`USDTRY=X`), vadeliler için `=F` (`GC=F`).
- **Bot stratejileri:** `assets/bot.js` içindeki `STRATEGIES` nesnesine yeni bir strateji ekleyebilirsiniz.
- **Kripto listesi, öne çıkan kartlar ve şerit:** `assets/app.js` başındaki `COINS`, `HERO` ve `TAPE` dizilerini düzenleyin.
- **Güncelleme sıklığı:** `.github/workflows/pages.yml` içindeki `cron` satırlarını değiştirin.

## Dosya yapısı

```
index.html                    Sayfa
assets/style.css              Stil (açık/koyu tema)
assets/app.js                 Uygulama: veri yükleme, tablo, grafik, canlı akış, çevirici
assets/bot.js                 Al-Sat Botu: göstergeler, stratejiler, işlem motoru, öğrenen bot
assets/signals.js             Varlığa özel sinyaller (BIMAS, ASELS, BTC, ETH, XRP)
assets/rotation.js            Rotasyon: hisselerde momentum, kriptoda BTC dominansına göre geçiş
analysis/xrp/                 Çevrimdışı XRP analizi (betikler + RAPOR.md; siteye yayınlanmaz)
data/markets.json             Actions tarafından üretilen veri (depodaki kopya örnektir)
scripts/fetch_markets.py      Veri toplayıcı (yalnızca Python standart kütüphanesi)
.github/workflows/pages.yml   Veri güncelleme ve Pages yayını
```

## Uyarı

Veriler bilgilendirme amaçlıdır, gecikmeli olabilir ve yatırım tavsiyesi değildir. Yahoo Finance verisi resmî bir API değildir; kullanım koşulları değişebilir.
