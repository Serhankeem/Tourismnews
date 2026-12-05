"""Read-only reuse of existing Macro permission projection and KCTI parser. No fetch."""
import datetime as dt
import json
import sys
from pathlib import Path
from ..macro.engine import public_view, KST
from ..macro import tourgo
from ..kcti_production import parse, load


def main():
    try:
        request = json.load(sys.stdin)
        if request['kind'] == 'macro':
            at = dt.datetime.fromisoformat(request['at'])
            if at.tzinfo is None:
                raise ValueError('timestamp_invalid')
            at = at.astimezone(KST)
            config = json.loads(Path(request['config']).read_bytes())
            ledger = json.loads(Path(request['archive']).read_bytes())
            policy = json.loads(Path(request['policy']).read_bytes())
            source = next(s for s in config['sources'] if s['id'] == tourgo.SOURCE)
            if request.get('require_tourgo') is True and not tourgo.permitted(source, 'collection', at.date()):
                raise ValueError('tourgo_collection_scope_not_current')
            result = public_view(config, ledger, at, policy)
        elif request['kind'] == 'kcti':
            result = parse(Path(request['raw']).read_bytes(), Path(request['info']).read_bytes(), request['retrieved_at'])
        elif request['kind'] == 'kcti_state':
            state = load(Path(request['root']))
            if state is None:
                raise ValueError('snapshot_missing')
            result = state
        else:
            raise ValueError('adapter_unknown')
        print(json.dumps({'ok': True, 'result': result}, ensure_ascii=False))
    except Exception:
        # Fixed safe code only; never an upstream body, credential URL or exception.
        print(json.dumps({'ok': False, 'error': 'existing_adapter_validation_failed'}))
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
