# Point de continuation — politique de lancement hybride

Date : 29 novembre 2026

## Décision confirmée

Le propriétaire a validé un modèle hybride pour le lancement des projets MerKora GDJ, avec priorité à l'automatisation et intervention du personnel lorsque le parcours métier l'exige.

La décision détaillée est enregistrée dans :
- `docs/architecture/adr-hybrid-project-launch.md`

## Règle fonctionnelle

- Paiement confirmé : préparation automatique du lancement et création/traitement de l'événement durable.
- Projet explicitement automatisable : déclenchement automatique uniquement après validation de tous les prérequis.
- Projet nécessitant une intervention : passage en attente du personnel autorisé ; le personnel déclenche le lancement.
- Autorisation, consentement, validation administrative, sécurité ou prérequis absents : mise en attente avec motif ; aucun contournement.
- Le mode peut être proposé par le parcours métier et ajusté par un administrateur autorisé, avec traçabilité.

## Travail réalisé

- ADR ajouté sur la branche `feature/merkora-wallet-drt-integration`.
- Commit : `5cbbd4eed33731364bfe698b7efd2451841a5ce4`.
- Aucun code d'exécution, SQL, migration, donnée Supabase, déploiement, fusion ou configuration de dépense n'a été modifié.

## Limite actuelle

Le paiement/outbox reste un contrat SQL en brouillon non appliqué. Le consommateur d'outbox n'est pas encore raccordé au worker de Fabrique. Le worker existant exige ses propres approbations et un plan versionné. Le workflow de Fabrique peut engager un coût Vercel Sandbox ; il ne doit pas être déclenché sans approbation distincte du coût.

## Suite technique sûre

1. Auditer en lecture seule le worker et le workflow existants, sans exécuter le workflow.
2. Concevoir les tests comportementaux de la décision automatique / intervention du personnel / autorisation manquante / idempotence / reprise.
3. Implémenter la logique pure et les tests sur la branche de travail.
4. Préparer le contrat du dispatcher sans déployer, migrer ni déclencher de Sandbox payant.
5. Faire valider séparément toute activation en base réelle, tout déploiement, toute fusion ou toute dépense.
