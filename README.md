# Studio Site

Agent IA qui crée un site internet à partir d'un questionnaire et propose **10 modèles uniques**, rédigés pour l'activité du client.

Le parcours client se gère depuis l'**espace agence** (`/agence`, protégé par mot de passe) :

1. **Nouveau client** : un dossier est créé avec un lien privé de questionnaire (`/questionnaire/…`) et un message prêt à copier.
2. **Questionnaire** : le client répond chez lui en 7 étapes (activité, site, offre, style, logo et photos, coordonnées, infos légales et domaine). Ses réponses sont enregistrées à chaque étape. Il ne voit jamais la génération.
3. **Génération privée** : l'agence lance les 10 modèles depuis le dossier.
4. **Sélection** : l'agence retient 2 à 5 modèles et écrit un message. Le client les découvre sur sa page privée (`/propositions/…`).
5. **Choix** : le client choisit un modèle et laisse un commentaire.
6. **Mise en service** : aperçu complet, téléchargement du .zip (mentions légales et logo déjà remplis), liste de contrôle, puis « Site en ligne ».
7. **Espace client** (`/espace/…`) : livré avec le site, il permet au client de modifier lui-même ses horaires, prix, annonces et photos (voir plus bas).

L'**Atelier libre** (`/agence/atelier`) est le bac à sable de l'agence : chaque **essai** est un vrai dossier (même parcours qu'un client : questionnaire ou brief, 10 propositions, sélection, page de choix, mise en ligne, espace client, appli Devis), marqué « Essai ». Différences avec un vrai client : rien ne part dans Google Drive ni dans Suivi clients, l'essai n'apparaît ni dans le tableau Clients ni dans les finances ou le pilotage, son dépôt s'appelle `site-essai-…`, le bouton **Utiliser ce domaine** branche un domaine de test (repris aux autres essais, zone OVHcloud réglée), et **Supprimer l'essai** efface aussi son dépôt GitHub et son projet Vercel. Un dossier de test créé comme un vrai client peut être rangé dans l'Atelier avec **Marquer comme essai**. Le client de démo (Café Lumière, déjà en ligne, espace prêt) y reste disponible. La page d'accueil (`/`) ne génère plus rien : elle oriente les visiteurs.

## Comment ça marche

1. Le questionnaire produit un **brief** (activité, offre, style, coordonnées).
2. Trois demandes partent **l'une après l'autre** vers l'API Claude, avec un format JSON imposé (sorties structurées). Chaque réponse est contrôlée et redemandée si elle est incomplète ; en cas d'échec persistant, la génération s'arrête et reprend à l'étape interrompue. Aucun texte générique ne remplace une réponse de l'IA :
   - choix et classement de 10 directions artistiques parmi 12, avec une accroche différente pour chacune ;
   - textes principaux (atouts, services, histoire, appel à l'action, référencement) ;
   - pages secondaires (FAQ, contact, produits pour une boutique).
3. Le **moteur de rendu** assemble chaque modèle selon la composition propre à son style (2 recettes par style : galeries, bandeaux photo, étapes, manifeste, bento…) à partir de blocs validés : polices, palettes, mises en page et visuels propres à chaque direction. Le rendu reste professionnel quel que soit le texte.
4. **Images** : les photos envoyées par le client (redimensionnées dans son navigateur, puis rangées dans le stockage privé de son dossier) passent en premier. Gemini complète jusqu'à 10 visuels en créant jusqu'à 8 images d'ambiance réalistes à partir de descriptions rédigées par Claude. Sans clé Gemini, des photos Unsplash (si configuré) ou des illustrations graphiques prennent le relais.
5. Le client choisit un modèle : le site complet (accueil, services, boutique, à propos, FAQ, contact, mentions légales) se prévisualise sur ordinateur, tablette et mobile, puis se télécharge en .zip prêt à héberger.

Sans clé API, l'application fonctionne en **mode démo** avec des textes génériques.

## Mettre en ligne (Vercel)

1. Créez un dépôt GitHub et envoyez-y ce dossier.
2. Sur [vercel.com](https://vercel.com), **Add New → Project**, importez le dépôt, gardez les réglages proposés (Next.js).
3. Dans **Settings → Environment Variables**, ajoutez au minimum `ANTHROPIC_API_KEY` et `AGENCY_PASSWORD`.
4. **Stockage des dossiers** : onglet **Storage** › **Create** › **Blob** › accès **Private** › reliez-le au projet. Vercel ajoute seul `BLOB_STORE_ID` (et `BLOB_READ_WRITE_TOKEN`). Redéployez.

Sans stockage, l'espace agence affiche la marche à suivre. En local (`npm run dev`) sans Vercel Blob, les dossiers sont rangés dans `.data/`.

## Variables d'environnement

| Variable | Rôle | Obligatoire |
|---|---|---|
| `ANTHROPIC_API_KEY` | Clé API créée sur platform.claude.com | Oui, pour l'IA |
| `AGENCY_PASSWORD` | Mot de passe de l’espace agence (sans lui, l’espace reste fermé en ligne) | Oui |
| `ANTHROPIC_WORKSPACE_ID` | Seulement si la clé Claude n'est rattachée à aucun workspace | Non |
| `AI_EFFORT` | Effort de Claude : `low`, `medium` (défaut) ou `high` | Non |
| `CLAUDE_MODEL` | Modèle utilisé (défaut : `claude-sonnet-5-5`) | Non |
| `GEMINI_API_KEY` | Clé Google AI Studio pour créer les images par IA | Non (conseillé) |
| `GEMINI_IMAGE_MODEL` | Modèle d'image (défaut : `gemini-nano-banana-2.1`) | Non |
| `IMAGES_PER_HOUR` | Images IA autorisées par visiteur et par heure (défaut : 80) | Non |
| `UNSPLASH_ACCESS_KEY` | Photos libres de droits, utilisées si Gemini n'est pas configuré | Non |
| `GENERATIONS_PER_HOUR` | Générations autorisées par visiteur et par heure (défaut : 20) | Non |
| `NEXT_PUBLIC_APP_NAME` | Nom affiché de l'outil (modifiable aussi dans Réglages) | Non |
| `BLOB_STORE_ID`, `BLOB_READ_WRITE_TOKEN` | Ajoutées par Vercel quand le stockage Blob est relié au projet | Oui, pour les dossiers clients |
| `GITHUB_PUBLISH_TOKEN` | Clé GitHub à grain fin, propriétaire : l'organisation des sites clients (Administration et Contents en écriture) | Pour la mise en ligne automatique |
| `GITHUB_PUBLISH_ORG` | Organisation GitHub des sites clients (défaut : `Station-Site`) | Non |
| `VERCEL_PUBLISH_TOKEN` | Clé Vercel limitée à l'équipe Pro | Pour la mise en ligne automatique |
| `VERCEL_TEAM_ID` | Identifiant de l'équipe Vercel, seulement si la clé en voit plusieurs | Non |
| `OVH_APPLICATION_KEY`, `OVH_APPLICATION_SECRET`, `OVH_CONSUMER_KEY` | Clé API OVHcloud (droits GET, POST, PUT, DELETE sur `/domain/zone/*`) : Studio Site règle lui-même la zone DNS du client | Non (sinon, saisie à la main) |
| `OVH_ENDPOINT` | Adresse de l'API OVHcloud (défaut : `https://eu.api.ovh.com/1.0`) | Non |
| `BREVO_API_KEY` | Clé API Brevo : envoi des accès, des liens de connexion et des notifications de l'espace client | Non (sinon, messages à copier) |
| `EMAIL_FROM` | Adresse d'expédition validée dans Brevo (ex. `contact@ton-domaine.fr`) | Avec Brevo |
| `EMAIL_FROM_NAME` | Nom affiché comme expéditeur (défaut : le nom du studio dans Réglages) | Non |
| `DRIVE_WEBHOOK_URL` | Adresse de l'application Web du script « Automatisation dossiers clients » (finit par `/exec`) | Pour Google Drive |
| `DRIVE_WEBHOOK_SECRET` | Clé affichée par **Clients › Connecter Studio Site** dans le tableau Suivi clients | Pour Google Drive |
| `JARVIS_CLE` | Clé de la porte de Jarvis (lecture et relances après accord), 32 caractères au moins, la même que dans Jarvis | Non (sinon la porte reste fermée) |

### Mise en ligne automatique

Dans le dossier d'un client, une fois son modèle choisi, le bouton **Mettre en ligne** crée le dépôt privé `site-identifiant` dans l'organisation GitHub, crée le projet Vercel relié, dépose le site (sans `LISEZ-MOI.txt`) et suit Vercel jusqu'à « Ready ». Le bouton **Ajouter dans Vercel** relie ensuite le domaine du client (avec et sans www) et affiche les valeurs DNS à saisir chez OVHcloud.

Avec la clé API OVHcloud, le bloc **Zone DNS chez OVHcloud** compare la zone du client aux valeurs que Vercel recommande pour ce projet (à l'ajout du domaine et à chaque **Vérifier**), affiche les changements, puis **Régler chez OVHcloud** les applique : entrée A du domaine seul, suppression de son AAAA, un seul CNAME sur `www` (les autres entrées de `www` sont retirées), TXT de vérification Vercel si besoin, puis publication de la zone. Les entrées MX, NS, SPF, DKIM, SRV et les autres sous-domaines ne sont jamais touchées.

Garde-fous : coupée tant qu'elle n'est pas activée dans **Réglages** ; mentions légales incomplètes (passages entre crochets) signalées en avertissement, sans bloquer la publication, et notées dans l'historique du dossier ; jamais d'écriture dans un dépôt qui n'a pas été créé pour ce dossier ; confirmation demandée si le dépôt a été modifié à la main sur GitHub depuis la dernière publication. Chaque étape est notée dans l'historique du dossier.

### Google Drive

Avec `DRIVE_WEBHOOK_URL` et `DRIVE_WEBHOOK_SECRET`, Studio Site range lui-même chaque dossier dans le Drive de l'agence, côté serveur et sans faire attendre personne : la ligne du tableau Suivi clients et la fiche brief (à la réception du questionnaire, puis à chaque génération si les réponses ont changé), les photos et le logo du client (`2-Photos et logo`), et le site en .zip (`3-Versions du site`) à chaque mise en ligne depuis le dossier, s'il a changé. Le bloc **Google Drive** du dossier montre ce qui est rangé, le lien du dossier, et renvoie ce qui manque après un échec. Rien ne part vers Drive depuis l'espace client. L'ancienne route publique `/api/drive` est fermée.

### Identité de marque

Dans le dossier d'un client, l'onglet **Identité** lance l'agent d'identité. Il suit le modèle d'un vrai dossier de marque (Viet Connect), en 12 éléments :

1. Le **graphiste** (Claude, avec le métier d'un spécialiste du logo de plus de 15 ans) dessine 4 esquisses : symbole, cadre, coupe du nom, 5 couleurs expliquées, polices, slogan. Il regarde ensuite leur image, les note, corrige celles qui ont un défaut et garde **les 3 meilleures**. Un champ libre permet de l'orienter (« tons chauds », « pas de rond »).
2. L'agence peut retoucher un logo (cadre, police, capitales, coupe du nom, couleurs, slogan), puis **envoie la sélection au client** : un lien `/identite/…`. Le client y demande une correction avec ses mots (le graphiste la fait aussitôt, 6 fois au plus) et **valide** le logo qui lui plaît.
3. Dès la validation, le dossier se fabrique tout seul (l'agence peut aussi le lancer elle-même). **Fabriquer les 12 éléments** produit une archive .zip d'une centaine de fichiers : logo principal, monogramme, versions large et haute (7 teintes, en SVG, PNG à fond transparent et PDF), motifs, palette (image, codes, nuancier .ase) et polices, charte graphique de 20 pages (PDF), 4 mises en situation, carte de visite prête pour l'imprimeur, fichiers d'origine, projet de contrat de cession des droits, modèles de devis et de facture.
4. **Utiliser ce logo et cette couleur pour le site** les range dans le brief : la prochaine génération des modèles les reprend.

Sans `ANTHROPIC_API_KEY`, l'agent montre 3 exemples tout faits, pour essayer le parcours. Les PDF et les images sortent du navigateur sans écran de l'agent d'inspiration, toutes sorties vers Internet coupées. Les polices (9 familles libres, licence SIL OFL) sont fournies avec l'application. Le contrat est un projet : le logo étant créé avec l'aide d'une IA, il est à faire relire par un juriste avant signature.

### Espace client

Chaque site livré a son espace, ouvert depuis le dossier du client (bloc **Espace client**) :

- **Ce que le client modifie** : horaires, fermetures exceptionnelles (bandeau affiché 3 semaines avant), coordonnées, services ou carte (prix, offre datée, indisponible), boutique (rupture de stock, offre datée), annonces et fêtes (Noël, Halloween, Pâques… allumées et éteintes toutes seules, chaque année), réponses de la FAQ liées aux horaires, photos. L'aperçu se met à jour pendant la saisie, page par page, à la date de son choix.
- **Toujours cohérent avec son modèle** : le client ne change que des valeurs ; le site est reconstruit par le moteur avec les blocs du modèle choisi, puis publié par la mise en ligne automatique. Les contenus datés (offres, bandeaux) basculent seuls grâce au petit script du site, sans republier.
- **Accès** : lien personnel à usage unique (7 jours) dans le message de livraison ; le client clique « Ouvrir mon espace » et son appareil reste reconnu (cookie HttpOnly, Secure, SameSite=Strict, limité à `/api/espace/<dossier>`). Lien de 15 minutes pour un autre appareil, ou par e-mail si Brevo est branché. Seule l'empreinte des liens est enregistrée ; chaque appareil se retire séparément ; **Couper l'accès du client** déconnecte tout.
- **Qui fait les mises à jour** : le client choisit « Je m'en occupe », « À deux » ou « Mon prestataire s'en occupe », avec, s'il le veut, la validation de chaque publication de l'agence. L'agence ouvre l'espace en **vue agence**.
- **Garde-fous** : contrôles refaits côté serveur, photos vérifiées sur leur contenu réel (JPEG, PNG, WebP), fusion avec les changements faits entre-temps, historique des versions avec retour en arrière, 20 publications par jour au plus. Si la mise en ligne automatique est coupée ou que le dépôt GitHub a été modifié à la main, les changements restent enregistrés et partent avec « Publier une nouvelle version ».
- **Demandes** : page en plus, nouveau style… le client écrit, l'agence répond par un devis (ou « inclus dans l'entretien »), le client l'accepte dans son espace (accord daté).

Un site qui a un espace client se modifie depuis Studio Site (dossier ou vue agence), plus à la main dans GitHub : une modification faite directement dans le dépôt serait remplacée à la publication suivante.

### Porte de Jarvis (lecture, puis relances après accord)

Jarvis, l'assistant personnel de l'agence, lit l'état de Studio Site par `GET /api/jarvis` avec l'en-tête `Authorization: Bearer <JARVIS_CLE>` : les dossiers clients (étape, ce qui est attendu et de qui, prochaine action, demandes des espaces clients), l'onglet Contrôle (état de chaque site, problèmes, journal) et les finances du mois. Il prévient l'agence sur son téléphone (questionnaire reçu, modèle choisi, site en panne…) et répond à la voix.

Garde-fous : porte fermée tant que `JARVIS_CLE` (32 caractères au moins) n'est pas réglée dans Vercel ; lecture seule (toute autre méthode est refusée) ; jamais de coordonnées de client, de lien privé (questionnaire, propositions, espace client), de photo ni de clé dans la réponse ; essais et client de démo comptés à part ; au-delà de 10 essais ratés en une heure, l'adresse n'est plus écoutée. La clé ne donne accès qu'aux routes de Jarvis, jamais à l'espace agence. Les dossiers y sont désignés par une référence tirée de la clé, jamais par leur identifiant (qui sert de lien privé). Pour la changer : nouvelle valeur dans Vercel et dans Jarvis (`bash regler_studio.sh relier`), puis redéployer.

**Relances (porte 1.1).** `POST /api/jarvis/relance` avec `{ ref, type, envoyer }` : `type` = `questionnaire` (questionnaire pas terminé), `choix` (propositions en attente du choix) ou `facture` (règlement en retard). Avec `envoyer: false`, Studio Site renvoie seulement l'aperçu (destinataire masqué, lien privé remplacé par « [lien privé du client] ») : Jarvis le lit à l'agence et n'envoie qu'après son oui. L'e-mail part par Brevo, au nom du studio, réponse vers l'e-mail de l'agence (Réglages). Garde-fous : seulement si l'étape du dossier s'y prête et si le client a une adresse e-mail ; une relance du même genre tous les deux jours au plus ; 20 envois par heure au plus. Chaque envoi est noté dans le dossier (« Dernière relance envoyée par Jarvis »).

### Agent d'inspiration

Quand un client envoie son questionnaire (ou quand l'agence remplit le brief), un agent part tout seul, côté serveur :

1. **Trouver les sites** : le site actuel du client (s'il a déjà un domaine), les sites qu'il a cités dans « Des sites ou marques que vous aimez », les meilleures fiches de la bibliothèque pour le même métier, et 5 nouveaux sites remarquables du métier trouvés par Claude avec la recherche web (outil `web_search`, à autoriser dans la console Claude : Settings › Capabilities ; sinon propositions de mémoire, signalées dans le dossier). Annuaires, réseaux sociaux et plateformes sont écartés.
2. **Visiter** chaque site avec un Chromium sans écran (`@sparticuz/chromium` + `playwright-core`) : haut de page et page entière sur ordinateur, page d'accueil sur téléphone, 2 pages intérieures (carte, prestations, réservation…), relevé du menu, des titres, des boutons, des couleurs, des polices et des indices de fonctionnalités. robots.txt est respecté, les bannières de cookies sont refusées, aucun formulaire n'est rempli, seules les adresses publiques sont ouvertes (chaque requête passe par un gardien : réseau privé, métadonnées cloud, ports inhabituels et WebSocket bloqués). Un navigateur neuf par site.
3. **Analyser** les captures avec Claude (vision) : style, palette, typographies, mise en page, fonctionnalités (liste fermée), idées réutilisables, défauts, style Studio Site le plus proche, note d'intérêt.
4. **Rédiger des pistes** pour ce client : styles conseillés, fonctionnalités utiles (« Déjà prévu » ou « À proposer »), idées de sections, ton, erreurs à éviter, identité de son site actuel à garder.

Les pistes s'ajoutent aux consignes de la génération des 10 modèles (bloc `<inspiration>`, après le brief), avec la règle : des idées, jamais de copie, et le brief reste la seule source des faits. Les fiches et captures (privées, `inspiration/` dans le stockage) forment la bibliothèque de la page **Inspiration** ; une fiche de moins d'un an est reprise sans nouvelle visite pour le client suivant du même métier.

Le travail se fait par passages de moins de 5 minutes (`maxDuration` 300) : l'agent se relance lui-même par un appel signé (jeton « agent » de 10 minutes, tiré de `AGENCY_PASSWORD`), et la surveillance (`/api/cron/pilotage`, toutes les 5 minutes) reprend un dossier resté en plan. Réglages › **Agent d'inspiration** coupe le départ automatique ; le bouton du dossier marche toujours.

Quand la bibliothèque compte au moins 10 sites récents et bien notés pour le métier du client, l'agent y choisit 6 sites (Claude les classe selon le brief : spécialité, ambiance, type de site, originalité, variété des styles, et les moins servis aux autres clients) et ne cherche que 2 nouveaux sites sur le web. Chaque fiche garde la liste des dossiers auxquels elle a servi (`utilisePar`).

### Collecte en amont

Page **Inspiration** › **Actualiser la bibliothèque** : l'agence choisit des métiers et un nombre de nouveaux sites par métier (3, 5 ou 10). Pour chaque métier, une recherche web sous un angle qui change à chaque collecte (spécialité tirée de `SPECIALITES`, zone ou source tirée de `ANGLES_COLLECTE` : France, galeries de design, Belgique/Suisse/Québec, Europe, petites adresses, monde, sites primés), puis visite et analyse de chaque site comme pour un dossier. L'analyse relève aussi la spécialité, une note d'originalité (authentique ou thème générique) et les « trouvailles » (fonctionnalités hors de la liste fermée). L'onglet **Fonctionnalités** de la page les recense.

Le travail est découpé en unités (une recherche, un site) que 3 ouvriers se partagent (`src/server/collecte.js`), chacun dans sa propre fonction de 5 minutes, relancé par un appel signé (jeton « collecte »). L'état est dans `inspiration/collecte.json` (collecte en cours, historique, rang de chaque métier). Des sites de réserve compensent les sites écartés ; un métier encore en dessous de l'objectif a droit à une recherche de complément sous un autre angle. La surveillance relance une collecte sans nouvelles depuis 7 minutes et arrête une collecte de plus de 24 h.

Chaque génération complète fait 3 appels à l'API Claude, plus 0 à 8 images Gemini selon le nombre de photos fournies. L'agent d'inspiration ajoute, par questionnaire, une recherche web (8 recherches au plus), une analyse par nouveau site visité (7 au plus) et une synthèse. Les coûts dépendent des modèles choisis : consultez les grilles tarifaires (platform.claude.com, ai.google.dev/pricing) et fixez une limite de dépenses dans chaque console.

Google fait évoluer ses modèles d'image : si la génération renvoie « modèle introuvable », mettez à jour `GEMINI_IMAGE_MODEL` d'après la liste de ai.google.dev/gemini-api/docs/image-generation.

## Développement local

```bash
npm install
cp .env.example .env.local   # puis renseignez la clé
npm run dev                  # http://localhost:3000 et http://localhost:3000/agence
npm run build:demo           # construit dist/studio-site-demo.html (démo autonome)
```

Agent d'inspiration en local : `npx playwright install chromium` une fois (ou `CHROMIUM_PATH` vers un Chromium installé). `INSPIRATION_CHROMIUM_SERVERLESS=1` utilise le Chromium compressé, comme sur Vercel.

## Organisation du code

```
app/                      Pages Next.js et routes API
  page.js                 Accueil (oriente vers les liens privés et l'espace agence)
  agence/page.js          Tableau de bord des clients (mot de passe)
  agence/clients/[id]     Dossier d'un client, de l'envoi du questionnaire à la mise en ligne
  agence/atelier          Atelier libre : essais (dossiers de test) et client de démo
  agence/reglages         Nom affiché, prénom, contact, hébergeur des mentions légales
  agence/inspiration      Bibliothèque d'inspiration : sites visités par l'agent, captures, fiches
  questionnaire/[id]      Questionnaire du client (lien privé)
  propositions/[id]       Sélection de modèles et choix du client (lien privé)
  espace/[id]             Espace client : modifications du site en ligne (lien personnel, puis appareil reconnu)
  api/agence/…            Dossiers, images, réglages, mise en ligne et espace client (réservé à l'agence)
  api/espace/[id]         Espace client : lecture, publication, demandes, appareils ; …/images pour les photos
  api/q/[id], api/p/[id]  Questionnaire et propositions (lien privé du client)
  api/files/[id]/[img]    Photos, logo et images IA d'un dossier
  api/generate            Appel à l'API Claude (la clé reste côté serveur)
  api/images              Recherche de photos Unsplash (facultatif)
  api/images/generate     Création d'une image avec Gemini (la clé reste côté serveur)
  api/status, api/agence-login
src/engine/               Le cœur, sans dépendance au framework
  questions.js            Questionnaire, secteurs, exemples
  archetypes.js           Les 12 directions artistiques (polices, palettes, variantes, CSS)
  compositions.js         Composition propre à chaque style : enchaînement des sections, héros, séparateurs, motifs, traitement des photos
  render.js               Assemblage des pages HTML
  css.js                  Feuille de style commune des sites générés
  art.js                  Visuels graphiques quand il n'y a pas de photo
  content.js              Textes de démo, nettoyage des réponses de l'IA, classement
  prompts.js              Consignes envoyées à l'IA
  zip.js                  Export .zip
src/ai/generate.js        Orchestration des 3 appels
src/ai/images.js          Photos du client (redimensionnement) et images Gemini
  records.js              Étapes d'un dossier, images et brief prêts pour le rendu
src/server/store.js       Stockage (Vercel Blob privé, lecture cohérente, écriture conditionnelle ; .data/ en local)
src/server/publish.js     Mise en ligne automatique (GitHub + Vercel)
src/server/espace.js      Espace client : liens, appareils, versions, publication
src/server/mail.js        E-mails par Brevo (facultatif)
src/server/jarvis.js      Porte de Jarvis : accès par clé, état des dossiers, Contrôle et finances ; relances aux clients (1.1)
src/server/drive.js       Rangement dans Google Drive : fiche brief, photos, .zip des versions (facultatif)
src/server/inspiration.js Agent d'inspiration : recherche, visites, analyses, pistes, bibliothèque, relances
src/server/navigateur.js  Navigateur sans écran : gardien d'adresses, robots.txt, bannières, captures, relevé
src/server/collecte.js    Collecte en amont : unités de travail, ouvriers en parallèle, réserves, compléments, relances
src/engine/inspiration.js Fonctionnalités repérées, adresses, pistes ajoutées aux consignes, spécialités et angles de collecte
src/engine/espace.js      Ce que le client peut modifier, contrôles, fusion, fêtes et annonces datées
src/server/http.js        Accès agence, erreurs, nettoyage des réponses
src/ui/                   Interface (questionnaire, galerie, aperçu)
src/ui/agency/            Tableau de bord, dossier client, réglages
src/ui/client/            Pages ouvertes par le client
src/artifact/entry.jsx    Version démo publiée sur claude.ai
```

### Ajouter une direction artistique

Ajoutez un objet dans `src/engine/archetypes.js` (polices Google Fonts, 2 palettes, variantes de mise en page, CSS spécifique, ambiances et secteurs associés). Elle est automatiquement proposée à l'IA et au classement.

## Limites de cette version (V1)

- Les formulaires ouvrent la messagerie du visiteur ; pas encore d'envoi direct (service de formulaires à brancher).
- Boutique : panier et commande par e-mail ; pas de paiement en ligne (Stripe à brancher en V2).
- La limite de générations est en mémoire : suffisante pour un test, à remplacer par une base (ex. Vercel KV) en production.
- Les mentions légales sont remplies avec les infos du questionnaire ; ce qui manque reste entre crochets.
- Sans Brevo, l'application n'envoie ni e-mail ni SMS : elle prépare les messages, que l'agence envoie elle-même. Avec Brevo, elle envoie les accès de l'espace client et ses notifications.
- L'espace client s'ouvre sur l'adresse de Studio Site, pas sur le domaine du client.
- Les images IA sont des illustrations d'ambiance : elles ne doivent pas présenter de faux produits, lieux ou personnes comme réels.
