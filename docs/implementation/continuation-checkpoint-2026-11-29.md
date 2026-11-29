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
