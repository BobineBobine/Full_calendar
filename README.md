# Calendrier — Full Calendar sans Obsidian

Webapp légère (installable sur l'écran d'accueil Android) qui lit et modifie
directement les notes d'événements du plugin Obsidian **Full Calendar**
(et **Full Calendar Remastered**) stockées sur **OneDrive**.

- **Agenda à défilement infini**, vers le passé comme vers le futur, plus les vues **Jour / 3 jours / Semaine / Mois** (balayage gauche-droite pour changer de période).
- **Événements simultanés côte à côte** dans l'agenda (ceux qui se chevauchent, et ceux « toute la journée » entre eux).
- **Couleur par événement** et option **Provisoire** (grisé, hachuré, en italique) dans l'éditeur.
  Compatible avec le plugin Full Calendar : c'est écrit dans les propriétés de la note, `color: "#e5484d"` et
  `tags: [provisoire]` ; le plugin les ignore et les garde intactes (dans Obsidian, l'événement garde la couleur
  du calendrier). Un titre contenant « (prov) » compte aussi comme provisoire. Le tag `#provisoire` permet de
  retrouver ces événements dans Obsidian.
- **Vue Mois sans « +2 »** autant que possible : les jours chargés passent leurs titres sur une ligne (raccourcis).
- **Séparateurs de semaine** dans l'agenda, avec une mini-icône de calendrier (mois + semaine du mois en surbrillance) et un **+** à côté de chaque jour.
- **Dates d'ajout et de modification** des notes dans la fiche, et tri « Récemment ajoutés / modifiés » dans la recherche.
- **Réglages** : onglets affichés et onglet au démarrage, thème, taille du texte (appli et notes), week-ends, numéros de semaine, plage horaire, nombre de lignes en vue Mois, durée et calendrier par défaut, glisser-déposer (avec ou sans confirmation, ou désactivé).
- Glisser-déposer avec **confirmation** et bouton Annuler. Toucher un jour en vue Mois crée un événement.
- **Recherche** dans les titres et le contenu des notes, sans tenir compte des accents, avec mots surlignés.
  Les événements à venir sont listés avant les passés.
- **Fiche événement** : la note est mise en forme, et on peut **cocher les cases** directement depuis la fiche.
  Boutons Modifier, Dupliquer, Voir le jour, Ouvrir dans Obsidian et Supprimer.
- **Saisie rapide** : « Dîner Alex demain 20h », « Réunion lundi 14h-15h30 », « Anniv le 12 mars »…
  La date et l'heure sont reconnues et retirées du titre.
- **Créer / modifier / supprimer**, avec possibilité d'annuler une suppression.
  Glisser-déposer en vue Jour, 3 jours ou Semaine.
- **Afficher ou masquer chaque calendrier** (bouton réglages en haut à droite).
- Événements ponctuels, sur plusieurs jours (`endDate`) et récurrents (`daysOfWeek`, `startRecur`, `endRecur`, `skipDates`).
- Même format de fichier que le plugin : `2026-11-25 Titre.md` et `(Every W) Titre.md`.
  Le corps de la note et les propriétés inconnues sont conservés.
- Les calendriers, couleurs, premier jour de la semaine et vue par défaut sont importés depuis la config du plugin (`data.json`).
- Cache local : ouverture instantanée et lecture hors ligne. Seules les notes modifiées sont retéléchargées.
- **Assistant IA** (bouton ✦ en haut) : tu écris des consignes pour Claude, chacune devient une note dans
  `_IA/consignes/` du coffre (dossier réglable). Chaque soir, une tâche planifiée Claude les traite, met à jour leur
  statut (*En file*, *Question pour toi*, *Fait*) et écrit sa réponse sous un titre `## Claude` : elle s'affiche dans l'appli.
  Tu peux répondre à une question, retirer une consigne pas encore traitée, ou partir d'un événement
  (« Demander à l'IA » dans sa fiche : la note est jointe en lien). L'appli ne fait que créer des notes, jamais
  les modifier : pas de conflit possible avec la tâche du soir.
- Thème clair ou sombre automatique. Le bouton retour d'Android ferme les fenêtres.
- Aucun serveur. L'appli parle directement à OneDrive depuis ton navigateur.

## Onglet Notes (note du jour)

Les notes sont un **onglet comme Agenda, Jour ou Mois**, dans la même appli et la même barre du bas.
Mêmes boutons en haut (‹ › pour changer de jour, toucher le titre pour choisir une date, pastille du jour pour revenir
à aujourd'hui, assistant IA, synchro, menu), plus un bouton **Lecture / Modifier**.
- **Raccourci** : appui long sur l'icône → « Notes du jour » ouvre directement l'onglet Notes
  (glissé sur l'écran d'accueil, il donne une icône Notes séparée). L'ancienne adresse `/notes/` y mène aussi.
- **Réglages communs** : un seul écran (section *Notes du jour*), on y choisit aussi les onglets affichés
  et l'onglet au démarrage (ou « le dernier ouvert »). Les anciens réglages de l'appli Notes sont repris automatiquement.

- Ouvre **la note quotidienne d'Obsidian** (aujourd'hui par défaut), curseur à la fin, prête à écrire.
  Dossier, format du nom et modèle sont **repris des réglages d'Obsidian** (*Notes quotidiennes* ou *Periodic Notes*),
  dates en français (`YYYY-MM-DD dddd` → `2026-11-26 jeudi`).
- Si la note n'existe pas, elle est préparée à partir du modèle (`{{date}}`, `{{date:FORMAT}}`, `{{time}}`, `{{title}}`,
  `{{yesterday}}`, `{{tomorrow}}`, `{{date+1d}}`…) et **créée seulement quand tu écris**.
  Les modèles Templater (`<% … %>`) ne sont pas exécutés.
- **Enregistrement automatique** (1 s après la frappe). Le frontmatter est conservé tel quel et masqué.
  Les listes et cases à cocher se prolongent avec Entrée.
- **Hors ligne** : le texte reste sur le téléphone et part au retour du réseau.
- **Modifiée ailleurs en même temps** (Obsidian sur le PC) : si chacun a seulement ajouté à la fin, les deux ajouts sont
  gardés ; sinon l'appli demande laquelle garder (l'autre reste dans l'historique des versions de OneDrive).
  Si la note du jour a été créée ailleurs entre-temps, ton texte est ajouté à la fin.
- Jour précédent / suivant, choix d'une date en touchant le titre, mode **Lecture** (cases cochables).
- **Jours récents** (bouton à gauche du chemin de la note) : les jours écrits des 7, 14, 21 ou 31 derniers jours, ou **Tout**,
  groupés par semaine, avec les premières lignes et l'avancement des cases à cocher. Les lignes du modèle, le frontmatter,
  les puces et cases vides ne comptent pas : un jour où seul le modèle est rempli n'apparaît pas.
  Sur grand écran, le panneau reste ouvert à gauche de la note ; sur téléphone, il s'ouvre par-dessus (retour pour fermer).
  **Filtrer ces jours** (sans accents) ne garde que les jours qui contiennent le mot, avec la ligne trouvée surlignée.
- **Tout relire** : toutes les notes de la période à la suite, en lecture, avec la date en en-tête fixe
  (plus récente ou plus ancienne d'abord). Toucher une date ouvre ce jour. Les notes sont gardées sur le téléphone :
  seules celles qui ont changé sont retéléchargées, et la relecture marche hors ligne.
  **Tout** s'appuie sur l'index du coffre (le même que l'onglet Coffre) : la première fois, tout le coffre est lu,
  ensuite seules les notes modifiées. Le panneau affiche 60 jours à la fois (« Voir plus »), et « Tout relire »
  rend les notes par paquets au fil du défilement.
- **Assistant IA** : le même que pour l'agenda (`_IA/consignes/`, `source: notes` depuis cet onglet).
  Bouton trombone pour joindre la note du jour ; sélectionne un passage puis **« Envoyer à l'IA »**
  pour l'envoyer cité dans la consigne, avec la note en lien.

## Onglet Coffre (tout le coffre Obsidian)

Un « Obsidian en ligne » branché sur OneDrive, pensé pour l'ordinateur (s'adapte au téléphone).
- **Arborescence** du coffre à gauche (dossiers `.obsidian`, `.trash`… masqués), note à droite.
- **Lecture** (Markdown, propriétés, cases à cocher, tableaux, blocs de code, images `![[photo.png|200]]`,
  notes intégrées `![[note]]`) et **modification** (Ctrl+E), enregistrement automatique avec contrôle des conflits.
- **Liens `[[…]]` cliquables** : ouvrent la note, ou la créent si elle n'existe pas (comme Obsidian). Liens absents en plus pâle.
- **Rétroliens** sous chaque note, **recherche** dans les noms et le contenu de tout le coffre (sans accents).
- **Mise en forme en direct** pendant la frappe, comme l'aperçu en direct d'Obsidian (aussi dans l'onglet Notes) :
  titres, gras, italique, ==surligné==, `code`, citations, puces, **cases cochables**, liens, #tags, images.
  Le Markdown ne réapparaît que sur la ligne du curseur. Ctrl+B / Ctrl+I / Ctrl+Maj+H : gras, italique, surligné.
- **Images** : coller (Ctrl+V) ou glisser une image dans la note, ou bouton image (photo du téléphone).
  Elle est envoyée dans le dossier des pièces jointes réglé dans Obsidian (`.obsidian/app.json`)
  sous le nom `Pasted image AAAAMMJJHHmmss.png`, et `![[…]]` est inséré. Grosses photos : envoi par morceaux.
- **Clic droit** (appui long sur téléphone) sur une note, un dossier ou le vide : nouvelle note ou nouveau dossier
  à cet endroit, renommer, déplacer vers…, copier le lien `[[…]]`, ouvrir dans Obsidian, supprimer.
  **Glisser-déposer** une note ou un dossier pour le déplacer (à la souris).
- **Renommer** une note propose de **mettre à jour les liens** qui pointent vers elle, comme Obsidian.
- **Complétion des liens** : taper `[[` propose les notes du coffre (↑ ↓, Entrée), dans le Coffre **et dans l'onglet Notes**.
- **Tableaux** Markdown affichés comme de vrais tableaux, aussi pendant l'écriture (Coffre et Notes) : toucher le tableau
  montre le texte pour le modifier. Alignement des colonnes (`:--:`) et liens `[[note\|alias]]` dans les cellules gérés.
- **Liens vers une section** : après `[[Note#`, les titres de la note sont proposés (`[[#` : titres de la note ouverte).
  `[[Note#Titre]]` s'affiche « Note › Titre » et ouvre la note **à ce titre** (surligné un instant) ;
  `[[#Titre]]` fait défiler la note ouverte. Titres imbriqués `[[Note#Partie#Sous-partie]]` acceptés.
- **Citer une section** : `![[Note#Titre]]` affiche la section (du titre jusqu'au titre suivant de même niveau),
  `![[Note]]` la note entière, en lecture comme pendant l'écriture, dans le Coffre, la note du jour et « Tout relire ».
  Les liens de la note du jour et des fiches d'événements s'ouvrent dans le Coffre.
- **Créer** (Ctrl+N), **renommer** (en modifiant le titre), **supprimer** (corbeille OneDrive), ouvrir dans Obsidian.
- ‹ › en haut : note précédente / suivante (aussi Alt+← / Alt+→). Ctrl+O : chercher.
- La première ouverture lit tout le coffre ; ensuite seules les notes modifiées sont retéléchargées
  (API « delta » de OneDrive). Le texte est gardé dans le navigateur (IndexedDB) : recherche instantanée, lecture hors ligne.
- Pas (encore) de vue graphe ni de plugins. Renommer ou déplacer un dossier
  ne réécrit pas les liens écrits avec le chemin complet (`[[Dossier/Note]]`).

## Mise en place (une seule fois)

### 1. Héberger l'appli (GitHub Pages)

1. Sur GitHub : **Settings → Pages**.
2. *Source* : **Deploy from a branch**, branche `main` (ou la branche de travail), dossier `/ (root)`.
3. L'adresse s'affiche, par exemple `https://bobinebobine.github.io/Full_calendar/`.

> GitHub Pages gratuit exige un dépôt **public**. Le code ne contient aucune donnée
> personnelle : tes réglages et ton agenda restent dans ton navigateur et sur ton OneDrive.

### 2. Enregistrer l'application Microsoft (≈ 10 min)

1. Va sur <https://entra.microsoft.com> (ou portal.azure.com) avec ton compte Microsoft perso.
   - Si on te demande de créer un annuaire ou un compte Azure gratuit, accepte. C'est gratuit et sans carte pour cet usage.
2. **Applications → Inscriptions d'applications → Nouvelle inscription**.
   - Nom : `Calendrier`.
   - Types de comptes : **Comptes Microsoft personnels uniquement**.
   - URI de redirection : plateforme **Application monopage (SPA)**, valeur = l'adresse
     GitHub Pages **exacte**, avec le `/` final (ex. `https://bobinebobine.github.io/Full_calendar/`).
3. Valide, puis copie l'**ID d'application (client)**.
4. *(Facultatif)* **Autorisations d'API** : `Files.ReadWrite` et `offline_access` sont demandées
   automatiquement à la première connexion. Il n'y a rien à ajouter.

### 3. Configurer l'appli sur le téléphone

1. Ouvre l'adresse dans **Chrome**, puis menu ⋮ → **Ajouter à l'écran d'accueil**.
2. L'écran Réglages s'ouvre :
   1. Colle l'**ID d'application**.
   2. **Se connecter** et accepter l'accès OneDrive.
   3. **Chercher mes coffres**, ou saisir le chemin du coffre dans OneDrive (ex. `OBSIDIAN/Mon coffre`).
   4. **Importer la config Full Calendar** : les calendriers et couleurs du plugin sont repris.
   5. **Enregistrer**.

## Bon à savoir

- **Connexion** : Microsoft limite les sessions des applis web à 24 h. Ensuite, l'appli se
  reconnecte toute seule, en un aller-retour invisible si ton compte est resté connecté dans Chrome.
- **Synchro** : au lancement, au retour sur l'appli (après 1 min) et via le bouton ⟳.
- **Conflits** : si une note a été modifiée ailleurs entre-temps, l'enregistrement est refusé
  et l'appli resynchronise. Rien n'est écrasé.
- **Suppression** : la note part dans la corbeille OneDrive (récupérable).
- **Récurrents** : on les modifie depuis l'éditeur (toute la série). Le glisser-déposer n'est
  disponible que pour les événements ponctuels.
- Les règles `rrule` avancées n'affichent que la première occurrence.
- **Widget** : une webapp ne peut pas créer de widget Android. Le raccourci sur l'écran d'accueil
  ouvre directement la vue Liste de la semaine.

## Développement

Aucune étape de build. Pour lancer en local : `python3 -m http.server`.
Tests : `node tests/md.test.mjs && node tests/extra.test.mjs && node tests/daily.test.mjs && node tests/sections.test.mjs`.

- `js/md.js` : lecture et écriture du format Full Calendar.
- `js/graph.js` : accès OneDrive (Microsoft Graph).
- `js/auth.js` : connexion OAuth (PKCE).
- `js/nlp.js` : saisie rapide en français.
- `js/markdown.js` : rendu des notes et cases à cocher.
- `js/assist.js` : format des notes de consigne pour l'assistant IA.
- `js/vault.js` : onglet Coffre (arborescence, menu clic droit, lecture/édition, liens, rétroliens, recherche).
- `js/editor.js` : éditeur Markdown avec mise en forme en direct et complétion `[[`, basé sur CodeMirror 6
  (`vendor/codemirror.min.js`, licence MIT). Pour le reconstruire : dans un dossier temporaire,
  `npm i @codemirror/state @codemirror/view @codemirror/commands @codemirror/language @codemirror/lang-markdown @codemirror/autocomplete @lezer/markdown @lezer/highlight esbuild`,
  puis `npx esbuild <chemin>/tools/codemirror-entry.js --bundle --format=esm --minify --legal-comments=none --outfile=<chemin>/vendor/codemirror.min.js`.
- `js/notes.js` / `js/daily.js` : onglet Notes (note quotidienne) et format des notes quotidiennes d'Obsidian.
- `js/app.js` : interface (FullCalendar 6, fourni dans `vendor/`, licence MIT).
