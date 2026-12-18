# XRP/USDT: Strateji ve zaman dilimi analizi (17 Aralık 2025 → 17 Aralık 2026, 3 yıllık doğrulamayla)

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

## 4. Üç yıllık doğrulama (17.12.2023 → 17.12.2026)

İlk analiz tek bir düşüş yılına dayanıyordu. Bulguların başka piyasa koşullarında da geçerli olup olmadığını görmek için her yılı ayrı bir test penceresi olarak çalıştırdım. Her pencereden önce, sayfadaki ön eğitim gibi, botun 1 yıl geleceği görmeden öğrenmesine izin verdim.

**Veri:**
- XRP: 15 dakikalık mumlar.
- BTC, ETH, SOL: 1 saatlik mumlar.
- Günlük veri: 14 hisse, endeks, döviz ve emtia (Yahoo, 5 yıl).
- Dönem: Kasım 2022'den bugüne.

Bu üç yıl, üç farklı piyasa rejimini kapsıyor:

| Al-tut | 2024 | 2025 | 2026 |
|---|---|---|---|
| XRP | **+%301** | −%22 | −%62 |
| BTC | +%151 | −%17 | −%50 |
| ETH | +%79 | −%26 | −%54 |
| SOL | +%193 | −%40 | −%58 |

### Zaman dilimi: sonuç değişmedi, 8 saat öne çıktı

XRP'de 34 stratejinin 3 yıllık birleşik getirisinin medyanı:

| | 15 dk | 1 sa | 4 sa | 8 sa | 12 sa | 1 gün |
|---|---|---|---|---|---|---|
| Medyan | −%97 | −%1 | +%27 | +%51 | +%44 | +%52 |

- 15 dakika her yıl yıkıcı oldu. Kaufman ER, 3 yılın hepsinde ve her periyotta 0,29 ile 0,35 arasında kaldı.
- Yalnızca alım yapan tek bir sabit strateji, XRP'de 3 yılın hepsinde kârlı olamadı. Bunu başaran tek yapılandırma 1 günlük mumdaki 34 stratejiden biriydi.
- Her yılın kazananı farklıydı. 3 yılda en iyi birleşik sonuçlar:
  - 12 saatte Bollinger 20/2,5: +%237 (yıllar: +59 / +156 / −18).
  - 8 saatte EMA 9/21 + ER > 0,4: +%224 (yıllar: +305 / −11 / −10).

### Öğrenen bot: kripto profili (V7, ER > 0,4) üç yılda da doğrulandı

Ortalama 3 yıllık birleşik getiri, 4 coinde (XRP, BTC, ETH, SOL):

| Mum | Eski sayfa (V0) | **V7 kripto profili** | V7 en kötü coin | V7 en büyük düşüş (aralık) |
|---|---|---|---|---|
| 1 saat | −%88 | −%42 | −%68 | −%21 … −%51 |
| 4 saat | −%50 | +%17 | −%23 | −%22 … −%35 |
| **8 saat** | +%11 | **+%100** | **+%5** | **−%15 … −%19** |
| 12 saat | %0 | +%82 | −%18 | −%14 … −%30 |
| 1 gün | +%10 | +%54 | +%3 | −%15 … −%38 |

- **8 saatte dört coin de 3 yılda kârlı.** XRP'nin yılları +%132 / +%24 / +%13, 3 yılda **+%225**; aynı dönemde al-tut +%18. Bu nedenle sayfadaki varsayılan mum **4 saatten 8 saate** alındı.
- **1 saat her coinde zararlı.** Seçicide "komisyon ağır basar" uyarısı eklendi.

Kapı ve çıkış alternatifleri de denendi. Kripto, 4–12 saat, 12 coin × periyot kombinasyonu:

| Varyant | Yıllık ort. 2024 / 2025 / 2026 | 3y ort. | Ort. en büyük düşüş | V0'dan iyi | Kârlı yıl |
|---|---|---|---|---|---|
| V0 eski sayfa | +81 / −26 / −41 | −%13 | −%55 | — | 13/36 |
| V2 kapısız | +72 / −23 / −13 | +%11 | −%45 | 10/12 | 15/36 |
| **V7 ER > 0,4 (seçilen)** | +38 / **+10 / +5** | **+%66** | −%22 | **12/12** | **25/36** |
| V7 ER > 0,3 | +42 / −1 / −4 | +%39 | −%30 | 10/12 | 16/36 |
| V7 ER > 0,5 | +24 / +13 / +7 | +%57 | −%18 | 12/12 | 24/36 |
| ER > 0,4 yalnız giriş (kapı çıkışı yok) | +65 / −5 / −1 | +%57 | −%31 | 12/12 | 21/36 |
| ER > 0,4 giriş, KAMA altı çıkış | +48 / −2 / −2 | +%46 | −%27 | 10/12 | 20/36 |

V7 ER > 0,4 en dengeli seçenek oldu, ancak bir bedeli var. Yükseliş yılında (2024) al-tutun çok gerisinde kalıyor: ortalama +%38'e karşı al-tut +%181. Kapı, düşüşten korunmak için yükselişin bir kısmını kaçırıyor.

### Günlük piyasa profili (V2) de doğrulandı

14 varlık, 3 yıl:

| Varyant | 3y medyan | 3y ort. | Ort. en büyük düşüş | V0'dan iyi | Kârlı yıl |
|---|---|---|---|---|---|
| V0 eski sayfa | +%19 | +%25 | −%25 | — | 27/42 |
| **V2 kapısız (seçilen)** | **+%32** | +%38 | −%20 | 9/14 | **32/42** |
| V5 kapısız + ML Kaufman özellikleri | +%24 | +%44 | −%21 | 10/14 | 31/42 |
| V7 ER > 0,4 | +%6 | +%11 | −%11 | 3/14 | 26/42 |

## 5. Zarar durdur (SL) ve kâr al (TP): hangi değerler işe yarardı? (3 yıl)

**Kapsam:**
- Zaman: Her test yılı ayrı (2024–2026).
- Değerler: SL %3–%25, TP %5–%100 ve iz süren stop %5–%30, tüm kombinasyonlarıyla.
- Kontrol, sayfadaki gibi mum kapanışında yapıldı. Risk çıkışından sonra yeni alım için sinyalin "al" dışına çıkması gerekiyor.
- Öğrenen bot için ayrıca gerçek borsa emri gibi mum içi en düşük/en yüksek değerle tetiklenen sürüm de denendi.
- Betikler: `sltp.mjs`, `sumsltp.mjs`, `strat_sltp.mjs`.

### Öğrenen bot: SL/TP neredeyse hiç katkı sağlamıyor

Kripto, 8 saat, 4 coin; 3 yıllık birleşik getiri:

| Ayar | Medyan | Ortalama | En kötü coin | Ort. en büyük düşüş |
|---|---|---|---|---|
| **SL/TP yok (varsayılan)** | +%94 | **+%100** | +%5 | −%18 |
| SL %3 | +%94 | +%92 | +%5 | −%19 |
| SL %10 ve üstü | +%94 | +%100 | +%5 | −%18 (hiç tetiklenmedi) |
| TP %10 | +%63 | +%36 | −%2 | −%12 |
| TP %20 | +%103 | +%86 | +%19 | −%15 |
| TP %50 | +%94 | +%102 | +%5 | −%18 |
| İz süren %5 | +%80 | +%55 | +%6 | −%20 |

- **Neden etkisiz:** Bot zaten Kaufman kapısı kapanınca ya da oy düşünce çıkıyor. Ortalama bir işlem SL seviyesine inmeden kapanıyor.
- **Sıkı SL zararlı:** Gerçek emir gibi mum içinde tetiklenince SL %3, 3 yıllık ortalamayı %100'den %38'e düşürüyor; fitiller stopu sürekli patlatıyor.
- **TP %20 bir takas:** Medyanı, en kötü coini ve düşüşü iyileştirdi, ama 2024 yükselişindeki büyük kazançları kestiği için ortalamayı düşürdü (+%53 yerine +%36). 4–12 saatin tamamında 12 kombinasyonun yalnızca 7'sinde yalın bottan iyi.
- **Öneri:** SL 0 ya da yalnızca felaket sigortası olarak %15–20; TP 0 ya da %50.

Günlük piyasa profilinde (14 varlık) de etki küçük. En iyi seçenek SL %5 oldu: medyan +%32 yerine +%35; 14 varlığın 4'ünde yalın bottan iyi.

### Sabit stratejiler (Geri test modu): sıkı zarar durdur işe yarıyor, kâr al zarar veriyor

Sayfadaki 7 strateji × 4 coin × 4/8 saat = 56 kombinasyon; 3 yıllık birleşik getiri:

| Ayar | Medyan | Ort. en büyük düşüş | Yalından iyi getiri | Daha az düşüş |
|---|---|---|---|---|
| SL/TP yok | −%10 | −%49 | — | — |
| **SL %3** | **+%4** | **−%42** | **34/56** | **45/56** |
| SL %5 | −%4 | −%44 | 33/56 | 41/56 |
| SL %10 | −%8 | −%47 | 25/56 | 24/56 |
| TP %10 | −%36 | −%49 | 8/56 | 19/56 |
| TP %50 | −%18 | −%48 | 10/56 | 10/56 |

- **Trend stratejileri** (SMA, KAMA, EMA + ER, Karma skor): Sıkı SL (%3–%5) belirgin iyileştiriyor. Mum kapanışında tetiklenen stop ve ardından "trend sıfırlanana kadar bekle" kuralı, sahte kırılımlardan erken çıkmayı sağlıyor.
- **TP trendleri kesiyor:** Neredeyse her stratejide getiriyi düşürdü.
- **İstisna, RSI (ortalamaya dönüş):** Küçük TP (%5) yardımcı oldu.

XRP, 8 saat; yalın ve en iyi SL/TP (yıllar 2024 / 2025 / 2026):

| Strateji | Yalın, 3 yıl | En iyi ayar | 3 yıl | Yıllar | En büyük düşüş |
|---|---|---|---|---|---|
| EMA 9/21 + Kaufman ER | +%101 | SL %3 | **+%195** | +291 / −21 / −5 | −%38 (yalın −%46) |
| Kaufman KAMA | +%73 | SL %3 | +%139 | +195 / −24 / +7 | −%40 (yalın −%47) |
| MACD | +%133 | SL/TP yok | +%133 | +196 / +27 / −38 | −%47 |
| SMA 9/21 | +%25 | SL %5 | +%88 | +222 / −19 / −28 | −%41 (yalın −%53) |
| Karma skor | −%5 | SL %3 | +%82 | +151 / −14 / −15 | −%40 (yalın −%62) |
| RSI | −%23 | TP %5 | +%64 | +27 / +101 / −36 | −%39 (yalın −%51) |
| Bollinger | +%15 | SL/TP yok | +%15 | +20 / +20 / −20 | −%36 |

**Dikkat:**
- **Geriye dönük seçim:** "En iyi ayar" sütunu sonradan, 49 kombinasyon arasından seçildi; bu iyimser bir yanlılık. Daha güvenilir sinyal, 56 kombinasyonun genel tablosu: orada SL %3 çoğunlukta kazandırdı.
- **Kapanışta kontrol:** Stop mum kapanışında kontrol edildiği için 8 saatlik mumda gerçekleşen zarar %3'ü aşabilir.
- **Canlı mod farkı:** Canlı modda kontrol her fiyat güncellemesinde yapılıyor; sıkı stop orada daha sık tetiklenir ve sonuç daha kötü olabilir.

## 6. Fibonacci geri çekilme seviyeleri (3 yıl)

**Kurallar (nedensel; t anında yalnızca o ana kadarki veri kullanılır):**
- **Salınım:** Son N mumun en yüksek değeri H, en düşük değeri L. L, H'den önce oluştuysa yapı "yükseliş" sayılır. Seviye(r) = H − r·(H − L).
- **"Destek buldu, al":** Fiyat son 3 mumda 0,382 / 0,5 / 0,618 seviyesine indi ve şimdi seviyenin üstünde, H'nin altında kapandı.
- **Zarar durdur:** Kapanış 0,786 seviyesinin altına inerse.
- **Çıkış seçenekleri:**
  - `tp`: önceki tepede (H) sat.
  - `fail`: **H'yi kapanışta aşamazsa sat**; aşarsa tut, sonra H'nin altına dönünce ya da 1,618 uzantıya ulaşınca sat.
  - `ext`: 1,618 uzantıda sat.
- **Taranan değerler:** N = 50 / 100 / 200 mum, 3 seviye, 3 çıkış, 4 / 8 / 12 / 24 saatlik mum.
- **Betikler:** `fib.mjs`, `fibtest.mjs`, `fibsum.mjs`.

### Tek başına strateji olarak: zayıf

| | 3 yıllık medyan | Her yıl kârlı | Ort. en büyük düşüş |
|---|---|---|---|
| Kripto, 432 yapılandırma | **−%15** | 19/432 | −%41 |
| Kripto al-tut (aynı dönem, medyan) | +%4 | — | — |
| Kripto öğrenen bot, 8 saat (karşılaştırma) | **+%94** | 4 coinde de | −%18 |
| Günlük 14 varlık, 378 yapılandırma | %0 | 42/378 | −%18 |
| Günlük al-tut (medyan) | +%77 | — | — |

- **XRP, 8 saat:** 27 Fibonacci yapılandırmasının **hiçbiri** 3 yılda kâr etmedi (medyan −%61). En iyisi 0,618 + "aşamazsa sat" oldu: −%25 (yıllar +1 / +1 / −26).
- **Kriptoda en iyi seviye 0,618:** Daha sığ seviyelerde alınca düşüş devam etti; 0,382'de kazanma oranı %50, ama kayıplar büyük.
- **Hisselerde en iyi seviye 0,382:** Yükselen hisseler sığ geri çekiliyor. Yine de al-tutun çok gerisinde kaldı.
- **"Aşamazsa sat" (`fail`), "tepede sat" (`tp`) ile neredeyse aynı;** 1,618 uzantıyı beklemek (`ext`) en kötüsü.

### Öğrenen bota eklenince: iyileştirme yok

| Varyant | Kripto 4–12 sa medyan | Kripto 8 sa ort. | Günlük medyan |
|---|---|---|---|
| **Temel profil (mevcut)** | **+%48** | **+%100** | **+%32** |
| + Fib uzmanı (0,618) | +%45 | +%93 | +%19 |
| + 2 Fib uzmanı (0,382 ve 0,618) | +%37 | +%84 | +%21 |
| + Fib ML özellikleri (salınımdaki konum, yön, en yakın seviyeye uzaklık) | +%52 | +%101 | +%28 |
| + **"Direnci (önceki tepeyi) aşamazsa sat"** | **+%21** | **+%44** | +%25 |

- **Fib uzmanı:** Bot ona düşük güven vermeyi öğreniyor; sonuç değişmiyor ya da biraz kötüleşiyor.
- **Fib ML özellikleri:** Kripto medyanında küçük bir artış var, ama ortalama ve en kötü durum kötüleşti; tutarlı değil.
- **"Önceki tepeyi aşamazsa sat" açıkça zararlı:** Kazançların büyük kısmı tepenin aşıldığı kırılımlardan geliyor. Bu kural, tepeye yaklaşan her yükselişi orada kesiyor.

**Sonuç:** Bu 3 yılda Fibonacci seviyeleri XRP ve diğer coinlerde öngörü gücü göstermedi. Sayfadaki bota eklenmedi.

## 7. Diğer fikirler: pozisyon büyüklüğü, BTC filtresi, üst periyot onayı, rotasyon (3 yıl)

İlk üç fikir öğrenen botun mevcut profillerine ek olarak denendi. Testler, 2024–2026 yıllarının her biri ayrı, 1 yıllık ön eğitimle yapıldı. Betikler: `mtf.mjs`, `ideasum.mjs`, `rotation.mjs`; varyantlar `learnsim.mjs` içinde `SET=ideas`.

Kripto, 8 saat, 4 coin; 3 yıllık birleşik getiri:

| Fikir | Medyan | Ortalama | En kötü | Ort. en büyük düşüş | Yıllık getiri / düşüş | Temelden iyi |
|---|---|---|---|---|---|---|
| Temel profil | +%94 | +%100 | +%5 | −%18 | 1,64 | — |
| 1. Oynaklık hedefi %60 | +%90 | +%85 | +%5 | −%15 | 1,73 | 1/4 |
| 1. Oynaklık hedefi %80 | +%94 | +%94 | +%5 | −%17 | 1,65 | 2/4 |
| 2. BTC > KAMA (yalnız giriş) | +%94 | +%100 | +%5 | −%18 | 1,64 | 1/4 |
| 2. BTC > KAMA (giriş ve çıkış) | +%79 | +%67 | +%5 | −%18 | 1,60 | 0/4 |
| 3. Günlük > KAMA (giriş) | +%91 | +%109 | +%6 | −%17 | 1,77 | 3/4 |
| **3. Günlük > SMA50 (giriş)** | **+%117** | **+%121** | +%6 | −%18 | **1,98** | **3/4** |
| 3. Haftalık > KAMA (giriş) | +%67 | +%55 | +%10 | −%17 | 1,25 | 1/4 |

4–12 saatin tamamında (12 kombinasyon), günlük > SMA50:
- Medyan +%48'den +%55'e, ortalama +%66'dan +%76'ya çıktı.
- En kötü sonuç −%23'ten −%14'e iyileşti.
- 12 kombinasyonun 8'inde temel profilden iyi.
- Üç yılın her birinde ortalamayı artırdı.

**Bulgular:**
- **Bot zamanın yalnızca ~%8'inde pozisyonda.** Kaufman kapısı çok seçici. Bu yüzden oynaklığa göre pozisyon büyüklüğü neredeyse hiçbir şeyi değiştirmiyor; getiri ve düşüş birlikte azalıyor. Hisse profilinde de etkisiz.
- **BTC filtresi kendi kapısıyla örtüşüyor.** Girişte nötr; çıkışa da uygulanınca zararlı.
- **Günlük trend onayı (yalnızca yeni alımı engeller) tutarlı bir iyileştirme.** KAMA ve SMA50 sürümlerinin ikisi de aynı yöne gitti. Sayfadaki kripto profiline **günlük kapanış > 50 günlük ortalama** olarak eklendi. Sayfa sonuçları simülasyonla aynı: son yılda XRP +%21, SOL +%17, BTC +%6, ETH +%2.
- **Uyarı:** Bu seçim 11 varyant arasından yapıldı. Etki orta büyüklükte ve hafif bir seçim yanlılığı içerir.

### 4. Coinler arası momentum rotasyonu (ayrı strateji)

Her hafta son L günün en güçlü 1 ya da 2 coini tutuldu; getirisi negatifse yerine nakit. 16 yapılandırma denendi.

- **3 yılda 16 yapılandırmanın hepsi kârlı** (medyan +%113). Aynı dönemde 4 coin eşit ağırlıklı al-tut −%4.
- En iyisi, 28 gün ve en güçlü 1 coin: +%250 (yıllar +294 / +17 / −24).
- Ancak **hiçbiri her yıl kârlı değil** ve en büyük düşüşler **−%37 ile −%65** arasında. Öğrenen botta bu −%15 ile −%19 arasında.
- **Sonuç:** Getirisi öğrenen botla benzer, riski 2–3 kat fazla. Yükseliş yıllarında çok güçlü, düşüşte zayıf. Sayfaya eklenmedi; ayrı bir "portföy rotasyonu" oyunu olarak eklenebilir.

## 8. Kademeli alım ve parçalı satış (3 yıl)

Sayfadaki güncel profiller (kripto: Kaufman kapısı ve günlük trend onayı) ile, para yönetiminin tek başına etkisi ölçüldü.

**Kurallar:**
- **Kademeli alım:** Ağırlıklı oya göre hedef pozisyon. Örnek: oy %55 → sermayenin 1/3'ü, %65 → 2/3'ü, %75 → tamamı.
  - "Azaltır" sürümü: oy düşünce pozisyonu da küçültür.
  - "Yalnız ekler" sürümü: yalnızca ekleme yapar.
- **Kısmi kâr al / zarar kes:** Ortalama maliyete göre eşik aşılınca pozisyonun bir kısmı satılır. Kısmi satıştan sonra, oy yeniden %55'in altına inip yükselmeden ekleme yapılmaz.
- Betikler: `partial.mjs`, `votepower.mjs`.

Kripto, 8 saat, 4 coin; 3 yıllık birleşik getiri:

| Kural | Medyan | Ortalama | En kötü | Yıllar (ort.) 2024 / 2025 / 2026 | Ort. en büyük düşüş | Yıllık getiri / düşüş |
|---|---|---|---|---|---|---|
| **Temel: hepsi ya da hiç** | **+%117** | **+%121** | +%6 | +54 / +24 / +11 | −%18 | **1,98** |
| Kademe 1/3-2/3-tam (55/65/75), azaltır | +%105 | +%107 | +%6 | +49 / +22 / +10 | −%17 | 1,73 |
| Kademe 1/3-2/3-tam (55/70/85), azaltır | +%85 | +%106 | +%3 | +48 / +22 / +9 | −%16 | 1,56 |
| Kademe 1/3-2/3-tam (55/65/75), yalnız ekler | +%118 | +%107 | +%9 | +50 / +23 / +9 | −%18 | 1,89 |
| Kademe yarım-tam (55/70), yalnız ekler | +%118 | +%115 | +%6 | +52 / +24 / +10 | −%17 | 1,98 |
| Kısmi kâr al: +%10'da yarısı | +%69 | +%60 | +%3 | +20 / +22 / +8 | −%15 | 1,44 |
| **Kısmi kâr al: +%20'de yarısı** | +%108 | +%88 | **+%14** | +30 / **+29** / +11 | −%17 | 1,62 |
| Kâr merdiveni: +%10'da 1/3, +%20'de 1/3 | +%82 | +%71 | +%8 | +24 / +25 / +9 | −%16 | 1,51 |
| Kısmi zarar kes: −%5'te yarısı | +%81 | +%111 | +%6 | +47 / +24 / +11 | −%18 | 1,35 |
| Kısmi zarar kes: −%10'da yarısı | Temelle aynı (hiç tetiklenmedi) | | | | | |
| Kademe + kâr al %20 + zarar kes %10 | +%97 | +%82 | +%14 | +29 / +28 / +10 | −%15 | 1,56 |

**Bulgular:**
- **Kademeli alım kârı artırmadı.** Oy gücü, sonraki getiriyi sırayla öngörmüyor: 8 saatte, sonraki 6 mumun getirisi oy kademeleri arasında tutarsız. Üstelik kapı açıkken oy çoğunlukla zaten %75'in üzerinde (gözlemlerin ~%75'i), yani kademeli kural çoğu zaman tam pozisyona denk geliyor. Fark yalnızca trend başlangıçlarındaki eksik pozisyon oluyor, o da kazancı azaltıyor.
- **Kısmi kâr al bir takas.** +%20'de yarısını satmak:
  - Yatay ve düşüş yıllarını iyileştirdi (2025: +%24 → +%29) ve en kötü coini +%6'dan +%14'e çıkardı.
  - Ama 2024 yükselişinde kazancı neredeyse yarıya indirdi (+%54 → +%30). Ortalama ve risk/getiri oranı düştü.
  - +%10 eşiği açıkça kötü.
- **Kısmi zarar kes etkisiz ya da zararlı.**
  - −%10 eşiği hiç tetiklenmedi; bot zaten Kaufman kapısıyla erken çıkıyor.
  - −%5'te yarısını satmak medyanı +%117'den +%81'e düşürdü.
- **Günlük hisse/endeks profili:** Hiçbir kural temeli belirgin geçmedi. Kâr merdiveni 14 varlığın 9'unda biraz daha iyi, ama ortalama getiriyi düşürdü (+%38 → +%32).
- **Sonuç:** Sayfadaki varsayılan "hepsi ya da hiç" olarak kaldı. Kısmi kâr al (+%20'de yarısı), daha düzgün bir sermaye eğrisi isteyen kullanıcı için anlamlı bir seçenek olabilir; ancak beklenen getiriyi düşürür.

## 9. Al-tutu yenmek: yükselen hisselerde bot neden geride kalıyor? (3 yıl)

**Çıkış noktası:** BIMAS'ta öğrenen bot (1 yıl, ön eğitim açık) +%4,7 getirdi; aynı dönemde al-tut +%40. 3 yıllık testte de durum aynıydı:

| BIMAS | 2024 | 2025 | 2026 |
|---|---|---|---|
| Bot | +%5 | −%32 | +%10 |
| Al-tut | +%60 | +%10 | +%40 |

Bot zamanın yalnızca ~%45'inde pozisyondaydı.

**Neden:** Yalnızca alım yönlü bir zamanlama stratejisi, dışarıda kaldığı her gün yükselişi kaçırır ve her giriş-çıkışta komisyon öder. Sürekli yükselen bir hissede al-tutu geçmesi için düşüşleri neredeyse kusursuz öngörmesi gerekir. Bot ayrıca "Nakit" uzmanına güvenmeyi öğrendiği için temkinli davranıyordu.

**Test edilenler** (14 günlük varlık; betikler: `beatbh.mjs`, `beatsum.mjs`; varyantlar `learnsim.mjs` içinde `SET=beat`):
- **Öğrenen bot varyantları:**
  - A: "Al ve tut" uzmanı
  - B: "Varsayılan yatırımda" eşikleri (alım %50, satış ancak oy %30 veya %20'ye inince)
  - Nakit uzmanını kaldırmak
  - SMA200 trend uzmanı
- **Kural tabanlı trend stratejileri:** fiyat > SMA200 / SMA100, altın kesişim, KAMA(50), yükselişte dip alma (RSI2).
- **Çekirdek + uydu:** Sermayenin yarısı hep al-tut, yarısı bot.

**Sağlamlık testi:** 14 varlık × 3 yıl × 4 farklı başlangıç tarihi = 168 deneme, yıllık ortalamalar:

| Strateji | Ort. yıllık getiri | Al-tutu geçtiği deneme | Eski profilden iyi | Yükselişin yakalanan payı | Ort. en büyük düşüş |
|---|---|---|---|---|---|
| Al-tut | +%30,5 | — | — | %100 | −%22,1 |
| Eski günlük profil (Nakit uzmanı, %55 / %45) | +%12,0 | 32/168 | — | %40 | −%16,2 |
| A: + Al-tut uzmanı | +%12,8 | 29/168 | 92/168 | %47 | −%18,0 |
| B2: alım %50, satış %20 | +%15,5 | 30/168 | 98/168 | %55 | −%19,3 |
| **A + B2, Nakitsiz (yeni profil)** | **+%19,7** | 32/168 | **109/168** | **%68** | −%21,1 |
| A + B2 + SMA200 uzmanı | +%20,1–20,2 | 33–36/168 | 98–101/168 | %71 | −%21 |

Kural tabanlı stratejiler ve çekirdek + uydu (3 yıllık birleşik; ortalama 14 varlık):
- Al-tut: +%111.
- Fiyat > SMA200: +%83, düşüş −%18,5 (al-tut −%22,3); 14 varlığın 3'ünde al-tutu geçti.
- Çekirdek %50 + bot: +%72.
- Yükselişte dip al: +%15 (zamanın %11'inde pozisyonda).

**Tek varlıkta sonuç büyük ölçüde şans:** Başlangıç tarihini birkaç hafta kaydırmak, BIMAS'ın bir yıllık sonucunu eski profilde −%29 ile +%29, yeni profilde −%9 ile +%36 arasında değiştirdi. Sayfadaki tek bir çalıştırma bu yüzden kesin bir yargı vermez; ortalamalara bakmak gerekir.

**Sonuç:**
- **Bu dönemde test edilen hiçbir yalnızca-alım stratejisi, yükselen hisselerde ortalamada al-tutu geçmedi.** En iyi kural tabanlı strateji (fiyat > SMA200) yükselişin ~%83'ünü yakalayıp düşüşü biraz azalttı.
- **Sayfadaki günlük profil "varsayılan olarak yatırımda" yapıldı:** Nakit yerine "Al ve tut" uzmanı; alım %50, satış ancak oy %20'ye inince. Ortalama yıllık getiri +%12'den +%20'ye, yükselişin yakalanan payı %40'tan %68'e çıktı.
  - **Bedeli:** Ortalama en büyük düşüş −%16'dan −%21'e çıktı; al-tutun −%22'sine yaklaştı.
- **Kripto profili değişmedi:** Bu varyantlar kriptoda etkisiz kaldı; orada Kaufman kapısı belirleyici.
- **Al-tutu gerçekten geçmenin yolları** (henüz sayfada yok):
  - Düşüş yıllarında açığa satış (kriptoda gösterildi).
  - Varlıklar arası rotasyon: tek bir hisseyi zamanlamak yerine güçlü hisseye geçmek.
  - Kaldıraç (riskli).

## 10. Hisseler arası rotasyon (yalnızca alım, açığa satış yok)

**Kural:** Her dengeleme gününde seçilen hisselerin son L işlem günündeki getirisi hesaplanır. En güçlü K hisse eşit ağırlıkla tutulur, diğerleri satılır.
- Karar o günün kapanışına kadarki veriyle verilir.
- Komisyon %0,11, el değiştiren tutar üzerinden.
- Karşılaştırma: aynı hisselerin eşit ağırlıklı al-tut sepeti.

Betikler:
- `stockrot.mjs`: Rotasyon motoru.
- `stockrot_test.mjs`: 72 ayar × 12 pencere (3 yıl × 4 farklı başlangıç).
- `stockrot_subsets.mjs`: Kullanıcı yalnızca bazı hisseleri seçerse diye 150 rastgele 5'li sepet.

**Tüm evren** (yıllık ortalama, 12 pencere):

| | BIST (15 hisse) | ABD (10 hisse) |
|---|---|---|
| Eşit ağırlıklı sepet al-tut | +%22,6 (DD −%20) | +%30,6 (DD −%19) |
| Endeks | +%12,4 | +%16,8 |
| 6 ay momentum, 1 hisse, haftalık | **+%89,4** (DD −%26; 10/12 pencerede sepeti geçti) | +%30,1 (DD −%41) |
| **6 ay momentum, 2 hisse, haftalık (sayfa varsayılanı)** | **+%35,7** (DD −%23; 8/12; endeksi 11/12) | +%25,8 (DD −%36); sepetin gerisinde |
| 1 ay momentum, 1 hisse, haftalık | +%5,4 (DD −%36) | +%65,9 ama 2026'da −%39 (DD −%31) |
| 72 ayarın medyanı | +%15,3 | +%26,6 |

**Rastgele 5'li sepetler** (150 sepet × 6 pencere, yıllık ortalama):

| Ayar | BIST rotasyon / sepet | ABD rotasyon / sepet |
|---|---|---|
| 6 ay, 1 hisse, haftalık | +%38,3 / +%21,1 (DD −%32 / −%23) | +%34,0 / +%30,8 (DD −%37 / −%21) |
| 6 ay, 2 hisse, haftalık | +%24,1 / +%21,1 (sepeti geçme %54) | +%36,8 / +%30,8 (%47) |
| 3 ay, 1 hisse, haftalık | +%16,8 / +%21,1 | +%24,7 / +%30,8 |

**Bulgular:**
- **Uzun momentum (6 ay) en sağlam seçim.** 1 ve 3 aylık momentum, yön değiştiren piyasada geç kalıp zarar etti.
- **BIST'teki büyük fark çoğunlukla 2025'ten geliyor.** ASELS o yıl +%210 yaptı; rotasyon onu yakaladı. Tek bir hisse tutmak böyle bir yıldan en çok yararlanır, ama sonuç bir iki hisseye bağlıdır ve düşüşler daha derindir. Bu yüzden sayfa varsayılanı 2 hisse.
- **Mutlak momentum filtresi** (getirisi negatifse nakit) ve **endeks 200 günlük ortalama filtresi** düşüşü biraz azalttı ama getiriyi ortalamada düşürdü; sayfaya eklenmedi.
- **Rotasyon her yıl ve her piyasada kazanmaz.** ABD'de 2026'da öncü hisseler el değiştirince sepetin gerisinde kaldı. ABD'nin 10 hissesinin tamamında varsayılan ayar 3 yıllık ortalamada da sepetin gerisinde (+%25,8'e karşı +%30,6); rastgele 5'li ABD sepetlerinde ise önde (+%36,8'e karşı +%30,8). En iyi ABD ayarı (1 ay, 1 hisse) yalnızca 2024-25'teki yapay zekâ yükselişini yakaladığı için önde; 2026'da −%39. Bu yüzden ABD sonucu kararsız.
- **BIST'te rotasyon sağlam biçimde önde.** Tek hisse zamanlamasının (bölüm 9) aksine, BIST'te ortalamada al-tutu geçebilen tek yaklaşım bu oldu.

**Sayfa:** "Hisse Rotasyonu" bölümü (`assets/rotation.js`).
- Kullanıcı BIST ya da ABD hisselerinden istediklerini seçer.
- Süreyi (1/3/6 ay), tutulacak hisse sayısını ve dengeleme sıklığını ayarlar.
- Son bir yılın sonucunu eşit ağırlıklı sepetle karşılaştırır.
- Bugünkü sıralamayı ve sonraki dengelemede yapılacak işlemi (Tut / Al / Sat) gösterir.

## 11. Sert düşüşte dipten dönüş ve hacim stratejileri

Veri: 25 hisse (15 BIST + 10 ABD), günlük açılış/yüksek/düşük/kapanış ve hacim. `yahoo5y.py` artık hacmi de kaydediyor. Test: 3 yıl × 4 başlangıç = 300 deneme. İşlemler gün kapanışında, komisyon %0,11.

**Tek hissede kurallar** (`dipvol.mjs`), yıllık ortalama:

| Kural | Getiri | DD | Düşen yıllarda (al-tut −%12,4) | Yatırımda |
|---|---|---|---|---|
| Al-tut | +%25,0 | −%28,9 | −%12,4 | %100 |
| Fiyat > SMA200 | +%14,1 | −%25,8 | −%15,7 | %71 |
| **DIP2: RSI14 30'un altından dönüşte al, RSI > 70 veya 30 gün sonra sat** | +%7,5 | **−%10,2** | **+%5,4** | %15 |
| DIP1: Zirveden −%25, 10 gün zirvesini aşınca al | +%1,9 | −%5,4 | −%0,1 | %9 |
| DIP3: Hacim patlamalı sert düşüş günü sonrası dönüş | +%0,3 | −%5,8 | −%1,4 | %6 |
| DIP5: SMA200 üstünde RSI2 < 10 | +%3,5 | −%13,7 | −%3,4 | %16 |
| VOL1: 50 gün zirvesi + 1,5× hacim | +%6,7 | −%15,0 | −%7,0 | %28 |
| VOL2: OBV > OBV-SMA50 ve fiyat > SMA50 | +%8,0 | −%23,2 | −%12,6 | %51 |
| VOL3: Chaikin para akışı (CMF20) ±0,05 | +%9,9 | −%21,0 | −%6,3 | %44 |
| VOL4: SMA200 + düşüşte hacim artışı (dağıtım) çıkışı | +%13,9 | −%25,6 | −%14,9 | %70 |
| SMA200 üstü VEYA DIP2 | +%20,6 | −%27,0 | −%10,8 | %81 |

- **Dipten dönüş (DIP2), zamanın yalnızca %15'inde pozisyonda kalıp düşen yıllarda bile kâr etti.** Tek başına al-tutun çok altında kalıyor, çünkü çoğu zaman nakitte. Asıl değeri, bir portföye eklenen ayrı bir pay olarak.
- **Hacim kuralları tek başına zayıf.** Hiçbiri fiyat > SMA200 kuralını geçmedi.

**Öğrenen bota uzman olarak eklemek** (`learnsim.mjs` SET=dipvol, `dipvol_learn.mjs`):

| Uzman | Yıllık ortalama |
|---|---|
| Sayfa profili | +%15,4 |
| + Dipten dönüş uzmanı | +%14,8 |
| + OBV uzmanı | +%14,5 |
| + CMF uzmanı | +%13,7 |
| Üçü birlikte | +%13,5 |

Al-tut aynı dönemde +%25,7. Hiçbir uzman botu iyileştirmediği için bota eklenmedi.

**Rotasyona eklemek** (`dipvol_rot.mjs`; momentum 6 ay, haftalık):

| Varyant (2 hisse) | BIST tümü | BIST 5'li sepetler | ABD tümü | ABD 5'li sepetler |
|---|---|---|---|---|
| Eşit ağırlıklı sepet | +%22,5 | +%20,1 | +%30,6 | +%30,0 |
| Temel rotasyon | +%37,3 / DD −%23,1 | +%23,3 / −%26,5 / %56 | +%25,8 / −%35,6 | +%36,4 / −%27,8 / %47 |
| **+ dip payı** | +%35,9 / **−%20,5** | **+%25,0 / −%24,9 / %62** | +%25,6 / **−%30,4** | **+%36,6 / −%25,8 / %59** |
| + OBV hacim onayı | +%35,1 / −%24,7 | +%16,5 / −%28,6 / %40 | +%34,1 / −%30,2 | +%32,1 / −%26,7 / %44 |
| + CMF hacim onayı | +%26,7 / −%23,1 | +%14,4 / −%28,2 / %33 | +%51,2 / −%28,7 | +%38,5 / −%26,9 / %53 |
| + OBV + dip payı | +%34,8 / −%21,6 | +%19,5 / −%26,3 / %48 | +%33,4 / −%26,7 | +%31,9 / −%25,3 / %45 |

Hücreler: yıllık getiri / ortalama en büyük düşüş / sepeti geçme oranı.
- **Dip payı:** O gün dipten dönüş sinyali veren ve zirvesinden en çok düşmüş hisse ayrı bir eşit pay alır. Her iki piyasada getiriyi korudu, düşüşü 2–5 puan azalttı ve sepeti geçme oranını artırdı. Sayfada varsayılan olarak açık.
- **Hacim onayı tutarsız:** ABD'de yardımcı oldu, BIST'te getiriyi belirgin biçimde düşürdü. Sayfada isteğe bağlı ve varsayılan olarak kapalı.

**Sayfa:**
- `scripts/fetch_markets.py` hisseler için günlük hacmi (`vol`) da kaydediyor.
- Rotasyon bölümüne "Dip payı" ve "Hacim onayı" seçenekleri eklendi.
- Bugünkü sıralama tablosu her hissenin dipten dönüş ve hacim durumunu gösteriyor.

## 12. Altcoin trendi ve BTC dominansı (kripto, 3 yıl)

**Veri:** 10 coin (BTC, ETH, BNB, SOL, XRP, DOGE, ADA, TRX, AVAX, LINK), Binance saatlik mumları, 2022-11'den bugüne.

**Göstergeler** (`cryptomkt.mjs`; günlük ve nedensel, yalnızca kapanmış günler):
- **Altcoin endeksi (USDT):** 9 altcoinin eşit ağırlıklı endeksi. 50 günlük ortalamanın üstündeyse altcoin piyasası yükselişte sayıldı.
- **Alt/BTC endeksi:** Aynı altcoinlerin BTC cinsinden endeksi. Yükseliyorsa altcoinler BTC'den güçlü, yani **BTC dominansı düşüyor**.
  - Gerçek dominans geçmişi ücretsiz kaynaklarda yok, bu yüzden vekil kullanıldı.
  - Yıllık alt/BTC değişimi: 2023 −%8, 2024 +%14, 2025 −%27, 2026 −%2.

**1) Öğrenen bota filtre olarak** (`learnsim.mjs` SET=dom, `domsum.mjs`; 8 saat, 10 coin × 3 yıl × 2 başlangıç):

| Varyant | Yıllık ortalama | Altcoinler | BTC | Ort. düşüş | Temelden iyi / kötü |
|---|---|---|---|---|---|
| Sayfa kripto profili | +%15,9 | +%17,2 | +%4,0 | −%17,1 | — |
| + Altcoin piyasası yükselişte (giriş) | +%15,1 | +%16,3 | +%3,9 | −%16,4 | 19 / 24 |
| + Dominans uygun (giriş; alt için düşüş, BTC için yükseliş) | +%11,2 | +%11,8 | +%6,2 | −%15,1 | 25 / 33 |
| + Altcoin piyasası + dominans (giriş) | +%11,5 | +%12,1 | +%6,0 | −%14,7 | 25 / 35 |
| + Dominans ters dönünce sat (çıkış) | +%13,3 | +%13,9 | +%7,5 | −%17,0 | 28 / 26 |
| + Altcoin piyasası giriş + çıkış | +%14,6 | +%15,7 | +%4,2 | −%16,5 | 23 / 20 |

Al-tut aynı dönemde ortalama +%32,2 (yıllar: +%173 / −%31 / −%45).

- **Botta etkisiz.** Bot zaten zamanın ~%7'sinde pozisyonda ve Kaufman kapısı bu dönemleri büyük ölçüde zaten eliyor. Filtreler işlemleri azalttı ama getiriyi de düşürdü.
- BTC'de dominans filtresi küçük bir artış verdi (+%4 → +%6–7,5), ama yalnızca 6 denemeye dayanıyor. Bota eklenmedi.

**2) Dominansa göre BTC / altcoin / nakit geçişi** (`domrot.mjs`, `domgrid.mjs`; günlük karar, komisyon %0,1, yalnızca tutulan coinler değişince işlem):
- Dominans düşüyor ve altcoin piyasası yükselişte → son 60 günün en güçlü K altcoini.
- Değilse BTC 50 günlük ortalamasının üstündeyse → BTC.
- O da değilse → nakit.

| Strateji (3 yıl × 4 başlangıç) | Yıllık ort. | 2024 / 2025 / 2026 | 3 yıl birleşik | Ort. düşüş |
|---|---|---|---|---|
| BTC al-tut | +%32,5 | +%145 / −%7 / −%40 | +%36 | −%35 |
| 9 altcoin sepeti al-tut | +%31,1 | +%162 / −%22 / −%47 | +%9 | −%47 |
| BTC > SMA50 ise BTC, değilse nakit | +%36,9 | +%95 / +%1 / +%15 | +%126 | −%22 |
| Dominans geçişi, altcoin döneminde sepet | +%48,8 | +%122 / +%23 / +%2 | +%177 | −%30 |
| **Dominans geçişi + en güçlü 3 alt (60 gün), sayfa** | **+%81,3** | **+%203 / +%33 / +%8** | **+%335** | **−%27** |
| Dominans geçişi + en güçlü 2 alt (60 gün) | +%84,9 | +%213 / +%29 / +%13 | +%355 | −%27 |
| Önceki coin rotasyonu (dominanssız, bölüm 7.4) | +%115,5 | +%409 / −%30 / −%32 | +%140 | −%47 |

**Hassasiyet:**
- 40–100 günlük ortalamaların hepsinde, "dominans geçişi + en güçlü 2–3 alt (60 gün)" aynı uzunluktaki "BTC > SMA" kuralını geçti: 3 yılda +%173 ile +%441 arası, BTC kuralında +%85 ile +%127 arası.
- 30 günlük ortalama ve KAMA zayıf kaldı; 20 günlük ortalama ise BTC kuralının altında.
- Haftalık karar günlüğe göre belirgin biçimde geride (sepet sürümü: 3 yılda +%138'e karşı +%177).

**Sonuç:**
- Dominans ve altcoin trendi, tek bir coinin al-sat zamanlamasını iyileştirmiyor.
- Ama **hangi coinde olunacağına** karar vermekte güçlü bir sinyal. Önceki coin rotasyonu yalnızca 2024'te kazanmıştı. Dominans geçişi 3 yılın her birinde pozitif kaldı ve düşüşü yarıya indirdi.
- **Uyarılar:**
  - Coin listesi bugünün büyük coinlerinden oluşuyor (hayatta kalma yanlılığı).
  - Ortalama uzunluğu bu 3 yıla bakılarak seçildi.
  - Test 2023 sonrası tek bir boğa–ayı döngüsünü kapsıyor.

**Sayfa:**
- Rotasyon bölümüne "Kripto (BTC dominansına göre)" piyasası eklendi. Binance günlük mumlarıyla aynı vekili hesaplıyor ve günlük karar veriyor.
- Bugünkü piyasa rejimini ve kararı gösteriyor.
- CoinGecko'dan bugünkü gerçek BTC dominansını bilgi olarak gösteriyor.
- Sayfadaki son yıl (18.12.2025 – 16.12.2026): rotasyon +%7,8, BTC al-tut −%48,6, 10 coin sepeti −%48,4. En büyük düşüş −%16; BTC'de −%56.

## 13. Supertrend

**Gösterge:** ATR(p) (Wilder) ile bantlar, (H+L)/2 ± m×ATR. Yön yukarıyken pozisyonda, aşağı dönünce nakit; yalnızca alım.
- Betikler: `supertrend.mjs` (tek başına), `domst.mjs` (dominans rotasyonu).
- Öğrenen bot varyantları `learnsim.mjs` içinde `SET=st`, `domsum.mjs` ve `dipvol_learn.mjs` ile çalıştırıldı.

**Tek başına, kripto** (10 coin × 3 yıl × 2 başlangıç; komisyon %0,11):

| Periyot / ayar | Yıllık ort. | 2024 / 2025 / 2026 | Ort. düşüş | İşlem/yıl |
|---|---|---|---|---|
| Al-tut (8 saat) | +%32,3 | +%174 / −%32 / −%45 | −%54 | — |
| 4 saat ST(20,4) | +%22,7 | +%106 / −%17 / −%21 | −%41 | 17 |
| **8 saat ST(10,3)** | **+%38,8** | +%146 / −%22 / −%7 | −%38 | 12 |
| 8 saat ST(14,3) | +%38,5 | +%148 / −%24 / −%8 | −%38 | 13 |
| 1 gün ST(10,2) | +%27,5 | +%119 / −%30 / −%6 | −%39 | 8 |
| Sayfa kripto botu (8 saat, karşılaştırma) | +%15,9 | +%39 / +%4 / +%5 | −%17 | 16 |

- 8 saatte ST(10,3) yükseliş yılında botun çok üstünde, ama düşüş yıllarında zarar ediyor.
- Düşüşü botun iki katından fazla.
- 3 yıllık birleşik getiri: ST +%77, bot +%51. Getiri / düşüş oranı botta daha iyi.

**Tek başına, hisseler** (25 hisse × 3 yıl × 4 başlangıç, günlük):
- Tüm ayarlar yıllık +%9 ile +%12 arasında kaldı.
- Al-tut +%25, fiyat > SMA200 +%14,1.
- Düşüşü yalnızca −%29'dan −%23'e indirdi.

**Öğrenen bota eklemek:**

| Kripto (8 saat) | Yıllık ort. | Ort. düşüş | Temelden iyi / kötü (60) |
|---|---|---|---|
| Sayfa profili | +%15,9 | −%17,1 | — |
| + ST(10,3) uzmanı | +%15,5 | −%17,4 | 12 / 32 |
| **+ ST(10,3) giriş filtresi** | **+%16,4** | **−%16,9** | **11 / 0** |
| + ST(10,3) çıkışı | +%16,0 | −%17,1 | 4 / 0 |
| Kaufman kapısı yerine ST kapısı | +%30,3 | −%28,5 | 27 / 33 (2025: −%13) |

| Hisse (günlük) | Yıllık ort. | Temelden iyi (300) |
|---|---|---|
| Sayfa profili | +%15,4 | — |
| + ST(10,3) uzmanı | +%13,7 | 107 |
| + ST(10,3) çıkışı | +%4,2 | 67 |
| + ST(20,4) çıkışı | +%6,4 | 88 |

**Dominans rotasyonunda BTC trendi olarak:**
- SMA50 yerine ST(10,3) kullanınca 3 yılda +%120; sayfadaki SMA50 ile +%335.
- ST(10,2) ile +%227.
- Yalnız BTC için de SMA50 kuralı (+%126) ST(10,3)'ten (+%12) çok daha iyi.

**Sonuç:**
- Supertrend tek başına güçlü bir boğa piyasası göstergesi, ama düşüş yıllarında sık sık yanlış sinyal verip zarar ediyor.
- Hisselerde ve dominans rotasyonunda SMA tabanlı kurallardan kötü.
- **Kripto botuna yalnızca giriş filtresi olarak eklendi** (Supertrend aşağıdaysa yeni alım yapılmaz). Etkisi küçük (+0,5 puan) ama 60 denemenin hiçbirinde kötüleştirmedi. Bot bunun için Binance mumlarının yüksek/düşük değerlerini de alıyor.
- Sayfadaki son yıl: XRP +%21,2, SOL +%17,2, BTC +%5,6, ETH +%3,6. Önceki ölçüm: +%21 / +%17 / +%6 / +%2.

## Sınırlar

- Üç yıl ve üç rejim (güçlü yükseliş, yatay/düşüş, sert düşüş) test edildi. Yükseliş yılında kapı, al-tutun belirgin şekilde gerisinde kalıyor.
- ER 0,4 eşiği önce yalnızca son yılın verisiyle seçildi. Önceki iki yıl bu seçim için bağımsız bir sınav oldu ve sonuç tuttu. 8 saatlik varsayılan ise 3 yılın tamamına bakılarak seçildi; bu seçimde hafif bir yanlılık var.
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

# 3 yıllık doğrulama
node fetchk.mjs XRPUSDT 15m 2022-11-01 xrpusdt_15m3y.bin   # BTC/ETH/SOL için: 1h, <coin>usdt_1h3y.bin
python yahoo5y.py XU100.IS THYAO.IS ^GSPC ...               # günlük veri
DATA=xrpusdt_15m3y.bin BARMIN=15 OUT=grid3y_xrp.json node grid3y.mjs
DATA=xrpusdt_15m3y.bin BARMIN=15 TFS=60,240,480,720,1440 SET=y3 \
  TEST_START=2024-12-17 TEST_END=2025-12-17 DATA_FROM=2023-11-15 OUT=L_xrp_2025.json node learnsim.mjs
node sum3y.mjs

# Zarar durdur / kâr al taraması (öğrenen bot ve sabit stratejiler)
DATA=xrpusdt_15m3y.bin BARMIN=15 TFS=240,480,720 PROF=crypto TEST_START=2025-12-17 TEST_END=2026-12-17 DATA_FROM=2024-11-15 OUT=S_xrp_2026.json node sltp.mjs
node sumsltp.mjs
DATA=xrpusdt_15m3y.bin BARMIN=15 OUT=T_xrp.json node strat_sltp.mjs

# Fibonacci
DATA=xrpusdt_15m3y.bin BARMIN=15 OUT=F_xrp.json node fibtest.mjs && node fibsum.mjs

# Diğer fikirler
DATA=xrpusdt_15m3y.bin BARMIN=15 TFS=240,480,720 PROF=crypto SET=ideas TEST_START=2025-12-17 TEST_END=2026-12-17 DATA_FROM=2024-11-15 OUT=I_xrp_2026.json node learnsim.mjs
node ideasum.mjs I
node rotation.mjs

# Kademeli alım / parçalı satış
DATA=xrpusdt_15m3y.bin BARMIN=15 TFS=240,480,720 PROF=crypto TEST_START=2025-12-17 TEST_END=2026-12-17 DATA_FROM=2024-11-15 OUT=P_xrp_2026.json node partial.mjs
node ideasum.mjs P

# Al-tutu yenmek (günlük varlıklar)
DATA=y5_BIMAS_IS.bin BARMIN=1440 TFS=1440 PROF=daily SET=beat TEST_START=2025-12-17 TEST_END=2026-12-17 DATA_FROM=2024-11-15 OUT=W_d_y5_BIMAS_IS_2026.json node learnsim.mjs
DATA=y5_BIMAS_IS.bin BARMIN=1440 OUT=R_d_y5_BIMAS_IS.json node beatbh.mjs
node beatsum.mjs d_y5_BIMAS_IS

# Hisse rotasyonu (önce: python -I yahoo5y.py THYAO.IS ... ^GSPC)
node stockrot_test.mjs
node stockrot_subsets.mjs

# Dipten dönüş ve hacim
node dipvol.mjs
node dipvol_rot.mjs
SUBSETS=1 node dipvol_rot.mjs
node dipvol_learn.mjs

# Altcoin trendi ve BTC dominansı (önce: node fetchk.mjs <COIN>USDT 1h 2022-11-01 <coin>usdt_1h3y.bin)
node domsum.mjs
DATA=btcusdt_1h3y.bin BARMIN=60 node domrot.mjs
DATA=btcusdt_1h3y.bin BARMIN=60 node domgrid.mjs

# Supertrend
node supertrend.mjs
SET=st node domsum.mjs
SET=st PROF=daily node dipvol_learn.mjs
DATA=btcusdt_1h3y.bin BARMIN=60 node domst.mjs
DATA=xrpusdt_15m3y.bin BARMIN=15 TFS=240,480,720 PROF=crypto SET=fib TEST_START=2025-12-17 TEST_END=2026-12-17 DATA_FROM=2024-11-15 OUT=B_xrp_2026.json node learnsim.mjs
```

## 14. Risk seviyesi: daha çok işlem ne kazandırır?

Sayfadaki öğrenen bot seçici çalışıyor (kriptoda yılda ~16, hisselerde ~6 işlem). Filtreleri gevşetip al/sat eşiklerini yaklaştırarak üç seviye ölçüldü (`SET=risk`; kripto: 10 coin × 3 yıl × 2 başlangıç, 8 saat, `domsum.mjs`; günlük: 25 hisse × 3 yıl × 4 başlangıç, `dipvol_learn.mjs`). Her test 1 yıl.

| Seviye | Kripto kuralı | İşlem/yıl | Ort. getiri | Ort. en büyük düşüş |
|---|---|---|---|---|
| Temkinli (sayfa) | Kaufman kapısı ER>0,4 + günlük SMA50 + Supertrend | 15,6 | +%16,4 | −%16,9 |
| Dengeli | Kapı ER>0,3, filtre yok | 27,7 | +%13,1 | −%23,7 |
| Atak | Kapı ve filtre yok, al/sat %50 | 45,2 | +%5,0 | −%41,9 |

| Seviye | Hisse kuralı (Al ve tut uzmanı var) | İşlem/yıl | Ort. getiri | Ort. en büyük düşüş |
|---|---|---|---|---|
| Temkinli (sayfa) | al %50, sat %20 | 5,5 | +%15,4 | −%26,8 |
| Dengeli | al %45, sat %40 | 12,5 | +%8,7 | −%26,7 |
| Atak | al %50, sat %50 | 15,1 | +%7,0 | −%25,4 |

Sonuç: işlem sayısı arttıkça ortalama getiri düşüyor (komisyon ve gürültüye tepki). Sayfaya kullanıcı seçimi olarak eklendi; varsayılan Temkinli kaldı. Not: kripto 2024 yükseliş yılında Atak (+%68) Temkinli'yi (+%40) geçiyor, düşen yıllarda çok daha fazla kaybediyor (−%43'e karşı +%4).

## 15. Yeni gösterge tasarımı (`newind.mjs`)

Amaç: mevcut göstergelerin (SMA, RSI, MACD, Bollinger, KAMA/ER, Supertrend, Fibonacci, OBV, CMF) dışında yeni bir gösterge tasarlamak. Aşırı uydurmayı önlemek için veri ikiye bölündü:

- **Tasarım dönemi** (adaylar yalnızca burada ayarlandı ve seçildi): hisselerde 2022-06 → 2024-12 (31 varlık, günlük), kriptoda 2023-03 → 2025-06 (10 coin, 8 saat).
- **Sınav dönemi** (tasarımda hiç görülmedi): hisselerde 2024-12 → 2026-12, kriptoda 2025-06 → 2026-12.
- Seçim ölçütü önceden belirlendi: iki piyasada ortanca Sharpe oranının ortalaması. Yalnızca alım; komisyon hissede %0,2, kriptoda %0,11.

Tasarlanan dört özgün yapı taşı (toplam 230+ varyant):

1. **Trend Güven Skoru (TGS):** log fiyatın son N mumdaki regresyon eğiminin t-istatistiği (eğim ÷ gürültü).
2. **Oynaklık Asimetrisi (OA):** yukarı yönlü yarı-sapma ÷ aşağı yönlü yarı-sapma.
3. **Uyarlanır Geri Çekilme İzi (UGİ):** varlığın kendi geçmiş geri çekilme dağılımına göre ayarlanan iz süren stop.
4. **Aşağı Yön Panik Ölçeri (APÖ):** kısa vadeli aşağı oynaklığın, varlığın kendi 1 yıllık dağılımındaki yüzdeliği.

Bunlar tek başına, birleşik (TGS×OA, TGS+UGİ) ve uzlaşı oylaması olarak denendi.

Tasarım dönemi birincisi **TGS+UGİ** oldu: 20 günlük TGS > 6 olunca alır, zirveden "120 günlük geri çekilmelerin %80 yüzdeliği × 1,5" kadar düşünce satar.

| Gösterge | Hisse tasarım CAGR / Sharpe | Hisse **sınav** CAGR / Sharpe / DD | Kripto tasarım CAGR / Sharpe | Kripto **sınav** CAGR / Sharpe / DD |
|---|---|---|---|---|
| Al ve tut | +%61,0 / 1,72 | **+%8,3 / 0,37** / −%34 | +%57,7 / 0,89 | −%41,3 / −0,60 / −%73 |
| Fiyat > SMA50 | +%34,3 / 1,39 | −%0,1 / −0,12 / −%32 | +%38,0 / 0,78 | **+%8,7 / 0,40** / −%42 |
| Supertrend(10,3) | +%33,1 / 1,21 | +%0,4 / 0,05 / −%29 | +%55,2 / 1,20 | +%0,4 / 0,34 / −%47 |
| **TGS+UGİ (yeni, seçilen)** | +%41,0 / 1,68 | +%2,7 / 0,23 / −%31 | +%51,0 / 0,95 | −%25,7 / 0,00 / −%66 |
| OA(20) > 1,1 (yeni) | +%35,6 / 1,53 | +%1,1 / 0,15 / −%29 | +%48,0 / 0,97 | −%0,6 / 0,34 / −%47 |
| Uzlaşı 3/4 (yeni) | +%42,8 / 1,51 | +%2,7 / 0,28 / −%32 | +%43,3 / 0,97 | −%11,4 / 0,02 / −%56 |
| APÖ panik çıkışı (yeni) | +%48,0 / 1,46 | +%1,6 / 0,20 / −%37 | +%31,9 / 0,77 | −%29,1 / −0,16 / −%68 |

**Sonuç: yeni göstergeler sınavı geçemedi.**

- **Tasarım döneminde:** seçilen TGS+UGİ, hisselerde SMA50 ve Supertrend'i açık farkla geçti (Sharpe 1,68 / 1,39 / 1,21).
- **Hisse sınavında:** hiçbir gösterge (eski ya da yeni) al-tutu geçemedi. Yeni göstergeler eski filtrelerden biraz daha iyi kaldı.
- **Kripto sınavında:** TGS+UGİ'nin geniş izi düşen piyasada geç çıktı, en iyisi yine basit SMA50 oldu.
- **Uzun yükselişte:** pozisyonda uzun kalan, seyrek işlem yapan yapılar (TGS+UGİ, APÖ) iyi çalıştı. Rejim değişince bu avantaj kayboldu.
- **Karar:** Sınavda tutarlı üstünlük göstermediği için sayfaya tek başına bir sinyal olarak eklenmedi.
- **Not:** İlk turda sınav sonuçları bir kez görüldü. İkinci tur (APÖ, uzlaşı) yalnızca tasarım dönemine bakılarak seçildi.

### 15.1 Yeni göstergeler öğrenen botta uzman olarak

TGS (20 gün, >6 al, <0 sat), OA (20 gün, >1,1 al, <1 sat) ve TGS+UGİ, sayfadaki öğrenen botun uzman havuzuna eklendi (`SET=newx`; göstergeler `indnew.mjs`).

| Profil | Sayfa (mevcut) | + TGS | + OA | + TGS+UGİ | + üçü birden |
|---|---|---|---|---|---|
| Kripto 8 sa (10 coin × 3 yıl × 2) | **+%16,4** | +%15,2 (iyi 8, kötü 27) | +%15,9 (15 / 19) | +%14,9 (15 / 41) | +%15,0 (14 / 41) |
| Günlük (25 hisse × 3 yıl × 4) | +%15,4 | +%14,8 (iyi 114/300) | +%14,6 (116/300) | **+%15,9** (159/300) | +%15,2 (153/300) |

- **Kriptoda:** Üçü de sonucu biraz kötüleştirdi.
- **Hisselerde:** TGS+UGİ +0,5 puanlık bir fark verdi ve denemelerin %53'ünde daha iyi çıktı. Bu fark gürültü düzeyinde; üstelik test yıllarının bir kısmı tasarım dönemiyle örtüşüyor.
- **Karar:** Sayfadaki bot değiştirilmedi.

## 16. Yeni gösterge, 2. tasarım: OÇT2 (`ind2.mjs`)

**Kapsam:** Yalnızca BIMAS, ASELSAN, BTC, ETH ve XRP. Mümkün olan en uzun günlük geçmiş kullanıldı: Yahoo'dan BIMAS 2005'ten, ASELSAN 2001'den (bölünme ve temettü düzeltmeli); Binance'ten BTC ve ETH 2017'den, XRP 2018'den (indirme: `fetchy.mjs`, `fetchk.mjs`).

| | Tasarım | Doğrulama | Sınav |
|---|---|---|---|
| Hisse | 2006–2015 | 2016–2020 | **2021 → 2026-12** |
| Kripto | 2018-03 → 2021 | 2022 → 2023-06 (ayı piyasası) | **2023-07 → 2026-12** |

- **Rakipler:** 28 gösterge ayarı: SMA 20/50/100/200, üç MA kesişimi, MACD (iki türü), RSI (iki türü), Bollinger (iki türü), üç Supertrend, üç KAMA, üç Donchian, Ichimoku, ADX/DMI, Parabolic SAR, 6/12 aylık momentum.
- **Değerlendirme:** Komisyon hissede %0,2, kriptoda %0,1. Açığa satış ve kaldıraç yok. Nakit faiz getirmiyor.

### Tasarım
**OÇT (Oynaklığa göre ayarlı Çok ufuklu Trend):**
- Her ufuk h için log getiri ÷ (σ·√h) hesaplanır, ±2'de kırpılır ve ufukların ortalaması alınır.
- Sonuç, trendi varlığın kendi gürültüsüne bölen bir skor.

**OÇT2 iki katmanlıdır:**
- **Rejim:** Uzun ufuklar (örn. 80/160/320 gün) rejimi belirler.
- **Zamanlama:** Kısa ufuklar (5/10/20 gün) zamanlamayı belirler.
- **Dört durumun payı:**
  - uzun ↑ kısa ↑ → 1
  - uzun ↑ kısa ↓ (geri çekilme) → x
  - uzun ↓ kısa ↑ (ayı rallisi) → y
  - ikisi de ↓ → 0
- **Risk payı:** min(1, σ_ref/σ). σ_ref, varlığın son 2 yıldaki ortanca oynaklığı; böylece mutlak eşik gerekmez.
- **İşlem bandı:** %25.

### Seçim
1. **İlk deneme başarısız:** Tek katmanlı OÇT'nin tasarım birincisi, doğrulamada 10. ve 23. sıraya düştü (aşırı uydurma).
2. **Ölçüt değişti:** Bunun üzerine OÇT2'ye ve "sağlamlık" ölçütüne geçildi. Sağlamlık = tasarımın iki yarısındaki Sharpe değerlerinin küçüğü.
3. **Topluluk kuruldu:** Tek ayar yerine, en sağlam 50 ayarın pozisyon ortalaması alındı.
4. **Kural önceden sabitlendi:** Bu kural sınavdan önce, iki piyasa için de aynı biçimde sabitlendi.
5. **Sınav tek kez açıldı.**

### Sınav sonucu (hiç görülmemiş dönem, varlık ortalaması)
| | Yıllık getiri | Sharpe | En büyük düşüş | 29 gösterge arasında sıra (getiri / Sharpe / düşüş) |
|---|---|---|---|---|
| **Hisse: OÇT2** | +%57,0 | **1,39** | −%33,5 | 3 / 2 / 4 |
| Hisse: al ve tut | **+%69,2** | **1,45** | −%38,5 | 1 / 1 / — |
| Hisse: en iyi rakip gösterge (12 ay momentum) | +%59,4 | 1,32 | −%38,5 | |
| **Kripto: OÇT2** | +%10,5 | 0,50 | **−%36,1** | 17 / 15 / 3 |
| Kripto: en iyi rakip (SMA50) | **+%32,9** | **0,92** | −%41,1 | |
| Kripto: al ve tut | +%6,1 | 0,40 | −%72,4 | |

### Değerlendirme
- **Hisseler (BIMAS, ASELSAN):**
  - OÇT2, Sharpe'ta 28 rakip göstergenin hepsini geçti; yalnızca al-tut önünde.
  - Getiride 12 aylık momentumun 2,4 puan gerisinde kaldı, düşüşü ise daha az.
  - Üç dönemin üçünde de ilk 5'te: tutarlı.
- **Kripto:**
  - Tasarım döneminde açık ara birinciydi (Sharpe 1,32, düşüş −%31).
  - Ayı piyasasında (doğrulama) en az düşen gösterge oldu.
  - Sınavda getiride orta sıralarda kaldı. Oynaklık payı, güçlü yükselişlerde pozisyonu küçülttü.
  - Basit SMA50, üç ayrı çalışmada (bölüm 15, 16 ve önceki testler) kriptoda en istikrarlı rakip.
- **Sonuç:**
  - "Tüm göstergelerden iyi" hedefine hisselerde risk düzeltilmiş getiride ulaşıldı.
  - Kriptoda yalnızca düşüş kontrolünde ulaşıldı.
  - Sınav görüldüğü için bu veriyle daha fazla ayar yapılmadı. Yeni bir iyileştirme, ancak yeni bir sınav dönemiyle (ileriye dönük) değerlendirilebilir.

## 17. Varlığa özel sinyaller: BIMAS_Signal, ASELS_Signal, BTC_Signal, ETH_Signal, XRP_Signal (`signals.mjs`)

**Hedef:** Her varlık için kendi içinde en yüksek kazancı veren sinyal.

**Aile (3.528 ayar):** OÇT2'nin uzun ve kısa trend skorları (uzun ufuk "yok" da olabilir) ile geri çekilme payı x ve ralli payı y. Bunlara iki yeni seçenek eklendi:
- **Dip alma:** Yükseliş rejiminde kısa skor < −d ise tam pozisyon.
- **Risk payı:** Oynaklık ayarı açık ya da kapalı.

Aile al-tutu da içerir: uzun ufuk yok ve x = 1.

**Dürüst ölçüm: ileriye yürüyen test.**
- Her yılın başında, yalnızca o güne kadarki veride en yüksek kazancı (log büyüme) veren 5 ayar seçilir.
- Seçilen ayarların pozisyon ortalaması, o yıl hiç görülmemiş veride uygulanır.
- Aynı yöntem 28 klasik gösterge ayarına da uygulandı ("klasik seçim").
- Test aralıkları: hisselerde 2011 → bugün (16 yıl), BTC ve ETH'de 2020 → bugün, XRP'de 2021 → bugün.

| Sinyal | Yıllık (ileriye yürüyen) | En büyük düşüş | Klasik seçim (aynı yöntem) | Al ve tut | Geriye bakarak en iyi klasik* |
|---|---|---|---|---|---|
| BIMAS_Signal | +%31,4 | −%33,5 | +%22,0 | **+%31,8** / −%33,5 | Momentum 12 ay +%23,1 |
| ASELS_Signal | +%43,2 | −%46,0 | +%36,4 | **+%50,9** / −%63,2 | SMA20/100 +%47,1 |
| BTC_Signal | **+%34,1** | −%54,7 | +%28,1 | +%30,0 / −%76,6 | SMA50 +%57,7 |
| ETH_Signal | +%36,9 | −%71,9 | +%35,9 | **+%41,1** / −%79,3 | SMA10/50 +%69,2 |
| XRP_Signal | +%16,6 | −%63,1 | +%15,0 | **+%21,6** / −%83,2 | Bollinger kırılım +%43,0 |

\* Sonradan bakınca en iyi çıkan klasik gösterge; o gün bilinemezdi, karşılaştırma için.

**Bugünkü ayarlar** (tüm geçmişle en kazançlı 5 ayarın ortalaması):
- **BIMAS_Signal:** Hep yatırımda. 20 yıllık veride hiçbir zamanlama al-tutu geçemedi; seçim her yıl al-tutu buldu.
- **ASELS_Signal:**
  - Uzun trend (40–160 gün) ya da kısa trend (5–20 gün) yukarıysa yatırımda.
  - İkisi birden aşağı dönünce nakit.
- **BTC_Signal:**
  - Kısa trend (10–40 gün) yukarıysa yatırımda.
  - Uzun trend (80–320 gün) yukarıyken sert geri çekilmede (kısa skor < −0,7) dipten alır.
  - Diğer durumlarda nakit.
- **ETH_Signal:** BTC ile aynı yapı, dip eşiği −0,4.
- **XRP_Signal:**
  - Kısa trend (5–20 gün) yukarıysa yatırımda.
  - Uzun trend (120–250 gün) yukarıyken kısa skor < −0,4 olunca dipten alır.

**Sonuç:**
- **Aynı yöntemle karşılaştırma:** Önceden bilinemeyecek bir yöntemle (ileriye yürüyen) karşılaştırıldığında sinyaller beş varlığın beşinde klasik göstergelerden daha çok kazandırdı. Fark: BIMAS +9,4, ASELS +6,8, BTC +6,0, ETH +1,0, XRP +1,6 puan/yıl.
- **Al-tut karşısında:** Yalnızca BTC_Signal getiride al-tutu geçti; düşüşü de −%77'den −%55'e indirdi. Diğerleri al-tuttan biraz az kazandırdı ama düşüşleri daha sığ.
- **Geriye bakarak çıkan rakamlar:** "Geriye bakarak en iyi" sütunundaki yüksek rakamlar (örn. ETH için SMA10/50 +%69), bir göstergeyi sonradan seçmenin ne kadar yanıltıcı olabileceğini gösteriyor.

### 17.1 Sinyaller hangi göstergelerle birlikte kullanılmalı? (`combos.mjs`)

**Deney:** Her sinyalin ileriye yürüyen pozisyonları, 27–29 ortakla üç biçimde birleştirildi:
- **VE:** Ortak da "al" demeli; s·r.
- **VEYA:** Biri "al" derse yeter; max.
- **YARI:** 0,5·s + 0,5·r.

**Ortaklar:** 28 klasik gösterge ve piyasa geneli göstergeler. Hisselerde BIST100 > SMA50/200; ETH ve XRP'de BTC > SMA50 ve BTC_Signal.

**Ölçüm iki biçimde yapıldı:**
1. **Sonradan bakış:** Kaç ortak iyileştirdi?
2. **Dürüst seçim:** Her yıl başında yalnızca geçmişe bakarak "tek" ya da en iyi birleşim seçildi.

| Sinyal | Tek başına (yıllık / Sharpe / düşüş) | En anlamlı ortak | Ortakla | Dürüst seçim | Öneri |
|---|---|---|---|---|---|
| BIMAS_Signal | +%31,4 / 1,05 / −%33,5 | yok (VE'de 29 ortağın hiçbiri getiriyi artırmadı) | — | +%27,7 (kötü) | **Tek** |
| ASELS_Signal | +%43,2 / 1,21 / −%46,0 | VEYA SMA20/100 (sonradan +%48,6) | — | +%43,7, düşüş −%57 (kötü) | **Tek** |
| BTC_Signal | +%34,1 / 0,95 / −%54,7 | VE SMA50 (sonradan +%45,8) | — | +%30,9 (kötü) | **Tek** |
| ETH_Signal | +%36,9 / 0,85 / −%71,9 | **BTC > SMA50** | YARI: +%63,5 / 1,21 / −%60,6 · VE: +%54,7 / 1,18 / −%46,1 | +%39,0 (2022'den itibaren BTC > SMA50'yi seçti) | **BTC trendiyle** |
| XRP_Signal | +%16,6 / 0,55 / −%63,1 | **BTC > SMA50** | YARI: +%37,3 / 0,82 / −%58,2 · VE: +%27,0 / 0,76 / −%56,4 | +%21,3 (2023'ten itibaren BTC > SMA50'yi seçti) | **BTC trendiyle** |

**Değerlendirme:**
- **Altcoinler (ETH, XRP):** Ortak eklemek sistematik olarak işe yarıyor. ETH'de YARI birleşimi 29 ortağın 24'üyle getiriyi ve Sharpe'ı artırdı, 28'iyle düşüşü azalttı.
- **En iyi ortak:** Üç birleştirme biçiminin üçünde de BTC'nin trendi (BTC > SMA50) birinci çıktı. Bu, sonradan bulunmuş bir rastlantı değil; önceden kurulabilecek bir hipotez (BTC piyasanın öncüsü). Bölüm 12'deki dominans bulgusuyla da tutarlı.
- **Diğer sinyaller (BIMAS, ASELS, BTC):** Sonradan bakınca iyi görünen ortaklar var, ama yıl yıl geçmişe bakarak seçildiğinde sonuç tek başına kullanmaktan kötü. Ek bir gösterge bu sinyallere gürültü katıyor.
