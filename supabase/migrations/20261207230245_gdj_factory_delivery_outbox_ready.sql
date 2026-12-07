alter table public.gdj_factory_handoff_outbox
  drop constraint if exists gdj_factory_handoff_outbox_status_check;
alter table public.gdj_factory_handoff_outbox
  add constraint gdj_factory_handoff_outbox_status_check
  check (status = any (array[
    'pending','preparing','awaiting_prerequisites','awaiting_staff',
    'awaiting_cost_authorization','queued','awaiting_approval','ready',
    'dispatched','dispatch_unknown','completed','failed_retryable','blocked'
  ]::text[]));

create or replace function public.gdj_admin_approve_factory_delivery(
  p_job_id uuid, p_admin_user_id uuid
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.project_factory_jobs%rowtype;
  v_task_count integer;
  v_outbox_id uuid;
  v_outbox public.gdj_factory_handoff_outbox%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service serveur requis.' using errcode = '42501';
  end if;
  if p_job_id is null or p_admin_user_id is null then
    raise exception 'Identifiants de revue obligatoires.' using errcode = '22023';
  end if;
  select * into v_job from public.project_factory_jobs where id = p_job_id for update;
  if not found or v_job.status <> 'awaiting_approval' then
    raise exception 'Ce travail n''est pas en attente de revue finale.' using errcode = '23514';
  end if;
  if v_job.manifest->>'buildResult' is distinct from 'passed'
     or v_job.manifest->>'taskGraphComplete' is distinct from 'true'
     or v_job.manifest->>'awaitingHumanApproval' is distinct from 'false'
     or v_job.manifest->>'deliveryRequiresHumanReview' is distinct from 'true'
     or coalesce(v_job.manifest->>'sourcePath', '') = ''
     or coalesce(v_job.manifest->>'reportPath', '') = ''
     or coalesce(v_job.manifest->>'sourceDigest', '') !~ '^[a-f0-9]{64}$'
     or coalesce(v_job.manifest->>'reportDigest', '') !~ '^[a-f0-9]{64}$' then
    raise exception 'Les preuves de réalisation ne permettent pas une livraison.' using errcode = '23514';
  end if;
  select count(*) into v_task_count from public.project_factory_tasks
  where job_id = v_job.id and project_id = v_job.project_id;
  if v_task_count < 1 or exists (
    select 1 from public.project_factory_tasks
    where job_id = v_job.id and project_id = v_job.project_id and state <> 'completed'
  ) then
    raise exception 'Toutes les tâches doivent être terminées avant la revue finale.' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.project_factory_evidence where job_id = v_job.id
      and project_id = v_job.project_id and evidence_type = 'artifact'
      and content_digest = v_job.manifest->>'sourceDigest'
      and storage_path = 'storage://merkora-factory-artifacts/' || (v_job.manifest->>'sourcePath')
  ) or not exists (
    select 1 from public.project_factory_evidence where job_id = v_job.id
      and project_id = v_job.project_id and evidence_type = 'test_result'
      and content_digest = v_job.manifest->>'reportDigest'
      and storage_path = 'storage://merkora-factory-artifacts/' || (v_job.manifest->>'reportPath')
  ) then
    raise exception 'L''archive ou le rapport de tests est absent des preuves.' using errcode = '23514';
  end if;
  v_outbox_id := nullif(v_job.manifest->>'outboxId', '')::uuid;
  if v_outbox_id is null then raise exception 'Référence de transmission absente.' using errcode = '23514'; end if;
  select * into v_outbox from public.gdj_factory_handoff_outbox
  where id = v_outbox_id and factory_job_id = v_job.id
    and client_user_id = v_job.requested_by for update;
  if not found or v_outbox.status <> 'awaiting_approval' then
    raise exception 'La transmission commerciale ne correspond pas à ce travail.' using errcode = '23514';
  end if;
  update public.project_factory_jobs set status = 'ready',
    manifest = manifest || jsonb_build_object('deliveryApprovedAt',now(),'deliveryApprovedBy',p_admin_user_id,'deliveryRequiresHumanReview',false),
    updated_at = now() where id = v_job.id and status = 'awaiting_approval';
  update public.gdj_factory_handoff_outbox set status = 'ready',
    last_error_code = null, last_error = null, processed_at = null
    where id = v_outbox.id and status = 'awaiting_approval';
  insert into public.project_memory_events(project_id,event_type,actor_user_id,actor_role,correlation_id,plan_version,task_key,summary,payload)
  values(v_job.project_id,'approval_recorded',p_admin_user_id,'admin',v_job.correlation_id,v_job.plan_version,null,
    'La revue humaine finale a approuvé les livrables vérifiés pour leur remise au client.',
    jsonb_build_object('approvalKind','final_delivery','decision','approved','jobId',v_job.id,
      'sourceDigest',v_job.manifest->>'sourceDigest','reportDigest',v_job.manifest->>'reportDigest'));
  return jsonb_build_object('job_id',v_job.id,'status','ready');
end;
$$;
revoke all on function public.gdj_admin_approve_factory_delivery(uuid,uuid) from public,anon,authenticated;
grant execute on function public.gdj_admin_approve_factory_delivery(uuid,uuid) to service_role;

create or replace function public.gdj_mark_factory_delivery_delivered(
  p_job_id uuid, p_client_user_id uuid
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.project_factory_jobs%rowtype;
  v_outbox_id uuid;
  v_outbox public.gdj_factory_handoff_outbox%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service serveur requis.' using errcode = '42501';
  end if;
  if p_job_id is null or p_client_user_id is null then
    raise exception 'Identifiants de livraison obligatoires.' using errcode = '22023';
  end if;
  select j.* into v_job from public.project_factory_jobs j
  join public.user_projects p on p.id = j.project_id
  where j.id = p_job_id and p.user_id = p_client_user_id for update of j;
  if not found then raise exception 'Travail de fabrication introuvable pour ce client.' using errcode = '42501'; end if;
  if v_job.status = 'delivered' then
    return jsonb_build_object('job_id',v_job.id,'status','delivered','already_delivered',true);
  end if;
  if v_job.status <> 'ready' or coalesce(v_job.manifest->>'deliveryApprovedAt','') = ''
     or coalesce(v_job.manifest->>'deliveryApprovedBy','') = '' then
    raise exception 'Les livrables ne sont pas encore approuvés pour remise.' using errcode = '23514';
  end if;
  v_outbox_id := nullif(v_job.manifest->>'outboxId','')::uuid;
  select * into v_outbox from public.gdj_factory_handoff_outbox
  where id = v_outbox_id and factory_job_id = v_job.id and client_user_id = p_client_user_id for update;
  if not found or v_outbox.status <> 'ready' then
    raise exception 'Transmission commerciale introuvable ou incohérente.' using errcode = '23514';
  end if;
  update public.project_factory_jobs set status = 'delivered',
    manifest = manifest || jsonb_build_object('deliveredAt',now(),'deliveredTo',p_client_user_id),
    updated_at = now() where id = v_job.id and status = 'ready';
  update public.gdj_factory_handoff_outbox set status = 'completed',processed_at = now(),
    last_error_code = null,last_error = null where id = v_outbox.id and status = 'ready';
  insert into public.project_memory_events(project_id,event_type,actor_user_id,actor_role,correlation_id,plan_version,task_key,summary,payload)
  values(v_job.project_id,'delivery_recorded',p_client_user_id,'client',v_job.correlation_id,v_job.plan_version,null,
    'Les livrables vérifiés de la Fabrique ont été remis au client dans son espace sécurisé.',
    jsonb_build_object('jobId',v_job.id,'sourceDigest',v_job.manifest->>'sourceDigest','reportDigest',v_job.manifest->>'reportDigest'));
  return jsonb_build_object('job_id',v_job.id,'status','delivered','already_delivered',false);
end;
$$;
revoke all on function public.gdj_mark_factory_delivery_delivered(uuid,uuid) from public,anon,authenticated;
grant execute on function public.gdj_mark_factory_delivery_delivered(uuid,uuid) to service_role;