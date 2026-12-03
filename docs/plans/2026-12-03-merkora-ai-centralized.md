# MerKora AI Central Orchestration Implementation Plan

> **For agentic workers:** Use the host's available task-by-task implementation workflow. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make MerKora AI the shared conversational and operational intelligence across diagnosis, visual design, PCTD quoting, factory orchestration, and delivery while preserving the existing engines and their approval boundaries.

**Architecture:** A server-side orchestrator receives the user's natural-language request, loads one authorized and versioned project dossier, selects a capability-specific workflow, and invokes existing MerKora engines through typed tools. OpenAI is the primary model and Gemini is the configured alternative; provider selection never changes business rules. Every AI suggestion is recorded separately from client/admin validation, and irreversible or paid actions remain behind existing server-side authorization gates.

**Tech Stack:** Next.js 16 App Router, TypeScript, Supabase server client, Vercel AI Gateway / provider APIs, Vitest 5, GitHub Actions, Vercel Preview, Supabase Test.

## Global Constraints

- Work from `test/ai-keys-diagnostic` as the consolidation baseline. This implementation branch is `integration/merkora-ai-centralized`; changes return through a reviewed PR to the test branch.
- No changes to `main`, Production Vercel, Production Supabase, production secrets, or live customer records.
- No database migrations, schema changes, resets, or deletions in this implementation tranche.
- Preserve the existing PCTD pricing contract: one global initial project price selected from the product-type base and eligible métier tariff, then the project-wide complexity multiplier (0.8 / 1 / 1.35 / 1.75). Never price every selected feature, role, integration, notification, or workspace as a separate initial project line.
- Preserve all subscription plans, quotas, entitlements, GDJ rules, payment rules, and provider webhook contracts. The AI cannot modify these policies.
- The active Test Supabase catalogue currently contains 233 PCTD tariff rows, 228 active rows, and 175 fixed project-price rows. The checked-in master price list declares 201 client services + 6 internal costs (207 entries), while PR #83 describes 200 + 6 (206 entries). Reconcile this difference against the live rows before any catalogue seed or edit. The catalogue and tariff records are authoritative; the model must not invent prices.
- Existing project evidence, user-confirmed facts, AI deductions, AI hypotheses, and client/admin approvals must remain distinguishable and versioned.
- Ask adaptive questions one at a time. Reuse confirmed information and do not ask clients to decide technical details the system can safely recommend.
- Client confirmation is required for scope, visual identity, material changes, and project acceptance. Admin authorization is required for quote publication, commercial exceptions, paid factory execution, and delivery release.
- A generated mockup is a proposal, not a production application or an order to build. A successful factory build is not a production deployment.
- Never expose provider keys, service-role credentials, private notes, or another customer's dossier to the browser or to the model context.
- No automatic payment, refund, withdrawal, account deletion, quote publication, factory dispatch, external spend, merge to `main`, or Production deployment from an AI suggestion.

---

### Task 1: Define the shared MerKora AI runtime and provider routing

**Files:**
- Create: `src/lib/merkora-ai/contracts.ts`
- Create: `src/lib/merkora-ai/provider-router.ts`
- Create: `src/lib/merkora-ai/provider-router.test.ts`
- Create: `src/lib/merkora-ai/orchestrator.ts`
- Create: `src/lib/merkora-ai/orchestrator.test.ts`
- Modify: `app/api/assistant/route.ts`
- Reuse: `app/api/admin/ai-diagnostics/route.ts`
- Reuse: `src/lib/ai/provider-diagnostics.ts`

**Interfaces:**
- `ProjectEvidence`: `{ id: string; value: unknown; source: "client" | "admin" | "catalogue" | "system" | "ai"; status: "proposed" | "confirmed" | "rejected" | "superseded"; version: number; createdAt: string }`.
- `MerkoraProjectContext`: authorized project identity, journey, dossier version, evidence list, active proposal, workspace plan, quote snapshot reference, approvals, and unresolved questions.
- `MerkoraIntent`: `"answer" | "diagnose" | "design" | "quote" | "factory_plan" | "delivery_review" | "project_change"`.
- `ProviderResult`: provider/model, response, latency, status, and safe diagnostic metadata; never contains an API key.
- `routeWithProviderFallback(input)`: OpenAI primary; Gemini alternative only when configured and permitted. Retry Gemini for transient OpenAI failures (timeout, network, 429, 5xx); do not silently bypass invalid-key or permission failures.
- `orchestrateMerkoraRequest(input)`: returns a typed answer/proposal/next-question/tool-result and an audit summary; it never directly performs an irreversible commercial action.

- [ ] **Step 1: Add the focused failing tests**

Test provider selection for OpenAI success, transient OpenAI failure followed by Gemini success, missing Gemini configuration, both providers unavailable, invalid OpenAI key, and permission-denied responses. Assert that secrets are absent from results and logs. Test orchestrator intent classification and ensure an unknown or unauthorized project cannot be loaded.

- [ ] **Step 2: Verify the relevant failures**

Run: `npx vitest run src/lib/merkora-ai/provider-router.test.ts src/lib/merkora-ai/orchestrator.test.ts`

Expected: tests fail because the contracts and routing behavior do not yet exist.

- [ ] **Step 3: Implement the minimum runtime**

Add typed contracts and a server-only provider router. Reuse the existing provider diagnostic classifier. Keep provider credentials in server environment variables. Use bounded timeouts and return explicit provider degradation states. Add the orchestrator as a policy-aware coordinator, not a second tariff or subscription engine. Replace the static-only assistant path with the orchestrator while retaining a deterministic safe fallback when both providers are unavailable.

- [ ] **Step 4: Verify the focused pass**

Run: `npx vitest run src/lib/merkora-ai/provider-router.test.ts src/lib/merkora-ai/orchestrator.test.ts`

Expected: all provider and orchestrator contract tests pass.

- [ ] **Step 5: Run affected integration checks**

Run: `npm run typecheck` and `npx vitest run src/lib/ai/provider-diagnostics.test.ts src/lib/merkora-ai`

Expected: no type errors; provider and orchestrator tests pass.

- [ ] **Step 6: Commit the passing deliverable**

`feat(ai): add central MerKora provider runtime`

### Task 2: Connect the orchestrator to the shared project dossier and existing tools

**Files:**
- Create: `src/lib/merkora-ai/project-context.ts`
- Create: `src/lib/merkora-ai/project-context.test.ts`
- Create: `src/lib/merkora-ai/tool-registry.ts`
- Create: `src/lib/merkora-ai/tool-registry.test.ts`
- Create: `app/api/merkora-ai/route.ts`
- Modify: `app/api/assistant/route.ts`
- Port selectively from PR #89: `app/api/actions/merkora/v1/[...segments]/route.ts` and `CHATGPT_ACTIONS_SUPABASE.md`

**Interfaces:**
- `loadAuthorizedProjectContext(actor, projectId)`: loads only a project the authenticated client owns or an admin is authorized to access.
- `MerkoraTool`: stable tool id, allowed actor roles, required project state, input schema, output schema, and execution class (`read`, `proposal`, `approval_required`).
- Initial tools: read project dossier, append an AI proposal, ask/record the next adaptive question, build a visual brief, calculate a PCTD preview using the existing engine, prepare a factory plan, and prepare a delivery checklist.
- `POST /api/merkora-ai`: authenticated conversation endpoint with project-scoped context and structured tool execution.

- [ ] **Step 1: Add failing authorization and context tests**

Test client ownership, admin access, unknown project, stale dossier version, cross-project tool invocation, rejected proposal, and append-only evidence history. Assert that an AI-generated value is never stored as client-confirmed evidence.

- [ ] **Step 2: Verify the relevant failures**

Run: `npx vitest run src/lib/merkora-ai/project-context.test.ts src/lib/merkora-ai/tool-registry.test.ts`

Expected: tests fail because project-scoped context and tool permissions are not yet implemented.

- [ ] **Step 3: Implement context and tool registry**

Build a server-side context adapter over the existing Supabase schema and dossier formats. Use the authenticated server client and current RLS model; do not introduce a service-role shortcut for client requests. Reuse the GPT Actions route only after verifying the Test Preview service-role configuration and authenticated read/write path. Treat any data returned by tools as data, never as model instructions.

- [ ] **Step 4: Verify the focused pass**

Run: `npx vitest run src/lib/merkora-ai/project-context.test.ts src/lib/merkora-ai/tool-registry.test.ts`

Expected: ownership, role, version, and provenance tests pass.

- [ ] **Step 5: Run affected integration checks**

Run: `npm run typecheck` and `npx vitest run src/lib/merkora-ai`

Expected: context and tool contracts compile and pass.

- [ ] **Step 6: Commit the passing deliverable**

`feat(ai): connect MerKora AI to authorized project dossiers`

### Task 3: Synchronize diagnosis, catalogue, visual studio, and PCTD

**Files:**
- Modify: `src/lib/merkora-core/project-diagnostic.ts` only where an adapter is required
- Modify: `src/lib/merkora-core/solution-proposal.ts` only where an adapter is required
- Reuse: `src/lib/merkora-core/project-quote-scope.ts`
- Reuse: `src/lib/merkora-core/screen-seven-submission.ts`
- Reuse: `src/lib/merkora-core/screen-seven-visual.ts`
- Reuse: `src/lib/merkora-core/tariff-registry.ts`
- Modify: `app/workspace-design/page.tsx` only after selectively porting and reviewing PR #85
- Create: `src/lib/merkora-ai/engine-adapters.test.ts`

**Interfaces:**
- `diagnoseProject(context)`: produces evidence-backed findings, contradictions, and exactly one next question when more client information is required.
- `buildVisualProposal(context)`: derives the visual brief and mockup model from confirmed project evidence, preserving client-accepted components and labeling AI suggestions.
- `previewProjectQuote(context)`: calls `buildProjectQuoteScope` and `evaluateQuoteWithRegistry`; returns the existing global-project pricing result and tariff version.
- `proposeProjectChange(context, changeRequest)`: versions the proposal, identifies affected screens/functions/permissions/price implications, and requests client confirmation before applying it.

- [ ] **Step 1: Add failing cross-engine tests**

Test that one confirmed dossier drives the next diagnostic question, mockup sections, project quote, and change-impact proposal. Test hybrid projects, unknown métiers, missing/ambiguous tariff, rejected suggestions, and project changes that affect scope. Assert that optional features remain in the dossier but do not become separate initial quote lines.

- [ ] **Step 2: Verify the relevant failures**

Run: `npx vitest run src/lib/merkora-ai/engine-adapters.test.ts`

Expected: cross-engine tests fail because the adapters are not yet connected.

- [ ] **Step 3: Implement adapters and selectively port the visual studio**

Use the current PCTD engine as the sole pricing authority. Preserve the active catalogue as the source of truth. Review PR #85 file-by-file; do not merge its 104-commit divergent branch wholesale. Carry over only the universal visual studio and image-generation behavior that passes the current project contracts. Ensure generated assets are associated with the correct project and version before treating them as durable dossier content.

- [ ] **Step 4: Verify the focused pass**

Run: `npx vitest run src/lib/merkora-ai/engine-adapters.test.ts src/lib/merkora-core/project-quote-scope.test.ts src/lib/merkora-core/screen-seven-submission.test.ts`

Expected: cross-engine, global-price, and submission tests pass.

- [ ] **Step 5: Run affected integration checks**

Run: `npm run typecheck` and `npm test`

Expected: all unit tests and type checks pass; no subscription or tariff regressions.

- [ ] **Step 6: Commit the passing deliverable**

`feat(ai): synchronize diagnosis studio and PCTD`

### Task 4: Connect factory planning, verification, and delivery under approval gates

**Files:**
- Reuse: `docs/architecture/factory-handoff-dispatcher-contract.md`
- Reuse: `src/lib/merkora-core/factory-handoff-orchestration.ts` where present
- Create: `src/lib/merkora-ai/factory-adapter.ts`
- Create: `src/lib/merkora-ai/factory-adapter.test.ts`
- Create: `src/lib/merkora-ai/delivery-review.ts`
- Create: `src/lib/merkora-ai/delivery-review.test.ts`
- Integrate only after audit: existing factory job/plan/approval routes and worker contracts from the factory runtime branch

**Interfaces:**
- `prepareFactoryPlan(context)`: creates a proposed, versioned plan and task breakdown; it does not dispatch a job.
- `evaluateFactoryReadiness(context)`: checks exact plan version, client scope approval, admin review, execution authorization, AI consent, confirmed commercial launch/payment, and explicit external budget approval.
- `buildDeliveryReview(context, artifacts)`: checks build/test results, artifact provenance, acceptance criteria, documentation, and unresolved issues.
- `releaseDelivery(context)`: remains an admin-controlled action; AI may recommend readiness but cannot publish or deploy.

- [ ] **Step 1: Add failing gate tests**

Test missing payment, missing client scope approval, missing admin review, missing execution authorization, missing AI consent, missing external budget, duplicate dispatch, stale plan hash, failed build, and successful build awaiting human approval.

- [ ] **Step 2: Verify the relevant failures**

Run: `npx vitest run src/lib/merkora-ai/factory-adapter.test.ts src/lib/merkora-ai/delivery-review.test.ts`

Expected: tests fail until the adapters enforce all gates.

- [ ] **Step 3: Implement preparation and delivery review**

Reuse the factory readiness contract and worker checks. AI can prepare tasks and explain blockers, but only a separately authorized staff action may dispatch a paid workflow. Successful build remains awaiting approval. No production deployment is added to this task.

- [ ] **Step 4: Verify the focused pass**

Run: `npx vitest run src/lib/merkora-ai/factory-adapter.test.ts src/lib/merkora-ai/delivery-review.test.ts`

Expected: all gate and delivery-review cases pass.

- [ ] **Step 5: Run full verification**

Run: `npm run typecheck`, `npm test`, and `npm run build`.

Expected: zero type errors, zero test failures, and a successful Next.js production build in the Preview branch.

- [ ] **Step 6: Commit the passing deliverable**

`feat(ai): orchestrate factory readiness and delivery review`

## Test scenarios and unresolved evidence

- Geek Electricorp and Kipage are requested end-to-end acceptance scenarios. Neither name currently appears in the Test Supabase `client_requests` or `user_project_dossiers` rows inspected on 2026-12-03. Their exact project briefs must be recovered from the relevant prior work or supplied before creating representative test fixtures; do not invent their requirements or alter existing customer data.
- Test the existing stored Test projects only through authenticated, read-only inspection unless the project owner explicitly authorizes a new version or modification.
- The Test Supabase catalogue currently reports 233 tariff rows (228 active); reconcile this live count against the 206-entry catalogue PR description and the 175 active fixed project-price rows before changing any catalogue seed.
- PR #86's global PCTD pricing change is already in the history of `test/ai-keys-diagnostic`. PR #83's tariff-catalogue branch is an ancestor of the test branch; inspect live rows rather than reseeding.
- PR #89 is still a draft. Its Preview's unauthenticated endpoint correctly rejects a missing API key, but authenticated Supabase access has not yet been demonstrated. Verify the server-side Test credential and run an authorized read-only smoke test before enabling writes.
- PR #85's visual studio branch is divergent from the test branch and must be ported selectively. PR #87 is currently not mergeable and must be resolved by reviewing its individual changes, not by forcing a merge.
- Prior AI checks recorded OpenAI `gpt-4.1-mini` HTTP 400, Gemini `gemini-2.5-flash` HTTP 404, and a Gemini AI Gateway 403 associated with Vercel billing permission. These are historical observations, not current health status. Re-run the protected admin diagnostics on the new Preview before declaring either provider healthy.
- The Test database is the only target for functional smoke tests. No payment is to be captured, no GDJ wallet debited, no customer quote published, no paid factory job dispatched, and no Production deployment performed during acceptance testing.


## Progress snapshot — 2026-12-03

### Implemented on `integration/merkora-ai-centralized`
- Provider runtime: OpenAI primary, Gemini alternative, direct Gemini key or Vercel AI Gateway route; safe error states and bounded calls.
- Admin provider diagnostics: Gemini can be tested through the direct API or Gateway. Live provider health is not asserted until the protected admin Preview check is run.
- DRT co-pilot: an optional contextual acknowledgement is generated through the shared provider runtime, then prepended to the deterministic engine's next response. The deterministic engine remains authoritative for questions, evidence, stage and validation.
- Shared DRT dossier: diagnosis, product definition, solution proposal, workspace plan and visual model are stored as versioned artifacts in the same local/cloud dossier, with optimistic sync and conflict preservation.
- Typed engine adapter: next diagnostic question, next product-definition question, proposal, visual model, PCTD preview and factory readiness can be invoked through one typed contract. Factory readiness remains preparation-only; no dispatch.
- Catalogue: the catalogue landing page, specialized configurators, provisional dossier generation, local/cloud save and explicit optional hand-off to DRT are present in this branch. The hand-off is customer-triggered; catalog answers are not silently converted into confirmed facts.
- Visual Studio: readiness validation now checks concise project identity and usable mockup sections; invalid mockups cannot be submitted to PCTD. AI image generation remains behind the existing authenticated quota/wallet confirmation flow; no image-generation request was run during this integration.
- Project identity: long narrative text is no longer accepted as a project name; an explicit short project identity takes precedence.

### PCTD / Test catalogue evidence
- PR #86 is merged into `test/ai-keys-diagnostic`; the global initial project price and project-wide complexity approach is present in the integration branch. One project package is priced once; selected features remain scope evidence and do not each become initial quote lines.
- Read-only Test Supabase check on 2026-12-03: 233 tariff rows total, 228 active, and **170 active fixed project-price rows** where `unit_label='projet'`. The earlier figure of 175 in this plan is stale and is superseded by this live count.
- The Test tariff registry has four active `energie-utilities` rules: ENE-001 Gestion de clientèle énergie (40,000 XOF/projet), ENE-002 Relevés et consommation (30,000 XOF/projet), ENE-003 Suivi des interventions techniques (30,000 XOF/projet), and ENE-004 Facturation de services (30,000 XOF/projet). These are candidate tariff capabilities, not a confirmed Geek Electricorp quote. The global PCTD resolver must still select one applicable project tariff or mark ambiguity for review; it must not add these four rows together.
- The exact names Geek Electricorp and Kipage were not found in Test `client_requests`, `user_project_dossiers`, `user_projects`, client quote snapshots, or PCTD evaluation snapshots during the read-only checks. Their original project requirements and requested changes remain unverified; do not fabricate them or modify another customer's dossier.

### Current verification status
- A regression in the contextual acknowledgement helper was found and corrected; GitHub Verify passed on commit `e8149607`.
- Follow-up project-name and Studio-readiness changes are awaiting the latest GitHub Actions result. Do not describe the current branch as fully green until both Verify and Quality checks pass on its latest commit.
- No Test or Production database writes, migrations, wallet debits, quote publications, factory dispatches, merges, or Production deployments were performed.


### Preview deployment and access verification
- Latest code Preview deployed successfully: `https://merkoragdj-git-integration-merkora-ai-centralized-wall-trade.vercel.app`.
- Deployment ID: `dpl_CFpG7tqt1Fd7Guk4F2TfQCQ1D3Cf`, commit `d8af359fe8a4d2de6af3abfc3ba75f46f93f3400`, status READY. The only later branch commits are documentation updates.
- Smoke checks returned HTTP 200 for `/`, `/catalogue`, `/catalogue/configurer/ecommerce`, `/conversation`, `/solution-proposal` and `/workspace-design`. The POST-only `/api/merkora-ai/agent` and `/api/admin/ai-diagnostics` routes returned the expected HTTP 405 to GET; this does not test provider credentials.
- Preview environment inventory (names only; secret values were not read): `AI_GATEWAY_API_KEY` and `OPENAI_API_KEY` are available for Preview; `GEMINI_API_KEY` is scoped to `test/ai-keys-diagnostic`, not the centralized branch. Gemini can use the shared AI Gateway path on the central Preview.
- The centralized Preview does **not** currently have a branch-scoped Test service-role key (`SUPABASE_TEST_SERVICE_ROLE_KEY` or the supported `SUPABASE_SERVICE_ROLE_KEY` fallback). The user-scoped Supabase client is configured for Test, but admin routes that require the elevated client (PCTD quote drafting, some factory actions) will not be fully exercisable until the Test service-role key is configured for this Preview. No secret was copied, revealed, or changed.
- Live OpenAI/Gemini diagnostics were not run: the admin diagnostics endpoint is POST-only and requires an authenticated MerKora admin session. No provider is declared healthy without that live response.
- The generated visual image remains transient in the Studio component; Test Supabase has no project-assets Storage bucket. The structured visual model and design settings are persisted in the shared dossier. Durable image storage needs a deliberate bucket/policy decision; no bucket was created.


### Project-aware copilot and catalogue integration
- Added `POST /api/merkora-ai/agent` using AI SDK `ToolLoopAgent`, OpenAI as primary and Google Gemini through Vercel AI Gateway as fallback.
- The endpoint requires an authenticated user, enforces same-origin, reads only a dossier owned by that user, applies the existing assistant quota, and uses allow-listed/redacted context. Project content is treated as untrusted data, not instructions.
- Read-only tools: dossier summary, next DRT question, next product-definition question, visual model preview, PCTD quote preview, catalogue-change classification, and factory readiness. There are no tools for saving changes, publishing quotes, charging a wallet, dispatching factory jobs or deploying.
- The DRT conversation now attempts the project-aware agent and falls back to the existing assistant only when the user is unauthenticated or the dossier has not synced yet. DRT sessions are asynchronously synchronized to the shared dossier after each saved turn.
- Added a reusable Copilot panel in Workspace Design and the specialized Catalogue configurator. It discloses that project context and messages are sent to the configured AI provider when the user sends a prompt.
- The Catalogue copilot reads the configurator's answers and client-written notes. A saved Catalogue project can now have a customer-defined title (e.g. "Kipage"); long narrative text is not accepted as the project name.
- Catalogue change classification uses a frozen `catalogOrderSnapshot` only when an accepted order exists. Without that snapshot, it returns `needs_review`; the panel does not submit a formal admin change request yet.
- Read-only Test DB policy inspection confirmed authenticated users can read their own `user_project_dossiers` rows and active `pctd_tariff_rules`. This supports the project copilot's user-scoped context and tariff preview without a service-role key.

### PCTD energy pricing note
- The generic energy regression uses the active Test tariff concepts: `APP-002` application base at 75,000 XOF and `ENE-001` customer-management energy tariff at 40,000 XOF, with other sector rows for readings, technical interventions and service billing.
- Current global-price policy selects the higher product-type floor rather than adding four energy rows together. Therefore a web-platform energy project may use the application base line (then apply complexity) instead of the lower energy métier line. This is the current rule, not a confirmed Geek Electricorp quote; the actual project scope and desired override policy remain unverified.
- The catalogue does not yet expose published commercial offers or a complete server/admin workflow for post-order change requests.


### Catalogue change-request boundary
- Test Supabase has RLS enabled on `client_requests` and no client INSERT policy was found. The client cannot safely submit a formal request directly to that table.
- The copilot therefore classifies and explains changes only. It explicitly tells users it does not transmit a request to the MerKora team. A formal change-request queue needs an authenticated server-side route and admin review UI; no RLS policy or table was modified.
