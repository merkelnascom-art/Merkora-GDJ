# MerKora GDJ — plan de vérification du checkout et du lancement

## État préalable

- La migration `202611290009_gdj_invoice_checkout_factory_handoff.sql` est présente dans cette branche.
- Elle n'a pas été appliquée au projet Supabase connecté.
- La fonction Edge `gdj-factory-handoff-dispatcher` est présente dans le dépôt, mais n'est pas déployée dans le projet Supabase connecté.
- Le worker `factory-worker` déjà déployé ne doit pas être appelé pendant les essais de validation du checkout.
- Le workflow `merkora-factory-worker.yml` démarre un Vercel Sandbox : ne pas le lancer sans autorisation explicite du budget externe.

## Préparation d'un environnement de test

1. Utiliser un projet Supabase de test distinct de la production, ou un environnement local jetable.
2. Vérifier les migrations déjà présentes et appliquer les migrations du dépôt dans l'ordre.
3. Configurer les secrets de la fonction dispatcher uniquement dans cet environnement de test.
4. Créer des comptes de test client et administrateur, avec des portefeuilles GDJ de test.
5. Garder l'autorisation du budget externe désactivée pendant les tests de paiement et de préparation.

## Scénarios de test

### A. Devis et facture

- Enregistrer un brouillon PCTD avec des totaux cohérents en XOF et GDJ.
- Publier une nouvelle version immuable.
- Accepter exactement cette version côté client.
- Vérifier qu'une facture unique est créée et qu'une nouvelle tentative d'acceptation ne crée pas de doublon.
- Vérifier qu'une version non publiable ou un snapshot incohérent ne produit pas de facture.

### B. Paiement GDJ

- Payer une facture avec un solde insuffisant : aucun débit, aucune facture acquittée, aucun reçu payé.
- Payer avec un solde suffisant : un débit, un reçu payé, une facture marquée payée, une ligne outbox et un lancement commercial liés à la même demande.
- Répéter la même opération avec la même clé d'idempotence : aucun second débit.
- Réutiliser la même clé d'idempotence pour une autre facture : opération refusée.
- Rejouer le paiement d'une facture déjà payée : le reçu existant est renvoyé, sans nouveau débit.

### C. Garde-fous du lancement

- Mode non classifié : aucun dispatch automatique.
- Mode `automatic`, mais plan absent ou empreinte incorrecte : attente des prérequis.
- Validation de périmètre client, revue admin ou autorisation d'exécution manquante : attente des autorisations.
- Consentement explicite au traitement IA absent : aucun job exécutable.
- Budget externe non autorisé : dossier en attente de budget, aucun workflow GitHub déclenché.
- Mode `staff_required` : préparation du job, puis attente d'une action du personnel.
- Action demandée par un compte non autorisé : refus.
- Action du personnel autorisé, mais budget externe absent : attente du budget.

### D. Idempotence et reprise

- Deux appels concurrents sur la même outbox : un seul obtient le bail de traitement.
- Un bail expiré peut être repris sans créer un deuxième job.
- Un résultat de dispatch GitHub incertain devient `dispatch_unknown` et n'est pas relancé automatiquement.
- Une erreur récupérable est enregistrée sans effacer le reçu de paiement.
- Un dossier terminé, bloqué ou déjà dispatché ne doit pas être repris comme un nouveau lancement.

### E. Lancement réel de la Fabrique — essai séparé et autorisé

À effectuer seulement après validation des scénarios précédents et autorisation explicite du budget externe :

1. Vérifier le mode `automatic` ou l'action du personnel autorisé.
2. Vérifier les approbations et les empreintes du plan.
3. Autoriser explicitement un budget externe.
4. Déclencher un seul projet de test.
5. Suivre le workflow GitHub Actions, le worker, les preuves produites et les coûts réels.
6. Réconcilier manuellement tout état `dispatch_unknown` avant une nouvelle tentative.

## Critères de réussite

- Aucun débit GDJ en double.
- Aucun reçu payé sans débit correspondant.
- Aucun outbox sans paiement et facture correspondants.
- Aucun job sans plan exact, approbations et consentement requis.
- Aucun lancement automatique en mode `staff_required`.
- Aucun lancement externe sans autorisation explicite du budget.
- Toute reprise reste idempotente et traçable.
- Le worker ne peut pas être considéré comme validé tant qu'un essai isolé avec preuves n'a pas été réalisé.
