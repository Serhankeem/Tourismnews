"""Staged Balanced feed integrated with the existing one-dispatch publication gate.

No new workflow, source fetch, approval issuer or scheduler.
Only an authorized request may write the disposable publication stage.
The trusted caller supplies an external Phase04 runtime (never a candidate path).
Existing GitHub authorize() binds the exact review and private envelope hashes.
"""
import datetime as dt
import json
from pathlib import Path
import re
import subprocess
import tempfile
import base64
import zlib
import argparse
import weakref
from zoneinfo import ZoneInfo
from decimal import Decimal
from urllib.parse import urlsplit
from . import weather_dispatch as dispatch, weather_publication as gate, weather_release as release

PUBLIC_FILE='site/data/balanced_weather_feed.json'
HISTORY_FILE='collector_state/balanced_weather_releases.json'
OWNED_FILES=(PUBLIC_FILE,HISTORY_FILE)
SCHEMA=gate.engine.ROOT/'schemas/balanced_market_weather_public_v1.schema.json'
ALIASES={'inbound':'kto_inbound','outbound':'kto_outbound','receipts':'kto_tourism_receipts','payments':'kto_tourism_expenditure'}


def _materialize(runtime,code,at):
    root=Path(runtime).resolve();code=Path(code).resolve()
    gate.require(root!=code and code not in root.parents and root not in code.parents,'external_balanced_runtime_required')
    month=at.astimezone(ZoneInfo('Asia/Seoul')).strftime('%Y-%m')
    script="const fs=require('fs'),q=JSON.parse(fs.readFileSync(0,'utf8')),S=require(q.code+'/src/balanced_weather/store.cjs');const m=S.load(q.runtime).manifest;if(m.synthetic||!['inbound','outbound','receipts','payments'].every(id=>m.sources.some(s=>s.spec.kind==='macro'&&s.spec.ids.includes(id))))throw Error('official_macro_evidence_required');process.stdout.write(JSON.stringify(S.materialize(q.runtime,undefined,{analysisMonth:q.month})));"
    try:
        r=subprocess.run(['node','-e',script],input=json.dumps({'runtime':str(root),'code':str(code),'month':month}),text=True,capture_output=True,timeout=30,check=True,cwd=code)
        return gate.decode(r.stdout.encode())
    except Exception:raise gate.GateError('balanced_runtime_validation_failed') from None


def _project(input,code,at):
    script="const fs=require('fs'),q=JSON.parse(fs.readFileSync(0,'utf8')),P=require(q.code+'/src/balanced_weather/public-contract.cjs');process.stdout.write(JSON.stringify(P.project(q.input,q.context)));"
    q={'code':str(Path(code).resolve()),'input':input,'context':{'mode':'latest','analysis_month':input['data']['analysisMonth'],'issued_at':at.isoformat()}}
    try:return gate.decode(subprocess.run(['node','-e',script],input=json.dumps(q),text=True,capture_output=True,timeout=30,check=True,cwd=code).stdout.encode())
    except Exception:raise gate.GateError('balanced_projection_failed') from None


def validate_public(payload,code,at):
    """Revalidate rights and strict allowlist; this alone is NOT publication approval."""
    if payload.get('schema_version') in (3,4):
        from .relative_publication import validate_public as validate_relative
        return validate_relative(payload,code,at)
    script="const q=JSON.parse(require('fs').readFileSync(0,'utf8'));if(!require(q.code+'/site/balanced-weather-contract.js').valid(q.payload))process.exit(1);"
    try:subprocess.run(['node','-e',script],input=json.dumps({'code':str(Path(code).resolve()),'payload':payload}),text=True,capture_output=True,timeout=30,check=True)
    except Exception:raise gate.GateError('balanced_public_contract_invalid') from None
    gate.require(gate.public_time(payload['issued_at'])<=at,'balanced_release_time_invalid')
    config=gate.engine.read(Path(code)/'macro_sources.json');policy=gate.engine.read(Path(code)/'operating_policy.json')
    for name,m in payload['markets'].items():
        if m['status'] in ('rights_pending','withheld'):continue
        gate.require(name in ('Inbound','Outbound'),'balanced_source_rights_pending')
        f=m['freshness'];y,mo=map(int,payload['analysis_month'].split('-'));py,pm=map(int,m['period'].split('-'));lag=(y-py)*12+mo-pm
        gate.require(f['analysis_month']==payload['analysis_month'] and f['observation_month']==m['period'] and f['lag_months']==lag and lag>=1,'balanced_freshness_invalid')
        gate.require((m['status']=='observed' and lag<=3 and m['current_weather'] is not None and m['historical'] is None and f['reason']=='within_three_month_limit_not_realtime') or (m['status']=='historical' and lag>3 and m['current_weather'] is None and m['historical'] is not None and m['historical']['period']==m['period'] and m['historical']['relative_strength']==m['relative_strength'] and f['reason']=='older_than_three_months'),'balanced_freshness_invalid')
        gate.require(Decimal(0)<=Decimal(m['relative_strength'])<=Decimal(100),'balanced_strength_invalid')
        expected=('inbound','receipts') if name=='Inbound' else ('outbound','payments')
        gate.validate_current_rights(config,policy,m['period'],at.astimezone(ZoneInfo('Asia/Seoul')),indicator_ids=tuple(ALIASES[i] for i in expected))
        gate.require(tuple(a['id'] for a in m['axes'])==expected,'balanced_axis_identity_invalid')
        for a in m['axes']:
            rows=[i for i in config['indicators'] if i['id']==ALIASES[a['id']]]
            gate.require(len(rows)==1 and rows[0]['enabled'] and rows[0]['unit']==a['unit'],'statistics_not_currently_eligible')
            gate.require(a['period']==m['period'],'balanced_period_mismatch')
            u=urlsplit(a['source']['url'])
            gate.require(u.scheme=='https' and not u.username and not u.password and u.hostname==('know.tour.go.kr' if a['id'] in ('receipts','payments') else 'datalab.visitkorea.or.kr'),'balanced_source_url_invalid')
            gate.require(all(a[k] is not None for k in ('yoy','smoothed_yoy','relative_strength')) and Decimal(0)<=Decimal(a['relative_strength'])<=Decimal(100),'balanced_axis_value_invalid')
            if a['id'] in ('receipts','payments'):
                source=next(s for s in config['sources'] if s['id']=='tourgo_tourism_balance')
                # The 39-month history and YoY denominators must remain inside BOTH scopes.
                y,mo=map(int,m['period'].split('-'));start=f'{(y*12+mo-1-38)//12:04d}-{(y*12+mo-1-38)%12+1:02d}'
                for action in ('collection','publication'):
                    scope=gate.engine.tourgo.approved_range(source,action)
                    gate.require(scope['period_from']<=start<=m['period']<=scope['period_through'],'statistics_not_currently_eligible')
    return payload


class Request:
    """Capability created only after the SAME authenticated dispatch check as VOL.01.

    prepare() returns bytes only after approval. It does not write public files.
    Existing candidate transport and transaction invoke apply() only after approval.
    """
    def __init__(self,raw,review_hash,candidate_hash,api,env,code,code_sha,at,runtime):
        self.approved_at=dispatch.authorize(api,env,review_hash,candidate_hash,code_sha,at)
        self.raw=bytes(raw);self.review_hash=review_hash;self.candidate_hash=candidate_hash
        self.code=Path(code);self.code_sha=code_sha;self.runtime=Path(runtime() if callable(runtime) else runtime)
        self.authority=None;self.owned_files=OWNED_FILES
        self._check(at)

    def _check(self,at):
        gate.require(gate.sha(self.raw)==self.candidate_hash,'balanced_candidate_hash_mismatch')
        try:
            c=gate.decode(self.raw)
            gate.require(c['kind']=='private_balanced_release_candidate' and ((c['version']==1 and set(c)=={'version','kind','review','input_manifest_sha256','analysis_month'}) or (c['version']==2 and set(c)=={'version','kind','review','input_manifest_sha256','analysis_month','markets','runtime'})),'balanced_candidate_invalid')
            if c['version']==2:gate.require(c['markets'] in (['Inbound'],['Outbound'],['Inbound','Outbound']),'balanced_market_selection_invalid')
            gate.require(gate.sha(c['review'].encode())==self.review_hash,'balanced_review_hash_mismatch')
            gate.require(re.fullmatch('[a-f0-9]{64}',c['input_manifest_sha256']) is not None,'balanced_candidate_invalid')
        except gate.GateError:raise
        except Exception:raise gate.GateError('balanced_candidate_invalid') from None
        gate.require(self.approved_at<=at<=self.approved_at+dt.timedelta(hours=2),'dispatch_stale_or_future')
        input=_materialize(self.runtime,self.code,at)
        gate.require(input['input_manifest_sha256']==c['input_manifest_sha256'] and input['data']['analysisMonth']==c['analysis_month'],'balanced_input_binding_mismatch')
        gate.require(all(s['private_analysis_allowed'] is True for s in input['sources']),'balanced_private_scope_invalid')
        if c['version']==2:gate.require(c['review']==review(input,c['markets']),'balanced_review_values_mismatch')
        return input

    def prepare(self,at):
        input=self._check(at)
        payload=_project(input,self.code,self.approved_at)
        config=gate.engine.read(self.code/'macro_sources.json');policy=gate.engine.read(self.code/'operating_policy.json')
        for name,m in list(payload['markets'].items()):
            if m['status'] not in ('observed','historical'):continue
            ids=('inbound','receipts') if name=='Inbound' else ('outbound','payments')
            try:gate.validate_current_rights(config,policy,m['period'],at.astimezone(ZoneInfo('Asia/Seoul')),indicator_ids=tuple(ALIASES[i] for i in ids))
            except gate.GateError:
                payload['markets'][name]=dict(status='rights_pending',period=None,current_weather=None,historical=None,direction=None,relative_strength=None,axes=[],explanation='공개 활용 범위 확인 중',freshness=None)
        candidate=gate.decode(self.raw)
        if candidate['version']==2:
            selected=candidate['markets']
            gate.require(all(payload['markets'][m]['status'] in ('observed','historical') for m in selected),'balanced_selected_market_unavailable')
            payload={k:v for k,v in payload.items() if k!='cross_observations'}
            payload['schema_version']=2;payload['markets']={m:payload['markets'][m] for m in selected}
            payload['scope']='approved_separate_market_observations_not_overall_cycle_or_forecast'
            payload['limitations'][0]='선택·승인된 시장의 별도 관측이며 관광산업 전체 경기나 미래 예측이 아닙니다.'
        payload=validate_public(payload,self.code,at)
        gate.require(any(m['status'] in ('observed','historical') for m in payload['markets'].values()),'balanced_no_publishable_market')
        # Reuse the EXISTING HMAC mechanism; do not invent receipt flags or Trust pins.
        source=next(s for s in gate.engine.read(self.code/'macro_sources.json')['sources'] if s['id']=='tourgo_tourism_balance')
        expiry=min(source['approval'][a]['valid_until'] for a in ('collection','publication'))
        index={'schema_version':1,'kind':'approved_balanced_weather','expires_at':expiry+'T23:59:59+09:00'}
        archive={'content':payload}
        index['seal']=release.seal((index,archive))
        return dispatch.encoded({'index':index,'archive':archive})

    def transport_allowed(self):
        return gate.decode(self.raw).get('version')==2

    def apply(self,stage,code,at):
        from ..collector import write_atomic
        stage=Path(stage).resolve();code=Path(code).resolve()
        gate.require(stage!=code and code not in stage.parents and stage not in code.parents,'isolated_publication_stage_required')
        gate.require(code==self.code.resolve() and self.transport_allowed(),'balanced_transport_candidate_required')
        old=_verified_history(stage)
        verify_update_health(stage)
        raw=self.prepare(at);envelope=gate.decode(raw);payload=envelope['archive']['content']
        fingerprint=input_fingerprint(self._check(at),payload)
        gate.require(fingerprint==snapshot_fingerprint(stage,code,payload),'balanced_canonical_input_changed')
        record=dict(candidate_sha256=self.candidate_hash,review_sha256=self.review_hash,input_fingerprint=fingerprint,envelope=envelope)
        record['binding_seal']=record_seal(record)
        history={'schema_version':1,'kind':'private_balanced_release_history','editions':[]} if old is None else gate.decode((stage/HISTORY_FILE).read_bytes())
        prior=next((e for e in history['editions'] if e['candidate_sha256']==self.candidate_hash),None)
        if prior:
            gate.require(prior==history['editions'][-1],'balanced_older_candidate_replay')
            gate.require(prior['input_fingerprint']==fingerprint,'balanced_candidate_replay_changed')
            return False
        if history['editions']:gate.require(self.approved_at>=gate.public_time(history['editions'][-1]['envelope']['archive']['content']['issued_at']),'balanced_stale_release')
        history['editions'].append(record)
        # Disposable transaction stage only; promotion happens after all existing checks.
        write_atomic(stage/HISTORY_FILE,history);write_atomic(stage/PUBLIC_FILE,envelope)
        verify_feed(stage,code,at)
        return True


def verify_sealed(raw,code,at):
    """Existing producer/Pages trust boundary reuses the existing signing key.

    Client readers validate contract/time only; never claim to authenticate HMAC.
    """
    import hmac
    try:
        d=gate.decode(raw)
        if d.get('index',{}).get('kind')=='approved_international_relative_rating':
            from .relative_publication import verify_sealed as verify_relative
            return verify_relative(raw,code,at)
        gate.require(set(d)=={'index','archive'} and set(d['archive'])=={'content'},'balanced_envelope_invalid')
        i=d['index']
        gate.require(set(i)=={'schema_version','kind','expires_at','seal'} and i['schema_version']==1 and i['kind']=='approved_balanced_weather' and d['archive']['content'].get('schema_version') in (1,2),'balanced_envelope_invalid')
        gate.require(isinstance(i['seal'],str) and hmac.compare_digest(i['seal'],release.seal((i,d['archive']))),'balanced_signature_mismatch')
        gate.require(at<=gate.public_time(i['expires_at']),'balanced_release_expired')
        return validate_public(d['archive']['content'],code,at)
    except gate.GateError:raise
    except Exception:raise gate.GateError('balanced_envelope_invalid') from None


def review(input,markets):
    """Canonical PRIVATE review: exact facts, not a publishable feed or approval."""
    rows=['# Balanced Weather 발행 검토본 — 미승인',
          '분석월: '+input['data']['analysisMonth'],
          '선택 시장: '+', '.join(markets),
          '입력 결합: '+input['input_manifest_sha256'],
          '편집·게시 상태: pending / not_requested',
          '방법론: balanced-market-weather-v2.1-calibration.1',
          '현재 빈티지 회고 관측. 공식 종합 경기지수·미래 예측이 아님.']
    for name in markets:
        r=input['results']['latest'][name]
        gate.require(r['status']=='observed_research','balanced_selected_market_unavailable')
        rows+=['','## '+name,'기준월: '+r['period'],'상대 강도: '+r['strength'],
               '현재 Weather: '+(r['current_weather']['name'] if r['current_weather'] else 'null'),
               '역사적 Weather: '+(r['historical_weather']['name'] if r['historical_weather'] else '없음'),
               '성장 방향: '+r['direction'],r['weather_explanation']['summary']]
        for a in r['axes']:
            s=next(s for s in input['data']['indicators'] if s['id']==a['id'])
            rows+=['- '+a['name']+': '+a['value']+' '+a['unit']+' / YoY '+a['yoy']+'%',
                   '  3개월 평균 YoY '+a['smoothed_yoy']+'% / 상대 강도 '+a['percentile'],
                   '  정의: '+s['definition'],'  출처: '+a['source_url'],
                   '  통계 상태: '+a['finality']+' / '+a['revision']]
    rows+=['','공개 제외: Domestic 전체, 생산·고용·국내선 운항/여객·관광지점. 원값·점수·과거 결과·차트 제외.',
           'TOURGO 관측 허용범위 2021-01~2026-09, 승인 유효기한 2027-02-08. 비상업·무료·무광고·출처 표시.',
           '명목 US$ 일반여행 통계. 공식 XLSX 독립 재파싱 및 역사적 as-of 빈티지 검증 미수행.',
           '실제 배포일 미확정. 이 문서·후보·입력 해시에 대한 별도 사용자 승인이 있어야 발행 가능.']
    return '\n'.join(rows)+'\n'


def input_fingerprint(input,payload):
    if payload.get('schema_version') in (3,4):
        from .relative_publication import input_fingerprint as relative_fingerprint
        return relative_fingerprint(input,payload)
    rows=[]
    for name,m in payload['markets'].items():
        if m['status'] not in ('observed','historical'):continue
        for id in (('inbound','receipts') if name=='Inbound' else ('outbound','payments')):
            s=next(s for s in input['data']['indicators'] if s['id']==id)
            for period in periods(m['period']):
                o=next(o for o in s['rows'] if o['period']==period)
                rows.append([id,period,o['value'],s['unit'],o['finality'],o['revision']])
    return gate.engine.digest(rows)


def periods(end):
    y,m=map(int,end.split('-'));n=y*12+m-1
    return [f'{i//12:04d}-{i%12+1:02d}' for i in range(n-38,n+1)]


def verify_update_health(stage):
    """A new issue must not call a known failed upstream update a success.

    Ordinary reassembly retains the dated, already approved frozen edition.
    Manual TOURGO waiting status is distinct from a failed source update.
    """
    health=gate.engine.read(Path(stage)/'site/data/macro_health.json')
    for id in ('kto_monthly_statistics','tourgo_tourism_balance'):
        rows=[s for s in health['sources'] if s['id']==id]
        allowed=('ok','skipped','not_due','manual_update_pending') if id=='tourgo_tourism_balance' else ('ok','skipped','not_due')
        gate.require(len(rows)==1 and rows[0].get('status') in allowed,'balanced_source_update_failed')


def snapshot_fingerprint(stage,code,payload):
    if payload.get('schema_version') in (3,4):
        from .relative_publication import snapshot_fingerprint as relative_fingerprint
        return relative_fingerprint(stage,code,payload)
    db=gate.engine.read(Path(stage)/'site/data/macro.json');rows=[]
    for name,m in payload['markets'].items():
        if m['status'] not in ('observed','historical'):continue
        for id in (('inbound','receipts') if name=='Inbound' else ('outbound','payments')):
            ss=[s for s in db['indicators'] if s['id']==ALIASES[id]]
            gate.require(len(ss)==1 and ss[0]['connected'],'balanced_canonical_input_missing')
            s=ss[0]
            for period in periods(m['period']):
                oo=[o for o in s['observations'] if o['period']==period]
                gate.require(len(oo)==1,'balanced_canonical_input_missing')
                o=oo[0]
                gate.require(o['verification_status']==('official_tourgo_file_validated' if id in ('receipts','payments') else 'official_file_validated'),'balanced_canonical_input_unverified')
                rows.append([id,period,str(o['value']),s['unit'],o['finality'],o.get('revision_status') or 'original'])
    return gate.engine.digest(rows)


def record_seal(record):
    binding={k:v for k,v in record.items() if k not in ('binding_seal','envelope')}
    return release.seal(({'kind':'private_balanced_release_binding',**binding},{'envelope':record['envelope']}))


def check_history(root,before=None):
    root=Path(root);present=[(root/n).is_file() for n in OWNED_FILES]
    gate.require(all(present) or not any(present),'balanced_feed_pair_incomplete')
    if before is not None and (Path(before)/PUBLIC_FILE).exists():
        gate.require(all(present),'balanced_published_history_lost')
        old=gate.decode((Path(before)/HISTORY_FILE).read_bytes())['editions']
        new=gate.decode((root/HISTORY_FILE).read_bytes())['editions']
        gate.require(new[:len(old)]==old,'balanced_published_history_changed')
    return all(present)


def _verified_history(root):
    """Authenticate retained editions, without re-publishing superseded rights."""
    import hmac
    root=Path(root)
    if not check_history(root):return None
    gate.require(all(not (root/n).is_symlink() for n in OWNED_FILES),'balanced_feed_symlink_forbidden')
    current=gate.decode((root/PUBLIC_FILE).read_bytes());history=gate.decode((root/HISTORY_FILE).read_bytes())
    gate.require(set(history)=={'schema_version','kind','editions'} and history['schema_version']==1 and history['kind']=='private_balanced_release_history' and isinstance(history['editions'],list) and history['editions'],'balanced_release_history_invalid')
    seen=set()
    for r in history['editions']:
        gate.require(set(r)=={'candidate_sha256','review_sha256','input_fingerprint','envelope','binding_seal'},'balanced_release_history_invalid')
        gate.require(all(re.fullmatch('[a-f0-9]{64}',r[k] or '') for k in ('candidate_sha256','review_sha256','input_fingerprint','binding_seal')),'balanced_release_history_invalid')
        gate.require(r['candidate_sha256'] not in seen,'balanced_duplicate_release');seen.add(r['candidate_sha256'])
        gate.require(hmac.compare_digest(r['binding_seal'],record_seal(r)),'balanced_release_binding_invalid')
        e=r['envelope']
        gate.require(hmac.compare_digest(e['index']['seal'],release.seal((e['index'],e['archive']))),'balanced_signature_mismatch')
    gate.require(current==history['editions'][-1]['envelope'],'balanced_feed_history_mismatch')
    return history


def verify_feed(root,code,at):
    try:
        history=_verified_history(root)
        if history is None:return None
        payload=verify_sealed((Path(root)/PUBLIC_FILE).read_bytes(),code,at)
        gate.require(payload['schema_version'] in (2,3,4),'balanced_feed_contract_version_invalid')
        gate.require(snapshot_fingerprint(root,code,payload)==history['editions'][-1]['input_fingerprint'],'balanced_canonical_input_changed')
        return payload
    except gate.GateError:raise
    except Exception:raise gate.GateError('balanced_feed_validation_failed') from None


def restore_bundle(bundle,root):
    gate.require(set(bundle)=={'head','objects'} and re.fullmatch('[a-f0-9]{64}',bundle['head'] or '') and isinstance(bundle['objects'],dict) and 1<=len(bundle['objects'])<=16,'balanced_transport_invalid')
    root=Path(root);objects=root/'objects';objects.mkdir(mode=0o700)
    for sha,text in bundle['objects'].items():
        gate.require(re.fullmatch('[a-f0-9]{64}',sha) and isinstance(text,str) and gate.sha(text.encode())==sha,'balanced_transport_hash_mismatch')
        (objects/sha).write_bytes(text.encode());(objects/sha).chmod(0o600)
    m=gate.decode((objects/bundle['head']).read_bytes())
    gate.require(m['synthetic'] is False and sorted(s['id'] for s in m['template']['indicators'])==sorted(ALIASES),'balanced_transport_private_source_forbidden')
    gate.require(m['template']['annual']==[] and m['template']['overlap']==[],'balanced_transport_private_source_forbidden')
    refs={bundle['head']}
    for s in m['sources']:
        gate.require(s['spec']['kind']=='macro' and s['status']['input_state']=='verified_snapshot','balanced_transport_invalid')
        refs.update(f['sha256'] for f in s['spec']['files'].values())
    gate.require(refs==set(bundle['objects']),'balanced_transport_extra_objects')
    (root/'CURRENT.json').write_bytes(dispatch.encoded({'sha256':bundle['head']}))
    return root


def from_candidate(raw,review_hash,candidate_hash,api,env,code,code_sha,at):
    temp=tempfile.TemporaryDirectory(prefix='balanced-release-')
    def restore():
        gate.require(gate.sha(raw)==candidate_hash,'balanced_candidate_hash_mismatch')
        c=gate.decode(raw)
        gate.require(c.get('version')==2 and c.get('kind')=='private_balanced_release_candidate','balanced_transport_candidate_required')
        return restore_bundle(c['runtime'],Path(temp.name))
    try:
        req=Request(raw,review_hash,candidate_hash,api,env,code,code_sha,at,restore)
        req._transport_temp=temp
        weakref.finalize(req,temp.cleanup)
        return req
    except Exception:
        temp.cleanup();raise


def main():
    """Prepare a PRIVATE candidate only. No approval, HMAC, public feed or fetch."""
    p=argparse.ArgumentParser(description=main.__doc__)
    p.add_argument('--runtime',type=Path,required=True);p.add_argument('--output',type=Path,required=True)
    p.add_argument('--markets',nargs='+',choices=['Inbound','Outbound'],default=['Inbound','Outbound'])
    p.add_argument('--at',default=dt.datetime.now(ZoneInfo('Asia/Seoul')).isoformat())
    a=p.parse_args();code=gate.engine.ROOT;out=a.output.resolve()
    gate.require(a.markets in (['Inbound'],['Outbound'],['Inbound','Outbound']),'balanced_market_selection_invalid')
    gate.require(not out.exists() and code not in out.parents and out not in code.parents,'new_external_output_required')
    at=gate.public_time(a.at);out.mkdir(mode=0o700,parents=True)
    try:
        result=subprocess.run(['node',str(code/'src/balanced_weather/release-input.cjs'),str(a.runtime.resolve()),str(out/'snapshot'),at.isoformat()],capture_output=True,text=True,check=True,timeout=60,cwd=code)
        info=gate.decode(result.stdout.encode());input=_materialize(info['runtime'],code,at)
        manuscript=review(input,a.markets)
        c=dict(version=2,kind='private_balanced_release_candidate',review=manuscript,input_manifest_sha256=info['input_manifest_sha256'],analysis_month=input['data']['analysisMonth'],markets=a.markets,runtime=info['bundle'])
        raw=dispatch.encoded(c);secret=base64.b64encode(zlib.compress(raw,9))
        gate.require(len(raw)<=dispatch.LIMIT and len(secret)<48*1024,'candidate_secret_missing_or_oversized')
        (out/'candidate.b64').write_bytes(secret);(out/'candidate.b64').chmod(0o600)
        (out/'review.md').write_text(manuscript);(out/'review.md').chmod(0o600)
        summary=dict(private_only=True,publication_approved=False,review_sha256=gate.sha(manuscript.encode()),candidate_sha256=gate.sha(raw),input_manifest_sha256=c['input_manifest_sha256'],analysis_month=c['analysis_month'],markets=c['markets'],candidate_b64_bytes=len(secret),actual_public_feed_created=False)
        (out/'review.json').write_bytes(dispatch.encoded(summary))
        print(json.dumps({'status':'private_candidate_prepared','markets':a.markets,'candidate_b64_bytes':len(secret),'actual_public_feed_created':False}))
    except gate.GateError:raise
    except Exception:raise gate.GateError('balanced_private_preparation_failed') from None


if __name__=='__main__':
    try:main()
    except Exception:
        print('balanced_private_preparation_failed');raise SystemExit(1)
