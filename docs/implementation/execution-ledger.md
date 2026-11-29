# MerKora GDJ — Journal d'exécution

Ce fichier est le point de reprise durable du chantier. Mettre à jour ce journal après chaque lot terminé. Ne jamais annoncer une étape terminée sans preuve de vérification.

## Protections actives

- Ne pas supprimer, réinitialiser ou écraser les données Supabase existantes.
- Ne pas appliquer de migration à la base de production sans validation explicite.
- Ne pas fusionner de PR sans validation explicite.
- Ne pas déployer en production sans validation explicite.
- Ne pas engager de dépense ou activer un fournisseur payant sans accord.
- Préserver les PR et branches antérieures.
- Utiliser une branche de travail isolée et une PR en brouillon pour les changements.

## Références du dépôt

- Dépôt : `merkelnascom-art/Merkora-GDJ`
- Branche parent : `feature/merkora-journey-boundaries-pctd`
- PR parent : #77 (ouverte, brouillon, non fusionnée)
- Branche de ce lot : `feature/merkora-full-system-foundation`
- Supabase : projet `tvwkickjtqjqwoiidmxj`
- Vercel : projet `merkoragdj`, équipe WALL trade, plan Hobby.

## Phase 0 — Audit en lecture seule

**État : réalisé pour la première passe, à compléter au fil du développement.**

- [x] Vérifier le dépôt, sa branche par défaut et les permissions GitHub.
- [x] Vérifier la PR #77, son état, sa branche et son parent.
- [x] Vérifier que Supabase est actif.
- [x] Lister les tables publiques : les tables métier visibles ont RLS activé.
- [x] Lister les migrations : la migration PCTD `202611280001_pctd_tariff_registry.sql` n'est pas appliquée.
- [x] Vérifier la fonction `public.is_merkora_admin()` : elle compare l'e-mail JWT à `merkoragdj@gmail.com`.
- [x] Vérifier l'identifiant Auth administrateur connu : `e519a10c-6a7a-464b-bbca-4871f2f31aa4`.
- [x] Relever que la ligne correspondante dans `user_profiles` a encore le rôle `client` ; ne pas la modifier sans décision et migration contrôlée.
- [x] Vérifier les workflows CI et l'état des checks du HEAD parent.
- [x] Vérifier la dernière prévisualisation Vercel de la branche parent : READY.

## Lot 1 — Sécurisation du PCTD

**État : changements préparés sur la branche de travail ; vérification CI en attente.**

- [x] Exiger un motif pour toute modification de tarif.
- [x] Exiger un motif pour tout archivage.
- [x] Ajouter les fonctions SQL invoker `pctd_update_tariff_rule` et `pctd_archive_tariff_rule` qui posent le motif dans la transaction et laissent RLS actif.
- [x] Protéger la fonction trigger d'audit contre l'appel direct des rôles API.
- [x] Relier les actions Next.js aux RPC auditées.
- [x] Ajouter les champs de motif dans l'interface d'administration.
- [ ] Vérifier la compilation, les tests unitaires et le build sur GitHub Actions.
- [ ] Vérifier le SQL dans un environnement Supabase isolé avant toute application.
- [ ] Vérifier le flux complet création, modification, archivage et historique avec un compte administrateur de test.

## Lot 2 — Référentiel produit et décisions

**État : première version écrite sur la branche de travail.**

- [x] Ajouter le référentiel directeur produit et technique.
- [x] Ajouter le registre des décisions et des contradictions.
- [x] Identifier le parrainage et les autres règles bloquées.
- [ ] Compléter les parcours écran par écran.
- [ ] Compléter le guide d'utilisation client.
- [ ] Compléter le guide d'utilisation administrateur.
- [ ] Compléter les contrats de chaque module et leurs critères d'acceptation.

## Lot 3 — Fondations applicatives

- [ ] Revue de la séparation Catalogue / IDP / DRT sur la prévisualisation.
- [x] Persistance des dossiers et reprise multi-appareil — code préparé dans la PR #80 ; TypeScript, tests et build CI vérifiés sur son HEAD. PR encore en brouillon.
- [ ] Authentification et permissions de chaque espace.
- [ ] Parcours DRT adaptatif complet.
- [ ] Parcours Catalogue et configurateurs spécialisés.
- [x] Workflow IDP — demande persistante, affectation, messages idempotents, notes internes, versions immuables et validation client implémentés dans la PR #81.
- [x] Rendre la publication d'une version de dossier idempotente avec une clé stable et une contrainte unique par demande ; une nouvelle tentative ne crée pas de version doublon.
- [x] Masquer le formulaire client tant que le schéma IDP n'est pas accessible dans l'environnement.
- [ ] Exécuter le test SQL IDP et les scénarios RLS dans un environnement Supabase isolé.
- [ ] Vérifier la migration IDP dans un environnement Supabase isolé ; 202611290001_idp_human_guided_workflow.sql n'est pas appliquée à la base réelle.
- [x] Ajouter le guide d'utilisation IDP pour le client, le conseiller et l'administrateur : docs/user-guide/guide-idp.md.

## Lot 4 — Commerce et finance

- [ ] PCTD relié aux périmètres validés des trois parcours.
- [ ] Réutilisation des tables devis/factures/paiements existantes.
- [ ] Portefeuille GDJ et ledger idempotent.
- [ ] Recharges et contrôles administratifs.
- [ ] Paiements mixtes et réservations de crédits.
- [ ] Abonnements, renouvellements et bonus.
- [ ] Parrainage après résolution du montant contradictoire.
- [ ] Transferts GDJ et frais vérifiés par tests.
- [ ] Rapports de consommation interne distincts des dépenses client.

## Lot 5 — Réalisation et exploitation

- [ ] Suivi de réalisation, tâches et jalons.
- [ ] Réception numérique et garantie corrective.
- [ ] Livraison des codes, accès et ressources prévus.
- [ ] Domaines, hébergement, sauvegardes et maintenance.
- [ ] Portail de support et notifications.

## Lot 6 — Organisation

- [ ] Organisations, départements, filiales et membres.
- [ ] Permissions granulaires et validations multi-niveaux.
- [ ] Gestion documentaire et audit.
- [ ] Module financier distinct du portefeuille GDJ.
- [ ] Collaborateurs, places supplémentaires et remplacement.
- [ ] Tableaux de bord et assistant IA respectant les permissions.

## Lot 7 — Vérification et mise en service

- [ ] Tests unitaires, intégration et end-to-end.
- [ ] Tests RLS inter-comptes et par rôle.
- [ ] Tests anti-doublons, idempotence, échec et restauration GDJ.
- [ ] Tests de non-régression des devis, factures et paiements.
- [ ] Tests responsive, accessibilité et PWA.
- [ ] Vérification sauvegarde/restauration.
- [ ] Revue de coûts et des fournisseurs.
- [ ] Validation explicite de mise en production.

## État actuel vérifié — 2026-11-29

### Branches et pull requests
- PR #77 — parcours Catalogue/IDP/DRT et fondations PCTD : ouverte, brouillon, non fusionnée.
- PR #78 — référentiel produit, journal d'exécution et audit PCTD : ouverte, brouillon, non fusionnée. La migration de l'identité administrateur canonique et son test isolé sont ajoutés à cette branche.
- PR #79 — noyau métier du portefeuille GDJ : ouverte, brouillon ; tests CI réussis sur son HEAD.
- PR #80 — synchronisation DRT multi-appareil : ouverte, brouillon ; tests CI réussis sur son HEAD.
- PR #81 — workflow IDP humain : ouverte, brouillon ; TypeScript, tests unitaires, audit npm et build réussis sur le HEAD indiqué ci-dessus.
- Aucune PR n'a été fusionnée.

### État réel de Supabase
- Projet tvwkickjtqjqwoiidmxj : actif.
- Historique des migrations appliquées : dernière version 20261115192400.
- Les migrations PCTD 202611280001 et IDP 202611290001 ne sont pas appliquées.
- La migration 202611270001_create_merkora_admin_identity.sql et son test SQL sont présents dans la PR #78 ; CI TypeScript, tests, audit npm et build réussis sur son HEAD 9ad1efb794ea1d3fc5daf8b17d03593aff1e993f. Elle n'est pas appliquée à la base réelle.
- La fonction public.is_merkora_admin() existe déjà dans la base réelle et compare l'e-mail JWT à l'identité administrateur canonique.
- Aucune table, politique, fonction ou donnée de production n'a été modifiée pendant cette reprise.

### Vérifications et limites
- CI IDP : TypeScript, tests unitaires, audit des dépendances et build réussis sur le commit 72eb8a8089a4b26075ca5546c79aca489fd3dfea.
- Le guide IDP et le registre des décisions sont présents ; le contrôle CI complet du HEAD 72eb8a8089a4b26075ca5546c79aca489fd3dfea est réussi.
- Les tests SQL IDP restent à exécuter dans un environnement isolé ; le test statique ne remplace pas une vérification RLS multi-comptes.
- Aucune pièce jointe, notification externe, SLA, création automatique de devis ou facturation IDP n'est activée.
- Supabase Advisor signale la protection contre les mots de passe compromis désactivée ; plusieurs avertissements de performance/RLS sont également présents. Aucun réglage de sécurité n'a été changé.
- Vercel est sur le plan Hobby ; aucun déploiement de production ni achat payant n'a été lancé.

### Prochaines étapes sûres
1. Terminer la CI de la PR #78 et vérifier la migration d'identité administrateur.
2. Relire les migrations PCTD et IDP, puis les tester dans un environnement isolé sans données réelles.
3. Effectuer les tests RLS avec plusieurs comptes clients, conseillers et administrateurs.
4. Compléter les guides et critères d'acceptation de chaque parcours.
5. Préparer les PR pour revue ; aucune fusion ou mise en production sans accord explicite.

## Historique du premier point de reprise

La première tranche de code porte sur la traçabilité des modifications tarifaires PCTD. Les fichiers modifiés sont :
- `supabase/migrations/202611280001_pctd_tariff_registry.sql`
- `app/admin/(workspace)/pctd/actions.ts`
- `app/admin/(workspace)/pctd/page.tsx`

Les documents ajoutés :
- `docs/product/merkora-gdj-master-specification.md`
- `docs/decisions/decision-register.md`

Aucune migration Supabase n'a été appliquée. Aucune donnée n'a été modifiée. Aucune PR n'a été fusionnée. Aucun déploiement de production n'a été lancé.
