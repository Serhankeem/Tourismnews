# Balanced Market Weather: private input integration

This is a private, explicitly invoked reader of existing validated inputs. It does
not collect new statistics, change the operating Model Signal v1.1, publish data,
modify Macro/TOURGO policy, or add an Actions workflow.

## Components

- `src/balanced_weather/balanced-weather.js`, `calibration.js`, `observatory.js`:
  byte-preserved v2.0 Rating, recommended v2.1 Weather/freshness, and existing
  observation selectors. No changed smoothing, weights or stateful Weather filter.
- `input.cjs` / `bridge.py`: pinned local input readers. The bridge reuses
  `macro.engine.public_view`, existing TOURGO collection/terms/range checks, and
  `kcti_production.parse`. It never calls a collector, HTTP transport or API.
- `stage.cjs`: read three Macro artifacts from **one local Git commit** after the
  existing approved upstream collector has committed them. No fetch or checkout.
- `store.cjs`: immutable raw input evidence and run manifests in a private
  directory outside any repository/site/data path. Observations are not merged
  into a second statistical ledger; the normalized view is rebuilt in memory.
- `runtime.cjs`: acquisition eligibility around the unchanged evaluation engine.
- `tools/balanced_private_preview/`: original private Observatory UI, now consuming
  `/private/input`. HTML contains code/styles but **no observation dataset**.

No outputs, raw inputs, operational plans, private originals or research results
belong in this repository. Tests generate synthetic inputs outside the checkout.

## Source modes

| Source | Current private connection | Recurring collection |
|---|---|---|
| KTO inbound/outbound | Existing verified Macro + source health + original ledger | Existing approved upstream pipeline only |
| TOURGO general travel receipts/payments | Same Macro projection, manual official Excel provenance | Manual; approved period remains 2021-01 through 2026-09 |
| Domestic trips/spending | Preserved, validated research snapshot | Disabled; no interpolation or provisional-to-final upgrade |
| KCTI tourism/travel production | Existing official JSON + metadata through the existing parser | Disabled pending source-specific recurring permission |
| Lodging/air-transport establishment workers | Preserved research snapshot | Disabled |
| Domestic departures/passengers | Preserved research snapshot | Disabled |
| Tourism-site average attendance | Preserved auxiliary snapshot | Disabled |

A successful **read** is not a successful new collection. Source status carries
`collection.mode`, `collection.status`, upstream last-success time where known,
`input_state`, `read_state`, latest month per ID, and separate use/publication
fields. TOURGO `manual_update_pending` is valid reuse of previously approved
observations, not a failed HTTP request or an automatic collection success.

The source-specific operator confirmations already supporting private processing
are reused. They do not authorize recurring access or public redistribution.
The private plan cannot turn on automatic collection. It is trusted local input
configuration, not a rights approval issuer or a publication mechanism.

## Input contract

`input-contract.schema.json` describes the materialized read interface:

- `data.indicators`: ID, definition, native unit, source ID, latest actual month,
  input state, freshness, private/public usage, and original monthly rows;
- each row: exact decimal string, period, official URL/file hash, collected time,
  original publication time (nullable), provisional/final and correction status;
- `sources`: acquisition mode and success/failure, retained-input state, previous
  actual collection time, current read result, latest month and use conditions;
- `input_manifest_sha256`: immutable evidence/run reference, not authentication.

Macro public observations must match the **existing permission-filtered ledger
projection**, including latest values/comparisons. Existing official-file checks,
source/definition/unit and fixed TOURGO scope apply. A TOURGO original-file hash
omitted from the public view is recovered from its existing private ledger; this
is not a new independent file reparse. Current official article URL parameters
are retained rather than overwritten with an older research URL variant.

Source byte hashes and local Git commit provenance detect inconsistency. They
are **not** an independent assertion of authenticity/rights; trust remains the
existing verified pipeline and the operator-controlled private input references.

## Explicit private run

Create a private plan outside Git using existing validated source references.
The plan specifies metadata-only `template` (series definitions plus existing
annual context), source ID memberships, pinned local files, permitted private
use, and disabled automatic/publication settings. It contains no new approval.
The actual research plan remains outside the repository.

After the ordinary collector has updated its data checkout/ref:

```sh
node src/balanced_weather/stage.cjs /path/to/checkout DATA_COMMIT_OR_LOCAL_REF \
  /private/base-plan.json /private/staged-input
node src/balanced_weather/cli.cjs --plan /private/staged-input/plan.json \
  --private-root /private/weather-runtime
node tools/balanced_private_preview/server.cjs /private/weather-runtime 8765
```

The CLI derives the current Asia/Seoul analysis month from its run clock. An
optional `--analysis-month YYYY-MM` must match that clock. Pure integration tests
pass an explicit clock and mark the manifest `synthetic=true`. New month/source
snapshots require new verified references; an unmodified fixed file is never
presented as a newly downloaded month. No scheduler or operator Actions run is
added by this PR.

Open the viewer locally at `http://127.0.0.1:8765/`. It binds only loopback,
rejects foreign Host, arbitrary paths and non-GET requests, disables framing,
uses no-store responses, and does not enable CORS. This is not an authenticated
public preview service. Do not expose it through an uncontrolled public URL.

## Update and failure semantics

- Full snapshots only: no lost existing month, changed definition/unit, duplicates,
  gaps, future/incomplete month or unapproved TOURGO period is accepted.
- Added months and value/status revisions are recorded with before/after values,
  raw evidence and a previous-manifest link. No observed value is overwritten in
  the original source; no source collection timestamp becomes a publication date.
- Repeated reads introduce no duplicate observations. Unchanged raw bytes share
  one content-addressed object; run manifests retain read/attempt history.
- A rejected source keeps its previous validated evidence. The attempt is recorded
  as `failed_retained`, never collection success. Affected market current Weather
  and strength are withheld; the retained diagnostic is explicitly non-current.
- An industrial cross-source failure is marked unavailable for that cross-check;
  it never becomes a scored market axis.
- Missing current/common-month input never triggers backward fallback or carrying
  a previous month's observation into the missing month.
- Current Weather is null beyond three months; historical results remain traceable.
  Common-month comparison remains separate from each market's actual latest pair.
- The separate LAST_ATTEMPT diagnostic marks incomplete/global failed updates. Readers withhold current Weather while retaining the prior evidence. The loopback reader also applies the current KST month even if no new collection has run.
- Lock conflict, damaged history, symlinks or a write-boundary error stop the run;
  the previous CURRENT pointer remains usable. No automatic stale-lock removal or
  history reset is performed. Inspect the fixed safe code before retrying.
- Source-read failures have exit code 2; run/storage failures have exit code 1.
  Secret-bearing error bodies or arbitrary exception messages are not printed.

## Verification and operation boundary

```sh
node --test tests/balanced-private-pipeline.test.cjs
python -m unittest discover -s tests
```

Private actual-data replay and browser results are retained outside Git. The
replay compares all calculation/decision fields exactly; new acquisition metadata
and updated source trace fields are documented separately. Browser checks verify
local dynamic input, old UI interactions, latest/common parity, mobile/desktop,
accessibility, and absence of embedded observation data.

Before operational connection: choose the existing upstream checkout/ref, retain
its validated commit and health artifacts, keep source-specific recurring access
disabled until approved, and verify the run clock. This PR does not need a new DB,
external API, Secret, approval infrastructure, or collection workflow.

Homepage integration is a separate approval: it would require an approved minimum
public data contract/reader and an existing Publication Gate path. Never put this
private endpoint, research manifests or source originals in Pages. Rollback of
this private reader is simply stopping its loopback process and selecting a prior
immutable manifest **for audit**; do not relabel an old result as a current run.
