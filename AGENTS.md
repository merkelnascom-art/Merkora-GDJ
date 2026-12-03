# AGENTS.md — MerKora GDJ

## Le projet
MerKora GDJ conçoit des sites, plateformes et applications pour ses clients.
Le parcours inclut diagnostic IA, conception, devis, facture, paiement avec
validation humaine, fabrication, vérification humaine et livraison.
Le propriétaire travaille en français : code commenté, interface, PR et
documentation doivent rester en français lorsque c'est pertinent.

## Règles de travail
- Ne jamais pousser directement sur `main` : branche + Pull Request.
- Une PR = une tâche, avec résumé et section « Tests effectués ».
- Lire le code existant et respecter son architecture avant toute modification.
- Pas de refonte, déploiement production, dépense ou modification DB non autorisée.
- Préserver les données et les règles de quotas/abonnements existantes.

## Sécurité
- Aucun secret dans GitHub. Utiliser les variables d'environnement.
- Ne jamais afficher ou journaliser les secrets.
- Valider les entrées et authentifier chaque route sensible.
- Ne jamais contourner les contrôles d'accès client/admin.

## Paiements
- La validation d'un paiement et l'approbation d'un retrait restent des actions
  exclusivement humaines de l'administrateur.
- L'IA peut préparer un devis et faire évoluer les statuts autorisés, mais ne
  peut ni confirmer un paiement ni approuver un retrait.

## Architecture
- Application principale : Next.js / TypeScript / Supabase.
- API d'Actions ChatGPT fournie ici : service FastAPI indépendant, stockage
  SQLite de démonstration uniquement. Ne pas la présenter comme connectée aux
  données de production MerKora tant que l'adaptateur PostgreSQL/Supabase
  n'a pas été implémenté et testé.
- Le stockage SQLite sur disque éphémère d'un hébergement gratuit n'est pas
  persistant. Ne pas y enregistrer de données clients réelles.

## Commandes
- Installer l'application web : `npm install`
- Lancer l'application web : `npm run dev`
- Vérifier les types : `npm run typecheck`
- Tests web : `npm test`
- Installer l'API Actions : `pip install -r requirements.txt`
- Lancer l'API Actions : `uvicorn main:app --host 0.0.0.0 --port 8000`
