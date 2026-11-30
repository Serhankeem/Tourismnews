"""Pages pin generation is downstream of existing gates, never a ledger/approval write."""
import hashlib
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest.mock import patch

from src.pipeline import macro_integrity as pin, runner
from src.pipeline.layout import ROOT, configuration
from src.pipeline.validation import ValidationError


class MacroIntegrityTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name);(self.root/'data').mkdir()
        (self.root/'data/macro.json').write_bytes(b'{"test":"synthetic"}\n')
        (self.root/'index.html').write_text('<head>'+pin.MARKER+'</head>')
    def test_pin_binds_exact_bytes_and_does_not_change_data(self):
        original=(self.root/'data/macro.json').read_bytes()
        sha=pin.stamp(self.root)
        self.assertEqual(sha,hashlib.sha256(original).hexdigest())
        self.assertIn('content="'+sha+'"',(self.root/'index.html').read_text())
        self.assertEqual((self.root/'data/macro.json').read_bytes(),original)
    def test_new_generation_and_revision_use_new_pin_not_a_frozen_research_hash(self):
        first=pin.stamp(self.root)
        (self.root/'data/macro.json').write_bytes(b'{"test":"revised synthetic"}\n')
        (self.root/'index.html').write_text(pin.MARKER)
        self.assertNotEqual(pin.stamp(self.root),first)
    def test_missing_duplicate_or_nonempty_markers_fail_closed(self):
        for text in ('',pin.MARKER*2,pin.MARKER.replace('content=""','content="unexpected"')):
            (self.root/'index.html').write_text(text)
            with self.assertRaisesRegex(ValidationError,'macro_integrity_marker_invalid'):pin.stamp(self.root)
    def test_gate_failure_never_stamps_or_replaces_existing_pages(self):
        output=self.root/'previous-pages';output.mkdir();(output/'index.html').write_text('previous verified output')
        with patch.object(runner,'validate'),patch.object(runner,'verify_public',side_effect=ValidationError('synthetic_gate_refusal')),patch.object(pin,'stamp') as stamp:
            with self.assertRaisesRegex(ValidationError,'synthetic_gate_refusal'):runner.compose(ROOT,ROOT,output,configuration())
        stamp.assert_not_called();self.assertEqual((output/'index.html').read_text(),'previous verified output')
    def test_missing_pin_prevents_candidate_promotion_after_successful_gates(self):
        code=self.root/'code';shutil.copytree(ROOT/'site',code/'site')
        p=code/'site/index.html';p.write_text(p.read_text().replace(pin.MARKER,''))
        snapshot=self.root/'snapshot';shutil.copytree(ROOT/'site/data',snapshot/'site/data')
        output=self.root/'previous-pages';output.mkdir();(output/'index.html').write_text('preserved')
        # Synthetic composition-boundary test only; gate success is simulated, not a real approval.
        with patch.object(runner,'validate'),patch.object(runner,'verify_public'):
            with self.assertRaisesRegex(ValidationError,'macro_integrity_marker_invalid'):runner.compose(code,snapshot,output,configuration())
        self.assertEqual((output/'index.html').read_text(),'preserved')
