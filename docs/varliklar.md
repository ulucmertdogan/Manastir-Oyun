# Varlık Kaynakları

Bu prototipte **dışarıdan alınmış hazır model, doku, ses ya da yazı tipi yok.**

| Tür | Kaynak |
|---|---|
| 3D geometri (manastır, köprü, çan, vinç, düşmanlar, dev) | Kodla üretildi: `src/render/builders.ts` (Three.js ilkel şekilleri, el yapımı hissi için köşe oynatma) |
| Dokular (taralı "AÇIK" deseni, sis) | Çalışma anında canvas ile çizildi |
| Gökyüzü | Basit gradyan gölgelendirici (`src/render/view.ts`) |
| Sesler (çan, zincir, rezonans, gümbürtü) | Web Audio API ile sentezlendi: `src/audio/audio.ts` |
| Simgeler | Satır içi SVG (`src/ui/hud.ts`), emoji simgeleri işletim sisteminden |
| Oyun ikonu | Elle çizilmiş SVG: `scripts/icon-src.svg`, PNG'ler `scripts/icons.mjs` ile üretilir |
| Kütüphane | three.js 0.170 (MIT lisansı) |

Satın alma gerektiren bir varlık seçilmedi. Böyle bir ihtiyaç doğarsa önce sorulacak.
Görsel referans: `docs/konsept/konsept-referans.png` (kullanıcının paylaştığı konsept; oyunda kullanılmıyor, yalnızca renk/ölçek referansı).
