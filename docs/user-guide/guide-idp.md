# Guide IDP — Accompagnement humain

## 1. À quoi sert IDP ?

IDP est le parcours d'accompagnement humain de MerKora GDJ. Le client explique son activité, son idée ou sa difficulté à l'équipe MerKora. Un conseiller peut ensuite clarifier le besoin, préparer le dossier, échanger avec le client et lui soumettre des versions successives à examiner.

IDP reste indépendant des parcours Catalogue et DRT. Une demande IDP ne crée pas automatiquement un dossier DRT, ne copie pas les réponses d'un autre parcours et ne déclenche pas une prestation payante.

## 2. Parcours du client

1. Se connecter ou créer un compte MerKora.
2. Ouvrir l'espace IDP.
3. Donner un titre à la demande et expliquer le besoin avec ses propres mots. Aucun vocabulaire technique n'est nécessaire.
4. Envoyer la demande. Elle est conservée dans le compte et apparaît dans la liste « Mes demandes IDP ».
5. Ouvrir une demande pour consulter son état et les messages qui lui sont destinés.
6. Répondre au conseiller depuis la conversation.
7. Quand une version du dossier est publiée pour examen, lire son contenu et choisir :
   - Valider cette version ;
   - Demander des modifications ;
   - Reporter sa décision.
8. Retrouver l'historique des versions et des décisions dans le même dossier.

La validation porte sur une version précise. Si le conseiller apporte ensuite une modification, il doit publier une nouvelle version ; l'ancienne n'est pas écrasée.

## 3. Parcours du conseiller

1. Se connecter avec un compte autorisé de l'équipe.
2. Ouvrir « Mes demandes IDP ».
3. Consulter uniquement les demandes affectées à son compte.
4. Lire la demande initiale et l'historique des échanges.
5. Répondre au client avec un message visible par celui-ci, ou ajouter une note interne destinée à l'équipe.
6. Faire évoluer le statut dans les transitions autorisées.
7. Préparer le dossier avec les informations comprises : résumé du projet, objectifs, fonctionnement, fonctionnalités, rôles, données, intégrations, contraintes, sécurité et questions restantes.
8. Publier une nouvelle version avec un résumé des changements. Cette publication fait passer la demande à l'état « À valider ».

Le conseiller ne peut pas approuver à la place du client. Il ne peut pas non plus rendre une demande visible à un autre conseiller en changeant simplement l'URL : l'accès est contrôlé côté serveur et par les règles RLS.

## 4. Parcours de l'administrateur

1. Ouvrir la file « Demandes IDP » dans l'administration.
2. Consulter les demandes reçues et leur état.
3. Choisir un membre autorisé de l'équipe.
4. Indiquer obligatoirement le motif de l'affectation.
5. Enregistrer l'affectation ou la réaffectation. L'historique conserve l'auteur, le destinataire, le motif et la date.
6. Suivre les demandes et ouvrir les dossiers si nécessaire.

L'administrateur peut consulter la file globale. Les affectations et changements de statut doivent rester traçables.

## 5. États utilisés dans la première implémentation

| État technique | Libellé affiché | Sens |
|---|---|---|
| submitted | Demande reçue | Le client vient d'envoyer sa demande. |
| triage | En cours d'examen | L'administration qualifie la demande. |
| assigned | Conseiller affecté | Un membre de l'équipe est responsable du dossier. |
| in_progress | Accompagnement en cours | Le conseiller travaille sur le besoin. |
| waiting_client | Votre réponse est attendue | Une réponse ou une reprise du client est attendue. |
| ready_for_validation | Dossier à valider | Une nouvelle version a été publiée au client. |
| changes_requested | Modifications demandées | Le client a demandé une correction. |
| validated | Dossier validé | Le client a approuvé la version présentée. |
| quoted | Devis préparé | Un devis a été préparé séparément. |
| closed | Demande clôturée | Le traitement IDP est terminé. |
| cancelled | Demande annulée | La demande a été annulée par une action autorisée. |

**Attention :** ce vocabulaire et certaines transitions constituent la première proposition technique. Ils restent à valider avant l'activation publique. Aucun délai de réponse ou SLA n'est promis.

## 6. Confidentialité et sécurité

- Le client consulte uniquement ses propres demandes.
- Le conseiller consulte uniquement les demandes qui lui sont affectées.
- L'administration autorisée peut consulter la file globale.
- Les messages internes sont séparés des messages destinés au client.
- Le client ne reçoit jamais les notes internes.
- Les messages, affectations, événements, versions du dossier et décisions sont conservés comme historique non modifiable par les rôles applicatifs ordinaires.
- Les actions sensibles sont vérifiées côté serveur ; les contrôles de l'interface ne constituent pas la seule protection.

## 7. Tarification

Le dépôt d'une demande, les échanges normaux et la compréhension initiale du besoin ne déclenchent pas automatiquement de débit GDJ.

Si le dossier conduit à une prestation payante, celle-ci doit être présentée séparément dans le processus PCTD, avec son périmètre et son prix. Le client doit donner son accord avant le démarrage. IDP ne publie pas automatiquement un devis et ne lance pas automatiquement une réalisation.

## 8. Limites de cette version

Les éléments suivants ne sont pas activés dans cette tranche :

- ajout et téléchargement de pièces jointes ;
- notifications externes par e-mail ou WhatsApp ;
- engagement de délai de réponse ;
- génération ou publication automatique d'un devis PCTD ;
- paiement ou lancement automatique d'une prestation ;
- transfert automatique d'un dossier IDP vers DRT ou Catalogue.

Les règles de conservation, formats et tailles de pièces jointes, consentements, canaux de notification et éventuels SLA doivent être décidés avant leur activation.

## 9. État de mise en service

Le code du parcours est présent dans la PR #81, encore ouverte et en brouillon. Les contrôles TypeScript, tests unitaires, audit npm et build ont réussi sur le commit de référence consigné dans le journal d'exécution.

La migration SQL IDP est préparée dans le dépôt, mais **elle n'a pas été appliquée à la base Supabase réelle**. Le parcours ne doit donc pas être présenté comme activé en production. Avant toute mise en service, il faut tester la migration dans un environnement isolé, puis vérifier les accès avec plusieurs comptes clients, conseillers et administrateurs.
