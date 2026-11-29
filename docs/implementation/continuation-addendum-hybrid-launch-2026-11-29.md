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

## Travail réalisé sur la branche `feature/merkora-wallet-drt-integration`

- ADR ajouté : `docs/architecture/adr-hybrid-project-launch.md`.
- Fonction pure de décision ajoutée : `src/lib/merkora-core/project-launch-policy.ts`.
- Tests unitaires ajoutés : `src/lib/merkora-core/project-launch-policy.test.ts`.
- Commits : ADR `5cbbd4eed33731364bfe698b7efd2451841a5ce4`, addendum initial `894d7a59315f0dbcac14f6e5638886219b52b28e`, tests `9afa58ff13d2377f99b875d08a23deb3ca05ba2d`, implémentation `f3d34bfc32ef9f903db0b7d3d2ac78f242b6b429`.
- Limite de vérification : aucun environnement de test local n'est disponible et aucune exécution GitHub Actions n'a été retournée pour ces commits. Le test rouge TDD n'a donc pas pu être observé ; les tests et le typecheck restent à exécuter. Ne pas annoncer ce lot comme validé CI.

## Limites actuelles

Le paiement/outbox reste un contrat SQL en brouillon non appliqué. Le consommateur d'outbox n'est pas encore raccordé au worker de Fabrique. Le worker existant exige ses propres approbations et un plan versionné. Le workflow de Fabrique peut engager un coût Vercel Sandbox ; il ne doit pas être déclenché sans approbation distincte du coût.

## Suite technique sûre

1. Auditer en lecture seule le worker et le workflow existants, sans exécuter le workflow.
2. Vérifier localement ou via CI la fonction pure et ses tests.
3. Concevoir les tests comportementaux du dispatch : mode automatique, mode personnel, autorisation absente, doublon d'événement, échec récupérable et reprise.
4. Implémenter le claim idempotent de l'outbox et le contrat d'appel du worker après audit de ses véritables interfaces.
5. Préparer le raccordement sans déployer, migrer ni déclencher de Sandbox payant.
6. Faire valider séparément toute activation en base réelle, tout déploiement, toute fusion ou toute dépense.
