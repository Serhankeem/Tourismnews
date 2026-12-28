"""Opt-in private KTO refresh; uses the existing rights/robots/file validators, never live paths."""
import copy
import datetime as dt
from ..macro import kto

IDS=('kto_inbound','kto_outbound')


def refresh_kto(database,config,loader,now=None):
    now=now or dt.datetime.now(dt.timezone.utc)
    stamp=now.isoformat()
    previous=copy.deepcopy(database)
    try:
        source=next(s for s in config['sources'] if s['id']=='kto_monthly_statistics')
        if not source.get('enabled') or source.get('method')!='official_public_xlsx':
            raise ValueError('source_not_enabled')
        indicators=[i for i in config['indicators'] if i['id'] in IDS]
        if {i['id'] for i in indicators}!=set(IDS):raise ValueError('indicator_identity_invalid')
        snapshot=kto.fetch(source,indicators,loader,now)
        result=copy.deepcopy(database);changes=[]
        for entry in indicators:
            matches=[i for i in result['indicators'] if i['id']==entry['id']]
            if len(matches)!=1:raise ValueError('indicator_identity_invalid')
            indicator=matches[0]
            if (indicator.get('definition')!=entry['definition'] or indicator.get('unit')!=entry['unit']
                    or indicator.get('source_id')!=source['id'] or indicator.get('frequency')!='M'):
                raise ValueError('indicator_contract_mismatch')
            old={o['period']:o for o in indicator['observations']}
            if len(old)!=len(indicator['observations']):raise ValueError('duplicate_period')
            values=snapshot['values'][entry['id']]
            if set(old)-set(values):raise ValueError('refresh_would_drop_existing_months')
            records=[]
            for period,value in sorted(values.items()):
                prior=old.get(period)
                record=dict(period=period,value=value,unit=entry['unit'],frequency='M',publisher=entry['publisher'],
                    source_url=snapshot['source_url'],release_published_at=snapshot['release_published_at'],
                    original_publication_at=None,first_collected_at=prior.get('first_collected_at',stamp) if prior else stamp,
                    last_collected_at=stamp,finality='not_stated',
                    revision_status=prior.get('revision_status','original') if prior else 'original',
                    verification_status='official_file_validated',collection_method='official_public_xlsx',
                    file_url=snapshot['file_url'],file_sha256=snapshot['file_sha256'],rights=snapshot['rights'],
                    latest_crosscheck_period=snapshot['reference_period'],
                    sheet=snapshot['locations'][entry['id']]['sheet'],cell=snapshot['locations'][entry['id']]['cells'][period])
                if prior and prior['value']!=value:
                    record['revision_status']='revised'
                    changes.append(dict(indicator_id=entry['id'],period=period,previous=prior,new=copy.deepcopy(record)))
                records.append(record)
            from ..macro.model import comparisons
            latest=copy.deepcopy(records[-1]);latest['comparisons']=comparisons({o['period']:o for o in records},latest['period'],exact=True)
            indicator.update(observations=records,latest=latest,source_url=snapshot['source_url'],connected=True,
                months=len(records),first_period=records[0]['period'],latest_period=records[-1]['period'])
        return result,dict(status='validated',checked_at=stamp,reference_period=snapshot['reference_period'],
            method='existing_kto_adapter_private_refresh',file_sha256=snapshot['file_sha256'],
            crosscheck_sha256=snapshot['crosscheck_sha256'],revision_events=changes,
            baseline_input_preserved=True,operation_enabled=False)
    except Exception as error:
        code=str(error)
        if not code.replace('_','').isalnum() or len(code)>100:code='collection_or_validation_failed'
        return previous,dict(status='failed',safe_code=code,checked_at=stamp,revision_events=[],
            baseline_input_preserved=True,retry_required=True,
            retry_policy='no_in_process_retry; defer_to_later_explicit_run',operation_enabled=False)
