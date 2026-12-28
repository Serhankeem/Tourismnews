"""Private editorial and chart checks; no actual manuscript, source, approval or key."""
import subprocess
from pathlib import Path
import unittest


class MonthlyEditorialTest(unittest.TestCase):
    def test_editorial_source_boundary_and_chart_display(self):
        root = Path(__file__).resolve().parents[1]
        result = subprocess.run(['node', '--test', 'tests/monthly-editorial.test.cjs'], cwd=root, capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
