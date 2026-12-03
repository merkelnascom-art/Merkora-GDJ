# AGENTS.md — MerKora GDJ

## Le projet
MerKora GDJ est une plateforme qui conçoit des sites, plateformes et applications pour des clients.
Parcours : description du projet → diagnostic adaptatif → définition de la solution → devis → facture et paiement → validation humaine → fabrication → vérification → livraison.

Le dépôt utilise Next.js, TypeScript, React et Supabase. Les commentaires, messages d'interface, descriptions de PR et réponses doivent être en français.

## Règles de travail
- Ne jamais pousser directement sur `main` : toujours une branche + une Pull Request.
- Une PR = une seule tâche, avec un résumé court et une section « Tests effectués ».
- Lire le code et les schémas existants avant de modifier quoi que ce soit.
- Petits changements, faciles à relire. Pas de refonte non demandée.
- Ne pas créer un second serveur ni une base SQLite pour remplacer les données MerKora existantes.
- Réutiliser les tables, services, composants et contrôles d'accès déjà présents.
- Ne pas modifier le schéma Supabase ni les données existantes sans demande explicite.
- Ne jamais déployer en production ni fusionner dans `main` sans autorisation explicite.

## Sécurité (obligatoire)
- Ne jamais écrire de clé API, mot de passe, token ou secret dans le code ou le dépôt.
- Utiliser des variables d'environnement côté serveur et documenter uniquement leurs noms dans `.env.example`.
- Ne jamais exposer une clé Supabase privilégiée ou une clé fournisseur au navigateur.
- Valider et nettoyer toutes les entrées utilisateur.
- Chaque route sensible doit vérifier l'authentification, le rôle et les permissions appropriées.
- Ne jamais retourner de secrets, données sensibles ou détails internes dans les réponses API.
- Protéger les endpoints contre les requêtes inter-origines et les abus (validation, limitation adaptée, réponses sans cache lorsque nécessaire).

## Paiements
- La validation d'un paiement et l'approbation d'un retrait restent des actions HUMAINES de l'administrateur.
- Une action IA/API ne peut ni marquer un paiement comme payé, ni approuver un retrait, ni contourner le contrôle humain.
- Toute modification liée au paiement doit être signalée clairement dans la PR.

## IA et intégrations externes
- Les clés OpenAI, Gemini et les clés d'intégration ChatGPT restent côté serveur.
- Ne jamais considérer la présence d'une variable d'environnement comme preuve qu'une clé est valide : seule une réponse réelle du fournisseur le confirme.
- Toute action externe doit être limitée aux opérations explicitement autorisées.
- Les actions de gestion de projet ne doivent pas déclencher de paiement, de débit de portefeuille, de dépense fournisseur ou de lancement automatique de la Fabrique sans autorisation distincte.

## Tests
- Lancer les tests existants avant de proposer la PR et indiquer le résultat.
- Ajouter un test pour chaque correction de bug ou nouvelle fonctionnalité quand c'est possible.
- Vérifier au minimum le typage et le build lorsque le changement les concerne.

## Commandes
- Installer : `npm install`
- Lancer en local : `npm run dev`
- Tests : `npm test`
- Vérification TypeScript : `npm run typecheck`
- Build : `npm run build`
