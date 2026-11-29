# Audit du schéma historique PCTD — 29 novembre 2026

## Périmètre et méthode

Audit strictement en lecture seule du projet Supabase MerKora GDJ. Les métadonnées de schéma, contraintes et politiques RLS ont été consultées ; aucune ligne métier n'a été lue ou modifiée. Les tables examinées étaient vides au moment du relevé.

## Tables historiques réutilisables

Le modèle métier historique existe déjà. Il faut le réutiliser plutôt que créer une seconde chaîne devis/factures/paiements.

### Demande client

`client_requests`
- `id` UUID
- `user_id` UUID
- `user_email` text
- `project_id` text
- `project_title` text
- `payload` JSONB
- `admin_status` text
- `admin_note` text
- dates de création et mise à jour

RLS : lecture client propriétaire et administrateur ; insertion par le propriétaire ; mise à jour du suivi par l'administrateur. Le passage au statut `in_progress` est conditionné à l'existence d'un lancement de projet.

### Devis

`client_quotes`
- `id` UUID
- `request_id` UUID, unique et obligatoire
- `client_user_id` UUID
- `created_by` UUID
- `created_at`

Conséquence : un seul dossier de devis par demande client ; les révisions doivent être des versions successives, pas de nouveaux groupes de devis.

`client_quote_versions`
- `id` UUID
- `quote_id` UUID
- `client_user_id` UUID
- `version_number` integer
- `snapshot` JSONB
- `currency` text (défaut XOF)
- `total_amount` bigint
- `valid_until` date
- `published_at` timestamptz nullable
- `created_by` UUID
- `created_at`

RLS observée : le client lit uniquement ses versions publiées ; l'administrateur peut lire et insérer. Aucune politique d'UPDATE ou DELETE n'est présente dans l'audit. Traiter les versions comme append-only. Un brouillon reste non publié ; la publication doit créer une nouvelle version publiée, ou utiliser une voie SQL contrôlée après revue du schéma.

`client_quote_decisions`
- décisions append-only du client (`accepted`, `declined`, `changes_requested`, `negotiation`) liées à une version précise ;
- insertion réservée au propriétaire d'une version publiée et non expirée ;
- lecture par le client propriétaire et l'administrateur.

### Facturation et paiements

`client_invoices`
- facture liée à une version exacte du devis ;
- numéro de facture unique, montant XOF, échéance facultative ;
- insertion administrateur seulement si la version est publiée et acceptée par le client ;
- lecture par le client propriétaire et l'administrateur.

`client_payment_declarations`
- déclaration du client liée à sa facture : montant, méthode, date, référence et note ;
- le client peut déclarer et relire ses paiements ; l'administrateur peut les lire.

`client_payment_reviews`
- décision administrateur `confirmed` ou `rejected`, append-only ;
- la déclaration, la facture et le client doivent correspondre.

### Lancement de projet

`client_project_launches`
- relie la demande, la version du devis et la facture ;
- conserve les montants requis, facturés et confirmés au moment du lancement ;
- insertion réservée à l'administrateur et conditionnée à l'acceptation du devis et au seuil de paiement confirmé ;
- lecture par le client propriétaire et l'administrateur.

## Lien avec le PCTD préparé

La migration PCTD `202611280001_pctd_tariff_registry.sql` référence `client_quote_versions(id)` depuis `pctd_quote_evaluations.quote_version_id`. Cette table existe dans le schéma observé : la dépendance FK est donc cohérente avec le projet actuel.

Le moteur TypeScript `src/lib/merkora-core/quote-engine.ts` produit `createdAt`, `expiresAt` et une validité de 15 jours. Le schéma historique stocke `valid_until` au format `date` : la conversion doit être explicite et documentée (date d'expiration commerciale, sans conversion implicite dépendante du fuseau horaire).

## Contraintes d'intégration

1. Ne jamais créer une seconde table de devis, facture ou paiements.
2. Ne jamais contourner `client_quotes.request_id` unique : retrouver le groupe de devis existant et lui ajouter une version.
3. Ne jamais modifier une version déjà publiée ou une décision client ; ajouter une version.
4. Ne publier aucun devis automatiquement : l'administrateur doit le vérifier puis le publier explicitement.
5. Une facture ne peut être créée qu'après acceptation de la version exacte publiée.
6. Un paiement déclaré par le client n'est pas un paiement confirmé ; seule la revue administrative confirmée compte.
7. Le lancement doit réutiliser les contrôles déjà présents sur les relations demande/devis/facture/paiement.
8. Les opérations multi-tables doivent être transactionnelles via une fonction SQL contrôlée ; éviter les séquences REST partielles qui laisseraient un devis sans son évaluation PCTD ou une facture incohérente.
9. Avant d'écrire cette fonction, exécuter `supabase migration new <nom-descriptif>` dans l'environnement de travail, consulter la documentation Supabase actuelle, puis tester sur une base jetable/isolée.
10. Ne pas appliquer la migration au projet réel sans accord explicite.

## Résultat

Le schéma historique suffit à relier le moteur PCTD au flux existant demande → devis versionné → décision client → facture → déclaration de paiement → vérification admin → lancement. La prochaine tranche doit être une fonction transactionnelle de brouillon/évaluation PCTD, puis des actions distinctes de publication, facture et revue de paiement. Aucun changement de base n'a été effectué pendant cet audit.
