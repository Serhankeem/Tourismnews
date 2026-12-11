"""Private refresh transaction and offline wrapper integration; no real network."""
import copy
import datetime as dt
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from src.model_signal.trial_input import refresh_kto

ROOT=Path(__file__).resolve().parents[1]


class PrivateRefreshTests(unittest.TestCase):
    def setUp(self):
        self.config=json.loads((ROOT/'macro_sources.json').read_text())
        self.db={'schema_version':1,'mode':'verified_official_statistics','indicators':[]}
        self.entries=[i for i in self.config['indicators'] if i['id'] in ('kto_inbound','kto_outbound')]
        for entry in self.entries:
            self.db['indicators'].append(dict(id=entry['id'],source_id=entry['source_id'],unit=entry['unit'],
                definition=entry['definition'],frequency='M',connected=True,enabled=True,
                observations=[dict(period='2026-09',value=100,first_collected_at='2026-10-01T00:00:00Z')]))
        self.snapshot=dict(reference_period='2026-10',source_url='https://datalab.visitkorea.or.kr/site/portal/ex/bbs/View.do',
            release_published_at='2026-11-25T16:00:00+09:00',file_url='https://datalab.visitkorea.or.kr/common/board/Download.do',
            file_sha256='a'*64,crosscheck_sha256='b'*64,rights='KOGL-0',values={},locations={})
        for entry in self.entries:
            self.snapshot['values'][entry['id']]={'2026-09':100,'2026-10':110}
            self.snapshot['locations'][entry['id']]={'sheet':entry['sheet'],'cells':{'2026-09':'A4','2026-10':'B4'}}
        self.now=dt.datetime(2026,12,3,tzinfo=dt.timezone.utc)

    def run_refresh(self,snapshot=None,db=None):
        with patch('src.model_signal.trial_input.kto.fetch',return_value=snapshot or self.snapshot):
            return refresh_kto(db or self.db,self.config,object(),self.now)

    def test_valid_monthly_refresh_is_isolated_and_idempotent(self):
        before=copy.deepcopy(self.db);updated,receipt=self.run_refresh()
        self.assertEqual(receipt['status'],'validated');self.assertEqual(self.db,before)
        self.assertEqual(len(updated['indicators'][0]['observations']),2)
        again,second=self.run_refresh(db=updated)
        self.assertEqual(again,updated);self.assertEqual(second['revision_events'],[])
        self.assertEqual(updated['indicators'][0]['observations'][0]['first_collected_at'],'2026-10-01T00:00:00Z')

    def test_correction_preserves_previous_value_and_vintage(self):
        initial,_=self.run_refresh();changed=copy.deepcopy(self.snapshot)
        changed['values']['kto_outbound']['2026-09']=101
        updated,receipt=self.run_refresh(changed,initial)
        self.assertEqual(len(receipt['revision_events']),1)
        event=receipt['revision_events'][0]
        self.assertEqual(event['previous']['value'],100);self.assertEqual(event['previous']['file_sha256'],'a'*64)
        self.assertEqual(event['new']['value'],101);self.assertEqual(event['new']['revision_status'],'revised')
        self.assertEqual(initial['indicators'][1]['observations'][0]['value'],100)
        _,again=self.run_refresh(changed,updated);self.assertEqual(again['revision_events'],[])

    def test_missing_month_rolls_back_both_series_without_zero_fill(self):
        bad=copy.deepcopy(self.snapshot);del bad['values']['kto_outbound']['2026-09']
        result,receipt=self.run_refresh(bad)
        self.assertEqual(result,self.db);self.assertEqual(receipt['safe_code'],'refresh_would_drop_existing_months')

    def test_http429_rights_and_validation_failures_preserve_baseline_and_do_not_retry(self):
        for reason in ['http_429','release_rights_changed_or_unverified','independent_official_tables_disagree']:
            with self.subTest(reason=reason),patch('src.model_signal.trial_input.kto.fetch',side_effect=ValueError(reason)) as fetch:
                result,receipt=refresh_kto(self.db,self.config,object(),self.now)
                self.assertEqual(result,self.db);self.assertEqual(receipt['status'],'failed')
                self.assertEqual(receipt['safe_code'],reason);self.assertTrue(receipt['retry_required']);self.assertEqual(fetch.call_count,1)

    def test_contract_or_duplicate_old_months_fail_transaction(self):
        for change in [lambda d:d['indicators'][1].update(unit='wrong'),
                       lambda d:d['indicators'][1]['observations'].append(copy.deepcopy(d['indicators'][1]['observations'][0]))]:
            db=copy.deepcopy(self.db);change(db);out,receipt=self.run_refresh(db=db)
            self.assertEqual(out,db);self.assertEqual(receipt['status'],'failed')

    def test_sensitive_exception_text_is_redacted(self):
        with patch('src.model_signal.trial_input.kto.fetch',side_effect=ValueError('URL secret=not-for-logs')):
            _,receipt=refresh_kto(self.db,self.config,object(),self.now)
        self.assertEqual(receipt['safe_code'],'collection_or_validation_failed')
        self.assertNotIn('secret',json.dumps(receipt))

    def test_cli_refuses_existing_output_and_wrong_input_hash(self):
        with tempfile.TemporaryDirectory() as name:
            folder=Path(name);data=folder/'in.json';data.write_text('{}')
            cmd=['python',str(ROOT/'tools/rapid_model_v12.py'),'--macro',str(data),'--expected-sha256','0'*64,
                '--as-of','2026-12','--output',str(folder/'new')]
            p=subprocess.run(cmd,capture_output=True,text=True)
            self.assertNotEqual(p.returncode,0);self.assertIn('snapshot_hash_mismatch',p.stderr)
            self.assertFalse((folder/'new').exists())
            cmd[-1]=str(folder)
            p=subprocess.run(cmd,capture_output=True,text=True)
            self.assertIn('new_external_output_required',p.stderr)

    def test_private_javascript_model_regressions_run_in_python_ci(self):
        result=subprocess.run(['node','--test','tests/model-signal-v12.test.cjs'],cwd=ROOT,
                              capture_output=True,text=True,timeout=60)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)
