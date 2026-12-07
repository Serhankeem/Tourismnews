"""SYNTHETIC publication rehearsals only. No real approval, source call or deployment.

Runtime adapter is explicitly mocked; values come from existing SYNTHETIC Macro
fixtures. All signed feeds/stages/bare Git remotes here are temporary test files.
"""
import base64
import copy
import datetime as dt
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import zlib
from src.macro import balanced_publication as p, weather_dispatch as d, weather_publication as g
from src.macro.engine import public_view
from src.pipeline import runner
from src.pipeline.layout import ROOT,configuration,copy_data,hashes,optional,files
from src.pipeline.policy import project
from src.pipeline.validation import validate
from test_weather_dispatch import API,ENV
from test_weather_diagnostic import fixture
from test_pipeline import PipelineHarness
from src.pipeline.store import git

NOW=dt.datetime(2026,12,7,3,tzinfo=dt.timezone.utc)


def seeded():
    config,archive,policy=fixture()
    for n,id in enumerate(('kto_inbound','kto_outbound')):
        for i,o in enumerate(archive['indicators'][id]['observations'].values()):o['value']=100000+i*110+(i%13)*(i%5+1)*55+n*17
    keys=('kto_tourism_receipts','kto_tourism_expenditure')
    periods=sorted(archive['indicators'][keys[0]]['observations'])
    for i,period in enumerate(periods):
        for n,id in enumerate(keys):
            o=archive['indicators'][id]['observations'][period];o['source_value']=100000+i*(110+n*15)+(i%13)*(i%5+1)*55+n*17;o['value']=o['source_value']*1000
        balance=archive['indicators'][keys[0]]['observations'][period]['value']-archive['indicators'][keys[1]]['observations'][period]['value']
        for id in keys:archive['indicators'][id]['observations'][period]['official_balance_value']=balance
    return config,archive,policy


def synthetic_input(archive,config,policy,at=NOW):
    db=public_view(config,archive,at,policy);series=[]
    for alias,id in p.ALIASES.items():
        s=next(s for s in db['indicators'] if s['id']==id)
        series.append(dict(id=alias,name='SYNTHETIC '+alias,unit=s['unit'],definition=s['definition'],provider='SYNTHETIC TEST ONLY',notes=[],rows=[dict(period=o['period'],value=str(o['value']),finality=o['finality'],revision=o.get('revision_status') or 'original',source_url=o['source_url'],source_hash='a'*64) for o in s['observations']]))
    data=dict(private_only=True,analysisMonth=at.astimezone(dt.timezone(dt.timedelta(hours=9))).strftime('%Y-%m'),defaultIds=list(p.ALIASES),annual=[],overlap=[],indicators=series)
    sources=[dict(id=k,ids=ids,input_state='verified_snapshot',private_analysis_allowed=True) for k,ids in [('kto',['inbound','outbound']),('tourgo',['receipts','payments'])]]
    results=json.loads(subprocess.check_output(['node','-e',"const q=JSON.parse(require('fs').readFileSync(0,'utf8'));process.stdout.write(JSON.stringify(require('./src/balanced_weather/runtime.cjs').results(q.data,q.sources)));"],input=json.dumps(dict(data=data,sources=sources)).encode(),cwd=ROOT))
    return dict(input_manifest_sha256=g.engine.digest(archive),data=data,sources=sources,results=results)


def healthy(stage):
    path=Path(stage)/'site/data/macro_health.json';health=g.engine.read(path)
    health['sources']=[dict(id='kto_monthly_statistics',status='ok'),dict(id='tourgo_tourism_balance',status='manual_update_pending')]
    path.write_bytes(d.encoded(health))


def request(input,code=ROOT,markets=None):
    markets=markets or ['Inbound','Outbound'];review=p.review(input,markets)
    raw=d.encoded(dict(version=2,kind='private_balanced_release_candidate',review=review,input_manifest_sha256=input['input_manifest_sha256'],analysis_month=input['data']['analysisMonth'],markets=markets,runtime={'SYNTHETIC':'adapter explicitly mocked'}))
    rh=g.sha(review.encode());ch=g.sha(raw);api=API(rh,ch);api.run['created_at']=(NOW-dt.timedelta(minutes=5)).isoformat()
    return p.Request(raw,rh,ch,api,ENV,code,'a'*40,NOW,Path('/tmp/SYNTHETIC-runtime'))


class FeedTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup);self.base=Path(self.tmp.name);self.stage=self.base/'stage';copy_data(ROOT,self.stage,configuration())
        self.config,self.archive,self.policy=seeded();(self.stage/'collector_state/macro_archive.json').write_bytes(d.encoded(self.archive));project(self.stage,ROOT,NOW)
        self.input=synthetic_input(self.archive,self.config,self.policy);healthy(self.stage)
        env=patch.dict(os.environ,{'MARKET_WEATHER_SIGNING_KEY':'ab'*32});env.start();self.addCleanup(env.stop)
        runtime=patch.object(p,'_materialize',side_effect=lambda *args:copy.deepcopy(self.input));runtime.start();self.addCleanup(runtime.stop)
    def test_approved_two_market_feed_to_pages_preserves_monthly_and_private_boundary(self):
        req=request(self.input);self.assertTrue(req.apply(self.stage,ROOT,NOW));payload=p.verify_feed(self.stage,ROOT,NOW)
        self.assertEqual(set(payload['markets']),{'Inbound','Outbound'});self.assertEqual(payload['schema_version'],2)
        raw=(self.stage/p.PUBLIC_FILE).read_text()
        for forbidden in ('Domestic','cross_observations','production','lodging_jobs','domestic_flights','input_manifest','candidate_sha256','runtime','source_hash'):
            self.assertNotIn(forbidden,raw)
        validate(self.stage,configuration());out=self.base/'pages';runner.compose(ROOT,self.stage,out,optional(configuration(),self.stage),at=NOW)
        self.assertEqual((out/'data/balanced_weather_feed.json').read_bytes(),(self.stage/p.PUBLIC_FILE).read_bytes());self.assertFalse((out/p.HISTORY_FILE).exists())
        self.assertIn(g.sha((out/'data/balanced_weather_feed.json').read_bytes()),(out/'index.html').read_text())
    def test_no_approval_or_hash_change_cannot_write_any_feed(self):
        before=hashes(self.stage,files(configuration()))
        with self.assertRaises(g.GateError):p.Request(b'{}','a'*64,'b'*64,API('a'*64,'b'*64),{},ROOT,'a'*40,NOW,'/tmp/SYNTHETIC')
        req=request(self.input);req.raw+=b' '
        with self.assertRaisesRegex(g.GateError,'balanced_candidate_hash_mismatch'):req.apply(self.stage,ROOT,NOW)
        self.assertFalse((self.stage/p.PUBLIC_FILE).exists());self.assertEqual(before,hashes(self.stage,files(configuration())))
    def test_unapproved_market_selection_and_review_number_changes_blocked(self):
        req=request(self.input);c=g.decode(req.raw);c['markets']=['Domestic'];raw=d.encoded(c);rh=g.sha(c['review'].encode());ch=g.sha(raw);api=API(rh,ch);api.run['created_at']=NOW.isoformat()
        with self.assertRaisesRegex(g.GateError,'balanced_market_selection_invalid'):p.Request(raw,rh,ch,api,ENV,ROOT,'a'*40,NOW,'/tmp/SYNTHETIC')
        req=request(self.input);c=g.decode(req.raw);c['review']+='SYNTHETIC wrong value';raw=d.encoded(c);rh=g.sha(c['review'].encode());ch=g.sha(raw);api=API(rh,ch);api.run['created_at']=NOW.isoformat()
        with self.assertRaisesRegex(g.GateError,'balanced_review_values_mismatch'):p.Request(raw,rh,ch,api,ENV,ROOT,'a'*40,NOW,'/tmp/SYNTHETIC')
    def test_repeat_is_idempotent_and_revision_retains_old_edition(self):
        req=request(self.input);req.apply(self.stage,ROOT,NOW);old=hashes(self.stage,p.OWNED_FILES);history=g.decode((self.stage/p.HISTORY_FILE).read_bytes())
        self.assertFalse(req.apply(self.stage,ROOT,NOW));self.assertEqual(old,hashes(self.stage,p.OWNED_FILES))
        obs=self.archive['indicators']['kto_inbound']['observations']['2026-09'];obs['value']+=1;obs['revision_status']='revised'
        (self.stage/'collector_state/macro_archive.json').write_bytes(d.encoded(self.archive));project(self.stage,ROOT,NOW)
        with self.assertRaisesRegex(g.GateError,'balanced_canonical_input_changed'):p.verify_feed(self.stage,ROOT,NOW)
        self.input=synthetic_input(self.archive,self.config,self.policy);self.assertTrue(request(self.input).apply(self.stage,ROOT,NOW))
        new=g.decode((self.stage/p.HISTORY_FILE).read_bytes());self.assertEqual(len(new['editions']),2);self.assertEqual(new['editions'][0],history['editions'][0]);p.verify_feed(self.stage,ROOT,NOW)
    def test_seal_history_canonical_or_missing_pair_failure_preserves_pages(self):
        request(self.input).apply(self.stage,ROOT,NOW);out=self.base/'pages';runner.compose(ROOT,self.stage,out,configuration(),at=NOW);previous=(out/'index.html').read_bytes()
        raw=(self.stage/p.PUBLIC_FILE).read_bytes();e=g.decode(raw);e['archive']['content']['markets']['Inbound']['relative_strength']='99'
        (self.stage/p.PUBLIC_FILE).write_bytes(d.encoded(e))
        with self.assertRaisesRegex(ValueError,'balanced_publication_gate_rejected'):runner.compose(ROOT,self.stage,out,configuration(),at=NOW)
        self.assertEqual((out/'index.html').read_bytes(),previous)
        (self.stage/p.PUBLIC_FILE).write_bytes(raw);(self.stage/p.HISTORY_FILE).unlink()
        with self.assertRaises(ValueError):runner.compose(ROOT,self.stage,out,configuration(),at=NOW)
        self.assertEqual((out/'index.html').read_bytes(),previous)
    def test_input_failure_and_scope_failure_never_issue_new_weather(self):
        req=request(self.input);self.input['sources'][0]['input_state']='failed_retained'
        with self.assertRaises(g.GateError):req.apply(self.stage,ROOT,NOW)
        self.assertFalse((self.stage/p.PUBLIC_FILE).exists())
    def test_single_market_is_independently_selected_and_other_market_absent(self):
        request(self.input,markets=['Outbound']).apply(self.stage,ROOT,NOW)
        self.assertEqual(set(p.verify_feed(self.stage,ROOT,NOW)['markets']),{'Outbound'})

    def test_existing_secret_transport_routes_balanced_after_same_github_authorization(self):
        req=request(self.input);api=API(req.review_hash,req.candidate_hash);api.run['created_at']=NOW.isoformat()
        env={**ENV,'MARKET_WEATHER_CANDIDATE_B64':base64.b64encode(zlib.compress(req.raw)).decode()}
        with patch.dict(os.environ,env),patch.object(d,'GitHub',return_value=api),patch.object(p,'restore_bundle',return_value=Path('/tmp/SYNTHETIC-restored')) as restore:
            dispatched=d.from_environment(ROOT,'a'*40,req.review_hash,req.candidate_hash,NOW)
            self.assertTrue(dispatched.apply(self.stage,ROOT,NOW));restore.assert_called_once()
        self.assertEqual(set(p.verify_feed(self.stage,ROOT,NOW)['markets']),{'Inbound','Outbound'})

    def test_transport_objects_are_hash_checked_and_exclude_private_sources(self):
        bundle={'head':'a'*64,'objects':{'a'*64:'SYNTHETIC changed bytes'}}
        with tempfile.TemporaryDirectory() as root,self.assertRaisesRegex(g.GateError,'balanced_transport_hash_mismatch'):p.restore_bundle(bundle,root)

    def test_monthly_catalog_bytes_are_unchanged_by_balanced_release(self):
        from test_weather_dispatch import inputs
        from src.macro.weather_release import PUBLIC_FILES
        _,raw,rh,ch=inputs();api=API(rh,ch);api.run['created_at']=NOW.isoformat()
        d.Request(raw,rh,ch,api,ENV,ROOT,'a'*40,NOW).apply(self.stage,ROOT,NOW)
        old=hashes(self.stage,PUBLIC_FILES);request(self.input).apply(self.stage,ROOT,NOW)
        self.assertEqual(old,hashes(self.stage,PUBLIC_FILES));out=self.base/'with-monthly';runner.compose(ROOT,self.stage,out,configuration(),at=NOW)
        self.assertTrue((out/'data/market_weather_archive.json').exists())

    def test_existing_tourgo_deadline_uses_the_kst_end_of_day(self):
        raw=request(self.input).prepare(NOW)
        self.assertEqual(p.verify_sealed(raw,ROOT,dt.datetime(2027,2,8,14,59,59,tzinfo=dt.timezone.utc))['schema_version'],2)
        with self.assertRaisesRegex(g.GateError,'balanced_release_expired'):p.verify_sealed(raw,ROOT,dt.datetime(2027,2,8,15,tzinfo=dt.timezone.utc))

    def test_new_outbound_only_approval_can_retain_prior_inbound_history_privately(self):
        request(self.input).apply(self.stage,ROOT,NOW)
        old=g.decode((self.stage/p.HISTORY_FILE).read_bytes())['editions'][0]
        config=copy.deepcopy(self.config);next(i for i in config['indicators'] if i['id']=='kto_inbound')['enabled']=False
        read=g.engine.read
        with patch.object(g.engine,'read',side_effect=lambda path:config if str(path).endswith('macro_sources.json') else read(path)):
            request(self.input,markets=['Outbound']).apply(self.stage,ROOT,NOW)
            self.assertEqual(set(p.verify_feed(self.stage,ROOT,NOW)['markets']),{'Outbound'})
        self.assertEqual(g.decode((self.stage/p.HISTORY_FILE).read_bytes())['editions'][0],old)

    def test_new_release_refuses_a_known_failed_current_update(self):
        req=request(self.input);health=g.engine.read(self.stage/'site/data/macro_health.json');health['sources'][0]['status']='failed'
        (self.stage/'site/data/macro_health.json').write_bytes(d.encoded(health))
        with self.assertRaisesRegex(g.GateError,'balanced_source_update_failed'):req.apply(self.stage,ROOT,NOW)
        self.assertFalse((self.stage/p.PUBLIC_FILE).exists())


class FeedTransactionTests(PipelineHarness):
    def test_synthetic_release_then_rss_uses_existing_transaction_and_seal_only(self):
        shutil.copytree(ROOT/'src/balanced_weather',self.code/'src/balanced_weather')
        config,archive,policy=seeded();(self.code/'collector_state/macro_archive.json').write_bytes(d.encoded(archive));project(self.code,self.code,NOW)
        healthy(self.code)
        git(self.code,'add','.');git(self.code,'commit','-m','SYNTHETIC Macro fixture');git(self.code,'push','origin','main');self.main=git(self.code,'rev-parse','HEAD').stdout.strip()
        input=synthetic_input(archive,config,policy)
        with patch.dict(os.environ,{'MARKET_WEATHER_SIGNING_KEY':'ab'*32}),patch.object(p,'_materialize',side_effect=lambda *args:copy.deepcopy(input)):
            req=request(input,self.code);out=self.root/'pages'
            result=runner.transact(self.code,str(self.remote),self.root/'publish-synthetic',out,collector=lambda *a:True,at=NOW,monthly_request=req)
            self.assertTrue(result['ready']);store=self.reader();saved=hashes(store.path,p.OWNED_FILES)
            result=runner.transact(self.code,str(self.remote),self.root/'rss-after-synthetic',out,requested='news',collector=self.change,at=NOW)
            self.assertTrue(result['ready']);self.assertEqual(saved,hashes(self.reader().path,p.OWNED_FILES));self.assertFalse((out/'collector_state').exists())
