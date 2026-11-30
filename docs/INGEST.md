# Pushing data into aui (hub → aui)

Machines that the aui server cannot reach push their data to it. aui stores each item and pages read it with `ingest("<kind>")`.

## Endpoint

```
POST {AUI_URL}/api/ingest/{kind}
Content-Type: application/json
Authorization: Bearer {token}        # only if the server runs with --token / AUI_TOKEN
```

- `kind`: letters, digits, `.`, `_` or `-` (for example `machines`, `clusters`, `costs`, `agent-questions`).
- Body: `{ "source": "<who pushed>", "items": [ { "id": "<stable id>", ... }, ... ] }`. A single object `{ "id": ..., ... }` also works.
- Each item replaces the previous item with the same `id`: aui stores it at `$AUI_HOME/ingest/{kind}/{id}.json` and adds `received_at` (ISO time).
- Response: `{ "ok": true, "kind": "machines", "stored": 6 }`, or HTTP 400 with `{ "ok": false, "error": "..." }`.
- `GET /api/ingest/{kind}` returns everything stored for that kind (for debugging).

Pages read the data like this:

```tsx
import { ingest } from "aui";
const machines = ingest<Machine>("machines");   // .value = { [id]: item & { received_at } }, re-read on change
```

## kind = machines

One item per computer. Fields the machine page understands (all optional except `id`):

| field | type | meaning |
|---|---|---|
| `id` | string | stable machine id, e.g. `laptop` |
| `name` | string | display name |
| `ok` | bool | `false` if the hub could not reach it (then set `error`) |
| `error` | string | why it was unreachable |
| `os` | string | e.g. `macOS 26.6.2` |
| `collected_at` | ISO time | when the hub measured it |
| `cores` | number | logical CPUs |
| `cpu_busy_percent` | number | 0–100, 1 s sample |
| `load_1m` | number | 1-minute load average |
| `mem_total_gb`, `mem_available_gb` | number | GiB |
| `swap_used_gb` | number | GiB |
| `disk_total_gb`, `disk_free_gb` | number | GiB, root volume |
| `temp_c` | number or null | hottest sensor |
| `working_agents` | number | running `claude` / `codex` processes |

Example:

```json
{ "source": "hub",
  "items": [
    { "id": "laptop", "name": "Laptop", "ok": true, "os": "macOS 26.6.2", "collected_at": "2026-11-29T16:29:16Z",
      "cores": 10, "cpu_busy_percent": 20.1, "load_1m": 2.17, "mem_total_gb": 16, "mem_available_gb": 2.7,
      "swap_used_gb": 16.1, "disk_total_gb": 228.3, "disk_free_gb": 2.1, "temp_c": null, "working_agents": 7 },
    { "id": "gpu-box", "name": "GPU box", "ok": false, "error": "unreachable over ssh", "collected_at": "2026-11-29T16:29:20Z" } ] }
```

## Other kinds (same envelope)

| kind | one item per | useful fields |
|---|---|---|
| `clusters` | cluster | `id`, `name`, `nodes: [{name, ready, cpu_percent, mem_percent, root_disk_percent}]`, `pods_bad`, `collected_at` |
| `costs` | machine × day | `id` (`<machine>-<yyyy-mm-dd>`), `machine`, `day` (Asia/Shanghai date), `usd`, `cache_read_usd`, `cache_write_usd`, `rewrite_usd` (cache rewrites after idle), `by_project: {name: usd}`, `by_model`, `sessions: [{id, title, project, usd, turns}]` |
| `agent-questions` | open question | `id`, `project`, `agent`, `session`, `asked_at`, `question`, `options`, `recommended`, `cost_of_waiting` |

## Collector on the hub

`hub/probe.sh` prints one JSON object for the machine it runs on (Linux or macOS, only `sh` and standard tools).
`hub/collect-machines.sh` runs it on every host over ssh and pushes the result:

```sh
cp hub/hosts.example.txt hub/hosts.txt              # id, ssh target ("local" = the hub), display name
AUI_URL=http://<aui-host>:7790 AUI_TOKEN=... hub/collect-machines.sh hub/hosts.txt
# every minute:  * * * * *  AUI_URL=... /path/to/hub/collect-machines.sh /path/to/hub/hosts.txt >/dev/null 2>&1
```

Verified: `probe.sh` on Debian 13 and macOS 26 (over ssh) prints the fields above.
