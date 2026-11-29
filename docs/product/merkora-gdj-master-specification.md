# MerKora GDJ — Référentiel directeur produit et technique

**Statut :** référentiel de travail versionné.  
**Portée :** vision produit, parcours, règles commerciales, finance, sécurité et architecture.  
**Principe de gouvernance :** une décision confirmée prévaut sur une ancienne proposition. Toute correction conserve une trace dans le registre des décisions. Aucun prix absent du référentiel validé ne doit être inventé.

## 1. Identité et objectif

MerKora GDJ est une plateforme universelle assistée par intelligence artificielle destinée à comprendre un besoin exprimé en langage naturel, concevoir une solution adaptée, organiser sa réalisation et accompagner son exploitation.

MerKora n'est ni un simple catalogue de modèles, ni une boutique de logiciels préfabriqués, ni un agent qui décide seul à la place du client.

La personne explique son activité, ses difficultés, ses objectifs et ses contraintes avec ses propres mots. MerKora transforme progressivement ces informations en éléments structurés, propose des solutions, expose les choix importants et demande une validation humaine avant toute décision engageante.

La plateforme doit prendre en charge des projets numériques simples, complexes et hybrides : site public, application métier, espace client, espace employé, gestion interne, réservation, finance, application mobile, analyse, automatisation ou combinaison de plusieurs de ces éléments.

## 2. Principes non négociables

1. Comprendre le besoin avant de proposer une solution.
2. Ne pas enfermer un projet dans une catégorie unique.
3. Ne pas demander à l'utilisateur des décisions techniques que MerKora peut analyser et expliquer.
4. Poser une seule question principale par écran dans le diagnostic adaptatif.
5. Réutiliser les réponses déjà fournies et éviter les répétitions.
6. Distinguer les faits exprimés, les déductions, les hypothèses et les éléments validés.
7. Signaler les contradictions et demander une clarification ciblée.
8. Laisser l'utilisateur revenir en arrière, corriger, sauvegarder et reprendre.
9. Ne jamais présenter une proposition de l'IA comme une décision du client.
10. Aucun devis final, paiement, changement de périmètre ou intervention payante sans validation appropriée.
11. Aucun prix officiel ne peut être inventé par l'IA.
12. Aucun projet, document ou crédit ne doit être supprimé automatiquement à cause d'une expiration d'abonnement.
13. Les données d'un client, d'un collaborateur et d'une organisation doivent être isolées par des permissions vérifiées côté serveur et en base.
14. Les corrections dans le périmètre accepté sont distinguées des nouvelles fonctionnalités.
15. Les frais internes des fournisseurs sont séparés des prestations commerciales facturées au client.

## 3. Les trois parcours clients

Les trois parcours sont indépendants. Le PCTD est un service transversal et non un quatrième parcours.

### 3.1. Catalogue

Le Catalogue s'adresse aux personnes qui savent déjà plus ou moins ce qu'elles souhaitent commander.

Il présente des offres et des produits structurés, puis permet de personnaliser les éléments explicitement inclus dans l'offre choisie.

Après commande :
- la configuration acceptée est conservée comme instantané immuable ;
- les options incluses sont personnalisables dans le périmètre autorisé ;
- toute extension importante devient une demande d'évolution ;
- une nouvelle tarification est préparée si nécessaire ;
- aucune modification du périmètre accepté n'est appliquée sans accord.

Le Catalogue doit rester extensible et permettre des configurateurs spécialisés par type de produit.

### 3.2. IDP — accompagnement humain

IDP est un parcours d'accompagnement avec intervention humaine. Il ne doit pas être confondu avec un simple questionnaire automatique.

Le client expose sa situation et ses attentes. Un dossier est créé, puis un conseiller ou concepteur autorisé peut être affecté.

Le parcours prévoit :
- demande d'accompagnement ;
- qualification ;
- attribution du conseiller ;
- conversation dédiée ;
- consultation des informations du dossier ;
- propositions et corrections ;
- versions successives du dossier ;
- validation explicite du client sur une version précise ;
- préparation éventuelle d'un devis ;
- acceptation, refus ou demande de modification.

Le client ne voit pas les notes internes. Un conseiller non affecté ne doit pas accéder au dossier d'un autre conseiller.

Le passage d'IDP vers DRT exige une demande explicite du client et l'accord du conseiller affecté.

### 3.3. DRT — diagnostic raisonné adaptatif

DRT est un parcours assisté par IA. Il ne doit pas utiliser un questionnaire universel statique.

Le moteur construit un chemin de questions adapté au projet. Il pose une question principale à la fois, puis adapte la suivante aux réponses déjà données.

Chaque écran peut présenter :
- une question claire ;
- une courte explication facultative ;
- des choix contextualisés ;
- une réponse libre ;
- une action de validation ;
- un accès à la question précédente.

Le moteur doit :
- sauvegarder les réponses ;
- permettre la reprise ;
- éviter les répétitions ;
- détecter les contradictions ;
- relier les personnes, objets, événements et activités mentionnés ;
- distinguer faits, déductions et hypothèses ;
- signaler les inconnues ;
- demander une seule clarification utile à la fois ;
- arrêter les questions lorsque les informations sont suffisantes ;
- présenter les décisions techniques sous forme de recommandations compréhensibles.

Le diagnostic normal, la compréhension initiale, les questions et la synthèse de base sont gratuits. Les analyses spécialisées supplémentaires peuvent être payantes si elles représentent un nouveau travail réel, annoncé et accepté.

### 3.4. Transitions entre parcours

Aucun parcours ne bascule automatiquement vers un autre.

- Toute transition exige une demande explicite du client.
- Catalogue vers IDP ou DRT : demande explicite du client.
- DRT vers IDP : demande explicite du client.
- IDP vers DRT : demande du client et approbation du conseiller affecté.
- Un dossier Catalogue ne doit pas remplacer un dossier DRT lors d'une reprise.
- Les dossiers, historiques et états restent séparés.

## 4. Dossier universel de construction

Le dossier final est structuré et versionné. Il contient, selon le projet :

1. Diagnostic validé.
2. Domaine, secteurs et métiers concernés.
3. Description de l'activité et du problème.
4. Objectifs et résultats attendus.
5. Utilisateurs, espaces, rôles et permissions.
6. Fonctionnalités et règles métier.
7. Processus et parcours utilisateurs.
8. Écrans, navigation, menus et actions.
9. Modules, composants et interactions.
10. Données, relations et règles de calcul.
11. Intégrations, équipements et services externes.
12. Sécurité, confidentialité et précautions réglementaires.
13. Identité visuelle et maquettes.
14. Architecture technique proposée.
15. Tests, critères d'acceptation et conditions de livraison.
16. Hypothèses, inconnues et décisions restant à confirmer.

Les faits confirmés par le client doivent être distingués des suggestions de MerKora.

## 5. Catalogue universel et métiers

Le catalogue doit s'appuyer sur environ vingt familles principales, une centaine de domaines et, à terme, environ 2 000 à 3 000 métiers ou spécialisations.

Ces nombres sont des objectifs d'extension, pas des limites techniques.

Un projet peut combiner plusieurs domaines. Le moteur doit détecter les situations hybrides et composer une solution adaptée au lieu de forcer un choix unique.

Pour chaque domaine, le référentiel doit progressivement contenir :
1. Catalogue concret de projets.
2. Questionnaire adaptatif métier.
3. Fonctionnement et parcours.
4. Rôles et écrans.
5. Architecture et données.
6. Intégrations et outils.
7. Prompts professionnels.
8. Règles métier.
9. Sécurité et précautions.

Types de produits possibles : site vitrine, site professionnel, site institutionnel, application web, application mobile, plateforme de gestion, boutique, communauté, logiciel métier, ERP/CRM, portail, réservation, recherche/analyse, automatisation, ou combinaison.

Les cibles peuvent comprendre ordinateur, mobile, tablette, application native, mode hors ligne, QR, biométrie, scanners et équipements spécialisés selon le besoin.

## 6. Utilisateurs, rôles et permissions

Les rôles possibles incluent :
- propriétaire du compte ;
- administrateur principal ;
- administrateur secondaire ;
- responsable ;
- chef de projet ;
- concepteur/développeur ;
- employé ;
- client invité ;
- partenaire ;
- prestataire ;
- observateur/auditeur ;
- visiteur ;
- rôle personnalisé.

Le nom d'un rôle ne suffit pas à définir ses permissions. Chaque permission doit être explicitement définie par action et ressource.

Exemple : un employé peut enregistrer une opération mais ne peut pas supprimer une écriture financière validée.

Les permissions sont contrôlées côté serveur et en base. Masquer un bouton dans l'interface ne constitue pas une sécurité.

## 7. Espaces de travail et collaboration

### 7.1. Essentiel

- Un propriétaire/utilisateur par compte.
- Aucun collaborateur interne.
- Jusqu'à trois clients invités actifs, selon la règle de partage applicable.
- Les clients invités ne voient que les projets et informations explicitement partagés.

### 7.2. Créateur

- Jusqu'à six projets actifs.
- Jusqu'à quatre personnes au total, propriétaire compris.
- Jusqu'à trois espaces de travail.
- Jusqu'à cinq clients invités actifs.
- Jusqu'à cinq maquettes/prototypes actifs par projet.
- Rôles disponibles : consultant/observateur, concepteur/développeur, chef de projet, administrateur secondaire et jusqu'à deux rôles personnalisés.
- Le propriétaire conserve le contrôle du portefeuille, de l'abonnement et des opérations sensibles sauf délégation explicite.
- Historique des versions, comparaison et restauration sous forme de nouvelle version.
- Les tâches, responsables, dates, observations et incidents sont suivis.
- L'accès d'un collaborateur peut être révoqué sans effacer son historique ni son attribution des actions passées.

### 7.3. Organisation

- Dix projets actifs inclus.
- Cinq maquettes/prototypes actifs par projet.
- Départements et espaces internes extensibles.
- Places de collaborateurs incluses selon le contrat ; places supplémentaires payantes.
- Hiérarchie : administrateur principal, administrateurs secondaires, responsables de départements, collaborateurs.
- Filiales et départements isolés par permissions.
- Validations à plusieurs niveaux et journal d'audit.
- Bibliothèque documentaire avec versions et autorisations.
- Messagerie interne ; les administrateurs ne peuvent pas lire librement toutes les conversations privées.
- Module financier distinct du portefeuille GDJ.
- Assistant IA limité aux données accessibles à l'utilisateur.
- Partenaires externes avec accès temporaire, limité et révocable.
- Tableaux de bord consolidés sans exposer automatiquement les données privées des employés.
- Personnalisation des menus, workflows, notifications et tableaux de bord.
- Exports de rapports et sauvegardes de continuité.

## 8. Abonnements

Les quatre offres utilisent une même plateforme, avec des capacités différentes.

### 8.1. Prix

| Offre | Mensuel | Annuel |
|---|---:|---:|
| Découverte | Gratuit | Gratuit |
| Essentiel | 2 500 FCFA | 25 000 FCFA |
| Créateur | 7 500 FCFA | 75 000 FCFA |
| Organisation | 20 000 FCFA | 200 000 FCFA |

Les prix annuels correspondent à une remise d'environ deux mois.

### 8.2. GDJ et renouvellement

Équivalents mensuels :
- Essentiel : 10 000 GDJ.
- Créateur : 30 000 GDJ.
- Organisation : 80 000 GDJ.

Renouvellement mensuel avec bonus :
- Essentiel : 5 000 GDJ de base + 2 500 GDJ de fidélité = 7 500 GDJ.
- Créateur : 15 000 GDJ de base + 7 500 GDJ de fidélité = 22 500 GDJ.
- Organisation : 40 000 GDJ de base + 20 000 GDJ de fidélité = 60 000 GDJ.

Bonus d'adhésion initiale :
- Essentiel : 5 000 GDJ.
- Créateur : 15 000 GDJ.
- Organisation : 40 000 GDJ.

Le renouvellement automatique est facultatif et désactivé par défaut. S'il est activé, les GDJ nécessaires sont débités du portefeuille. Si le solde est insuffisant, aucun débit partiel n'est effectué ; le client est averti et peut recharger ou renouveler manuellement.

Le traitement exact des bonus lors d'un renouvellement annuel doit rester configurable et être confirmé avant production.

### 8.3. Expiration

L'expiration ne supprime pas les projets, documents ou historiques.
- Découverte : accès de consultation et téléchargement des travaux conservés.
- Organisation : délai de grâce de vingt jours visible dans la règle d'offre.
- Les fonctions avancées peuvent être limitées ou suspendues après les délais prévus.
- Aucune suppression automatique des données.

## 9. Portefeuille GDJ

### 9.1. Conversion

- 1 000 GDJ = 250 FCFA.
- 4 GDJ = 1 FCFA.
- 250 FCFA = 1 000 GDJ.
- 1 000 FCFA = 4 000 GDJ.
- 2 500 FCFA = 10 000 GDJ.
- 5 000 FCFA = 20 000 GDJ.
- 10 000 FCFA = 40 000 GDJ.

Minimum de recharge : 250 FCFA.

### 9.2. Nature des GDJ

Les GDJ sont des crédits commerciaux internes à MerKora. Ils ne constituent pas un dépôt bancaire, ne sont pas de la monnaie électronique détenue par le client, ne sont pas retirables et ne sont pas échangeables contre des FCFA.

Les GDJ achetés et offerts ne périment pas.

Bonus de bienvenue : 2 000 GDJ une seule fois par compte éligible.

### 9.3. Comptabilité du portefeuille

Le portefeuille conserve des catégories distinctes :
- crédits de bienvenue/gratuits ;
- crédits achetés ;
- crédits promotionnels ;
- crédits réservés ;
- crédits dépensés ;
- crédits restaurés ;
- crédits reçus et transférés.

Le registre est append-only. Une correction est faite par écriture compensatoire, jamais par effacement de l'historique.

Chaque opération doit avoir un identifiant unique/idempotent. Aucun double débit, double crédit ou solde négatif n'est permis.

### 9.4. Affichage et paiement

Le portefeuille est visible en haut de l'espace client, avec possibilité de masquer le solde. Il affiche le solde disponible et son équivalent FCFA, ainsi que les raccourcis recharge, transfert et historique.

Avant toute prestation payante, le client voit :
- prix en GDJ ;
- équivalent FCFA ;
- nature du travail ;
- résultat attendu ;
- éventuelles conditions.

Les opérations longues réservent les GDJ. Le débit définitif intervient à la réussite ; l'échec libère les crédits réservés.

Recharger, consulter, revenir à une page, rouvrir un dossier ou télécharger un contenu déjà acquis ne déclenche pas une seconde facturation.

Si le solde est insuffisant, la prestation payante est bloquée jusqu'à recharge.

### 9.5. Recharges et paiements réels

Le client paie réellement en FCFA. MerKora crédite ensuite le portefeuille en GDJ après confirmation du paiement.

Une recharge manuelle peut nécessiter :
- déclaration du paiement ;
- moyen utilisé ;
- référence de transaction ;
- justificatif lorsque nécessaire ;
- contrôle administratif ;
- confirmation ou rejet motivé.

Les méthodes de paiement possibles comprennent MTN MoMo, Moov Money, Celtiis Cash, virement, espèces et autres méthodes explicitement configurées.

### 9.6. Transferts

Règles visibles dans les échanges :
- transfert par identifiant MerKora ;
- minimum envoyé de 10 GDJ ;
- le destinataire reçoit le montant annoncé ;
- les frais sont payés en supplément par l'expéditeur ;
- le destinataire est identifié par son nom avant confirmation ;
- transfert définitif après confirmation ;
- aucune limite quotidienne de transfert a été indiquée.

Les frais de transfert sont calculés par tranche complète : plancher(montant envoyé / 10) × 1,5 GDJ. Exemples testés : 10 et 15 GDJ => 1,5 GDJ ; 20 et 25 GDJ => 3 GDJ ; 50 GDJ => 7,5 GDJ. Le solde utilise des demi-unités pour représenter exactement les frais de 1,5 GDJ. Les montants envoyés restent des GDJ entiers tant que les transferts fractionnaires n'ont pas été explicitement validés.

### 9.7. Parrainage

Le parrainage est indépendant de l'abonnement. Les récompenses sont financées par MerKora, pas prélevées sur le portefeuille du parrain.

Les échanges retrouvés montrent deux montants contradictoires : 500 GDJ chacun dans un enregistrement et 1 000 GDJ chacun dans une autre décision conservée. Le montant définitif doit être résolu dans le registre avant activation. Aucun bonus de parrainage ne doit être activé sur la base d'une valeur contradictoire.

Les règles doivent prévenir l'auto-parrainage, les comptes multiples, les doublons et les abus. L'attribution est idempotente et journalisée.

## 10. Consommation, frais techniques et prestations

Trois notions doivent rester distinctes.

### 10.1. Prestations commerciales

Les GDJ servent à payer les prestations MerKora réellement demandées et acceptées : conception visuelle, prototype, réalisation, livraison, évolution, maintenance et services spécialisés.

### 10.2. Parcours gratuits

Sont gratuits dans le parcours normal :
- compréhension initiale ;
- questions normales du diagnostic ;
- conception fonctionnelle de base ;
- définition des rôles ;
- synthèse et dossier de diagnostic ;
- consultation des dossiers sauvegardés ;
- reprise et navigation ;
- consultation d'une maquette déjà acquise ;
- export PDF du dossier de conception de base.

Les microfacturations artificielles par clic, retour, question ou actualisation sont interdites.

### 10.3. Coûts internes des fournisseurs

Les coûts réels de l'IA, des API, e-mails, SMS, hébergement, stockage et autres fournisseurs sont des charges d'exploitation de MerKora.

Le client ne reçoit pas un débit GDJ supplémentaire par appel API. MerKora règle ses fournisseurs avec ses recettes réelles.

Les frais externes qui appartiennent réellement au client — par exemple son domaine, son hébergement ou une licence tierce — sont présentés séparément, clairement, avec son accord.

## 11. PCTD — tarification, devis et rentabilité

Le PCTD est le moteur unique de tarification pour toutes les prestations MerKora.

Il comporte :
1. un moteur de calcul et de résolution ;
2. un référentiel tarifaire officiel versionné.

L'IA analyse le périmètre, la complexité, les ressources et les besoins, puis sélectionne des règles existantes. Elle ne crée ni ne modifie les tarifs officiels.

### 11.1. Classes de devis

- Standard.
- Complexe.
- Exceptionnel.

Un devis peut être provisoire si un tarif manque, est ambigu ou nécessite une étude. Un devis provisoire n'est pas acceptable comme prix final.

### 11.2. Validation

Un devis est préparé puis contrôlé par un administrateur ou une personne explicitement autorisée.

L'IA ne l'envoie pas automatiquement si la validation humaine requise n'a pas eu lieu.

Chaque version conserve :
- le périmètre ;
- les lignes ;
- les prix ;
- les remises ;
- les délais ;
- les conditions ;
- la version du référentiel tarifaire ;
- l'auteur ;
- les validations ;
- les raisons des changements.

Validité standard : quinze jours.

### 11.3. Négociation

Le client peut demander :
- retrait d'un module ;
- simplification d'une fonction ;
- solution alternative ;
- réalisation par phases ;
- révision du calendrier.

Chaque changement de périmètre crée une nouvelle version du devis. Le prix accepté reste verrouillé.

### 11.4. Modes commerciaux et non-double-facturation

Choisir un seul mode par devis :
- produit standard à prix global ;
- projet sur mesure avec lignes de composants ;
- prestation supplémentaire indépendante ;
- frais externes client présentés séparément.

Le total du projet et les répartitions par étapes ne doivent jamais être additionnés automatiquement. Les étapes peuvent être des allocations internes ou des échéances commerciales explicitement distinctes, jamais les deux à la fois.

### 11.5. Corrections et imprévus

Une correction d'un défaut par rapport au périmètre accepté est gratuite.

Une nouvelle fonction ou un changement de périmètre nécessite un devis complémentaire accepté.

Un problème technique imprévisible est documenté, évalué et soumis au client avant tout supplément. Les travaux non affectés peuvent continuer si cela ne compromet pas le projet.

### 11.6. Référentiel global de prestations

Les tarifs de référence déjà enregistrés dans le référentiel de conception comprennent :

| Prestation | Niveau | Prix GDJ | Équivalent FCFA |
|---|---|---:|---:|
| Architecture | Tous | Gratuit | Gratuit |
| Design visuel | Simple | 4 000 | 1 000 |
| Design visuel | Intermédiaire | 8 000 | 2 000 |
| Design visuel | Complexe | 16 000 | 4 000 |
| Prototype | Simple | 2 000 | 500 |
| Prototype | Intermédiaire | 4 000 | 1 000 |
| Prototype | Complexe | 8 000 | 2 000 |
| Validation de prestation | Simple | 500 | 125 |
| Validation de prestation | Intermédiaire | 1 000 | 250 |
| Validation de prestation | Complexe | 2 000 | 500 |
| Réalisation | Simple | 20 000 | 5 000 |
| Réalisation | Intermédiaire | 60 000 | 15 000 |
| Réalisation | Complexe | 150 000 | 37 500 |
| Livraison | Standard | 4 000 | 1 000 |
| Livraison | Renforcée | 6 000 | 1 500 |
| Livraison | Complexe | 10 000 | 2 500 |
| Évolution | Petite | 1 000 | 250 |
| Évolution | Moyenne | 3 000 | 750 |
| Évolution | Majeure | 8 000 | 2 000 |
| Maintenance mensuelle | Simple | 4 000 | 1 000 |
| Maintenance mensuelle | Intermédiaire | 8 000 | 2 000 |
| Maintenance mensuelle | Complexe | 15 000 | 3 750 |

La validation est une prestation de vérification lorsque commandée, pas une taxe sur le clic de validation.

### 11.7. Tarifs produits de référence

Les fourchettes commerciales déjà approuvées ou ajustées doivent être conservées dans un catalogue distinct, avec statut et date de validation. Exemples de fourchettes MerKora en FCFA :
- Site vitrine simple : 20 000–40 000.
- Site professionnel : 50 000–100 000.
- Site institutionnel/corporate : 60 000–120 000.
- Blog/média : 40 000–90 000.
- Catalogue : 40 000–90 000.
- E-commerce : 60 000–200 000.
- Site de réservation : 30 000–80 000.
- Annuaire : 80 000–200 000.
- Portail client : 50 000–100 000.
- Application web simple : 75 000–150 000.
- Application web professionnelle : 150 000–400 000.
- Application Android simple : 50 000–100 000.
- Application mobile professionnelle : 70 000–200 000.
- Multiplateforme Android+iOS : 200 000–400 000.
- ERP/gestion : 150 000–600 000.
- CRM : 100 000–300 000.
- Communauté/réseau social : 200 000–500 000.
- Réservation/gestion : 100 000–400 000.
- LMS : 450 000–700 000.
- Marketplace : 100 000–700 000.
- Gestion de projets/tâches : 100 000–300 000.
- Finance/comptabilité : 150 000–400 000.
- RH : 120 000–350 000.
- Stock/logistique : 70 000–300 000.
- Éducation : 150 000–400 000.
- Santé : 250 000–700 000.
- Hôtellerie/tourisme : 150 000–450 000.
- Transport/livraison : 200 000–550 000.
- Immobilier : 200 000–700 000.
- Agence de voyage : 150 000–450 000.
- Juridique : 200 000–550 000.
- ONG/association : 120 000–350 000.
- Production/industrie : 150 000–700 000.
- IA/automatisation : 200 000–800 000.
- Commerce/paiement numérique : 180 000–800 000.
- Communication/messagerie : 150 000–500 000.
- Événementiel : 100 000–350 000.
- Recherche/analytique : 180 000–600 000.

Les prix métier non entièrement retrouvés doivent rester en attente, pas être reconstitués par supposition. Les références de marché ne sont pas des prix officiels MerKora.

## 12. Réalisation et livraison

Après validation du périmètre, de la maquette et du devis :
1. préparation du plan de réalisation ;
2. validation des échéances ;
3. développement ;
4. tests ;
5. présentation des livrables ;
6. corrections dans le périmètre ;
7. réception numérique ;
8. livraison et transfert des accès.

Les petites réalisations peuvent être réglées en une fois. Les projets importants peuvent être réglés par étapes définies dans le devis.

Le lancement officiel d'un projet doit être enregistré avec le devis accepté, la facture, les paiements confirmés, le seuil exigé et l'administrateur qui a autorisé le lancement.

## 13. Livraison, propriété et maintenance

Le procès-verbal numérique de réception comprend le projet, le devis et ses versions, les fonctionnalités promises, les livrables, les contrôles et la réception.

Après paiement intégral, le client reçoit les éléments prévus au contrat, dont le code source complet lorsque cela est inclus dans la prestation, les ressources et les accès.

Le client doit pouvoir quitter MerKora et récupérer son application. Les méthodes internes, composants génériques réutilisables et licences de tiers restent soumis à leurs conditions respectives.

Garantie corrective de référence : trente jours après livraison. Les corrections de défauts dans le périmètre accepté sont gratuites. La maintenance après garantie est facultative, sauf engagement contractuel particulier.

## 14. Domaines, hébergement et coûts externes

### 14.1. Domaines

Prix client de référence :
- domaines .com, .net, .org et .bj : 15 000 FCFA par an, configuration et connexion incluses ;
- domaines spécialisés (.ai, .app, .dev, .shop) : étude au cas par cas.

Alertes de renouvellement : J-30 et J-7. Aucun renouvellement payant sans consentement.

Un sous-domaine MerKora peut être proposé lorsque le domaine principal est détenu et configuré par MerKora.

### 14.2. Hébergement client

- Light : 3 000 FCFA/mois ou 30 000/an.
- Professionnel : 6 000 FCFA/mois ou 60 000/an.
- Avancé : 12 000 FCFA/mois ou 120 000/an.

Les dépassements nécessitent détection, analyse, proposition et acceptation. Aucun dépassement n'est facturé silencieusement.

L'hébergement de la plateforme MerKora est distinct de l'hébergement des applications clientes.

### 14.3. Sauvegardes

Sauvegardes quotidiennes des données importantes, rétention de référence de trente jours pour les services hébergés et stockage indépendant. Les conditions de sauvegarde de chaque application livrée sont précisées au contrat.

## 15. Sécurité, confidentialité et gouvernance

- RLS sur chaque table exposée.
- Contrôle serveur en complément de RLS.
- Aucune clé service_role dans le navigateur.
- MFA pour les espaces sensibles selon l'offre et les risques.
- Gestion des appareils et sessions.
- Journaux d'accès et d'actions sensibles.
- Historique append-only pour opérations financières et validations.
- Chiffrement des données et sauvegardes.
- Accès aux documents limité par rôle et projet.
- Consentement explicite pour le traitement IA externe.
- Données privées non utilisées pour entraîner des modèles sans autorisation explicite.
- L'IA ne prend pas seule de décisions financières, disciplinaires, de recrutement, de licenciement ou de suppression.
- Les organisations restent propriétaires de leurs données et documents, sous réserve des obligations légales.
- Exports et demandes de suppression selon le droit applicable.
- Les administrateurs ne peuvent pas consulter librement les conversations privées.

## 16. Architecture technique cible

Architecture de départ : monolithe modulaire Next.js, sans microservices prématurés.

- Next.js App Router et TypeScript.
- Supabase Postgres, Auth et Storage.
- Vercel pour previews et hébergement de l'application.
- GitHub pour versionnement, branches, revues et CI.
- Services IA uniquement côté serveur.
- Fournisseurs e-mail, SMS, paiements et stockage derrière des adaptateurs isolés.
- PWA responsive pour téléphone et ordinateur.

Modules applicatifs cibles :
- comptes et authentification ;
- organisations, départements, membres et invitations ;
- Catalogue ;
- DRT ;
- IDP ;
- dossiers universels ;
- conception visuelle ;
- prototypes et versions ;
- PCTD ;
- devis, factures et paiements ;
- portefeuille GDJ ;
- abonnements et renouvellements ;
- parrainage ;
- réalisation et livraison ;
- hébergement et domaines ;
- maintenance ;
- notifications ;
- intégrations ;
- assistance ;
- administration et audit.

Les tables financières existantes restent la source de vérité. Ne pas créer de système parallèle de devis, factures ou paiements.

Les données de dossier, de parcours et de catalogue restent séparées. Les transitions sont explicites et traçables.

## 17. Environnements et livraison logicielle

- Développement local.
- Prévisualisation par branche/PR.
- Production uniquement après validation explicite.

Les migrations Supabase sont additives, revues et testées sur une branche isolée avant toute application de production.

Les données existantes ne doivent pas être supprimées, réinitialisées ou remplacées.

Chaque fonctionnalité importante doit avoir :
- tests unitaires ;
- tests d'intégration ;
- tests de permissions/RLS ;
- tests de non-régression ;
- vérification responsive ;
- critères d'acceptation ;
- documentation utilisateur.

## 18. Plan d'implémentation

### Phase 0 — Audit et stabilisation
- inventaire du dépôt, branches et PR ;
- état de la base et politiques RLS ;
- état du projet Vercel ;
- dépendances et workflows ;
- registre des décisions et écarts.

### Phase 1 — Fondations produit et sécurité
- séparation des trois parcours ;
- identité administrateur et permissions ;
- modèles de dossiers ;
- historique et reprise ;
- règles de consentement IA.

### Phase 2 — DRT
- moteur adaptatif ;
- mémoire du projet ;
- détection des contradictions ;
- distinction faits/hypothèses ;
- parcours une question par écran ;
- sauvegarde et reprise.

### Phase 3 — Catalogue et IDP
- configurateurs spécialisés ;
- offres versionnées ;
- demandes d'accompagnement ;
- affectation des conseillers ;
- messagerie et versions de dossiers.

### Phase 4 — PCTD et devis
- référentiel de tarifs ;
- audit des modifications ;
- moteur de calcul ;
- instantanés de périmètre ;
- adaptateurs vers les devis existants ;
- validation administrative.

### Phase 5 — GDJ et abonnements
- portefeuille et ledger ;
- recharges ;
- transferts ;
- bonus ;
- parrainage après résolution du montant ;
- renouvellements ;
- contrôles anti-doublons.

### Phase 6 — Réalisation et exploitation
- étapes, tâches et responsables ;
- validations ;
- livraison et réception ;
- maintenance ;
- domaines, hébergement et sauvegardes.

### Phase 7 — Organisation
- départements, filiales et permissions ;
- collaborateurs et places ;
- documents ;
- finances ;
- tableaux de bord ;
- audits et assistant IA.

### Phase 8 — Qualité et mise en service
- sécurité complète ;
- tests end-to-end ;
- accessibilité ;
- responsive et PWA ;
- sauvegardes et restauration ;
- revue de coûts ;
- documentation ;
- validation de production.

## 19. Règle de mise à jour du référentiel

Toute nouvelle décision doit être ajoutée au registre des décisions avec :
- date ;
- sujet ;
- formulation retenue ;
- statut ;
- ancienne règle remplacée le cas échéant ;
- justification ;
- fichiers et modules concernés ;
- tests à ajouter ou mettre à jour.

Les valeurs contradictoires restent marquées « à confirmer ». Elles ne doivent pas être activées dans le produit tant qu'elles ne sont pas résolues.


## Synchronisation des dossiers DRT

- Chaque réponse validée est sauvegardée immédiatement sur l'appareil.
- Pour un compte authentifié, le dossier est synchronisé automatiquement vers le cloud.
- La synchronisation réutilise `user_project_dossiers` et `/api/dossiers` ; aucun stockage parallèle n'est créé.
- Si le compte ou le cloud est indisponible, le parcours local continue et le dossier reste conservé sur l'appareil.
- Les versions concurrentes sont détectées. Une copie locale récente n'est jamais écrasée silencieusement.
- Une restauration cloud est refusée lorsqu'une copie locale n'est pas synchronisée, lorsqu'une version diverge ou lorsqu'une session active n'est pas sauvegardée localement.