"""Explicit data ownership; unknown files and symlinks never enter a snapshot."""
import hashlib
import json
import shutil
import copy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MANIFEST = '.data-manifest.json'
CONTROL = 'control.json'


class DataError(ValueError):
    pass


def read(path):
    try:
        doc=json.loads(Path(path).read_text(encoding='utf-8'))
        if Path(path).name=='discovery.json':
            from ..discovery_storage import decode
            return decode(doc)
        return doc
    except (OSError, ValueError) as exc:
        raise DataError('invalid_or_missing_json:' + Path(path).name) from None


def configuration(root=ROOT):
    cfg = read(Path(root)/'pipeline.json')
    if any(not name.startswith('site/data/') for name in cfg['public_files']+cfg.get('optional_public_files',[])) or any(not name.startswith('collector_state/') for name in cfg['private_files']+cfg.get('optional_private_files',[])):
        raise DataError('data_ownership_prefix_invalid')
    for name in cfg['public_files'] + cfg['private_files'] + cfg.get('optional_public_files',[]) + cfg.get('optional_private_files',[]):
        p = Path(name)
        if p.is_absolute() or '..' in p.parts or p.suffix != '.json' or len(p.parts) != (3 if name.startswith('site/data/') else 2):
            raise DataError('unsafe_data_path')
    names=cfg['public_files']+cfg['private_files']+cfg.get('optional_public_files',[])+cfg.get('optional_private_files',[])
    if len(set(names)) != len(names):
        raise DataError('duplicate_data_path')
    return cfg


def optional(cfg,root):
    from ..macro.weather_release import PUBLIC_FILES
    from ..macro.balanced_publication import PUBLIC_FILE,HISTORY_FILE
    allowed=cfg.get('optional_public_files',[])
    private=cfg.get('optional_private_files',[])
    if tuple(allowed) not in ((),PUBLIC_FILES,(*PUBLIC_FILES,PUBLIC_FILE)) or tuple(private) not in ((),(HISTORY_FILE,)):raise DataError('optional_public_allowlist_invalid')
    if (PUBLIC_FILE in allowed)!=(HISTORY_FILE in private):raise DataError('balanced_feed_pair_incomplete')
    result=copy.deepcopy(cfg)
    groups=[(PUBLIC_FILES,'monthly_pair_incomplete')]
    if PUBLIC_FILE in allowed:groups.append(((PUBLIC_FILE,HISTORY_FILE),'balanced_feed_pair_incomplete'))
    for names,error in groups:
        present=[(Path(root)/n).exists() for n in names]
        if any(present) and not all(present):raise DataError(error)
        if all(present):
            for n in names:
                bucket='public_files' if n.startswith('site/') else 'private_files'
                if n not in result[bucket]:result[bucket].append(n)
    return result


def files(cfg):
    return cfg['public_files'] + cfg['private_files']


def hashes(root, names):
    result = {}
    for name in names:
        p = Path(root)/name
        if p.is_symlink() or not p.is_file():
            raise DataError('missing_or_nonregular_data_file:' + name)
        result[name] = hashlib.sha256(p.read_bytes()).hexdigest()
    return result


def copy_data(source, target, cfg):
    for name in files(cfg):
        src, dst = Path(source)/name, Path(target)/name
        if src.is_symlink() or not src.is_file():
            raise DataError('missing_or_nonregular_data_file:' + name)
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dst)


def owner(name):
    leaf = Path(name).name
    if leaf.startswith('market_weather_') or leaf in ('balanced_weather_feed.json','balanced_weather_releases.json'):return 'weather'
    if leaf.startswith('reports_') or leaf == 'reports.json':
        return 'reports'
    if leaf.startswith('macro_') or leaf == 'macro.json':
        return 'macro'
    return 'news'
