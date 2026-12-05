"""Synthetic bridge tests: reuse existing permission checks, never collection."""
import contextlib
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from src.balanced_weather import bridge


class PrivateBridgeTest(unittest.TestCase):
    def invoke(self, request):
        out = io.StringIO()
        with patch('sys.stdin', io.StringIO(json.dumps(request))), contextlib.redirect_stdout(out):
            code = bridge.main()
        return code, json.loads(out.getvalue())

    def macro(self, root, **extra):
        for name, value in [('config', {'sources': [{'id': bridge.tourgo.SOURCE}]}), ('archive', {}), ('policy', {})]:
            (root / name).write_text(json.dumps(value))
        return dict(kind='macro', config=str(root/'config'), archive=str(root/'archive'), policy=str(root/'policy'), at='2026-12-05T15:00:00+09:00', **extra)

    def test_kto_projection_does_not_depend_on_unrelated_tourgo_collection_permission(self):
        with tempfile.TemporaryDirectory() as d, patch.object(bridge, 'public_view', return_value={'mode': 'synthetic'}) as project, patch.object(bridge.tourgo, 'permitted', return_value=False) as permitted:
            code, result = self.invoke(self.macro(Path(d), require_tourgo=False))
            self.assertEqual(code, 0)
            self.assertTrue(result['ok'])
            permitted.assert_not_called()
            project.assert_called_once()

    def test_tourgo_denial_stops_before_projection(self):
        with tempfile.TemporaryDirectory() as d, patch.object(bridge, 'public_view') as project, patch.object(bridge.tourgo, 'permitted', return_value=False):
            code, result = self.invoke(self.macro(Path(d), require_tourgo=True))
            self.assertEqual(code, 1)
            self.assertEqual(result, {'ok': False, 'error': 'existing_adapter_validation_failed'})
            project.assert_not_called()

    def test_unexpected_exception_never_exposes_its_message(self):
        with tempfile.TemporaryDirectory() as d, patch.object(bridge, 'public_view', side_effect=ValueError('synthetic-sensitive-body-not-for-logs')):
            code, result = self.invoke(self.macro(Path(d)))
            self.assertEqual(code, 1)
            self.assertNotIn('synthetic-sensitive', json.dumps(result))

    def test_kcti_reuses_parser_without_network(self):
        with tempfile.TemporaryDirectory() as d, patch.object(bridge, 'parse', return_value={'records': []}) as parser:
            root = Path(d)
            (root/'raw').write_bytes(b'{}')
            (root/'info').write_bytes(b'{}')
            code, result = self.invoke(dict(kind='kcti', raw=str(root/'raw'), info=str(root/'info'), retrieved_at='2026-12-04T13:00:00+09:00'))
            self.assertEqual(code, 0)
            self.assertTrue(result['ok'])
            parser.assert_called_once()

    def test_permission_date_uses_the_existing_kst_clock(self):
        with tempfile.TemporaryDirectory() as d, patch.object(bridge, 'public_view', return_value={}), patch.object(bridge.tourgo, 'permitted', return_value=True) as permitted:
            request = self.macro(Path(d), require_tourgo=True)
            request['at'] = '2026-12-04T16:00:00+00:00'
            code, result = self.invoke(request)
            self.assertEqual(code, 0)
            self.assertEqual(str(permitted.call_args.args[2]), '2026-12-05')

    def test_private_node_integration_is_included_in_existing_python_ci(self):
        import subprocess
        root = Path(__file__).resolve().parents[1]
        result = subprocess.run(
            ['node', '--test', 'tests/balanced-private-pipeline.test.cjs'],
            cwd=root, capture_output=True, text=True, timeout=90, check=False)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
