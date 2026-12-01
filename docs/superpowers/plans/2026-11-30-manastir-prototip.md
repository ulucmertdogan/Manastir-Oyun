# Manastır Tarayıcı Prototipi — Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Hedef:** Tasarım belgesindeki ilk bölümün tarayıcıda oynanabilir hali. Akış şöyle: kurulum, iki dalga, dönüşüm, final, sonuç ve yeniden deneme.

**Mimari:** Oyun kuralları `src/sim` altında saf ve deterministik TypeScript olarak yazılır. Simülasyon 60 Hz sabit adımla çalışır ve oyuncudan yalnızca komut alır. `src/render` (Three.js), `src/ui` (DOM, giriş) ve `src/audio` (Web Audio) bu durumu okur. Co-op katmanı aynı komutları pencereler arasında taşır.

**Teknoloji:** Vite, TypeScript, Three.js, Vitest, Playwright (önceden kurulu Chromium), vite-plugin-singlefile.

**Spec:** `docs/superpowers/specs/2026-11-30-manastir-prototip-design.md`

## Global Kısıtlar

- Arayüz metinlerinin tamamı Türkçe.
- Satın alınan ya da dış kaynaklı varlık yok. Geometri kodla, ses Web Audio sentezle üretilir.
- Simülasyon, `Math.random` ve gerçek zaman kullanmaz. Rastgelelik tohumlu RNG'den gelir.
- Koordinatlar: zemin düzlemi (x, z), birim metre. Köprü yolu `s` (yol boyu mesafe) ve `lat` (yanal sapma) ile tanımlanır.

## Review Focus

1. Kol uyanıkken dalga biter ya da final başlarsa kol durumu temizlenmeli, kule takılı kalmamalı.
2. Zincirin bağlı olduğu düşman ölür ya da kapıya ulaşırsa gerili zincir ve sürükleme güvenle iptal olmalı.
3. Aynı karede iki komut (vur ve iptal) gelirse yalnızca sırayla işlenmeli, çift vuruş olmamalı.
4. Sekme arka plana geçince büyük zaman sıçraması olmamalı. Adım biriktirme en fazla 0,25 saniye.
5. "Kuruluma Dön" ardı ardına basıldığında maç sayacı bir kez artmalı ve önceki dizilim korunmalı.

---

### Görev 1: İskelet ve simülasyon çekirdeği
- `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html` oluşturulur.
- `src/sim/` altına şu dosyalar yazılır: `types.ts`, `rng.ts`, `path.ts`, `config.ts`, `waves.ts`, `sim.ts`.
- **Arayüz:**
  - `createGame(opts:{seed:number, layout:[Kind,Kind], coop?:boolean}): Game`
  - `step(g:Game, cmds:Command[], dt:number): GameEvent[]`
  - Tipler: `Kind = 'bell'|'winch'`, `Phase`.
- **Testler** (`tests/sim/*.test.ts`):
  - Kule ateşi: kol uyanınca durur, bırakınca devam eder.
  - Dalga ilerleyişi ve kapı hasarı.

### Görev 2: Kombinasyonlar
- **Testler:**
  - Zincir sonra çan: yığın oluşur, tek vuruşta 3'ten fazla düşmana isabet eder.
  - Çan sonra zincir: kalkan söküldü. Dengedeki muhafıza zincir atılırsa `chainBlocked` olayı çıkar ve kalkan kalır.
  - Rezonans: düşmanlar ankraja doğru sıralı sersemler. Iskada `resonanceHit` olayı yoktur.
  - Sabitlenmiş zincir 6 saniye kalır, kol uykuya döner.

### Görev 3: Final ve dönüşüm
- **Testler:**
  - Şövalye kapıya üç kez vurur.
  - "Doğrul" 2 saniye basılı tutulunca dönüşüm başlar.
  - Sol ve sağ yuva eşlemesi korunur.
  - Kalkan dayama zinciri sektirir. Ağır vuruşun ardından gelen açık pencerede zincir kalkanı söker.
- **Botlu testler** (`tests/sim/bot.ts`):
  - Çan + vinç kazanır.
  - Çift çan kazanır.
  - Pasif oyuncu kaybeder.

### Görev 4: Sahne ve oynanabilir arayüz
- **Render:** köprü, manastır, kuleler, düşmanlar, zincir (katener ve gerili hal), çan salınımı, dönüşüm, final kamerası.
- **UI:**
  - Kurulum, önizleme, dalga şeridi, kol düğmeleri, nişangâh (dokunmada ofsetli), iptal, "Doğrul", sonuç ekranı.
  - Ayarlar: kamera sarsıntısı, aynı dalgalar, öğretimi sıfırla.
- **Ses:** çan, zincir, rezonans "çın" sesleri, gümbürtü.
- **Doğrulama (Playwright akış testi):** kurulum → dalgalar → final → sonuç → kuruluma dön. Ekran görüntüleri alınır.

### Görev 5: Mobil
- Telefon öykünmesinde tek parmakla zincir sabitlenir, ardından çan vurulur.

### Görev 6: Sanat cilası (savunma sahnesi) ve gerçek oynanış görüntüleri

### Görev 7: Maç özeti, karar ipucu, gözlem formu

### Görev 8: Co-op
- İki pencere, `BroadcastChannel` üzerinden bağlanır.
- **Playwright:** iki pencere de aynı rezonans sırasını görür.
