# Changelog

Versienummer staat rechtsboven in de app. Nieuwe functie = tweede cijfer omhoog, reparatie = derde cijfer.
Elke versie heeft een git-tag (`v1.3.0` enz.), zodat je altijd terug kunt naar een vorige versie.

## 1.8.0 — 2026-12-03
- Wekelijks bestellen: de app houdt een bestelregister bij per Epicor-regel (job, assembly, materiaalregel). Bij elke import krijgt elke regel een status: nieuw (telt mee), gewijzigd (alleen het verschil telt mee, minder dan besteld = 0 met melding; langere stukken dan besteld: hele regel opnieuw), besteld (grijs, telt niet mee) of vervallen (besteld maar niet meer in de export, lijstje ter info).
- "Bestelling vastleggen" zet de meegetelde regels in het register en downloadt meteen een back-up (zaaglijst-register-datum.json). "Register inlezen" voegt zo'n bestand samen met het huidige (nieuwste besteldatum wint), voor een ander apparaat of na het wissen van de browser. Regels ouder dan 26 weken die niet meer in de export staan worden bij het inlezen van een export opgeruimd.
- Alleen regels nodig t/m week +N (standaard 3) tellen mee, de rest staat als "later". Ongeplande jobs (Firm uit) tellen alleen mee met de schakelaar aan. Vaste hoeveelheid: telt alleen mee na "toch meenemen".
- Nieuwe export met Firm, Required Date en Start Date (21 kolommen); de oude export (18 kolommen) werkt ook nog. Een nieuwe export vervangt de vorige helemaal.
- Bestellijst (kopiëren en downloaden als CSV): artikel, omschrijving, staven, lengte, meters en de jobs (seq) erachter. Jobs gegroepeerd per week van de Required Date, met status per regel.

## 1.7.2 — 2026-12-03
- Reparatie: met veel profielen (Epicor-export) werd de profiellijst links in elkaar gedrukt, zodat de regels over elkaar heen stonden. De lijst scrolt nu.

## 1.7.1 — 2026-12-03
- Reparatie: na een update kon "Job toevoegen" niets doen, omdat de browser de nieuwe pagina combineerde met een oud bewaard script. De scripts hebben nu een versienummer in hun adres, zodat altijd de bijpassende versie geladen wordt.
- Laadt de app toch niet goed, dan staat er een melding om de pagina te vernieuwen in plaats van knoppen die niets doen.

## 1.7.0 — 2026-12-03
- Epicor-export inlezen: "Job toevoegen" neemt nu ook de BAQ-export (.xlsx) met het zaagmateriaal van alle open jobs. Een job die al geladen was (ook via PDF) wordt vervangen. De PDF/foto-route blijft.
- Elke materiaalregel is één stuk (geen gok meer op stuks per product). Vaste hoeveelheid per job: één stuk van die lengte, met de melding "vaste hoeveelheid per job – controleren". Andere eenheid dan M: regel overgeslagen met melding.
- Verstek uit MfgComment en omschrijving, voor beide routes gelijk: º en "45 graden", 1-zijdig/eenzijdig, trapezium, parallellogram (= ruit), "1x 45°" (één kant), "2x 90°" (haaks), posities (POS 6, P15, p1022x45° = p102 + 2x45°). Overige tekst als notitie bij de regel; de opmerking bij de bewerking als notitie bij de job.
- Andere hoek dan 45° zonder "tov brede/smalle zijde": vorm onzeker (conventie nog niet bevestigd).

## 1.6.0 — 2026-11-21
- Camera met kader: op telefoon/tablet vraagt "Job toevoegen" camera of bestand. De camera toont een vast A4-kader (draait mee met het scherm) met rode hoeken; leg de job erin en druk op de knop. De foto wordt bijgesneden tot het kader, zodat de herkenning alleen het papier krijgt.
- Op Android (Chrome) maakt de camera een echte foto op volle resolutie; op iPad/iPhone een beeld uit de video. Lampknop waar het apparaat dat ondersteunt.
- Geen camera-toegang: de gewone camera van het apparaat opent, zoals voorheen.

## 1.5.4 — 2026-11-21
- Geen witte plaat meer achter het icoon op Android: transparante "maskable" variant toegevoegd (zonder die variant zet Android/Chrome het icoon op een witte cirkel).

## 1.5.3 — 2026-11-21
- App-icoon is de WILVO-leeuw (lijntekening, donkerblauw, zonder achtergrond, met smalle witte rand zodat hij ook op een donker beginscherm zichtbaar blijft). iPhone/iPad krijgt een witte achtergrond (geen transparantie mogelijk).
- Nieuwe bestandsnamen voor de iconen, zodat Chrome niet het oude icoon uit de cache gebruikt.

## 1.5.2 — 2026-11-21
- App-iconen in WILVO-stijl: de logoplaat (rode kap, donkerblauw vlak) met drie gezaagde stukken die om-en-om in elkaar liggen.

## 1.5.1 — 2026-11-21
- Geen oranje markeringen en "controleer"-teksten meer. Rood alleen nog bij echte leesfouten; een ontbrekende hoogte is een neutraal label "hoogte invullen".
- Boven- en zijaanzicht staan in de juiste verhouding (dikte : hoogte): één verticale schaal voor beide. Ingezoomd groeit dat door tot ware schaal.

## 1.5.0 — 2026-11-21
- WILVO-huisstijl zoals de Engineering Hub: logo en merkstreep in de kop, Bitter en Roboto, rechte hoeken, lichtblauwe knoppen met rood accent. Op desktop staan de knoppen in de kop.
- Hoogte en dikte per profiel: hoogte = zijaanzicht (de schuine snede loopt hierover), dikte = bovenaanzicht. Ingevuld uit de omschrijving als die een maat noemt, anders zelf invullen. Vervangt "schuin over".
- Jobtabel vraagt de hoogte alleen nog als die onbekend is.
- Tablet: per staaf een korte telling ("10× 937 · 3× 889") in plaats van alle lengtes achter elkaar.

## 1.4.1 — 2026-11-21
- Verstek-kolom vraagt direct de profielmaat ("over … mm"), oranje zolang die ontbreekt. Eerder stond die vraag alleen in het profielpaneel, waardoor een ingestelde verstek ongemerkt als recht werd gerekend.

## 1.4.0 — 2026-11-21
- Handgeschreven notities op de foto ("Onder 45° verstek zagen (2x)") worden herkend, ook als de OCR "verstek" verkeerd leest (Uersteh, verstck) en ook onder OPERATIONS. Eén materiaalregel: notitie wordt daarop toegepast (oranje: aangenomen). Meer regels: notitie wordt getoond.
- Nieuwe kolom Verstek in de jobtabel: per regel recht / 1 kant / 2 kanten / ruit en de hoek zelf instellen.
- Nieuw veld "schuin over" per profiel: de profielmaat waarover de schuine snede loopt, voor omschrijvingen zonder maat (zoals extrusieprofielen). Zonder maat telt de app de stukken als recht.
- "2x 45°" wordt niet meer gelezen als profielmaat 2 × 45; "versteviging" telt niet als verstek.

## 1.3.3 — 2026-11-21
- Zaagsneden en wiggen tussen de stukken tonen de gearceerde staaf in plaats van wit.

## 1.3.2 — 2026-11-21
- Elke staaf wordt apart getekend (Staaf 1, 2, 3 …), ook als meerdere staven precies hetzelfde zijn ingedeeld.
- Zijaanzicht altijd zichtbaar, ook bij rechte profielen.

## 1.3.1 — 2026-11-21
- Indeling (tekening per staaf) verschijnt pas als je "Nesten" aanzet; de berekening staat er altijd.
- "Nesten" werkt nu ook bij profielen met alleen rechte stukken (toont de indeling kop aan kop).

## 1.3.0 — 2026-11-21
- Desktop: lijst met profielen links, berekening en indeling rechts (pas na klikken op een profiel).
- Berekening per profiel: stukken + zaagsneden − nesten = nodig, ÷ staaf = minimaal, → indeling.
- Tekening per staaf met boven- en zijaanzicht, zoomen (knoppen, Ctrl+scroll) en slepen.
- Bovenaanzicht toont de hele contour van punt tot punt; zichtbaar zaagvlak donker, verborgen rand gestippeld.
- Eén knop "Job toevoegen" voor foto's en PDF's.
- Nesten-schakelaar bij elk profiel (grijs bij alleen rechte stukken).

## 1.2.0 — 2026-11-21
- Nesten: schuine stukken in elkaar zagen (ruitvorm, trapezium, aan één zijde), gecontroleerd tegen CAD.
- "L=12" in de omschrijving = staaflengte 12 m.

## 1.1.0 — 2026-11-20
- QR-code op desktop en installeerbaar als app.
- Fotoknop neemt ook PDF.

## 1.0.0 — 2026-11-20
- Job Traveler (PDF of foto) inlezen, staven per profiel berekenen, bestellijst kopiëren.
