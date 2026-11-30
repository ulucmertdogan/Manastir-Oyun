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
`?fresh` öğretimi sıfırlar · `?auto=bell,winch` dizilimi kurup başlatır · `?bot` / `?bot=res` botu açar · `?fast` 4× hız · `?jump=final` doğrudan finale · `?coop=host` / `?coop=guest` iki pencerede co-op.

## Belgeler
- Tasarım: `docs/superpowers/specs/2026-11-30-manastir-prototip-design.md`
- Plan: `docs/superpowers/plans/2026-11-30-manastir-prototip.md`
- Gözlem formu: `docs/gozlem-formu.md`
- Varlık kaynakları: `docs/varliklar.md`
