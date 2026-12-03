# MerKora GDJ — ChatGPT Actions (Supabase natif)

Cette API Next.js est la passerelle d'actions ChatGPT vers les données MerKora GDJ. Elle utilise les tables existantes `client_requests`, `client_quotes` et `client_quote_versions` : aucune base SQLite séparée, aucune migration et aucun nouveau schéma.

## Authentification

Toutes les requêtes doivent inclure `X-API-Key`. Configurez `MERKORA_CHATGPT_ACTIONS_KEY` (au moins 30 caractères) dans les variables serveur Vercel Preview/Test. La route accepte temporairement `MERKORA_API_KEY` en fallback. Ne jamais utiliser un préfixe `NEXT_PUBLIC_`.

Le client Supabase privilégié existant sélectionne la clé Test hors production et la clé Production uniquement quand `VERCEL_ENV=production`. Les secrets ne sont jamais retournés.

## Endpoints

- `GET /api/actions/merkora/v1/projects?status=nouveau&limit=50`
- `GET /api/actions/merkora/v1/projects/{id-ou-project_id}`
- `POST /api/actions/merkora/v1/projects` — `{ "title": "...", "clientEmail": "compte-existant@exemple.com", "payload": {} }`
- `POST /api/actions/merkora/v1/projects/{id}/quote` — `{ "snapshot": {}, "totalAmount": 0, "currency": "XOF", "validUntil": "YYYY-MM-DD" }`
- `PATCH /api/actions/merkora/v1/projects/{id}/status` — `{ "status": "nouveau|devis_envoye|en_fabrication|verification|livre" }`

Le compte client doit déjà exister dans Supabase Auth. Aucun compte n'est créé automatiquement. Les devis sont enregistrés comme brouillons (`published_at = NULL`) et ne sont pas envoyés au client par cette API.

## Séparation des responsabilités

La route refuse toute transition de statut autre que les cinq valeurs documentées. La validation des paiements, remboursements, retraits, publication de devis et décisions financières reste hors du périmètre des Actions ChatGPT et demeure humaine.

## OpenAPI

Importer le schéma ci-dessous dans GPT Actions et configurer l'authentification API Key avec le nom d'en-tête `X-API-Key`.

```yaml
openapi: 3.1.0
info:
  title: MerKora GDJ Actions API
  version: 1.0.0
servers:
  - url: https://merkoragdj-git-feat-merkora-supabase-chatgpt-actions-wall-trade.vercel.app
security:
  - ApiKeyAuth: []
components:
  securitySchemes:
    ApiKeyAuth:
      type: apiKey
      in: header
      name: X-API-Key
paths:
  /api/actions/merkora/v1/projects:
    get:
      operationId: listProjects
      parameters:
        - in: query
          name: status
          schema:
            type: string
            enum: [nouveau, devis_envoye, en_fabrication, verification, livre]
        - in: query
          name: limit
          schema: { type: integer, minimum: 1, maximum: 100 }
      responses:
        "200": { description: Liste des projets MerKora }
    post:
      operationId: createProject
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [title, clientEmail]
              properties:
                title: { type: string, maxLength: 160 }
                clientEmail: { type: string, format: email }
                payload: { type: object }
      responses:
        "201": { description: Projet créé }
  /api/actions/merkora/v1/projects/{id}:
    get:
      operationId: getProject
      parameters:
        - in: path
          name: id
          required: true
          schema: { type: string }
      responses:
        "200": { description: Dossier et devis du projet }
  /api/actions/merkora/v1/projects/{id}/quote:
    post:
      operationId: saveQuoteDraft
      parameters:
        - in: path
          name: id
          required: true
          schema: { type: string }
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [snapshot, totalAmount, validUntil]
              properties:
                snapshot: { type: object }
                totalAmount: { type: integer, minimum: 0 }
                currency: { type: string, pattern: "^[A-Z]{3}$" }
                validUntil: { type: string, format: date }
      responses:
        "201": { description: Brouillon de devis sauvegardé }
  /api/actions/merkora/v1/projects/{id}/status:
    patch:
      operationId: updateProjectStatus
      parameters:
        - in: path
          name: id
          required: true
          schema: { type: string }
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [status]
              properties:
                status:
                  type: string
                  enum: [nouveau, devis_envoye, en_fabrication, verification, livre]
      responses:
        "200": { description: Statut mis à jour }
```
