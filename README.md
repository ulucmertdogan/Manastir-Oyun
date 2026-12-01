# Manastır (çalışma adı) — Tarayıcı Prototipi

Uçurumdaki taş manastırı savun. Her kule, dağda uyuyan bir devin parçası.
İlk bölüm: kurulum → iki dalga → dönüşüm → final şövalyesi. Bir oyun 4–6 dakika sürer.

## Çalıştırma
```bash
npm install
npm run dev        # http://localhost:5173  (telefondan aynı ağda: http://<bilgisayar-ip>:5173)
npm run build      # dist/index.html — tek dosya, çift tıklayıp da açılabilir
npm test           # oyun kuralları + botla tam oyun testleri (Vitest)
npm run e2e        # gerçek fare/dokunma girdisiyle uçtan uca testler (dev sunucusu açıkken)
```

## Telefonda ana ekrana ekleme
Oyun GitHub Pages'te yayımlanınca adresi: **https://ulucmertdogan.github.io/Manastir-Oyun/**
- **iPhone (Safari):** adresi aç → Paylaş → **Ana Ekrana Ekle**.
- **Android (Chrome):** adresi aç → ⋮ menüsü → **Ana ekrana ekle / Uygulamayı yükle**.

Ana ekrandan açınca tarayıcı çubuğu olmadan tam ekran açılır; bir kez açıldıktan sonra internetsiz de çalışır.
Yayın için bir kez: GitHub'da **Settings → Pages → Source: GitHub Actions** seçilir; `main` dalına her gönderimde `.github/workflows/pages.yml` oyunu yeniden yayımlar.

## Açılış
İlk açılışta 13 saniyelik sinematik: bulutlardan köprüye, manastıra iniş, kubbenin altında devin gözlerinin aralanması, derin çan sesi, başlık ve "Dokun ve başla". Ekrana dokunmak ya da "Geç" sinematiği başlığa atlatır. Sonraki açılışlarda doğrudan başlık gelir; ayarlardaki **Açılışı izle** sinematiği yeniden oynatır. Telefon dik tutulursa tasarlanmış bir karşılama ekranı çıkar (çana dokununca çalar); oyun ortasında dik tutulursa oyun duraklar.

## Eğitim ve ilk maç
- **İlk açılışta rehberli eğitim** (~1–2 dk, 7 ders): kuleler kendi savunur → çanla kalabalığa vur → zincirle geri çek → zincirle topla + çanla vur → çanla sendelet + zincirle kalkan sök. Her derste dünya donar, el işareti hareketi gösterir; "Geç" ile atlanır. Ayarlar → **Eğitimi yeniden oyna**.
- **Kol tek hamle:** kol düğmesine (ya da kuleye) dokun, hedefe sürükle, bırak. Kol bir hamle yapar, kuleye döner, ~3 sn dinlenir. İptal: parmağı kol düğmesine geri sürükle.
- **1. maç:** çan solda, zincir sağda hazır gelir; altın taşlar (zinciri germe, rezonans) **2. maçtan** itibaren açılır.

## İkon
Kaynak `scripts/icon-src.svg` (Çan-Dev: bakır kubbeli bronz çan, fırın ağzı, zincir). PNG'leri yeniden üretmek için: `NODE_PATH=$(npm root -g) node scripts/icons.mjs`.

## Kontroller
| Eylem | PC | Telefon (yatay, tek parmak) |
|---|---|---|
| Yapı yerleştir | Kartı yuvaya sürükle (ya da yuvaya tıkla) | Aynı |
| Kolu uyandır / seç | Alt köşedeki kol düğmesi, kuleye tıkla, `1` / `2` | Düğmeye ya da kuleye dokun |
| Çan: vur | Nişan al, sol tık | Parmağı sürükle (nişangâh parmağın üstünde), kaldır |
| Zincir: düşman sürükle | Düşmanı tut, bırakılacak yere sürükle | Düşmana dokun, sonra varış noktasına dokun (ya da sürükle) |
| Zincir: ger | Altın işaretli taşa tıkla | Altın taşa dokun |
| İptal | Sağ tık / `Esc` (ikinci `Esc` kolu bırakır) | Kol düğmesine ya da "İptal" alanına geri sürükle |
| Kolu kuleye geri gönder | Seçili kol düğmesine tekrar tıkla | Aynı |
| Doğrul | `Boşluk` ya da düğmeyi basılı tut | Düğmeyi basılı tut |
| Kuruluma dön | `R` ya da düğme | Düğme |

## Test için adres parametreleri
`?fresh` eğitimi, öğretimi ve açılışı sıfırlar · `?training` eğitimi açar · `?nointro` açılışı atlar · `?auto=bell,winch` dizilimi kurup başlatır · `?bot` / `?bot=res` botu açar · `?fast` 4× hız · `?jump=final` doğrudan finale · `?match=2` 2. maçtan başlat (altın taşlar açık) · `?coop=host` / `?coop=guest` iki pencerede co-op.

## Belgeler
- Tasarım: `docs/superpowers/specs/2026-11-30-manastir-prototip-design.md`
- Plan: `docs/superpowers/plans/2026-11-30-manastir-prototip.md`
- Gözlem formu: `docs/gozlem-formu.md`
- Varlık kaynakları: `docs/varliklar.md`
