"""SYNTHETIC authorization/keys/Pages only. Actual Golden remains unsigned/private."""
import copy
import datetime as dt
import json
import os
from pathlib import Path
import subprocess
import unittest
import test_relative_publication as base
from test_weather_dispatch import API, ENV
from src.macro import relative_publication as r, balanced_publication as b, weather_publication as g, weather_dispatch as d, weather_release as release
from src.pipeline.layout import ROOT, configuration, optional
from src.pipeline import runner
ORIGINAL_PROJECT=r.project


class EditorialPublicationTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        base.RelativePublicationTest.setUpClass.__func__(cls)
        cls.publication=r.editorial(cls.payload,ROOT,'generate')

    def setUp(self):
        base.RelativePublicationTest.setUp(self)
        self.publication=copy.deepcopy(type(self).publication)

    def encoded(self,payload=None):
        p=payload or self.publication
        return d.encoded(dict(version=2,kind=r.KIND,review_sha256=g.sha(r.review(self.input,p,r.implementation(ROOT)).encode()),implementation_sha256=r.implementation(ROOT),input_manifest_sha256=self.input['input_manifest_sha256'],analysis_month=self.input['data']['analysisMonth'],runtime={'SYNTHETIC':'materializer mocked'},editorial=p['editorial']))

    def request(self,raw=None,env=None):
        raw=raw or self.encoded();c=g.decode(raw);rh=c['review_sha256'];ch=g.sha(raw);api=API(rh,ch);api.run['created_at']=base.NOW.isoformat()
        return r.Request(raw,rh,ch,api,ENV if env is None else env,ROOT,'a'*40,base.NOW,'/tmp/SYNTHETIC')

    def test_complete_editorial_passes_existing_gate_and_pages_without_changing_monthly(self):
        before={n:(self.stage/n).read_bytes() if (self.stage/n).exists() else None for n in release.PUBLIC_FILES}
        self.assertTrue(self.request().apply(self.stage,ROOT,base.NOW));p=b.verify_feed(self.stage,ROOT,base.NOW);self.assertEqual(p['schema_version'],4);self.assertEqual(len(p['editorial']['sections']),5);self.assertEqual(len(p['series']),12)
        self.assertEqual(before,{n:(self.stage/n).read_bytes() if (self.stage/n).exists() else None for n in release.PUBLIC_FILES})
        out=self.base/'pages';runner.compose(ROOT,self.stage,out,optional(configuration(),self.stage),at=base.NOW);self.assertTrue((out/'monthly-editorial-reader.js').is_file());self.assertFalse((out/'tools/monthly_editorial_preview').exists());self.assertFalse((out/b.HISTORY_FILE).exists())
        if os.environ.get('EDITORIAL_SYNTHETIC_PAGES_OUTPUT'):
            import shutil
            dest=Path(os.environ['EDITORIAL_SYNTHETIC_PAGES_OUTPUT']);self.assertFalse(dest.exists());shutil.copytree(out,dest)

    def test_no_manual_authority_never_creates_feed(self):
        with self.assertRaisesRegex(g.GateError,'manual_main_dispatch_required'):self.request(env={})
        self.assertFalse((self.stage/b.PUBLIC_FILE).exists())

    def test_paragraph_fact_contract_and_reader_changes_fail(self):
        for edit in [lambda c:c['editorial']['sections'].pop(),lambda c:c['editorial']['sections'][0]['paragraphs'].pop(),lambda c:c['editorial']['facts']['inbound_value'].update(path='runtime.secret'),lambda c:c['editorial'].update(reader_version='unknown')]:
            c=g.decode(self.encoded());edit(c)
            with self.assertRaises(g.GateError):self.request(d.encoded(c))

    def test_coherently_changed_human_prose_cannot_reuse_the_approved_review_hash(self):
        # Convert the registered synthetic text to a human draft to isolate review binding.
        p=copy.deepcopy(self.publication);e=p['editorial'];e.update(origin='human_editorial',ruleset_version='human-editorial-v1.0')
        for s in e['sections']:
            for row in s['paragraphs']:row['rule_id']='human-editorial-v1.0'
        body={k:v for k,v in e.items() if k!='manuscript_sha256'};e['manuscript_sha256']=g.engine.digest(body)
        c=g.decode(self.encoded(p));c['editorial']['sections'][0]['paragraphs'][0]['text']='SYNTHETIC changed prose';body={k:v for k,v in c['editorial'].items() if k!='manuscript_sha256'};c['editorial']['manuscript_sha256']=g.engine.digest(body)
        with self.assertRaisesRegex(g.GateError,'relative_review_values_mismatch'):self.request(d.encoded(c))

    def test_rule_generated_free_prose_is_not_an_automatic_publication_candidate(self):
        c=g.decode(self.encoded());c['editorial']['sections'][0]['paragraphs'][0]['text']='SYNTHETIC unverified forecast';body={k:v for k,v in c['editorial'].items() if k!='manuscript_sha256'};c['editorial']['manuscript_sha256']=g.engine.digest(body)
        with self.assertRaisesRegex(g.GateError,'editorial_candidate_invalid'):self.request(d.encoded(c))

    def test_duplicate_correction_and_historical_record_preservation(self):
        req=self.request();req.apply(self.stage,ROOT,base.NOW);old=g.decode((self.stage/b.HISTORY_FILE).read_bytes())['editions'][0];self.assertFalse(req.apply(self.stage,ROOT,base.NOW))
        corrected=r.editorial(self.payload,ROOT,'generate',options=dict(revision='e2',supersedes=self.publication['editorial']['manuscript_sha256'],correction_note='SYNTHETIC editorial correction'))
        self.request(self.encoded(corrected)).apply(self.stage,ROOT,base.NOW);history=g.decode((self.stage/b.HISTORY_FILE).read_bytes());self.assertEqual(history['editions'][0],old);self.assertEqual(len(history['editions']),2)
        duplicate=copy.deepcopy(corrected);duplicate['issued_at']='2026-12-07T04:00:00Z'
        with self.assertRaises(g.GateError):r.reconcile(corrected,duplicate,ROOT)
        legacy_raw=base.candidate(self.input,self.payload,r.implementation(ROOT));legacy=g.decode(legacy_raw);rh=g.sha(legacy['review'].encode());ch=g.sha(legacy_raw);api=API(rh,ch);api.run['created_at']=base.NOW.isoformat();old_request=r.Request(legacy_raw,rh,ch,api,ENV,ROOT,'a'*40,base.NOW,'/tmp/SYNTHETIC')
        with self.assertRaisesRegex(g.GateError,'editorial_scope_downgrade_forbidden'):old_request.apply(self.stage,ROOT,base.NOW)

    def test_rights_expiry_input_revision_and_seal_tamper_are_independent(self):
        raw=self.request().prepare(base.NOW)
        with self.assertRaisesRegex(g.GateError,'relative_release_expired'):r.verify_sealed(raw,ROOT,dt.datetime(2027,2,9,tzinfo=dt.timezone.utc))
        with self.assertRaises(g.GateError):r.validate_public(self.publication,ROOT,dt.datetime(2027,2,9,tzinfo=dt.timezone.utc))
        altered=g.decode(raw);altered['archive']['content']['editorial']['title']='SYNTHETIC changed title'
        with self.assertRaisesRegex(g.GateError,'relative_signature_mismatch'):r.verify_sealed(d.encoded(altered),ROOT,base.NOW)
        req=self.request();self.input['data']['indicators'][0]['rows'][-1]['value']='999999'
        with self.assertRaisesRegex(g.GateError,'balanced_canonical_input_changed'):req.apply(self.stage,ROOT,base.NOW)

    def test_approved_synthetic_statistical_revision_recomputes_and_preserves_the_old_edition(self):
        self.request().apply(self.stage,ROOT,base.NOW)
        old=g.decode((self.stage/b.HISTORY_FILE).read_bytes())['editions'][0]
        archive=g.engine.read(self.stage/'collector_state/macro_archive.json')
        obs=archive['indicators']['kto_inbound']['observations']['2026-09'];obs['value']+=1000;obs['revision_status']='revised';obs['file_sha256']='d'*64
        (self.stage/'collector_state/macro_archive.json').write_bytes(d.encoded(archive))
        from src.pipeline.policy import project
        project(self.stage,ROOT,base.NOW)
        self.input=base.evidence(archive,self.config,self.policy)
        self.payload=ORIGINAL_PROJECT(self.input,ROOT,base.NOW)
        changed=r.editorial(self.payload,ROOT,'generate',options=dict(revision='e2',supersedes=self.publication['editorial']['manuscript_sha256'],correction_note='SYNTHETIC corrected official observation'))
        self.request(self.encoded(changed)).apply(self.stage,ROOT,base.NOW)
        history=g.decode((self.stage/b.HISTORY_FILE).read_bytes());self.assertEqual(history['editions'][0],old);self.assertEqual(len(history['editions']),2)
        self.assertNotEqual(history['editions'][0]['input_fingerprint'],history['editions'][1]['input_fingerprint'])
        self.assertEqual(b.verify_feed(self.stage,ROOT,base.NOW)['axes'][0]['revision'],'revised')

    def test_registered_editorial_and_coverage_node_checks(self):
        p=subprocess.run(['node','--test','tests/monthly-editorial-publication.test.cjs'],cwd=ROOT,capture_output=True,text=True,timeout=60)
        self.assertEqual(p.returncode,0,p.stdout+p.stderr)
