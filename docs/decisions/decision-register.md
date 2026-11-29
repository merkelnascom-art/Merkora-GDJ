# MerKora GDJ — Registre des décisions

Ce registre est le journal de référence des décisions produit, commerciales, financières et techniques. Il est append-only : une correction ajoute une nouvelle entrée et marque l'ancienne règle comme remplacée, sans effacer son historique.

## Statuts

- **CONFIRMÉ** : validation explicite ou règle retenue dans le référentiel courant.
- **CORRIGÉ** : une règle antérieure a été remplacée ; seule la nouvelle règle est active.
- **PROPOSÉ** : proposition non validée.
- **À CONFIRMER** : informations contradictoires ou validation finale non retrouvée.
- **BLOQUÉ** : ne doit pas être activé tant que le point n'est pas résolu.

## Décisions produit

| ID | Sujet | Décision courante | Statut | Notes |
|---|---|---|---|---|
| PROD-001 | Vision | MerKora est une plateforme universelle d'analyse, conception et réalisation de solutions numériques personnalisées. | CONFIRMÉ | Ne pas réduire MerKora à un catalogue ou une boutique. |
| PROD-002 | Parcours | Catalogue, IDP et DRT sont trois parcours indépendants. | CONFIRMÉ | PCTD est un service transversal, pas un quatrième parcours. |
| PROD-003 | DRT | Une question principale par écran, parcours adaptatif, réponses réutilisées, reprise et retour arrière. | CONFIRMÉ | Pas de questionnaire universel statique. |
| PROD-004 | Compréhension | Distinguer faits, déductions, hypothèses et validations ; détecter contradictions et références. | CONFIRMÉ | Une seule clarification utile à la fois. |
| PROD-005 | Gratuité | Diagnostic normal et conception fonctionnelle de base gratuits. | CONFIRMÉ | Pas de microfacturation par clic, question, retour ou actualisation. |
| PROD-006 | Catalogue | Les domaines sont des portes d'entrée ; les projets hybrides sont pris en charge. | CONFIRMÉ | Objectifs : environ 20 familles, 100 domaines, 2 000–3 000 métiers. |
| PROD-007 | Dossier | Dossier universel structuré, versionné et validé par le client. | CONFIRMÉ | Inclut diagnostic, rôles, fonctionnalités, données, intégrations, sécurité, design, architecture et tests. |
| PROD-008 | Transitions | Aucun passage automatique entre Catalogue, IDP et DRT. | CONFIRMÉ | IDP vers DRT requiert également l'approbation du conseiller affecté. |
| PROD-010 | Persistance DRT | Sauvegarde locale immédiate et synchronisation cloud automatique pour les comptes authentifiés, avec contrôle de version et sans écrasement silencieux. | CONFIRMÉ | Réutilise `user_project_dossiers` et `/api/dossiers` existants ; aucun nouveau schéma. En cas de conflit, conserver la copie locale. |
| PROD-009 | Marque | Nom complet MerKora GDJ et identité bleu nuit, champagne, violet lumineux et blanc nacré. | CONFIRMÉ | Ne pas réintroduire la formule « L'union fait la force ». Aucun slogan n'est retenu dans ce référentiel. |

## Décisions abonnements

| ID | Sujet | Décision courante | Statut | Notes |
|---|---|---|---|---|
| SUB-001 | Offres | Découverte, Essentiel, Créateur, Organisation. | CONFIRMÉ | Une plateforme, capacités différenciées. |
| SUB-002 | Prix mensuels | Découverte gratuite ; Essentiel 2 500 FCFA ; Créateur 7 500 FCFA ; Organisation 20 000 FCFA. | CONFIRMÉ | Prix de référence. |
| SUB-003 | Prix annuels | Essentiel 25 000 FCFA ; Créateur 75 000 FCFA ; Organisation 200 000 FCFA. | CONFIRMÉ | Environ deux mois de remise. |
| SUB-004 | Capacités Découverte | 1 projet actif, 1 utilisateur, 1 prototype actif par projet ; archives sans limite ; aucun collaborateur. | CONFIRMÉ | Bonus bienvenue 2 000 GDJ. |
| SUB-005 | Capacités Essentiel | 3 projets actifs, 1 utilisateur, aucun collaborateur interne, jusqu'à 2 prototypes par projet, jusqu'à 3 clients invités actifs. | CONFIRMÉ | Bonus initial 5 000 GDJ. |
| SUB-006 | Renouvellement Essentiel | 5 000 GDJ + 2 500 GDJ de fidélité par renouvellement mensuel réussi. | CONFIRMÉ | Total 7 500 GDJ. |
| SUB-007 | Capacités Créateur | 6 projets actifs, 4 personnes au total, 3 espaces de travail, 5 clients invités actifs, 5 prototypes par projet. | CONFIRMÉ | Rôles personnalisables et permissions du propriétaire. |
| SUB-008 | Renouvellement Créateur | 15 000 GDJ + 7 500 GDJ de fidélité par renouvellement mensuel réussi. | CONFIRMÉ | Total 22 500 GDJ. |
| SUB-009 | Organisation | 10 projets actifs inclus, 5 prototypes par projet, départements extensibles, places incluses et places supplémentaires payantes. | CONFIRMÉ | Capacité projet supplémentaire configurable. |
| SUB-010 | Renouvellement Organisation | 40 000 GDJ + 20 000 GDJ de fidélité par renouvellement mensuel réussi. | CONFIRMÉ | Total 60 000 GDJ. |
| SUB-011 | Renouvellement automatique | Facultatif, désactivé par défaut, payé en GDJ ; pas de débit partiel si le solde est insuffisant. | CONFIRMÉ | Notification et renouvellement manuel possibles. |
| SUB-012 | Bonus annuel | Une interprétation proposée est un bonus à chaque renouvellement annuel réussi, pas un versement mensuel pendant l'année. | À CONFIRMER | Ne pas activer avant validation explicite. |
| SUB-013 | Expiration | Pas de suppression automatique des projets ou documents ; mode limité et délais de grâce selon l'offre. | CONFIRMÉ | Organisation : 20 jours de grâce. |

## Décisions portefeuille GDJ

| ID | Sujet | Décision courante | Statut | Notes |
|---|---|---|---|---|
| WAL-001 | Conversion | 1 000 GDJ = 250 FCFA ; 4 GDJ = 1 FCFA. | CONFIRMÉ | Taux fixe. |
| WAL-002 | Recharge minimale | 250 FCFA = 1 000 GDJ. | CONFIRMÉ | Crédit après confirmation du paiement. |
| WAL-003 | Bienvenue | 2 000 GDJ, une seule fois par compte éligible. | CONFIRMÉ | Prévenir les doubles attributions. |
| WAL-004 | Nature des crédits | GDJ = crédits commerciaux internes ; non retirables, non convertibles en espèces, sans expiration. | CONFIRMÉ | Pas un dépôt bancaire. |
| WAL-005 | Ledger | Historique append-only, opérations idempotentes, pas de double débit/crédit, pas de solde négatif. | CONFIRMÉ | Correction par écriture compensatoire. |
| WAL-006 | Réservation | Réserver les crédits pour les opérations longues, débiter au succès et libérer en cas d'échec. | CONFIRMÉ | Pas de débit si l'opération échoue. |
| WAL-007 | Transfert | Minimum 10 GDJ ; le destinataire reçoit le montant annoncé ; frais payés en supplément par l'expéditeur. | CONFIRMÉ | Identité du destinataire montrée avant validation. |
| WAL-008 | Frais transfert | Frais = plancher(montant envoyé / 10) × 1,5 GDJ ; une tranche complète de 10 GDJ ajoute 1,5 GDJ. | CONFIRMÉ | Exemples testés : 10–19 GDJ = 1,5 ; 20–29 GDJ = 3 ; 50–59 GDJ = 7,5. Ne pas arrondir chaque tranche commencée vers le haut. |
| WAL-009 | Limite transfert | Aucune limite quotidienne a été indiquée. | CONFIRMÉ | Contrôles anti-fraude toujours requis. |
| WAL-010 | Paiement mixte | Possibilité de combiner GDJ disponibles et paiement FCFA pour un devis. | CONFIRMÉ | Afficher la ventilation avant validation. |
| WAL-011 | Parrainage | Deux montants contradictoires ont été retrouvés : 500 GDJ chacun et 1 000 GDJ chacun. | BLOQUÉ | Récompense indépendante de l'abonnement ; financée par MerKora, jamais prélevée sur le parrain. Le montant doit être confirmé avant activation. |
| WAL-012 | Cumul parrainage/bienvenue | Cumul avec le bonus de bienvenue non confirmé. | À CONFIRMER | Ne pas supposer le cumul. |
| WAL-013 | Précision du solde | Le solde doit accepter les demi-GDJ pour comptabiliser les frais de 1,5 GDJ. | CONFIRMÉ | Les transferts eux-mêmes restent en GDJ entiers jusqu'à validation de leur granularité. |
| WAL-014 | Montant fractionnaire de transfert | L'envoi de 0,5 GDJ ou autre fraction n'est pas confirmé. | À CONFIRMER | Ne pas activer les transferts fractionnaires ; les frais peuvent néanmoins produire un solde en demi-GDJ. |
| WAL-015 | Recharge achetée | Minimum 1 000 GDJ, montants multiples de 4 GDJ, soit 4 GDJ par FCFA. | CONFIRMÉ | Une référence de paiement unique et vérifiée est obligatoire avant crédit. |
| WAL-016 | Attribution du crédit | Les crédits sont attribués par un administrateur autorisé ou le backend ; motif et clé idempotente obligatoires. | CONFIRMÉ | Aucune écriture directe depuis le navigateur client. |
| WAL-017 | Bonus de bienvenue | 2 000 GDJ exactement, une seule attribution par portefeuille. | CONFIRMÉ | Protection d'unicité en base ; pas d'attribution automatique dans la tranche actuelle. |
| WAL-018 | Bonus d'abonnement | Chaque attribution doit être liée à un événement de renouvellement unique. | CONFIRMÉ | Montants selon offre ; attribution automatique encore à construire. |
| WAL-019 | Parrainage | Le crédit de parrainage reste désactivé tant que le montant officiel et son cumul ne sont pas résolus. | CONFIRMÉ | Ne pas utiliser la fonction de crédit pour le parrainage avant validation. |
| WAL-020 | Suppression du compte | La suppression du compte ferme le portefeuille et conserve le ledger financier. | CONFIRMÉ | Le lien propriétaire est anonymisé ; aucun crédit ni transfert nouveau n'est permis. |

## Décisions consommation et fournisseurs

| ID | Sujet | Décision courante | Statut | Notes |
|---|---|---|---|---|
| COST-001 | Diagnostic normal | Gratuit ; ne pas débiter pour les questions ou la compréhension de base. | CONFIRMÉ | La facturation ne dépend pas du nombre de questions. |
| COST-002 | Conception fonctionnelle | Parcours normal gratuit jusqu'au dossier de conception de base. | CONFIRMÉ | Une étude spécialisée supplémentaire peut être facturée si annoncée et acceptée. |
| COST-003 | Microfacturation | Pas de débit par clic, question, retour arrière, actualisation ou réouverture d'un dossier. | CORRIGÉ | Remplace les exemples illustratifs de petites consommations. |
| COST-004 | Fournisseurs | Coûts IA, API, Brevo, Twilio, hébergement et autres fournisseurs = charges d'exploitation MerKora. | CONFIRMÉ | Pas de débit GDJ additionnel par appel API. |
| COST-005 | Frais externes client | Domaine, hébergement, licence ou service externe réellement dû par le client : affichage séparé et accord préalable. | CONFIRMÉ | Aucun frais caché. |

## Décisions PCTD, devis et réalisation

| ID | Sujet | Décision courante | Statut | Notes |
|---|---|---|---|---|
| PCTD-001 | Moteur | PCTD centralise la tarification de toutes les prestations MerKora. | CONFIRMÉ | Moteur et référentiel tarifaire séparés. |
| PCTD-002 | Tarifs | L'IA sélectionne les tarifs officiels, ne les invente ni ne les modifie. | CONFIRMÉ | Tarif manquant ou ambigu = revue humaine. |
| PCTD-003 | Devis | Standard, complexe et exceptionnel. | CONFIRMÉ | Contrôle adapté au risque. |
| PCTD-004 | Validation | Validation administrative ou délégation explicite, auditée. | CONFIRMÉ | Pas d'envoi automatique non validé. |
| PCTD-005 | Validité | Quinze jours. | CONFIRMÉ | Renouvellement = nouvel examen. |
| PCTD-006 | Négociation | Retirer/simplifier des modules, alternative ou réalisation par phases. | CONFIRMÉ | Nouvelle version du devis. |
| PCTD-007 | Prix accepté | Verrouillé après acceptation ; aucun changement unilatéral. | CONFIRMÉ | Supplément soumis à accord. |
| PCTD-008 | Corrections | Défauts dans le périmètre accepté corrigés gratuitement. | CONFIRMÉ | Nouvelles fonctions = nouveau devis. |
| PCTD-009 | Non-double-facturation | Le total projet et les allocations d'étapes ne sont pas additionnés automatiquement. | CONFIRMÉ | Un mode commercial par devis. |
| PCTD-010 | Architecture | Tarif autonome gratuit dans le référentiel de prestations courant. | CONFIRMÉ | Les exemples antérieurs de 150 GDJ sont illustratifs, pas tarif officiel. |
| PCTD-011 | Tarifs métier manquants | Les montants non retrouvés ne doivent pas être inventés. | CONFIRMÉ | Conserver comme non validés jusqu'à vérification. |
| PCTD-012 | Modes commerciaux | Un devis choisit un seul mode : produit packagé, projet modulaire, prestation autonome ou coûts externes. | CONFIRMÉ | Ne jamais mélanger un prix global et des étapes facturées. |
| PCTD-013 | Produit packagé | Un seul prix global facturable ; modules et étapes de production sont des allocations incluses. | CONFIRMÉ | Une seule ligne principale de produit. |
| PCTD-014 | Projet modulaire | Les modules retenus sont détaillés et facturables ; les étapes de production restent internes. | CONFIRMÉ | Pas de ligne de total projet ajoutée aux modules. |
| PCTD-015 | Prestation autonome | Une prestation supplémentaire vendue seule utilise son tarif autonome PCTD. | CONFIRMÉ | Ne pas la cumuler artificiellement avec un prix complet de projet. |
| PCTD-016 | Coûts externes | Domaines, hébergement, licences et fournisseurs sont affichés séparément des prestations MerKora. | CONFIRMÉ | Les coûts externes ne sont pas débités comme consommation GDJ MerKora. |
| PCTD-017 | Totaux | Séparer le sous-total des prestations MerKora, les coûts externes et le total client. | CONFIRMÉ | Total client = prestations MerKora + coûts externes ; aucune double addition des étapes. |
| PCTD-018 | Conversion GDJ | Le sous-total des prestations MerKora est converti à 4 GDJ par FCFA/XOF ; les coûts externes restent séparés en FCFA. | CONFIRMÉ | Les coûts externes ne deviennent pas une consommation GDJ MerKora. |

## Décisions réalisation et exploitation

| ID | Sujet | Décision courante | Statut | Notes |
|---|---|---|---|---|
| DEL-001 | Paiement par étapes | Possible pour les projets importants ; échéances et livrables écrits dans le devis. | CONFIRMÉ | Les petits projets peuvent être payés en une fois. |
| DEL-002 | Suspension | Un projet peut être suspendu sans perdre les documents, travaux ou historique des paiements. | CONFIRMÉ | Modalités de reprise au contrat. |
| DEL-003 | Réception | Procès-verbal numérique de réception comparant périmètre promis et livré. | CONFIRMÉ | Rattaché à la version du devis acceptée. |
| DEL-004 | Garantie corrective | Trente jours après livraison. | CONFIRMÉ | Corrections dans le périmètre gratuites. |
| DEL-005 | Maintenance | Facultative après garantie, sauf engagement contractuel spécifique. | CONFIRMÉ | Frais distincts de l'hébergement. |
| DEL-006 | Propriété | Le client récupère les livrables et le code source prévu au contrat après paiement intégral. | CONFIRMÉ | Composants génériques et licences tierces restent distincts. |
| DEL-007 | Sortie de MerKora | Le client peut faire héberger/maintenir son application ailleurs. | CONFIRMÉ | Service de migration payant proposé mais validation non retrouvée. |
| DEL-008 | Domaine | .com/.net/.org/.bj : 15 000 FCFA/an, configuration incluse. | CONFIRMÉ | Domaines spécialisés au cas par cas. |
| DEL-009 | Hébergement | Light 3 000/mois ou 30 000/an ; Pro 6 000/mois ou 60 000/an ; Avancé 12 000/mois ou 120 000/an. | CONFIRMÉ | Extras soumis à analyse et consentement. |
| DEL-010 | Sauvegardes | Sauvegardes quotidiennes, stockage indépendant, rétention de référence de 30 jours pour les services hébergés. | CONFIRMÉ | Conditions spécifiques au contrat de livraison. |

## Décisions techniques et sécurité

| ID | Sujet | Décision courante | Statut | Notes |
|---|---|---|---|---|
| TECH-001 | Architecture | Monolithe modulaire Next.js/TypeScript au départ. | CONFIRMÉ | Pas de microservices prématurés. |
| TECH-002 | Base | Réutiliser les tables financières existantes ; pas de sous-système parallèle. | CONFIRMÉ | PCTD s'adapte au modèle existant. |
| TECH-003 | Supabase | RLS sur toutes les tables exposées et contrôle serveur complémentaire. | CONFIRMÉ | Vérifier les permissions réelles avant toute migration. |
| TECH-004 | Secrets | Aucune clé service_role dans le navigateur. | CONFIRMÉ | Secrets uniquement côté serveur. |
| TECH-005 | Migrations | Additives, revues, testées sur branche isolée avant production. | CONFIRMÉ | Aucune suppression/reset des données existantes. |
| TECH-006 | Environnements | Local, preview/PR, production séparés. | CONFIRMÉ | Déploiement production uniquement après accord explicite. |
| TECH-007 | Déploiement | Aucune fusion ou production automatique dans le cadre de cette autorisation. | CONFIRMÉ | Préviews seulement si gratuites et reliées au PR. |

## Points bloquants à résoudre avant activation commerciale

1. Montant du parrainage : 500 GDJ ou 1 000 GDJ pour chaque personne.
2. Cumul éventuel du parrainage avec le bonus de bienvenue.
3. Autoriser ou non les transferts fractionnaires (0,5 GDJ ou autre).
4. Bonus d'abonnement annuel et fréquence de son attribution.
5. Limites précises des clients invités pour Découverte et Organisation.
6. Politique finale de suppression/récupération de compte et délais.
7. Les quinze familles complètes du catalogue PCTD et leurs tarifs manquants.
8. Politique de migration technique payante.
9. Assistance prioritaire Organisation.
10. Règles de conservation et export des pièces jointes IDP.
11. Format public définitif du numéro de portefeuille GDJ.

## Historique de cette version

- 2026-11-29 : première consolidation structurée dans le dépôt depuis les décisions connues, les documents de travail et les enregistrements consultés.
- 2026-11-29 : précision des quatre modes commerciaux PCTD et de la séparation des coûts externes (PCTD-012 à PCTD-017).
- Toute nouvelle décision doit être ajoutée ci-dessous avec son identifiant et son statut, sans réécrire silencieusement l'historique.
