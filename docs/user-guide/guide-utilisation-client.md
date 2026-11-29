# Guide d'utilisation client — MerKora GDJ

**Version :** guide de la version de travail.  
**Important :** ce guide distingue les parcours déjà présents dans l'application des modules encore en préparation. Une fonction décrite comme « en préparation » n'est pas une promesse qu'elle est déjà disponible.

## 1. Découvrir les trois parcours

Depuis l'accueil MerKora, trois parcours sont conçus :

- **Catalogue :** pour choisir un type de produit et un parcours métier.
- **IDP :** pour être accompagné par un conseiller humain.
- **DRT :** pour expliquer son besoin à MerKora et construire progressivement une compréhension structurée.

Ils restent indépendants. Choisir un parcours ne déclenche pas automatiquement un autre parcours et ne copie pas silencieusement son dossier.

## 2. Démarrer avec DRT

### Étape 1 — Ouvrir la conversation

Ouvre `/conversation` depuis l'accueil.

Décris librement ce que tu souhaites créer, améliorer ou résoudre. Tu n'as pas besoin de connaître les termes techniques.

Exemple : explique ton activité, ce qui ne fonctionne pas aujourd'hui, les personnes concernées et ce que tu aimerais obtenir.

### Étape 2 — Répondre progressivement

MerKora avance une question principale à la fois.

- Réponds avec tes propres mots.
- Ajoute des précisions si nécessaire.
- Utilise « Je préfère passer cette question » lorsque tu ne peux pas encore répondre.
- Tu peux corriger une compréhension incorrecte.
- Le système doit réutiliser les informations déjà communiquées et éviter les répétitions.

Le diagnostic normal et la compréhension initiale ne consomment pas de GDJ.

### Étape 3 — Examiner la synthèse

Lorsque MerKora estime disposer d'assez d'informations, elle présente une synthèse provisoire.

Tu peux :
- confirmer si elle est fidèle ;
- expliquer ce qui doit être corrigé ;
- différer ta validation et revenir plus tard.

Une proposition de MerKora n'est pas considérée comme une décision du client tant que tu ne l'as pas validée.

### Étape 4 — Continuer vers la vérification

Après la compréhension initiale, le lien vers l'écran 03 permet de vérifier les éléments du dossier et de poursuivre la structuration.

Les éléments confirmés, les hypothèses, les déductions et les inconnues doivent rester distingués.

## 3. Sauvegarder et retrouver un dossier

### Sauvegarde locale

Le dossier est enregistré sur l'appareil au fur et à mesure des validations. Les brouillons de saisie sont conservés dans la session du navigateur.

Pour éviter de perdre un travail :
- ne supprime pas les données du navigateur avant d'avoir vérifié la synchronisation ;
- conserve l'accès au navigateur sur lequel tu as commencé si tu n'es pas connecté ;
- connecte-toi pour retrouver le dossier sur d'autres appareils.

### Synchronisation cloud

Pour un utilisateur authentifié, MerKora tente de synchroniser automatiquement le dossier vers son compte après une courte pause suivant une mise à jour.

La synchronisation utilise le dossier cloud appartenant à ton compte. Un autre utilisateur ne doit pas pouvoir consulter ton dossier.

Si le cloud est indisponible, le dossier local reste conservé.

### Conflit entre appareils

Si une autre version du dossier a été modifiée ailleurs :
- MerKora signale le conflit ;
- la copie locale est conservée ;
- aucune version n'est écrasée silencieusement ;
- ouvre « Mes projets » pour examiner les dossiers et choisir la version à restaurer.

Ne supprime pas ta copie locale avant d'avoir vérifié le contenu du dossier cloud.

## 4. Gérer ses projets

Ouvre `/projects` pour consulter :

- les dossiers présents sur cet appareil ;
- les dossiers synchronisés sur ton compte ;
- la version locale ;
- la version cloud connue ;
- la date de dernière mise à jour.

Tu peux lancer une synchronisation manuelle ou restaurer une copie cloud sur l'appareil. La restauration ne supprime pas l'original cloud. Si une copie locale non synchronisée ou une version divergente existe, MerKora bloque la restauration et conserve la copie locale : synchronise-la ou résous le conflit avant de réessayer. Une conversation DRT encore ouverte doit également être sauvegardée localement avant qu'une autre version soit restaurée.

Si un conflit est signalé, ne force pas un remplacement avant d'avoir comparé les versions.

## 5. Créer et utiliser un compte

Ouvre `/auth`.

### Créer un compte
1. Choisis « Créer un compte ».
2. Renseigne ton nom ou prénom.
3. Renseigne ton adresse e-mail.
4. Choisis un mot de passe d'au moins huit caractères.
5. Consulte l'e-mail de confirmation si cette vérification est activée.

### Se connecter
1. Choisis « Connexion ».
2. Renseigne ton adresse et ton mot de passe.
3. Après connexion, ouvre ton espace personnel.

Le compte permet de retrouver et synchroniser les dossiers. MerKora ne stocke pas ton mot de passe dans le navigateur.

## 6. Utiliser le Catalogue

Ouvre `/catalogue`.

Le Catalogue distingue :
- le type de produit ;
- le domaine d'activité ;
- les parcours de configuration métier.

Un même produit peut servir plusieurs domaines et un projet peut combiner plusieurs fonctions.

Sélectionne un configurateur métier pour commencer. Le configurateur spécialisé pose des questions adaptées à ce type de projet.

**État :** le catalogue et les configurateurs de départ sont présents. Les offres commerciales, tarifs, délais et commandes ne sont pas encore publiés tant qu'ils n'ont pas été validés.

## 7. IDP — accompagnement humain

IDP est prévu pour les personnes qui souhaitent travailler avec un conseiller humain.

Le parcours cible comprend :
- demande d'accompagnement ;
- attribution d'un conseiller ;
- conversation dédiée ;
- partage de documents ;
- versions du dossier ;
- corrections ;
- validation explicite du client ;
- suivi.

**État :** l'écran IDP indique actuellement que le service est en préparation. Il ne faut pas considérer qu'une demande est déjà transmise à un conseiller.

## 8. Portefeuille GDJ, abonnements et paiements

Le modèle commercial prévoit un portefeuille GDJ, quatre abonnements et des prestations facturées selon le PCTD.

Cependant, les fonctions de portefeuille, de recharge, de transfert, de parrainage et de paiement ne doivent être utilisées que lorsqu'elles sont officiellement activées et testées.

Avant toute prestation payante, l'interface devra présenter le montant GDJ, son équivalent FCFA et le résultat attendu. Aucune opération payante ne doit être déclenchée par une simple consultation ou actualisation.

## 9. Confidentialité et contrôle

- Tes dossiers cloud sont associés à ton compte.
- Les autres clients ne doivent pas accéder à tes dossiers.
- Une validation doit être explicite.
- Les données locales restent disponibles si la synchronisation échoue.
- Les conflits de versions sont signalés au lieu d'être écrasés.
- Une intégration affichée dans le catalogue des outils ne signifie pas qu'elle est connectée.

## 10. Où en est chaque fonction ?

| Fonction | État dans la version de travail |
|---|---|
| Conversation DRT initiale | Présente |
| Diagnostic adaptatif | Fondations présentes |
| Synthèse et correction | Présentes |
| Dossiers locaux | Présents |
| Synchronisation cloud | Implémentation en cours de validation |
| Catalogue | Présent |
| Configurateurs spécialisés | Parcours de départ présents |
| IDP | En préparation |
| Portefeuille GDJ | Noyau métier en développement ; pas de transfert réel activé |
| Abonnements | Spécification disponible ; activation à construire |
| Parrainage | Montant à confirmer avant activation |
| Devis PCTD | Fondations administratives en préparation |
| Réalisation et livraison | À construire |
| Organisation et départements | À construire |
