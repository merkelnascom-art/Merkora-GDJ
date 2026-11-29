# MerKora GDJ — registre tarifaire maître

## Source centrale

- Catalogue applicatif : 'lib/pricing/catalog.ts'.
- Tests : 'lib/pricing/catalog.test.ts'.
- Registre PCTD : 'public.pctd_tariff_rules'.
- Amorçage SQL : 'supabase/migrations/20261129000100_seed_merkora_master_tariffs.sql'.

Le catalogue comprend plus de 160 entrées réparties entre les projets métiers, les modules, les abonnements, l'hébergement et les services d'infrastructure. Les entrées API, SMS, WhatsApp, e-mail et cartographie sont classées comme coûts internes fournisseurs : elles servent au calcul de rentabilité et ne sont pas directement ajoutées à la facture du client.

## Statut des montants

- 'historical-recovered' : fourchettes que les échanges accessibles permettent de rattacher à des décisions antérieures.
- 'reconstructed' : nouveaux montants de reconstruction, établis selon le positionnement accessible de MerKora. Ils ne doivent pas être décrits comme les montants exacts de l'ancien tableau.
- 'billingAudience: internal' : coût fournisseur interne, non facturable directement au client.

Les références bas / moyen / élevé du marché sont des repères de positionnement internes. Les prix MerKora restent les prix utilisés par le moteur de devis.

## Conversion et avantages

- 1 FCFA = 4 GDJ.
- 1 000 GDJ = 250 FCFA.
- Nouveau compte : 2 000 GDJ.
- Parrainage : 1 000 GDJ pour le filleul et 1 000 GDJ pour le parrain.
- Essentiel : 2 500 FCFA / mois et limite de 3 invités actifs.
- Créateur : 7 500 FCFA / mois et limite de 5 invités actifs.

## Règles PCTD

1. Le PCTD sélectionne les lignes de tarif par code, niveau de complexité et quantité.
2. Le calcul expose les montants en FCFA et GDJ.
3. La simple sélection ne déclenche aucun débit.
4. Le panier est présenté au client et nécessite son acceptation explicite.
5. Chaque ligne acceptée peut ensuite être débitée individuellement.
6. Un devis publié doit conserver un instantané immuable des codes, libellés, versions, quantités et montants.
7. Les modifications futures des tarifs ne changent jamais un devis déjà accepté.
8. Les frais réels des fournisseurs restent des coûts internes MerKora. Une option client exceptionnelle doit être intégrée au devis et acceptée avant toute facturation.

## Infrastructure et hébergement

Les forfaits MerKora d'hébergement, domaine, stockage, base de données, sauvegarde, sécurité et maintenance sont des prestations commerciales explicites. Les factures réelles des fournisseurs sont suivies séparément en interne ; elles ne s'ajoutent pas silencieusement au prix du forfait accepté.

## Mise en service

La migration SQL est additive et idempotente (ON CONFLICT DO NOTHING). Elle est préparée dans le dépôt et n'a pas été appliquée à une base Supabase. Avant activation réelle, vérifier le résultat sur le projet de test uniquement, puis effectuer les contrôles de sécurité et de calcul. Aucune base de production n'a été modifiée.
