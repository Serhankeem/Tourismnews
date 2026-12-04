"""Isolated, default-disabled KCTI production source. No Macro/model/public writes.

The selector, paired provisional slots and Decimal transcription reuse Sprint 02.
Downloading a public response does not establish definition/rights approval.
"""
import copy
import datetime as dt
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import ssl
import tempfile
import urllib.error
import urllib.request
from decimal import Decimal

from .macro.model import decimal_value

DATA_URL = 'https://data.kcti.re.kr/api/data?filename=%EC%83%9D%EC%82%B02'
INFO_URL = 'https://data.kcti.re.kr/api/data?filename=info'
TITLE = '문화체육관광 서비스업생산지수'
VALUE = '서비스업 생산지수 (2020=100)'
PROVISIONAL = '잠정치-' + VALUE
INDICATOR = 'research_kcti_tourism_travel_production_2020'
LIMIT = 4 * 1024 * 1024
MIN_INTERVAL = dt.timedelta(days=1)
DEFAULT_POLICY = {'enabled': False, 'collection_approved': False,
                  'definition_review': None, 'rights_review': None,
                  'review_valid_through': None, 'collection_mode': 'manual'}


class Hold(ValueError):
    """Messages are fixed codes, never an upstream URL/body/exception."""


def need(condition, code):
    if not condition:
        raise Hold(code)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def encoded(doc):
    return (json.dumps(doc, ensure_ascii=False, sort_keys=True, separators=(',', ':')) + '\n').encode()


def timestamp(value):
    try:
        need(isinstance(value, str) and re.search(r'(Z|[+-]\d\d:\d\d)$', value), 'timestamp_invalid')
        result = dt.datetime.fromisoformat(value.replace('Z', '+00:00'))
        need(result.tzinfo is not None, 'timestamp_invalid')
        return result
    except (ValueError, TypeError):
        raise Hold('timestamp_invalid') from None


def decode(raw):
    def unique(pairs):
        result = {}
        for key, value in pairs:
            need(key not in result, 'duplicate_json_key')
            result[key] = value
        return result
    try:
        need(isinstance(raw, bytes) and 0 < len(raw) <= LIMIT, 'response_size_invalid')
        return json.loads(raw.decode('utf-8'), parse_float=Decimal,
                          parse_constant=lambda _: (_ for _ in ()).throw(Hold('number_invalid')),
                          object_pairs_hook=unique)
    except (UnicodeError, json.JSONDecodeError):
        raise Hold('json_invalid') from None


def definition(info_raw):
    info = decode(info_raw)
    need(isinstance(info, dict) and info.get('success') is True and isinstance(info.get('data'), list), 'metadata_invalid')
    rows = [r for r in info['data'] if isinstance(r, dict) and r.get('지표명') == TITLE]
    need(len(rows) == 1, 'metadata_identity_invalid')
    row = rows[0]
    keys = ('지표명', '시계열주기', '생산주기', '지표요약설명', '지표전체설명', '원천데이터')
    need(all(isinstance(row.get(k), str) and row[k] for k in keys), 'metadata_invalid')
    need(row['시계열주기'] == row['생산주기'] == '월', 'frequency_changed')
    years = set(re.findall(r'(20\d{2})\s*=\s*100', row['지표전체설명']))
    need(years == {'2020'} and '관광여행' in row['지표전체설명'], 'definition_or_base_year_changed')
    return {k: row[k] for k in keys}


def parse(raw, info_raw, retrieved_at):
    """Transcribe one current response; never splice PDFs or invent release dates."""
    observed_at = timestamp(retrieved_at)
    identity = definition(info_raw)
    doc = decode(raw)
    need(isinstance(doc, dict) and doc.get('success') is True and isinstance(doc.get('data'), list), 'response_contract_invalid')
    records = {}
    for row in doc['data']:
        need(isinstance(row, dict), 'response_contract_invalid')
        if row.get('기준') != '업종별' or row.get('항목') != '관광/여행':
            continue
        date = row.get('일자')
        need(isinstance(date, str) and re.fullmatch(r'20\d{2}-\d{2}-01', date), 'period_invalid')
        try:
            period_date = dt.date.fromisoformat(date)
        except ValueError:
            raise Hold('period_invalid') from None
        period = date[:7]
        need(period < observed_at.strftime('%Y-%m'), 'future_or_incomplete_month')
        need(period not in records, 'duplicate_month')
        need(VALUE in row and PROVISIONAL in row, 'unit_or_schema_changed')
        values = [row[VALUE], row[PROVISIONAL]]
        need(all(type(v) in (int, Decimal) and Decimal(v).is_finite() and v >= 0 for v in values), 'number_invalid')
        need(bool(values[0]) != bool(values[1]), 'ambiguous_value_slots')
        number = values[1] if values[1] else values[0]
        try:
            value = decimal_value(format(Decimal(number), 'f'))
        except ValueError:
            raise Hold('number_invalid') from None
        records[period] = {'period': period, 'value': value, 'unit': '2020=100',
                           'frequency': 'M', 'finality': 'provisional' if values[1] else 'not_stated',
                           'source_value_field': PROVISIONAL if values[1] else VALUE}
    need(len(records) >= 12, 'insufficient_months')
    periods = sorted(records)
    ordinals = [int(p[:4]) * 12 + int(p[5:]) for p in periods]
    need(all(b - a == 1 for a, b in zip(ordinals, ordinals[1:])), 'missing_month')
    return {'indicator_id': INDICATOR, 'identity': identity,
            'identity_sha256': sha(encoded(identity)), 'source_url': DATA_URL,
            'metadata_url': INFO_URL, 'source_sha256': sha(raw), 'metadata_sha256': sha(info_raw),
            'retrieved_at': retrieved_at, 'release_published_at': None,
            'publication_approved': False,
            'unconfirmed_metadata': {'component_codes': None, 'weights': None,
                'seasonal_adjustment': None, 'pdf_difference_causes': 'unresolved_6_pairs_5_months'},
            'records': [records[p] for p in periods]}


def private_root(root):
    root = Path(root).absolute()
    need(root == root.resolve(), 'output_symlink_forbidden')
    # Empty sandbox .git mount points are not repositories. A worktree pointer
    # file, real .git/HEAD, or bare repository still blocks private output.
    need(not any((p / '.git').is_file() or (p / '.git' / 'HEAD').is_file()
                 or ((p / 'HEAD').is_file() and (p / 'objects').is_dir())
                 for p in (root, *root.parents)), 'output_inside_repository')
    need(not {'site', 'data', 'data/live'} & set(root.parts), 'output_public_path_forbidden')
    return root


def immutable(path, raw):
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    if path.exists():
        need(not path.is_symlink() and path.read_bytes() == raw, 'stored_file_mismatch')
        return
    with path.open('xb') as f:
        os.chmod(path, 0o600)
        f.write(raw)
        f.flush()
        os.fsync(f.fileno())


def atomic(path, raw):
    fd, name = tempfile.mkstemp(dir=path.parent, prefix='.pending-')
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(raw)
            f.flush()
            os.fsync(f.fileno())
        os.replace(name, path)
    finally:
        if os.path.exists(name):
            os.unlink(name)


def load(root):
    """Content-addressed immutable states; refuse damage instead of resetting."""
    root = private_root(root)
    head = root / 'CURRENT.json'
    if not head.exists():
        need(not (root / 'states').exists() and not (root / 'snapshots').exists(), 'head_missing_with_history')
        return None
    try:
        h = json.loads(head.read_bytes())
        need(set(h) == {'sha256'} and re.fullmatch('[a-f0-9]{64}', h['sha256']), 'state_corrupt')
        raw = (root / 'states' / (h['sha256'] + '.json')).read_bytes()
        need(sha(raw) == h['sha256'], 'state_corrupt')
        state = json.loads(raw)
        need(state['schema_version'] == 1 and state['indicator_id'] == INDICATOR
             and state['publication_approved'] is False, 'state_corrupt')
        replay = None
        for version in state['vintages']:
            folder = root / 'snapshots' / version['id']
            need(re.fullmatch('[a-f0-9]{64}', version['id']), 'state_corrupt')
            need(sha((folder / 'source.json').read_bytes()) == version['source_sha256']
                 and sha((folder / 'definition.json').read_bytes()) == version['metadata_sha256'], 'snapshot_corrupt')
            need((root / 'receipts' / (sha(encoded(version)) + '.json')).read_bytes() == encoded(version), 'snapshot_corrupt')
            snapshot = parse((folder / 'source.json').read_bytes(),
                             (folder / 'definition.json').read_bytes(), version['retrieved_at'])
            replay, _ = merge(replay, snapshot)
        need(replay == state, 'state_lineage_invalid')
        return state
    except Hold:
        raise
    except (OSError, ValueError, KeyError, TypeError):
        raise Hold('state_corrupt') from None


def merge(before, snapshot):
    """Pure merge: keep complete before/after records for numerical/status revisions."""
    state = copy.deepcopy(before) if before else {'schema_version': 1, 'indicator_id': INDICATOR,
        'identity_sha256': snapshot['identity_sha256'], 'publication_approved': False,
        'observations': {}, 'revisions': [], 'vintages': []}
    need(state['identity_sha256'] == snapshot['identity_sha256'], 'definition_changed')
    rows = {r['period']: r for r in snapshot['records']}
    old = state['observations']
    need(not old or (min(old) == min(rows) and old.keys() <= rows.keys()), 'history_range_changed')
    if state['vintages']:
        need(timestamp(snapshot['retrieved_at']) >= timestamp(state['vintages'][-1]['retrieved_at']), 'retrieval_time_reversed')
    vid = sha((snapshot['source_sha256'] + snapshot['metadata_sha256']).encode())
    if state['vintages'] and state['vintages'][-1]['id'] == vid:
        return state, {'status': 'unchanged', 'new': 0, 'revised': 0}
    revised, added = 0, 0
    for period, row in rows.items():
        prior = old.get(period)
        record = dict(row, first_collected_at=prior['first_collected_at'] if prior else snapshot['retrieved_at'],
                      last_collected_at=snapshot['retrieved_at'], source_vintage=vid,
                      release_published_at=None)
        if prior and any(prior[k] != record[k] for k in ('value', 'finality', 'unit', 'source_value_field')):
            state['revisions'].append({'period': period, 'before': copy.deepcopy(prior),
                                      'after': copy.deepcopy(record), 'detected_at': snapshot['retrieved_at']})
            revised += 1
        added += not bool(prior)
        old[period] = record
    state['vintages'].append({'id': vid, 'source_sha256': snapshot['source_sha256'],
        'metadata_sha256': snapshot['metadata_sha256'], 'retrieved_at': snapshot['retrieved_at'],
        'first_period': min(rows), 'latest_period': max(rows), 'count': len(rows)})
    return state, {'status': 'staged', 'new': added, 'revised': revised}


def review(policy, at):
    need(policy.get('enabled') is True, 'disabled')
    need(policy.get('collection_approved') is True, 'collection_not_approved')
    need(timestamp(policy.get('review_valid_through')) >= at, 'review_expired')
    # Validate the provided aggregate, not its undisclosed component formula.
    identity = policy.get('definition_review')
    need(isinstance(identity, dict) and identity.get('base_year') == 2020
         and re.fullmatch('[a-f0-9]{64}', identity.get('identity_sha256', '')),
         'definition_review_pending')
    rights = policy.get('rights_review')
    need(isinstance(rights, dict) and rights.get('status') == 'verified'
         and rights.get('confirmation_source') in ('official_document', 'operator_confirmation')
         and isinstance(rights.get('basis'), str) and bool(rights['basis'].strip()),
         'rights_review_pending')
    mode = policy.get('collection_mode', 'manual')
    need(mode in ('manual', 'recurring'), 'collection_mode_invalid')
    scope = rights.get('scope')
    need(isinstance(scope, list) and {'download', 'private_processing'} <= set(scope),
         'rights_review_pending')
    if mode == 'recurring':
        need('recurring_collection' in scope, 'recurring_collection_not_confirmed')



class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def fetch(url):
    need(url in (DATA_URL, INFO_URL), 'url_not_allowed')
    opener = urllib.request.build_opener(NoRedirect(), urllib.request.HTTPSHandler(context=ssl.create_default_context()))
    try:
        request = urllib.request.Request(url, headers={'User-Agent': 'currentourism-kcti-private/0.1', 'Accept': 'application/json'})
        with opener.open(request, timeout=20) as response:
            need(response.status == 200 and response.geturl() == url, 'http_contract_invalid')
            raw = response.read(LIMIT + 1)
            need(len(raw) <= LIMIT, 'response_size_invalid')
            return raw
    except urllib.error.HTTPError as exc:
        raise Hold('http_' + str(exc.code)) from None
    except (urllib.error.URLError, OSError):
        raise Hold('network_unavailable') from None


def collect(root, policy=None, *, transport=fetch, at=None):
    """Explicit invocation only. Check reviews before network; one attempt/day incl. failure."""
    policy = copy.deepcopy(DEFAULT_POLICY if policy is None else policy)
    live_clock = at is None
    at = at or dt.datetime.now(dt.timezone.utc)
    need(at.tzinfo is not None, 'timestamp_invalid')
    review(policy, at)
    root = private_root(root)
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    with (root / '.lock').open('a+b') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise Hold('collection_in_progress') from None
        before = load(root)
        attempt = root / 'last_attempt.json'
        if attempt.exists():
            try:
                previous = timestamp(json.loads(attempt.read_bytes())['at'])
            except (ValueError, KeyError, TypeError):
                raise Hold('attempt_record_corrupt') from None
            need(at - previous >= MIN_INTERVAL, 'not_due')
        atomic(attempt, encoded({'at': at.isoformat()}))
        # No loop, retry, alternate host, cached PDF replacement, or auth credentials.
        raw = transport(DATA_URL)
        info = transport(INFO_URL)
        finished = dt.datetime.now(dt.timezone.utc) if live_clock else at
        review(policy, finished)
        snapshot = parse(raw, info, finished.isoformat())
        need(snapshot['identity_sha256'] == policy['definition_review']['identity_sha256'], 'definition_changed')
        state, result = merge(before, snapshot)
        if result['status'] == 'unchanged':
            return dict(result, publication_approved=False)
        version = state['vintages'][-1]
        folder = root / 'snapshots' / version['id']
        immutable(folder / 'source.json', raw)
        immutable(folder / 'definition.json', info)
        immutable(root / 'receipts' / (sha(encoded(version)) + '.json'), encoded(version))
        content = encoded(state)
        immutable(root / 'states' / (sha(content) + '.json'), content)
        atomic(root / 'CURRENT.json', encoded({'sha256': sha(content)}))
        return dict(result, publication_approved=False)
