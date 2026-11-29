# ADR — Lancement hybride des projets après paiement

- **Statut :** accepté
- **Date :** 29 novembre 2026
- **Périmètre :** MerKora GDJ — passage du paiement confirmé à la réalisation par la Fabrique

## Contexte

Le paiement d'une facture GDJ doit préparer le démarrage du projet sans imposer une intervention administrative répétitive. Toutefois, les projets MerKora ne suivent pas tous le même processus opérationnel. Certains peuvent être transmis directement à la Fabrique ; d'autres, notamment certains parcours IDP, exigent une action du personnel (contrôle, affectation, préparation ou déclenchement).

Un paiement confirmé ne vaut pas, à lui seul, autorisation de contourner les validations de projet, le consentement du client, les contrôles de sécurité ou les autorisations d'exécution.

## Décision

Adopter un **lancement hybride avec automatisation prioritaire** :

1. Le paiement confirmé déclenche automatiquement la préparation du lancement : création/actualisation de l'événement durable, vérification du dossier, rattachement du devis accepté et de la facture, et évaluation des prérequis.
2. Chaque projet possède un mode de lancement explicite :
   - `automatic` : la Fabrique peut être déclenchée automatiquement dès que tous les prérequis sont satisfaits ;
   - `staff_required` : le dossier est préparé et affecté/notifié au personnel autorisé ; un membre du personnel déclenche le lancement après ses contrôles.
3. Le mode est proposé à partir du type de projet et de son parcours métier, puis peut être confirmé ou ajusté par un administrateur autorisé. Le système ne doit pas déduire qu'un projet est automatisable uniquement parce que son paiement est confirmé.
4. L'automatisation est le choix par défaut lorsque le parcours est explicitement déclaré automatisable et que tous les contrôles sont satisfaits. Un parcours nécessitant une action humaine reste en attente du personnel.
5. Les deux modes restent traçables, idempotents et rejouables sans double lancement.

## Séquence cible

1. Le client accepte une version précise du devis.
2. MerKora génère la facture à partir de ce snapshot.
3. Le client règle la facture en GDJ ; le serveur confirme atomiquement le débit, le reçu et l'événement d'outbox.
4. Un dispatcher traite l'outbox de façon idempotente et prépare le dossier de réalisation.
5. Il vérifie notamment : propriété du dossier, devis/facture payés, consentement requis, version de plan et empreintes cohérentes, approbations administratives et autorisation d'exécution.
6. Si le mode est `automatic` et tous les prérequis sont satisfaits, le dispatcher déclenche le worker autorisé.
7. Si le mode est `staff_required`, l'événement passe à un état d'attente d'action humaine ; le personnel autorisé déclenche ensuite le worker depuis l'espace de suivi.
8. Si un prérequis manque, le dossier reste en attente avec un motif explicite ; il n'est ni supprimé ni lancé de force.

## États métier recommandés

- `pending` : événement reçu, non encore traité ;
- `preparing` : vérifications et préparation en cours ;
- `awaiting_authorization` : consentement ou approbation requise manquante ;
- `awaiting_staff` : action du personnel nécessaire ;
- `ready` : toutes les conditions sont satisfaites ;
- `dispatched` : déclenchement transmis au worker ;
- `running` : réalisation en cours, selon le retour du worker ;
- `completed` : réalisation terminée ;
- `failed_retryable` : échec technique récupérable ;
- `blocked` : blocage métier/sécurité nécessitant résolution.

Les noms finaux doivent être alignés sur les contraintes du schéma réel avant migration ; cette liste est un contrat métier proposé, pas une affirmation sur les valeurs déjà acceptées par la base.

## Garde-fous

- Le paiement ne doit jamais créer artificiellement les approbations `admin_review` ou `execution_authorization`.
- Le consentement de traitement IA et les validations requises doivent être explicites et vérifiables.
- Un mode `staff_required` ne peut être converti en `automatic` que par une personne autorisée, avec auteur, date et motif journalisés.
- Un changement de mode après le début du traitement ne doit pas provoquer un second lancement.
- Clés d'idempotence, verrouillage/claim atomique de l'outbox, journal d'événements et reprise contrôlée sont obligatoires.
- Les déclenchements susceptibles d'engager un coût externe (notamment Vercel Sandbox) exigent une autorisation de budget explicite, côté serveur, distincte du paiement et des validations métier. Sans budget préautorisé, l'événement reste en `awaiting_cost_authorization` ; aucun workflow payant n'est déclenché. Cette règle s'applique aux modes automatique et personnel.
- Aucun déploiement, merge, migration de production ou changement de données réelles n'est autorisé par cette décision seule.

## Options considérées

| Option | Avantages | Limites |
|---|---|---|
| Tout automatique | Parcours rapide, peu de travail manuel | Inadapté aux processus qui exigent un contrôle ou une action du personnel |
| Tout manuel | Contrôle humain permanent | Retards, tâches répétitives, dépendance aux disponibilités |
| **Hybride, automatisation prioritaire** | Automatise les cas sûrs et conserve le contrôle humain là où il est nécessaire | Exige une classification métier et une orchestration fiable |

## Conséquences

### Positives
- Le paiement prépare immédiatement la suite du parcours.
- Le personnel n'a pas à relancer manuellement les projets entièrement automatisables.
- Les parcours IDP et autres processus nécessitant une intervention peuvent conserver leur étape humaine.
- Le suivi client et administrateur peut afficher clairement l'étape et le motif d'attente.

### Coûts et limites
- Il faut définir le mode de lancement au niveau du type/parcours de projet.
- Le dispatcher d'outbox et son raccordement sécurisé au worker restent à implémenter et tester. La fonction pure de décision existe, mais n'est pas encore appelée par un dispatcher runtime.
- Les approbations de projet, le consentement et les coûts externes doivent rester distincts du simple paiement.

## Prochaines actions

1. Auditer les contrats réels du worker, les états SQL existants, les approbations et les identifiants de workflow avant de choisir les valeurs persistées.
2. Écrire des tests comportementaux du dispatcher : mode automatique, mode personnel, autorisation absente, doublon d'événement, échec récupérable et reprise.
3. Implémenter la logique pure de décision du mode et les transitions d'état (première tranche ajoutée dans `src/lib/merkora-core/factory-handoff-orchestration.ts`).
4. Concevoir le claim idempotent de l'outbox et le contrat d'appel du worker (`docs/architecture/factory-handoff-dispatcher-contract.md`).
5. Tester sur environnement local gratuit ou isolé déjà autorisé ; ne pas créer de ressource payante.
6. Présenter séparément toute demande de migration réelle, déploiement ou dépense externe.

