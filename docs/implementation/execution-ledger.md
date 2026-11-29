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
- [x] Ajouter un premier guide client avec les parcours présents, la sauvegarde et les états des modules.
- [x] Ajouter un guide administrateur avec l'OTP, le PCTD, les intégrations et les garde-fous.

## Lot 2A — Synchronisation DRT local-first

- [x] Auditer les tables et politiques existantes : `user_project_dossiers` est déjà protégée par RLS propriétaire.
- [x] Réutiliser l'API existante `/api/dossiers`, sans créer une seconde table.
- [x] Ajouter une synchronisation automatique après sauvegarde locale pour les utilisateurs authentifiés.
- [x] Ajouter un PATCH avec version locale et contrôle optimiste `expectedVersion`.
- [x] Éviter les requêtes lorsque la version locale est déjà synchronisée.
- [x] Préserver la copie locale en cas de conflit, d'absence de connexion ou d'indisponibilité du cloud.
- [x] Garder la synchronisation manuelle de la page Projets compatible avec la nouvelle règle de version.
- [x] Ne jamais réécrire une copie locale récente avec le snapshot plus ancien envoyé par une synchronisation manuelle.
- [x] Ne modifier que le marqueur de synchronisation du dossier local courant ; garder ce marqueur monotone même si les réponses réseau arrivent dans le désordre.
- [x] Bloquer une restauration cloud si la copie locale n'est pas synchronisée ou si les versions divergent.
- [x] Protéger aussi la session DRT active avant de restaurer un autre dossier.
- [x] Conserver le marqueur de parcours DRT lors d'une restauration cloud.
- [x] Valider la version reçue à la création comme entier sûr positif.
- [x] TDD : tests rouges observés pour les marqueurs et les restaurations, puis corrections implémentées.
- [x] TDD : 8 échecs attendus sur le stub, puis tests, TypeScript et build réussis après implémentation.
- [ ] Tester le flux avec deux sessions authentifiées sur un environnement de test Supabase avant activation production.

## Lot 3 — Fondations applicatives

- [ ] Revue de la séparation Catalogue / IDP / DRT sur la prévisualisation.
- [ ] Persistance des dossiers et reprise multi-appareil.
- [ ] Authentification et permissions de chaque espace.
- [ ] Parcours DRT adaptatif complet.
- [ ] Parcours Catalogue et configurateurs spécialisés.
- [ ] Workflow IDP, attribution des conseillers, messages et versions de dossier.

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

### Synchronisation DRT
- PR #80 reste ouverte et en brouillon.
- La synchronisation automatique et manuelle réutilise la table existante user_project_dossiers, protégée par RLS propriétaire.
- Une réponse cloud tardive ne peut plus remplacer le payload local courant.
- Un marqueur cloud ancien ne peut plus faire régresser la version synchronisée.
- La restauration cloud est bloquée si une copie locale est non synchronisée, si les versions divergent ou si une session active n'est pas sauvegardée localement.
- La restauration conserve le dossier cloud original et le marqueur de parcours DRT.
- CI TypeScript, tests, audit des dépendances et build réussis sur le commit bc3b1f9d04685a028bf3301f574a5c0b0ac9d835.
- La vérification avec deux comptes/appareils reste à effectuer sur un environnement Supabase de test.

### Garde-fous
- Aucun changement de schéma ni de donnée Supabase n'a été effectué.
- Aucun déploiement de production n'a été lancé.
- La PR reste en brouillon ; aucune fusion n'a été faite.

## Historique du premier point de reprise

La première tranche de code porte sur la traçabilité des modifications tarifaires PCTD. Les fichiers modifiés sont :
- `supabase/migrations/202611280001_pctd_tariff_registry.sql`
- `app/admin/(workspace)/pctd/actions.ts`
- `app/admin/(workspace)/pctd/page.tsx`

Les documents ajoutés :
- `docs/product/merkora-gdj-master-specification.md`
- `docs/decisions/decision-register.md`
- `docs/user-guide/guide-utilisation-client.md`
- `docs/user-guide/guide-administration.md`

## Vérification des lots ouverts

- PR #78 — fondations produit, registre de décisions et PCTD : TypeScript, tests et build réussis.
- PR #79 — noyau métier GDJ : TypeScript, tests et build réussis ; frais par tranche complète vérifiés.
- PR #80 — synchronisation DRT et guides : TypeScript, tests, audit des dépendances et build réussis.
- Les trois PR restent en brouillon et non fusionnées.
- Aucun déploiement de production ni migration Supabase n'a été exécuté.

Aucune migration Supabase n'a été appliquée. Aucune donnée n'a été modifiée. Aucune PR n'a été fusionnée. Aucun déploiement de production n'a été lancé.
