// Novità di Cardinal, dalla più recente. Il pannello all'apertura mostra le versioni che l'utente non ha ancora visto;
// la pagina Sistema › Novità le mostra tutte. A ogni rilascio con cambiamenti che si vedono: CACHE di sw.js aumentata
// e una voce nuova. Regola dell'utente: UN BLOCCO PER GIORNO. Se il blocco in cima ha la data di oggi, la voce va
// aggiunta lì (in cima ai suoi punti), senza versione nuova: chi l'aveva già visto lo rivede, con tutti i punti.
// Testi brevi, rivolti a chi usa l'app: cosa può fare ora, non come è fatto.
export const NEWS = [
  {
    v: '1.7', date: '2026-12-14',
    items: [
      ['Storico', "Nella scheda di ogni serie, sotto i tuoi volumi, c'è lo storico: quando hai aggiunto, letto o tolto ogni volume, giorno per giorno. Parte da oggi; quello che avevi già è riassunto in fondo."],
      ['Profilo', "Il tuo livello ora sta sotto il nome, con i punti che mancano al prossimo: toccandolo arrivi agli obiettivi. Subito sotto trovi i riepiloghi e i tre traguardi più vicini."],
      ['Riepiloghi', "Il primo lunedì di dicembre arriva il riepilogo del tuo anno, e da luglio anche quello d'estate dei primi sei mesi: volumi entrati e letti mese per mese, la tua serie, i tuoi gusti, i giorni di fila, i traguardi e che lettore sei stato. In fondo c'è la tua card da condividere nelle storie. Nel profilo trovi gli ultimi tre, e tutti gli altri cercando per periodo."],
      ['Più dispositivi', "Se segni volumi della stessa serie su due dispositivi, per esempio sul telefono senza rete e intanto sul computer, quando si salvano online restano tutti: prima vinceva solo l'ultima modifica e gli altri si perdevano. Vale anche per i volumi letti."],
    ],
  },
  {
    v: '1.6', date: '2026-12-12',
    items: [
      ['Sul telefono', "La pagina non si ingrandisce più per sbaglio con due dita o col doppio tocco, tenendo premuto non si seleziona più il testo, e girando il telefono in orizzontale Cardinal chiede di rimetterlo in verticale. Su iPhone, tenendo premuto il logo la scritta ora si riempie tutta."],
      ['Modalità +18', "Entrando, lo schermo lampeggia di rosso tre volte e al centro compare il cartello del divieto con +18, che poi si rimpicciolisce e resta in alto, al posto del vecchio gettone: toccandolo si esce."],
      ['Pagina di benvenuto', "La pagina per chi scopre Cardinal ora riempie tutto lo schermo, dal telefono al monitor grande, e ha uno scaffale vero da provare: si segnano i volumi, si passa ai letti, scattano oro e platino e si può provare il colore di sistema."],
    ],
  },
  {
    v: '1.5', date: '2026-12-11',
    items: [
      ['Libreria', "Tenendo premuta una serie (o col tasto destro del mouse) la fila si stacca dallo scaffale e mostra i volumi, la medaglia, quelli che mancano e il prossimo da leggere, che puoi segnare letto al volo. Sul computer i dorsi sotto il mouse si alzano."],
      ['Scheda della serie', "Tieni premuto un volume e scorri per segnarne tanti in un colpo, posseduti o letti (col mouse basta trascinare). Quando una serie diventa d'oro o di platino esplodono i coriandoli, la medaglia gira se la tocchi e sul computer la copertina si inclina come una carta olografica."],
      ['Cerca', "Sorprendimi pesca una serie a caso dai generi che hai di più, con le copertine che girano come in una slot machine."],
      ['Liste', "Le voci di una lista si riordinano trascinando la maniglia, o con le frecce su e giù."],
      ['Piccoli tocchi', "Il numero di serie e volumi in alto scorre quando cambia, un tocco sul logo lo fa disturbare come un segnale e, sul computer, il tasto / apre la console di Cardinal (scrivi aiuto per i comandi)."],
      ['Pannelli più comodi', "Con un pannello aperto, come le novità o gli sfondi, la pagina sotto resta ferma, e un tocco fuori dal pannello lo chiude. Aprendo una serie, la copertina arriva al suo posto anche se scorri subito la pagina."],
      ['Sistema in ordine', "Le impostazioni sono divise in Personalizza, Dati, Account e Cardinal, e le schede si dispongono in colonne quante ne stanno sullo schermo. L'account (accesso, Google, uscita ed eliminazione) ora sta qui: il profilo parla solo di te come lettore. Il tasto Salva ora non c'è più, perché la libreria si salva online da sola."],
      ['Profilo rinnovato', "In alto chi sei, poi le statistiche con i grafici (lettura, serie, crescita della libreria), poi gli obiettivi. Le statistiche si toccano: ogni dato apre l'elenco delle sue serie, e il grafico della crescita dice quante serie avevi mese per mese. Gli obiettivi sono diventati 82, divisi in percorsi a livelli, dai più facili ai leggendari che richiedono anni: ognuno vale punti che fanno salire il tuo livello da lettore, alcuni sono segreti, e toccandone uno vedi i livelli e su quali serie lavorare per il prossimo, e puoi condividerlo come immagine. Nelle statistiche c'è «Il tuo anno»: il riepilogo dell'anno in schede da sfogliare e da condividere. L'immagine del profilo si apre a tutto schermo con un tocco e, quando la cambi, scegli tu quale parte mostrare spostandola e ingrandendola. Per modificarlo tocchi Modifica profilo e scrivi direttamente nell'intestazione, con le icone per cambiare l'immagine e lo sfondo: sei sfondi pronti nel colore di sistema o una tua foto, ritagliata come preferisci. Si può cambiare anche una cosa sola, e il nome non va più a capo lettera per lettera."],
    ],
  },
  {
    v: '1.4', date: '2026-12-10',
    items: [
      ['Da comprare', "Nelle Liste c'è «Da comprare»: i volumi che si vogliono prendere, con il prezzo e il totale da spendere. Toccando un volume preso, entra in libreria ed esce dalla lista."],
      ['Statistiche nel profilo', 'Quanto della libreria è stato letto, le serie quasi complete, i generi e gli autori più presenti, le serie aggiunte mese per mese.'],
      ['Cambio pagina più calmo', "Passando da una sezione all'altra, prima sparisce con calma la pagina di prima e poi entra la nuova. Nelle novità titolo e pulsante restano sempre a portata di mano."],
      ['Movimenti più morbidi', "All'apertura, nei pannelli e quando i contenuti cambiano, tutto entra ed esce con una dissolvenza lenta e leggera invece di comparire di colpo. Anche le copertine compaiono sfumando, appena sono pronte."],
      ['Libreria più comoda su telefono', "L'ordine della libreria si sceglie da un'icona accanto al filtro: più spazio per gli scaffali."],
      ['Novità e aggiornamenti', "Quando esce una versione nuova Cardinal lo segnala e si aggiorna con un tocco, senza reinstallare l'app. Subito dopo mostra cosa è cambiato."],
      ['Modalità +18', 'Tenendo premuto il logo si apre una libreria separata per i manga per adulti, che si può anche unire a quella normale.'],
      ['Grafica più efficiente', "L'app disegna solo quello che serve: pagine più rapide e scorrimento più fluido, anche con librerie grandi."],
      ['Fotocamera più precisa', 'Il codice a barre si legge prima e la serie giusta viene riconosciuta più spesso.'],
      ['Più ordine dietro le quinte', "L'app è stata riorganizzata in parti più piccole e separate: non cambia nulla, ma le prossime novità arriveranno prima e con meno errori."],
    ],
  },
  {
    v: '1.3', date: '2026-12-09',
    items: [
      ['Volumi con la fotocamera', 'Basta inquadrare il codice a barre sul retro del volume: Cardinal trova la serie e lo segna.'],
      ['Liste', 'Volumi mancanti e liste con un nome, da condividere con un link in sola lettura.'],
      ['Cerca', 'Suggerimenti e generi quando la ricerca è vuota.'],
      ['iPhone', 'Testata e menu sistemati, niente rimbalzo della pagina.'],
    ],
  },
  {
    v: '1.2', date: '2026-12-04',
    items: [
      ['Benvenuto', 'Una pagina che racconta Cardinal a chi non ha ancora un account.'],
      ['Privacy e condizioni', "Le regole dell'app in chiaro, e la possibilità di eliminare l'account."],
      ['Anteprima dei link', 'I link a Cardinal mostrano immagine e descrizione nelle chat.'],
    ],
  },
  {
    v: '1.1', date: '2026-12-03',
    items: [
      ['Accesso con Google', 'E password dimenticata, con le mail in italiano.'],
      ['Edizione italiana', "Numero dei volumi dell'edizione italiana e copertine dei singoli volumi."],
      ['Più fluida', 'Animazioni tra le pagine, schermi grandi e posizione ritrovata tornando indietro.'],
    ],
  },
  {
    v: '1.0', date: '2026-12-01',
    items: [
      ['Cardinal', 'I manga sugli scaffali, volume per volume, salvati per account.'],
      ['Profilo', 'Medaglie per le serie complete e obiettivi da sbloccare.'],
    ],
  },
];
