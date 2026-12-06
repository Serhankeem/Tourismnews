"""Private staging extension of the existing one-dispatch publication gate.

No workflow, source fetch, approval issuer, public file writer or scheduler.
The trusted caller supplies an external Phase04 runtime (never a candidate path).
Existing GitHub authorize() binds the exact review and private envelope hashes.
"""
import datetime as dt
import json
from pathlib import Path
import re
import subprocess
from zoneinfo import ZoneInfo
from decimal import Decimal
from urllib.parse import urlsplit
from . import weather_dispatch as dispatch, weather_publication as gate, weather_release as release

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
    q={'code':str(Path(code).resolve()),'input':input,'context':{'mode':'latest','analysis_month':input['data']['analysisMonth'],'published_at':at.isoformat()}}
    try:return gate.decode(subprocess.run(['node','-e',script],input=json.dumps(q),text=True,capture_output=True,timeout=30,check=True,cwd=code).stdout.encode())
    except Exception:raise gate.GateError('balanced_projection_failed') from None


def validate_public(payload,code,at):
    """Revalidate rights and strict allowlist; this alone is NOT publication approval."""
    script="const q=JSON.parse(require('fs').readFileSync(0,'utf8'));if(!require(q.code+'/site/balanced-weather-contract.js').valid(q.payload))process.exit(1);"
    try:subprocess.run(['node','-e',script],input=json.dumps({'code':str(Path(code).resolve()),'payload':payload}),text=True,capture_output=True,timeout=30,check=True)
    except Exception:raise gate.GateError('balanced_public_contract_invalid') from None
    gate.require(gate.public_time(payload['published_at'])<=at,'balanced_release_time_invalid')
    config=gate.engine.read(Path(code)/'macro_sources.json');policy=gate.engine.read(Path(code)/'operating_policy.json')
    for name,m in payload['markets'].items():
        if m['status'] in ('rights_pending','withheld'):continue
        gate.require(name in ('Inbound','Outbound'),'balanced_source_rights_pending')
        f=m['freshness'];y,mo=map(int,payload['analysis_month'].split('-'));py,pm=map(int,m['period'].split('-'));lag=(y-py)*12+mo-pm
        gate.require(f['analysis_month']==payload['analysis_month'] and f['observation_month']==m['period'] and f['lag_months']==lag and lag>=1,'balanced_freshness_invalid')
        gate.require((m['status']=='observed' and lag<=3 and m['current_weather'] is not None and m['historical'] is None and f['reason']=='within_three_month_limit_not_realtime') or (m['status']=='historical' and lag>3 and m['current_weather'] is None and m['historical'] is not None and m['historical']['period']==m['period'] and m['historical']['relative_strength']==m['relative_strength'] and f['reason']=='older_than_three_months'),'balanced_freshness_invalid')
        gate.require(Decimal(0)<=Decimal(m['relative_strength'])<=Decimal(100),'balanced_strength_invalid')
        expected=('inbound','receipts') if name=='Inbound' else ('outbound','payments')
        gate.validate_current_rights(config,policy,m['period'],at,indicator_ids=tuple(ALIASES[i] for i in expected))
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
    No from_environment adapter/workflow is activated by this Phase07 patch.
    """
    def __init__(self,raw,review_hash,candidate_hash,api,env,code,code_sha,at,runtime):
        self.approved_at=dispatch.authorize(api,env,review_hash,candidate_hash,code_sha,at)
        self.raw=bytes(raw);self.review_hash=review_hash;self.candidate_hash=candidate_hash
        self.code=Path(code);self.code_sha=code_sha;self.runtime=Path(runtime)
        self._check(at)

    def _check(self,at):
        gate.require(gate.sha(self.raw)==self.candidate_hash,'balanced_candidate_hash_mismatch')
        try:
            c=gate.decode(self.raw)
            gate.require(set(c)=={'version','kind','review','input_manifest_sha256','analysis_month'} and c['version']==1 and c['kind']=='private_balanced_release_candidate','balanced_candidate_invalid')
            gate.require(gate.sha(c['review'].encode())==self.review_hash,'balanced_review_hash_mismatch')
            gate.require(re.fullmatch('[a-f0-9]{64}',c['input_manifest_sha256']) is not None,'balanced_candidate_invalid')
        except gate.GateError:raise
        except Exception:raise gate.GateError('balanced_candidate_invalid') from None
        gate.require(self.approved_at<=at<=self.approved_at+dt.timedelta(hours=2),'dispatch_stale_or_future')
        input=_materialize(self.runtime,self.code,at)
        gate.require(input['input_manifest_sha256']==c['input_manifest_sha256'] and input['data']['analysisMonth']==c['analysis_month'],'balanced_input_binding_mismatch')
        gate.require(all(s['private_analysis_allowed'] is True for s in input['sources']),'balanced_private_scope_invalid')
        return input

    def prepare(self,at):
        input=self._check(at)
        payload=_project(input,self.code,self.approved_at)
        config=gate.engine.read(self.code/'macro_sources.json');policy=gate.engine.read(self.code/'operating_policy.json')
        for name,m in list(payload['markets'].items()):
            if m['status'] not in ('observed','historical'):continue
            ids=('inbound','receipts') if name=='Inbound' else ('outbound','payments')
            try:gate.validate_current_rights(config,policy,m['period'],at,indicator_ids=tuple(ALIASES[i] for i in ids))
            except gate.GateError:
                payload['markets'][name]=dict(status='rights_pending',period=None,current_weather=None,historical=None,direction=None,relative_strength=None,axes=[],explanation='공개 활용 범위 확인 중',freshness=None)
        payload=validate_public(payload,self.code,at)
        gate.require(any(m['status'] in ('observed','historical') for m in payload['markets'].values()),'balanced_no_publishable_market')
        # Reuse the EXISTING HMAC mechanism; do not invent receipt flags or Trust pins.
        source=next(s for s in gate.engine.read(self.code/'macro_sources.json')['sources'] if s['id']=='tourgo_tourism_balance')
        expiry=min(source['approval'][a]['valid_until'] for a in ('collection','publication'))
        index={'schema_version':1,'kind':'approved_balanced_weather','expires_at':expiry+'T23:59:59+09:00'}
        archive={'content':payload}
        index['seal']=release.seal((index,archive))
        return dispatch.encoded({'index':index,'archive':archive})


def verify_sealed(raw,code,at):
    """Existing producer/Pages trust boundary reuses the existing signing key.

    Client readers validate contract/time only; never claim to authenticate HMAC.
    """
    import hmac
    try:
        d=gate.decode(raw)
        gate.require(set(d)=={'index','archive'} and set(d['archive'])=={'content'},'balanced_envelope_invalid')
        i=d['index']
        gate.require(set(i)=={'schema_version','kind','expires_at','seal'} and i['schema_version']==1 and i['kind']=='approved_balanced_weather','balanced_envelope_invalid')
        gate.require(isinstance(i['seal'],str) and hmac.compare_digest(i['seal'],release.seal((i,d['archive']))),'balanced_signature_mismatch')
        gate.require(at<=gate.public_time(i['expires_at']),'balanced_release_expired')
        return validate_public(d['archive']['content'],code,at)
    except gate.GateError:raise
    except Exception:raise gate.GateError('balanced_envelope_invalid') from None
