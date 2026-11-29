# Portefeuille GDJ — schéma et sécurité

## Objectif de cette tranche

Préparer un socle persistant pour les portefeuilles GDJ sans toucher à la base Supabase réelle. La migration est un fichier versionné dans le dépôt ; elle n'a pas été appliquée.

## Tables ajoutées

### `gdj_wallet_accounts`

- Un compte de portefeuille par utilisateur authentifié.
- Identifiant UUID interne et numéro de portefeuille unique généré.
- Statuts `active`, `frozen`, `closed`.
- La suppression d'un compte utilisateur anonymise le lien propriétaire (`user_id = null`) sans effacer le portefeuille ni son historique.
- Un portefeuille est créé à l'inscription ; les comptes déjà existants reçoivent un portefeuille vide lors de l'application de la migration.
- La création du portefeuille ne crédite aucun GDJ.

Le numéro généré utilise actuellement un identifiant opaque préfixé `GDJ-`. Ce format technique n'est pas une décision de marque irréversible ; il devra être vérifié dans l'interface avant l'ouverture publique.

### `gdj_wallet_transfers`

- Enregistre les deux parties d'un transfert dans une seule opération.
- Conserve le montant envoyé et les frais séparément, en demi-GDJ entiers.
- La clé d'idempotence est unique.
- Le montant envoyé est un nombre entier de GDJ, au minimum 10 GDJ.
- Les frais suivent la règle confirmée : `floor(montant / 10) × 1,5 GDJ`.
- Un transfert vers son propre portefeuille est interdit.

### `gdj_wallet_ledger`

- Registre append-only.
- Montants stockés en demi-GDJ entiers afin de représenter exactement 1,5 GDJ.
- Une seule écriture par portefeuille et par opération.
- Les transferts ont une écriture sortante (montant + frais) et une écriture entrante (montant exact reçu).
- Les réservations, dépenses, libérations et restaurations disposent de champs dédiés.
- Les écritures et transferts ne peuvent pas être modifiés ou supprimés ; les corrections futures devront être compensatoires.

## Origine des crédits

La migration complémentaire `202611290003_gdj_wallet_credits.sql` ajoute un registre des crédits entrants avec une origine explicite : bienvenue, recharge achetée, promotion, abonnement, parrainage ou ajustement administrateur.

- Chaque crédit possède une clé idempotente unique.
- Le motif est obligatoire. Le bonus de bienvenue est limité à 2 000 GDJ une seule fois par portefeuille. Une recharge achetée doit être d'au moins 1 000 GDJ, respecter 4 GDJ par FCFA et porter une référence de paiement unique vérifiée. Un crédit d'abonnement exige une référence d'événement unique.
- L'écriture de crédit et l'écriture correspondante du ledger sont créées dans la même transaction.
- Seul l'administrateur MerKora authentifié ou le service backend peut créer un crédit.
- Le client ne peut que consulter ses crédits et son ledger.
- L'administration dispose d'un historique dédié des 50 dernières attributions, avec nom du profil, portefeuille, origine, montant, motif et référence.
- Le montant de parrainage reste bloqué dans le RPC tant que la récompense officielle n'est pas confirmée.
- Aucun bonus de bienvenue, d'abonnement ou promotionnel n'est automatiquement attribué par cette migration.

Le résumé expose les totaux cumulés crédités par origine. Ces totaux historiques ne doivent pas être présentés comme le solde disponible par origine : la ventilation des dépenses entre catégories reste à concevoir.

## Opérations actuellement préparées

### Recherche du destinataire

`gdj_lookup_wallet_recipient(wallet_number)` exige une session authentifiée et ne retourne que le numéro et le nom public du profil. Elle ne révèle ni adresse e-mail ni autres données personnelles. Le transfert est bloqué si le profil n'a pas de nom public renseigné.

### Transfert atomique

`gdj_transfer_gdj(wallet_number, amount_gdj, idempotency_key)` :

1. Vérifie l'authentification et les paramètres.
2. Identifie les deux portefeuilles.
3. Empêche l'auto-transfert.
4. Verrouille les deux lignes de portefeuille dans un ordre déterministe.
5. Rejoue une opération déjà achevée si la clé idempotente et les paramètres correspondent.
6. Calcule le solde disponible à partir du ledger.
7. Vérifie que l'expéditeur peut payer le montant et les frais.
8. Inscrit le transfert et ses deux écritures dans la même transaction SQL.

Les opérations concurrentes sur un même portefeuille sont sérialisées par verrouillage. Une clé idempotente réutilisée pour un autre transfert est rejetée.

## Sécurité

- RLS activé sur les trois tables.
- Un utilisateur ne peut lire que son propre portefeuille et son ledger.
- Un transfert est visible aux deux participants.
- Les clients authentifiés n'ont aucun droit direct d'insertion, modification ou suppression.
- Les mutations passent par des RPC contrôlées.
- Les RPC sont refusées aux utilisateurs anonymes.
- Les écritures du ledger et les transferts sont protégés par des triggers d'immutabilité.
- Les fonctions sensibles utilisent `SECURITY DEFINER` avec `search_path = ''` et contrôlent explicitement `auth.uid()`.

## Limites de cette tranche

Cette migration ne met pas encore en place :
- les recharges et la confirmation des paiements FCFA ;
- le bonus de bienvenue et les crédits promotionnels ;
- les crédits par abonnement et parrainage ;
- les débits de devis/prestations ;
- les réservations, libérations et restaurations par RPC ;
- la recharge et l'historique complet/paginé ;
- les notifications, contrôles anti-fraude et outils administrateur.

Ces opérations doivent être ajoutées séparément avec leurs propres clés d'idempotence, validations et tests. Aucun crédit ne doit être créé à partir d'une simple déclaration client de paiement.

## API et interface préparées

- \`GET /api/wallet\` appelle le RPC de synthèse authentifié.
- \`POST /api/wallet/recipient\` vérifie l'identité publique du destinataire.
- \`POST /api/wallet/transfers\` appelle le transfert idempotent après validation des paramètres.
- \`/account/wallet\` affiche le solde masquable, l'équivalent FCFA, les transferts et les 50 dernières écritures.
- Le formulaire affiche le nom du destinataire, le montant reçu, les frais et le total débité avant confirmation.
- En cas de réponse réseau incertaine, le navigateur conserve la même clé idempotente pour une nouvelle tentative.
- Tant que la migration n'est pas appliquée, l'interface indique que le portefeuille n'est pas activé ; aucun solde fictif n'est affiché.

## Migration et vérification

- Migrations préparées : `supabase/migrations/202611290002_gdj_wallet_core.sql` et `supabase/migrations/202611290003_gdj_wallet_credits.sql`.
- Smoke tests SQL préparés : `supabase/tests/gdj_wallet_core.sql` et `supabase/tests/gdj_wallet_credits.sql`.
- Le test SQL doit être exécuté sur une base locale ou une branche Supabase isolée après application de la migration.
- La migration n'a pas été appliquée au projet Supabase connecté.
- Aucune donnée réelle n'a été modifiée.
