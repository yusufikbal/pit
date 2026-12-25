# PIT — Patent Intelligence & Tracking

**Patent Intelligence & Tracking.** Avrupa patentlerinin (EP) itiraz (opposition) ve temyiz (appeal) süreçlerini European Patent Register verilerinden çeken, hukuki durumu sınıflandıran ve soldan sağa ilerleyen bir timeline üzerinde gösteren web uygulaması. Timeline, raporlarda kullanılabilecek kalitede PNG olarak indirilebilir.

Temel akış: **Search Patent → Explore Proceedings → Download Timeline**

EPO verisine ulaşılamadığında (API anahtarı yok, patent bulunamadı, servis kapalı) **manuel mod** kullanılır: tarihler elle girilir, itiraz ve temyiz için kritik süreler EPC kurallarına göre otomatik hesaplanır.

> PIT genel bir patent arama motoru değildir. Yalnızca EPO itiraz ve temyiz süreçlerini kapsar; ulusal geçerlilik, ulusal mahkemeler ve UPC kapsam dışıdır.

---

## İçindekiler

1. [Hızlı başlangıç](#hızlı-başlangıç)
2. [EPO OPS API erişim bilgileri](#epo-ops-api-erişim-bilgileri)
3. [Environment variables](#environment-variables)
4. [Veri kaynakları ve kapsam](#veri-kaynakları-ve-kapsam)
5. [Manuel mod](#manuel-mod)
6. [Veri kapsamı sınırlamaları](#veri-kapsamı-sınırlamaları)
7. [Hukuki doğruluk kuralları](#hukuki-doğruluk-kuralları)
8. [Mimari](#mimari)
9. [Test](#test)
10. [Deployment](#deployment)
11. [Doğrulama durumu](#doğrulama-durumu)

---

## Hızlı başlangıç

Gereksinim: Node.js 20 veya üzeri (22 önerilir).

```bash
npm install
cp .env.example .env.local      # EPO_CONSUMER_KEY ve EPO_CONSUMER_SECRET değerlerini girin
npm run dev                     # http://localhost:3000
```

Production:

```bash
npm run build
npm start
```

### Çalışma modları: PIT Europe ve PIT Manual

| Mod | Ne yapar |
|---|---|
| **PIT Europe** | EP numarasıyla European Patent Register verisini EPO OPS üzerinden çeker. API erişilemezse açık bir hata gösterilir; yerine başka veri konmaz. |
| **PIT Manual** | Tarihler elle girilir, itiraz ve temyiz süreleri otomatik hesaplanır (bkz. Manuel mod). |

Demo verisi kullanıcı arayüzünden kaldırıldı ve sunucuda varsayılan olarak kapalıdır. Kod ve testler için tutulur; geliştirmede `PIT_DEMO_MODE=true` ile yalnızca API'de (`mode=demo`) açılabilir.

### API onayı geldiğinde

1. `.env.local` (yerel) veya Vercel → Settings → Environment Variables içine yalnızca `EPO_CONSUMER_KEY` ve `EPO_CONSUMER_SECRET` ekleyin; yerelde sunucuyu yeniden başlatın, Vercel'de yeniden deploy edin.
2. `/api/health` → `"configured": true` göstermeli.
3. `/api/health?check=1` → OAuth token alır, EP2962690 için tek bir gerçek Register isteği yapar ve parser özetini döner (tarih türleri, procedural-step fazları, opponent/appeal sayıları). `?number=EP…` ile başka bir patent denenebilir. Anahtar ya da token yanıtta asla yer almaz.
4. Uygulamada Live modda EP2962690'ı arayıp sonucu Demo moddaki Register extract ile karşılaştırın. Farklar, canlı OPS yanıtının yapısına göre parser'ın ayarlanması gereken yerleri gösterir.

> Live entegrasyon (OAuth, istekler, parser) gerçek OPS'a karşı **henüz test edilmedi**; yalnızca gerçek OPS yanıt örnekleri (fixture) ve mock `fetch` ile test edildi.

### Geçmiş ve kayıtlı dosyalar

Live/Demo'da aranan patentler ve manuel moddaki dosyalar ana sayfada **Recent** listesinde görünür (kaynak etiketi Live / Demo / Manual, durum ve zaman ile). Manuel dosyalar otomatik kaydedilir ve manuel moddaki **Saved manual cases** listesinden açılır. Bir Live/Demo sonucundaki **Edit in manual mode** butonu, sonucu düzenlenebilir bir manuel dosyaya dönüştürür. Tüm bu veriler yalnızca o tarayıcıda (`localStorage`) tutulur; sunucuya gönderilmez.

---

## EPO OPS API erişim bilgileri

1. https://developers.epo.org/ adresinde hesap oluşturun.
2. **My Apps → Add a new app** ile bir uygulama oluşturun ve OPS ürününü seçin.
3. Uygulamanın **Consumer Key** ve **Consumer Secret** değerlerini `.env.local` dosyasına yazın.
4. Ücretsiz kullanım, EPO fair-use koşullarına tabidir (haftalık yaklaşık 4 GB). Ayrıntılar için OPS kullanım koşullarına bakın: https://www.epo.org/en/service-support/ordering/ops-terms-and-conditions

Kimlik doğrulama tamamen sunucu tarafında yapılır (OAuth 2.0 client credentials). Credentials ve token'lar tarayıcıya hiçbir zaman gönderilmez.

> **Bu teslimatta credentials sağlanmadı.** Uygulama credentials olmadan açık bir hata gösterir: "EPO credentials not configured" (HTTP 503, `CREDENTIALS_MISSING`).

---

## Environment variables

| Değişken | Zorunlu | Varsayılan | Açıklama |
|---|---|---|---|
| `EPO_CONSUMER_KEY` | evet | — | OPS Consumer Key |
| `EPO_CONSUMER_SECRET` | evet | — | OPS Consumer Secret |
| `EPO_OPS_BASE_URL` | hayır | `https://ops.epo.org/3.2` | OPS taban URL'i |
| `EPO_TIMEOUT_MS` | hayır | `15000` | İstek başına zaman aşımı |
| `PIT_CACHE_TTL_SECONDS` | hayır | `3600` | Register yanıtlarının sunucu cache süresi |
| `EPO_WEEKLY_QUOTA_GB` | hayır | `4` | Alttaki kota göstergesinin haftalık limiti (EPO başlıkta kota bildirirse o kullanılır) |
| `PIT_DEMO_MODE` | hayır | kapalı | `true`: demo verisini API'de açar (yalnızca geliştirme/test) |

---

## Veri kaynakları ve kapsam

**Birincil kaynak:** European Patent Register. Veriler yalnızca **EPO Open Patent Services (OPS) v3.2 Register servisi** üzerinden alınır:

```
GET https://ops.epo.org/3.2/rest-services/register/publication/epodoc/{EPnnnnnnn}/biblio,events,procedural-steps
GET https://ops.epo.org/3.2/rest-services/register/application/epodoc/{EPyyyy0nnnnnn}/biblio   (WO → EP: WIPO'nun bildirdiği EP başvuru numarasıyla)
GET https://ops.epo.org/3.2/rest-services/register/search?q=pn=WO…                              (WO → EP: ailede EP yoksa)
```

- Register servisi yalnızca **epodoc** formatını kabul eder (`EP3689365`). Kind code (B1) kullanıcı arayüzünde gösterilir, sorguda kullanılmaz.
- `biblio`, `events` ve `procedural-steps` OPS Reference Guide'a göre tek istekte birleştirilebilir. OPS bu birleşimi reddederse PIT yalnızca `biblio` ister ve eksik kalan constituent'ları kullanıcıya bildirir.
- register.epo.org **scrape edilmez**. Register'ın kullanım koşulları robotlarla otomatik erişime izin vermez. PIT yalnızca görüntüleme amaçlı link verir.

| İstenen veri | Kaynak | Durum |
|---|---|---|
| Bibliographic data (numaralar, başlık, sahip, tarihler, rüçhan) | OPS Register `biblio` | ✅ Gerçek OPS yanıtlarıyla doğrulandı |
| Register durumu (`ep-patent-status`) | OPS Register `biblio` | ✅ Doğrulandı |
| Opposition data (opponent, temsilci, itiraz tarihi, opponent durumu) | `biblio/opposition-data` | ✅ Doğrulandı (EP2771468: 9 opponent) |
| "No opposition filed" | `opposition-data/opposition-not-filed`, event `0009261`, status code 7 | ✅ Doğrulandı |
| Appeal data (T numarası, board, başvuru, gerekçe, sonuç) | `biblio/office-specific-bib-data/ep-appeal-data` | ✅ Doğrulandı (T 844/18) |
| Hükümsüzlük tarihi | `biblio/date-of-revocation` | ✅ Doğrulandı |
| Legal events | OPS Register `events` | ✅ Yapı doğrulandı. İtiraz/temyize özgü event kodları ⚠️ resmî olarak listelenmiyor |
| Procedural history | OPS Register `procedural-steps` | ✅ Yapı doğrulandı. İtiraz/temyiz adım kodları ⚠️ resmî olarak listelenmiyor |
| İstemler (claims) ve yayın tarihleri | OPS `published-data` full text (`claims`); yayın tarihleri ve bülten numaraları Register `biblio/publication-reference` | ✅ Parser gerçek OPS yanıtıyla doğrulandı (EP2400812 A1). ⚠️ Canlı istek henüz test edilmedi |
| Document references | — | ❌ OPS Register doküman listesi sunmuyor. Register "All documents" sekmesine link verilir |
| Boards of Appeal decisions | — | ❌ Herkese açık bir REST API yok (yalnızca ücretli bulk dataset veya ECLI sitemap). Karar veritabanına arama linki verilir |

"Doğrulandı" ifadesi, parser'ın gerçek OPS v3.2 yanıtlarıyla test edildiği anlamına gelir (`src/lib/epo/__fixtures__`, MIT lisanslı kaynak). Canlı bir OPS çağrısı bu geliştirme ortamından yapılamadı; ayrıntılar [Doğrulama durumu](#doğrulama-durumu) bölümünde.

---

## Manuel mod

EPO API'si olmadan çalışır; hiçbir dış servise istek gönderilmez. Erişim yolları:

- Ana sayfada arama çubuğunun altındaki **Enter dates manually** bağlantısı,
- Arama başarısız olduğunda hata kartındaki **Enter dates manually** butonu (aranan numara forma aktarılır),
- Doğrudan link: `/?mode=manual`.

Girilen veriler yalnızca o tarayıcıda (`localStorage`) saklanır. Sonuçlar her yerde "manual entry — not verified against the European Patent Register" olarak etiketlenir; durum sınıflandırması asla "verified" sayılmaz. Timeline, durum sınıflandırması ve PNG export, API modundakilerle aynı bileşenleri kullanır.

**Girilebilen bilgiler:** mention of grant (zorunlu), opponent'lar ve itiraz tarihleri, Opposition Division turları (celp, Rule 116(1) tarihi, duruşma, karar türü, yazılı kararın tarihi, isteğe bağlı gerçek tebliğ tarihi, Rule 82(2) bildirimi), birden fazla temyiz (T numarası, temyiz eden, başvuru, gerekçe, gerekçenin karşı tarafa tebliği, Board celbi ve duruşması, sonuç), EPO'nun belirlediği diğer süreler (ör. Rule 79(1)). Remittal sonrası ikinci bir OD turu eklenebilir.

**Hesaplanan süreler** (`src/lib/manual/deadlines.ts`):

| Süre | Hukuki dayanak | Başlangıç | Süre |
|---|---|---|---|
| İtiraz süresi | Art. 99(1) EPC | Tescilin yayımı (mention of grant) | 9 ay |
| Yazılı beyanlar için son tarih | Rule 116(1) EPC | Celpte belirlenir (girilir, hesaplanmaz) | — |
| Temyiz başvurusu + temyiz ücreti | Art. 108 c.1–2 EPC | OD kararının tebliği | 2 ay |
| Temyiz gerekçesi | Art. 108 c.3 EPC | OD kararının tebliği | 4 ay |
| Gerekçeye cevap | Art. 12(1)(c) RPBA 2020 | Gerekçenin tebliği | 4 ay |
| Yeniden inceleme talebi | Art. 112a(4) EPC | Board kararının tebliği | 2 ay |
| Basım ücreti ve çeviriler | Rule 82(2) EPC | Rule 82(2) bildiriminin tebliği | 3 ay |
| EPO'nun belirlediği diğer süreler | Rule 132 EPC | Bildirimin tebliği | girilen ay |

- **Tebliğ:** Üzerinde 01.11.2023 ve sonrası tarih bulunan belgeler, üzerindeki tarihte tebliğ edilmiş sayılır (Rule 126(2)/127(2) EPC). Daha önceki tarihli belgelerde eski 10 gün kuralı uygulanır. Gerçek tebliğ tarihi girilirse o kullanılır.
- **Ay hesabı:** Rule 131(4) EPC; karşılık gelen gün yoksa ayın son günü.
- **Rule 134(1) EPC:** Cumartesi/pazar'a denk gelen süre sonu ilk iş gününe kayar. **EPO kapalı günleri (resmî tatiller) dahil değildir**; Official Journal'dan kontrol edilmelidir.
- **Durum takibi:** Her süre için ilgili işlem girildiyse "Met" ya da "After time limit", girilmediyse kalan gün, 14 gün ve altı için "Due soon", süre geçtiyse "Expired" gösterilir. İtiraz süresinden sonra girilen itirazlar için uyarı verilir.
- **Sınıflandırma:** Manuel modda girilen karar sonuçları esas alınır ve 4 aylık muhafazakâr pencere yerine hesaplanan kesin Art. 108 süresi kullanılır. Örneğin OD hükümsüzlük kararı + süresinde temyiz girilmemesi = "Patent Finally Revoked (based on entered data)".

PIT'in hesapları hukuki danışmanlık değildir. Her süre, resmî EPO bildirimiyle karşılaştırılmalıdır.

### İstemler (Claims)

Sonuç sayfasındaki **06 Claims** bölümü, patentin istem setlerini EPO tam metin veritabanından gösterir:

```
GET https://ops.epo.org/3.2/rest-services/published-data/publication/docdb/EP.{nnnnnnn}.{B1}/claims
```

- **Yayımlanan sürümler.** İstem içeren her EP yayını bir satırda listelenir: A1/A2 (başvuru, Art. 93), B1 (tescil edildiği haliyle, Art. 98), B2 (itirazda değiştirilmiş haliyle, Art. 103), B3 (sınırlandırılmış haliyle, Art. 105c). Her satırda yayın tarihi ve European Patent Bulletin numarası bulunur. En son B yayını "Latest published", öncekiler "Superseded" olarak işaretlenir. Kesin olarak hükümsüz kılınmış patentte "Revoked" yazar. Bu işaretler PIT türetimidir; ulusal geçerlilik kapsamda değildir.
- **Tarihler bulunur, metin isteğe bağlıdır.** Sürüm listesi Register verisinden gelir ve ek istek gerektirmez. İstem metni ancak bölüm açıldığında, seçilen sürüm için tek bir OPS isteğiyle çekilir. Sonuç sunucuda 24 saat, tarayıcıda oturum boyunca saklanır.
- **Dil.** Yalnızca İngilizce metin gösterilir. B yayınlarında EPO üç resmî dili (EN/DE/FR) gönderir, PIT yalnızca EN'i iletir. İngilizce metni olmayan bir A yayınında, yayın dili bir notla gösterilir.
- **Metindeki görseller.** EPO bazı formülleri, kimyasal yapıları ve tabloları istem metninde görsel olarak yayımlar. OPS bu görselleri tek tek vermez. PIT, görselin metindeki yerini etiketli bir kutuyla gösterir (ör. "Chemical formula imgb0001"). Kutuya tıklanınca **Original pages** görünümü açılır. Bu görünüm, orijinal yayının istem sayfalarını OPS sayfa görüntüleri olarak gösterir (`published-data/images`; TIFF sunucuda PNG'ye çevrilir, PDF bağlantısı da verilir). Sayfa aralığı OPS images inquiry yanıtındaki `CLAIMS` bölümünden alınır.
- **Bağımlılık.** "Independent claim" ve "Refers to claim N" işaretleri PIT tarafından istem metninden türetilir ("claim 1", "claims 1 to 3", "any preceding claim", "Anspruch", "revendication"). Bu işaretler biçimsel bir okumadır; hukuki kategori değerlendirmesi değildir.
- **Hukuki uyarılar.** Durum sınıflandırmasına göre bir not gösterilir. Örnekler: hükümsüz kılınan patentte "yalnızca referans için"; değiştirilmiş haliyle sürdürülen ama B2'si henüz verilerde olmayan patentte "B1 istemleri sürdürülen metin değildir".
- **Kanalın kontrolü:** `/api/health?check=1&number=EP2962690&claims=B1` istemleri çeker. Dil, istem sayısı, bağımsız istemler, metindeki görsel sayısı, görsel işaretlemesinin ham örnekleri, sayfa düzeni ve son yanıttaki kota başlıkları döner.

### PIT Latin

Üçüncü mod. EP numarası girilir; PIT, OPS aile servisinden INPADOC genişletilmiş aileyi hukuki işlemlerle birlikte çeker (`/api/latin?number=EP…`) ve Latin Amerika üyelerini gösterir.

- **Başvuru bazında gruplama.** Bir başvurunun yayınları (ör. BR…A2 ve BR…B1) tek satırda birleşir. Hukuki işlemler başvuruya bağlıdır, yayına değil.
- **Doğrudan karşılık / ilişkili başvuru.** Doğrudan karşılık: EP ile aynı rüçhanlar, aynı PCT başvurusunun ulusal aşaması ya da aynı başvuru tarihi ve ortak rüçhan. Diğerleri "Related applications" altında kapalı listelenir; farklı bir buluşu kapsayabilirler.
- **Durum.** Durum bildiren en son INPADOC işleminden çıkarılır (İngilizce açıklamasına göre: granted, intention to grant, refused, appeal against refusal, withdrawn/abandoned/discontinued, lapsed/expired, grant cancelled). Açıklaması tanınmayan bazı ofis kodları ayrıca eşlenir: CA FZDE = abandoned, CIPO kaydıyla doğrulandı (CA3023355). İşlem yoksa B yayını (Kanada'da C) tescil sayılır. İşlemler var ama hiçbiri durum bildirmiyorsa "Status not determined" yazar; "pending" denmez. Hiçbiri yoksa "Published — status not available" yazar. Hükümsüzlük ve dava kayıtları ayrı etiket olarak gösterilir.
- **Azami süre.** Başvuru tarihi + 20 yıl, "calculated" olarak; reddedilmiş, terk edilmiş, düşmüş veya iptal edilmiş başvurularda gösterilmez. Süre uzatmaları ve düzeltmeleri dahil değil.
- **"Yürürlükte" denmez.** Yıllık ücret bilgisi INPADOC'ta yok. Her satırda ulusal ofise (INPI-BR, IMPI, SIC, INPI-AR, INAPI, INDECOPI) ve Espacenet'e doğrulama bağlantısı vardır.
- **Kapsam (EP2922553 ile görüldü).** Brezilya için EPO işlemlerine ek olarak INPI'nin haftalık gazetesi (RPI) okunur: güncel durum, itiraz, hükümsüzlük, dava kayıtları, bölünmüş başvurular (`inpi-data` dalı, `scripts/inpi-gazette.py`); Meksika için yalnızca tescil ve devir işlemleri; Kolombiya için yalnızca yayın.

### PIT Drug Search

Etken madde veya kombinasyon girilir; ilaç patent kütüphanesindeki kayıtlar TR ve EU için gösterilir.

- **Arama:** "Dolutegravir", "Abacavir + Dolutegravir", "dolutegravir, lamivudine". Sonuçlar üç grupta gelir:
  - **Exact match:** aynı etken maddeler.
  - **Combinations:** sorulan maddelerin hepsini içeren kombinasyonlar.
  - **Single ingredients:** sorulan maddelerin tek başına kayıtları.

  Tuz ve form kelimeleri yok sayılır (besylate, sodium, tablet, gel…). Yalnızca ek farkları (Lamivudin/Lamivudine) ve aynı başlangıçlı tek harf hataları tolere edilir. Aynı sınıftaki farklı ilaçlar (Empagliflozin/Dapagliflozin, Losartan/Valsartan) asla eşleşmez. EP/TR/WO numarasıyla arama o patenti anan kayıtları bulur. Eşleşme yoksa başlık ve notlarda metin araması yapılır (ör. ürün adı).
- **Bölge:** Global (TR + EU), TR veya EU.
- **Kayıt kartı:**
  - TR/EU molekül patenti ve veri koruması. Geçmiş tarihler "ended" olarak gösterilir.
  - "Status" sütununda devam eden en geç koruma tarihi ("Until …") ya da "Not running".
  - En erken lansman tarihi.
  - Patent tablosu: EP/TR/WO numarası, TR durumu ("Valid in TR", "May be validated in TR", "Not valid in TR", "Expired in TR", "TR status not stated"), bitiş, SPC, Revoked / Revoked · under appeal / Withdrawn / Not valid ve konu.
  - Patent içermeyen notlar ve tek tıkla orijinal metin.
- **PIT Europe bağlantısı:** EP numarası PIT Europe'ta Register kaydını açar; üstteki şeritle Drug Search'e dönülür.
- **Kütüphane (Library):** Drug Search sayfasındaki "Library" düğmesi.
  - "Upload Excel" ile .xlsx (en çok 4 MB) yüklenir. Dosya önce kontrol edilir: kayıt ve patent sayısı, eklenen/çıkarılan/değişen kayıtlar, uyarılar. "Publish" ile yayımlanır.
  - Her yayın bir sürüm numarası, yükleyen kullanıcı ve dosya adıyla saklanır; bir önceki sürüm yedek olarak tutulur.
  - Beklenen sütunlar: Title, Molekül Patenti (TR), Veri Koruma (TR), Molekül Patenti (EU), Veri Koruma (EU), Açıklama (zorunlu); Earliest Launch Date, Rapor Türü, Rapor Tarihi (isteğe bağlı). Sütun sırası önemli değildir.
- **Saklama:** Vercel Blob, private store (`BLOB_READ_WRITE_TOKEN`). Kütüphane yalnızca oturum açmış kullanıcılara sunucu üzerinden verilir; dosya repoya girmez. Yerelde `.data/` kullanılır (git dışında).
- **Notların okunması:** Açıklama satırları `[TR durumu –] [TR no –] EP no (yıl[ - SPC]): konu` kalıbıyla okunur. Yazım farkları da tanınır: "Possbly", "vald", "TR: 2028, EU: 2033", "ve" ile ayrılmış patentler, "Hükümsüz kılındı, temyizde". Notta TR durumu yazmıyorsa tahmin edilmez; "TR status not stated" gösterilir.

### PIT Global

Premium özet modu. Ana sayfada **PIT Global** seçilince altında bölge seçimi çıkar: Europe, Canada, Latin America (en az biri; seçim tarayıcıda hatırlanır). EP numarası aranınca `/api/global?number=EP…&regions=europe,canada,latin` tek istekte:

- Europe için Register kaydını alır (PIT Europe ile aynı sınıflandırma).
- Canada ve Latin America için INPADOC ailesini **bir kez** çeker ve iki bölgeye ayırır.

Özet sayfasında:
- **At a glance:** EP ve her ülkenin doğrudan karşılığı için durum çipleri.
- **Bölge kartları:** her bölgenin özeti ve "Open PIT …" düğmesi. Bölge sayfası, daha önce alınmış veriyle yeni istek yapmadan açılır.
- Açılan sayfada üstte "Back to the summary" bağlantısı bulunur.

Adres: `?global=EP…&regions=…`.

**Modlar:** Ana çubuk PIT Europe (eski adıyla PIT Live), PIT Canada, PIT Latin ve ayrı duran PIT Global'den oluşur. PIT Manual sayfanın altındaki bağlantıdan (`/?manual=1`) açılır.

### PIT Canada

PIT Latin ile aynı altyapıyı kullanır (`/api/latin?number=EP…&region=canada`); yalnızca ailedeki Kanada (CA) üyelerini gösterir.

- Kanada'da tescil yayını "C" türüdür (ör. CA2926129C). İşlem kaydı yoksa C yayını tescil sayılır.
- Bağlantı: CIPO Canadian Patents Database, numara arama sayfası (https://www.ic.gc.ca/opic-cipo/cpd/eng/search/number.html).
- Süre sonu: başvuru + 20 yıl (hesap). Tamamlayıcı koruma sertifikaları (CSP) dahil değildir.
- Kanada için INPADOC işlem kapsamı canlı veriyle henüz görülmedi. İşlem yoksa durum C yayınından ya da "Published — status not available" olarak verilir.

Ana sayfada mod seçilir (PIT Europe / PIT Latin / PIT Canada), arama kutusu seçili modda arar. Sonuç sayfasında mod değiştirmek aynı EP numarasını diğer modda açar. Adresler: `?q=EP…`, `?latin=EP…`, `?canada=EP…`.

### Latin Amerika aile testi

`/api/health?check=1&number=EP2962690&family=latin` OPS aile servisinden INPADOC genişletilmiş aileyi hukuki işlemlerle birlikte çeker. Latin Amerika üyelerini (AR, BR, CL, CO, MX, PE …) yayın ve başvuru numarası, tarihleri ve INPADOC hukuki işlemleriyle listeler. `&family=all` ek olarak tüm ülkelerin üye ve hukuki işlem sayılarını verir. Amaç, PIT Latin'i kurmadan önce Latin ülkeleri için hukuki işlem kapsamını gerçek veriyle görmektir. Büyük ailelerde yanıt birkaç MB olabilir ve kotadan düşer.

### OPS kullanım kotası

Her sayfanın altında küçük bir gösterge vardır: haftalık OPS kotasının yüzde kaçının kaldığı, kullanılan miktar ve yenilenme zamanı (`/api/usage`).

- **Limit.** Ücretsiz kullanıcılar için haftada 4 GB (EPO fair use). EPO yanıt başlığında bir kota bildirirse o değer kullanılır. `EPO_WEEKLY_QUOTA_GB` ile değiştirilebilir.
- **Kullanılan miktar.** Öncelik, son OPS yanıtının kota başlıklarıdır (`X-RegisteredQuotaPerWeek-Used` veya `X-RegisteredQuota: used=…,quota=…`). Bu başlıklar hesap genelindedir ve kesin değerdir. Son bir saat içinde başlık yoksa OPS Data Usage API (`/3.2/developers/me/stats/usage`) kullanılır. Bu API kotadan düşmez ve saatlik güncellenir.
- **Yenilenme.** Haftanın Pazartesi 00:00 UTC'de (Türkiye saatiyle 03:00) yenilendiği varsayılır ve arayüzde "(est.)" olarak işaretlenir. EPO'nun sıfırlama anı bu ortamdan doğrulanamadı.
- Gösterge her EPO isteğinden sonra ve 10 dakikada bir yenilenir.
- PIT Manual'da istem bölümü yoktur. Manuel girişler EPO'ya istek göndermez.

---

## Veri kapsamı sınırlamaları

- **Opposition Division karar tarihi ve sonucu** `biblio` içinde yapılandırılmış olarak yer almaz. PIT bu bilgiyi `procedural-steps` ve `events` kayıtlarından, faz özniteliğine (`procedure-step-phase="opposition"`) ve resmî açıklama metnine bakarak muhafazakâr biçimde çıkarır. Bulamazsa "Not available" gösterir ve bir veri uyarısı ekler; sonucu tahmin etmez. EP2771468 gerçek verisinde bu bilgi yoktur. PIT burada durumu yalnızca temyiz sonucu, `date-of-revocation` ve Register durumu birlikte doğruladığı için "Finally Revoked" olarak sınıflandırır.
- **Grounds for Opposition** (Art. 100 EPC) OPS'ta yapılandırılmış olarak bulunmaz. Arayüzde "Not available" yazar ve Register doküman listesine yönlendirilir.
- **Duruşma tarihleri.** Celp (summons) kayıtları gönderim (dispatch) tarihiyle gösterilir; duruşma tarihi gibi sunulmaz. Bir tarih yalnızca `step-date-type` alanı açıkça duruşmayı belirtiyorsa duruşma tarihi kabul edilir. Geçmiş bir duruşma, tutanak (minutes) kaydı yoksa "held" olarak işaretlenmez; "held status not confirmed" olarak gösterilir.
- **Temyiz tarafları.** OPS appellant ve respondent adlarını vermez. PIT, sonuç metnindeki rolden ("APPEAL OF PROPRIETOR …") tarafları türetir ve bunu arayüzde "derived" olarak işaretler. Bekleyen temyizlerde taraflar için "Not available" gösterilir.
- **Boards of Appeal karar sayfası.** URL'deki dil ve dağıtım eki (ör. `t180844eu1`) dava numarasından güvenilir biçimde türetilemez. Bu yüzden karar veritabanına arama linki ve dava numarası verilir.
- **Temyiz süresi.** Art. 108 EPC'ye göre süre, yazılı kararın tebliğinden itibaren 2 aydır. Tebliğ tarihi verilerde bulunmadığından PIT, karar tarihinden itibaren 4 aylık muhafazakâr bir pencere kullanır ve bu süre içinde kararı "not yet final" olarak gösterir.
- **Opposition deadline** PIT tarafından hesaplanır: tescilin yayım tarihi + 9 ay (Art. 99(1), Rule 131(4) EPC). Rule 134 kapsamındaki uzamalar hesaba katılmaz. Bu değer arayüzde ve PNG'de "calculated" olarak işaretlenir.
- **Cache ve rate limit** sunucu örneği başına bellekte tutulur. Birden fazla sunucu örneği çalıştırılıyorsa Redis veya KV ile değiştirilmelidir.

---

## Hukuki doğruluk kuralları

Sınıflandırma kodu: `src/lib/services/legalStatus.ts`. Testleri: `src/lib/services/__tests__/legalStatus.test.ts`.

- EPO verisi ile PIT'in türettiği bilgi ayrı tutulur. Her `LegalStatus` için `provenance: "pit-derived"` ve `verified` alanları vardır; Register'ın ham durum metni ayrıca gösterilir. Timeline olaylarında `provenance` ve `source` (kayıt kimliği ve kodu dahil) bulunur.
- **Art. 106(1) EPC, askıya alıcı etki.** OD hükümsüzlük kararına karşı temyiz devam ediyorsa durum "Appeal Pending" olur, asla "Finally Revoked" olmaz.
- **Temyizin reddi otomatik olarak hükümsüzlük demek değildir.** Sonuç, temyize konu karar ve dosyanın güncel durumu birlikte değerlendirilerek belirlenir. "Finally Revoked" ancak Register durumu bunu doğruluyorsa verilir.
- Remittal varsa ve sonrasında yeni bir OD kararı yoksa durum "Remitted to Opposition Division" olur. Remittal'dan sonra yeni bir OD kararı verilmişse sınıflandırma o karara göre yapılır. Birden fazla temyiz desteklenir.
- Opposition verisi alınamadığında sonuç "No Opposition" değil "Procedural Status Unknown" olur. Verinin bulunamaması ile sürecin gerçekten olmaması birbirinden ayrılır.
- Timeline'da yalnızca kesin hükümsüzlük kırmızı gösterilir. Temyize götürülmüş bir OD hükümsüzlük kararı, verildiği tarihte kesin olmadığı için amber kalır.
- Eksik veri için "Not available", doğrulanamayan hukuki durum için "Status could not be verified" ifadesi kullanılır.

Tescil öncesi (henüz patent verilmemiş) başvurular Register durumuna göre sınıflandırılır: Application Under Examination, Grant Intended, Application Published, Application Refused, Application Withdrawn; muayene kararına karşı bekleyen temyiz varsa Appeal Pending. Bu durumlarda itiraz mümkün olmadığı (Art. 99 EPC) ve red kararının kesinleşip kesinleşmediğinin PIT tarafından belirlenmediği belirtilir. Timeline başvuru, yayın ve Register durum değişikliğini gösterir.

Tescil sonrası desteklenen durumlar: No Opposition Filed, Opposition Period Open, Opposition Pending, Opposition Rejected, Patent Maintained as Granted, Patent Maintained as Amended, Patent Revoked — Appeal Period Open, Appeal Pending, Appeal Withdrawn, Appeal Dismissed, Remitted to Opposition Division, Patent Finally Revoked, Procedural Status Unknown.

---

## Mimari

Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS 4, Lucide. Ayrı bir backend ya da veritabanı yoktur.

```
src/
├─ app/
│  ├─ page.tsx                     ana sayfa (PitApp)
│  ├─ icon.svg                     favicon (timeline sembolü)
│  └─ api/patent/route.ts          GET /api/patent?number=… (server-side, credentials burada kalır)
├─ components/                     yalnızca UI
│  ├─ Logo, PatentSearch, PatentOverview, LegalStatus, OppositionPanel, AppealPanel
│  ├─ HorizontalTimeline, TimelineEvent, TimelineFilters, TimelineExport
│  └─ SourceLink, LoadingState, ErrorState, DataNotices, Section, Field
└─ lib/
   ├─ types.ts                     Patent, Opposition, Opponent, Appeal, TimelineEvent, LegalStatus, SourceReference
   ├─ patentNumber.ts              numara normalizasyonu (EP3689365B1 / EP3689365 / EP 3689365 B1)
   ├─ dates.ts                     EPO tarihleri, DD.MM.YYYY, Rule 131(4) ay hesabı
   ├─ links.ts                     Register ve Boards of Appeal linkleri
   ├─ logo.ts                      SVG logo geometrisi (UI, favicon ve PNG ortak kullanır)
   ├─ epo/                         veri erişimi
   │  ├─ auth.ts                   OAuth token yönetimi (cache, erken yenileme, tek uçuşta yenileme)
   │  ├─ client.ts                 timeout, rate limit, X-Throttling-Control, token yenileyip yeniden deneme
   │  ├─ errors.ts                 OPS hata eşlemesi (404, fair-use 403, auth, 5xx)
   │  ├─ cache.ts, rateLimiter.ts
   │  ├─ registerParser.ts         XML → RawRegister (namespace önekinden bağımsız, tarihçe blokları)
   │  └─ registerModel.ts
   ├─ services/                    domain mantığı
   │  ├─ recordClassifier.ts       procedural step ve event → timeline olay tipi
   │  ├─ buildResult.ts            normalize edilmiş JSON, tekilleştirme, timeline
   │  ├─ legalStatus.ts            hukuki durum sınıflandırması
   │  └─ patentService.ts          orkestrasyon (Live: fetch, cache · Demo: katalog)
   ├─ timeline/
   │  ├─ layout.ts                 deterministik yatay yerleşim (çakışmasız, metin kesilmez)
   │  ├─ renderSvg.ts              tek SVG çizim kaynağı (ekran ve export ortak kullanır)
   │  └─ exportPng.ts              bağımsız rapor SVG'si → canvas → PNG (gömülü Inter fontu)
   ├─ manual/                      manuel mod (API gerektirmez)
   │  ├─ model.ts                  form veri modeli
   │  ├─ epoTime.ts                tebliğ (Rule 126/127), ay hesabı (Rule 131), hafta sonu (Rule 134)
   │  ├─ deadlines.ts              kritik sürelerin hesaplanması
   │  └─ buildManualResult.ts      girilen veriler → PatentResult (timeline, durum, süreler)
   ├─ demo/                        Demo modu (yalnızca kullanıcı seçtiğinde)
   │  ├─ index.ts                  katalog ve etiketler
   │  ├─ ep2962690.ts              Register extract snapshot (30.11.2026)
   │  └─ fictional.ts              kurgusal senaryolar
   ├─ history.ts                   geçmiş listesi ve kayıtlı manuel dosyalar (localStorage)
```

**API yanıtı:** `{ ok: true, data: PatentResult }` ya da `{ ok: false, error: { code, message, retryAfterSeconds? } }`.

| Hata kodu | HTTP | Durum |
|---|---|---|
| `INVALID_PATENT_NUMBER` | 400 | Invalid Patent Number |
| `PATENT_NOT_FOUND` | 404 | Patent Not Found |
| `RATE_LIMIT_EXCEEDED` | 429 | API Rate Limit Exceeded |
| `AUTHENTICATION_ERROR` | 502 | Authentication Error |
| `CREDENTIALS_MISSING` | 503 | Credentials tanımlı değil |
| `EPO_API_UNAVAILABLE` | 503 | EPO API Unavailable |
| `TIMEOUT` | 504 | EPO yanıt vermedi |

**Tasarım ve renkler:** Sade, keskin, modern bir dil: tek yazı tipi (Hanken Grotesk, Türkçe karakter destekli), kenarlıksız yüzeyler, büyük değer / küçük etiket düzeni, dolu turuncu birincil butonlar. Palet turuncu-beyaz, metin koyu antrasit; renkler `src/app/globals.css` (`@theme`) ve `src/lib/timeline/theme.ts` (timeline ve PNG) dosyalarında tek yerden tanımlıdır. Sonuç sayfası, üst menüden gezilebilen beş bölümden oluşur (Overview, Timeline, Time limits, Opposition, Appeal) ve bölümler dönüşümlü beyaz / açık gri bantlarla ayrılır.

**Key Events / All Events:** Birden fazla itiraz, temyiz başvurusu veya temyiz gerekçesi olduğunda **Key Events** görünümünde yalnızca ilk tarih tek özet düğüm olarak gösterilir (ör. "Oppositions Filed (15)", "Appeals Filed (12)"). **All Events** görünümünde özet düğüm yerine her itiraz, her temyiz başvurusu ve her temyiz gerekçesi ayrı düğüm olarak yer alır. Tüm tarihler ayrıca İtiraz ve Temyiz panellerindeki listelerdedir. Faz, ayrı bir etiket satırı yerine renkle gösterilir.

**Bugün işareti:** Timeline'da bugünün tarihi, geçmiş ve gelecek olaylar arasında kendine ait bir yuvada lacivert "TODAY · DD.MM.YYYY" etiketi ve kesikli dikey çizgiyle gösterilir; etiketlerle çakışmaz. Geniş timeline'lar açılışta bugüne kaydırılır; PNG'de de yer alır.

**PNG export:** Ekran görüntüsü alınmaz. Logo, patent numarası, başlık, sahip, durum, timeline'ın tamamı (kaydırma alanı dışında kalanlar dahil), renk açıklamaları, veri kaynağı ve veri çekme tarihi bağımsız bir SVG olarak oluşturulur. Inter fontu base64 olarak SVG'ye gömülür, ardından canvas'ta 1×, 2× (varsayılan) veya 4× çözünürlükte rasterize edilir. Beyaz ya da şeffaf arka plan seçilebilir. Dosya adı: `PIT_EP3689365B1_Timeline_YYYY-MM-DD.png`. Çok geniş timeline'larda çözünürlük, tarayıcının canvas sınırlarına göre otomatik düşürülür ve kullanıcıya bildirilir.

---

## Test

```bash
npm test            # vitest, 135 test
npm run typecheck
npm run lint
```

- **Hukuki durum:** 20 senaryo. İtiraz yok (açık kanıtla ve yalnızca veri yokluğundan), itiraz süresi açık, itiraz devam ediyor, temyiz devam ediyor (Art. 106(1)), hükümsüzlük sonrası temyiz süresi açık, kesin hükümsüzlük, reddedilen temyiz, geri çekilen temyiz, remittal, remittal sonrası yeni karar, çoklu temyiz, board tarafından hükümsüzlük, set-aside.
- **Parser:** gerçek OPS yanıtları ile (EP2771468 itiraz, temyiz ve hükümsüzlük içerir; EP4303979 itiraz edilmemiş; EP4306318 tescil edilmemiş; events ve procedural-steps).
- **EP2962690 (Register extract):** genel bilgiler, 15 opponent, ara karar = değiştirilmiş haliyle sürdürme, 12 temyizin tek davada birleşmesi, Board hükümsüzlüğü = kesin, R 6/25; hesaplanan sürelerin gerçek dosyayla örtüşmesi (temyiz 29.03.2022, gerekçe 29.05.2022 pazar → 30.05.2022, yeniden inceleme 20.03.2025); Register kayıt tarihlerinin işlem tarihi gibi gösterilmemesi; manuel moda aktarımda sınıflandırmanın korunması.
- **Uçtan uca senaryolar:** 7 kurgusal demo senaryo, planlanan duruşmanın "held" gösterilmemesi, celbin dispatch tarihiyle gösterilmesi, renk kuralları, kronolojik sıra.
- **API hataları:** credentials eksik, OAuth (Basic auth, token cache, `invalid_access_token` sonrası yenileme), reddedilen credentials, ağ hatası, fair-use 403 ve `X-Rejection-Reason`, yerel blokaj, route 400 ve 404; Live modun demo veri döndürmemesi, Demo modun yalnızca katalogdaki numaraları sunması, Demo'nun kapatılabilmesi, `/api/health`'in gizli bilgi sızdırmaması.
- **Bugün işareti:** geçmiş ve gelecek olaylar arasında kendi yuvasında durması, etiketlerle çakışmaması, PNG'de yer alması.
- **Manuel mod:** tebliğ kuralları (10 gün kuralı / 01.11.2023 sonrası), hafta sonu uzaması, ay sonu, tüm süre türleri, Met/Late/Expired/Due soon durumları, geç itiraz uyarısı, girilen verilerden durum sınıflandırması (itiraz süresi açık, temyiz süresi açık, temyiz bekliyor, kesin hükümsüzlük, red, remittal ve sonraki tur), geçersiz tarihlerin tahmin edilmemesi, PNG'de manuel etiket.
- **Timeline ve PNG:** yerleşimde çakışma olmaması ve metinlerin kesilmemesi, export içeriği (tüm olay tarihleri dahil, UI elemanı yok), olay sayısına göre dinamik boyut, şeffaf arka plan, XML kaçışlama, dosya adı, büyük görsellerde ölçek düşürme.

---

## Erişim ve güvenlik

PIT özel bir uygulamadır; her sayfa ve her API çağrısı oturum açmayı gerektirir.

- **Giriş:** `/login`, kullanıcı adı ve şifre. Kullanıcı bilgileri yalnızca sunucu ortam değişkenlerinde durur: `PIT_AUTH_USER`, `PIT_AUTH_PASSWORD_HASH` (scrypt özeti; şifrenin kendisi hiçbir yerde saklanmaz) ve `PIT_SESSION_SECRET`. Üretme komutları `.env.example` içinde. Bu üç değer yoksa site tamamen kapalı kalır.
- **Oturum:** HMAC-SHA256 ile imzalı, `HttpOnly`, `Secure`, `SameSite=Lax` ve `__Host-` önekli çerez. "Keep me signed in" seçilirse 30 gün, seçilmezse tarayıcı kapanana kadar (en çok 12 saat). Tarayıcının şifre kaydetme özelliği de çalışır (`autocomplete` işaretleri). `PIT_SESSION_SECRET` değiştirilirse tüm cihazlarda oturum kapanır.
- **Kaba kuvvet koruması:** IP ve kullanıcı adı başına 15 dakikada en çok 5 hatalı deneme; sonra kilit. Her deneme scrypt nedeniyle yavaştır. Yanlış kullanıcı adı ile yanlış şifre aynı mesajı ve aynı süreyi verir.
- **Diğer önlemler:**
  - giriş ve çıkışta aynı-kaynak (Origin) kontrolü;
  - açık yönlendirmeye karşı `next` parametresi denetimi;
  - güvenlik başlıkları: HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: same-origin`, sınırlı CSP;
  - arama motorlarına kapalı: `noindex` ve `robots.txt`;
  - API yanıtları paylaşılan önbelleğe girmez.
- **Sınır:** Deneme sınırı sunucu örneği başına bellekte tutulur. Çok örnekli dağıtımda paylaşılan bir depoya (KV) taşınmalıdır.

## Deployment

Canlı adres: **https://pitdata.vercel.app/** (Vercel, `main` dalından otomatik yayın).

**Vercel:** Repoyu içe aktarın, Project Settings → Environment Variables altında `EPO_CONSUMER_KEY` ve `EPO_CONSUMER_SECRET` değerlerini girin, ardından deploy edin. API route Node.js runtime'ında çalışır.

**Node sunucusu:**

```bash
npm ci
npm run build
EPO_CONSUMER_KEY=… EPO_CONSUMER_SECRET=… npm start   # PORT=3000
```

**Docker (örnek):**

```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production
EXPOSE 3000
CMD ["npm", "start"]
```

Production'da `PIT_DEMO_MODE` tanımlanmamalıdır (demo verisi kapalı kalır).

---

## Doğrulama durumu

Neyin doğrulandığını ve neyin doğrulanamadığını açıkça belirtmek için:

- ✅ **Doğrulandı:** XML parser ve normalizasyon, gerçek OPS v3.2 Register yanıtlarıyla (fixture'lar). OAuth akışı, hata eşlemesi ve rate limiting, OPS Reference Guide v1.3.20'ye göre yazıldı ve mock `fetch` ile test edildi. UI, timeline ve PNG export tarayıcıda (Chromium) test edildi. Production build başarılı.
- ⚠️ **Kota göstergesi canlı test edilmedi:** başlık adları iki yaygın biçimde okunur. Data Usage API yanıtı esnek ayrıştırılır. Haftalık sıfırlama anı varsayımdır.
- ⚠️ **İstemler canlı test edilmedi:** `published-data/.../claims` isteği ve parser, gerçek bir OPS yanıtıyla (fixture) ve mock `fetch` ile test edildi. Canlı kontrol için yukarıdaki health çağrısı kullanılmalıdır.
- ⚠️ **Canlı test edilemedi:** Geliştirme ortamının ağ politikası `ops.epo.org` ve `register.epo.org` adreslerine erişimi engelliyordu ve credentials sağlanmamıştı. Gerçek API ile ilk çalıştırmada bir EP numarasıyla uçtan uca kontrol yapılmalıdır.
- ⚠️ **Resmî listesi bulunamadı:** İtiraz ve temyize özgü procedural-step kodları, event kodları ve duruşma tarihine ait `step-date-type` değerleri. Bu kayıtlar faz özniteliği ve açıklama metinleriyle sınıflandırılır. Tanınmayan kayıtlar "All Events" görünümünde ham metinleriyle gösterilir. Resmî liste için: https://register.epo.org/allEvents?lng=en ve PATSTAT EP Register veri kataloğu.
- ❌ **Kapsam dışı (resmî servis yok):** yapılandırılmış itiraz gerekçeleri, doküman listesi, Boards of Appeal karar API'si.

Test fixture kaynağı: https://github.com/patent-dev/epo-ops (MIT). Ayrıntılar `src/lib/epo/__fixtures__/README.md` dosyasında.
