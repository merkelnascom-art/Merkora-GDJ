# Contrat de raccordement — outbox GDJ vers Fabrique

**Statut :** conception technique, non déployée  
**Branche de travail :** `feature/merkora-wallet-drt-integration`

## Constat vérifié

L'audit en lecture seule du 29 novembre 2026 a confirmé :

- Le projet Supabase réel contient les tables de fabrication (`project_factory_jobs`, `project_factory_tasks`), les plans, les approbations, les demandes et les lancements commerciaux.
- Les tables `gdj_invoice_payments` et `gdj_factory_handoff_outbox` n'existent pas dans le schéma réel. Le paiement GDJ de facture et l'outbox sont encore dans le fichier `gdj-invoice-checkout.sql.draft`.
- L'Edge Function `factory-worker` est déployée, active, version 2.
- Le worker ne crée pas le job : il attend un job déjà créé avec statut `queued`, un plan versionné, des empreintes exactes, les validations `client_scope`, `admin_review`, `execution_authorization`, le consentement IA, ainsi qu'un lancement commercial avec paiement confirmé.
- Le workflow `.github/workflows/merkora-factory-worker.yml` utilise `workflow_dispatch`, puis un Vercel Sandbox éphémère. Il exige un identifiant projet et un UUID de job.
- Le helper de dispatch existant sur la branche Fabrique cible `feature/merkora-factory-unified-runtime` et une GitHub App dédiée avec permission `Actions: write`. La configuration Vercel/GitHub App n'a pas été vérifiée dans les secrets et n'est pas présumée présente.
- Le RPC `create_factory_job_with_tasks(jsonb,jsonb)` est présent dans la base réelle et fonctionne en `SECURITY INVOKER`. Son contrat actuel est destiné à la création authentifiée par le personnel ; il ne constitue pas à lui seul un consommateur d'outbox privilégié.

## Architecture cible

1. Le RPC de paiement GDJ confirme dans une seule transaction le débit, le reçu, le paiement de facture, le lancement commercial et l'événement d'outbox.
2. Un dispatcher serveur réclame l'événement avec un verrou/lease atomique (`FOR UPDATE SKIP LOCKED` ou RPC équivalent), une clé de claim et un nombre de tentatives.
3. Il retrouve la demande commerciale, le projet propriétaire, le plan exact et ses empreintes, les trois validations, le consentement IA et la preuve de paiement.
4. Il crée ou retrouve le job de Fabrique avec une corrélation stable dérivée de l'événement d'outbox. La création du job et de ses cinq tâches doit être atomique et idempotente.
5. Il applique le mode de lancement explicitement enregistré :
   - `automatic` : le job peut être transmis au workflow une fois tous les contrôles et le budget autorisé ;
   - `staff_required` : le job est préparé, mais attend l'action d'un membre du personnel autorisé.
6. Après dispatch, le worker OIDC existant revalide toutes les approbations et réclame atomiquement le job `queued` vers `building`.
7. Un build réussi reste en `awaiting_approval` et nécessite une revue humaine. La Fabrique ne déploie pas l'application.

## Garde-fous d'exécution

- Le mode doit être explicite et traçable. En l'absence de configuration fiable, ne pas inférer automatiquement un lancement ; garder le dossier en attente de classification/validation.
- Le paiement ne crée jamais les approbations ni le consentement IA.
- La corrélation de job doit être unique par projet et événement ; une reprise retrouve le même job et les mêmes tâches.
- Un dispatcher utilise une lease et un claim token ; un worker expiré ne peut pas écraser l'état d'un nouveau claim.
- Une réponse GitHub ambiguë (timeout après envoi) ne doit pas être rejouée aveuglément : rechercher d'abord un run existant correspondant au job avant de renvoyer `workflow_dispatch`.
- Les deux modes exigent une autorisation explicite du budget d'exécution externe. Le consentement à la réalisation du projet n'est pas une autorisation de dépense Vercel Sandbox.
- Tant qu'un budget externe n'a pas été approuvé côté serveur, le statut reste `awaiting_cost_authorization`; aucun workflow Sandbox n'est déclenché.
- Le lancement manuel doit authentifier le personnel et journaliser l'acteur, l'heure et le motif.
- Le déploiement, la migration live, la fusion de branches et tout lancement Sandbox restent des actions séparées nécessitant leur autorisation respective.

## États d'outbox proposés

`pending`, `preparing`, `awaiting_prerequisites`, `awaiting_staff`, `awaiting_cost_authorization`, `queued`, `dispatched`, `completed`, `failed_retryable`, `blocked`.

Les états doivent être ajoutés au contrat SQL brouillon après vérification des contraintes réelles ; ils ne sont pas encore présents dans la base.

## Travail préparatoire dans cette branche

`src/lib/merkora-core/factory-handoff-orchestration.ts` est une fonction pure qui décide si le dossier doit attendre le paiement, le lien projet, le plan, les validations, le personnel ou l'autorisation de budget, ou s'il est prêt à être dispatché.

`src/lib/merkora-core/factory-handoff-orchestration.test.ts` couvre les modes automatique et personnel, les validations, le consentement et le blocage de dépense.

Cette logique est un contrat métier testé à terme par CI ; elle n'est pas encore appelée par un dispatcher runtime. Aucune migration, Edge Function, donnée Supabase, secret, workflow ou Sandbox n'a été modifié ou déclenché par cette tranche.
