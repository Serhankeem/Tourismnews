"""Synthetic gate tests only; no actual candidate, approval or public data file."""
import copy
import datetime as dt
import json
import os
from pathlib import Path
import subprocess
import unittest
import tempfile
from unittest.mock import patch
from src.macro import balanced_publication as p, weather_publication as g, weather_dispatch as d
from test_weather_dispatch import API, ENV

ROOT=Path(__file__).resolve().parents[1]
REAL_MATERIALIZE=p._materialize
NOW=dt.datetime(2026,12,6,4,tzinfo=dt.timezone.utc)


def synthetic():
    script="""
const B=require('./src/balanced_weather/balanced-weather.js');
const units={inbound:'명',receipts:'US$',outbound:'명',payments:'US$',trips:'천 회',spend:'십억원',production:'2020=100',lodging_jobs:'천 명',domestic_flights:'편'};
const indicators=Object.entries(units).map(([id,unit],n)=>({id,unit,name:'SYNTHETIC '+id,definition:'SYNTHETIC definition '+id,provider:'SYNTHETIC provider',notes:[],rows:Array.from({length:['trips','spend'].includes(id)?66:['receipts','payments'].includes(id)?69:70},(_,i)=>({period:B.shift('2021-01',i),value:String(100000+i*110+(i%13)*(i%5+1)*55+n*17),source_url:['receipts','payments'].includes(id)?'https://know.tour.go.kr/synthetic':'https://datalab.visitkorea.or.kr/synthetic',source_hash:'a'.repeat(64),finality:'not_stated',revision:'original'}))}));
process.stdout.write(JSON.stringify({input_manifest_sha256:'a'.repeat(64),data:{private_only:true,analysisMonth:'2026-12',defaultIds:Object.keys(units),annual:[],overlap:[],indicators},sources:Object.keys(units).map(id=>({id,ids:[id],private_analysis_allowed:true,input_state:'verified_snapshot'}))}));
"""
    return json.loads(subprocess.check_output(['node','-e',script],cwd=ROOT))


class BalancedPublicationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):cls.input=synthetic()
    def setUp(self):
        self.raw=d.encoded(dict(version=1,kind='private_balanced_release_candidate',review='SYNTHETIC review only',input_manifest_sha256='a'*64,analysis_month='2026-12'))
        self.rh=g.sha(b'SYNTHETIC review only');self.ch=g.sha(self.raw);self.api=API(self.rh,self.ch)
        self.api.run['created_at']=(NOW-dt.timedelta(minutes=5)).isoformat()
        self.mock=patch.object(p,'_materialize',return_value=copy.deepcopy(self.input));self.materialize=self.mock.start();self.addCleanup(self.mock.stop)
        env=patch.dict(os.environ,{'MARKET_WEATHER_SIGNING_KEY':'ab'*32},clear=False);env.start();self.addCleanup(env.stop)
    def request(self,**kw):return p.Request(kw.get('raw',self.raw),kw.get('rh',self.rh),kw.get('ch',self.ch),kw.get('api',self.api),kw.get('env',ENV),ROOT,'a'*40,NOW,Path('/tmp/synthetic-runtime'))
    def test_authenticated_exact_candidate_and_existing_seal(self):
        raw=self.request().prepare(NOW);payload=p.verify_sealed(raw,ROOT,NOW)
        self.assertEqual(payload['markets']['Inbound']['period'],'2026-09')
        self.assertEqual(payload['markets']['Domestic']['axes'],[])
        self.assertEqual(payload['markets']['Domestic']['status'],'rights_pending')
        self.assertEqual(payload['cross_observations'],[])
        for forbidden in ('input_manifest','source_hash','runtime','trust_policy','source_definition','data_ref'):
            self.assertNotIn(forbidden,raw.decode())
    def test_no_flag_or_forged_run_can_authorize(self):
        for env in ({},{'publication_approved':True},{**ENV,'GITHUB_EVENT_NAME':'schedule'}):
            with self.subTest(env=env),self.assertRaises(g.GateError):self.request(env=env)
        self.materialize.assert_not_called()
        for permission in ('read','none'):
            self.api.permission['permission']=permission
            with self.assertRaisesRegex(g.GateError,'github_publish_permission_required'):self.request()
    def test_candidate_review_and_input_changes_blocked(self):
        with self.assertRaisesRegex(g.GateError,'balanced_candidate_hash_mismatch'):self.request(raw=self.raw+b' ')
        api=API('b'*64,self.ch);api.run['created_at']=(NOW-dt.timedelta(minutes=5)).isoformat()
        with self.assertRaisesRegex(g.GateError,'balanced_review_hash_mismatch'):self.request(rh='b'*64,api=api)
    def test_rechecks_input_binding_and_stale_approval(self):
        req=self.request();self.materialize.return_value['input_manifest_sha256']='b'*64
        with self.assertRaisesRegex(g.GateError,'balanced_input_binding_mismatch'):req.prepare(NOW)
        with self.assertRaisesRegex(g.GateError,'dispatch_stale_or_future'):req.prepare(NOW+dt.timedelta(hours=3))
    def test_ledger_changes_do_not_use_cached_results(self):
        input=copy.deepcopy(self.input);input['results']={'latest':{'Inbound':{'strength':'99'}}}
        a=p._project(input,ROOT,NOW);self.assertNotEqual(a['markets']['Inbound']['relative_strength'],'99')
        input['sources'][0]['input_state']='failed_retained';b=p._project(input,ROOT,NOW)
        self.assertEqual(b['markets']['Inbound']['status'],'withheld');self.assertEqual(b['markets']['Inbound']['axes'],[])
        self.assertEqual(b['markets']['Outbound']['status'],'observed')
    def test_mutated_envelope_or_missing_secret_is_not_approved(self):
        raw=self.request().prepare(NOW);e=g.decode(raw);e['archive']['content']['markets']['Inbound']['relative_strength']='100'
        with self.assertRaisesRegex(g.GateError,'balanced_signature_mismatch'):p.verify_sealed(d.encoded(e),ROOT,NOW)
        with patch.dict(os.environ,{},clear=True),self.assertRaisesRegex(g.GateError,'monthly_signing_key_required'):p.verify_sealed(raw,ROOT,NOW)
    def test_pending_market_cannot_leak_any_value(self):
        payload=g.decode(self.request().prepare(NOW))['archive']['content']
        for key,value in [('relative_strength','93.75'),('axes',[{'id':'trips'}]),('historical',{'period':'2026-06'}),('current_weather',{'code':'partly','label':'구름 조금'})]:
            bad=copy.deepcopy(payload);bad['markets']['Domestic'][key]=value
            with self.subTest(key=key),self.assertRaises(g.GateError):p.validate_public(bad,ROOT,NOW)
        for key in ('manifest','source_hash','private_preview','input_manifest_sha256'):
            bad=copy.deepcopy(payload);bad[key]='SYNTHETIC private'
            with self.assertRaises(g.GateError):p.validate_public(bad,ROOT,NOW)
    def test_rights_revocation_scope_and_expiry_are_live(self):
        raw=self.request().prepare(NOW)
        with patch.object(g.engine.tourgo,'terms_confirmed',return_value=False),self.assertRaises(g.GateError):p.verify_sealed(raw,ROOT,NOW)
        with self.assertRaisesRegex(g.GateError,'balanced_release_expired'):p.verify_sealed(raw,ROOT,NOW+dt.timedelta(days=100))
        input=copy.deepcopy(self.input);input['data']['analysisMonth']='2027-01'
        old=p._project(input,ROOT,NOW);self.assertEqual(old['markets']['Inbound']['status'],'historical');self.assertIsNone(old['markets']['Inbound']['current_weather'])
    def test_prepare_rechecks_private_permission(self):
        req=self.request();self.materialize.return_value['sources'][0]['private_analysis_allowed']=False
        with self.assertRaisesRegex(g.GateError,'balanced_private_scope_invalid'):req.prepare(NOW)

    def test_existing_authorizer_accepts_real_case_but_not_another_repository(self):
        env={**ENV,'GITHUB_REPOSITORY':'Serhankeem/Tourismnews'}
        self.api.run['repository']['full_name']='Serhankeem/Tourismnews'
        self.request(env=env)
        self.api.run['repository']['full_name']='another/Tourismnews'
        with self.assertRaisesRegex(g.GateError,'github_dispatch_binding_invalid'):self.request(env=env)

    def test_shared_node_contract_regressions(self):
        result=subprocess.run(['node','--test','tests/balanced-public-contract.test.cjs'],cwd=ROOT,capture_output=True,text=True,timeout=30)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)

    def test_synthetic_runtime_cannot_enter_the_real_publication_adapter(self):
        with tempfile.TemporaryDirectory(prefix='balanced-synthetic-') as directory:
            root=Path(directory);(root/'objects').mkdir()
            raw=d.encoded({'schema_version':1,'private_only':True,'publication_approved':False,'synthetic':True,'sources':[]})
            digest=g.sha(raw);(root/'objects'/digest).write_bytes(raw)
            (root/'CURRENT.json').write_bytes(d.encoded({'sha256':digest}))
            with self.assertRaisesRegex(g.GateError,'balanced_runtime_validation_failed'):REAL_MATERIALIZE(root,ROOT,NOW)

    def test_market_rights_failure_does_not_hide_an_independently_eligible_market(self):
        check=g.validate_current_rights
        def rights(config,policy,period,at,**kwargs):
            if kwargs.get('indicator_ids')==g.engine.CORE:raise g.GateError('statistics_not_currently_eligible')
            return check(config,policy,period,at,**kwargs)
        with patch.object(g,'validate_current_rights',side_effect=rights):
            raw=self.request().prepare(NOW);payload=p.verify_sealed(raw,ROOT,NOW)
        self.assertEqual(payload['markets']['Inbound']['status'],'rights_pending')
        self.assertEqual(payload['markets']['Inbound']['axes'],[])
        self.assertEqual(payload['markets']['Outbound']['status'],'observed')
