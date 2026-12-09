# Cardinal

PWA personale per segnare i **manga che si hanno in libreria**, volume per volume (anche sparsi: 1, 2, 8, 12). Interfaccia e testi in **italiano**. Si usa anche su iPhone, installata da Safari.

Ispirazione: la Grande Biblioteca di Cardinal (Sword Art Online) vista come console di sistema. Scaffali veri, ma olografici.

## Stack e file
Statica, senza build e senza npm. ES module vanilla.

| File | Ruolo |
|---|---|
| `index.html` | Guscio: testata, nav, `<main id="view">`, toast, overlay d'avvio |
| `styles.css` | Tutto lo stile e i token |
| `app.js` | Stato, router a hash, viste, chiamate AniList |
| `sync.js` | Sincronizzazione con Supabase (accesso email + password, unione delle librerie) |
| `config.js` | URL e chiave publishable del progetto Supabase "Cardinal 2.0" (pubblica per design, protetta da RLS) |
| `supabase/schema.sql` | Tutte le tabelle (`series`, `user_settings`, `user_tags`) con RLS. Si può rieseguire senza perdere dati |
| `supabase/002_user_tags.sql` | Solo la tabella dei tag, per un progetto che ha già le altre |
| `sw.js` | Service worker cache-first (app e caratteri); salva in runtime copertine AniList e MangaDex |
| `manifest.webmanifest`, `icon.svg`, `icon-180/192/512.png` | PWA. I PNG sono resi da `icon.svg` con Chrome headless |
| `privacy.html` | Informativa privacy e condizioni d'uso (pagina statica, fuori dall'app: la chiede anche Google per l'accesso). Se cambi fornitori o dati raccolti, aggiornala insieme alla data |
| `fonts.css`, `fonts/` | Chakra Petch e JetBrains Mono serviti da Cardinal (solo latin e latin-ext), niente Google Fonts: privacy e offline |
| `og.png`, `brand/og.html` | Immagine di anteprima dei link (1200×630) e il suo sorgente: si rigenera fotografando `brand/og.html` con Chrome. `brand/` non va online (`.vercelignore`) |
| `supabase/003_delete_account.sql` | Funzione `delete_my_account()` per "Elimina account" (anche in fondo a `schema.sql`) |
| `supabase/004_isbn.sql` | Memoria condivisa dei codici ISBN: tabella `isbn_votes` e funzione `isbn_lookup()` (anche in fondo a `schema.sql`) |
| `supabase/005_lists.sql` | Tabella `user_lists` delle liste con nome (anche in fondo a `schema.sql`) |
| `supabase/006_shares.sql` | Link pubblici: tabella `shares` e funzione `shared_get()` per chi apre il link (dopo la 005; anche in fondo a `schema.sql`) |
| `api/isbn.js` | Dal codice ISBN: numero del volume, autori, a volte nome della serie (catalogo OPAC SBN, poi Open Library) |

### ⚠️ Regola
**A ogni modifica dei file dell'app, incrementa `CACHE` in `sw.js`** (`cardinal-v1` → `v2`…).

### Avvio
- Locale: `npx serve@14.2.4 -l 5180 .` dalla cartella → http://localhost:5180
- iPhone (serve HTTPS): trascinare la cartella su app.netlify.com/drop, aprire il link in Safari, Condividi → Aggiungi a schermata Home.

## Dati
- Serie da **AniList GraphQL** (`https://graphql.anilist.co`, pubblico, niente chiave, ~30-90 richieste/min). Trame in inglese: c'è il link "Traduci in italiano" (Google Translate).
- AniList dà `volumes = null` per le serie in corso: l'utente imposta `totalOverride` a mano (vale anche per edizioni italiane con numero diverso).
- `localStorage` chiave **`cardinal-v1:<id utente Supabase>`**, una per account (`switchUser()` la carica all'accesso e svuota lo stato all'uscita). La vecchia chiave `cardinal-v1` senza utente viene passata al primo account che entra e poi cancellata. `cardinal-look` tiene solo l'aspetto (colore, vetro) per la pagina di accesso:
```js
{ series: { [anilistId]: { id, titleRomaji, titleEnglish, titleNative, format, status, apiVolumes,
    totalOverride, owned: [numeri ordinati], cover, thumb, color, description, genres, authors,
    year, endYear, url, addedAt, updatedAt } },
  settings: { accent, glass, blur, depth, scan, boot, titles: 'english'|'romaji', faceOut, spineArt } }
```
- Volumi mostrati = `max(totalOverride ?? apiVolumes, volume più alto posseduto)`.
- Export/import JSON in Sistema.
- Oltre a `series` e `settings`, il JSON locale ha `deleted: { id: ms }` (lapidi delle serie tolte) e `settingsAt` (ms).

## Sincronizzazione (Supabase)
- Progetto `uyantsxwuccgawlfbghs`. supabase-js 2.57.4 caricata da jsDelivr con `import()` dinamico: se manca la rete l'app funziona lo stesso.
- Accesso con email e password (non magic link: su iPhone il link si aprirebbe in Safari e non nella PWA).
- Regola: **vince la modifica più recente**, serie per serie (`updatedAt` in ms) e per le impostazioni intere (`settingsAt`). Le rimozioni sono righe con `deleted = true`.
- **Ogni modifica a una serie deve passare da `touch(id)`**, ogni rimozione da `bury(id)`, ogni cambio impostazioni da `settingsTouched()`, poi `save()` (che programma la sincronizzazione dopo 1,5 s). `persist()` salva solo in locale. L'aggiornamento dei dati da AniList (`mergeInfo`) volutamente non tocca la data.
- Sincronizza: all'avvio, all'accesso, 1,5 s dopo ogni modifica, al ritorno online e quando l'app torna in primo piano.
- Il service worker non mette mai in cache le richieste a `*.supabase.co`.
- **Conferma dell'email** (flusso voluto dall'utente, "come Facebook"):
  - Registrazione con email, password e conferma password, poi `renderWaiting()`: "Controlla la tua email", prova `signIn` ogni 12 s e al ritorno sull'app (password solo in memoria), "Invia di nuovo la mail" (`resendConfirm`).
  - Il link della mail torna a `<app>?confermato=1#access_token=…` (`flowType: 'implicit'`, così funziona anche da un altro dispositivo). `ARRIVAL` legge l'indirizzo prima che Supabase lo ripulisca; `renderArrival()` mostra "Email confermata" con conto alla rovescia di 5 s (una mensola di 5 dorsi fantasma che si riempie, uno al secondo), poi `autoLogin()` scrive l'email da sola e porta in libreria. Link scaduto o usato: pagina "Link non valido".
  - Su Supabase la URL dell'app deve stare in **Authentication → URL Configuration → Redirect URLs**, altrimenti il link porta al Site URL (oggi il vecchio Cardinal su Vercel).
- **Accesso con Google** (OAuth, provider configurato su Supabase con "Allow manual linking"): "Continua con Google" nella pagina di accesso (vale anche per creare l'account). Si torna a `<app>?google=1` (accesso) o `?google=link` (collegamento dal profilo); `ARRIVAL.kind === 'google'` → `googleArrival()` ripulisce l'indirizzo e porta in libreria/profilo, o mostra l'errore (`identity_already_exists` = Google già usato da un altro account). Stessa email confermata = Supabase collega da solo. Nel profilo "Modi per entrare": Collega/Scollega Google (`linkIdentity`/`unlinkIdentity`, mai l'ultimo metodo). Nome e foto Google (`Sync.state.name/avatar`) fanno da profilo finché l'utente non sceglie i suoi. App online: https://cardinal-system.vercel.app (Site URL di Supabase).
- **Password dimenticata**: link sotto la password (solo in "Ho già un account") → `renderForgot()` → `Sync.sendReset()` → `renderResetSent()` (non rivela se l'email ha un account; "Invia di nuovo" dopo 60 s). La mail torna a `<app>?nuova-password=1#…type=recovery` → `ARRIVAL.kind === 'recovery'` → `renderNewPassword()` (password + conferma, `Sync.setPassword()`, poi libreria). Link scaduto: "Link non valido" con "Chiedi un nuovo link". Usa le stesse 2 mail/ora di Supabase delle conferme finché non c'è un SMTP.
- `onSyncState()` non deve ridisegnare l'accesso sopra le pagine di conferma e recupero (`#arr-go, #np-again, #forgot-form, #sent-back`).
- **Offline** (`drawNet()`): pastiglia in testata con bordo tratteggiato, "Offline" + numero di modifiche in attesa (`pendingCount()`: tutto ciò che ha data dopo `DB.syncedAt`, l'inizio dell'ultimo salvataggio online riuscito). Non blocca la navigazione. Al ritorno della rete diventa "Salvo le modifiche", poi sparisce con l'avviso "Di nuovo online: modifiche salvate". Oltre all'evento `online` (non affidabile su iPhone) `sync.js` riprova ogni 30 s finché lo stato è offline o errore.
- **Accesso = pagina dedicata `#/accesso`** (`renderAuth()`: `renderLogin()` o `renderAccount()`), senza testata né menu. L'utente non vuole una sezione "Sincronizzazione" in Sistema: in testata c'è il tasto **Accedi** (`#acct`), che dopo l'accesso diventa un cerchio con l'iniziale e un pallino di stato (salvataggio in corso, offline, errore). Nei testi si parla di "salvare online", non di "sincronizzare".
- **Benvenuto** (`#/benvenuto`, `renderWelcome()`): chi apre il sito senza account e non è mai entrato da quel dispositivo (`knownHere()`: `cardinal-known` o `cardinal-look` in localStorage) vede cosa fa Cardinal, con uno scaffale d'esempio (`DEMO`, ID negativi, stessi `spinesHTML`/`runStyle` della libreria, senza copertine). "Crea un account" porta a `#/accesso/nuovo` (modulo già in registrazione). Chi è già entrato da lì va dritto a `#/accesso`. Le pagine senza account sono `GUEST`. Senza sessione salvata (`cardinal-auth`) l'avvio non aspetta Supabase, così il benvenuto compare subito; l'errore "Non riesco a raggiungere il servizio" vale solo se il modulo non si è caricato (`syncFailed`). Sotto il riquadro di accesso: "Cos'è Cardinal" e "Privacy e condizioni" (`gateFoot()`); sotto Google la nota sulle condizioni.
- **Elimina account** (profilo): conferma scrivendo "elimina", poi `Sync.deleteAccount()` → rpc `delete_my_account` (cancella la riga in `auth.users`, il resto va via con `on delete cascade`), uscita e via la copia locale. Senza la funzione su Supabase dice "Eliminazione non ancora attiva sul server".
- **Accesso obbligatorio** (scelta dell'utente): senza account non si vede nessun dato. `route()` rimanda al benvenuto o a `#/accesso` qualsiasi indirizzo finché `signedIn()` è falso; niente "Continua senza account". Esci (`signOut({ scope: 'local' })`, solo questo dispositivo) porta subito alla pagina di accesso. All'avvio si aspetta Supabase (max 6 s) e la sequenza d'avvio parte solo se sei dentro, così prima dell'accesso non compare nessun numero della libreria.

## Design
- Palette: fondo indaco `#0A0B1A`, testo ghiaccio `#E7E5F7`, accento regolabile (default viola `#9D8CFF`; preset Cardinal, Sistema, Allarme, Fosforo, Ambra, Ghiaccio + colore libero). `--on-accent` calcolato dalla luminanza.
- Font: **Chakra Petch** (interfaccia), **JetBrains Mono** solo per elementi da terminale (prompt, numeri dei volumi, contatori). File locali in `fonts/` (vedi `fonts.css`).
- **Elemento memorabile: lo scaffale.** Ogni serie è una fila di dorsi sulla mensola, colorati con `coverImage.color` di AniList, con un pezzo di copertina in cima. I volumi mancanti sono dorsi "fantasma" tratteggiati. Le mensole sono un `repeating-linear-gradient` sul contenitore `.shelves` (righe di altezza fissa `--bay + --plank + --gap-row`). Non sostituirlo con una griglia di card.
- **Riconoscibilità a colpo d'occhio** (richiesta dell'utente: capire la serie senza leggere):
  - *Copertina in vetrina* (`faceOut`): la copertina di AniList sta di fronte all'inizio di ogni fila, ruotata di 26° con `rotateY`; al passaggio si gira verso chi guarda.
  - *Dorsi illustrati* (`spineArt`): ogni dorso posseduto mostra la sua fetta della copertina (`sliceOf()` in `app.js`, posizioni in %), così la fila ricompone il disegno e i volumi mancanti sono buchi. Sui dorsi illustrati niente titolo scritto, solo il numero.
  - Selettore "Con copertine / Solo dorsi" sopra lo scaffale (accende o spegne entrambi): l'utente vuole che si possa scegliere, gli piace anche la vista solo dorsi. Regolazione separata in Sistema → Atmosfera.
- Vetro regolabile: `--glass-a` (opacità) e `--blur`. Lo sfondo (scaffali lontani + pavimento a griglia) regola `--depth`.
- Unica animazione d'atmosfera: sequenza d'avvio "system call" (una volta per sessione, disattivabile) seguita dai dorsi che salgono sugli scaffali. Rispettare `prefers-reduced-motion`.
- **Schermi grandi** (richiesta dell'utente: niente bande vuote ai lati): `main` fino a 2400 px, testo base fluido 16→18 px, `.shelves` con `zoom` 1.12/1.25 oltre 1700/2200 px. Scheda ≥1440 px: copertina+trama a sinistra, volumi a destra (sticky). Profilo ≥1280 px: colonna "chi sei" + obiettivi. Sistema ≥1100 px: schede in colonne CSS. Su telefono la nav resta `position: fixed` in basso (non sovrascriverla).
- **Cache di AniList** (`cardinal-anilist` in localStorage, comune a tutti gli account): `aniQuery()` usa la copia salvata se ha meno di 3 giorni (schede) o 1 giorno (ricerche), altrimenti va in rete; se la rete fallisce usa la copia vecchia. AniList concede solo 30 richieste/minuto: non chiamarlo senza passare da qui. Massimo 150 schede e 60 ricerche.
- **Prestazioni delle animazioni**: animare solo `transform` e `opacity` (niente `clip-path`, `filter` o `mix-blend-mode` animati o a tutto schermo). Niente alone `box-shadow` sfumato su ogni dorso (centinaia di dorsi = disegno lentissimo): la luce della serie è una sola `.run::before`. Non leggere misure (`offsetWidth`…) dopo aver costruito una pagina nuova: `moveNavMark()` misura il menu prima. I dati che arrivano dalla rete durante un cambio pagina aspettano `afterPageChange()`. Dentro il callback di `startViewTransition` solo il minimo: niente `focus()` (obbliga a ricalcolare tutto: si fa a animazione finita), niente scritture grosse in localStorage (la cache di AniList si salva con `aniFlush` dopo il cambio pagina). **Libreria tenuta da parte**: aprendo una scheda dalla libreria, il `<main>` della libreria diventa `main.kept` (`content-visibility: hidden`, conserva stile e impaginazione) e accanto nasce un `<main id="view">` nuovo (`view` è una `let`); tornando indietro `restoreLibrary()` lo rimette com'era se `libSig()` (serie, impostazioni, account) non è cambiata, altrimenti si ricostruisce. Andando su un'altra pagina la libreria da parte si butta (`dropKept`). **Nomi del cambio pagina**: valgono solo con `html.vt-on` (un elemento con `view-transition-name` isola i `backdrop-filter`). La pagina che esce si chiama `page-out` (inline, messo da `pageChange`) e quella che entra `page`: con un nome solo il browser spostava la vecchia nella posizione della nuova, che con lo scorrimento ritrovato è altrove, e la scheda saltava deformata. `.top` e `.nav` hanno un nome loro (sopra le pagine, solo lo stato nuovo, vivo). Il libro vola solo se la copertina è a schermo (`onScreen`). Non mettere `inert` sulla libreria nascosta: ricalcola lo stile di tutti i dorsi. `warmFonts()` carica a pagina ferma il carattere di sistema per i titoli giapponesi/coreani/cinesi, che altrimenti si caricava aprendo la prima scheda.
- **Movimento**: cambio pagina con View Transitions (`pageChange()`: la pagina nuova si "carica" dall'alto; la copertina/dorso toccato vola fino alla scheda col nome `book`, e ritorno). Pastiglia del menu che scorre (`.nav-mark`, `moveNavMark()`), con un anello staccato attorno (`outline` con `outline-offset`, voluto dall'utente). Volume segnato: si posa nello slot (`vt-place`), segnalibro che scende (`mark-drop`), lampo sugli avvisi degli obiettivi. Tutto spento con `prefers-reduced-motion`.
- **Testata e telefono**: testata `position: fixed` (il suo spazio è `--top-h`, misurato in `app.js`) con un telo scuro che sale sopra lo schermo (`.top::after`), niente rimbalzo della pagina. Lo scorrimento interno (scorre `body`, non la pagina) è stato provato e tolto su richiesta dell'utente: su iPhone Safari 26 per un attimo si vedono i volumi sotto l'ora, è accettato. Su telefono le copertine in vetrina sono girate in 2D (`@media (hover: none)`): in 3D ogni copertina era uno strato e il menu perdeva le icone.
- Evitare: etichette tutte maiuscole (tranne il logo), eyebrow, meta-stringhe con "·", frecce "→" nei pulsanti.

## Ordine della libreria
- Menu ordine (`SORTS`: recenti, alfabetico, più completi, più mancanti) + pulsante del verso (`#lib-dir`, freccia che si capovolge): `DB.settings.libSort` e `libFlip` si ricordano e si salvano online.
- Il campo "Filtra per titolo" **non si ricorda mai** (richiesta dell'utente): si svuota uscendo dalla libreria (`route()`), al cambio account e alla ricarica.

## Profilo, volumi letti, medaglie e obiettivi
- **Pagina `#/profilo`** (dal cerchio in testata, che mostra l'immagine del profilo): immagine, nome utente, `#TAG`, descrizione, numeri (volumi, letti, serie, oro, platino, obiettivi), obiettivi, account con **Esci in rosso** (tutto ciò che porta a un logout è `.btn.danger`).
- Profilo in `DB.settings.profile = { name, bio, avatar }`: si salva online con le impostazioni. L'immagine è ritagliata quadrata a 256 px JPEG (`toAvatar()`, ~15-40 KB) in data URL.
- **Tag univoco** (richiesta dell'utente; il nome utente invece può ripetersi): tabella `user_tags` con vincolo `unique` (`supabase/002_user_tags.sql`). Al primo salvataggio online `ensureTag()` assegna un tag casuale di 5 caratteri senza 0/O/1/I; si cambia con `claimTag()` (3-5 lettere/numeri, serve la rete; il codice 23505 vuol dire "già preso"). La fonte è il server, in locale c'è una copia in `DB.tag`.
- **Volumi letti**: `s.read = [numeri]` accanto a `s.owned`. Nella griglia il selettore **Li ho / Letti** decide cosa segna un tocco (`volMode`). Un volume letto ha un segnalibro, anche sui dorsi.
- **Medaglie per serie** (idea dell'utente): **Oro** = hai tutti i volumi pubblicati, **Platino** = li hai tutti e li hai letti tutti (`medalOf()`). Simboli Au e Pt. Senza totale noto niente medaglia. Si vedono sull'etichetta della mensola, nella pagina della serie (`medalLine()`, con quanto manca) e nel profilo.
- **Obiettivi** (`ACHIEVEMENTS`, 18): volumi posseduti, serie, volumi letti, serie senza buchi, serie lunghe, ori, primo platino. Sbloccati in `DB.settings.achievements = { id: ms }` e non si perdono togliendo volumi. Si controllano a ogni `save()` (`checkAchievements()`).
- Gli avvisi speciali (medaglie e obiettivi, `special()`) si mettono in fila e i messaggi normali aspettano che finiscano. La medaglia di una serie si annuncia prima degli obiettivi che sblocca.

## Cerca
- Senza ricerca scritta la pagina propone (`drawDiscover`): **Cercati di recente** (ultime 8, `cardinal-recent:<uid>` in localStorage, mai online; si ricorda una ricerca inviata o da cui apri un risultato), **Perché hai X** (raccomandazioni AniList dell'ultima serie aggiunta, senza quelle già in libreria), **Di tendenza adesso** (manga giapponesi, `TRENDING_DESC`), **Esplora per genere** (`GENRES` con nomi italiani → i 30 più popolari del genere nella griglia dei risultati, "Suggerimenti" per tornare).
- Ogni riga è una richiesta passata da `aniQuery` nella cache delle ricerche (1 giorno), con chiavi che iniziano con `§`. Le schede sono le stesse dei risultati (`cardHTML`, `bindQuickAdd`), in strisce che scorrono di lato.
- **File che scorrono di lato** (strisce di Cerca, copertine della scheda): niente barra di scorrimento, frecce ai lati (`arrowScroller()`, scelta dell'utente) che spariscono all'inizio e alla fine. Per una fila nuova basta chiamare `arrowScroller(el)` dopo averla disegnata.

## Fotocamera (codice a barre ISBN)
- Pulsante "Scansiona" nella barra di Cerca → `openScanner()`: riquadro a tutto schermo con fotocamera, scheda del volume trovato, codice scritto a mano (anche ISBN-10), elenco dei volumi segnati in quella sessione.
- Lettore: `BarcodeDetector` del browser se legge EAN-13, altrimenti (iPhone, Windows) `barcode-detector` in WebAssembly da jsDelivr (`BD_URL`, il file .wasm da fastly.jsdelivr.net; il service worker li tiene per l'offline). Si legge un fotogramma ogni 220 ms; lo stesso codice non riparte prima di 8 s.
- Riconoscimento (`isbnIdentify`): memoria del dispositivo `cardinal-isbn` → memoria condivisa (`Sync.isbnLookup`, rpc `isbn_lookup`) → `api/isbn` (OPAC SBN, poi Open Library). SBN di solito dà solo "10: Cuore di cane / Tatsuki Fujimoto": la serie la trova `isbnCandidates()`, prima nella libreria (titolo, autori) poi su AniList per titolo e per autore (`Q_STAFF`, passando da `aniQuery`). L'utente conferma sempre; "Non è questa serie?" mostra le altre e una ricerca.
- Alla conferma: volume segnato (con medaglie), codice ricordato in locale e, se viene dal catalogo o è stato corretto, mandato a `isbn_votes` (`Sync.isbnConfirm`). Ognuno vede solo le sue righe; `isbn_lookup` restituisce la risposta più confermata senza dire chi.
- OPAC SBN: è l'indirizzo usato dalla loro app (`opacmobilegw/search.json?isbn=`), non un'API documentata. Scelta dell'utente: usarlo lo stesso, con poche richieste (Vercel tiene le risposte 30 giorni) e citandolo. Se smette di funzionare resta Open Library.

## Liste (#/liste)
- Voce "Liste" nel menu. **Volumi mancanti** (`#/liste/mancanti`): calcolata dalla libreria, solo serie con totale noto (le altre elencate a parte).
- **Liste con nome** (`DB.lists = { id: { id, name, items: [{ id, titoli, thumb, color, vols: [n] | null, addedAt }], createdAt, updatedAt } }`, `vols: null` = tutta la serie). Titolo e copertina sono copiati nella voce, così si vedono anche serie fuori dalla libreria; se la serie è in libreria vincono i suoi dati (`itemSeries`).
- Ogni modifica passa da `touchList(id)`, ogni eliminazione da `buryList(id)` (lapidi in `DB.listsDeleted`), poi `save()`. Online in `user_lists` (`syncLists` in `sync.js`, vince la più recente; se la tabella manca il resto della sincronizzazione va avanti).
- Si aggiunge dalla scheda di una serie ("Aggiungi a una lista", `openListDialog`: tutta la serie o alcuni volumi, già scritti quelli che mancano). Due pulsanti (scelta dell'utente: niente pulsante a parte per il link): **Copia** = la lista come testo, **Invia** = il link pubblico.
- **Link pubblici in sola lettura** (scelta dell'utente: "link pubblico + testo"): volumi mancanti, ogni lista e la libreria intera ("Condividi la libreria" nella home delle liste). "Invia" → `openShareDialog`: se il link non c'è lo crea subito senza chiedere, poi Copia link, Invia (`navigator.share`), Apri, Revoca (due tocchi; dopo, "Crea un link nuovo"). Un link per cosa (indice unico su `user_id, kind, list_id`).
  - Tabella `shares` (`supabase/006_shares.sql`): `token` casuale da 128 bit in base64url, `kind` (`missing`/`library`/`list`), `list_id`, `data` = copia di quello che si vede (`shareData()`: titoli, copertine, colori, volumi, nome utente, tag, immagine; mai l'email). RLS: solo il proprietario. Chi apre il link passa da `shared_get(token)` (security definer, anche `anon`), che nasconde le liste con la lapide in `user_lists`.
  - La fonte è il server: `DB.shares` (`'missing' | 'library' | 'list:<id>'` → token) si rifà a ogni sincronizzazione (`syncShares`, passo 5, solo se le liste si sono sincronizzate). La copia si ricarica quando cambia la sua impronta (`DB.shareSig`). Il link di una lista eliminata si cancella dopo 60 s (tempo per "Annulla").
  - Pagina `#/s/<token>` (`renderShared`, in `GUEST`): senza account niente testata e menu, intestazione come il benvenuto e invito a creare un account; da dentro resta il menu e le serie aprono la scheda. Libreria con gli stessi scaffali (`spinesHTML`/`runStyle`), mancanti e liste come righe; Copia e Invia anche lì (Invia manda l'indirizzo della pagina).

## Idee non ancora fatte
- Wishlist dei volumi da comprare / prezzi.

## Mail (SMTP)
- Supabase manda le mail tramite **Brevo** (SMTP `smtp-relay.brevo.com:587`, mittente "Cardinal" con la Gmail dedicata al servizio; la chiave sta solo su Supabase). Su Brevo il blocco degli IP sconosciuti va tenuto **spento** (altrimenti `525 5.7.1 Unauthorized IP address`: gli IP di Supabase cambiano).
- Testi delle mail in `supabase/email/` (`conferma.html`, `nuova-password.html`, oggetto nel commento in cima): vanno incollati a mano in Authentication → Emails → Templates.
- Con un indirizzo @gmail.com Brevo riscrive il mittente su `…brevosend.com` e avvisa per DKIM/DMARC: con un dominio proprio si risolve.
- **Edizione italiana (Wikipedia)**: ID AniList -> Wikidata (P8731) -> voce di it.wikipedia -> scheda "Fumetto e animazione" con tipo manga (`parseItInfobox`): volumi in italiano, totale, etichetta/editore, stato. Se l'edizione italiana è conclusa e la voce non ripete i volumi, si usano quelli della serie. Copia locale `cardinal-italia` (7 giorni, non sincronizzata); `refreshItalian()` all'avvio per la libreria, la scheda la aggiorna da sé. `totalOf` = scritto a mano, altrimenti volumi italiani, altrimenti AniList (`baseVolumes`). 
- **Copertine dei volumi (MangaDex)**: MangaDex non risponde a chiamate dirette dal browser di altri siti, quindi passano da due funzioni di Vercel in `api/` (CommonJS, `fetch` di Node): `api/mangadex.js` trova la serie con `links.al` uguale all'ID AniList (ricerca per titolo romaji/inglese) e restituisce un file di copertina per volume (preferenza it > ja > en); `api/mdcover.js` passa la miniatura 256 px con cache lunga. `api/mangadex.js` restituisce anche `variants` (tutte le copertine di ogni volume); `api/mdcover.js` accetta `s=512` per il visore. Nella scheda `drawCovers()` disegna la fila `#cv-shelf` (citazione di MangaDex lì) e `openCoverViewer(n, v)` il visore a tutto schermo con varianti, frecce ed Esc. Nell'app `mdFetch`/`mdLoad`/`mdCover`, copia locale `cardinal-mangadex` (7 giorni), il service worker tiene le miniature. Regole di MangaDex: citarli (riga sotto i volumi) e niente pubblicità o servizi a pagamento finché si usano. Con `npx serve` le funzioni non girano: per provarle serve un server che esegua `api/` (o `vercel dev`).
