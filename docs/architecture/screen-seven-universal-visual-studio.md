# MerKora GDJ — Studio visuel universel, écran 07

Version initiale : 1.0 — 1 décembre 2026  
Statut : intégré sur une branche de test, à valider avec des dossiers clients représentatifs.

## 1. Intention

L'écran 07 réunit dans un même espace :
- l'organisation des espaces et des profils ;
- la prévisualisation visuelle du produit ;
- la personnalisation de la palette ;
- l'aperçu ordinateur, tablette et téléphone ;
- la navigation entre les modules ;
- la simulation locale d'actions ;
- la validation de la proposition avant toute demande de réalisation.

Il n'existe plus d'écran 08 séparé pour la seule maquette. La maquette visuelle et la simulation sont deux vues complémentaires du même Studio.

## 2. Sources utilisées

Le Studio consomme la proposition construite à l'écran 06 (`SolutionProposal`) :
- `productProfile.productTypeId` : famille de produit choisie ;
- `productProfile.domainIds` : domaines métier retenus ;
- `productProfile.navigationStyle` : navigation souhaitée ;
- `productProfile.brandingMode` : situation de l'identité visuelle ;
- `components` : fonctions issues de la définition, éléments de catalogue et suggestions ;
- `unresolvedPoints` : éléments encore à clarifier.

Il consomme également `WorkspacePlan` de l'écran 07 :
- profils et espaces ;
- accès ;
- permissions ;
- rôles activés ;
- événements de simulation.

Le Studio ne remplace pas ces sources et ne transforme pas une suggestion en décision validée.

## 3. Modèle de composition

`src/lib/merkora-core/screen-seven-visual.ts` transforme la proposition et le plan d'espaces en `ScreenSevenVisualModel`.

Le modèle :
- conserve le type de produit sélectionné ;
- reconnaît une composition hybride lorsque plusieurs familles métier sont présentes ;
- récupère les modules de base du type de produit ;
- ajoute les modules des domaines sélectionnés ;
- conserve les composants acceptés/modifiés comme retenus ;
- présente les composants suggérés comme propositions ;
- exclut les composants rejetés ;
- compose une direction artistique et des briefs de ressources visuelles ;
- signale les points non résolus et les éléments à confirmer.

Les familles visuelles ne sont pas un catalogue fermé de maquettes. Elles servent de base de composition. Les modules métier et les choix du client restent prioritaires.

## 4. Interaction du prototype

`src/components/studio/screen-seven-visual-studio.tsx` affiche :
- navigation supérieure, latérale ou inférieure selon le type d'appareil et la navigation choisie ;
- espaces et fonctionnalités issus du dossier ;
- sélection de pages/modules ;
- aperçu d'un rôle et de ses permissions ;
- boutons de démonstration avec retour local explicite ;
- sept palettes de départ ;
- vues ordinateur, tablette et téléphone.

Les actions de démonstration ne déclenchent ni paiement, ni message, ni réservation réelle, ni opération externe.

## 5. Images et identité visuelle

Le Studio accepte un logo et un visuel principal fournis par le client, en PNG, JPG ou WebP, jusqu'à 1 Mo par fichier. Ces images sont gardées dans `sessionStorage` pour la session du navigateur ; elles ne sont pas envoyées au serveur.

Le modèle fournit aussi des briefs d'images adaptés aux domaines afin de guider la préparation des ressources.

**Limite actuelle :** aucun fournisseur externe de recherche ou de génération d'images n'est connecté. La maquette utilise une illustration de remplacement tant qu'aucun visuel n'est importé. Une génération automatique d'images nécessite un fournisseur, des règles de droits d'usage et une décision sur les coûts et le traitement des données. Aucun service payant n'est activé.

## 6. Lisibilité et responsive

Les panneaux, champs, séparateurs et contrôles de l'écran 07 utilisent désormais des couleurs explicites à contraste élevé. La maquette adapte sa navigation et sa disposition selon ordinateur, tablette et téléphone.

Les contrastes finaux doivent être contrôlés sur les écrans et appareils réels avant mise en production.

## 7. Validation et transmission commerciale

La validation explicite de l'écran 07 appelle `POST /api/client/design-submissions`. Le serveur :
- vérifie l'origine de la requête et l'authentification du client ;
- vérifie les données de proposition, d'espaces et de choix visuels ;
- construit un instantané versionné de la conception ;
- crée une demande dans la table existante `client_requests`, avec un identifiant déterministe pour éviter les doubles transmissions identiques ;
- laisse le statut administratif initial `to_review`, qui est déjà pris en charge par la file PCTD.

L'instantané transmis contient le diagnostic de solution, les composants avec leurs états (retenu, modifié, proposé, écarté), les espaces, rôles, permissions, points non résolus, choix visuels et le modèle de maquette reproductible (direction artistique, titre, description, action principale et sections). Les événements de simulation restent identifiés comme fictifs. Les fichiers image générés ou importés ne sont pas encore archivés dans ce dossier ; ils restent limités à la session du navigateur.

Aucun prix ni ligne tarifaire n'est inventé. Le PCTD reçoit le dossier de conception, affiche les décisions du client, puis l'administrateur sélectionne les prestations réelles du référentiel tarifaire et prépare le devis. Le bouton de calcul reste bloqué tant qu'aucune ligne commerciale réelle n'a été ajoutée.

La séquence reste séparée :
1. maquette validée et dossier transmis ;
2. demande visible dans la file PCTD ;
3. composition et publication du devis par l'administration ;
4. acceptation ou refus par le client ;
5. création de facture selon le flux existant ;
6. paiement GDJ confirmé ;
7. contrôles, autorisations et budget externe si nécessaire ;
8. lancement suivi par la Fabrique.

La validation de conception ne crée ni devis, ni facture, ni paiement, ni lancement. Aucun schéma Supabase ni aucune donnée de production ne sont modifiés par cette tranche : elle réutilise la table `client_requests` et le circuit commercial existants.

## 8. Vérifications

Tests ciblés :
- `src/lib/merkora-core/screen-seven.test.ts`
- `src/lib/merkora-core/screen-seven-visual.test.ts`
- `src/lib/merkora-core/screen-seven-submission.test.ts`
- `src/components/admin/pctd-quote-composer.test.tsx`
- `app/stage-pages.test.tsx`

Le workflow dédié exécute le typecheck et les tests du modèle visuel. Le workflow qualité du dépôt exécute la suite complète de tests et le build.
