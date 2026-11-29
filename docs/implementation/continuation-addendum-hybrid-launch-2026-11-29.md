# Point de continuation — politique de lancement hybride

Date : 29 novembre 2026

## Décision confirmée

Le propriétaire a validé un modèle hybride pour le lancement des projets MerKora GDJ, avec priorité à l'automatisation et intervention du personnel lorsque le parcours métier l'exige.

Décisions et contrats :
- `docs/architecture/adr-hybrid-project-launch.md`
- `docs/architecture/factory-handoff-dispatcher-contract.md`

## Règle fonctionnelle

- Paiement confirmé : préparation automatique du lancement et création/traitement de l'événement durable.
- Projet explicitement automatisable : déclenchement automatique uniquement après validation de tous les prérequis.
- Projet nécessitant une intervention : passage en attente du personnel autorisé ; le personnel déclenche le lancement.
- Autorisation, consentement, validation administrative, sécurité ou prérequis absents : mise en attente avec motif ; aucun contournement.
- Le mode est explicite, proposé à partir du parcours métier et ajustable par un administrateur autorisé avec traçabilité.
- Toute exécution externe (notamment Vercel Sandbox) exige une autorisation de budget côté serveur. Le paiement GDJ et les validations métier ne valent pas autorisation de dépense externe.

## Travail préparatoire enregistré sur `feature/merkora-wallet-drt-integration`

- `src/lib/merkora-core/project-launch-policy.ts` et son test : première règle hybride simple.
- `src/lib/merkora-core/factory-handoff-orchestration.ts` : décision pure couvrant paiement, rattachement du projet, plan/empreintes, validations, consentement IA, mode personnel et autorisation de budget.
- `src/lib/merkora-core/factory-handoff-orchestration.test.ts` : scénarios des deux modes, autorisations et blocage de coût.
- ADR et contrat technique du dispatcher mis à jour.
- Commits récents : test `7f02bd27b7d4928380bc9a97b641d7ff1ce2787c`, logique `07958f182867564444488c617d62257e22412bf3`, contrat `02f1da7caee841a1921bf08107dd35ed46e3a577`, ADR `f50d86b80dedb17740e360a92b5d15712886897c`.

## Audit en lecture seule du Supabase réel

Projet : `tvwkickjtqjqwoiidmxj`.

- Tables de Fabrique, plans, approbations, demandes et lancements commerciaux présentes.
- `gdj_invoice_payments` et `gdj_factory_handoff_outbox` absentes : le paiement de facture GDJ et l'outbox restent dans le brouillon SQL, pas dans le schéma actif.
- Edge Function `factory-worker` active, version 2.
- Le worker exige un job déjà créé en `queued`, un plan et des empreintes cohérents, les validations `client_scope`, `admin_review`, `execution_authorization`, le consentement IA, et un lancement commercial confirmé.
- Le worker réclame le job en `building` puis lance le build via GitHub Actions et Vercel Sandbox.
- Le workflow de référence est `.github/workflows/merkora-factory-worker.yml` sur la branche séparée `feature/merkora-factory-unified-runtime`. Cette branche est très divergente et ne doit pas être fusionnée en bloc.
- Le helper de dispatch existant utilise une GitHub App dédiée et vise cette branche de Fabrique. La présence de ses secrets de configuration n'a pas été vérifiée.
- Le RPC réel `create_factory_job_with_tasks(jsonb,jsonb)` est `SECURITY INVOKER` ; il n'est pas un consommateur privilégié de l'outbox.

## Limites de vérification

- CI vérifiée sur le commit `21a94cf2ccbce8f6a2d52a70b9b57e39d6548905` : **Quality checks** run `46304596750` et **Verify MerKora** run `46304596794` réussis. Le job Quality a confirmé TypeScript, audit dépendances, build de production et **85 fichiers / 564 tests réussis**.
- Aucun dispatcher runtime n'appelle encore la fonction pure.
- Aucun RPC de claim/lease de l'outbox n'est ajouté.
- Aucun raccordement automatique au workflow GitHub n'est actif.
- Aucune migration SQL n'a été appliquée pour la facturation GDJ ; aucune donnée Supabase réelle n'a été modifiée par cet audit.
- Aucun workflow de Fabrique ni Vercel Sandbox n'a été déclenché. Aucun frais externe n'a été engagé.

## Suite technique sûre

1. Écrire et tester le contrat SQL de l'outbox (claim/lease, idempotence, transitions, autorisation de budget).
2. Implémenter le dispatcher serveur/Edge Function avec validation du propriétaire, du plan, des validations, du consentement et du mode de lancement.
3. Créer ou retrouver atomiquement le job et ses tâches à partir d'une corrélation stable.
4. Pour `staff_required`, préparer le job et attendre une action du personnel authentifié.
5. Pour `automatic`, ne dispatcher que si tous les prérequis sont satisfaits et qu'une autorisation de budget externe est configurée côté serveur.
6. Réconcilier les réponses GitHub ambiguës avant toute nouvelle tentative afin d'éviter les doubles runs.
7. Exécuter CI et tests sur un environnement gratuit déjà autorisé. Toute migration réelle, déploiement Edge Function, fusion, configuration de secret ou dépense doit rester une étape distincte avec approbation explicite.


## Mise à jour — raccordement outbox / dispatcher / worker

La tranche runtime a maintenant été ajoutée à la branche, sans activation de production :

- `supabase/functions/gdj-factory-handoff-dispatcher/index.ts` : authentifie le client ou l'administrateur, réclame une lease d'outbox, vérifie le paiement, la demande, le propriétaire du projet, le plan/digest, les trois validations et le consentement IA ; crée ou retrouve le job idempotent ; applique le mode de lancement ; ne demande le workflow GitHub que si le budget externe a été explicitement autorisé.
- `supabase/functions/_shared/factory-handoff-job.ts` et `src/lib/merkora-core/factory-handoff-job.ts` : construction contrôlée du job et des cinq tâches à partir des validations vérifiées.
- `supabase/functions/factory-worker/index.ts` : source suivie dans cette branche ; synchronise l'outbox vers `awaiting_approval` après un build réussi, ou `blocked` après un échec. La livraison et le déploiement restent exclus.
- `app/api/client/invoices/[invoiceId]/pay/route.ts` : appelle le dispatcher après paiement confirmé. Une panne du dispatcher ne transforme jamais un débit confirmé en échec de paiement.
- `app/admin/(workspace)/factory-launch/page.tsx` : page d'administration pour classer le mode, enregistrer l'autorisation de budget et, pour le mode personnel, déclencher le travail.
- Routes admin associées : configuration du mode/budget et action du personnel.
- `supabase/config.toml` et `supabase/functions/deno.json` : configuration des deux fonctions.
- `docs/implementation/gdj-invoice-checkout.sql.draft` : extension du contrat SQL avec mode explicite, autorisation de budget, lease/claim, états de reprise et fonctions protégées. Le paiement copie aussi le mode et l'autorisation déjà enregistrés sur la demande.

### Résultats de vérification CI

Sur le commit `1c91525dd7087359e9e09e4dee9c61c0bbecb1ff` :
- Quality checks : run `46305805704`, succès ; TypeScript, 86 fichiers / 571 tests et build de production.
- Verify MerKora : run `46305805695`, succès.
- Supabase Edge Function checks : run `46305805702`, succès ; Deno a vérifié le dispatcher et le worker.

Ces contrôles sont des tests CI de code et de compilation. Ils ne sont pas un paiement réel, un appel du worker en production ou un build Sandbox.

### Limites restantes avant ton test réel

- Le SQL reste un brouillon : aucune migration n'a été appliquée à Supabase.
- Le nouveau dispatcher n'est pas déployé ; le worker déployé n'a pas été mis à jour.
- La configuration de la GitHub App et des secrets de dispatch n'a pas été vérifiée.
- Aucun workflow de Fabrique ni Vercel Sandbox n'a été lancé.
- La branche PR reste une branche de travail ; aucune fusion, publication ni déploiement n'a été effectué.
- Le montant saisi dans l'écran admin est une autorisation budgétaire de référence, pas un plafond technique garanti par Vercel. Le coût réel doit être vérifié dans le fournisseur.

La suite n'est pas de toucher directement au projet Supabase actif : il faut d'abord disposer d'un environnement de test autorisé, y appliquer la migration révisée, déployer les fonctions et vérifier la configuration GitHub/Vercel. Le premier scénario recommandé est le mode `staff_required` sans autorisation de budget : il vérifie le paiement et la préparation sans déclencher de Sandbox payant.
