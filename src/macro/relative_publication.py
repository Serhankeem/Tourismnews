"""New model scope, existing Dispatch/HMAC/transaction capability. No approval issuer."""
import datetime as dt
import json
from pathlib import Path
import re
import subprocess
import tempfile
import weakref
import hmac
from zoneinfo import ZoneInfo
from . import balanced_publication as b, weather_dispatch as d, weather_publication as g, weather_release as release

KIND='private_relative_rating_release_candidate'
ENVELOPE_KIND='approved_international_relative_rating'
VERSION='international-relative-growth-momentum-v1.0-research.1'
IDS=('inbound','receipts','outbound','payments')
IMPLEMENTATION_FILES=('src/balanced_weather/relative-momentum.cjs','src/balanced_weather/relative-public-contract.cjs','site/relative-rating-contract.js','site/relative-rating-reader.js','site/monthly-editorial-contract.js','site/monthly-editorial-reader.js','src/balanced_weather/monthly-editorial.cjs','tools/monthly_editorial_preview/check.cjs')


def implementation(code):
    return g.engine.digest({name:g.sha((Path(code)/name).read_bytes()) for name in IMPLEMENTATION_FILES})


def project(input,code,at):
    script="const q=JSON.parse(require('fs').readFileSync(0,'utf8'));process.stdout.write(JSON.stringify(require(q.code+'/src/balanced_weather/relative-public-contract.cjs').project(q.input,{analysis_month:q.input.data.analysisMonth,issued_at:q.at})));"
    try:return g.decode(subprocess.run(['node','-e',script],input=json.dumps({'code':str(Path(code).resolve()),'input':input,'at':at.isoformat()}),capture_output=True,text=True,check=True,timeout=180,cwd=code).stdout.encode())
    except Exception:raise g.GateError('relative_projection_failed') from None


def editorial(payload,code,mode='attach',document=None,source=None,options=None):
    script="const q=JSON.parse(require('fs').readFileSync(0,'utf8')),E=require(q.code+'/src/balanced_weather/monthly-editorial.cjs');const e=q.mode==='generate'?E.generate(q.payload,q.options):q.mode==='golden'?E.golden(q.payload,q.document,q.source,q.options):q.document;process.stdout.write(JSON.stringify(E.attach(q.payload,e)));"
    try:
        return g.decode(subprocess.run(['node','-e',script],input=json.dumps(dict(code=str(Path(code).resolve()),payload=payload,mode=mode,document=document,source=source,options=options or {})),capture_output=True,text=True,timeout=30,check=True,cwd=code).stdout.encode())
    except Exception:raise g.GateError('editorial_candidate_invalid') from None


def reconcile(previous,payload,code):
    script="const q=JSON.parse(require('fs').readFileSync(0,'utf8'));process.stdout.write(JSON.stringify(require(q.code+'/src/balanced_weather/monthly-editorial.cjs').reconcile(q.previous,q.payload)));"
    try:return g.decode(subprocess.run(['node','-e',script],input=json.dumps(dict(code=str(Path(code).resolve()),previous=previous,payload=payload)),capture_output=True,text=True,timeout=30,check=True,cwd=code).stdout.encode())
    except Exception:raise g.GateError('editorial_duplicate_or_correction_invalid') from None


def validate_public(payload,code,at):
    script="const q=JSON.parse(require('fs').readFileSync(0,'utf8'));if(!require(q.code+'/site/relative-rating-contract.js').valid(q.payload))process.exit(1);if(q.payload.schema_version===4)require(q.code+'/src/balanced_weather/monthly-editorial.cjs').check(q.payload);"
    try:subprocess.run(['node','-e',script],input=json.dumps({'code':str(Path(code).resolve()),'payload':payload}),capture_output=True,text=True,timeout=30,check=True)
    except Exception:raise g.GateError('relative_public_contract_invalid') from None
    g.require(g.public_time(payload['issued_at'])<=at,'relative_release_time_invalid')
    config=g.engine.read(Path(code)/'macro_sources.json');policy=g.engine.read(Path(code)/'operating_policy.json')
    for row in payload['series']:
        for pair in (('kto_inbound','kto_tourism_receipts'),('kto_outbound','kto_tourism_expenditure')):
            g.validate_current_rights(config,policy,row['period'],at.astimezone(ZoneInfo('Asia/Seoul')),indicator_ids=pair)
        source=next(s for s in config['sources'] if s['id']=='tourgo_tourism_balance')
        start=b.periods(row['period'])[0]
        for action in ('collection','publication'):
            scope=g.engine.tourgo.approved_range(source,action)
            g.require(scope['period_from']<=start<=row['period']<=scope['period_through'],'statistics_not_currently_eligible')
    for a in payload['axes']:
        cfg=next(i for i in config['indicators'] if i['id']==b.ALIASES[a['id']])
        g.require(cfg['enabled'] and cfg['definition']==a['definition'] and cfg['unit']==a['unit'],'relative_indicator_contract_changed')
    for id in ('receipts','payments'):g.require('2021-01'<=payload['latest_periods'][id]<='2026-09','relative_tourgo_scope_exceeded')
    return payload


def review(input,payload,impl):
    body={k:v for k,v in payload.items() if k!='issued_at'}
    return '\n'.join(['# 국제 관광 흐름 Rating·분석 리포트 발행 검토본 — 미승인','모델: '+VERSION,'입력 결합: '+input['input_manifest_sha256'],'구현·계약·Reader 결합: '+impl,'편집·게시 상태: pending / not_requested','기존 v2.1·candidate-02 승인은 이 결과물의 승인이 아닙니다.','발행시각은 별도 승인 실행 후 결정합니다. 아래 수치·추이·리포트·출처 전체가 승인 대상입니다.','',json.dumps(body,ensure_ascii=False,sort_keys=True,indent=2),''])


class Request(b.Request):
    def transport_allowed(self):
        c=g.decode(self.raw)
        return c.get('kind')==KIND and c.get('version') in (1,2)

    def _check(self,at):
        g.require(g.sha(self.raw)==self.candidate_hash,'relative_candidate_hash_mismatch')
        c=g.decode(self.raw)
        common={'version','kind','implementation_sha256','input_manifest_sha256','analysis_month','runtime'}
        g.require(c.get('kind')==KIND and ((c.get('version')==1 and set(c)==common|{'review'}) or (c.get('version')==2 and set(c)==common|{'review_sha256','editorial'})),'relative_candidate_invalid')
        g.require((g.sha(c['review'].encode()) if c['version']==1 else c['review_sha256'])==self.review_hash,'relative_review_hash_mismatch')
        g.require(c['implementation_sha256']==implementation(self.code),'relative_implementation_changed')
        g.require(self.approved_at<=at<=self.approved_at+dt.timedelta(hours=2),'dispatch_stale_or_future')
        input=b._materialize(self.runtime,self.code,at)
        g.require(input['input_manifest_sha256']==c['input_manifest_sha256'] and input['data']['analysisMonth']==c['analysis_month'],'relative_input_binding_mismatch')
        g.require(all(s['private_analysis_allowed'] is True for s in input['sources']),'relative_private_scope_invalid')
        # The immutable manifest is revalidated every time. Cache only deterministic projection.
        if not hasattr(self,'_projection'):
            self._projection=project(input,self.code,self.approved_at)
            if c['version']==2:self._projection=editorial(self._projection,self.code,document=c['editorial'])
        manuscript=review(input,self._projection,c['implementation_sha256'])
        g.require((c['review']==manuscript if c['version']==1 else g.sha(manuscript.encode())==self.review_hash),'relative_review_values_mismatch')
        return input

    def apply(self,stage,code,at):
        self._check(at)
        old=b._verified_history(stage)
        if old and old['editions'][-1]['candidate_sha256']!=self.candidate_hash:
            previous=old['editions'][-1]['envelope']['archive']['content']
            if self._projection['schema_version']==4:reconcile(previous,self._projection,self.code)
            else:g.require(previous.get('schema_version')!=4,'editorial_scope_downgrade_forbidden')
        return super().apply(stage,code,at)

    def prepare(self,at):
        self._check(at)
        payload=validate_public(self._projection,self.code,at)
        source=next(s for s in g.engine.read(self.code/'macro_sources.json')['sources'] if s['id']=='tourgo_tourism_balance')
        expiry=min(source['approval'][a]['valid_until'] for a in ('collection','publication'))
        index={'schema_version':1,'kind':ENVELOPE_KIND,'expires_at':expiry+'T23:59:59+09:00'};archive={'content':payload}
        index['seal']=release.seal((index,archive))
        return d.encoded({'index':index,'archive':archive})


def verify_sealed(raw,code,at):
    try:
        e=g.decode(raw);i=e['index']
        g.require(set(e)=={'index','archive'} and set(e['archive'])=={'content'} and set(i)=={'schema_version','kind','expires_at','seal'} and i['schema_version']==1 and i['kind']==ENVELOPE_KIND,'relative_envelope_invalid')
        g.require(isinstance(i['seal'],str) and hmac.compare_digest(i['seal'],release.seal((i,e['archive']))),'relative_signature_mismatch')
        g.require(at<=g.public_time(i['expires_at']),'relative_release_expired')
        return validate_public(e['archive']['content'],code,at)
    except g.GateError:raise
    except Exception:raise g.GateError('relative_envelope_invalid') from None


def used_periods(payload):
    return sorted({p for row in payload['series'] for p in b.periods(row['period'])})


def input_fingerprint(input,payload):
    rows=[]
    for id in IDS:
        s=next(s for s in input['data']['indicators'] if s['id']==id)
        for period in used_periods(payload):
            o=next(o for o in s['rows'] if o['period']==period)
            rows.append([id,period,o['value'],s['unit'],s['definition'],o['finality'],o['revision'],o['source_url'],o['source_hash']])
    return g.engine.digest(rows)


def snapshot_fingerprint(stage,code,payload):
    db=g.engine.read(Path(stage)/'site/data/macro.json');archive=g.engine.read(Path(stage)/'collector_state/macro_archive.json');config=g.engine.read(Path(code)/'macro_sources.json');rows=[]
    for id in IDS:
        iid=b.ALIASES[id];s=next(i for i in db['indicators'] if i['id']==iid);cfg=next(i for i in config['indicators'] if i['id']==iid)
        g.require(s['connected'] and s['unit']==cfg['unit'] and s['definition']==cfg['definition'],'relative_canonical_input_invalid')
        for period in used_periods(payload):
            oo=[o for o in s['observations'] if o['period']==period];g.require(len(oo)==1,'relative_canonical_input_missing');o=oo[0]
            g.require(o['verification_status']==('official_tourgo_file_validated' if id in ('receipts','payments') else 'official_file_validated'),'relative_canonical_input_unverified')
            sha=o.get('file_sha256') or archive['indicators'][iid]['observations'][period].get('file_sha256')
            g.require(re.fullmatch('[a-f0-9]{64}',sha or '') is not None,'relative_canonical_evidence_missing')
            rows.append([id,period,str(o['value']),s['unit'],s['definition'],o['finality'],o.get('revision_status') or 'original',o['source_url'],sha])
    return g.engine.digest(rows)


def from_candidate(raw,review_hash,candidate_hash,api,env,code,code_sha,at):
    temp=tempfile.TemporaryDirectory(prefix='relative-release-')
    def restore():
        g.require(g.sha(raw)==candidate_hash,'relative_candidate_hash_mismatch');c=g.decode(raw)
        g.require(c.get('kind')==KIND and c.get('version') in (1,2),'relative_transport_candidate_required')
        return b.restore_bundle(c['runtime'],Path(temp.name))
    try:
        req=Request(raw,review_hash,candidate_hash,api,env,code,code_sha,at,restore);req._transport_temp=temp;weakref.finalize(req,temp.cleanup);return req
    except Exception:temp.cleanup();raise


def main():
    """Private candidate/review only. No signing key, approval, public file or API."""
    import argparse,base64,zlib
    parser=argparse.ArgumentParser(description=main.__doc__);parser.add_argument('--runtime',type=Path,required=True);parser.add_argument('--output',type=Path,required=True);parser.add_argument('--at',default=dt.datetime.now(ZoneInfo('Asia/Seoul')).isoformat());group=parser.add_mutually_exclusive_group();group.add_argument('--editorial',type=Path);group.add_argument('--generate-editorial',action='store_true');parser.add_argument('--editorial-source',type=Path);parser.add_argument('--revision',default='e1');parser.add_argument('--supersedes');parser.add_argument('--correction-note');parser.add_argument('--previous-private-review',type=Path);args=parser.parse_args()
    code=g.engine.ROOT;out=args.output.resolve();at=g.public_time(args.at)
    g.require(not out.exists() and code not in out.parents and out not in code.parents,'new_external_output_required');out.mkdir(mode=0o700,parents=True)
    try:
        proc=subprocess.run(['node',str(code/'src/balanced_weather/release-input.cjs'),str(args.runtime.resolve()),str(out/'snapshot'),at.isoformat()],capture_output=True,text=True,check=True,timeout=90,cwd=code);info=g.decode(proc.stdout.encode());input=b._materialize(info['runtime'],code,at)
        payload=validate_public(project(input,code,at),code,at)
        g.require(not args.editorial_source or args.editorial is not None,'editorial_source_without_golden')
        g.require((args.editorial or args.generate_editorial) or (args.revision=='e1' and not args.supersedes and not args.correction_note and not args.previous_private_review),'editorial_mode_required')
        if args.editorial or args.generate_editorial:
            options=dict(revision=args.revision,supersedes=args.supersedes,correction_note=args.correction_note)
            if args.editorial:
                g.require(args.editorial_source is not None,'editorial_source_required')
                for file in (args.editorial,args.editorial_source):g.require(code not in file.resolve().parents and not file.is_symlink(),'external_editorial_input_required')
                original=g.decode(args.editorial_source.read_bytes());original=original.get('content',original)
                payload=editorial(payload,code,'golden',g.decode(args.editorial.read_bytes()),original,options)
            else:payload=editorial(payload,code,'generate',options=options)
            validate_public(payload,code,at)
            previous=None
            if args.previous_private_review:
                g.require(code not in args.previous_private_review.resolve().parents and not args.previous_private_review.is_symlink(),'external_previous_review_required')
                prior=g.decode(args.previous_private_review.read_bytes());g.require(prior.get('private_only') is True and prior.get('publication_approved') is False and isinstance(prior.get('content'),dict),'editorial_previous_review_invalid');previous=prior['content']
            status=reconcile(previous,payload,code)
        else:status=dict(status='legacy_private_candidate',manual_approval_required=True)
        impl=implementation(code);manuscript=review(input,payload,impl)
        candidate=dict(version=1,kind=KIND,review=manuscript,implementation_sha256=impl,input_manifest_sha256=input['input_manifest_sha256'],analysis_month=input['data']['analysisMonth'],runtime=info['bundle'])
        if payload['schema_version']==4:
            candidate.pop('review');candidate.update(version=2,review_sha256=g.sha(manuscript.encode()),editorial=payload['editorial'])
        raw=d.encoded(candidate);secret=base64.b64encode(zlib.compress(raw,9));g.require(len(raw)<=d.LIMIT and len(secret)<48*1024,'relative_candidate_secret_limit')
        (out/'readiness.json').write_bytes(d.encoded(dict(private_only=True,publication_approved=False,automatic_approval_enabled=False,automatic_publication_enabled=False,contract_version=payload['schema_version'],status=status,checks=dict(rights_and_periods=True,source_snapshot_validated=True,common_period=payload['period'],chart_months=len(payload['series']),bound_observations=len(used_periods(payload))*4,live_canonical_recheck_pending_at_dispatch=True),interpretation_scope='deterministic_rules_only' if args.generate_editorial else 'human_semantics_require_manual_review')))
        for name,content in [('review.md',manuscript.encode()),('candidate.b64',secret),('private-projection.json',d.encoded(dict(private_only=True,publication_approved=False,provenance={'files':{}},content=payload)))]:
            (out/name).write_bytes(content);(out/name).chmod(0o600)
        (out/'review.json').write_bytes(d.encoded(dict(private_only=True,publication_approved=False,review_sha256=g.sha(manuscript.encode()),candidate_sha256=g.sha(raw),input_manifest_sha256=input['input_manifest_sha256'],implementation_sha256=impl,candidate_b64_bytes=len(secret),actual_public_feed_created=False,actual_seal_created=False)))
        print('Private relative Rating candidate prepared. No approval, Seal or public feed created.')
    except g.GateError as exc:
        safe=str(exc) if re.fullmatch('[a-z][a-z0-9_]*',str(exc)) else 'editorial_preflight_failed'
        (out/'readiness.json').write_bytes(d.encoded(dict(private_only=True,publication_approved=False,status='blocked',error_code=safe,automatic_approval_enabled=False,automatic_publication_enabled=False)))
        raise
    except Exception:
        (out/'readiness.json').write_bytes(d.encoded(dict(private_only=True,publication_approved=False,status='blocked',error_code='relative_private_preparation_failed',automatic_approval_enabled=False,automatic_publication_enabled=False)))
        raise g.GateError('relative_private_preparation_failed') from None

if __name__=='__main__':
    try:main()
    except Exception:print('relative_private_preparation_failed');raise SystemExit(1)
