"""Explicit private KCTI inspection/collection; never scheduled or imported by pipeline."""
import argparse
import json
from pathlib import Path
from src import kcti_production as kcti


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=('inspect', 'collect'))
    parser.add_argument('--output', required=True, help='Private directory outside every Git repository')
    parser.add_argument('--policy', help='Operator-reviewed local policy; omitted means disabled')
    parser.add_argument('--raw')
    parser.add_argument('--metadata')
    parser.add_argument('--retrieved-at')
    parser.add_argument('--source-sha256')
    parser.add_argument('--metadata-sha256')
    args = parser.parse_args(argv)
    try:
        root = kcti.private_root(args.output)
        if args.mode == 'inspect':
            kcti.need(all((args.raw, args.metadata, args.retrieved_at, args.source_sha256, args.metadata_sha256)), 'offline_evidence_required')
            raw, info = Path(args.raw).read_bytes(), Path(args.metadata).read_bytes()
            kcti.need(kcti.sha(raw) == args.source_sha256 and kcti.sha(info) == args.metadata_sha256, 'input_hash_mismatch')
            snapshot = kcti.parse(raw, info, args.retrieved_at)
            # A candidate is not CURRENT, an approved collection, or a public export.
            content = kcti.encoded(dict(snapshot, status='candidate_only', eligibility='private_candidate_no_collection_or_publication_approval'))
            kcti.immutable(root / 'candidates' / (kcti.sha(content) + '.json'), content)
            result = {'status': 'candidate_only', 'observations': len(snapshot['records']),
                      'first_period': snapshot['records'][0]['period'],
                      'latest_period': snapshot['records'][-1]['period'],
                      'source_sha256': snapshot['source_sha256'], 'publication_approved': False}
        else:
            policy = json.loads(Path(args.policy).read_bytes()) if args.policy else None
            result = kcti.collect(root, policy)
        print(json.dumps(result, sort_keys=True))
        return 0
    except kcti.Hold as exc:
        # Only internal fixed codes are emitted, never arbitrary exception details.
        import re
        code = str(exc)
        if not re.fullmatch('[a-z][a-z0-9_]{1,70}', code):
            code = 'validation_failed'
        print(json.dumps({'status': 'held', 'code': code, 'publication_approved': False}))
        return 2
    except Exception:
        print(json.dumps({'status': 'failed', 'code': 'private_collection_failed', 'publication_approved': False}))
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
