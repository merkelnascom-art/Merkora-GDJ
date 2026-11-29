# Politique commerciale PCTD — protection des devis et des clients

**Statut :** règle métier de référence à implémenter et à valider.  
**Portée :** diagnostic commercial, devis, versions, décisions client, modifications de périmètre, remises et facturation GDJ.  
**Principe :** le moteur PCTD reste l'unique source de calcul. Ce document ne crée ni tarif, ni remise automatique, ni droit de débit.

## 1. Parcours gratuit et frontière de facturation

- La découverte, le diagnostic, la compréhension du besoin, la conception et la préparation de la maquette restent accessibles gratuitement jusqu'à la présentation de la maquette.
- Une prestation payante doit avoir un périmètre explicite, un prix calculé côté serveur à partir du registre tarifaire administré et une confirmation explicite du client avant toute opération de paiement.
- Le prix d'une prestation MerKora, les coûts externes/hébergement et les éventuels frais commerciaux doivent rester identifiables séparément dans le détail du devis.
- Les coûts internes d'API, de modèles IA et de fournisseurs utilisés par MerKora sont des coûts d'exploitation de MerKora. Ils ne deviennent pas automatiquement des débits GDJ supplémentaires pour le client.
- Le portefeuille GDJ est le moyen de règlement des factures de projet retenu. Le FCFA sert à recharger le portefeuille selon le taux produit déjà établi ; il ne doit pas être ajouté comme deuxième paiement sur une même facture.
- Une opération payante ne doit pas être débitée avant son exécution selon le contrat de la prestation. En cas d'échec imputable à MerKora, la réservation doit être libérée ou le montant déjà débité restauré par une écriture compensatoire traçable.

## 2. Protection d'un devis accepté

Une acceptation porte toujours sur **une version précise**, jamais sur un devis abstrait ou sur sa dernière version implicite.

Après acceptation :

1. Le snapshot accepté (périmètre, lignes, quantités, tarifs appliqués, coûts externes, totaux XOF/GDJ, validité et conditions) devient la référence contractuelle de cette commande.
2. Le prix accepté ne peut pas être augmenté ou recalculé rétroactivement.
3. Une correction d'erreur d'exécution ou un défaut de conformité par rapport au périmètre accepté est corrigé sans frais supplémentaires pour le client.
4. Une demande nouvelle ou une extension du périmètre est instruite séparément. Elle donne lieu, si elle est payante, à un devis complémentaire ou à une nouvelle version soumise au client.
5. Aucun supplément, débit GDJ, frais additionnel ou changement de prix n'est appliqué sans présentation préalable et accord explicite du client.
6. Un refus ou une demande de modification ne vaut pas acceptation. L'absence de réponse ne vaut jamais accord.

Les versions publiées et les décisions du client restent append-only : on conserve l'historique et on ajoute une nouvelle version ou une nouvelle décision ; on ne réécrit pas une version déjà acceptée.

## 3. Distinguer correction, changement et extension

| Situation | Traitement attendu | Facturation |
|---|---|---|
| Erreur ou défaut de réalisation par rapport au devis accepté | Correction dans le périmètre initial | Gratuite |
| Clarification qui ne change ni le résultat convenu ni les ressources prévues | Clarifier et tracer la décision | Pas de supplément automatique |
| Changement demandé par le client qui remplace un élément équivalent | Évaluer l'impact et confirmer le périmètre révisé | Aucun supplément sans accord |
| Nouvelle fonction, nouveau module, nouveau rôle ou nouvelle intégration | Demande d'évolution et devis complémentaire si nécessaire | Après accord explicite seulement |
| Coût externe nouveau ou modifié | Présenter le fournisseur/la nature du coût et son montant avant engagement | Après accord explicite seulement |
| Écart découvert qui rend le devis initial techniquement irréalisable | Suspendre la partie concernée, expliquer les options et faire valider une solution révisée | Pas de débit additionnel sans validation |

Une correction de défaut ne doit jamais être requalifiée artificiellement en nouvelle fonctionnalité payante.

## 4. Catégories de devis

### Devis standard

- Le besoin, le périmètre et les tarifs sont suffisamment déterminés.
- Le moteur central calcule les lignes à partir des tarifs actifs.
- Le devis est publiable seulement si le calcul est complet et ne comporte aucune alerte bloquante.
- La validité commerciale reste de 15 jours, conformément à la règle existante.

### Devis complexe

- Plusieurs domaines, modules, profils, intégrations, contraintes ou dépendances sont impliqués.
- Le système conserve les éléments confirmés, les hypothèses et les points à vérifier.
- Les lignes non tarifées ou ambiguës restent en revue manuelle ; aucun montant ne doit être inventé.
- Le devis ne devient acceptable qu'après résolution des points bloquants et validation administrative du périmètre.

### Devis exceptionnel

- Le projet présente une contrainte atypique, un risque important, une dépendance fournisseur particulière ou une dérogation commerciale.
- Il est obligatoirement soumis à une revue humaine et à une justification enregistrée.
- Il ne peut pas être publié comme devis ferme tant que les risques, hypothèses, responsabilités, coûts externes et conditions ne sont pas explicités.
- Une exception ne modifie jamais automatiquement le registre officiel des tarifs.

## 5. Adapter le coût sans tromper le client

Si le budget annoncé par le client est inférieur au coût du périmètre demandé, MerKora peut proposer des scénarios transparents :

- **Simplifier :** réduire la complexité d'une fonction sans masquer ce qui est retiré.
- **Retirer :** exclure certains modules ou options du périmètre initial.
- **Alternative moins coûteuse :** proposer une autre solution qui répond au même objectif avec des limites clairement expliquées.
- **Phaser :** répartir la réalisation en étapes autonomes, chacune avec son périmètre, ses conditions et son prix.

Un scénario ajusté constitue un nouveau périmètre à présenter au client. Le prix ne doit pas être abaissé en conservant silencieusement toutes les obligations initiales. Un devis global et des étapes ne sont jamais additionnés automatiquement : le mode commercial choisi par le moteur demeure la source de calcul.

## 6. Remises et dérogations administratives

Une remise n'est jamais implicite et ne modifie pas le tarif officiel.

Toute remise administrative doit conserver au minimum :

- l'identifiant du devis et de sa version ;
- le bénéficiaire et le périmètre précis concernés ;
- le montant ou le taux de remise et la base de calcul ;
- le motif et la justification ;
- l'auteur de la proposition ;
- l'identité de la personne qui valide ;
- la date, la durée de validité et les éventuelles conditions ;
- le montant avant remise, le montant après remise et l'impact sur les totaux XOF/GDJ.

La publication d'un devis remisé doit être une action distincte, contrôlée et auditée. Une remise ne doit pas modifier le registre tarifaire, ni s'appliquer à d'autres clients ou devis par effet de bord. Les règles de cumul avec d'autres avantages restent à définir explicitement avant implémentation.

## 7. Invariants techniques à respecter

- Réutiliser `client_quotes`, `client_quote_versions`, `client_quote_decisions` et `client_invoices` ; ne pas créer une seconde chaîne devis/factures.
- `client_quotes.request_id` étant unique, une demande conserve son groupe de devis et reçoit des versions successives.
- Une version publiée, acceptée ou refusée n'est jamais modifiée ni supprimée.
- Une décision référence l'identifiant exact de la version présentée au client.
- La facture est liée à la version acceptée exacte.
- Le navigateur ne fournit jamais un montant faisant autorité pour le débit GDJ ; le serveur recalcule et contrôle le montant.
- Aucun paiement, débit, publication, lancement de réalisation ou supplément n'est déclenché par simple affichage d'un écran.
- Le calcul reste centralisé dans `src/lib/merkora-core/quote-engine.ts`. Les coûts externes restent séparés des revenus/prestations MerKora dans les détails, tout en respectant le total client GDJ déjà défini.
- Toute opération financière doit être idempotente et traçable ; une restauration est une écriture compensatoire, pas une suppression du ledger.

## 8. Décisions encore ouvertes — ne pas inventer

Les points suivants nécessitent une décision métier explicite avant de devenir des règles automatiques :

- seuils numériques qui distinguent devis standard, complexe et exceptionnel ;
- plafonds, taux maximaux, cumul et autorité finale des remises ;
- durée de validité d'une remise et règles de cumul avec parrainage ou bonus ;
- conditions précises de facturation par phase et événements de paiement associés ;
- méthode d'approbation à plusieurs niveaux pour les dérogations importantes.

Tant que ces décisions ne sont pas validées, le système doit demander une revue humaine et ne pas appliquer de valeur par défaut inventée.
