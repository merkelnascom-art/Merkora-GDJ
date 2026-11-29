# MerKora GDJ — Point de continuation du 29 novembre 2026

Ce document complète le journal historique d'exécution. Il constitue le point de reprise le plus récent et ne remplace pas les décisions métier déjà consignées.

## État du dépôt

- Dépôt : `merkelnascom-art/Merkora-GDJ`
- Branche de travail : `feature/merkora-wallet-drt-integration`
- Dernier commit CI vérifié : `6c61024d829f86a83b3d3b5c4aa7bd6c4c7f75d4`
- PR : [#82](https://github.com/merkelnascom-art/Merkora-GDJ/pull/82), ouverte et en brouillon.
- Branche cible : `feature/merkora-full-system-foundation`.
- La branche `main` n'a pas été modifiée pendant cette continuation.

## Vérification CI

Sur le dernier commit vérifié :
- **Quality checks**, run `46283713313` : succès complet (audit dépendances, TypeScript, tests unitaires, build de production, persistance lockfile).
- **Verify MerKora**, run `46283713243` : succès (TypeScript et tests unitaires).
- La séquence TDD du nouvel adaptateur PCTD a observé le test rouge attendu sur le commit `a82fe983548b18aa6d5347c5ed8bf4f0a8db96e7` (module absent), puis le test vert après ajout de `src/lib/merkora-core/quote-persistence.ts` au commit vérifié `991249d`.

Cette validation porte sur le code et le build. Elle ne constitue pas une validation d'intégration Supabase, de sécurité inter-comptes, de paiements réels ou de mise en production.

## État des huit chantiers

| Chantier | Socle préparé | Reste indispensable avant activation |
|---|---|---|
| 1. Catalogue | Sauvegarde locale-first, synchronisation cloud versionnée, parcours catalogue identifié | Reprise multi-appareil, conflits et restauration end-to-end |
| 2. IDP | Saisie, brouillon, transmission authentifiée, file admin, statuts, notes internes, suivi client, historique | Messagerie conseiller-client, pièces jointes, versions et validation explicite du dossier |
| 3. DRT | Synchronisation locale/cloud, contrôle optimiste de version, conservation locale en cas d'échec | Tests multi-appareils, restauration et parcours adaptatif complet |
| 4. PCTD / devis | Moteur tarifaire central, règles de calcul, validité de 15 jours, audit schéma existant et adaptateur testé pour transformer le calcul en devis versionné non publié | RPC transactionnelle, raccordement aux écrans admin/client, publication contrôlée, décision client et facturation |
| 5. GDJ / abonnements | Ledger et transferts préparés, crédits par origine, règles de plans et quotas documentées | Tests SQL isolés, recharges vérifiées, réservations/débits/restaurations, contrats persistés et quotas réellement appliqués |
| 6. Organisation | Modèle SQL préparé, rôles, périmètres, garde-fous et tests unitaires de permissions | Invitations, interface propriétaire, validation serveur des périmètres, sièges contractuels et tests RLS multi-comptes |
| 7. Réalisation | Machine d'état métier et tests unitaires | Persistance, tâches/jalons, paiements par étape, livrables, réception et garantie |
| 8. Qualité / exploitation | Guides, registre de décisions, smoke tests SQL, CI verte | Tests SQL sur base jetable, E2E, RLS, responsive/PWA, sauvegarde/restauration et revue opérationnelle |

## Audit Supabase PCTD

- Le schéma historique existe : `client_requests`, `client_quotes`, `client_quote_versions`, `client_quote_decisions`, `client_invoices`, `client_payment_declarations`, `client_payment_reviews` et `client_project_launches`.
- `client_quotes.request_id` est unique : les révisions doivent créer des versions successives dans le groupe de devis existant.
- Les versions publiées et les décisions client doivent être traitées comme append-only.
- L'audit est documenté dans `docs/implementation/pctd-existing-schema-audit-2026-11-29.md`.
- L'adaptateur pur est `src/lib/merkora-core/quote-persistence.ts`, testé par `src/lib/merkora-core/quote-persistence.test.ts`. Il conserve la séparation prestations MerKora / coûts externes / GDJ et laisse la version non publiée.
- Les migrations PCTD, IDP, GDJ et Organisation ne sont pas appliquées au projet Supabase actuel.

## Décisions et protections à conserver

- Ne pas fusionner la PR #82 sans validation explicite.
- Ne pas appliquer les migrations préparées sur le projet Supabase réel sans validation explicite.
- Ne pas réinitialiser, supprimer ou écraser les données existantes.
- Ne pas déployer en production sans validation explicite.
- Ne pas connecter de fournisseur de paiement, débiter un portefeuille ou activer le renouvellement automatique.
- Ne pas inventer les règles commerciales encore ouvertes : frais de transfert GDJ, bonus annuel, prix des sièges Organisation et parrainage.
- Les crédits GDJ sont des crédits internes, pas de l'argent retirable.
- Conserver le moteur PCTD existant comme source unique de calcul ; ne pas créer un second calculateur.

## Prochaine tranche

1. Créer un environnement Supabase isolé pour tester les migrations et les RPC. Le tarif retourné pour une branche de développement est de `0,01344 par heure` ; demander une confirmation explicite avant de créer cette branche.
2. Ajouter une RPC transactionnelle de création de brouillon PCTD qui réutilise le groupe de devis existant, ajoute une version et lie l'évaluation PCTD en une transaction.
3. Ajouter l'écran admin pour composer et enregistrer un devis depuis une demande client ; garder la publication comme action séparée.
4. Ajouter la lecture client de la version publiée, l'acceptation/refus et le parcours de facture/paiement déjà présent.
5. Étendre le même niveau de tests aux abonnements, Organisation, réalisation et IDP.
6. Faire une session de test fonctionnel avec le propriétaire sur l'environnement isolé avant toute décision de fusion/déploiement.

## Limite de continuité

Les workflows GitHub Actions déjà déclenchés peuvent continuer côté GitHub même si l'application mobile est fermée. Les modifications qui nécessitent une session ChatGPT et des actions d'outils ne sont pas garanties de continuer après fermeture de la conversation. Ce point de continuation doit donc être mis à jour à chaque lot vérifié.


## Ajout recharge manuelle GDJ — 29 novembre 2026

- Modèle métier pur ajouté : `src/lib/merkora-core/wallet-top-up.ts` et tests `wallet-top-up.test.ts`.
- Le calcul de recharge suit le taux déjà retenu de 4 GDJ par FCFA et le minimum de 250 FCFA. Une référence opérateur ou une photo est exigée ; une demande reste `pending_review` et ne crédite jamais le portefeuille.
- Formulaire client ajouté sur `/account/wallet` : Celtiis `0192023534`, MTN `0197731270`, choix du montant, conversion visible, référence ou reçu image privé (JPG/PNG/WebP, 5 Mo maximum), suivi des demandes.
- API authentifiée ajoutée : `POST/GET /api/wallet/topups`. Le reçu est téléversé dans le bucket privé prévu ; l'API ne confirme aucun paiement externe.
- File admin ajoutée : `/admin/wallet/recharges`. L'administrateur consulte la référence et le reçu via un lien signé temporaire, puis approuve ou refuse avec motif. L'approbation appelle la fonction de crédit GDJ et la mise à jour de la demande dans une même transaction Postgres ; les demandes déjà traitées ne peuvent pas être approuvées une seconde fois.
- Ébauche SQL additive et politiques RLS/Storage/RPC : `docs/implementation/wallet-topups-schema.sql.draft`. Elle n'est volontairement pas appliquée au projet réel et doit être convertie en migration numérotée avec la Supabase CLI avant activation.
- Aucun moyen de paiement automatique n'est connecté. Le paiement doit être vérifié manuellement sur l'opérateur ; la photo seule ne déclenche jamais le crédit.
- Un premier contrôle TypeScript du composant historique a détecté des séquences de retours à la ligne littérales. Après correction, les workflows **Verify MerKora** `46285022664` et **Quality checks** `46285022738` ont réussi sur le commit `6c61024d829f86a83b3d3b5c4aa7bd6c4c7f75d4`.
- Aucun changement de `main`, aucune migration appliquée, aucun déploiement ou paiement réel.


## Vérification du lot recharge manuelle

- **Verify MerKora** `46285022664` : succès.
- **Quality checks** `46285022738` : succès complet.
- Ces workflows valident TypeScript, tests unitaires, audit dépendances et build de production sur le commit `6c61024d829f86a83b3d3b5c4aa7bd6c4c7f75d4`.
- Le schéma recharge reste un script de conception dans `docs/implementation/wallet-topups-schema.sql.draft`, pas une migration Supabase activée. L'interface et les API attendent donc l'installation de cette migration pour fonctionner avec une base réelle.


## Lot de finalisation GDJ — 29 novembre 2026

- Migrations additives préparées :
  - `202611290007_gdj_wallet_operations.sql` : débit direct idempotent, réservation, règlement d'une réservation, libération en cas d'échec/annulation et restauration compensatoire réservée à l'administration/backend.
  - `202611290008_gdj_wallet_topups.sql` : demandes de recharge Celtiis/MTN, preuve privée, file d'administration et validation atomique du crédit après contrôle humain.
- Smoke tests SQL en lecture seule ajoutés : `supabase/tests/gdj_wallet_operations.sql` et `supabase/tests/gdj_wallet_topups.sql`.
- La soumission de recharge utilise une clé idempotente produite par le formulaire. Après une réponse réseau incertaine, le formulaire actif conserve la même clé et verrouille les données de la tentative ; le serveur retrouve la demande existante au lieu d'en créer une seconde. Cette conservation est limitée à la session du formulaire et n'est pas encore une reprise garantie après fermeture/rechargement de la page.
- Les reçus utilisent un chemin privé stable par tentative. Une relance réutilise le même fichier ; un échec réseau ne supprime plus une preuve qui pourrait déjà être liée à une demande créée.
- Le document SQL de conception a été marqué comme remplacé par la migration numérotée 008.
- Les migrations restent non appliquées au projet Supabase connecté. Les smoke tests SQL n'ont pas été exécutés faute d'un environnement Supabase local/jetable disponible et autorisé. Aucune branche Supabase payante n'a été créée.
- La confirmation du prix et le débit automatique doivent encore être raccordés à chaque action payante PCTD/DRT. Les primitives transactionnelles du portefeuille sont prêtes, mais elles ne doivent pas être présentées comme un parcours de facturation déjà activé.
- CI du commit précédent au présent ajout : à recontrôler sur le dernier SHA après le dernier commit de documentation.
- Aucune fusion, aucun déploiement, aucune modification de `main`, aucune modification de données Supabase réelles.


### Vérification finale du lot GDJ
- Commit de tête contrôlé : `f897210862c6c7b6359da251d4de029bcd6e05fa`.
- **Verify MerKora** run `46286362020` : succès.
- **Quality checks** run `46286361995` : succès, incluant audit dépendances, TypeScript, tests unitaires et build de production.
- Les tests SQL smoke `gdj_wallet_operations.sql` et `gdj_wallet_topups.sql` sont présents mais n'ont pas été exécutés : le dépôt ne contient pas de configuration locale Supabase et aucun environnement local/jetable n'a été démarré.
- Les migrations 007 et 008 sont des scripts préparés dans le dépôt ; elles doivent encore être recréées/validées dans un espace local avec la Supabase CLI, puis appliquées et testées uniquement sur un environnement isolé autorisé. Elles ne sont pas activées sur le projet réel.
- Les recharges manuelles sont donc prêtes côté interface/API et schéma proposé, mais ne peuvent pas créditer un vrai portefeuille tant que la migration n'a pas été validée et appliquée.
- Les opérations de débit/réservation/libération/restauration sont codées au niveau RPC, mais aucune prestation payante n'est encore branchée sur une grille de prix serveur et une confirmation client de bout en bout.


## Modèle unifié de paiement des factures en GDJ — 29 novembre 2026

- Décision produit confirmée : le devis et la facture affichent le total client en GDJ, avec l'équivalent FCFA. Le portefeuille GDJ est l'unique moyen de régler une facture de projet.
- Le FCFA sert uniquement à recharger le portefeuille au taux de 4 GDJ par FCFA. Si le solde est insuffisant, le client recharge uniquement le complément nécessaire ; aucun paiement mixte GDJ + FCFA sur une même facture.
- Le moteur PCTD conserve `totalGdj` comme sous-total des prestations MerKora et ajoute `customerTotalGdj` calculé sur le total client complet, y compris les coûts externes/hébergement. Le snapshot versionné distingue désormais les deux montants.
- Nouveau modèle pur `src/lib/merkora-core/gdj-invoice-payment.ts` et tests : facture 100 % GDJ, solde restant, complément FCFA minimal, arrondi au pas de recharge de 1 FCFA (4 GDJ), facture déjà payée/non payable et précision de 0,5 GDJ.
- Nouvelle page client `/account/invoices` et API `GET /api/client/invoices`, `POST /api/client/invoices/[invoiceId]/pay`. L'API ne reçoit aucun montant du navigateur : elle demande au RPC serveur de calculer et débiter le montant exact de la facture. Le client peut ouvrir son portefeuille pour recharger le complément.
- Contrat SQL de conception ajouté dans `docs/implementation/gdj-invoice-checkout.sql.draft` : génération de facture depuis un devis accepté, paiement atomique en GDJ, reçu unique et outbox durable pour le handoff vers la Fabrique.
- Le SQL est un brouillon de conception, pas une migration. Le dépôt ne contient pas la CLI Supabase ni `supabase/config.toml` dans cet environnement ; aucune migration n'a été appliquée et aucune branche Supabase payante n'a été créée.
- Le raccordement complet reste à faire : acceptation du devis et génération automatique de facture dans une seule transaction, conversion du brouillon SQL en migration CLI, raccordement de l'outbox au worker/factory existant, puis vérification CI et tests locaux gratuits. Aucun paiement GDJ de facture n'est actif en production à ce stade.
- CI sur le commit `b70e450312e99595b76081aca63ed16164936def` : Verify MerKora réussi et Quality checks réussi. Les modifications ultérieures du helper de précision, de l'API et du lien de recharge doivent recevoir leur propre run complet.
- Aucun merge, aucun déploiement, aucune modification de `main`, aucune migration ou donnée Supabase réelle modifiée.


### Mise à jour après raccordement client devis/factures — 18:25 UTC

- Page client `/account/quotes` et API de lecture des versions publiées ajoutées. L'acceptation appelle `pctd_accept_quote_and_create_invoice`, conçu pour enregistrer l'accord et créer la facture dans une seule transaction.
- Page client `/account/invoices` et API de paiement ajoutées. Le montant n'est jamais accepté depuis le navigateur : l'API transmet uniquement l'identifiant de facture et une clé d'idempotence au RPC `gdj_pay_client_invoice`.
- La vue facture affiche le total en GDJ, l'équivalent FCFA, le solde disponible, le reçu et le statut de transmission à la Fabrique. En cas de solde insuffisant, elle affiche le complément à recharger et renvoie vers le portefeuille.
- Le minimum de recharge de 250 FCFA est appliqué au calcul du complément ; le surplus de GDJ reste dans le portefeuille. La précision de 0,5 GDJ du ledger est supportée.
- Le brouillon SQL inclut maintenant l'acceptation exacte d'une version de devis, la création de facture, le débit idempotent, le reçu unique et une outbox de handoff durable.
- La page de composition/publication des devis côté administrateur et le mapping automatique du dossier DRT/IDP vers les lignes PCTD ne sont pas encore raccordés. Les recharges Celtiis/MTN restent soumises à validation manuelle tant qu'aucune confirmation fournisseur fiable n'est intégrée.
- L'outbox enregistre l'événement de paiement mais n'est pas encore connectée au worker de la Fabrique. Le lancement automatique réel attend le raccordement du worker et la vérification des validations, du consentement et du dossier de construction.
- CI sur le commit code `80a2d3074b8ab3fcc70dc8ea5a80a9b147d6185b` : **Verify MerKora run 46295057457 réussi** et **Quality checks run 46295057455 réussi** (audit dépendances, TypeScript, tests unitaires et build production).
- Le contrat SQL reste un brouillon documentaire, pas une migration exécutable. Aucune migration n'a été appliquée à Supabase réel ; aucune branche Supabase payante, aucun merge, aucun déploiement et aucune modification de `main`.


### Mise à jour PCTD administrateur et publication — 18:32 UTC

- Espace administrateur `/admin/pctd/quotes` ajouté, accessible depuis le panneau PCTD. Il liste les demandes `client_requests`, permet de structurer le périmètre, sélectionne le parcours et le mode commercial, puis demande au moteur PCTD de calculer avec les tarifs actifs côté serveur.
- API `POST /api/admin/pctd/quotes/draft` : le navigateur transmet des lignes de périmètre, jamais des prix ; le serveur charge les règles tarifaires actives, calcule et demande une persistance atomique du brouillon.
- API `POST /api/admin/pctd/quotes/[versionId]/publish` : publication par insertion d'une nouvelle version immuable. Les brouillons provisoires ne sont pas publiables.
- Le contrat SQL brouillon inclut désormais `pctd_save_quote_draft` et `pctd_publish_quote_draft`, en plus de l'acceptation client, de la création de facture, du paiement GDJ et de l'outbox.
- Les modes de facturation des règles tarifaires sont désormais respectés par le moteur : `included` ne facture pas, `manual_review` reste provisoire, les règles facturables alimentent le calcul.
- Limite actuelle de l'espace admin : il utilise `payload.pctdScopeItems` si présent, sinon il expose un éditeur JSON de périmètre. Le mapping automatique complet du dossier DRT/IDP vers les lignes PCTD reste à réaliser ; l'exemple prérempli est un modèle, pas une proposition tarifaire officielle.
- Le worker de la Fabrique n'est pas encore raccordé à l'outbox. Le paiement GDJ et la création de l'événement sont conçus ensemble, mais le déclenchement réel du worker attend la réconciliation avec les fondations Factory existantes et les prérequis d'autorisation. Aucun Sandbox Vercel payant n'a été lancé.
- CI sur le commit `81296ef36cef960ef0d4afd360663df98f5d755a` : **Verify MerKora run 46295654396 réussi** et **Quality checks run 46295654316 réussi** (audit dépendances, TypeScript, 541 tests et build production).
- SQL toujours en brouillon documentaire ; aucune migration exécutée. Aucune modification Supabase réelle, aucune branche payante, aucun merge et aucun déploiement.


### Vérification complémentaire du parcours PCTD → facture GDJ — 18:42 UTC

- Correction du brouillon SQL : délimiteurs PL/pgSQL de `pctd_accept_quote_and_create_invoice` corrigés ; le traitement mémorise désormais explicitement si une décision `accepted` existait avant la lecture de la facture, afin qu'une reprise ne tente pas d'insérer une seconde décision.
- Correction de sécurité fonctionnelle de l'espace admin PCTD : suppression de la ligne tarifaire fictive préremplie. Une demande sans `payload.pctdScopeItems` reste vide et affiche qu'il faut structurer le vrai périmètre avant tout calcul. Aucun devis ne doit partir d'un module inventé.
- Ajout de tests de contrat statiques sur le SQL de facturation : délimiteurs, reprise de l'acceptation, vérification du devis, ordre débit → reçu → facture acquittée → outbox, sauvegarde et publication de devis.
- CI fraîche sur le commit `22abeffba6277c978b9ff6f1de48b952d8484ee7` : **Quality checks run 46296410896 réussi** et **Verify MerKora run 46296410934 réussi** ; **83 fichiers de tests, 546 tests réussis**, TypeScript, audit dépendances et build production.
- La vérification ci-dessus porte sur le code et les tests automatisés. Le contrat SQL de facturation reste un fichier `.draft` et n'a pas été exécuté contre PostgreSQL/Supabase ; les RPC appelés par les pages ne sont donc pas encore activés sur la base.
- Le workflow et le worker de Fabrique existent dans la branche distincte `feature/merkora-factory-unified-runtime`, pas dans la base de la PR #82. Cette branche est fortement divergente (plus de 600 commits de chaque côté) et le worker dépend d'un Vercel Sandbox et d'une confirmation de coût. Il n'a pas été fusionné ni raccordé à l'outbox GDJ pour éviter d'introduire un grand changement ou une dépense non autorisée.
- Le paiement GDJ crée donc, dans le contrat SQL prévu, une entrée outbox `pending`; il ne déclenche pas encore réellement la Fabrique dans cette PR.
- Aucun test n'a touché au solde, aux factures, aux recharges ou à d'autres données réelles. Aucun environnement payant, merge, déploiement ou changement de `main`.


## Validation réelle du socle GDJ et registre PCTD — 29 novembre 2026, 18:50 UTC

- Projet Supabase vérifié en lecture seule avant intervention : projet MerKora GDJ tvwkickjtqjqwoiidmxj (ne pas confondre avec WALL Trade). Historique antérieur intact ; aucune migration GDJ ni PCTD n'était enregistrée.
- Migrations additives appliquées avec succès via Supabase MCP, sans reset ni suppression :
  - gdj_wallet_core : comptes portefeuille, registre append-only, transferts, RLS, provisioning de portefeuilles pour les comptes Auth existants.
  - gdj_wallet_credits : crédits contrôlés, sources, idempotence, références anti-doublon.
  - gdj_wallet_operations : dépense, réservation, règlement, libération et restauration compensatoire.
  - gdj_wallet_topups : demandes Celtiis/MTN, preuves privées, file admin et approbation/refus atomiques.
  - pctd_tariff_registry : règles tarifaires, historique des tarifs et évaluations PCTD.
- Le SQL a d'abord été exécuté dans une transaction de validation suivie d'un rollback. Les smoke tests SQL de structure/RLS/grants ont tous réussi. Les scripts de tests ont été corrigés : apostrophes échappées dans la migration des crédits, condition de libération alignée sur l'agrégation du ledger et signature exacte du RPC de recharge.
- Test transactionnel de comportement exécuté avec deux utilisateurs temporaires créés puis annulés dans la même transaction : provisioning automatique, crédit de test via service role, débit idempotent, réservation, règlement partiel, libération du reste, transfert de 100 GDJ avec frais de 15 GDJ, soumission/rejeu d'une recharge MTN de 250 FCFA, solde final attendu de 735 GDJ et refus d'une dépense excédentaire. Le test a réussi et la transaction a été annulée.
- Vérification post-application : 4 comptes GDJ pour 4 utilisateurs Auth ; 0 écriture ledger, 0 crédit, 0 demande de recharge ; bucket de preuve présent et privé. Aucun solde n'a été crédité et aucune recharge réelle n'a été déclarée.
- Les quatre smoke tests SQL GDJ ont ensuite été rejoués en lecture seule sur le schéma réellement installé : succès. Les migrations apparaissent dans l'historique Supabase avec leurs noms et horodatages.
- Le registre PCTD a été testé avec le brouillon de checkout dans une transaction annulée : le SQL compile et le test de contrat facture passe lorsque le registre PCTD est présent. Le brouillon docs/implementation/gdj-invoice-checkout.sql.draft n'a pas été appliqué : les RPC d'acceptation de devis, création de facture, paiement GDJ et outbox Fabrique ne sont donc pas encore actifs.
- État de données après les tests : aucun utilisateur temporaire, aucune ligne ledger/crédit/recharge de test. Les comptes GDJ vides sont les enveloppes de portefeuille attendues pour les 4 comptes Auth déjà existants.
- Conseillers Supabase : avertissement sur 13 fonctions SECURITY DEFINER accessibles aux utilisateurs authentifiés ; ces RPC sont prévues comme points d'entrée et contiennent des contrôles d'identité/propriété ou d'administration, et les smoke tests vérifient leurs droits. L'avertissement Auth sur la protection des mots de passe compromis reste à traiter dans les paramètres Auth. L'audit performance signale aussi plusieurs clés étrangères non indexées (certaines historiques, certaines nouvelles) et des index encore inutilisés ; à revoir avec le trafic réel.
- CI sur le commit de tête a09dbe7bd39ab825ab410abeeb41326caf4eafed : Verify MerKora run 46297245897 et Quality checks run 46297245900 réussis.
- PR #82 reste ouverte et en brouillon. Aucun merge, aucun déploiement, aucune modification de main, aucun Sandbox Vercel et aucune dépense payante.



## Consolidation commerciale PCTD — politique de protection

- Document de référence ajouté : `docs/architecture/pctd-commercial-protection-policy.md`.
- Il formalise la protection du prix après acceptation d'une version précise, l'absence de supplément sans accord, la correction gratuite des erreurs de réalisation, le traitement distinct des évolutions, et la conservation append-only des versions/décisions.
- Il distingue les devis standard, complexes et exceptionnels, et décrit les ajustements de budget par simplification, retrait d'options, alternative moins coûteuse ou réalisation par phases.
- Toute remise administrative doit être justifiée, chiffrée, attribuée à un auteur et validée séparément ; elle ne modifie jamais le registre officiel des tarifs.
- Les seuils de complexité, plafonds/autorités de remise, règles de cumul et conditions détaillées de paiement par phase restent ouverts : aucune valeur par défaut n'a été inventée.
- Cette tranche est documentaire uniquement. Aucun calculateur, écran, RPC, migration, donnée Supabase, paiement, fusion ou déploiement n'a été modifié.
- Prochaine étape d'implémentation : traduire ces invariants en tests comportementaux puis dans le modèle de version/devis et les contrôles de publication/acceptation, sans changer le schéma avant audit et validation isolée.


## Reprise sans environnement payant — 29 novembre 2026

- Travail effectué sur `feature/merkora-wallet-drt-integration`, sans fusion, déploiement, modification de `main`, ni écriture sur la base Supabase réelle.
- Contrat SQL de facturation enrichi dans `docs/implementation/gdj-invoice-checkout.sql.draft` :
  - versions de devis et décisions client protégées contre UPDATE/DELETE (historique append-only) ;
  - publication, acceptation et création de devis sérialisées par verrouillage du groupe de devis ;
  - facturation admin bloquée si le snapshot PCTD n'autorise pas l'acceptation ;
  - un devis déjà accepté reste payable selon son snapshot contractuel, même si sa date d'affichage expire ou qu'une version ultérieure est créée ;
  - validation stricte des totaux XOF/GDJ du snapshot avant débit ;
  - création atomique du lancement commercial `client_project_launches` et de l'outbox après le débit GDJ, avec idempotence et contrôle de conflit sur la demande ;
  - les reprises de paiement relisent désormais le statut réel de l'outbox au lieu de retourner systématiquement « pending ».
- Tests de contrat ajoutés dans `src/lib/merkora-core/gdj-invoice-sql-contract.test.ts` pour l'immutabilité, la sérialisation publication/acceptation, le snapshot accepté et le lancement commercial.
- Commits de cette reprise : `48ca99328ad0b0914dcdc2f268b383dff1360918`, `df3d2c3a538e7ce53f5b86a42dc9c6ebe7477db1`, `27ad4d989691c0a5cf636189bdcc10f8cd4cdccc`, `e1452e4a18e65d6e031c84deafc62fe7c8ba75e2`, `425175a93a3e22fc3a0d613899cdfc55ec666f15`.
- Limites de vérification : la CLI Supabase n'est pas installée dans l'environnement local disponible ; le dépôt n'a pas pu être cloné depuis GitHub depuis cet environnement réseau. Aucun test Vitest ni PostgreSQL n'a donc été exécuté après ces changements. Les tests sont ajoutés mais non déclarés passants.
- Le SQL demeure un `.draft` : il n'a pas été converti par `supabase migration new`, n'a pas été appliqué et les RPC de facture/paiement/outbox ne sont pas actifs sur le projet réel.
- Raccordement restant à finaliser : l'outbox enregistre maintenant le lancement commercial attendu par le worker, mais aucun consommateur ne déclenche encore automatiquement le workflow GitHub. Le worker déployé exige un `project_factory_job` déjà créé, un plan versionné dont les empreintes correspondent, les approbations admin `admin_review` et `execution_authorization`, et le lancement commercial confirmé. Le workflow GitHub est déclenché par `workflow_dispatch` et exécute un Vercel Sandbox ; son déclenchement n'a pas été tenté pour éviter des frais. La fonction Edge déployée ne fait pas confiance à la branche wallet actuelle pour son identité GitHub OIDC.
- Prochaine étape sûre : générer la migration avec la Supabase CLI dans un environnement gratuit disponible, l'exécuter sur PostgreSQL local, compléter les tests comportementaux réels, puis concevoir un dispatch explicite et autorisé de la Fabrique qui respecte les approbations et les coûts. Ne pas appliquer au projet Supabase réel sans validation séparée.


### CI après correction du contrat SQL — 29 novembre 2026
- Commit code contrôlé : `0b46f156e4c023bef980fe475c79ba8832029cbd`.
- **Quality checks** run `46302244612` : succès, **83 fichiers de tests / 549 tests réussis**.
- **Verify MerKora** run `46302244624` : succès, audit dépendances, TypeScript, tests unitaires et build de production réussis.
- Les deux défauts de tests détectés au premier passage ont été corrigés : balise dollar-quote nommée pour le trigger d'historique, assertions alignées sur les comparaisons strictes `IS DISTINCT FROM`.
- Cette CI valide le code TypeScript et les tests de contrat statique ; elle ne valide pas l'exécution PostgreSQL du brouillon SQL, qui reste non migré et non appliqué.
