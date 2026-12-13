<p align="center">
  <img src="assets/anim/t3code.gif" width="112" alt="">
</p>

<h1 align="center">T3 Code Discord Presence</h1>

<p align="center">
  T3 Code'daki kodlama ajanının ne yaptığını Discord etkinlik kartında gösterir:<br>
  kullandığın model, ajanın şu an ne yaptığı ve ne kadar süredir çalıştığı.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/t3code-presence"><img src="https://img.shields.io/npm/v/t3code-presence?color=c9a227&label=npm" alt="npm"></a>
  <a href="https://github.com/UnqowNn/t3code-presence/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/UnqowNn/t3code-presence/ci.yml?branch=main&label=CI" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT"></a>
  <img src="https://img.shields.io/badge/Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-555" alt="Windows, macOS, Linux">
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="#kurulum">Kurulum</a> ·
  <a href="#gizlilik">Gizlilik</a> ·
  <a href="#ayarlar">Ayarlar</a>
</p>

---

<p align="center">
  <img src="assets/anim/claude.gif" width="104" alt="Claude">
  <img src="assets/anim/openai.gif" width="104" alt="GPT / Codex">
  <img src="assets/anim/gemini.gif" width="104" alt="Gemini">
  <img src="assets/anim/cursor.gif" width="104" alt="Cursor">
  <img src="assets/anim/opencode.gif" width="104" alt="OpenCode">
  <br>
  <img src="assets/anim/phase-thinking.gif" width="56" alt="Düşünüyor">
  <img src="assets/anim/phase-working.gif" width="56" alt="Çalışıyor">
  <img src="assets/anim/phase-editing.gif" width="56" alt="Kod düzenliyor">
  <img src="assets/anim/phase-command.gif" width="56" alt="Komut çalıştırıyor">
  <img src="assets/anim/phase-waiting.gif" width="56" alt="Onay bekliyor">
  <img src="assets/anim/phase-idle.gif" width="56" alt="Boşta">
</p>

Kartta bir **model işareti** (büyük görsel) ve bir **durum rozeti** (küçük görsel) bulunur. İkisi de noktalardan oluşan animasyonlardır: büyük görsel modele, rozet ajanın yaptığı işe göre değişir. Model işareti aşamaya da tepki verir: düşünürken kıvılcımlanır, kod düzenlerken satır satır yazılır, komut çalışırken taranır, seni beklerken kehribar renkli bir dalga yayar.

<p align="center">
  <img src="assets/anim/claude-thinking.gif" width="80" alt="Düşünüyor">
  <img src="assets/anim/claude-working.gif" width="80" alt="Çalışıyor">
  <img src="assets/anim/claude-editing.gif" width="80" alt="Kod düzenliyor">
  <img src="assets/anim/claude-command.gif" width="80" alt="Komut çalıştırıyor">
  <img src="assets/anim/claude-waiting.gif" width="80" alt="Onay bekliyor">
  <img src="assets/anim/claude-idle.gif" width="80" alt="Boşta">
</p>

```
T3 Code oynuyor
Kod düzenliyor                        ← ajanın şu an yaptığı iş
Claude Opus 5.5 · +1 paralel görev    ← model ve aynı anda çalışan diğer thread'ler
12:34 geçti                           ← bu çalışmanın başlangıcından beri geçen süre
```

## Özellikler

- **Canlı durum:** *Düşünüyor*, *Dosyaları okuyor*, *Kod düzenliyor*, *Komut çalıştırıyor*, *Kod tabanında arıyor*, *Web'de araştırıyor*, *Onay bekliyor*, *Boşta*…
- **Modele göre değişir:** Claude, GPT/Codex, Gemini, Cursor ve OpenCode için ayrı animasyon ve okunabilir model adı (`claude-opus-5-5` → *Claude Opus 5.5*).
- **Noktalardan animasyonlar:** Koddan üretilen, kesintisiz dönen özgün çizimler; şirket logosu yok. İşaretler, yaylı noktalarla halftone çizilmiş ışıklı 3B şekillerdir. Bir akış alanı ve görünmez gezgin bir imleç noktaları iter, parlak noktalar hafifçe ışır. 6 işaret × 6 aşama, Discord'un gerçekte gösterdiği ~80 px için ayarlandı.
- **Paralel işler:** Birden fazla thread çalışıyorsa önce onay bekleyeni, yoksa en son çalışanı gösterir ve yanına `+N paralel görev` yazar. Görselde iki model çapraz durur ve aralarında bir ışık paketi gidip gelir.
- **Subagent'lar:** Bir thread subagent çalıştırırken işaretinin altında subagent'ın küçük işareti çıkar; görev aşağı gider, sonuç geri gelir. Subagent'lar paralel iş olarak sayılmaz.

<p align="center">
  <img src="assets/anim/duo-claude-openai.gif" width="80" alt="Claude ve GPT paralel çalışıyor">
  <img src="assets/anim/sub-claude-claude.gif" width="80" alt="Claude ve subagent'ı">
  <img src="assets/anim/sub-openai-gemini.gif" width="80" alt="GPT ve Gemini subagent'ı">
</p>

- **Resmi ve salt okunur:** T3 Code'un kendi MCP uç noktasına OAuth ile bağlanır ve sadece `orchestration:read` yetkisi ister. Thread başlatamaz, mesaj gönderemez, durduramaz.
- **T3 Code'u takip eder:** Otomatik başlatma açıksa arka planda sessizce bekler; T3 Code açılınca kart görünür, kapanınca kart temizlenir ve T3 Code yeniden açılana kadar Discord bağlantısı kapatılır.
- **Varsayılan olarak gizli:** Sadece model ve durum gösterilir. Prompt'lar, dosya adları, thread başlıkları ve proje adları Discord'a gönderilmez.
- **Sessiz ve dayanıklı:** T3 Code ile Discord'un açılmasını bekler, bağlantı koparsa kendisi yeniden bağlanır, uzun süre boşta kalınca kartı gizler.

## Gereksinimler

- Aynı bilgisayarda [T3 Code](https://t3.codes) masaüstü uygulaması (veya `t3 serve`)
- Discord masaüstü uygulaması
- Node.js 20 veya üstü (Windows kurulum betiği yoksa kendisi kurar)

## Kurulum

**Windows** (PowerShell):

```powershell
irm https://raw.githubusercontent.com/UnqowNn/t3code-presence/main/install/install.ps1 | iex
```

**macOS / Linux**:

```bash
curl -fsSL https://raw.githubusercontent.com/UnqowNn/t3code-presence/main/install/install.sh | sh
```

**Node.js zaten kuruluysa:**

```bash
npx t3code-presence setup
```

Bu kadar. Kurulum dört şey yapar ve istediğin zaman yeniden çalıştırabilirsin (tamamlanan adımlar atlanır):

1. `t3code-presence` komutunu npm'den kurar.
2. T3 Code'da **salt okuma** iznini onaylaman için tarayıcıyı bir kez açar.
3. Otomatik başlatmayı açar, bilgisayara her girişte gizlice çalışır.
4. Kartı hemen arka planda başlatır.

Kurulumdan önce T3 Code'u aç. Sonradan her şeyi kaldırmak için: `t3code-presence uninstall`.

<details>
<summary>Kaynaktan kurulum</summary>

```bash
git clone https://github.com/UnqowNn/t3code-presence.git
cd t3code-presence
npm install && npm run build && npm install -g .
t3code-presence setup
```

`npm install -g .` komutu `t3code-presence` komutunu bu klasöre bağlar. Klasörü taşıma, otomatik başlatma da bu klasörü kullanır.

</details>

### Giriş hakkında

Kurulum (veya `login`) tarayıcıda T3 Code'un onay sayfasını açar. Sayfa bir **sign-in code** isterse T3 Code'da **Settings → Sharing & access** bölümünden tek kullanımlık bir kod oluştur (veya `t3 auth pairing create --scope orchestration:read --ttl 10m` komutunu çalıştır) ve kutuya yapıştır. Bu koda şifre gibi davran, kimseyle paylaşma. Ardından **Read only** seçeneğini seçip onayla.

Giriş 30 gün geçerlidir. Süresi dolunca kart kaybolur ve log dosyası `login` komutunu yeniden çalıştırmanı söyler. Erişimi istediğin an **Settings → Sharing & access** bölümünden iptal edebilirsin.

## Komutlar

| Komut | Ne yapar |
| --- | --- |
| `setup` | Tek adımda kurulum: giriş, otomatik başlatma, arka planda çalıştırma |
| `login` | T3 Code'a bağlanır (salt okunur OAuth) |
| `start` | Kartı ön planda çalıştırır (`--verbose` ile ayrıntılı log) |
| `stop` | Çalışan kartı durdurur |
| `status` | Bağlantı durumunu ve kartın önizlemesini terminalde gösterir |
| `autostart on` / `off` | Bilgisayara girişte gizlice başlatmayı açar/kapatır |
| `config` / `config init` | Geçerli ayarları gösterir / örnek ayar dosyası oluşturur |
| `logout` | Kayıtlı girişi siler |
| `uninstall` | Durdurur, otomatik başlatmayı kaldırır, giriş/ayar/log dosyalarını siler |

## Gizlilik

| Discord'a gönderilir | Asla gönderilmez |
| --- | --- |
| Model adı ve sağlayıcısı | Prompt'lar, yanıtlar, düşünme metni |
| Genel bir durum (ör. *Kod düzenliyor*) | Dosya adları, yollar, komutlar, arama ifadeleri |
| Çalışmanın başlangıç zamanı, paralel iş sayısı | Thread başlıkları |
| Proje adı, **sadece `showProject` açıksa** | Depolarındaki herhangi bir içerik |

Durum şöyle belirlenir: uygulama, çalışan thread'in en yeni aktivite öğesini `maxCharsPerItem: 1` ile ister, böylece mesaj ve araç metni gelmez. Öğenin türüne (`reasoning`, `command_execution`…) ve araç çağrılarında etiketin ilk kelimesine ("Read", "Edit", "Searched"…) bakarak genel bir aşama seçer. O etiket sadece bir sorgu süresince bilgisayarının belleğinde kalır.

Giriş bilgileri `~/.t3code-presence/auth.json` dosyasında saklanır.

## Ayarlar

`~/.t3code-presence/config.json` (örnek dosya için: `t3code-presence config init`):

| Anahtar | Varsayılan | Açıklama |
| --- | --- | --- |
| `language` | `"en"` | Kart dili: `"en"` veya `"tr"` |
| `showProject` | `false` | Proje adını da göster |
| `showElapsed` | `true` | Geçen süreyi göster |
| `showParallelCount` | `true` | `+N paralel görev` bilgisini göster |
| `idleTimeoutMinutes` | `10` | İş bitince *Boşta* kartını bu kadar dakika tut; `0` kartı hemen gizler |
| `pollIntervalMs` | `4000` | T3 Code'un ne sıklıkla kontrol edileceği (2000–60000) |
| `buttons` | `[]` | En fazla iki `{ "label", "url" }` bağlantı butonu |
| `animated` | `true` | Animasyonlu görseller; `false` durağan görselleri kullanır |
| `discordClientId` | hazır uygulama | Kendi Discord uygulamanı kullan |
| `assetBaseUrl` | bu repo (jsDelivr) | `anim/<key>.gif` ve `<key>.png` dosyalarının bulunduğu HTTPS klasör; `false` Discord Art Assets'i kullanır |
| `t3Url` | otomatik | T3 Code sunucu adresi; varsayılan `http://127.0.0.1:3773` |

Ortam değişkenleri dosyadaki ayarları geçersiz kılar: `T3CODE_PRESENCE_CLIENT_ID`, `T3CODE_PRESENCE_T3_URL`, `T3CODE_PRESENCE_LANG`, `T3CODE_PRESENCE_HOME`.

## Sorun giderme

- **`status` "Signed in: no" diyor:** `t3code-presence login` komutunu çalıştır.
- **Kart görünmüyor:** Discord'da *Ayarlar → Etkinlik Gizliliği → Algılanan etkinlikleri başkalarıyla paylaş* seçeneğinin açık olduğunu ve tarayıcı sürümü değil masaüstü Discord'un çalıştığını kontrol et. Sonra `~/.t3code-presence/presence.log` dosyasına bak.
- **"Another instance is already running":** Otomatik başlatma zaten çalıştırmış. `t3code-presence status` ile pid'i görebilirsin.

## Uyarı

Bu bir topluluk projesidir. T3 Code ekibi, Discord, Anthropic, OpenAI, Google, Cursor veya OpenCode tarafından yapılmamış, onaylanmamış ve desteklenmemektedir. Kart görselleri bu firmaların logoları değil, özgün nokta tasarımlarıdır.

## Lisans

[MIT](LICENSE)
