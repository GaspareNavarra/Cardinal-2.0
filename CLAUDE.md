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
| `sw.js` | Service worker cache-first; salva in runtime copertine AniList e Google Fonts |
| `manifest.webmanifest`, `icon.svg`, `icon-180/192/512.png` | PWA. I PNG sono resi da `icon.svg` con Chrome headless |

### ⚠️ Regola
**A ogni modifica dei file dell'app, incrementa `CACHE` in `sw.js`** (`cardinal-v1` → `v2`…).

### Avvio
- Locale: `npx serve@14.2.4 -l 5180 .` dalla cartella → http://localhost:5180
- iPhone (serve HTTPS): trascinare la cartella su app.netlify.com/drop, aprire il link in Safari, Condividi → Aggiungi a schermata Home.

## Dati
- Serie da **AniList GraphQL** (`https://graphql.anilist.co`, pubblico, niente chiave, ~30-90 richieste/min). Trame in inglese: c'è il link "Traduci in italiano" (Google Translate).
- AniList dà `volumes = null` per le serie in corso: l'utente imposta `totalOverride` a mano (vale anche per edizioni italiane con numero diverso).
- `localStorage` chiave **`cardinal-v1`**:
```js
{ series: { [anilistId]: { id, titleRomaji, titleEnglish, titleNative, format, status, apiVolumes,
    totalOverride, owned: [numeri ordinati], cover, thumb, color, description, genres, authors,
    year, endYear, url, addedAt, updatedAt } },
  settings: { accent, glass, blur, depth, scan, boot, titles: 'english'|'romaji', faceOut, spineArt } }
```
- Volumi mostrati = `max(totalOverride ?? apiVolumes, volume più alto posseduto)`.
- Export/import JSON in Sistema.

## Design
- Palette: fondo indaco `#0A0B1A`, testo ghiaccio `#E7E5F7`, accento regolabile (default viola `#9D8CFF`; preset Cardinal, Sistema, Allarme, Fosforo, Ambra, Ghiaccio + colore libero). `--on-accent` calcolato dalla luminanza.
- Font: **Chakra Petch** (interfaccia), **JetBrains Mono** solo per elementi da terminale (prompt, numeri dei volumi, contatori).
- **Elemento memorabile: lo scaffale.** Ogni serie è una fila di dorsi sulla mensola, colorati con `coverImage.color` di AniList, con un pezzo di copertina in cima. I volumi mancanti sono dorsi "fantasma" tratteggiati. Le mensole sono un `repeating-linear-gradient` sul contenitore `.shelves` (righe di altezza fissa `--bay + --plank + --gap-row`). Non sostituirlo con una griglia di card.
- **Riconoscibilità a colpo d'occhio** (richiesta dell'utente: capire la serie senza leggere):
  - *Copertina in vetrina* (`faceOut`): la copertina di AniList sta di fronte all'inizio di ogni fila, ruotata di 26° con `rotateY`; al passaggio si gira verso chi guarda.
  - *Dorsi illustrati* (`spineArt`): ogni dorso posseduto mostra la sua fetta della copertina (`sliceOf()` in `app.js`, posizioni in %), così la fila ricompone il disegno e i volumi mancanti sono buchi. Sui dorsi illustrati niente titolo scritto, solo il numero.
  - Selettore "Con copertine / Solo dorsi" sopra lo scaffale (accende o spegne entrambi): l'utente vuole che si possa scegliere, gli piace anche la vista solo dorsi. Regolazione separata in Sistema → Atmosfera.
- Vetro regolabile: `--glass-a` (opacità) e `--blur`. Lo sfondo (scaffali lontani + pavimento a griglia) regola `--depth`.
- Unica animazione d'atmosfera: sequenza d'avvio "system call" (una volta per sessione, disattivabile) seguita dai dorsi che salgono sugli scaffali. Rispettare `prefers-reduced-motion`.
- Evitare: etichette tutte maiuscole (tranne il logo), eyebrow, meta-stringhe con "·", frecce "→" nei pulsanti.

## Idee non ancora fatte
- Sincronizzazione tra dispositivi.
- Wishlist dei volumi da comprare / prezzi.
- Font in locale per l'offline completo.
