# Plan de test — paiement GDJ et lancement hybride de la Fabrique

**Statut :** prêt pour validation dans un environnement de test, pas encore exécuté de bout en bout.  
**Branche :** `feature/merkora-wallet-drt-integration`  
**PR :** #82 (brouillon)

## 1. Préconditions obligatoires

Avant tout test réel :

1. Créer un environnement Supabase de test autorisé. Le projet Supabase actif n'a pas été modifié et aucune branche payante n'a été créée.
2. Transformer `docs/implementation/gdj-invoice-checkout.sql.draft` en migration numérotée après revue SQL et contrôle des droits/RLS.
3. Appliquer cette migration uniquement à l'environnement de test, puis vérifier les tables, contraintes, fonctions et policies.
4. Déployer `gdj-factory-handoff-dispatcher` et la version mise à jour de `factory-worker` dans cet environnement.
5. Vérifier la GitHub App dédiée au dépôt, ses permissions `Actions: write`, et les secrets `MERKORA_GITHUB_APP_ID`, `MERKORA_GITHUB_APP_INSTALLATION_ID`, `MERKORA_GITHUB_APP_PRIVATE_KEY` côté Edge Functions.
6. Vérifier les variables/secrets du workflow GitHub : `MERKORA_SUPABASE_URL`, `VERCEL_TOKEN`, `VERCEL_TEAM_ID`, `VERCEL_PROJECT_ID`.
7. Préparer un compte client et un portefeuille GDJ de test, une demande de test, un devis publié/accepté, un plan versionné et les validations correspondantes.

Ne pas utiliser le portefeuille réel d'un client ni un dossier de production pour ces essais.

## 2. Parcours sans dépense Sandbox

Ce premier parcours doit être exécuté avant tout lancement externe :

1. Créer et publier un devis PCTD de test.
2. Accepter le devis avec le compte client de test.
3. Créer la facture et confirmer le paiement GDJ dans l'environnement de test.
4. Vérifier que le reçu, le statut payé, le lancement commercial et l'outbox sont créés atomiquement.
5. Vérifier que le dispatcher ne lance rien si le mode du projet n'est pas encore classifié.
6. Dans `/admin/factory-launch`, choisir `staff_required` sans autoriser de budget externe.
7. Vérifier que le job et les cinq tâches sont préparés, que l'outbox attend le personnel et qu'aucun workflow GitHub n'est déclenché.
8. Vérifier que le bouton de déclenchement n'est pas disponible tant que le budget externe n'est pas autorisé.

Résultat attendu : paiement enregistré, dossier préparé, aucune exécution Vercel.

## 3. Parcours personnel avec déclenchement autorisé

À exécuter uniquement après accord explicite sur le coût Vercel :

1. Depuis `/admin/factory-launch`, autoriser le budget d'exécution de référence.
2. Vérifier que le dossier reste `awaiting_staff`.
3. Cliquer sur **Déclencher la Fabrique** avec un administrateur autorisé.
4. Vérifier qu'un seul workflow GitHub est demandé pour le job.
5. Vérifier que le worker revalide l'identité OIDC, le propriétaire, le paiement, le plan, les empreintes, les validations et le consentement.
6. Vérifier que le job passe de `queued` à `building`.
7. Vérifier les artefacts et preuves enregistrés.
8. Si le build réussit, vérifier que le job passe à `awaiting_approval` et que l'outbox passe à `awaiting_approval`.
9. Vérifier qu'aucun déploiement client n'est effectué.

Le worker actuel construit un squelette applicatif et le compile ; il ne réalise pas encore toute la logique métier du projet.

## 4. Parcours automatique

À exécuter uniquement dans l'environnement de test et après autorisation explicite du budget :

1. Classer la demande en mode `automatic`.
2. Autoriser séparément le budget externe.
3. Confirmer paiement, rattachement projet/client, plan exact, validations et consentement.
4. Vérifier que le dispatcher prépare le job et demande le workflow sans clic de lancement supplémentaire.
5. Vérifier qu'un rejeu de la même demande ne crée ni second job ni second dispatch.
6. Vérifier qu'un résultat GitHub ambigu passe en `dispatch_unknown` et n'est pas rejoué automatiquement.

## 5. Cas négatifs / sécurité

- Solde GDJ insuffisant : aucun reçu acquitté, aucun outbox de paiement réussi.
- Facture déjà payée : aucun second débit ; la reprise relit l'outbox existante.
- Demande ou projet appartenant à un autre client : lancement bloqué.
- Plan ou empreinte incohérents : aucun job exécutable.
- Validation client, validation admin, autorisation d'exécution ou consentement IA manquant : attente, aucun contournement.
- Mode personnel appelé par un utilisateur non autorisé : refus.
- Budget externe non autorisé : aucune demande GitHub.
- Deux appels simultanés : une seule lease et un seul job corrélé à l'outbox.
- Lease expirée : seul le nouveau claim token peut finaliser.
- Réponse GitHub incertaine : `dispatch_unknown`, réconciliation manuelle avant reprise.
- Build en échec : outbox `blocked`, revue administrateur requise.

## 6. État actuel des vérifications

- CI TypeScript, tests unitaires et build : réussis sur le commit `1c91525dd7087359e9e09e4dee9c61c0bbecb1ff`.
- Deno check des deux Edge Functions : réussi sur le même commit.
- Tests SQL PostgreSQL réels : non exécutés.
- Migration Supabase : non appliquée.
- Edge Functions : sources préparées, aucun déploiement.
- Paiement réel : non testé.
- Workflow GitHub / Vercel Sandbox : non déclenché.

Ce plan décrit les essais à effectuer après autorisation et préparation de l'environnement ; il ne prétend pas qu'un test de bout en bout a déjà réussi.
