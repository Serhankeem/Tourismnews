"""Allowlisted operator diagnostics. No provider messages or Git stderr."""
import re

ENGINES={'news','reports','macro'}
CODES={'data_push_failed_no_deployment','git_remote_blob_limit','git_blob_size_limit_preflight',
       'git_permission_denied','git_remote_policy_rejected','git_transport_failure','git_push_rejected_unknown',
       'git_push_outcome_unverified','git_push_confirmation_failed','main_changed_retry_latest_code',
       'newer_code_or_data_no_stale_deployment','newer_snapshot_do_not_deploy_stale_artifact',
       'policy_day_changed_retry_before_deploy','remote_data_changed_retry_collection','conflict_retry_exhausted',
       'collector_timeout','collector_process_failed','collector_failed_or_timed_out','engine_wrote_other_dataset',
       'publication_gate_projection_mismatch','macro_publication_gate_projection_mismatch',
       'monthly_publication_gate_rejected','monthly_catalog_invalid','snapshot_checksum_mismatch',
       'unexpected_snapshot_tree_entry','unexpected_or_missing_data_inventory','production_operation_requires_main_actions',
       'tourgo_manual_transaction_failed_no_data_committed','discovery_storage_roundtrip_failed',
       'monthly_guard_snapshot_missing','monthly_guard_snapshot_changed','monthly_guard_artifact_changed',
       'monthly_guard_artifact_symlink','validation_or_execution_failed'}
CODES|={'discovery_logical_size_limit','discovery_storage_integrity_invalid','discovery_storage_envelope_invalid'}

# Fixed monthly codes only. Never pass through arbitrary exception text.
CODES|={'monthly_token_missing','monthly_api_path_invalid','monthly_run_api_unauthenticated',
        'monthly_run_api_forbidden','monthly_run_api_not_found','monthly_run_api_rate_limited',
        'monthly_run_api_unavailable','monthly_run_api_invalid_response',
        'monthly_role_api_unauthenticated','monthly_role_api_forbidden','monthly_role_api_not_found',
        'monthly_role_api_rate_limited','monthly_role_api_unavailable','monthly_role_api_invalid_response','github_publish_permission_required',
        'monthly_candidate_base64_invalid','monthly_candidate_contract_invalid','monthly_statistics_contract_invalid',
        'dispatch_hashes_required','manual_main_dispatch_required','dispatch_run_invalid',
        'github_dispatch_binding_invalid','github_dispatch_actor_invalid','dispatch_stale_or_future',
        'candidate_secret_missing_or_oversized','candidate_size_or_encoding_invalid','candidate_hash_mismatch',
        'candidate_shape_invalid','candidate_revision_invalid','candidate_not_private','candidate_snapshot_file_mismatch',
        'manuscript_hash_mismatch','monthly_signing_key_required',
        'snapshot_manifest_mismatch','snapshot_input_mismatch','diagnostic_hash_mismatch','methodology_mismatch',
        'reference_period_mismatch','cutoff_mismatch','editorial_precedes_analysis','statistics_not_currently_eligible',
        'tourgo_scope_expansion_forbidden','diagnostic_scope_invalid','unapproved_indicators','statistics_or_vintage_mismatch',
        'article_current_value_mismatch','article_baseline_mismatch','article_rate_or_direction_mismatch','source_urls_mismatch'}

CODES|={'article_bounds_invalid','article_rate_unavailable','evidence_sections_invalid','manuscript_header_invalid','manuscript_number_invalid','manuscript_period_mismatch','manuscript_sections_invalid','manuscript_subtitle_missing','overall_withheld_note_missing','public_source_bounds_invalid','public_timestamp_format_invalid','review_metadata_invalid','unsupported_manuscript_markup','vintage_note_missing'}


CODES|={'balanced_source_update_failed','balanced_publication_gate_rejected','balanced_release_history_invalid','balanced_feed_pair_incomplete','balanced_canonical_input_changed','balanced_canonical_input_missing','balanced_integrity_marker_invalid','balanced_candidate_hash_mismatch','balanced_input_binding_mismatch','balanced_review_values_mismatch','balanced_selected_market_unavailable','balanced_transport_hash_mismatch','balanced_transport_invalid','balanced_feed_contract_version_invalid','balanced_signature_mismatch','balanced_release_expired'}


# Fixed publication-domain codes only; no exception payloads pass through.
CODES|={'balanced_transport_invalid', 'balanced_stale_release', 'balanced_published_history_lost', 'balanced_market_selection_invalid', 'balanced_private_preparation_failed', 'balanced_release_time_invalid', 'balanced_axis_value_invalid', 'balanced_candidate_invalid', 'balanced_private_scope_invalid', 'balanced_source_rights_pending', 'balanced_duplicate_release', 'balanced_projection_failed', 'balanced_older_candidate_replay', 'balanced_freshness_invalid', 'balanced_feed_validation_failed', 'balanced_envelope_invalid', 'balanced_published_history_changed', 'balanced_axis_identity_invalid', 'balanced_period_mismatch', 'balanced_feed_symlink_forbidden', 'balanced_canonical_input_changed', 'balanced_feed_contract_version_invalid', 'balanced_runtime_validation_failed', 'balanced_review_values_mismatch', 'balanced_public_contract_invalid', 'balanced_transport_extra_objects', 'balanced_release_history_invalid', 'balanced_feed_history_mismatch', 'balanced_signature_mismatch', 'balanced_feed_pair_incomplete', 'balanced_input_binding_mismatch', 'balanced_source_url_invalid', 'balanced_canonical_input_unverified', 'balanced_transport_candidate_required', 'balanced_release_expired', 'balanced_strength_invalid', 'balanced_release_binding_invalid', 'balanced_transport_hash_mismatch', 'balanced_no_publishable_market', 'balanced_canonical_input_missing', 'balanced_review_hash_mismatch', 'balanced_candidate_hash_mismatch', 'balanced_transport_private_source_forbidden', 'balanced_candidate_replay_changed', 'balanced_selected_market_unavailable'}

def safe_code(value):return value if isinstance(value,str) and value in CODES else 'validation_or_execution_failed'


def error_code(exc):
    if type(exc).__name__=='TimeoutExpired':return 'collector_timeout'
    return safe_code(getattr(exc,'reason_code',str(exc)))


def collection(result):
    statuses=[r.get('status') for r in result.get('engines',{}).values()]
    if not statuses:return 'not_started'
    if 'failed' in statuses:return 'failed'
    if 'running' in statuses:return 'running'
    return 'partial' if 'partial' in statuses else 'success'


def sources(health,allowed):
    doc=health.get('discovery',{});rows=doc.get('sources',[])
    permitted={'http','network','timeout','parse','access_policy','tls','http_error','connection_error'}
    failed=[r for r in rows if r.get('status')=='error'];codes={}
    for r in failed:
        code=r.get('error_kind') if r.get('error_kind') in permitted else 'source_fetch_failed'
        codes[code]=codes.get(code,0)+1
    return dict(successful_sources=sum(r.get('status')=='ok' for r in rows),failed_sources=len(failed),
                failed_source_ids=sorted({r['id'] for r in failed if r.get('id') in allowed}),failure_codes=codes,
                publication_result=doc.get('publication_result') if doc.get('publication_result') in ('ok','partial','failed') else 'unknown')


def action(result,deployment='skipped'):
    code=result.get('error_code')
    if code in ('git_remote_blob_limit','git_blob_size_limit_preflight','discovery_logical_size_limit'):return 'review_storage_capacity'
    if code=='git_permission_denied':return 'check_repository_access'
    if code=='git_remote_policy_rejected':return 'review_repository_rules'
    if code=='git_push_confirmation_failed' or result.get('storage_status')=='unverified':return 'confirm_remote_head'
    if code in ('git_transport_failure','git_push_rejected_unknown','data_push_failed_no_deployment','remote_data_changed_retry_collection','conflict_retry_exhausted','main_changed_retry_latest_code','newer_code_or_data_no_stale_deployment','newer_snapshot_do_not_deploy_stale_artifact','policy_day_changed_retry_before_deploy'):return 'retry_latest_snapshot_after_review'
    if code:return 'review_validation_and_permissions'
    if deployment in ('failure','cancelled') or (result.get('data_committed') and not result.get('ready')):return 'review_saved_snapshot_before_redeploy'
    if collection(result) in ('failed','partial'):return 'review_source_health'
    return 'none'


def failure(result,exc):
    code=error_code(exc)
    result.update(failure_phase=result.get('phase','authorization'),error_kind=type(exc).__name__ if type(exc).__name__ in
                  ('StoreError','Conflict','ValidationError','DataError','ValueError','OSError','RuntimeError','TimeoutExpired','GateError') else 'ExecutionError',
                  error=safe_code(str(exc)),error_code=code,ready=False,previous_public_preserved=True)
    if result.get('phase')=='persist':
        result['storage_status']='unverified' if str(exc)=='git_push_outcome_unverified' else 'failed'
        if result['storage_status']=='unverified':
            result.update(data_commit=None,data_committed=None,new_records={k:None for k in ('news','reports','macro_observations')})
    result['collection_status']=collection(result);result['operator_action']=action(result)
    result['retry_required']=result['operator_action']!='none'


def sha(value):return value if isinstance(value,str) and re.fullmatch('[0-9a-f]{40,64}',value) else 'unverified'
