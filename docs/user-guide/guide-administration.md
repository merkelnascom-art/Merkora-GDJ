# Guide d'administration — MerKora GDJ

**Version :** guide de la version de travail.  
**Accès :** réservé à l'identité administrateur autorisée.

## 1. Connexion administrateur

Ouvre `/admin/login`.

1. Saisis l'adresse e-mail administrateur.
2. Demande l'envoi d'un code temporaire.
3. Consulte la boîte e-mail correspondante.
4. Saisis le code à six chiffres.
5. Valide pour accéder à `/admin`.

Le code est temporaire. Un utilisateur client ou collaborateur ne doit pas pouvoir ouvrir l'espace administrateur.

Ne partage jamais le code OTP. Déconnecte-toi après une session sur un appareil partagé.

## 2. Tableau de bord

La page `/admin` présente les principaux pôles de MerKora et leur état de préparation.

Les modules visibles ne sont pas tous opérationnels. Un module désactivé ne doit pas être présenté comme une fonction disponible.

État des fondations :
- Catalogue : référentiel et parcours spécialisés de départ.
- Parcours et dossiers : fondations Catalogue, IDP et DRT séparées.
- PCTD : socle tarifaire en préparation.
- Réalisation et livraison : à construire.
- Demandes clients : à construire.
- Intégrations : catalogue des outils et statuts de configuration.

## 3. PCTD — Tarification et devis

Ouvre `/admin/pctd` lorsque la migration tarifaire aura été appliquée et vérifiée dans l'environnement prévu.

Le PCTD doit être le référentiel unique des prestations MerKora.

### Créer un tarif
Renseigne :
- clé unique ;
- nom ;
- capacité technique ;
- mode de facturation ;
- prix unitaire en FCFA ;
- unité ;
- domaines ;
- modules ;
- période de validité ;
- statut ;
- description ;
- coefficients de complexité.

Aucun tarif officiel ne doit être inventé pour compléter un champ absent.

### Modifier un tarif
La modification exige un motif obligatoire. Ce motif est conservé dans l'historique avec la version du tarif.

Le moteur ne doit pas modifier un prix officiel de lui-même.

### Archiver un tarif
L'archivage exige également un motif. Le tarif archivé reste dans l'historique mais n'est plus sélectionnable pour les nouveaux calculs.

### Historique
La page affiche les changements récents. L'historique doit permettre de retrouver :
- la règle ;
- sa version ;
- le motif ;
- l'auteur ;
- la date.

**Important :** la migration `202611280001_pctd_tariff_registry.sql` est une migration préparée dans le dépôt. Elle n'est pas considérée comme appliquée à la base de production tant qu'une vérification explicite ne l'a pas confirmé.

## 4. Intégrations

Ouvre `/admin/integrations`.

Cette page présente les outils susceptibles d'être coordonnés par MerKora :
- développement ;
- infrastructure ;
- intelligence artificielle ;
- design ;
- vidéo ;
- constructeurs.

Une intégration référencée n'est pas nécessairement connectée.

Avant de connecter un outil :
1. vérifier le fournisseur ;
2. vérifier le mode d'autorisation ;
3. vérifier les permissions demandées ;
4. vérifier les coûts et les limites ;
5. obtenir l'accord requis ;
6. stocker les secrets uniquement côté serveur ;
7. tester la connexion et journaliser le résultat.

Aucune dépense payante ne doit être engagée sans autorisation.

## 5. Validation des devis et règles commerciales

Le fonctionnement cible exige :
- une estimation IA ;
- une sélection des tarifs officiels ;
- un contrôle administratif ;
- un devis versionné ;
- une validation du client ;
- un historique des décisions.

Ne pas envoyer automatiquement un devis qui n'a pas reçu la validation requise.

Après acceptation, le prix et le périmètre restent verrouillés. Toute nouvelle fonction nécessite un devis complémentaire accepté.

## 6. Sécurité et audit

- Vérifier les permissions côté serveur et en base.
- Ne jamais exposer une clé service_role au navigateur.
- Ne pas consulter les dossiers d'un client sans nécessité et autorisation.
- Ne pas lire librement les conversations privées.
- Conserver les journaux d'accès et d'actions sensibles.
- Ne pas effacer un historique financier ; corriger par écriture compensatoire.
- Ne pas modifier les données de production sans migration approuvée.
- Ne pas supprimer ou réinitialiser les données existantes.

## 7. Fonctions administratives encore à construire

Les fonctions suivantes ne sont pas encore annoncées comme opérationnelles :
- file des demandes IDP ;
- affectation des conseillers ;
- messagerie et notes internes ;
- gestion des dossiers et validations ;
- portefeuille GDJ et recharges ;
- parrainage ;
- gestion des abonnements ;
- gestion des devis complète ;
- suivi de réalisation ;
- réception et livraison ;
- maintenance et hébergement ;
- gestion des organisations, départements et filiales ;
- rapports financiers consolidés ;
- assistance et support.

## 8. Procédure de mise en service

Avant d'activer un module :
1. vérifier son schéma et ses politiques RLS ;
2. vérifier les permissions serveur ;
3. exécuter les tests automatisés ;
4. tester avec un compte client de test ;
5. tester avec un compte administrateur ;
6. tester l'isolation entre deux comptes ;
7. tester les erreurs et les reprises ;
8. vérifier l'affichage mobile ;
9. mettre à jour le guide utilisateur ;
10. obtenir la validation de mise en service.

La validation d'un module ne vaut pas autorisation de fusionner une PR ou de déployer en production.
