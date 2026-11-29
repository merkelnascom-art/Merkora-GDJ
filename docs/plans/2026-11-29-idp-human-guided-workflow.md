# IDP Human-Guided Workflow Implementation Plan

> **For agentic workers:** Use the host's available task-by-task implementation workflow. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an independent, persistent IDP pathway where clients request human guidance, authorized staff collaborate on a dossier, and the client validates immutable versions.

**Architecture:** Keep IDP separate from Catalogue and DRT. Use a dedicated Supabase request/message/version model with strict owner/assigned-staff/admin RLS, append-only conversation and validation records, and server actions that enforce the same permissions. Keep the client experience in `/idp`, the counselor workspace in `/staff/idp`, and the administrative queue in `/admin/idp`.

**Tech Stack:** Next.js App Router, TypeScript, React Server Components and Server Actions, Supabase Auth/Postgres/RLS, Vitest.

## Global Constraints

- IDP is a human-guided pathway and must not silently create a DRT session or copy a DRT dossier.
- A client sees only their own IDP requests, client-visible messages, and versions shared for validation.
- Assigned staff see only requests assigned to them; authorized administrators can supervise all requests.
- Internal staff notes are never visible to clients.
- A client cannot assign a counselor, change internal status, or create a staff dossier version.
- A staff member cannot assign a request to another staff member unless explicitly authorized as an administrator.
- Messages, assignments, validations and dossier versions are append-only; corrections create new records.
- RLS is mandatory. UI hiding is not authorization.
- Server actions must re-check authentication and authorization. Do not trust user IDs or roles supplied by browser form fields.
- The existing protected `user_profiles.role` values are `client`, `collaborator`, `designer`, `developer`, `admin`, and `superadmin`. The configured admin email is also recognized as superadmin by the existing auth context.
- Do not alter existing user profile roles as part of this feature.
- Do not create or apply any production migration. The SQL migration remains a reviewed proposal until separately authorized.
- Do not create a public storage bucket. Attachments are a separate later task requiring private storage policies and retention rules.
- Do not activate e-mail, WhatsApp, paid AI, or paid external services as part of the first IDP release.
- Do not expose health, legal, financial or other sensitive documents to AI providers. IDP is human-guided; sensitive-data handling requires an explicit policy and client consent.
- Preserve all existing data and existing Catalogue/DRT flows.
- Commands available in this repository: `npm run test`, `npm run typecheck`, and `npm run build`.

---

## Proposed IDP status vocabulary

The following status vocabulary is an engineering recommendation for the first workflow. It is not a confirmed business SLA or promise of response time.

- `submitted`: request created by the client.
- `triage`: request being reviewed by the MerKora team.
- `assigned`: counselor assigned.
- `in_progress`: counselor is working with the client.
- `waiting_client`: a response or document is expected from the client.
- `ready_for_validation`: a dossier version is available for client review.
- `changes_requested`: client requested changes to the current version.
- `validated`: client accepted a specific immutable dossier version.
- `quoted`: a quote has been prepared from the validated scope.
- `closed`: request closed.
- `cancelled`: request cancelled.

Recommended transitions:
- submitted -> triage, assigned, cancelled
- triage -> assigned, in_progress, cancelled
- assigned -> in_progress, waiting_client, cancelled
- in_progress -> waiting_client, ready_for_validation, cancelled
- waiting_client -> in_progress, cancelled
- ready_for_validation -> validated, changes_requested, waiting_client
- changes_requested -> in_progress
- validated -> quoted, closed
- quoted -> closed
- closed and cancelled are terminal

No response-time SLA is specified. Do not display a guaranteed response deadline.

## Task 1: IDP domain rules and access model

**Files:**
- Create: `src/lib/merkora-core/idp-workflow.ts`
- Test: `src/lib/merkora-core/idp-workflow.test.ts`

**Interfaces:**
- Produces `IdpRequestStatus`, `IdpActor`, `IdpMessageVisibility`, `canViewIdpRequest`, `canSendIdpMessage`, `canTransitionIdpStatus`, and `nextIdpDossierVersion`.
- Consumes the existing role vocabulary from `src/lib/supabase/auth-context.ts`.

- [ ] **Step 1: Add focused failing tests**

Test:
1. A client can view their own request and cannot view another client's request.
2. An assigned designer/developer can view the request assigned to them, not another staff member's request.
3. An administrator can view all requests.
4. A client can send a client-visible message but cannot send an internal note.
5. Assigned staff can send client-visible and internal messages.
6. A client cannot transition a request into staff-only states.
7. Every status transition outside the approved transition map is rejected.
8. Dossier versions increment from 1 and are never reused.

- [ ] **Step 2: Verify the relevant failure**

Run: `npm run test -- src/lib/merkora-core/idp-workflow.test.ts`

Expected: the test file fails because the IDP domain functions do not exist.

- [ ] **Step 3: Implement the minimum domain behavior**

Implement pure functions only. Do not access Supabase or browser APIs from this module. Keep the status map centralized so UI and server actions share the same rules.

- [ ] **Step 4: Verify the focused pass**

Run: `npm run test -- src/lib/merkora-core/idp-workflow.test.ts`

Expected: all IDP domain tests pass.

- [ ] **Step 5: Run affected integration checks**

Run: `npm run typecheck && npm run test`

Expected: TypeScript and the full existing suite pass.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add src/lib/merkora-core/idp-workflow.ts src/lib/merkora-core/idp-workflow.test.ts
git commit -m "feat(idp): add human-guided workflow rules"
```

## Task 2: Additive Supabase schema, RLS and audited operations

**Files:**
- Create: `supabase/migrations/202611290001_idp_human_guided_workflow.sql`
- Create: `supabase/tests/idp_human_guided_workflow.sql` (manual isolated-database smoke tests; do not run against production)

**Interfaces:**
- Tables: `idp_requests`, `idp_messages`, `idp_assignments`, `idp_request_events`, `idp_dossier_versions`, `idp_validations`.
- Functions: `is_merkora_staff_user(uuid)`, `is_merkora_staff()`, `idp_list_staff()`, `idp_create_request(text,text,uuid)`, `idp_send_message(uuid,text,text,uuid)`, `idp_assign_request(uuid,uuid,text)`, `idp_set_request_status(uuid,text,text)`, `idp_create_dossier_version(uuid,jsonb,text)`, and `idp_validate_dossier(uuid,text,text)`.

- [ ] **Step 1: Add focused SQL assertions**

The isolated smoke test must verify:
1. A client can insert a request only for their own authenticated user ID.
2. A client cannot select another client's request.
3. An assigned staff member can select the assigned request.
4. An unassigned staff member cannot select it.
5. An administrator can select the queue.
6. A client cannot select internal messages.
7. A client cannot insert internal messages or dossier versions.
8. An assigned staff member can create a version.
9. A client can validate only a version belonging to their own request and marked ready for validation.
10. Direct update/delete of append-only messages, assignments, versions and validations is denied.
11. RPC calls without an authenticated user are denied.

- [ ] **Step 2: Verify the relevant failure**

Run the SQL smoke test only against a disposable local Supabase stack or isolated test project. Expected before migration: the IDP tables and functions are absent.

- [ ] **Step 3: Implement additive schema and policies**

Create:
- `idp_requests`: owner, title, initial description, status, assigned staff, current version and timestamps.
- `idp_messages`: sender, request, body, visibility and timestamp.
- `idp_assignments`: append-only assignment history and reason.
- `idp_request_events`: append-only status/assignment audit events.
- `idp_dossier_versions`: immutable JSONB dossier snapshots with version and digest.
- `idp_validations`: immutable client decisions tied to an exact dossier version.

Use RLS for owner/assigned-staff/admin access. Restrict table grants. Use narrowly scoped RPCs with explicit authorization checks, fixed search paths and fully qualified table names. Revoke function execution from PUBLIC and anon, then grant only to authenticated users. Do not grant clients direct write access to internal messages, assignments, versions or validations.

- [ ] **Step 4: Verify the isolated SQL pass**

Run the smoke test against the disposable local/isolated database.

Expected: all role-isolation and append-only assertions pass.

- [ ] **Step 5: Run affected integration checks**

Run: `npm run typecheck && npm run test && npm run build`

Expected: application checks pass. SQL smoke tests remain separately recorded.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add supabase/migrations/202611290001_idp_human_guided_workflow.sql supabase/tests/idp_human_guided_workflow.sql
git commit -m "feat(idp): add isolated request and collaboration schema"
```

## Task 3: Client request creation, conversation and dossier history

**Files:**
- Create: `app/idp/actions.ts`
- Modify: `app/idp/page.tsx`
- Create: `app/idp/[requestId]/page.tsx`
- Create: `app/idp/[requestId]/actions.ts`
- Test: `src/lib/merkora-core/idp-workflow.test.ts` (extend for client-facing message and version display rules)

**Interfaces:**
- Server action `createIdpRequest(formData)` with a stable per-form submission key.
- Server action `sendIdpClientMessage(formData)` with a stable per-form message key.
- Supabase RPC `idp_create_request` and `idp_send_message`.

- [ ] **Step 1: Add focused failing tests**

Test the domain serialization of a submitted request, client-visible message filtering, and the exact version identifier displayed for client validation.

- [ ] **Step 2: Verify the relevant failure**

Run: `npm run test -- src/lib/merkora-core/idp-workflow.test.ts`

Expected: new client-facing cases fail before implementation.

- [ ] **Step 3: Implement the minimum client flow**

The `/idp` page lists only the authenticated client's requests and provides a request form. Creation writes the request and initial client message atomically. The detail page displays status, client-visible conversation, and dossier versions shared for validation. The client can reply but cannot see internal notes or change staff assignments.

If the visitor is not authenticated, show a clear sign-in/create-account path without creating an anonymous cloud request. IDP creation must not create or mutate a DRT dossier.

- [ ] **Step 4: Verify the focused pass**

Run: `npm run test -- src/lib/merkora-core/idp-workflow.test.ts`

Expected: all client-facing domain cases pass.

- [ ] **Step 5: Run affected integration checks**

Run: `npm run typecheck && npm run test && npm run build`

Expected: all checks pass.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add app/idp src/lib/merkora-core/idp-workflow.test.ts
git commit -m "feat(idp): let clients submit and follow human-guided requests"
```

## Task 4: Counselor workspace and administrative assignment queue

**Files:**
- Create: `src/lib/supabase/staff-guard.ts`
- Create: `app/staff/idp/page.tsx`
- Create: `app/staff/idp/[requestId]/page.tsx`
- Create: `app/staff/idp/actions.ts`
- Create: `app/admin/(workspace)/idp/page.tsx`
- Create: `app/admin/(workspace)/idp/actions.ts`
- Modify: `app/admin/(workspace)/page.tsx` only if the existing navigation needs a link to the new queue.

**Interfaces:**
- `requireMerkoraStaff()` accepts authenticated roles `designer`, `developer`, `admin`, and `superadmin`; the configured admin email remains superadmin even if its legacy profile row has not yet been updated.
- RPCs: `idp_assign_request` and `idp_set_request_status`.

- [ ] **Step 1: Add focused failing tests**

Test:
1. A designer can open their assigned queue.
2. A developer cannot open another counselor's request.
3. An administrator can see unassigned and assigned requests.
4. Only an administrator can assign or reassign a request.
5. Assignment changes append an audit event.
6. Internal notes are visible to staff and invisible to the client.
7. A staff member cannot use a forged browser-supplied role or user ID.

- [ ] **Step 2: Verify the relevant failure**

Run: `npm run test -- src/lib/merkora-core/idp-workflow.test.ts`

Expected: staff authorization cases fail before the guard and assignment logic exist.

- [ ] **Step 3: Implement staff and admin views**

The counselor view lists only requests assigned to the current staff member. The admin queue lists all requests and supports assigning an eligible designer/developer. Assignment changes are recorded with actor, target, reason and timestamp. Staff can change status only on assigned requests. Internal notes use a separate visibility value and are filtered server-side and by RLS.

- [ ] **Step 4: Verify the focused pass**

Run: `npm run test -- src/lib/merkora-core/idp-workflow.test.ts`

Expected: all role and visibility cases pass.

- [ ] **Step 5: Run affected integration checks**

Run: `npm run typecheck && npm run test && npm run build`

Expected: all checks pass.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add src/lib/supabase/staff-guard.ts app/staff/idp app/admin/(workspace)/idp app/admin/(workspace)/page.tsx
git commit -m "feat(idp): add counselor workspace and admin assignment queue"
```

## Task 5: Immutable dossier versions and client validation

**Files:**
- Modify: `app/staff/idp/actions.ts`
- Modify: `app/idp/[requestId]/actions.ts`
- Modify: `app/staff/idp/[requestId]/page.tsx`
- Modify: `app/idp/[requestId]/page.tsx`
- Modify: `src/lib/merkora-core/idp-workflow.ts`
- Test: `src/lib/merkora-core/idp-workflow.test.ts`

**Interfaces:**
- RPC `idp_create_dossier_version(request_id,payload,change_summary)`.
- RPC `idp_validate_dossier(request_id,version_id,decision,comment)`.

- [ ] **Step 1: Add focused failing tests**

Test:
1. Only assigned staff/admin can publish a dossier version.
2. Publishing creates a new immutable version and does not overwrite the prior one.
3. A client can validate only a version marked ready for validation.
4. Validation is tied to a specific version ID and digest.
5. An approved version cannot be silently edited.
6. A changes-requested decision returns the request to staff work.
7. A deferred decision does not falsely mark the dossier approved.

- [ ] **Step 2: Verify the relevant failure**

Run: `npm run test -- src/lib/merkora-core/idp-workflow.test.ts`

Expected: version and validation cases fail before implementation.

- [ ] **Step 3: Implement immutable versions and validation**

Staff publishes a new snapshot with an incremented version. Client receives an explicit review request and can approve, request changes or defer. The action records actor, exact version, digest, decision, comment and timestamp. A new change always creates another version.

- [ ] **Step 4: Verify the focused pass**

Run: `npm run test -- src/lib/merkora-core/idp-workflow.test.ts`

Expected: all version and validation cases pass.

- [ ] **Step 5: Run affected integration checks**

Run: `npm run typecheck && npm run test && npm run build`

Expected: all checks pass.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add app/idp app/staff/idp src/lib/merkora-core/idp-workflow.ts src/lib/merkora-core/idp-workflow.test.ts
git commit -m "feat(idp): add immutable dossier versions and client validation"
```

## Task 6: Guide, privacy review and release gate

**Files:**
- Create: `docs/user-guide/guide-idp.md`
- Modify: `docs/decisions/decision-register.md`
- Modify: `docs/implementation/execution-ledger.md`

- [ ] **Step 1: Add guide assertions**

Document the client, counselor and administrator flows, internal-note visibility, version review and conflict behavior. Distinguish implemented functions from later attachments and notifications.

- [ ] **Step 2: Verify documentation consistency**

Check that every route and action named in the guide exists and that no unfinished feature is described as available.

- [ ] **Step 3: Complete privacy and security review**

Verify owner/assigned/admin RLS using at least two client accounts, two staff accounts and one administrator in an isolated environment. Verify internal messages are not visible to clients. Verify all append-only tables reject direct update/delete. Verify no attachment bucket or external provider was activated.

- [ ] **Step 4: Run final application checks**

Run: `npm run typecheck && npm run test && npm run build`

Expected: TypeScript, all unit tests and production build pass.

- [ ] **Step 5: Commit the passing deliverable**

```bash
git add docs/user-guide/guide-idp.md docs/decisions/decision-register.md docs/implementation/execution-ledger.md
git commit -m "docs(idp): document human-guided request workflow"
```

## Open product decisions before public activation

1. Whether clients may cancel a request after a counselor has been assigned.
2. Whether clients may defer validation indefinitely or whether requests eventually close after an agreed policy.
3. Whether the client sees the assigned counselor's full name, first name or only the team name.
4. Response-time expectations and service-level commitments; no SLA should be displayed until defined.
5. Which file types, maximum sizes, retention periods and scanning rules apply to attachments.
6. Whether IDP attachments may contain regulated or sensitive information and what additional consent/security controls are required.
7. Which notifications are enabled by default (in-app, e-mail, WhatsApp) and which require opt-in.
8. Whether a validated IDP dossier automatically offers a PCTD quote or only allows the client to request one.
9. Whether the status vocabulary above is accepted or should be renamed before public activation.

Do not activate attachments, external notifications, automatic quotations or response-time promises until the corresponding decision is recorded.
