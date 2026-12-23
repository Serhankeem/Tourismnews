"""Private purpose-model regression; no authorization, collection or public file."""
from pathlib import Path
import datetime as dt
import subprocess
import unittest
from src.macro import balanced_publication as publication


class RelativeMomentumTest(unittest.TestCase):
    def test_purpose_model_regressions(self):
        root = Path(__file__).resolve().parents[1]
        r = subprocess.run(['node', '--test', 'tests/relative-momentum.test.cjs'], cwd=root, capture_output=True, text=True, timeout=120)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_existing_publication_gate_rejects_new_research_dto(self):
        with self.assertRaisesRegex(Exception, 'balanced_public_contract_invalid'):
            publication.validate_public({'model_version': 'international-relative-growth-momentum-v1.0-research.1', 'private_only': True, 'publication_approved': True}, Path(__file__).resolve().parents[1], dt.datetime.now(dt.timezone.utc))
