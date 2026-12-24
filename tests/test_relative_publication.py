"""SYNTHETIC dispatch, signing keys, input and Pages only. Never a real release."""
import copy
import datetime as dt
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from src.macro import relative_publication as r, balanced_publication as b, weather_dispatch as d, weather_publication as g, weather_release as release
from src.pipeline.layout import ROOT,copy_data,configuration,hashes,optional
from src.pipeline.policy import project
from src.pipeline import runner
from test_balanced_feed import seeded,synthetic_input,healthy,NOW
from test_weather_dispatch import API,ENV


def evidence(archive,config,policy):
    data=synthetic_input(archive,config,policy)
    for series in data['data']['indicators']:
        iid=b.ALIASES[series['id']]
        for row in series['rows']:row['source_hash']=archive['indicators'][iid]['observations'][row['period']]['file_sha256']
    return data


def candidate(input,payload,impl):
    return d.encoded(dict(version=1,kind=r.KIND,review=r.review(input,payload,impl),implementation_sha256=impl,input_manifest_sha256=input['input_manifest_sha256'],analysis_month=input['data']['analysisMonth'],runtime={'SYNTHETIC':'materializer mocked, never real transport'}))


class RelativePublicationTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.config,cls.archive,cls.policy=seeded();cls.input=evidence(cls.archive,cls.config,cls.policy)
        # Run the unchanged real model once on explicitly synthetic values.
        cls.payload=r.project(cls.input,ROOT,NOW)

    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup);self.base=Path(self.tmp.name);self.stage=self.base/'stage';copy_data(ROOT,self.stage,configuration())
        (self.stage/'collector_state/macro_archive.json').write_bytes(d.encoded(self.archive));project(self.stage,ROOT,NOW);healthy(self.stage)
        self.input=copy.deepcopy(type(self).input);self.payload=copy.deepcopy(type(self).payload)
        for ctx in [patch.dict(os.environ,{'MARKET_WEATHER_SIGNING_KEY':'bc'*32}),patch.object(b,'_materialize',side_effect=lambda *args:copy.deepcopy(self.input)),patch.object(r,'project',side_effect=lambda *args:copy.deepcopy(self.payload))]:ctx.start();self.addCleanup(ctx.stop)

    def request(self,raw=None,env=None):
        raw=raw or candidate(self.input,self.payload,r.implementation(ROOT));c=g.decode(raw);rh=g.sha(c['review'].encode());ch=g.sha(raw);api=API(rh,ch);api.run['created_at']=NOW.isoformat()
        return r.Request(raw,rh,ch,api,ENV if env is None else env,ROOT,'a'*40,NOW,'/tmp/SYNTHETIC')

    def test_synthetic_approved_feed_to_existing_pages_preserves_monthly(self):
        before={name:(self.stage/name).read_bytes() if (self.stage/name).exists() else None for name in release.PUBLIC_FILES};req=self.request();self.assertTrue(req.apply(self.stage,ROOT,NOW));payload=b.verify_feed(self.stage,ROOT,NOW);self.assertEqual(payload['schema_version'],3);self.assertEqual(len(payload['series']),12)
        self.assertEqual(before,{name:(self.stage/name).read_bytes() if (self.stage/name).exists() else None for name in release.PUBLIC_FILES});out=self.base/'pages';runner.compose(ROOT,self.stage,out,optional(configuration(),self.stage),at=NOW)
        self.assertEqual((out/'data/balanced_weather_feed.json').read_bytes(),(self.stage/b.PUBLIC_FILE).read_bytes());self.assertIn(g.sha((out/'data/balanced_weather_feed.json').read_bytes()),(out/'index.html').read_text());self.assertFalse((out/b.HISTORY_FILE).exists())
        if os.environ.get('RELATIVE_SYNTHETIC_REHEARSAL_OUTPUT'):
            import shutil
            dest=Path(os.environ['RELATIVE_SYNTHETIC_REHEARSAL_OUTPUT']);self.assertFalse(dest.exists());shutil.copytree(out,dest)

    def test_no_approval_pr_or_second_attempt_never_prepares_feed(self):
        with self.assertRaises(g.GateError):self.request(env={})
        raw=candidate(self.input,self.payload,r.implementation(ROOT));rh=g.sha(g.decode(raw)['review'].encode());ch=g.sha(raw)
        for field,value in [('event','pull_request'),('run_attempt',2),('head_sha','b'*40)]:
            api=API(rh,ch);api.run[field]=value
            with self.assertRaises(g.GateError):r.Request(raw,rh,ch,api,ENV,ROOT,'a'*40,NOW,'/tmp/SYNTHETIC')
        self.assertFalse((self.stage/b.PUBLIC_FILE).exists())

    def test_old_candidate02_scope_cannot_authorize_new_model(self):
        raw=d.encoded(dict(version=2,kind='private_balanced_release_candidate',review='old v2 review',input_manifest_sha256=self.input['input_manifest_sha256'],analysis_month='2026-12',markets=['Inbound','Outbound'],runtime={}))
        with self.assertRaisesRegex(g.GateError,'relative_candidate_invalid'):self.request(raw)

    def test_review_implementation_input_and_candidate_changes_are_blocked(self):
        req=self.request();req.raw+=b' '
        with self.assertRaisesRegex(g.GateError,'relative_candidate_hash_mismatch'):req.prepare(NOW)
        for key,value,error in [('review','wrong facts','relative_review_values_mismatch'),('implementation_sha256','a'*64,'relative_implementation_changed'),('input_manifest_sha256','a'*64,'relative_input_binding_mismatch')]:
            c=g.decode(candidate(self.input,self.payload,r.implementation(ROOT)));c[key]=value
            with self.assertRaisesRegex(g.GateError,error):self.request(d.encoded(c))

    def test_canonical_change_in_oldest_chart_window_is_blocked(self):
        req=self.request();req.apply(self.stage,ROOT,NOW);archive=g.engine.read(self.stage/'collector_state/macro_archive.json');archive['indicators']['kto_inbound']['observations']['2022-08']['value']+=1;(self.stage/'collector_state/macro_archive.json').write_bytes(d.encoded(archive));project(self.stage,ROOT,NOW)
        with self.assertRaisesRegex(g.GateError,'balanced_canonical_input_changed'):b.verify_feed(self.stage,ROOT,NOW)

    def test_seal_model_kind_history_and_expiry_are_independent(self):
        raw=self.request().prepare(NOW);env=g.decode(raw);self.assertEqual(env['index']['kind'],r.ENVELOPE_KIND)
        for mutate in [lambda e:e['archive']['content'].update(rating='99.00'),lambda e:e['index'].update(kind='approved_balanced_weather')]:
            e=copy.deepcopy(env);mutate(e)
            with self.assertRaises(g.GateError):b.verify_sealed(d.encoded(e),ROOT,NOW)
        with self.assertRaisesRegex(g.GateError,'relative_release_expired'):r.verify_sealed(raw,ROOT,dt.datetime(2027,2,9,tzinfo=dt.timezone.utc))
        e=copy.deepcopy(env);e['index']['kind']='approved_balanced_weather';e['index']['seal']=release.seal((e['index'],e['archive']))
        with self.assertRaises(g.GateError):b.verify_sealed(d.encoded(e),ROOT,NOW)

    def test_missing_health_or_source_failure_preserves_previous_pages(self):
        req=self.request();req.apply(self.stage,ROOT,NOW);out=self.base/'pages';runner.compose(ROOT,self.stage,out,configuration(),at=NOW);before=(out/'index.html').read_bytes();good=(self.stage/b.PUBLIC_FILE).read_bytes();env=g.decode(good);env['archive']['content']['report']['summary']='unapproved text';(self.stage/b.PUBLIC_FILE).write_bytes(d.encoded(env))
        with self.assertRaises(ValueError):runner.compose(ROOT,self.stage,out,configuration(),at=NOW)
        self.assertEqual(before,(out/'index.html').read_bytes())
        (self.stage/b.PUBLIC_FILE).write_bytes(good)
        (self.stage/'site/data/macro_health.json').write_text(json.dumps({'sources':[]}))
        with self.assertRaisesRegex(g.GateError,'balanced_source_update_failed'):self.request().apply(self.stage,ROOT,NOW)

    def test_no_private_or_unapproved_fields_in_contract(self):
        for key in ['Domestic','input_manifest','runtime','legacy_B','cross_observations']:
            p=copy.deepcopy(self.payload);p[key]={}
            with self.assertRaisesRegex(g.GateError,'relative_public_contract_invalid'):r.validate_public(p,ROOT,NOW)
        p=copy.deepcopy(self.payload);p['axes'][0]['definition']='wrong'
        with self.assertRaisesRegex(g.GateError,'relative_indicator_contract_changed'):r.validate_public(p,ROOT,NOW)

    def test_publication_rights_and_latest_tourgo_scope_cannot_expand(self):
        cfg=copy.deepcopy(self.config);next(i for i in cfg['indicators'] if i['id']=='kto_tourism_receipts')['enabled']=False;original=g.engine.read
        with patch.object(g.engine,'read',side_effect=lambda p:cfg if Path(p)==ROOT/'macro_sources.json' else original(p)):
            with self.assertRaises(g.GateError):r.validate_public(self.payload,ROOT,NOW)
        p=copy.deepcopy(self.payload);p['latest_periods']['payments']='2026-10'
        with self.assertRaisesRegex(g.GateError,'relative_tourgo_scope_exceeded'):r.validate_public(p,ROOT,NOW)

    def test_existing_dispatch_routes_new_kind_without_reusing_old_candidate_scope(self):
        import base64,zlib
        raw=candidate(self.input,self.payload,r.implementation(ROOT));rh=g.sha(g.decode(raw)['review'].encode());ch=g.sha(raw)
        with patch.dict(os.environ,{'PIPELINE_GITHUB_TOKEN':'SYNTHETIC_TEST_ONLY','MARKET_WEATHER_CANDIDATE_B64':base64.b64encode(zlib.compress(raw)).decode()}),patch.object(r,'from_candidate',return_value='SYNTHETIC routed only') as route:
            self.assertEqual(d.from_environment(ROOT,'a'*40,rh,ch,NOW),'SYNTHETIC routed only')
            self.assertEqual(route.call_args.args[0],raw)

    def test_browser_contract_regressions_in_python_ci(self):
        import subprocess
        run=subprocess.run(['node','--test','tests/relative-rating-contract.test.cjs'],cwd=ROOT,capture_output=True,text=True,timeout=90)
        self.assertEqual(run.returncode,0,run.stdout+run.stderr)

    def test_repeat_is_idempotent_and_binding_history_preserved(self):
        req=self.request();req.apply(self.stage,ROOT,NOW);before=hashes(self.stage,b.OWNED_FILES);self.assertFalse(req.apply(self.stage,ROOT,NOW));self.assertEqual(before,hashes(self.stage,b.OWNED_FILES))
        history=g.decode((self.stage/b.HISTORY_FILE).read_bytes());history['editions'][0]['review_sha256']='f'*64;(self.stage/b.HISTORY_FILE).write_bytes(d.encoded(history))
        with self.assertRaises(g.GateError):b.verify_feed(self.stage,ROOT,NOW)
