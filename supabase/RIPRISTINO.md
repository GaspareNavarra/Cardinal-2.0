# Copie di sicurezza del database

Ogni notte GitHub Actions (`.github/workflows/copie.yml`) copia il database di Supabase (ruoli, struttura e dati, compresi gli account di `auth`) e le immagini dei profili (contenitore `profile`, nella cartella `copia/immagini/<id utente>/`). Il file è cifrato con la frase di `BACKUP_PASSPHRASE` e resta tra gli artifact dell'esecuzione per 30 giorni. Si può lanciare anche a mano: Actions, Copie di sicurezza, Run workflow.

## Da fare una volta sola

1. Supabase, Project Settings, Database, Connection string: scegli **Session pooler** (i server di GitHub non arrivano alla connessione diretta) e copia l'indirizzo con la password del database.
2. GitHub, Settings, Secrets and variables, Actions, New repository secret:
   - `SUPABASE_DB_URL`: l'indirizzo del punto 1;
   - `BACKUP_PASSPHRASE`: una frase lunga e casuale. **Salvala anche in un posto tuo** (gestore di password): senza, le copie non si aprono.
3. Lancia la copia a mano e controlla che finisca in verde con un file `cardinal-AAAA-MM-GG.tar.gz.gpg`.

GitHub ferma i flussi pianificati dopo 60 giorni senza commit: se il repository resta fermo a lungo, riattivalo da Actions.

## Ripristinare

Serve la [CLI di Supabase](https://supabase.com/docs/guides/cli) e `psql`.

```sh
# 1. scarica il file da Actions, Copie di sicurezza, l'esecuzione del giorno voluto, Artifacts
gpg -d cardinal-AAAA-MM-GG.tar.gz.gpg | tar xzf -     # chiede la frase

# 2. nel progetto di destinazione (meglio uno nuovo, vuoto: non si sovrascrive quello rotto)
psql --single-transaction --variable ON_ERROR_STOP=1 \
  --file copia/ruoli.sql --file copia/schema.sql \
  --command 'SET session_replication_role = replica' \
  --file copia/dati.sql \
  --dbname "INDIRIZZO_DEL_NUOVO_PROGETTO"
```

Poi, nel nuovo progetto: rifare la configurazione degli accessi (Google, email con Brevo, indirizzi di ritorno) e mettere il nuovo indirizzo e la nuova chiave pubblica in `config.js`.

**Immagini dei profili.** `dati.sql` rimette le righe del contenitore, non i file: vanno ricaricati con lo stesso percorso. Con la CLI collegata al nuovo progetto (`supabase link`):

```sh
supabase storage cp -r copia/immagini ss:///profile --experimental
```

I profili salvano l'indirizzo completo dell'immagine, che contiene il codice del progetto: in un progetto nuovo vanno corretti (`update public.user_settings` sostituendo il vecchio indirizzo con il nuovo nel campo del profilo), altrimenti le immagini restano quelle del vecchio progetto. Se il ripristino è nello stesso progetto non serve.

Per recuperare una sola libreria senza toccare il resto: ripristina in un progetto a parte e copia le righe di quell'utente (`select … from public.series where user_id = '…'`).
