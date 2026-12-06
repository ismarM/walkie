# Walkie — produktna zasnova in konkretna razvojna časovnica (V3)

**Datum:** 17. november 2026
**Status:** Predlagan razvojni vrstni red (v3); ni revizija trenutne kode. Firebase in uporabniške profile uvajamo pred ustvarjalnikom poti.
**Namen:** Enotna referenca za tokove, profil in shranjevanje, ustvarjanje poti, POI, postanke, ETA, pripravo, GPS in razvojne faze.

## 1. Vizija

Walkie je mobilni pohodniški pomočnik, ki uporabniku omogoča **odkrivanje, razumevanje, načrtovanje, pripravo in izvedbo pohoda**. Njegova glavna obljuba ni le lep zemljevid, temveč neprekinjen tok od izbire poti do varnega zaključka, z jasno označenimi viri in omejitvami podatkov.

**Načela:** (1) najprej najpomembnejša informacija, (2) nobenega nepotrebnega dvojnega računanja, (3) razločevanje objavljene poti in izračunane povezave, (4) ohranitev uporabnikovega dela, (5) funkcije v razvoju niso predstavljene kot delujoče, (6) demo vsebina ne vstopi v navigacijo ali varnostno logiko.

## 2. Predlagana informacijska arhitektura

Ciljna spodnja navigacija: **Domov · Poti · Navigacija · Profil**. Trenutni dve navigacijski možnosti ostaneta do načrtovane migracije; štiri zavihke uvedemo v ločeni fazi.

| Pogled | Glavno vprašanje uporabnika | Glavne akcije |
|---|---|---|
| Domov | Kam bi lahko šel? | Priporočila, iskanje, priljubljene, odpiranje podrobnosti |
| Poti | Katere poti obstajajo in kaj sem že načrtoval? | Katalog, filtri, shranjeni načrti, izrazita akcija »Ustvari svojo pot« |
| Route Details | Je ta pohod primeren zame? | Opis, izvor, težavnost, mapa, 3D ogled, ureditev, priprava |
| Ustvari pot (Route Builder) | Želim sestaviti svojo pot od začetka. | Izhodišče, cilj, poljubne vmesne točke, postanki, iskanje POI, izračun, pregled, shranjevanje |
| Planner / Uredi pot | Kako naj popravim izbrano ali že shranjeno pot? | Prevzem obstoječe trase, sprememba točk/postankov, datuma in ponovni izračun |
| Priprava | Ali sem pripravljen? | Vreme za izbrani datum, oprema, pregled tveganj, AI nasveti |
| 3D predogled | Kako je videti teren ob izbrani trasi? | Ogled geometrije, 2D/3D, vrtljiv/zoom pogled, vrnitev |
| Navigacija (aktivna) | Kje sem in kam grem? | GPS položaj, smer, napredek, postanki, premor/zaključek |
| Profil | Kako upravljam svoj račun in zgodovino? | Prijava, nastavitve, priljubljene, shranjeni pohodi, zgodovina |

**Navigacija brez aktivnega pohoda:** namesto lažne GPS-navigacije jasen prazen pogled z izbiro načrtovane poti oziroma povabilom k načrtovanju.

## 3. Primarni uporabniški tokovi

### A. Odkrij → preglej → raziskuj

`Odpri aplikacijo → Domov / Poti → izberi pot → Route Details → 2D/3D predogled → Nazaj`

- Ob vstopu Route Details prikaže **objavljene podatke** in po potrebi **predlagano izračunano povezavo**. Če obstaja preverjena GPX trasa, jo sistem uporabi za ustrezen predogled.
- 3D predogled uporablja isto konkretno geometrijo in njene statistike, brez ponovnega nepotrebnega izračuna.
- Vrnitev ohrani pot, stanje in relevantne interakcije. Pritisk na priljubljene ne odpira drugega zaslona.

### B. Izberi → prilagodi → pripravi

`Route Details → Uredi/Načrtuj → Planner → po potrebi spremeni točke/datum → izračun → shrani/sprejmi načrt → Priprava → začni pohod`

- Prenos iz izbrane poti ne sme izbrisati že obstoječega nepovezanega načrta brez potrditve.
- Če je predogled že veljaven in ustreza izbranim točkam, naj se ustrezna geometrija **prevzame** v načrt brez ponovnega klica, ko to pogodbe in stanje dopuščajo.
- Po spremembi izhodišča/cilja je stara geometrija označena kot neveljavna, dokler se znova ne izračuna.
- Priprava deluje z izrecno izbranim veljavnim načrtom, ne z naključnim demo primerom ali starim odgovorom.

### C. Ustvari svojo pot — samostojen pogled

`Poti → Ustvari svojo pot → izberi izhodišče, cilj in vmesne točke → izračun trase → poišči koče/počivališča ob trasi → izberi postanke in trajanje odmorov → po potrebi preračunaj traso → določi datum in predvideno uro odhoda → ocene prihodov → shrani načrt → Priprava / 3D → Začni pohod (ko bo GPS funkcija preverjeno pripravljena)`

- To je **samostojen uporabniški pogled** in ne samo preimenovan gumb v obstoječem Plannerju. Uporabnik mora ločiti »ustvari od začetka« od »uredi izbrano objavljeno pot«; obe poti lahko uporabljata isti zanesljivi routing engine in skupni podatkovni model.
- Uporabnik lahko izbira izhodišče, cilj, doda več vmesnih točk, jih preuredi, odstrani in določi namenske postanke. Sistem preračuna dejansko geometrijo skozi zahtevane točke, ne zgolj nariše ikon na staro linijo.
- Po prvem izračunu lahko prostovoljno prikaže **kandidate ob trasi**: koče, zavetišča, počivališča, razgledišča, po potrebi vodne vire. Kandidati niso samodejno del načrta.
- Vsak kandidat ima znano ime, vrsto, izvor in lokacijo, kolikor so podatki na voljo. Bližina črte ne dokazuje peš dostopa, odprtosti koče, pitnosti vode ali varnosti odseka.
- Za vključitev kandidata v načrt uporabnik izbere »Dodaj kot postanek«; če to pomeni ovinek, se izvede preračun in prikaže sprememba razdalje, predvidenega časa in vzpona.
- Postanek ima predvideno trajanje odmora, ki ga lahko uporabnik spremeni. Predvideni prihodi se posodobijo ob spremembi odhoda, trase, hitrosti ali odmorov.
- Prihodni časi so **ocene**, ne obljube. Prikazovati treba ločeno čas hoje, čas odmorov in skupno trajanje. ORS ocene za strme pohode so lahko optimistične.
- V času izračuna so vidni pravi statusi nalaganja, napake, odpoved in ponovni poskus. Brez tihe izgube prejšnjega veljavnega načrta.
- Shrani in ponovno odpri načrt; ustvarjanje je možno brez obvezne prijave, kasneje sinhronizacija po Firebase prijavi.
- Izračun ORS je **predlog trase**, ne dokaz, da gre za označeno ali varno planinsko pot. Preverjene GPX trase imajo lastno izvorno oznako in ne smejo biti tiho zamenjane z ORS.

### C1. Odkrij zanimive točke in postanke na *vsaki* poti

`Katalog/Route Details/lastna pot → konkretna geometrija → POI ob trasi → prikaz na zemljevidu in v krajšem seznamu → izberi POI → dodaj v načrt, če je to smiselno`

- Ne omejuj POI le na katalogizirane poti ali le na lastno ustvarjene poti: ista storitev naj deluje za **vsako razpoložljivo geometrijo**, tudi ORS izračun in preverjeni GPX.
- Če geometrija ne obstaja ali je vir POI nedosegljiv, pokaži pošteno stanje; ne prikazuj izmišljenih točk ali koč na napačnih lokacijah.
- Kandidat na zemljevidu se razlikuje od **izbranega postanka, skozi katerega pot dejansko vodi**. Lokacijsko ujemanje lahko uporablja razdaljo od linije, napredek po trasi in predviden odmik, vendar je treba dejansko dostopnost preveriti.
- Po uporabi podatkov iz zunanjega vira pokaži datum osvežitve in izvor. Ne sklepaj iz obstoja OSM oznake, da je objekt odprt, oskrbovan ali varen.

### C2. Časovni načrt in vreme/oprema

`Datum in predviden odhod → segmenti trase + upoštevanje odmorov → ocenjen prihod na vsako načrtovano točko → predviden prihod na cilj → vremenska/pripravljalna ocena za izbrani načrt`

- Časovna os naj prikazuje odhod, postanke s časi hoje in odmorov, predvidene ure prihodov in zaključek; pri večdnevnem planiranju pozneje datume/etape in prenočišča.
- Prihodi se računajo iz **trenutno izbrane trase** in časovnih predpostavk; časovni pas/datum se upoštevata. Ob spremembi postankov se morajo osvežiti celotna časovnica, razdalje in zahtevnejše ocene.
- Ob preveč optimističnem ORS času naj aplikacija ne obljublja varnih terminov. Ponudi prilagodljiv pohodnikov tempo ali rezervni čas (poseben algoritem validirati, ne ugibati).
- Obstoječa **Open-Meteo napoved in AI priprava z Mistral** se ohranita: vreme, osnovni vpliv razmer, oprema, voda, primeren odhod, opozorila; vedno vezano na veljavni načrt in razpoložljiv horizont napovedi. Ne prikazuj časovno točne napovedi za datume, za katere je ni.
- Postanki in POI so vhod v pripravo le, če so resnični in imajo vir; AI ne sme iz demo točk ustvarjati varnostnih trditev.

### D. Začni → spremljaj → zaključi (ciljna funkcija, še ne obstoječa)

`Pripravljena pot → pregled kakovosti trase in dovoljenj → Začni pohod → aktivna navigacija → premor / nadaljuj → zaključi → zgodovina`

- Živo GPS-sledenje se vklopi šele ob izrecnem začetku in ustreznem dovoljenju. Predogled 3D ni isto kot navigacija.
- Ob slabi lokaciji ali izgubi signala aplikacija prikaže negotovost; ne trdi, da je uporabnik na poti.
- Za nepreverjene ORS trase jasno pojasni omejitve; zahtevnejše funkcije vodenja naj se opirajo na ustrezno preverjene podatke in testiranje.
- SOS v prihodnosti pomeni dejansko preverjeno dejanje (npr. klic na 112), ne navidezno storitev reševanja.

### E. Prijava in sinhronizacija

`Kot gost raziskuj → označi priljubljene / naredi lokalni načrt → prijava (neobvezno) → uskladi lokalne in uporabniške podatke`

- Jedrne funkcije odkrivanja naj delujejo brez obvezne prijave.
- Lokalni podatki ne smejo izginiti ob prijavi/odjavi. Potrebna so pravila za združitev priljubljenih in konfliktov.
- Sistem naj ne predpostavlja, da identiteta Firebase samodejno pomeni varen dostop do podatkov; backend preverja žetone in lastništvo zapisov.

## 4. Podatkovni model: nikoli ne zamenjaj štirih stvari

| Pojem | Kaj predstavlja | Primer uporabe |
|---|---|---|
| **Objavljena pot (`PublishedRoute`)** | Zunanja opisna pot s svojim virom, objavljenimi meritvami in težavnostjo | Kartica na Home in opis v Details |
| **Geometrija (`RouteGeometry`)** | Konkretna črta na zemljevidu, z izvorom: preverjen GPX ali izračun ORS | 2D/3D ogled |
| **Načrt (`HikePlan`)** | Uporabnikova izbira točk, datuma, geometrije in statusa | Planner in AI priprava |
| **Aktivni pohod (`ActiveHike`)** | Sledenje dejanski izvedbi: GPS, napredek, premori, zaključek | Živa navigacija |

Obvezna razločitev: `publishedDuration` ni `calculatedDuration`; `publishedAscent` ni `calculatedAscent`. Statistika 3D mora pripadati natanko tisti geometriji, ki jo 3D riše. Identiteta in verzija načrta preprečujeta prikaz starih rezultatov.

**Primer Lovrenška jezera:** objavljeni opis približno 3 h 35 min / 1050 m vzpona; predhodni ORS izračun približno 2 h 4 min / 1162 m. Vmesnik mora oba smiselno poimenovati, ne prisilno izenačiti.

**Primer Storžič:** objavljeni opis približno 3 h 5 min / 1015 m; predhodni ORS izračun približno 1 h 7 min / 1016 m. Velika razlika zahteva preverjanje izhodišča, cilja, geometrije in metode ocene časa, preden se trasa uporablja za realno vodenje.

## 4A. Dodatni podatkovni kontrakti za ustvarjanje poti

**`RouteStop`**: `id`, `point`, `kind` (via / planned-rest / hut / viewpoint / user-added), `source` (user / OSM / verified provider), `poiId?`, `order`, `plannedBreakMinutes`, `label`, `verifiedStatus?`. Razlikovati geografskega kandidata od izbranega postanka v planu.

**`RoutePOI`**: `id`, `coordinates`, `category`, `name?`, `source`, `sourceUrl?`, `lastChecked?`, `metadata?`, `distanceFromGeometry?`, `detourEstimate?`. Nikoli ne sklepati, da je razdalja po zračni črti enaka času dostopa.

**`HikeSchedule`**: `planId`, `routeRevision`, `departureDateTime`, `walkingDurationEstimate`, `breakDurationTotal`, `stopArrivals[]`, `destinationETA`, `estimateMethod`, `uncertainty/limitations`. Po vsaki spremembi postanka/datumov/stare geometrije je časovnica invalidirana in ponovno izračunana.

**`HikePlan`** poleg obstoječih polj hrani `orderedWaypoints`, `plannedStops`, `selectedRouteGeometryId`, `departureDateTime`, `schedule`, `sourceType`, `lastModified`. Shranjevanje vključuje verzioniranje, zaščito pred starimi asinkronimi odgovori in varen ponovni zagon.

**Enotna pravila:**
1. »POI ob poti« pomeni geografski predlog, »postanek na poti« pomeni uporabnikovo eksplicitno izbrano točko na potrjeni/trenutni trasi.
2. Če dodan POI povzroči ovinek, nova geometrija in vsi iz nje izpeljani podatki dobijo novo verzijo; stari rezultati, napovedi in AI plan postanejo zastareli.
3. Datumi, ETA, vreme in priporočila so strogo povezani z verzijo poti ter uporabnikovimi izbori.
4. Brez verodostojnih geografskih podatkov nikoli ne prikazovati izmišljenih koč ali počivališč kot dejansko dostopnih.

### Nujna revizija stanja prepoznavanja POI

Iz starejših iPhone posnetkov je razvidno, da je obstajal razdelek **»Točke ob poti«**, ki je lahko pokazal **»Podatki o točkah ob poti niso na voljo«**. To **ne dokazuje**, da v trenutnem worktreeju deluje iskanje koč in počivališč. Pred novo implementacijo agent preveri dejansko kodo in teste:

- Ali obstajajo stara storitev/odjemalec/adapter/endpoint za *POI along route* ali OSM/Overpass ter kakšni so njegovi tipi?
- Kaj natančno dela trenutno: generični POI, koče, zavetišča, počivališča, vodni viri, izračun »bližine trase«, ali le izpis praznih odgovorov?
- Ali se izvaja iskanje po celotni **geometriji**, ali le pri izhodišču/cilju/sredini?
- Ali zna razločiti realno izvorno točko od demo podatka in ali je primerna za dodajanje kot vmesni cilj?
- Ali je podatkovna storitev še aktivna na trenutni razvojni veji? Ali so regresijski testi z ustreznimi POI primeri?
- Izvrši en nadzorovan end-to-end test nad eno konkretno traso in poročaj **implemented / partial / missing** z navedbo datotek, dejanskih rezultatov in manjkajočih delov. Brez deklaracije uspeha samo na podlagi UI.

Za novo implementacijo oceniti **OpenStreetMap/Overpass** (npr. `tourism=alpine_hut`, `tourism=wilderness_hut`, `amenity=shelter`, `tourism=picnic_site`, `amenity=bench`, `amenity=drinking_water`) ter ustrezne licenčne in rate-limit obveznosti. Pritrditev POI na traso, dostop in odklone obravnavati posebej. **ORS Directions podpira več vmesnih koordinat**, vendar je treba preveriti omejitve dejanskega ponudnika/ključa in profile hoje.

Vira za tehnično oceno: https://wiki.openstreetmap.org/wiki/Hiking in https://giscience.github.io/openrouteservice/v9.10.0/api-reference/endpoints/directions/.

## 5. Povezava tehnologij z uporabniško vrednostjo

- **React Native / Expo:** mobilni vmesnik, zasloni in lokalno stanje.
- **Express API:** integracije, pravila, izračuni, dostop do zunanjih ponudnikov.
- **ORS:** geometrija skozi urejene vmesne točke, segmenti, razdalja, ocena časa in vzpona; ne nadomesti preverjenega GPX.
- **Apple Maps / 3D:** prikaz geometrije, izbranih postankov in terena; testirati na pravih napravah.
- **OpenStreetMap / POI vir (predlog za preverbo):** koče, zavetišča, počivališča in druge točke; geografsko iskanje ob trasi, ne avtomatično zagotovljena oskrba ali dostopnost.
- **Open-Meteo:** napoved za točko, datum in tip napovedi; jasno označiti časovno veljavnost, tudi pri načrtovanih prihodih.
- **Mistral AI:** priprava glede na konkreten potrjen načrt; ne kot avtoriteta za varnost.
- **gRPC-Web / Connect-ES:** obstoječi katalog s štirimi RPC metodami, ločeno od uporabnikovega toka.
- **Firebase Authentication (predlog):** identiteta; sinhronizacijo in podatkovni model je treba posebej načrtovati.
- **Lokalna shramba:** hitro in offline dostopno stanje za favorite, načrte in pozneje aktivni pohod.

## 6. Odločitev: profile uvedemo ZGODAJ

**Priporočilo:** Po reviziji kode in varni integraciji trenutnih sprememb začnemo z **Firebase Authentication + osnovnim profilom**, nato **shranjevanje/sinhronizacijo načrtov**, šele zatem razvijamo samostojni Route Builder, POI in ETA. S tem se izognemo kasnejšemu prepisovanju lastništva podatkov.

- **Gost lahko še naprej brska, gleda 3D in začasno načrtuje.** Za sinhronizacijo med napravami se prijavi; prijava ni obvezna za ogled poti.
- **Prvi obseg:** e-pošta/geslo, registracija, odjava, obnovitev gesla, trajna seja, osnovni profil (ime/prikazno ime in nastavitve). Google/Apple prijava šele po preverjenem osnovnem toku.
- **Podatkovna osnova:** Firebase Authentication za identiteto in Firestore za uporabniški profil, reference priljubljenih in metapodatke shranjenih načrtov. Obstoječi Express/ORS/gRPC API ostaja. Pri zaščitenih zahtevkih Express preveri ID token z Admin SDK; neposreden Firestore dostop je omejen s Security Rules glede na UID. Ne shranjuj skrivnosti v mobilnem odjemalcu.
- **Offline/local-first:** že obstoječe lokalne priljubljene ohrani in jih ob prvi prijavi previdno združi; konfliktne spremembe ne smejo izgubiti podatkov. Shranjeni načrti morajo imeti lokalno kopijo za slab signal. Velike GPX/geometrije ne sodijo nekontrolirano v en Firestore dokument.
- **Podatkovne meje:** `CatalogueRoute` (objavljen), `ComputedRoute` (ORS), `SavedPlan` (uporabnikova izbira), `ActiveHike` (dejansko gibanje). Objavljene in izračunane številke nikoli ne postanejo iste samo zato, ker so na istem zaslonu.

## 7. Konkreten roadmap: naslednje faze (F0–F9)

Oznake **F0–F9** so nove produktne faze in niso isto kot že zaključeni Milestone 1–3. To je vrstni red **odvisnosti**, ne trditev, da je trenutni repozitorij v teh fazah. Po analizi kode se lahko izvedba prilagodi. Vsaka faza naj dobi svojo vejo, jasen obseg, preizkuse in uporabnikov iPhone pregled, preden se nadaljuje.

| Mejnik | Predmet | Vključuje | Zaključni dokaz |
|---|---|---|---|
| **F0 — Git & audit (ZDAJ)** | Pregled in konsolidacija | preveri stanje PR #4/main, Fable/Astro redesign, 3D worktree, obstoječi POI; ne izgubi `.env` sprememb; preveri gRPC in Mistral zahteve za TEH | varno shranjeno trenutno delo; jasna veja in poročilo *implemented / partial / missing* |
| **F1 — Firebase Auth + osnovni Profil** | Identiteta | e-pošta/geslo, registracija, ponastavitev gesla, prijavna seja, odjava, zaslon Profil, guest mode; pravila varnosti | prijava/odjava delujeta na iPhonu; gost lahko brska; za tuje uporabniške podatke ni dostopa |
| **F2 — Moje poti + sinhronizacija** | Shramba | shranjeni načrti, odpiranje/urejanje, sinhronizacija priljubljenih, preselitev lokalnih podatkov ob prijavi, varni Firestore dokumenti | shrani načrt → zapri aplikacijo → odpri; prijava na drugi napravi obnovi načrt, brez podvojitev/izgub |
| **F3 — Ustvari svojo pot / Planner 2.0** | Uporabniška ustvarjalnost | samostojen zaslon, začetna/končna točka, vmesne točke, preurejanje, skupni routing motor, pravilna state-continuity, 2D/3D | ustvari → izračunaj → poglej v 3D → nazaj → uredi → shrani brez nepotrebnega izračuna |
| **F4 — Koče, POI in postanki** | Resnične točke ob geometriji | revizija in uporaba obstoječega POI servisa, realni izvor, kandidati vs. izbrani postanki, nastavitev časa postanka, recalculation prek POI | izberi kočo → trasa gre skozi izbrano točko; uporabnik vidi, kaj je preverjeno in kaj ne |
| **F5 — Urnik + vreme + priprava** | Priprava | datum/ura odhoda, ETA po segmentih, odmorih in POI, omejitve ORS časa, napoved Open-Meteo za veljavne datume, oprema in AI Mistral le na veljavni potrjeni poti | dodaj 30-min odmor → kasnejši ETA se spremeni; vreme/oprema sta vezana na isti plan revision | **(rev. 2026-12-06: izvedeno na veji `feat/f5-smart-preparation`, glej [F5 spec](F5_SMART_PREPARATION.md); časovni pas po lokaciji poti, urna napoved, tempo ×1,25/×1,0/×0,85 kot približna ocena, priprava le na točno izbrani poti.)**
| **F5P — Profil pohodnika + uvodni vprašalnik** | Personalizacija | kratek vprašalnik (domača regija, izkušnje, tempo), urejanje v Profilu, privzeti tempo za `resolvePace` | **(2026-12-06: izvedeno in združeno v PR #18, `c381dfd`, po iPhone pregledu; glej [F5P spec](F5P_ONBOARDING.md); domača regija se nikoli ne uporablja za časovni pas; domača regija vključuje tudi „zunaj Slovenije“.)** |
| **F6 — Preverjene GPX in kakovost tras** | Resnični pohodi | licenčno dovoljena geometrija za manjši nabor poti, ujemanje z objavljeno traso, GPX/ORS provenance, nadmorska višina/POI | izbrana objavljena pot na podlagi GPX v 2D in 3D res ustreza svojemu opisu |
| **F7 — Navigacija (GPS beta)** | Aktivni pohod | dovoljenje za lokacijo, prikaz trenutnega položaja, začni/premor/zaključi, napredek, restore po prekinitvi, brez izmišljene turn-by-turn zanesljivosti | terenski preizkus na iPhone + Android, brez mešanja demo in dejanskih podatkov |
| **F8 — Offline in sproščanje** | Uporabnost v gorah | offline načrti/GPX, premišljena strategija map, stanje brez signala, poraba baterije, varnostna opozorila, UX/accessibility | osnovno spremljanje izbrane poti je uporabno tudi brez povezave; napake so jasno prikazane |
| **F9 — Produktni dodatki** | Kasneje | večdnevne etape, preverjeni podatki koč, fotografije, ocene, družabne funkcije, priporočila, napredne animacije | ločena odločitev glede na uporabo in stroške |

> **Stanje 2026-12-06:** F6 (prikaz preverjenih tras: Lovrenška jezera, Storžič brez višin) je združen v `main` prek PR #20; preverjanje na iPhonu ni potrjeno. Časi/ETA za trase (F6b) čakajo na odločitev D12. Nova usmeritev (odkrivanje, skupnost, brez generativne AI) je zapisana v [PRODUCT_DIRECTION_2026-12.md](PRODUCT_DIRECTION_2026-12.md) in še ni potrjena.

### Posamezni mejnik: kaj NAREDI in kaj NE

**F1 (prvi razvoj po auditu):** Ne gradimo še kompleksnih profilov, statistik, socialnega omrežja ali avatar-upload storitve. Najprej naj uporabnik dobi identiteto, preprost Profil in zanesljivo avtentikacijo. Predlagani štirje zavihki `Domov / Poti / Navigacija / Profil` se uvedejo šele, ko so ustrezni zasloni funkcionalni; pred tem lahko profil obstaja kot dostopen zaslon brez lažne navigacije.

**F2:** Shranjeni načrt naj vsebuje route ID, vir geometrije, urejene točke, datum/čas, odmore, različico in relevantne rezultate. Povezava Firebase identitete in načrtov je ključna pred F3/F4.

**F3:** Uporabnik lahko načrtuje tudi kot gost. Šele za *sinhronizacijo* je potrebna prijava; ne blokiraj celotne funkcije. Posebni Create Route je nov uporabniški zaslon, pod njim lahko uporabi isto routing in editing logiko kot Planner.

**F4:** POI zahteva dejansko geometrijo in vir; 'na poti' ne pomeni samo 'v radiju 500 m'. Določiti je treba maksimalno razdaljo od poti, vrstni red, bližino dostopnih poti in status odprtosti. Mogoče je ciljna pot brez koč; ne prikazuj izmišljenih točk.

**F5:** ETA izhaja iz časa odhoda + trajanja odsekov + dejanskih izbranih odmorov. Pri zahtevnih vzponih je predvideni čas lahko zelo nezanesljiv; uporabnik mora to razumeti. Vremenska napoved velja samo za razpoložljiv horizont in ne zagotavlja lokalnih razmer. AI dobi samo dejanski potrjeni plan (ne vizualnih fixture podatkov).

**F6/F7:** Dokler nimamo preverjenega GPX oziroma resničnih tras, 3D 'preview' ni enakovreden zanesljivemu navigacijskemu vodenju. GPS beta na terenu mora imeti jasne omejitve in postopno offline strategijo.

### Kaj je nujno za predmet TEH vs. osebni produkt

Pred razvojem preveri: gRPC-Web sprejemljivost za predmet, zadnjo oddano različico, uspešno delovanje Mistral v dejanskem načinu in obvezne demonstracije. Predmetnih rokov ne žrtvuj za dolgoročne profilne ali socialne funkcije. Profil ni sam po sebi pogoj za že implementirane gRPC naloge.

### Pogoji za prehod med fazami

Vsak mejnik: (1) izrecen obseg in acceptance criteria; (2) ciljna veja/PR in brez izgube zaščitenih lokalnih sprememb; (3) test lokalnega modela, API in regrese; (4) physical iPhone review + Android ko zadevajo native funkcije; (5) nobenih avtomatskih plačljivih Mistral klicev, nobene samodejne merge operacije.

## 8. Mikrointerakcije in nalaganje — zmerno in smiselno

- Ob odpiranju Details: mehko pojavljanje naslovne vsebine; ne animirati vsake vrstice posebej.
- Pri čakanju na zemljevid/ORS: stabilen placeholder/skeleton s kratkim statusom; ne prikazovati praznega belega polja.
- Ob kliku Favorite: takojšnja vizualna potrditev in povratna informacija.
- Ob razširitvi informacij: nežna, hitra sprememba višine brez skakanja celotnega zaslona.
- Ob shranjevanju in začetku pohoda: ločeni statusi začetka, uspeha in napake.
- Spoštovanje Reduced Motion, dostopnosti in zmogljivosti naprav. Brez umetnih zamikov, dolgih intro animacij ali prikrivanja napak.
- Če je potrebna zmogljivejša animacija, oceniti `react-native-reanimated` po skladnosti z nameščeno Expo različico; preveriti, ali je že nameščen, preden se dodaja odvisnost.

## 9. Potrjene predpostavke pred implementacijo

1. Profil in Firebase sta **F1** takoj po auditu, ne po Route Builderju.
2. Brskanje, osnovni planer in lokalno shranjevanje delujejo kot gost; prijava je za sinhronizacijo in zasebne podatke.
3. `Ustvari svojo pot` je poseben zaslon, `Uredi pot` uporablja isto logiko.
4. Ob vsaki poti s pravo geometrijo lahko pokažemo *kandidate* POI, uporabnik jih vključi v načrt prostovoljno.
5. ETA je ocena, ne zagotovilo; varnostne funkcije ne uporabljajo izmišljenih/demo lokacij.
6. Navigacija zahteva GPS in preverjen dostop do trase; 3D ogled ni aktivna navigacija.
7. Astrojev trenutni audit **mora obravnavati Firebase in lastništvo podatkov že zdaj**, četudi implementacije F1 ne izvaja.

## 10. Kaj trenutno naročiti Astri

Naj izvede **samo fokusiran pregled** in pripravi dokazano stanje `main`/PR-jev/treh worktreejev; prepozna trenutno avtentikacijo (če sploh), lokalno shranjevanje, načrte, POI in model geometrije. Nato naj predlaga **F1 — Auth + osnovni Profil**, **F2 — persistence + sync**, in odvisnosti za Route Builder. Uporabnik odobri arhitekturo pred implementacijo. Nobenih avtomatskih merge/push, skrivnosti, Mistral plačljivih zahtevkov ali razvoja novih funkcij med auditom.

---

*Načrt je produktni predlog na osnovi posredovanih razvojnih poročil in screenshotov. Ne dokazuje trenutnega stanja kode; status faz mora agent preveriti v pravem worktreeju.*
