# @deepseek-ai/dsh-cvr-proxy

Isolated DSH-CVR egress proxy gateway and external MetaCubeX/Mihomo sidecar manager.

## Architecture

Every DSH-CVR outbound request (LLM clients, MCP servers, `web_fetch`, spawned subprocesses, and Desktop Electron/browser views) routes through a single loopback-only gateway:

`AI / Subprocess / Browser -> DSH-CVR Gateway (127.0.0.1:17889) -> [Policy & Fail-Closed Gate] -> Isolated MetaCubeX Sidecar (dsh-cvr-mihomo, 127.0.0.1:17890) -> Destination`

### Key guarantees

- **Process name isolation**: External kernel binaries are staged under `dsh-cvr-mihomo` (or a custom non-colliding `processName`) inside `~/.dsh/cvr-proxy/runtime/`, avoiding conflicts with standalone Clash Verge Rev (`clash-verge` / `verge-mihomo`).
- **App-only traffic scoping**: Generated configs unconditionally lock `bind-address: 127.0.0.1`, `allow-lan: false`, `tun.enable: false`, `dns.enable: false`, and a loopback-only `external-controller` protected by a per-launch CSPRNG bearer secret. System proxy settings are never modified.
- **External sidecar packaging**: The binary is never bundled inside Electron's app archive; lookup checks `kernelPath`, `DSH_CVR_KERNEL_PATH`, `~/.dsh/cvr-proxy/kernel/`, `<app>/../cvr-kernel/`, and development repo folders.
- **Unified subprocess coverage**: When `enforceSubprocessProxy` is enabled, `dsh-http-proxy` installs a `source: 'managed'` policy so `fetch`, `undici`, and `ctx.subprocess` children receive enforced `HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY`, `NO_PROXY`, and `NODE_USE_ENV_PROXY=1`.
- **Fail-closed safety**: When `failClosed` is enabled and the configured upstream proxy is unavailable, outbound requests fail with `502` instead of leaking directly.

## Configuration

| Field | Default | Description |
| --- | --- | --- |
| `mode` | `'off'` | `'off'`, `'gateway-direct'`, `'cvr-sidecar'`, or `'external-proxy'` |
| `gatewayPort` | `17889` | Loopback port for the DSH-CVR egress gateway |
| `cvrMixedPort` | `17890` | Loopback mixed port for the isolated sidecar |
| `cvrControllerPort` | `19097` | Loopback External Controller port for the isolated sidecar |
| `externalProxyUrl` | `'http://127.0.0.1:7897'` | Upstream HTTP proxy when `mode` is `'external-proxy'` |
| `kernelPath` | `''` | Optional explicit path to an external MetaCubeX/Mihomo binary |
| `profilePath` | `''` | Optional YAML profile providing `proxies`, `proxy-groups`, and `rules` |
| `failClosed` | `true` | Block traffic when upstream is unreachable |
| `enforceSubprocessProxy` | `true` | Enforce gateway proxy env vars on all managed subprocesses |
| `allowedHosts` | `[]` | Optional destination host allowlist |
| `blockedHosts` | `[]` | Optional destination host denylist |
| `requestTagHeader` | `'X-DSH-CVR-Route'` | Header stamped on plain HTTP gateway requests |
| `processName` | `'dsh-cvr-mihomo'` | Staged binary basename |

## Known Limitations and Deferred Work

- The repository currently does not contain a `cvr-llm` directory; once added, it can plug into `ctx.cvrProxy` directly.
- Programs spawned completely outside `ctx.subprocess` or Chromium/Electron (for example, arbitrary GUI apps launched by the user) are intentionally outside DSH-CVR's proxy scope.
- Existing git history in `c0f0cae8` still contains `clash-verge-内核- MAC OS/`; `.gitignore` now ignores both casings so future commits exclude it.
