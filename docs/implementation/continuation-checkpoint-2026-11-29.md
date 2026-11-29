# MerKora GDJ — Point de continuation du 29 novembre 2026

Ce document complète le journal historique d'exécution. Il constitue le point de reprise le plus récent et ne remplace pas les décisions métier déjà consignées.

## État du dépôt

- Dépôt : `merkelnascom-art/Merkora-GDJ`
- Branche de travail : `feature/merkora-wallet-drt-integration`
- Commit contrôlé : `829a5d71e916a4ad42cff1158d3e6ed937e07389`
- PR : [#82](https://github.com/merkelnascom-art/Merkora-GDJ/pull/82), ouverte et en brouillon.
- Branche cible : `feature/merkora-full-system-foundation`.
- La branche `main` n'a pas été modifiée pendant cette continuation.

## Vérification CI

Le workflow GitHub Actions **Quality checks**, run `46258308200`, a terminé avec succès sur le commit contrôlé :
- installation des dépendances : réussie ;
- audit des dépendances : réussi ;
- vérification TypeScript : réussie ;
- tests unitaires : réussis ;
- build de production : réussi ;
- persistance du fichier npm lock : réussie.

Le workflow **Verify MerKora**, run `46258251788`, a également réussi ses étapes TypeScript et tests unitaires.

Cette validation porte sur le code et le build. Elle ne constitue pas une validation d'intégration Supabase, de sécurité inter-comptes, de paiements réels ou de mise en production.

## État des huit chantiers

| Chantier | Socle préparé | Reste indispensable avant activation |
|---|---|---|
| 1. Catalogue | Sauvegarde locale-first, synchronisation cloud versionnée, parcours catalogue identifié | Reprise multi-appareil, conflits et restauration end-to-end |
| 2. IDP | Saisie, brouillon, transmission authentifiée, file admin, statuts, notes internes, suivi client, historique | Messagerie conseiller-client, pièces jointes, versions et validation explicite du dossier |
| 3. DRT | Synchronisation locale/cloud, contrôle optimiste de version, conservation locale en cas d'échec | Tests multi-appareils, restauration et parcours adaptatif complet |
| 4. PCTD / devis | Moteur tarifaire central, règles de calcul, validité de 15 jours | Raccordement au modèle historique demandes/devis, publication, acceptation et facturation sans dupliquer les tables |
| 5. GDJ / abonnements | Ledger et transferts préparés, crédits par origine, règles de plans et quotas documentées | Tests SQL isolés, recharges vérifiées, réservations/débits/restaurations, contrats persistés et quotas réellement appliqués |
| 6. Organisation | Modèle SQL préparé, rôles, périmètres, garde-fous et tests unitaires de permissions | Invitations, interface propriétaire, validation serveur des périmètres, sièges contractuels et tests RLS multi-comptes |
| 7. Réalisation | Machine d'état métier et tests unitaires | Persistance, tâches/jalons, paiements par étape, livrables, réception et garantie |
| 8. Qualité / exploitation | Guides, registre de décisions, smoke tests SQL, CI verte | Tests SQL sur base jetable, E2E, RLS, responsive/PWA, sauvegarde/restauration et revue opérationnelle |

## Décisions et protections à conserver

- Ne pas fusionner la PR #82 sans validation explicite.
- Ne pas appliquer les migrations préparées sur le projet Supabase réel sans validation explicite.
- Ne pas réinitialiser, supprimer ou écraser les données existantes.
- Ne pas déployer en production sans validation explicite.
- Ne pas connecter de fournisseur de paiement, débiter un portefeuille ou activer le renouvellement automatique.
- Ne pas inventer les règles commerciales encore ouvertes : frais de transfert GDJ, bonus annuel, prix des sièges Organisation et parrainage.
- Les crédits GDJ sont des crédits internes, pas de l'argent retirable.
- Conserver le moteur PCTD existant comme source unique de calcul ; ne pas créer un second calculateur.

## Ordre de continuation recommandé

1. Auditer précisément le schéma existant des demandes, devis, factures et paiements avant tout raccordement PCTD.
2. Finaliser les contrats d'abonnement et l'application des quotas en mode sans débit, sans renouvellement automatique.
3. Construire l'espace Organisation côté utilisateur avec autorisation vérifiée côté serveur.
4. Persister le cycle de réalisation et les jalons sans déclencher de paiement.
5. Étendre IDP avec conversation, pièces jointes et versions de dossier.
6. Exécuter les migrations et smoke tests uniquement dans un environnement Supabase jetable ou isolé.
7. Réaliser les tests E2E et inter-comptes, puis soumettre une revue avant toute décision de fusion.

## Limite de continuité

Les workflows GitHub Actions déjà déclenchés peuvent continuer côté GitHub même si l'application mobile est fermée. Les modifications qui nécessitent une session ChatGPT et des actions d'outils ne sont pas garanties de continuer après fermeture de la conversation. Ce point de continuation doit donc être mis à jour à chaque lot vérifié.
