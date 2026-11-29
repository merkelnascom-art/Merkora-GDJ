# Architecture proposée — Portefeuille GDJ

**Statut : conception technique proposée — non déployée**  
**Date : 29 novembre 2026**  
**Projet Supabase :** `tvwkickjtqjqwoiidmxj`

Ce document prépare la persistance du portefeuille. Il ne constitue pas une migration SQL et ne modifie pas la base existante. Le relevé Supabase consulté le 29 novembre 2026 ne contient actuellement aucune table `gdj_wallet_*`.

## 1. Règles métier confirmées

- 1 000 GDJ correspondent à 250 FCFA, soit **4 GDJ par FCFA**.
- Recharge minimale : 250 FCFA, soit 1 000 GDJ.
- Bonus de bienvenue : 2 000 GDJ, une seule fois par compte éligible.
- Les GDJ n'expirent pas et ne sont pas convertibles en espèces ni retirables.
- Frais de transfert : `floor(montant envoyé / 10) × 1,5 GDJ`.
- Exemples : 10–19 GDJ → 1,5 GDJ ; 20–29 GDJ → 3 GDJ ; 50–59 GDJ → 7,5 GDJ.
- Le destinataire reçoit exactement le montant envoyé ; les frais sont débités en supplément chez l'expéditeur.
- Transfert minimum : 10 GDJ ; aucun plafond quotidien n'est défini.
- **Le montant envoyé doit rester entier en GDJ** tant que les transferts fractionnaires ne sont pas explicitement validés.
- Les soldes doivent toutefois accepter les demi-GDJ pour représenter exactement les frais de 1,5 GDJ.
- Les crédits doivent conserver leur origine : bienvenue, achat/recharge, abonnement, promotion, parrainage, transfert reçu ou restauration.
- Les opérations financières doivent être idempotentes, atomiques et auditables. Aucune double dépense, aucun solde négatif, aucune suppression de l'historique.

## 2. Points qui restent à confirmer

| Sujet | État | Conséquence |
|---|---|---|
| Montant de la récompense de parrainage | À confirmer : 500 ou 1 000 GDJ par bénéficiaire | Aucun montant ne doit être crédité avant validation |
| Cumul parrainage + bonus de bienvenue | À confirmer | Ne pas supposer le cumul |
| Format du numéro de portefeuille | À définir | Le numéro doit être unique, non devinable et non réattribué |
| Transferts fractionnaires | À confirmer | Le RPC doit refuser les montants non entiers |
| Priorité de consommation entre origines de crédits | À définir | Les origines sont conservées, mais aucune priorité de dépense n'est imposée ici |
| Portefeuilles d'organisation | À définir | Première version proposée : un portefeuille par compte utilisateur |
| Fournisseur et parcours de paiement réel | À définir | Aucun crédit automatique sans confirmation serveur du paiement |
| Durée légale de conservation après suppression de compte | À valider | L'historique financier ne doit pas être effacé avec le compte |

## 3. Modèle de données proposé

### 3.1 `gdj_wallet_accounts`

Un portefeuille par compte utilisateur pour la première version.

Champs proposés :
- `id uuid primary key`
- `owner_user_id uuid` — référence vers `auth.users`, avec stratégie d'anonymisation à définir
- `wallet_number text unique not null`
- `status text` — actif, gelé ou fermé
- `created_at`, `updated_at`

Le numéro de portefeuille est un identifiant de transfert ; il ne doit jamais être utilisé comme secret d'authentification.

### 3.2 `gdj_wallet_operations`

Une opération logique, avec clé d'idempotence.

Champs proposés :
- `id uuid primary key`
- `initiating_wallet_id uuid`
- `idempotency_key uuid`
- `operation_type text`
- `status text`
- `actor_user_id uuid nullable`
- `metadata jsonb` — données minimales, sans secret de paiement
- `created_at`, `completed_at`

Contrainte : unicité de `(initiating_wallet_id, idempotency_key)`.

### 3.3 `gdj_wallet_ledger`

Journal append-only, source de vérité des soldes.

Champs proposés :
- `id uuid primary key`
- `wallet_id uuid not null`
- `operation_id uuid not null`
- `entry_type text` — crédit, dépense, réservation, libération, dépense réservée, restauration, transfert entrant, transfert sortant, frais de transfert
- `amount_gdj numeric(18,1) not null` — montant positif, précision au demi-GDJ
- `credit_origin text nullable` — bienvenue, acheté, abonnement, promotion, parrainage, transfert, restauré
- `reference_id uuid nullable`
- `created_by uuid nullable`
- `created_at timestamptz`

Contraintes proposées :
- Montant strictement positif et multiple de 0,5 GDJ.
- Unicité de `(operation_id, wallet_id, entry_type)` pour empêcher la duplication d'une écriture.
- Interdiction des UPDATE et DELETE pour les rôles applicatifs.
- Toute correction passe par une écriture compensatrice ; aucune ancienne ligne n'est réécrite.

Les débits ne suppriment pas l'origine des crédits. La première version peut afficher les origines dans l'historique sans imposer une priorité de consommation par origine.

### 3.4 `gdj_wallet_transfers`

Champs proposés :
- `id uuid primary key`
- `operation_id uuid unique not null`
- `sender_wallet_id uuid not null`
- `recipient_wallet_id uuid not null`
- `amount_gdj numeric(18,1) not null` — contrainte supplémentaire : montant entier et minimum 10
- `fee_gdj numeric(18,1) not null` — frais calculés côté serveur
- `status text`
- `created_at`, `completed_at`

Le transfert doit créer, dans une seule transaction :
1. une écriture `transfer_out` chez l'expéditeur ;
2. une écriture `transfer_fee` chez l'expéditeur ;
3. une écriture `transfer_in` chez le destinataire.

Le montant `transfer_in` est strictement égal au montant envoyé. Les frais ne sont jamais déduits du montant reçu.

### 3.5 `gdj_wallet_reservations`

Réservation temporaire des crédits pour les traitements longs.

Champs proposés :
- `id uuid primary key`
- `wallet_id uuid not null`
- `operation_id uuid not null`
- `amount_gdj numeric(18,1) not null`
- `status text` — réservé, libéré ou consommé
- `created_at`, `resolved_at`

La réservation réduit le disponible sans supprimer le solde total. En cas d'échec, une écriture de libération rend le montant disponible. En cas de succès, une écriture de dépense réservée consomme la réservation.

## 4. Calcul des soldes

Les écritures utilisent des montants positifs ; leur type détermine leur effet.

- Disponible : crédits + transferts reçus + restaurations + libérations − dépenses − réservations − transferts sortants − frais.
- Réservé : réservations − libérations − dépenses réservées.
- Dépensé : dépenses directes + dépenses réservées.
- Reçu : transferts entrants.
- Frais : frais de transfert.
- Restauré : crédits de restauration.

Le solde total est égal au disponible plus le réservé. Une vue de synthèse doit utiliser `security_invoker = true` afin de respecter les politiques RLS.

## 5. Fonctions serveur envisagées

- `gdj_ensure_wallet()` : créer ou retrouver le portefeuille du compte authentifié.
- `gdj_lookup_wallet_recipient(wallet_number)` : retourner uniquement le nom affichable et l'identifiant public du destinataire avant confirmation.
- `gdj_transfer(amount, recipient, idempotency_key)` : contrôler le minimum, l'intégralité du montant, les frais, le solde disponible et créer les trois écritures atomiquement.
- `gdj_reserve(amount, idempotency_key)`, `gdj_release(reservation_id)`, `gdj_spend_reserved(reservation_id)`.
- `gdj_spend(amount, reference, idempotency_key)` et `gdj_restore(original_entry_id, reason, idempotency_key)`.
- `gdj_credit_purchase(...)` et `gdj_credit_bonus(...)` : opérations réservées au serveur ou à un administrateur autorisé ; jamais appelables directement par le client.

Les fonctions privilégiées ne doivent être ajoutées que si elles sont nécessaires à l'atomicité. Elles devront vérifier explicitement `auth.uid()`, utiliser un `search_path` vide, limiter leurs paramètres, révoquer EXECUTE à `PUBLIC` et `anon`, et n'accorder que le droit nécessaire à `authenticated` ou au serveur.

## 6. Sécurité et accès

- RLS activée sur chaque table exposée.
- Le propriétaire peut lire uniquement son portefeuille, ses transferts et son historique.
- Aucun INSERT, UPDATE ou DELETE direct depuis le client sur le journal.
- Les écritures passent par des fonctions transactionnelles étroitement contrôlées.
- Le numéro de portefeuille permet une recherche limitée du destinataire, pas la lecture de son solde ni de son historique.
- Les crédits provenant d'un paiement ne sont créés qu'après confirmation serveur vérifiée du fournisseur.
- Les clés secrètes et clés service-role restent exclusivement côté serveur.
- L'historique financier n'est jamais supprimé ; une suppression de compte doit suivre une procédure d'anonymisation compatible avec les obligations légales.

## 7. Tests obligatoires avant toute mise en service

1. RLS : un utilisateur ne lit jamais le portefeuille d'un autre.
2. Aucun rôle client ne peut insérer, modifier ou supprimer une écriture de journal.
3. Idempotence : répétition d'une opération ne crée aucune écriture supplémentaire.
4. Transfert atomique : soit les trois écritures existent, soit aucune n'existe.
5. Solde insuffisant : transfert ou dépense refusé sans écriture partielle.
6. Frais : 10, 15, 19, 20, 25, 29, 50 GDJ ; les montants fractionnaires sont refusés.
7. Le destinataire reçoit exactement le montant demandé.
8. Deux transferts concurrents ne peuvent pas dépenser le même solde.
9. Une réservation ne peut pas être consommée deux fois.
10. Un échec libère la réservation ; un succès la consomme.
11. Une restauration référence l'écriture initiale et ne l'efface pas.
12. Aucun solde disponible ou réservé ne devient négatif.

## 8. Plan de réalisation

1. Générer une migration avec la CLI Supabase dans un workspace relié au dépôt ; ne pas inventer le numéro de migration.
2. Tester le schéma, les fonctions et RLS sur une branche Supabase isolée.
3. Exécuter les tests SQL et les scénarios concurrents.
4. Générer les types TypeScript et implémenter les services serveur.
5. Ajouter les interfaces portefeuille, historique, recharge et transfert.
6. Connecter un fournisseur de paiement seulement après choix explicite et validation de son parcours.
7. Appliquer en production uniquement après revue et autorisation explicites.

**État actuel :** ce document est une proposition d'architecture. Aucune table GDJ n'a été créée, aucune migration n'a été appliquée, aucun paiement ni transfert réel n'est activé.
