# MerKora GDJ — registre tarifaire maître

## Source centrale

- Catalogue applicatif : `lib/pricing/catalog.ts`.
- Tests : `lib/pricing/catalog.test.ts`.
- Registre PCTD : `public.pctd_tariff_rules`.
- Amorçage SQL : `supabase/migrations/20261129000100_seed_merkora_master_tariffs.sql`.
- Abonnement Organisation : `supabase/migrations/202611300001_organization_subscription_lifecycle.sql`.
- Bonus de bienvenue et parrainage : `supabase/migrations/202611300002_gdj_welcome_referral_rewards.sql`.
- Prix récurrents fixes : `supabase/migrations/202611300003_fix_recurring_tariff_complexity.sql`.
- Achat et renouvellement des abonnements : `supabase/migrations/202611300004_client_subscription_checkout.sql`.
- Revue administrative des abonnements : `supabase/migrations/202611300005_admin_subscription_review.sql`.
- Paiement GDJ ligne par ligne : `supabase/migrations/202611290009_gdj_invoice_checkout_factory_handoff.sql`.

Le catalogue de reconstruction contient 206 entrées : 200 prestations tarifables pour le client et 6 coûts internes fournisseurs. Il couvre les sites, applications, logiciels métiers, éducation, santé, commerce, finance, immobilier, transport, tourisme, agriculture, industrie, services professionnels, juridique, sport, culture, énergie, gouvernance publique, médias, RH, sécurité, IA, intégrations, abonnements, hébergement et infrastructure.

Les coûts API, SMS, WhatsApp, e-mail et cartographie sont exclusivement internes : ils servent au calcul de rentabilité MerKora et ne sont jamais ajoutés directement au devis client.

## Statut des montants

Les tarifs actifs sont des montants reconstruits selon la vision commerciale MerKora : prix accessibles, bas, moyens et élevés selon le périmètre et la complexité. Ils ne sont pas présentés comme une copie exacte des anciens montants que le contexte historique ne permet pas de récupérer intégralement. Les dix lignes historiques non confirmées qui avaient été insérées au premier passage ont été archivées dans le registre de test afin d'éviter les doublons.

Chaque tarif comporte un code stable, un domaine, une catégorie, une unité de facturation, un prix FCFA de base et des coefficients de complexité :
- simple / bas : 0,8 ;
- standard / moyen : 1 ;
- complexe / élevé : 1,35 ;
- très complexe : 1,75.

## Conversion, comptes et parrainage

- 1 FCFA = 4 GDJ.
- 1 000 GDJ = 250 FCFA.
- Nouveau compte : 2 000 GDJ crédités automatiquement à la création du portefeuille.
- Parrainage : 1 000 GDJ pour le filleul et 1 000 GDJ supplémentaires pour le parrain, sans prélèvement. Un seul parrain par filleul ; le crédit intervient après confirmation de l'adresse e-mail et disponibilité des deux portefeuilles. Les récompenses sont idempotentes.

## Abonnements

| Offre | Mensuel | Annuel | Équivalent du prix mensuel en GDJ | Bonus initial | Bonus après renouvellement payé |
|---|---:|---:|---:|---:|---:|
| Découverte | Gratuit | Gratuit | 0 | 2 000 GDJ | 0 |
| Essentiel | 2 500 FCFA | 25 000 FCFA | 10 000 GDJ | 5 000 GDJ | 7 500 GDJ |
| Créateur | 7 500 FCFA | 75 000 FCFA | 30 000 GDJ | 15 000 GDJ | 22 500 GDJ |
| Organisation | 20 000 FCFA | 200 000 FCFA | 80 000 GDJ | 40 000 GDJ | 60 000 GDJ |

Le bonus de renouvellement correspond au crédit de base plus 50 % de fidélité. Il est attribué uniquement après confirmation du paiement. Le renouvellement automatique reste désactivé par défaut.

### Capacités des offres

- Découverte : 1 projet actif, 1 utilisateur, 1 prototype par projet.
- Essentiel : 3 projets actifs, 1 utilisateur, 2 prototypes par projet, 3 clients invités actifs, 15 jours de grâce.
- Créateur : 6 projets actifs, 4 personnes au total, 3 espaces de travail, 5 prototypes par projet, 5 clients invités actifs, 15 jours de grâce.
- Organisation : 10 projets actifs, 5 prototypes par projet, départements et espaces extensibles, places collaborateurs contractuelles, multi-entités / filiales, administrateurs locaux, gouvernance centrale du groupe, compartimentation financière et confidentielle, journal d'audit et bibliothèque documentaire, 20 jours de grâce.

Pour Organisation, les places, entités, départements et espaces supplémentaires sont des options tarifées dans le catalogue et précisées dans le devis.

## Règles PCTD

1. Le PCTD sélectionne les prestations par code, domaine, unité, quantité et niveau de complexité.
2. Les prix sont stockés en FCFA et convertis automatiquement en GDJ.
3. La sélection ou le calcul ne déclenche aucun débit.
4. Le panier complet est présenté au client ; son acceptation explicite est obligatoire.
5. Après acceptation, le client règle la facture depuis son portefeuille ; chaque prestation tarifée génère alors une écriture GDJ distincte dans le même paiement atomique. Si une ligne échoue, toute la transaction est annulée.
6. Le reçu client présente le détail des prestations débitées individuellement. Un devis publié conserve un instantané immuable des codes, libellés, versions, quantités, prix et montants.
7. Une modification tarifaire ne change jamais un devis déjà accepté.
8. Les corrections comprises dans le périmètre validé ne sont pas facturées comme de nouvelles prestations.
9. Aucun frais fournisseur caché ne peut être ajouté au client. Une option exceptionnelle ne peut être facturée que si elle est explicitement intégrée au devis avant acceptation.

## Hébergement et infrastructure

Le catalogue distingue les prestations client : domaine, hébergement mutualisé ou renforcé, serveurs, base de données, stockage, sauvegardes, sécurité, maintenance, mise en service et migration.

Les factures réelles des fournisseurs sont suivies séparément en interne. Elles ne s'ajoutent pas silencieusement au prix du forfait accepté. Les coûts IA, SMS, WhatsApp, e-mail et cartographie restent des coûts d'exploitation internes MerKora.

## Espaces Organisation

L'espace client permet de consulter les organisations associées au compte, les départements, les espaces, les membres et leurs rôles. Les propriétaires et administrateurs peuvent créer des départements et des espaces, et modifier les rôles/statuts des membres non propriétaires.

L'espace administrateur expose le référentiel de l'offre Organisation et ses règles de gouvernance. Le propriétaire principal est protégé ; le transfert de propriété nécessite une procédure dédiée et l'acceptation du successeur. Les changements de rôles sont audités. Les permissions locales ne permettent pas de modifier les paramètres centraux du groupe sans autorisation.

## État de l'intégration

- Le catalogue applicatif, les tests, le sélecteur de tarifs PCTD, les pages d'abonnement et les espaces Organisation sont dans la branche de travail.
- Le seed PCTD a été appliqué au projet Supabase de test MerKora GDJ uniquement : 200 règles actives, 10 anciennes lignes non confirmées archivées, 0 coût fournisseur interne exposé au client.
- Les migrations d'abonnement Organisation, de paiement ligne par ligne, de bonus de bienvenue et de parrainage ont été appliquées et vérifiées sur le projet Supabase de test uniquement. Aucun utilisateur de test, crédit GDJ ou paiement n'a été créé pendant ces vérifications.
- Aucune base de production n'a été modifiée.
- Aucun déploiement, paiement ou lancement de fabrique n'a été déclenché.
