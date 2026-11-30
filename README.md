# PIT — Patent İtiraz Takip

**Patent Intelligence & Tracking.** Avrupa patentlerinin (EP) itiraz (opposition) ve temyiz (appeal) süreçlerini European Patent Register verilerinden çeken, hukuki durumu sınıflandıran ve soldan sağa ilerleyen bir timeline üzerinde gösteren web uygulaması. Timeline, raporlarda kullanılabilecek kalitede PNG olarak indirilebilir.

Temel akış: **Search Patent → Explore Proceedings → Download Timeline**

> PIT genel bir patent arama motoru değildir. Yalnızca EPO itiraz ve temyiz süreçlerini kapsar; ulusal geçerlilik, ulusal mahkemeler ve UPC kapsam dışıdır.

---

## İçindekiler

1. [Hızlı başlangıç](#hızlı-başlangıç)
2. [EPO OPS API erişim bilgileri](#epo-ops-api-erişim-bilgileri)
3. [Environment variables](#environment-variables)
4. [Veri kaynakları ve kapsam](#veri-kaynakları-ve-kapsam)
5. [Veri kapsamı sınırlamaları](#veri-kapsamı-sınırlamaları)
6. [Hukuki doğruluk kuralları](#hukuki-doğruluk-kuralları)
7. [Mimari](#mimari)
8. [Test](#test)
9. [Deployment](#deployment)
10. [Doğrulama durumu](#doğrulama-durumu)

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

### EPO erişim bilgisi olmadan geliştirme (mock mod)

```bash
PIT_USE_MOCK_DATA=true npm run dev
```

Mock mod yalnızca `NODE_ENV !== "production"` iken çalışır. Yalnızca aşağıdaki **kurgusal** numaralara yanıt verir; diğer numaralar yine gerçek API'ye gider. Mock veriden üretilen her sonuçta kırmızı bir "Mock data" etiketi görünür ve PNG'ye de "MOCK DATA" ibaresi eklenir. API hatası olduğunda mock veri hiçbir zaman yedek olarak kullanılmaz.

| Numara | Senaryo |
|---|---|
| EP9000001 | No opposition filed |
| EP9000002 | Opposition pending, gelecekte planlanmış duruşma |
| EP9000003 | OD hükümsüzlük kararı sonrası temyiz devam ediyor |
| EP9000004 | Temyiz reddedildi, patent kesin olarak hükümsüz |
| EP9000005 | Dosya Opposition Division'a geri gönderildi (remittal) |
| EP9000006 | Opposition period open |
| EP9000007 | Temyizde değiştirilmiş haliyle sürdürüldü |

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
| `PIT_USE_MOCK_DATA` | hayır | — | `true`: mock senaryolar (yalnızca production dışında) |

---

## Veri kaynakları ve kapsam

**Birincil kaynak:** European Patent Register. Veriler yalnızca **EPO Open Patent Services (OPS) v3.2 Register servisi** üzerinden alınır:

```
GET https://ops.epo.org/3.2/rest-services/register/publication/epodoc/{EPnnnnnnn}/biblio,events,procedural-steps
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
| Document references | — | ❌ OPS Register doküman listesi sunmuyor. Register "All documents" sekmesine link verilir |
| Boards of Appeal decisions | — | ❌ Herkese açık bir REST API yok (yalnızca ücretli bulk dataset veya ECLI sitemap). Karar veritabanına arama linki verilir |

"Doğrulandı" ifadesi, parser'ın gerçek OPS v3.2 yanıtlarıyla test edildiği anlamına gelir (`src/lib/epo/__fixtures__`, MIT lisanslı kaynak). Canlı bir OPS çağrısı bu geliştirme ortamından yapılamadı; ayrıntılar [Doğrulama durumu](#doğrulama-durumu) bölümünde.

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

Desteklenen durumlar: No Opposition Filed, Opposition Period Open, Opposition Pending, Opposition Rejected, Patent Maintained as Granted, Patent Maintained as Amended, Patent Revoked — Appeal Period Open, Appeal Pending, Appeal Withdrawn, Appeal Dismissed, Remitted to Opposition Division, Patent Finally Revoked, Procedural Status Unknown.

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
   │  └─ patentService.ts          orkestrasyon (fetch, cache, mock)
   ├─ timeline/
   │  ├─ layout.ts                 deterministik yatay yerleşim (çakışmasız, metin kesilmez)
   │  ├─ renderSvg.ts              tek SVG çizim kaynağı (ekran ve export ortak kullanır)
   │  └─ exportPng.ts              bağımsız rapor SVG'si → canvas → PNG (gömülü Inter fontu)
   └─ mock/scenarios.ts            etiketli, kurgusal geliştirme verisi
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

**PNG export:** Ekran görüntüsü alınmaz. Logo, patent numarası, başlık, sahip, durum, timeline'ın tamamı (kaydırma alanı dışında kalanlar dahil), renk açıklamaları, veri kaynağı ve veri çekme tarihi bağımsız bir SVG olarak oluşturulur. Inter fontu base64 olarak SVG'ye gömülür, ardından canvas'ta 1×, 2× (varsayılan) veya 4× çözünürlükte rasterize edilir. Beyaz ya da şeffaf arka plan seçilebilir. Dosya adı: `PIT_EP3689365B1_Timeline_YYYY-MM-DD.png`. Çok geniş timeline'larda çözünürlük, tarayıcının canvas sınırlarına göre otomatik düşürülür ve kullanıcıya bildirilir.

---

## Test

```bash
npm test            # vitest, 80 test
npm run typecheck
npm run lint
```

- **Hukuki durum:** 20 senaryo. İtiraz yok (açık kanıtla ve yalnızca veri yokluğundan), itiraz süresi açık, itiraz devam ediyor, temyiz devam ediyor (Art. 106(1)), hükümsüzlük sonrası temyiz süresi açık, kesin hükümsüzlük, reddedilen temyiz, geri çekilen temyiz, remittal, remittal sonrası yeni karar, çoklu temyiz, board tarafından hükümsüzlük, set-aside.
- **Parser:** gerçek OPS yanıtları ile (EP2771468 itiraz, temyiz ve hükümsüzlük içerir; EP4303979 itiraz edilmemiş; EP4306318 tescil edilmemiş; events ve procedural-steps).
- **Uçtan uca senaryolar:** 7 mock senaryo, planlanan duruşmanın "held" gösterilmemesi, celbin dispatch tarihiyle gösterilmesi, renk kuralları, kronolojik sıra.
- **API hataları:** credentials eksik, OAuth (Basic auth, token cache, `invalid_access_token` sonrası yenileme), reddedilen credentials, ağ hatası, fair-use 403 ve `X-Rejection-Reason`, yerel blokaj, route 400 ve 404, production'da mock verinin reddedilmesi.
- **Timeline ve PNG:** yerleşimde çakışma olmaması ve metinlerin kesilmemesi, export içeriği (tüm olay tarihleri dahil, UI elemanı yok), olay sayısına göre dinamik boyut, şeffaf arka plan, XML kaçışlama, dosya adı, büyük görsellerde ölçek düşürme.

---

## Deployment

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

`PIT_USE_MOCK_DATA` değişkenini production ortamında tanımlamayın; tanımlansa bile yok sayılır.

---

## Doğrulama durumu

Neyin doğrulandığını ve neyin doğrulanamadığını açıkça belirtmek için:

- ✅ **Doğrulandı:** XML parser ve normalizasyon, gerçek OPS v3.2 Register yanıtlarıyla (fixture'lar). OAuth akışı, hata eşlemesi ve rate limiting, OPS Reference Guide v1.3.20'ye göre yazıldı ve mock `fetch` ile test edildi. UI, timeline ve PNG export tarayıcıda (Chromium) test edildi. Production build başarılı.
- ⚠️ **Canlı test edilemedi:** Geliştirme ortamının ağ politikası `ops.epo.org` ve `register.epo.org` adreslerine erişimi engelliyordu ve credentials sağlanmamıştı. Gerçek API ile ilk çalıştırmada bir EP numarasıyla uçtan uca kontrol yapılmalıdır.
- ⚠️ **Resmî listesi bulunamadı:** İtiraz ve temyize özgü procedural-step kodları, event kodları ve duruşma tarihine ait `step-date-type` değerleri. Bu kayıtlar faz özniteliği ve açıklama metinleriyle sınıflandırılır. Tanınmayan kayıtlar "All Events" görünümünde ham metinleriyle gösterilir. Resmî liste için: https://register.epo.org/allEvents?lng=en ve PATSTAT EP Register veri kataloğu.
- ❌ **Kapsam dışı (resmî servis yok):** yapılandırılmış itiraz gerekçeleri, doküman listesi, Boards of Appeal karar API'si.

Test fixture kaynağı: https://github.com/patent-dev/epo-ops (MIT). Ayrıntılar `src/lib/epo/__fixtures__/README.md` dosyasında.
