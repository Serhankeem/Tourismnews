"""Keep research regressions within existing Python CI; never actual authorization."""
import datetime as dt
from pathlib import Path
import subprocess
import unittest
from src.macro import balanced_publication as publication


class RatingBTest(unittest.TestCase):
    def test_node_research_regressions(self):
        root = Path(__file__).resolve().parents[1]
        r = subprocess.run(['node', '--test', 'tests/balanced-rating-b.test.cjs', 'tests/balanced-rating-b-continuous.test.cjs'], cwd=root, capture_output=True, text=True, timeout=90)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_existing_gate_rejects_research_dto(self):
        with self.assertRaisesRegex(Exception, 'balanced_public_contract_invalid'):
            publication.validate_public({'private_only': True, 'model_version': 'balanced-rating-b-v3.0-research.1', 'publication_approved': False}, Path(__file__).resolve().parents[1], dt.datetime.now(dt.timezone.utc))
