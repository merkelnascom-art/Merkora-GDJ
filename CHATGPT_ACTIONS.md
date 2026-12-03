# API Actions ChatGPT — MerKora GDJ

## Ce que l'API expose

Le service FastAPI de `main.py` expose ces opérations authentifiées par l'en-tête
`X-API-Key` :

- `POST /projets` : créer un projet ;
- `GET /projets` : lister les projets, avec filtre facultatif `statut` et limite ;
- `GET /projets/{projet_id}` : consulter un projet ;
- `POST /projets/{projet_id}/devis` : enregistrer un montant et les détails d'un devis ;
- `PATCH /projets/{projet_id}/statut` : modifier un statut autorisé.

Les statuts que l'Action ChatGPT peut modifier sont `nouveau`, `devis_envoye`,
`en_fabrication`, `verification` et `livre`. Elle ne peut pas choisir `paye`.
La validation du paiement et l'approbation d'un retrait restent humaines.

## Déploiement du service API

Ce service est distinct du site Next.js hébergé sur Vercel. Il peut être hébergé
sur Render ou Railway depuis ce même dépôt, avec :

- commande d'installation : `pip install -r requirements.txt` ;
- commande de démarrage : `uvicorn main:app --host 0.0.0.0 --port $PORT` ;
- variables secrètes : `MERKORA_API_KEY` et `SERVER_URL` ;
- variable de stockage : `DB_PATH`.

Sur Render, si un disque persistant est monté sur `/var/data`, définir
`DB_PATH=/var/data/merkora.db`. Sans disque persistant, les données SQLite
peuvent être perdues lors d'un redéploiement ou redémarrage selon l'offre.

## Connexion à un GPT personnalisé

1. Ouvrir la configuration du GPT, puis **Actions**.
2. Importer le schéma depuis `https://VOTRE-SERVICE/openapi.json`.
3. Configurer l'authentification par clé API, en-tête personnalisé
   `X-API-Key), avec la valeur de `MERKORA_API_KEY`.
4. Tester d'abord la création d'un projet de démonstration, puis sa lecture.

Ne jamais placer la clé dans le dépôt, dans le schéma OpenAPI ou dans un message.

## Limite importante — synchronisation des données

À cette étape, l'API utilise sa propre base SQLite. Elle ne lit et ne modifie pas
les dossiers de projet de l'application MerKora, ni les données Supabase.
C'est volontaire : le schéma réel et les règles d'accès à la base principale
doivent être confirmés avant de brancher des opérations d'écriture.

Ne pas utiliser cette API SQLite pour enregistrer des projets clients réels
comme s'ils étaient déjà synchronisés avec l'application. Le raccordement
PostgreSQL/Supabase fera l'objet d'une étape distincte, après vérification
des tables, des permissions et des règles RLS existantes.
