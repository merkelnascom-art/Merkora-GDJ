# AGENTS.md — Mercora Apps (MerKora GDJ)

## Le projet
MerKora GDJ conçoit des sites, plateformes et applications pour ses clients.
Parcours : description du projet → questions adaptées → maquettes → devis →
facture et paiement → validation humaine → fabrication → vérification humaine
→ livraison. Les commentaires, messages d'interface, descriptions de PR et
réponses doivent être en français.

## Règles de travail
- Ne jamais pousser directement sur `main` : toujours une branche + une Pull Request.
- Une PR = une seule tâche, avec un résumé et une section « Tests effectués ».
- Lire le code existant et respecter son architecture avant toute modification.
- Petits changements, faciles à relire. Pas de refonte non demandée.
- Ne pas modifier le schéma Supabase ni les données existantes sans autorisation.
- Ne pas déployer en production ni fusionner dans `main` sans autorisation explicite.

## Sécurité
- Aucun secret dans GitHub. Utiliser des variables d'environnement.
- Ne jamais afficher ni journaliser les secrets.
- Valider toutes les entrées et authentifier chaque route sensible.
- Ne jamais contourner les contrôles d'accès client/admin.

## Paiements
- La validation d'un paiement et l'approbation d'un retrait restent exclusivement
  des actions humaines de l'administrateur.
- Une action IA/API ne peut ni marquer un paiement comme payé, ni approuver un retrait.
- L'IA peut préparer un devis et modifier uniquement les statuts explicitement autorisés.

## API Actions ChatGPT — état actuel
- Le service FastAPI de `main.py` est un service séparé de l'application Next.js.
- Il utilise actuellement SQLite isolé : il ne lit ni n'écrit dans les projets
  réels de MerKora/Supabase.
- Ne pas enregistrer de vraies données clients dans cette base de démonstration.
- Le raccordement à PostgreSQL/Supabase exige de confirmer le schéma et les règles
  d'accès existants ; ne jamais inventer les tables ni modifier la base sans accord.
- La clé `MERKORA_API_KEY` doit rester dans les variables secrètes de l'hébergeur.
- Le statut `paye`, la validation de paiement et les retraits ne sont pas modifiables
  par les Actions ChatGPT.

## Commandes
- Application web : `npm install`, `npm run dev`, `npm test`, `npm run typecheck`
- API Actions : `pip install -r requirements.txt`
- Lancer l'API : `uvicorn main:app --host 0.0.0.0 --port $PORT`
