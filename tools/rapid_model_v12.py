"""Private trial runner. No scheduler, live ledger writes, publication or fallback score substitution."""
import argparse
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--macro',required=True,type=Path)
    p.add_argument('--expected-sha256',required=True,help='Expected snapshot digest from the chosen input receipt, not an authentication claim')
    p.add_argument('--as-of',required=True)
    p.add_argument('--output',required=True,type=Path)
    p.add_argument('--refresh-kto',action='store_true',help='One opt-in official public refresh; no immediate retry')
    args=p.parse_args();output=args.output.resolve()
    # Refuse every Git checkout and symlinked live/site location, not only this worktree.
    ancestor=next(x for x in output.parents if x.exists())
    inside_git=subprocess.run(['git','-C',str(ancestor),'rev-parse','--show-toplevel'],
        stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0
    if output.exists() or inside_git:
        raise SystemExit('new_external_output_required')
    raw=args.macro.read_bytes()
    if len(raw)>32*1024*1024 or hashlib.sha256(raw).hexdigest()!=args.expected_sha256:
        raise SystemExit('snapshot_hash_mismatch')
    database=json.loads(raw);os.umask(0o077)
    source_check=dict(status='not_attempted',meaning='stored_verified_snapshot_only_not_a_new_download')
    captures=[]
    if args.refresh_kto:
        from src.model_signal.trial_input import refresh_kto
        from src.macro.transport import Loader
        loader=Loader()
        def capture(url):
            body=loader(url);captures.append(body);return body
        database,source_check=refresh_kto(database,json.loads((ROOT/'macro_sources.json').read_text()),capture)
    node="""
const fs=require('fs'),m=require('./src/model_signal/v12.cjs');
const db=JSON.parse(fs.readFileSync(0,'utf8')),options=JSON.parse(process.argv[1]);
const result=m.evaluate(db,options);
const replay=m.walkForward(db,result.reference_period||undefined);
process.stdout.write(JSON.stringify({result,replay,config:m.CONFIG}));
"""
    output.mkdir(parents=True,mode=0o700)
    completed=subprocess.run(['node','-e',node,json.dumps(dict(as_of_period=args.as_of,source_check=source_check))],
        cwd=ROOT,input=json.dumps(database),text=True,capture_output=True)
    if completed.returncode:raise SystemExit('trial_execution_failed')
    report=json.loads(completed.stdout)
    if report['replay']['invariant_failures']:raise SystemExit('future_prefix_invariant_failed')
    report.update(input_base_sha256=args.expected_sha256,
        prepared_input_sha256=hashlib.sha256(json.dumps(database,sort_keys=True,separators=(',',':')).encode()).hexdigest(),
        checked_at=dt.datetime.now(dt.timezone.utc).isoformat(),source_check=source_check,
        integrity_note='Digests bind selected bytes and revisions; not standalone source authentication',
        code_commit=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),
        trial_module_sha256=hashlib.sha256((ROOT/'src/model_signal/v12.cjs').read_bytes()).hexdigest())
    def save(name,value):(output/name).write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n')
    save('trial.json',report);save('input-snapshot.json',database);save('collection-receipt.json',source_check)
    for n,capture in enumerate(captures,1):(output/f'official-response-{n:02d}.body').write_bytes(capture)
    save('manifest.json',{f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in output.iterdir() if f.is_file()})
    r=report['result']
    print(json.dumps(dict(model=r['model_version'],status=r['status'],reason=r.get('reason'),
        reference_period=r['reference_period'],score=r['score_display'],publication_approved=False)))


if __name__=='__main__':main()
