# Manastır — Tarayıcı Prototipi Tasarım Belgesi

Tarih: 2026-11-30 · Durum: onay bekliyor · Görsel referans: `docs/konsept/konsept-referans.png`

## 1. Amaç ve neden

Uyuyan bir devin parçası olan taş bir manastırı savunduğun, Türkçe arayüzlü, 3D, özgün bir kule savunma oyununun **ilk oynanabilir bölümü**. Başarı ölçüsü şu: oyunu açan biri ilk bölümü 4–6 dakikada oynayabilsin, sonra farklı bir fikir denemek için kendi isteğiyle yeniden başlatsın.

Prototip, oyunun eğlencesinin kaynağını hızlıca doğrulamak için var. Üç kaynak doğrulanacak: kule ile kol arasındaki ikilem, çan ve zincir kombinasyonları, dönüşüm anı. Unreal sürümü bu doğrulamadan sonra gelecek. Bu bulut ortamında Unreal yok, kullanıcının bilgisayarı da bağlı değil. Kullanıcı bu yüzden tarayıcıyla başlamayı seçti.

## 2. Hedefler

- Oyuncu ilk dakika içinde bir kule yerleştirir ve etkisini görür.
- Dalga sırasında bir kolu uyandırır ve sonucu değiştirir. O sırada kulenin olağan savunması görünür biçimde kesilir.
- Üç kombinasyon gerçekten oynanabilir, birbirinden farklı, görülebilir ve tekrarlanabilir.
- İkinci maçta en az iki dizilim (çan + vinç ve çift çan) finale kadar kazanılabilir.
- Oyun PC'de fareyle, yatay telefon ekranında tek parmakla oynanır.
- Solo akış tamamlandıktan sonra aynı karşılaşma, aynı bilgisayardaki iki pencerede co-op olarak oynanabilir.

## 3. Kapsam dışı

- İnternet üzerinden eşleştirme ve mağaza entegrasyonu.
- Fırının kaynak ya da üretim sistemi olarak çalışması. Fırın yalnızca görsel kimliğin parçası.
- İkinci bölüm, ilerleme sistemi, para birimi.
- Unreal'a taşıma. Ayrı bir aşamada yapılacak; bu belge oraya devredilecek kuralları tanımlıyor.

## 4. Kaçınılacaklar (çalışsa bile başarısızlık sayılır)

- Rezonansı zorunlu bir açılır pencereyle anlatmak.
- Efektlerin düşmanı ya da yolu örtmesi.
- Mobilde parmağın hedefi örtmesi ya da gerili zincire vurmanın küçük bir piksele dokunmayı gerektirmesi.
- Bir seçimin gözleme değil tahmine dayanması. Yaklaşan düşman her zaman görünmeli.
- İkinci maçta önerilen dizilimlerden birinin kazanılamaz olması.
- Yeniden denemenin birden fazla adım gerektirmesi.

## 5. Kısıtlar

- Satın alma gerektiren varlık kullanılmayacak. Satın alma gerekirse önce kullanıcıya sorulacak.
- Görseller kodla üretilen stilize geometriden, sesler Web Audio ile sentezlenen sesten oluşacak. Böylece dış varlık kaynağı sıfır olur. İleride hazır bir varlık eklenirse kaynağı `docs/varliklar.md` dosyasına yazılacak.
- Fiziksel telefon testi bu ortamda yapılamıyor. Yalnızca Playwright'ın mobil öykünmesi kullanılabiliyor ve rapor bu ikisini ayrı bildirecek.

## 6. Yaklaşımlar

| Yaklaşım | Kazandırdığı | Bedeli |
|---|---|---|
| **A. Tarayıcı: Three.js + TypeScript (seçildi)** | Burada çalıştırılıp test edilebilir, ekran görüntüsü alınabilir, telefonda bir bağlantıyla açılır. | Görsel tavan Unreal'dan düşük. Unreal'a ayrıca taşınması gerekir. |
| B. Doğrudan Unreal, kullanıcının bilgisayarında | Hedef motor, en yüksek görsel tavan. | Bilgisayar bağlı değil. Her görsel kontrolde kullanıcıya bağımlı kalınır, yineleme yavaş. |
| C. 2D tarayıcı maketi | Çok hızlı. | 3D okunabilirlik, kamera ve dönüşüm hissi doğrulanamaz. |

Kullanıcı A'yı seçti. Taşımayı kolaylaştırmak için oyun kuralları (simülasyon) çizimden ayrı, deterministik ve saf TypeScript olarak yazılacak. Unreal'a taşınacak olan bu kural katmanı.

## 7. Teknik yapı (geliştiricinin kararı, yazıya geçirildi)

- **Araçlar:** Vite, TypeScript, Three.js. Birim testleri Vitest ile, uçtan uca testler ve ekran görüntüleri Playwright (önceden kurulu Chromium) ile.
- **Katmanlar:**
  - `src/sim/`: saf kurallar, sabit 60 Hz adım, tohumlu rastgelelik. DOM ya da Three.js bağımlılığı yok.
  - `src/render/`: Three.js sahnesi; simülasyon durumunu okur.
  - `src/ui/`: Türkçe arayüz ve giriş katmanı. Fare ve dokunma, simülasyona aynı "komut" nesnelerini gönderir.
  - `src/audio/`: Web Audio sentezi.
  - `src/net/`: co-op katmanı.
- **Komut modeli:** Tüm oyuncu eylemleri sıralanabilir komutlardır (`yerleştir`, `koluUyandır`, `nişanla`, `vur`, `zincirÇek`, `iptal`, `doğrul`…). Bu model tekrar oynatmayı, testleri ve co-op'u aynı yoldan çalıştırır.
- **Teslim:** `vite build` ile tek bir HTML dosyası üretilir ve claude.ai Artifact olarak yayımlanır. Bağlantı PC'de ve telefonda açılır. Kaynak kod bu daldadır.

## 8. Harita

- Kamera, konseptin sol paneli gibi yüksek ve 3/4 açılı. Telefonda öncelik sırası şöyle: önce düşman yolu, sonra tehlike, sonra iki kol.
- Uzaktaki dağ kapısından manastır kapısına uzanan, **S biçimli dar taş köprü**. Yaklaşık 3 düşman genişliğinde. Kenarlarda kemerler, fenerler ve kırmızı sancaklar var.
- **İki kol yuvası:** manastırın sol kanadı (Sol yuva) ve sağ kanadı (Sağ yuva). Konseptteki çan ve vinç konumları.
- **Üç ankraj taşı:** köprü üzerindeki altın işaretli altıgen taşlar. Biri, ilk dalgada küçük koşucu grubunun içinden geçeceği dar kıvrımda duruyor. Rezonansı keşfetmek için doğal fırsat bu.
- Göğüste parlayan fırın ve kukuletalı keşiş heykelleri. Kapıda parmaklıklı kemer.

## 9. Kurulum ve ilk yerleştirme

- **1. maç:** Oyuncu çan ve vinci yuvalara kendisi yerleştirir. Hangisinin sola, hangisinin sağa gideceğini o seçer. Oyun yalnızca "bu maçta ikisini birlikte dene" der ve ikisinin de kullanılmasını ister.
- **2. maç ve sonrası:** Serbest dizilim: çan + vinç, çift çan ya da çift vinç. İlk ikisinin kazanılabilir olması garanti. Çift vinç izinli ama dengesi garanti değil.
- **Yerleştirme önizlemesi** (kule bir yuvanın üzerinde tutulurken, bırakmadan önce):
  1. Kulenin köprüde savunduğu alan, renkli bir halka ya da hat olarak.
  2. Yaklaşan dalganın simgeleri ve sayıları, üstte bir şeritte. Köprü girişinde de ilk düşmanların silüeti görünür.
  3. Kol uyandığında savunmasız kalacak alan, aynı halkanın taralı ve gri hali, "AÇIK" etiketiyle.
- Kurulum 20–30 saniye sürer. "Dalgayı Başlat" ile oyun başlar.

## 10. Kuleler ve kollar

| | Kule modu (otomatik) | Kol modu (oyuncu yönetir) |
|---|---|---|
| **Çan** | 2,5 saniyede bir, ~5 m yarıçapta darbe. Hafif hasar ve 0,6 saniye sendeleme. | Hedef noktaya ağır vuruş: 0,35 saniye hazırlık, ~3 m alan, yüksek hasar, 1,5 saniye sendeleme, salınım. |
| **Zincir vinci** | 4 saniyede bir menzildeki öndeki düşmanı yakalar ve yol boyunca 5 m geri çeker. | (a) **Düşmana sürükle:** düşmanı tut, bırakılan noktaya çek (en fazla 7 m). (b) **Ankraja dokun:** zincir vinç ile ankraj arasında **gerilir**. |

- **Kolu uyandırmak:** Kuleye ya da ekranın alt köşesindeki büyük kol düğmesine dokunulur. Uyanma 0,5 saniye sürer.
- **Uyanıkken:** Kulenin otomatik saldırısı durur. Savunma halkası taralı griye döner, "AÇIK" yazar. Oyuncu ne kaybettiğini o an görür.
- **Kol bırakılınca:** Kule animasyonla yerine döner ve savunma devam eder.
- **İlk ve ikinci dalgada aynı anda tek kol uyanabilir.**
  - Kolun 8 saniyelik uyanıklık enerjisi var, sonra 10 saniyelik bekleme süresi.
  - Sabitlenmiş zincir, vinç kolu uykuya döndükten sonra **6 saniye** gerili kalır. Bu sürede oyuncu çan kolunu uyandırıp vurabilir.
  - Zincirde kalan süre zincir halkalarında görünen bir geri sayımla gösterilir.
- **Dönüşümden sonra** iki kol aynı anda kontrol edilir ve enerji sınırı yoktur. Her kolun yalnızca kendi vuruş bekleme süresi vardır.

### Düşmanlar

- **Koşucu:** Hızlı, az canlı, gruplar halinde gelir.
- **Kalkanlı muhafız:** Yavaş, dayanıklı, önden gelen çan hasarının yarısını kalkanıyla keser.
  - **Dengedeyken** zincir kalkanına çarpar ve kıvılcım çıkar. Muhafız yalnızca 1 m sarsılır, kalkan yerinde kalır.
  - **Sendelemişken** (sarı yıldız göstergesi) zincir kalkanı söker. Kalkan köprüden düşer ve muhafız tam hasar alır.
- **Final şövalyesi:** Bkz. bölüm 12.

## 11. Üç kombinasyon

1. **Zincir, sonra çan (toplama):**
   - Zincirle sürüklenen düşman, sürükleme hattı üzerindeki ve varış noktası çevresindeki (1,5 m) düşmanları devirip bir **yığına** toplar.
   - Yığına inen tek bir ağır çan vuruşu, grubun tamamına çarpar.
   - Kanıt: "×N" vuruş sayacı ve hepsinde aynı anda sendeleme.
2. **Çan, sonra zincir (kalkan sökme):**
   - Çan, muhafızı sendeletir. Sendeleme penceresi 1,5 saniye ve sarı yıldızla işaretli.
   - Bu pencerede atılan zincir kalkanı söker.
   - Aynı zincir dengedeki muhafıza atılırsa kıvılcım çıkar ve kalkan kalır. Fark açıkça görünür ve duyulur.
3. **Gerili zincire çan (rezonans):**
   - Ağır çan vuruşu, gerili zincir hattının 1,5 m yakınına inerse darbe zincire geçer.
   - Titreşim vuruş noktasından **ankraja doğru** yaklaşık 12 m/sn hızla ilerler.
   - Hattın 1,5 m yakınındaki düşmanlar **sırasıyla** 2 saniye sersemler.
   - Titreşim zincir halkalarında ilerleyen bir parıltı ve dalgalanma olarak görünür.
   - Her sersemleyen düşman için, hattaki konumuna göre yükselen ve sağ-sol dengesi kayan bir "çın" sesi çalar.
   - Etkilenen düşmanların üstünde sıra numarası (1, 2, 3…) belirir.
   - **Iska:** Vuruş hatta değmezse yalnızca normal ağır vuruş olur. Zincir titremez, sıralı ses de yoktur.

## 12. Dalgalar, dönüşüm ve final

Aynı tohum kullanıldığında dalgalar her denemede birebir aynıdır. "Aynı dalgaları tekrar et" seçeneği varsayılan olarak açık.

- **1. dalga (~75 sn):** Koşucu grupları ve 2 muhafız.
  - Bir öğretim akışı var; bağlama duyarlı, ekranı kilitlemeyen ipuçlarıyla ilerler:
    1. "Kolu uyandırmak için kuleye dokun."
    2. "Hedefe sürükle ve bırak, iptal için geri çek."
    3. Zincir kolunda: "Muhafızı sürükle."
  - Rezonans hakkında hiçbir şey söylenmez.
  - Dalganın ortasında 5–6 koşucudan oluşan bir grup, ankraj taşının yanındaki dar kıvrımdan geçer. Keşif fırsatı bu.
- **Ara (~8 sn):** Sonraki dalganın önizlemesi gösterilir.
- **2. dalga (~90 sn):** Daha yoğun karışım, 4 muhafız, iki grup aynı anda.
- **Kapı:** Dalgalar boyunca 10 kapı canı. Kapıya ulaşan koşucu 1, muhafız 2 can götürür. Can 0'a düşerse yenilgi.
- **Final girişi:**
  - Şövalye köprüden gelir ve kapıya **üç kez vurur**. Her vuruşta ekran ve ses tepki verir, kamera sarsıntısı ayarlanabilir.
  - İçeriden bir çan sesi gelir.
  - **"Doğrul"** düğmesi belirir.
- **Dönüşüm:**
  - "Doğrul" 2 saniye basılı tutulduğunda taş eller köprünün kenarına dayanır, eklemler yük alır, köprüden toz dökülür.
  - Kamera geri açılırken sol yuvadaki yapı sol kol, sağ yuvadaki yapı sağ kol olur. Fırın göğüste kalır.
  - Bırakılırsa dönüşüm geri sarılmaz, duraklar. Yaklaşık 5 saniyelik bir sekans.
- **Final kamerası:** Devin omzunun arkasından ve biraz yukarıdan köprüye bakar. İki kol, şövalye ve atış hattı aynı karede. İlk komut anında karşılık görür; kolun kalkması 0,2 saniyeden kısa sürer.
- **Final şövalyesinin okunabilir davranışları:**
  - **Kalkan dayama:** Kalkan parlar, şövalye 3 saniye çömelir. Bu sırada zincire karşı bağışıktır (kıvılcım çıkar) ve önden gelen çan hasarı %75 azalır. Arka arkaya 3 çan vuruşu kalkanı çatlatıp dayamayı bozar.
  - **Ağır vuruş:** 1,2 saniye kılıç kaldırma hazırlığı, ardından devin bacağına ya da kapıya vuruş. Sonrasında 2 saniye **AÇIK**: kırmızı kırık kalkan simgesi. Bu sırada zincir kalkanı söker, çan ×2 hasar verir.
  - Kalkanı söküldükten sonra şövalye daha sık ağır vuruşa geçer, daha fazla açık verir ama daha çok hasar yapar.
- **İki dizilimin farkı:**
  - Çan + vinç: açıkta zincirle kalkanı sök, sonra çanla cezalandır. Kısa ama zamanlama ister.
  - Çift çan: dayamayı üç vuruşla kır, açıklarda iki çanla sıralı vur. Daha uzun, daha az risk.
- **Devin canı:** Dev de can taşır. Can 0'a düşerse yenilgi.

## 13. Sonuç ve yeniden deneme

- **Zafer ya da yenilgi ekranında tek büyük düğme:** "Kuruluma Dön". Klavyede R. Önceki dizilim yuvalarda hazır bekler ve oyuncu değiştirebilir.
- **Yenilgi ekranında bir karar ipucu**, maç kayıtlarından seçilir. Örnek: "Şövalye kalkanını dayadığında zincir 3 kez sektiki. Açık verdiği anı bekle ya da çift çan dene."
- **Ekranda bir maç özeti:**
  - İlk kolu kullanma zamanı
  - Rezonans sayısı
  - Kalkan sökme sayısı
  - Kullanılan dizilim
  - Bu veriler gözlem formuna da kaynak olur.

## 14. Kontroller

| Eylem | PC (fare) | Telefon (yatay, tek parmak) |
|---|---|---|
| Kolu seç/uyandır | Kuleye ya da kol düğmesine tıkla (veya 1/2) | Kuleye ya da alt köşedeki büyük kol düğmesine dokun |
| Nişan | Fareyi gezdir | Parmağı sürükle. **Nişangâh parmağın ~70 px yukarısında** durur, parmak hedefi örtmez |
| Vur / bırak | Sol tık | Parmağı kaldır |
| İptal | Sağ tık / Esc | Parmağı kol düğmesine geri sürükle ya da "İptal" alanına bırak |
| Doğrul | Boşluk tuşunu ya da düğmeyi basılı tut | Düğmeyi basılı tut |

**Hedef yardımı:**
- Çan nişangâhı, gerili zincire 2 m yakınlaştığında zincire **yapışır**. Zincir parlar ve "ZİNCİR" etiketi çıkar.
- Zincir, sürüklenen konuma en yakın düşmana yapışır.
- Seçilen hedef her zaman bir çerçeveyle gösterilir.

**Erişilebilirlik:** Ayarlarda "Kamera sarsıntısı: Tam / Az / Kapalı" seçeneği var. Düşmanlar efektlerin üstünde ince bir dış hatla çizilir, böylece efekt düşmanı hiç örtmez.

## 15. Görsel ve ses

- **Renk dili** (konseptten):
  - Soğuk gri-mavi dağ taşı
  - Yeşil oksitlenmiş bakır çatılar
  - Altın süslemeler
  - Ağır bronz çan
  - Turuncu fırın ışığı
  - Kırmızı sancaklar ve ağaçlar
  - Sis, mor-pembe alacakaranlık gökyüzü
- **Teknik görünüm:** Stilize, düşük poligonlu, elde tasarlanmış hissi veren geometri. Yumuşak gölgeler ve sis.
- **Sanat bütçesi üç ana harcanacak:**
  1. **Çan darbesi:** Geriye çekilme hazırlığı, temasta çok katmanlı bronz tını (uyumsuz kısmi tonlarla sentez) ve halka dalgası, ardından sönümlenen salınım.
  2. **Zincir:** Boştayken katener eğrisiyle sarkma, gerilince düz ve titrek bir hat. Rezonansta halkalar boyunca ilerleyen parıltı ve dalga.
  3. **Doğrulma:** Taş bloklarda tozlu kayma, köprüye düşen moloz parçacıkları, alçak gümbürtü. Oyuncunun yerleştirdiği yapılar yerlerinden yükselir.
- Önce gri kutu çalışır hale getirilir, sonra **savunma sahnesi** hedef kaliteye yaklaştırılır.

## 16. Co-op (solo tamamlandıktan sonra)

- **Kurulum:** Aynı bilgisayarda iki tarayıcı penceresi, `BroadcastChannel` ile. Ev sahibi pencere simülasyonu yürütür, diğeri komut gönderir ve durumu alır.
  - Oyuncu 1 sol kolu, oyuncu 2 sağ kolu yönetir.
  - İlk dalgalardaki "tek kol" sınırı co-op'ta kalkar.
- **Sesli konuşmadan okunabilirlik:**
  - Arkadaşın nişangâhı kendi renginde ve adıyla görünür.
  - Zincir gerildiğinde iki ekranda da "ZİNCİR HAZIR" ışığı yanar ve gerilme sesi çalar.
  - Çan hazırlanırken arkadaşın ekranında bir hazırlık halkası görünür.
- **Doğrulama:** Rezonans iki pencerede de aynı sıra numaralarıyla görünür.
- **Sonraki aşama:** İnternet üzerinden co-op (WebRTC ya da sunucu).

## 17. Doğrulama planı

- **Vitest (simülasyon):**
  - Kol uyanınca kule ateşi duruyor, bırakınca devam ediyor mu?
  - Üç kombinasyon ve ıska durumu.
  - Dengedeki ve sendelemiş muhafıza zincir.
  - Dönüşüm sonrası sol ve sağ yuva eşlemesi.
  - Şövalyenin iki davranışı.
- **Botlu tam oyun:** Komut betikleriyle çan + vinç ve çift çan dizilimlerinin finali kazandığı, pasif oyuncunun kaybettiği.
- **Playwright:**
  - Akış testleri: kurulum, iki dalga, dönüşüm, final, zafer, yenilgi, yeniden başlatma.
  - Masaüstü ve mobil öykünmesi (yatay telefon). Mobilde tek dokunuşla zincir sabitleyip çan vurma.
  - İki pencereli co-op.
- **Ekran görüntüleri:** Savunma, gerili zincire vuruş, tam dönüşüm.
- **Gözlem formu:** `docs/gozlem-formu.md`. Gerçek oyuncu testi yapılmadığı için sorular açık bırakılacak.

## 18. Geliştiriciye bırakılanlar

- Tüm sayısal değerlerin ince ayarı. Yukarıdaki sayılar başlangıç noktası.
- Animasyon eğrileri.
- İpuçlarının tam metni.
- Arayüz yerleşiminin ayrıntıları.
- Ses katmanlarının karışımı.
- İki çözüm arasında kalındığında ikisinin küçük ölçekte denenip iyi çalışanın gerekçesiyle seçilmesi.

## 19. İnceleme sonrası netleştirmeler (geliştiricinin kararları)

1. **Final kazanma/kaybetme:** Zafer = şövalyenin canı 0. Yenilgi = dev canı 0 **veya** kapı canı 0 (kapı canı dalgalardan finale taşınır). Başlangıç değerleri: şövalye 60, dev 12; şövalyenin ağır vuruşu deve 2 hasar. Finalde 2 küçük koşucu grubu da gelir (çan alanı ve rezonans finalde de işe yarasın diye). Botlu testler bu tanıma göre ölçer.
2. **Dönüşümden sonra iki kol:** İki kol sürekli uyanık. Ekranın sol alt ve sağ alt köşesinde iki büyük kol düğmesi (PC'de ayrıca 1/2 ve kola tıklama). Düğmeden ya da koldan başlayan sürükleme o kolu nişanlar, bırakınca vurur; geçiş anlıktır. Bir kol vururken diğerinin bekleme süresi bağımsız işler.
3. **Maç tanımı:** "Kuruluma Dön" her basıldığında maç sayacı artar (zafer ya da yenilgi fark etmez). 1. maçta dizilim çan + vinç ile sınırlı; 2. maçtan itibaren serbest. Maç sayısı ve "öğretim görüldü" bilgisi tarayıcıda saklanır (yoksa sorunsuz sıfırdan başlar); ayarlarda "Öğretimi sıfırla" var. "Aynı dalgaları tekrar et" tüm maçlar için tek ayardır.
4. **Bir uyanışta eylemler (1.–2. dalga):** 8 sn enerji içinde birden çok eylem yapılabilir: çan vuruşu 1,2 sn, zincir hamlesi 1,5 sn bekleme ile. Zinciri ankraja sabitlemek vinç kolunu otomatik uykuya döndürür (zincir 6 sn gerili kalır), böylece oyuncu hemen çan kolunu uyandırabilir. Kol ayrıca elle de bırakılabilir.
5. **Co-op ve yayın:** Co-op öncelikle yerel geliştirme sunucusunda iki pencerede doğrulanır. Yayımlanan sayfada pencereler arası kanal korumalı çerçeve yüzünden çalışmazsa bu açıkça raporlanır. Co-op'ta kurulumu ev sahibi yapar; dalgalarda her oyuncu kendi kolunu yönetir ve "tek kol" sınırı kalkar; "Doğrul"u iki oyuncudan biri basılı tutabilir, ikisi birlikte tutarsa iki kat hızlı dolar.
6. **Öncelik sırası (zaman daralırsa sondan kesilir):** (1) gri kutu solo döngü: kurulum, iki dalga, kollar, (2) üç kombinasyon, (3) dönüşüm ve final, (4) sonuç ekranı ve yeniden deneme, (5) mobil kontroller, (6) savunma sahnesinin sanat cilası ve ses, (7) maç özeti ve karar ipucu, (8) co-op.
