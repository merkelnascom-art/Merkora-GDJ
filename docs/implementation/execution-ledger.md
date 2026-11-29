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

## Lot 4B — Persistance et transferts GDJ (préparé, non appliqué)

- [x] Ajouter une migration additive pour comptes de portefeuille, transferts et ledger append-only.
- [x] Créer un portefeuille vide à l'inscription et prévoir le rattrapage des comptes existants lors de l'application de la migration.
- [x] Ajouter les politiques RLS de lecture propriétaire et de visibilité des transferts aux deux participants.
- [x] Interdire les écritures directes des rôles client ; réserver les mutations aux RPC contrôlées.
- [x] Ajouter la recherche limitée du nom public du destinataire avant transfert.
- [x] Ajouter le RPC de transfert atomique avec verrouillage déterministe, frais exacts et clé idempotente.
- [x] Ajouter le RPC de synthèse du portefeuille avec soldes calculés sur le ledger complet et historique récent limité à 50 écritures.
- [x] Ajouter un smoke test SQL de schéma, privilèges, RLS, triggers et idempotence.
- [x] Documenter les limites : aucune recharge, aucun bonus et aucun débit de devis n'est encore branché.
- [ ] Exécuter le smoke test SQL sur une base locale ou une branche Supabase isolée.
- [ ] Faire une revue SQL/RLS indépendante et corriger tout résultat.
- [ ] Ajouter les RPC de crédit, recharge confirmée, réservation, débit et restauration.
- [x] Ajouter la page portefeuille client, le masquage du solde, l'équivalent FCFA, la vérification du destinataire et l'historique récent.
- [x] Afficher un badge compact de solde GDJ dans les en-têtes des espaces compte, projets et conversation.
- [x] Ajouter les routes API authentifiées pour synthèse, recherche de destinataire et transfert.
- [ ] Tester les transferts concurrents et les scénarios de rejeu sur PostgreSQL.
- Migration préparée : `supabase/migrations/202611290002_gdj_wallet_core.sql`.
- Test préparé : `supabase/tests/gdj_wallet_core.sql`.
- Documentation : `docs/architecture/gdj-wallet-ledger.md`.
- La migration n'a pas été appliquée ; aucune donnée réelle n'a été modifiée.

## Lot 4B — Persistance et transferts GDJ (préparé, non appliqué)

- [x] Ajouter une migration additive pour comptes de portefeuille, transferts et ledger append-only.
- [x] Créer un portefeuille vide à l'inscription et prévoir le rattrapage des comptes existants lors de l'application de la migration.
- [x] Ajouter les politiques RLS de lecture propriétaire et de visibilité des transferts aux deux participants.
- [x] Interdire les écritures directes des rôles client ; réserver les mutations aux RPC contrôlées.
- [x] Ajouter la recherche limitée du nom public du destinataire avant transfert.
- [x] Ajouter le RPC de transfert atomique avec verrouillage déterministe, frais exacts et clé idempotente.
- [x] Ajouter un smoke test SQL de schéma, privilèges, RLS, triggers et idempotence.
- [x] Documenter les limites : aucune recharge, aucun bonus et aucun débit de devis n'est encore branché.
- [ ] Exécuter le smoke test SQL sur une base locale ou une branche Supabase isolée.
- [ ] Faire une revue SQL/RLS indépendante et corriger tout résultat.
- [ ] Ajouter les RPC de crédit, recharge confirmée, réservation, débit et restauration.
- [ ] Ajouter l'interface portefeuille et l'historique client.
- [ ] Tester les transferts concurrents et les scénarios de rejeu sur PostgreSQL.
- Migration préparée : `supabase/migrations/202611290002_gdj_wallet_core.sql`.
- Test préparé : `supabase/tests/gdj_wallet_core.sql`.
- Documentation : `docs/architecture/gdj-wallet-ledger.md`.
- La migration n'a pas été appliquée ; aucune donnée réelle n'a été modifiée.

## Lot 4C — Crédits GDJ contrôlés par origine (préparé, non appliqué)

- [x] Ajouter le registre immuable des crédits entrants avec source et référence externe.
- [x] Ajouter une clé idempotente unique pour chaque attribution de crédit.
- [x] Relier chaque crédit à une écriture append-only du ledger.
- [x] Restreindre les crédits à l'administrateur MerKora authentifié ou au service backend.
- [x] Exiger une recharge d'au moins 1 000 GDJ (250 FCFA) et un multiple de 4 GDJ, avec référence de paiement unique vérifiée.
- [x] Fixer le bonus de bienvenue à 2 000 GDJ et le limiter à une attribution par portefeuille.
- [x] Exiger une référence d'événement unique pour chaque crédit d'abonnement.
- [x] Bloquer explicitement les crédits de parrainage tant que le montant officiel reste contradictoire.
- [x] Exposer les totaux cumulés crédités par origine sans les confondre avec les soldes disponibles par origine.
- [x] Ajouter un smoke test SQL de privilèges, RLS, immutabilité, garde de parrainage et historique administrateur.
- [ ] Exécuter les deux smoke tests SQL sur une base isolée.
- [x] Ajouter une page administrateur de crédit manuel contrôlé et d'historique des attributions.
- [ ] Ajouter la procédure de vérification du paiement auprès des opérateurs avant l'attribution d'une recharge.
- [ ] Définir et tester l'attribution unique du bonus de bienvenue et des bonus d'abonnement via le backend.
- [ ] Concevoir l'allocation des dépenses entre origines de crédits avant d'afficher des soldes disponibles par catégorie.
- Migration : `supabase/migrations/202611290003_gdj_wallet_credits.sql`.
- Test : `supabase/tests/gdj_wallet_credits.sql`.
- Aucun crédit n'est attribué automatiquement et aucune migration n'est appliquée à la base réelle.

## Dernier point de reprise

La première tranche de code porte sur la traçabilité des modifications tarifaires PCTD. Les fichiers modifiés sont :
- `supabase/migrations/202611280001_pctd_tariff_registry.sql`
- `app/admin/(workspace)/pctd/actions.ts`
- `app/admin/(workspace)/pctd/page.tsx`

Les documents ajoutés :
- `docs/product/merkora-gdj-master-specification.md`
- `docs/decisions/decision-register.md`

Aucune migration Supabase n'a été appliquée. Aucune donnée n'a été modifiée. Aucune PR n'a été fusionnée. Aucun déploiement de production n'a été lancé.

## Persistance GDJ — préparation

- [x] Vérifier le schéma Supabase existant : aucune table `gdj_wallet_*` n'est encore présente.
- [x] Documenter le modèle append-only, les soldes, les transferts atomiques, les réservations, RLS et les tests obligatoires dans `docs/architecture/gdj-wallet-ledger.md`.
- [x] Préparer une migration additive versionnée : `supabase/migrations/202611290002_gdj_wallet_core.sql`.
- [x] Préparer les RPC de synthèse, de recherche de destinataire et de transfert atomique.
- [x] Préparer les routes API et l'interface client du portefeuille.
- [ ] Tester migration, fonctions et RLS sur une base locale ou une branche Supabase isolée avant toute application.
- [ ] Choisir et intégrer un fournisseur de paiement après validation explicite du parcours.

Aucune table n'a été créée et aucune migration n'a été appliquée à la base réelle.

## Lot 4A — Noyau métier GDJ (en cours)

- [x] Définir un ledger append-only en demi-GDJ pour représenter exactement les frais de 1,5 GDJ.
- [x] Calculer les soldes disponibles, réservés et dépensés.
- [x] Contrôler les réservations, libérations, dépenses et restaurations.
- [x] Calculer les frais de transfert par tranche complète de 10 GDJ selon les exemples conservés.
- [x] Construire les deux écritures d'un transfert, avec montant exact au destinataire et frais en supplément pour l'expéditeur.
- [x] Bloquer les montants fractionnaires de transfert tant que cette granularité n'est pas confirmée ; conserver les demi-GDJ uniquement pour les soldes et frais.
- [x] Refuser les doublons d'opération, les soldes négatifs et les transferts insuffisamment provisionnés.
- [x] Tests observés en échec avant implémentation, puis réussis après correction de la règle de tranche.
- [ ] Ajouter l'origine des crédits et les catégories du portefeuille.
- [x] Concevoir la migration wallet après inspection des migrations et politiques existantes.
- [x] Préparer les actions API et l'interface client en mode indisponible tant que le schéma n'est pas activé.

## Dernier point de reprise

La première tranche de code porte sur la traçabilité des modifications tarifaires PCTD. Les fichiers modifiés sont :
- `supabase/migrations/202611280001_pctd_tariff_registry.sql`
- `app/admin/(workspace)/pctd/actions.ts`
- `app/admin/(workspace)/pctd/page.tsx`

Les documents ajoutés :
- `docs/product/merkora-gdj-master-specification.md`
- `docs/decisions/decision-register.md`

Aucune migration Supabase n'a été appliquée. Aucune donnée n'a été modifiée. Aucune PR n'a été fusionnée. Aucun déploiement de production n'a été lancé.


## Lot DRT — Synchronisation local-first

- [x] Réutiliser `user_project_dossiers` et `/api/dossiers`, sans créer une seconde table.
- [x] Synchronisation automatique après sauvegarde locale pour les utilisateurs authentifiés.
- [x] Contrôle optimiste de version sur POST/PATCH et gestion des conflits.
- [x] Conserver la copie locale en cas de conflit ou d'indisponibilité du cloud.
- [x] Protéger les réponses récentes contre les retours réseau tardifs.
- [x] Marqueur de synchronisation monotone ; une réponse ancienne ne peut pas le faire régresser.
- [x] Bloquer la restauration cloud si la copie locale est non synchronisée, divergente ou si une session active n'est pas sauvegardée localement.
- [x] Conserver le marqueur du parcours DRT après restauration.
- [x] Guides client et administrateur mis à jour.
- [ ] Vérifier le parcours avec deux comptes/appareils dans un environnement Supabase isolé.
- CI complète réussie sur le code DRT ; la mise à jour documentaire sera revalidée par CI.
- Aucun schéma ni donnée Supabase modifié ; aucun déploiement de production.

## Note d'exploitation — 29 novembre 2026

- Un commit de test isolé a accidentellement été poussé sur `main` ; le pointeur de branche a été restauré au commit précédent `df1a7b8`.
- Vercel a d'abord créé un déploiement de ce commit de test ; le trafic de production a ensuite été restauré vers le déploiement précédent `dpl_5xW1aw2nsAP1ZJSNvGgUZdj2gJMk`.
- Aucun code du portefeuille GDJ ni de la synchronisation DRT n'a été livré par cet incident.
- Aucune migration ni donnée Supabase n'a été modifiée.


## Prochains raccordements Catalogue et IDP

- [ ] Faire enregistrer chaque configuration Catalogue dans le même modèle local `LocalDossier`, avec `journey: "catalogue"`.
- [ ] Faire enregistrer les dossiers IDP dans le même modèle local, avec `journey: "idp"`, après définition de leur structure métier.
- [ ] Brancher les sauvegardes Catalogue et IDP sur `syncDossierToCloud` sans mélanger leurs états avec la session DRT.
- [ ] Ajouter la reprise spécifique de chaque parcours depuis `merkora:active-dossier:v1`.
- [ ] Ajouter des tests de restauration et de conflits séparés pour Catalogue, IDP et DRT.


## Point de reprise — 29 novembre 2026, raccordement Catalogue

- Branche de travail : `feature/merkora-wallet-drt-integration`, PR #82 ouverte en brouillon.
- Dernier commit de code : `88c1fc90dc41e7334761eb63e998791a39ea41dc`.
- Le configurateur Catalogue conservait déjà un brouillon local par métier et construisait un dossier `journey: "catalogue"`, mais ne synchronisait pas ce dossier avec le cloud.
- Ajout de `src/lib/dossiers/save-and-sync.ts` : sauvegarde locale avant réseau, version locale incrémentée lors d'une modification réelle, synchronisation optimiste, marqueur cloud mis à jour uniquement après confirmation, copie locale conservée en cas d'indisponibilité ou de conflit.
- Ajout de `src/lib/dossiers/save-and-sync.test.ts` : ordre local avant réseau, incrément de version/contrôle optimiste et conservation locale lors d'une indisponibilité.
- Le configurateur spécialisé appelle maintenant ce service et informe le client de l'état local/cloud.
- Vérification GitHub Actions : workflow `Verify MerKora` run `46257005222` lancé sur le commit ci-dessus ; au dernier relevé, le job qualité était encore en cours. Ne pas marquer ce lot comme validé avant conclusion CI réussie.
- Le parcours IDP reste un écran de présentation en préparation ; il n'a pas encore de demande, dossier structuré, messagerie conseiller, affectation ou synchronisation.
- Les smoke tests SQL du portefeuille et du dossier `journey` restent à exécuter en environnement isolé. Aucune migration Supabase appliquée.
- Aucune fusion ni mise en production.


## Point de reprise — 29 novembre 2026, parcours IDP (tranche 1)

- Le parcours IDP dispose maintenant d'un espace de saisie distinct de DRT et du Catalogue : nom du projet, activité/contexte, difficulté, résultat souhaité, accompagnement attendu et précisions libres.
- Le client peut enregistrer un brouillon local-first et synchroniser le dossier sous `journey: "idp"` sans détourner la session DRT.
- Une action séparée permet de transmettre une demande IDP authentifiée via `POST /api/idp/requests`. La transmission n'est confirmée à l'écran que si l'API retourne un succès.
- Le schéma préparé dans `supabase/migrations/202611290005_idp_requests.sql` crée le registre des demandes, les statuts de traitement, l'affectation à un administrateur, les notes internes et un historique append-only des événements.
- Une demande unique par dossier et client est imposée pour empêcher les doubles soumissions.
- L'espace administrateur `/admin/requests` permet de consulter la file, faire évoluer le statut, s'affecter une demande et ajouter une note interne. La navigation du tableau de bord a été raccordée.
- Le smoke test SQL `supabase/tests/idp_requests.sql` contrôle les tables, RLS, politiques et triggers.
- Sécurité : le client ne peut créer que sa demande en statut initial ; l'admin est vérifié côté serveur ; les mises à jour sont protégées par la politique administrateur ; aucun effacement de demandes ou d'événements n'est prévu.
- Le dossier et la demande restent deux objets différents : sauvegarder un brouillon ne transmet pas une demande.
- À valider : CI complète sur le dernier SHA, application et smoke test de la migration uniquement sur un environnement Supabase jetable/isolé, parcours client authentifié, contrôle d'accès multi-comptes, et historique visible côté client.
- Aucune migration Supabase n'a été appliquée. Aucun déploiement ni merge.


## Point de reprise — 29 novembre 2026, lots 3 à 8 (fondations)

### 3. DRT
- Le socle DRT local-first et sa synchronisation cloud versionnée existaient déjà sur la branche.
- La migration `journey` reste additive et non appliquée ; l'hypothèse de classification des anciens dossiers comme DRT doit être vérifiée sur un jeu de données isolé avant activation.
- Les scénarios multi-comptes/appareils et conflits réels restent à tester.

### 4. PCTD / devis
- Le référentiel tarifaire administratif, son historique et le moteur pur `src/lib/merkora-core/quote-engine.ts` existent déjà.
- Le moteur existant a été conservé comme source unique ; une seconde implémentation concurrente a été retirée.
- Les règles existantes empêchent les prix inventés, les doublons de facturation, le cumul du prix global et des étapes, et séparent les coûts externes des prestations MerKora.
- Les tests existants couvrent les modes packagé, modulaire, autonome, tarifs manquants/ambigus et coûts externes.
- Reste à raccorder le moteur au cycle réel des demandes/devis, au pont vers les tables financières historiques, aux versions publiées, à l'acceptation client et aux factures. Ne pas contourner la contrainte historique `client_quotes.request_id` sans adapter explicitement le modèle.

### 5. Abonnements et GDJ
- Ajout de `src/lib/subscriptions/entitlements.ts` avec les quatre offres, prix mensuels/annuels, limites de projets, utilisateurs, prototypes, espaces et invités.
- Ajout des contrôles de quotas et de renouvellement mensuel : pas d'auto-renouvellement par défaut, aucun débit partiel, bonus uniquement après renouvellement mensuel réussi.
- Les bonus annuels restent explicitement bloqués car leur règle commerciale n'est pas confirmée.
- Ajout de tests sur prix, limites, renouvellements et bonus.
- Ajout de la page publique `/subscriptions` présentant les quatre offres et leurs limites, sans déclencher de paiement.
- Reste à créer le stockage des contrats/abonnements, l'application transactionnelle des quotas, le renouvellement idempotent, les reçus et la gestion des expirations/grâces. Aucun renouvellement automatique n'est activé.

### 6. Organisation et permissions
- Ajout de `src/lib/organizations/authorization.ts` : permissions minimales par rôle, isolation par organisation/département/espace/projet, contrôle de membre actif, restrictions financières et conversations privées, limites de sièges.
- Tests ajoutés pour l'isolation, les rôles, la confidentialité et les sièges.
- Il s'agit d'un moteur de décision pur à réutiliser côté serveur ; il ne remplace pas encore les contrôles RLS ni un modèle persistant d'organisations, membres, départements, invitations et audit. Aucun droit réel n'est activé par ce seul module.

### 7. Réalisation, livraison et maintenance
- Ajout de `src/lib/merkora-core/realization-lifecycle.ts` : acceptation du devis par le client, paiement initial vérifié, démarrage administrateur, soumission de livraison, réception client, garantie corrective de 30 jours, maintenance facultative, suspension/reprise et annulation.
- Tests ajoutés sur les transitions et les rôles autorisés.
- Reste à connecter cette machine d'état à un stockage projet, à des jalons de paiement, aux tâches, aux pièces jointes, au procès-verbal de réception et au service de maintenance. Le code ne déclenche aucun paiement.

### 8. Vérification et documentation
- Les nouveaux tests sont ajoutés à côté des modules purs.
- CI GitHub Actions doit être validée sur le dernier SHA de la branche après la série de modifications.
- Les migrations IDP, dossier et GDJ n'ont pas été appliquées ; leurs smoke tests restent à exécuter sur une base jetable/isolée.
- Aucun merge, déploiement, paiement fournisseur ou changement de données de production.


## Point de reprise — 29 novembre 2026, Organisation et suivi client

- IDP : ajout de `/idp/suivi`, qui affiche au client ses demandes réellement transmises et les événements de statut. Les notes administratives privées ne sont pas exposées.
- Organisation : ajout de la migration additive `202611290006_organization_workspaces.sql` pour organisations, membres, départements, espaces, rattachements de projets et audit append-only.
- RLS activée sur chaque table ; les fonctions `is_org_member` et `is_org_admin` limitent l'accès par organisation.
- Les départements et espaces sont liés à leur organisation par clés étrangères composites ; les rattachements de projet ne peuvent pas pointer vers un espace d'une autre organisation.
- Le propriétaire initial est créé automatiquement et protégé contre la rétrogradation/suppression par les opérations ordinaires. Une seule adhésion propriétaire par organisation est imposée.
- Les droits de modification du journal d'audit sont retirés aux utilisateurs authentifiés ; seules les lectures autorisées sont exposées.
- Smoke test SQL ajouté dans `supabase/tests/organization_workspaces.sql`.
- L'interface de gestion Organisation, invitations, transfert de propriété, facturation des sièges supplémentaires et tests RLS multi-comptes restent à construire.
- Les migrations IDP et Organisation ont été durcies pour révoquer les privilèges par défaut avant d'accorder les droits précis. Aucune migration appliquée.


## Dernières précisions commerciales et tests — 29 novembre 2026

- Le moteur PCTD existant inclut désormais `expiresAt` et `validityDays: 15` dans chaque instantané de devis ; date invalide rejetée. Tests ajoutés.
- Le moteur de renouvellement refuse explicitement le cycle payant pour l'offre gratuite Découverte. Test ajouté.
- Les tests TypeScript et unitaires ont réussi sur le commit `a7cbb26` avant ces derniers ajustements ; une nouvelle CI est en cours sur le commit suivant.
- Les migrations Organisation et IDP révoquent explicitement les privilèges de table par défaut avant de réaccorder uniquement les droits nécessaires.
