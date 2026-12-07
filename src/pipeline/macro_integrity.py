"""Pages byte-consistency pin, emitted only inside the existing validated assembly.

This is not an approval issuer/signature. Trust remains the verified Pages build
and HTTPS origin; compromising both HTML and data is outside this checksum check.
"""
from pathlib import Path
from .layout import hashes
from .validation import ValidationError

BALANCED_MARKER='<meta name="balanced-feed-sha256" content="" data-contract="balanced-feed-bytes-v1" />'

MARKER = '<meta name="macro-snapshot-sha256" content="" data-contract="macro-bytes-sha256-v1" />'


def stamp(candidate):
    root = Path(candidate)
    page = root/'index.html'
    text = page.read_text(encoding='utf-8')
    if text.count(MARKER) != 1:
        raise ValidationError('macro_integrity_marker_invalid')
    sha = hashes(root, ['data/macro.json'])['data/macro.json']
    text=text.replace(MARKER, MARKER.replace('content=""', f'content="{sha}"'))
    feed=root/'data/balanced_weather_feed.json'
    if feed.exists():
        if text.count(BALANCED_MARKER)!=1:raise ValidationError('balanced_integrity_marker_invalid')
        digest=hashes(root,['data/balanced_weather_feed.json'])['data/balanced_weather_feed.json']
        text=text.replace(BALANCED_MARKER,BALANCED_MARKER.replace('content=""',f'content="{digest}"'))
    page.write_text(text, encoding='utf-8')
    return sha
