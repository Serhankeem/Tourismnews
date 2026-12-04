"""Synthetic contracts only. Actual 201-month source stays outside Git."""
import contextlib
import copy
import datetime as dt
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from src import kcti_production as k
from tools.collect_kcti_production import main


AT = dt.datetime(2026, 12, 4, tzinfo=dt.timezone.utc)


def fixtures():
    # Synthetic levels: never claim these are official observations.
    rows = [{'일자': f'{2024 + n // 12}-{n % 12 + 1:02}-01', '기준': '업종별', '항목': '관광/여행',
             k.VALUE: n + 1, k.PROVISIONAL: 0} for n in range(24)]
    info = {'success': True, 'data': [{'지표명': k.TITLE, '시계열주기': '월', '생산주기': '월',
        '지표요약설명': 'Synthetic description', '지표전체설명': 'Synthetic 관광여행 2020=100',
        '원천데이터': 'Synthetic source'}]}
    return json.dumps({'success': True, 'data': rows}).encode(), json.dumps(info).encode()


def reviewed(info):
    return {'enabled': True, 'collection_approved': True, 'review_valid_through': '2027-01-01T00:00:00+00:00',
        'definition_review': {'base_year': 2020, 'identity_sha256': k.sha(k.encoded(k.definition(info)))},
        'rights_review': {'status': 'verified', 'confirmation_source': 'operator_confirmation',
            'basis': 'SYNTHETIC TEST ONLY', 'scope': ['download', 'private_processing']},
        'collection_mode': 'manual'}


class KctiTests(unittest.TestCase):
    def setUp(self):
        self.raw, self.info = fixtures()
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name) / 'private'
        self.calls = []

    def tearDown(self):
        self.tmp.cleanup()

    def transport(self, url):
        self.calls.append(url)
        return self.raw if url == k.DATA_URL else self.info

    def parse(self, raw=None, info=None):
        return k.parse(self.raw if raw is None else raw, self.info if info is None else info, AT.isoformat())

    def changed(self, fn):
        doc = json.loads(self.raw)
        fn(doc)
        return json.dumps(doc).encode()

    def collect(self, at=AT):
        return k.collect(self.root, reviewed(self.info), transport=self.transport, at=at)

    def test_exact_decimals_provisional_and_no_release_date(self):
        doc = json.loads(self.raw)
        doc['data'][-1][k.VALUE] = 0
        doc['data'][-1][k.PROVISIONAL] = 'PLACEHOLDER'
        raw = json.dumps(doc).replace('"PLACEHOLDER"', '12.3400').encode()
        result = self.parse(raw)
        self.assertEqual(result['records'][-1]['value'], '12.34')
        self.assertEqual(result['records'][-1]['finality'], 'provisional')
        self.assertIsNone(result['release_published_at'])
        self.assertFalse(result['publication_approved'])

    def test_disabled_has_no_network_or_files(self):
        with self.assertRaisesRegex(k.Hold, '^disabled$'):
            k.collect(self.root, transport=self.transport, at=AT)
        self.assertEqual(self.calls, [])
        self.assertFalse(self.root.exists())

    def test_unresolved_review_each_blocks_before_network(self):
        for field in ('definition_review', 'rights_review'):
            policy = reviewed(self.info)
            policy[field] = None
            with self.subTest(field=field), self.assertRaises(k.Hold):
                k.collect(self.root, policy, transport=self.transport, at=AT)
        self.assertEqual(self.calls, [])

    def test_expired_review_blocks(self):
        with self.assertRaisesRegex(k.Hold, 'review_expired'):
            k.collect(self.root, reviewed(self.info), transport=self.transport, at=AT.replace(year=2028))

    def test_unknown_components_and_pdf_causes_do_not_block_private_collection(self):
        self.assertEqual(self.collect()['new'], 24)
        unknown = self.parse()['unconfirmed_metadata']
        self.assertIsNone(unknown['component_codes'])
        self.assertIsNone(unknown['weights'])
        self.assertIsNone(unknown['seasonal_adjustment'])
        self.assertEqual(unknown['pdf_difference_causes'], 'unresolved_6_pairs_5_months')
        self.assertFalse(k.load(self.root)['publication_approved'])

    def test_private_scope_required_and_recurring_scope_separate(self):
        policy = reviewed(self.info)
        policy['rights_review']['scope'] = ['download']
        with self.assertRaisesRegex(k.Hold, 'rights_review_pending'):
            k.collect(self.root, policy, transport=self.transport, at=AT)
        policy = reviewed(self.info)
        policy['collection_mode'] = 'recurring'
        with self.assertRaisesRegex(k.Hold, 'recurring_collection_not_confirmed'):
            k.collect(self.root, policy, transport=self.transport, at=AT)
        self.assertEqual(self.calls, [])
        policy['rights_review']['scope'].append('recurring_collection')
        self.assertEqual(k.collect(self.root, policy, transport=self.transport, at=AT)['new'], 24)

    def test_operator_confirmation_is_not_publication_permission(self):
        policy = reviewed(self.info)
        policy['rights_review']['confirmation_source'] = 'unconfirmed'
        with self.assertRaisesRegex(k.Hold, 'rights_review_pending'):
            k.collect(self.root, policy, transport=self.transport, at=AT)
        self.assertEqual(self.calls, [])
        self.collect()
        self.assertFalse(k.load(self.root)['publication_approved'])

    def test_duplicate_missing_negative_bool_zero_and_schema_hold(self):
        mutations = [lambda x: x['data'].append(copy.deepcopy(x['data'][0])),
            lambda x: x['data'].pop(5), lambda x: x['data'][0].update({k.VALUE: -1}),
            lambda x: x['data'][0].update({k.VALUE: True}),
            lambda x: x['data'][0].update({k.VALUE: 0}),
            lambda x: x['data'][0].update({k.PROVISIONAL: 10}),
            lambda x: x['data'][0].pop(k.VALUE),
            lambda x: x['data'][0].update({'일자': '2024-13-01'}),
            lambda x: x['data'][0].update({'일자': '2026-12-01'})]
        for fn in mutations:
            with self.subTest(fn=fn), self.assertRaises(k.Hold):
                self.parse(self.changed(fn))

    def test_base_year_and_frequency_not_auto_spliced(self):
        for field, value in [('지표전체설명', 'Synthetic 관광여행 2025=100'), ('시계열주기', 'Q')]:
            doc = json.loads(self.info)
            doc['data'][0][field] = value
            info = json.dumps(doc).encode()
            with self.assertRaises(k.Hold):
                self.parse(info=info)

    def test_duplicate_json_keys_and_nan_rejected(self):
        for raw in [b'{"success":true,"success":false,"data":[]}', b'{"x":NaN}', b'not-json']:
            with self.assertRaises(k.Hold):
                self.parse(raw)

    def test_exact_idempotence_and_persistent_cooldown(self):
        first = self.collect()
        head = (self.root / 'CURRENT.json').read_bytes()
        with self.assertRaisesRegex(k.Hold, 'not_due'):
            self.collect()
        self.assertEqual(len(self.calls), 2)
        self.assertEqual(self.collect(AT + dt.timedelta(days=1))['status'], 'unchanged')
        self.assertEqual(first['new'], 24)
        self.assertEqual((self.root / 'CURRENT.json').read_bytes(), head)
        self.assertEqual(len(k.load(self.root)['vintages']), 1)

    def test_revision_and_finality_before_after_kept(self):
        self.collect()
        before = k.load(self.root)
        self.raw = self.changed(lambda x: x['data'][0].update({k.VALUE: 0, k.PROVISIONAL: 99}))
        self.assertEqual(self.collect(AT + dt.timedelta(days=1))['revised'], 1)
        state = k.load(self.root)
        self.assertEqual(len(state['observations']), 24)
        self.assertEqual(len(state['vintages']), 2)
        self.assertEqual(state['revisions'][0]['before'], before['observations']['2024-01'])
        self.assertEqual(state['revisions'][0]['after']['value'], '99')
        self.assertIsNone(state['revisions'][0]['after']['release_published_at'])

    def test_reversion_to_earlier_response_is_a_revision_not_a_duplicate(self):
        original = self.raw
        self.collect()
        self.raw = self.changed(lambda x: x['data'][0].update({k.VALUE: 99}))
        self.collect(AT + dt.timedelta(days=1))
        self.raw = original
        self.assertEqual(self.collect(AT + dt.timedelta(days=2))['revised'], 1)
        state = k.load(self.root)
        self.assertEqual(state['observations']['2024-01']['value'], '1')
        self.assertEqual(len(state['revisions']), 2)
        self.assertEqual(len(state['vintages']), 3)
        self.assertEqual(len(list((self.root / 'snapshots').iterdir())), 2)

    def test_truncated_range_preserves_previous_state(self):
        self.collect()
        head = (self.root / 'CURRENT.json').read_bytes()
        self.raw = self.changed(lambda x: x['data'].pop(0))
        with self.assertRaisesRegex(k.Hold, 'history_range_changed'):
            self.collect(AT + dt.timedelta(days=1))
        self.assertEqual((self.root / 'CURRENT.json').read_bytes(), head)

    def test_metadata_change_preserves_previous_state(self):
        self.collect()
        head = (self.root / 'CURRENT.json').read_bytes()
        info = self.info
        self.info = info.replace(b'Synthetic description', b'Changed description')
        policy = reviewed(info)
        with self.assertRaisesRegex(k.Hold, 'definition_changed'):
            k.collect(self.root, policy, transport=self.transport, at=AT + dt.timedelta(days=1))
        self.assertEqual((self.root / 'CURRENT.json').read_bytes(), head)

    def test_http_error_no_immediate_retry_and_keeps_old(self):
        self.collect()
        head = (self.root / 'CURRENT.json').read_bytes()
        calls = []
        def fail(url):
            calls.append(url)
            raise k.Hold('http_429')
        day = AT + dt.timedelta(days=1)
        for expected in ('http_429', 'not_due'):
            with self.assertRaisesRegex(k.Hold, expected):
                k.collect(self.root, reviewed(self.info), transport=fail, at=day)
        self.assertEqual(len(calls), 1)
        self.assertEqual((self.root / 'CURRENT.json').read_bytes(), head)

    def test_partial_response_never_commits(self):
        self.collect()
        head = (self.root / 'CURRENT.json').read_bytes()
        self.raw = b'{"success":false}'
        with self.assertRaises(k.Hold):
            self.collect(AT + dt.timedelta(days=1))
        self.assertEqual((self.root / 'CURRENT.json').read_bytes(), head)

    def test_state_and_raw_corruption_fail_closed(self):
        self.collect()
        state = k.load(self.root)
        folder = self.root / 'snapshots' / state['vintages'][0]['id']
        (folder / 'source.json').write_bytes(b'corrupt')
        with self.assertRaisesRegex(k.Hold, 'snapshot_corrupt'):
            k.load(self.root)

    def test_head_hash_corruption_fails_closed(self):
        self.collect()
        (self.root / 'CURRENT.json').write_text('{"sha256":"bad"}')
        with self.assertRaises(k.Hold):
            k.load(self.root)

    def test_atomic_head_failure_retains_previous_commit(self):
        self.collect()
        head = (self.root / 'CURRENT.json').read_bytes()
        self.raw = self.changed(lambda x: x['data'][0].update({k.VALUE: 99}))
        atomic = k.atomic
        def fail_head(path, raw):
            if path.name == 'CURRENT.json':
                raise OSError('synthetic write failure')
            return atomic(path, raw)
        with patch.object(k, 'atomic', fail_head), self.assertRaises(OSError):
            self.collect(AT + dt.timedelta(days=1))
        self.assertEqual((self.root / 'CURRENT.json').read_bytes(), head)
        self.assertEqual(k.load(self.root)['observations']['2024-01']['value'], '1')

    def test_output_repository_and_symlink_denied(self):
        (Path(self.tmp.name) / '.git').mkdir()
        (Path(self.tmp.name) / '.git' / 'HEAD').write_text('ref: refs/heads/synthetic\n')
        with self.assertRaisesRegex(k.Hold, 'output_inside_repository'):
            k.private_root(self.root)
        other = Path(self.tmp.name) / 'link'
        other.symlink_to(self.tmp.name, target_is_directory=True)
        with self.assertRaises(k.Hold):
            k.private_root(other / 'output')

    def test_other_series_not_added(self):
        raw = self.changed(lambda x: x['data'].append(dict(x['data'][0], 항목='출판')))
        self.assertEqual(len(self.parse(raw)['records']), 24)

    def test_cli_default_disabled_and_safe_failure(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out), patch.object(k, 'fetch', side_effect=AssertionError):
            self.assertEqual(main(['collect', '--output', str(self.root)]), 2)
        self.assertEqual(json.loads(out.getvalue())['code'], 'disabled')

    def test_fetch_rejects_unlisted_urls_without_network(self):
        with patch.object(k.urllib.request, 'build_opener') as opener, self.assertRaisesRegex(k.Hold, 'url_not_allowed'):
            k.fetch('https://example.invalid/private')
        opener.assert_not_called()

    def test_fetch_http_failure_is_safe_and_not_retried(self):
        import urllib.error
        error = urllib.error.HTTPError(k.DATA_URL, 403, 'SENSITIVE RESPONSE', {}, None)
        with patch.object(k.urllib.request, 'build_opener') as factory:
            factory.return_value.open.side_effect = error
            with self.assertRaisesRegex(k.Hold, '^http_403$'):
                k.fetch(k.DATA_URL)
            self.assertEqual(factory.return_value.open.call_count, 1)

    def test_cli_hash_mismatch_does_not_create_candidate(self):
        raw, info = Path(self.tmp.name) / 'raw', Path(self.tmp.name) / 'info'
        raw.write_bytes(self.raw)
        info.write_bytes(self.info)
        with contextlib.redirect_stdout(io.StringIO()):
            code = main(['inspect', '--output', str(self.root), '--raw', str(raw), '--metadata', str(info),
                '--retrieved-at', AT.isoformat(), '--source-sha256', '0'*64, '--metadata-sha256', k.sha(self.info)])
        self.assertEqual(code, 2)
        self.assertFalse(self.root.exists())

    def test_cli_offline_is_only_a_candidate(self):
        raw, info = Path(self.tmp.name) / 'raw', Path(self.tmp.name) / 'info'
        raw.write_bytes(self.raw)
        info.write_bytes(self.info)
        with contextlib.redirect_stdout(io.StringIO()):
            code = main(['inspect', '--output', str(self.root), '--raw', str(raw), '--metadata', str(info),
                '--retrieved-at', AT.isoformat(), '--source-sha256', k.sha(self.raw), '--metadata-sha256', k.sha(self.info)])
        self.assertEqual(code, 0)
        self.assertFalse((self.root / 'CURRENT.json').exists())
        candidate = json.loads(next((self.root / 'candidates').glob('*.json')).read_bytes())
        self.assertEqual(candidate['status'], 'candidate_only')
        self.assertFalse(candidate['publication_approved'])


if __name__ == '__main__':
    unittest.main()
