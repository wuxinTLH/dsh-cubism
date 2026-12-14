# Cubism studio bridge for DSH

Eight DSH tools connect to the separately running [l2d_agent studio](https://github.com/wuxinTLH/l2d_agent) for layered PSD export and supported Live2D Cubism Editor operations. Two Windows-only QA fixture recipes are optional and disabled by default. The bundle does not include the studio, Cubism Editor, or sample assets.

## Distribution and requirements

- Install the public `.tgz` from the [project's GitHub Releases](https://github.com/wuxinTLH/l2d_agent/releases) through DSH Plugin Manager once the artifact is available. This bundle is not published to npm; `private: true` prevents accidental npm publication. The artifact needs no build step and works independently of the source checkout for the eight studio tools.
- Requires DSH `^0.3.0-rc.1` and Node.js `>=24.9.0`. The registration probe was run with DSH and `@deepseek-ai/dsh-tools` `0.3.0-rc.1` and the installed Schemastery `3.20.x` line.
- Start the studio separately using its [startup instructions](https://github.com/wuxinTLH/l2d_agent#readme). The bundle does not configure or start it. Cubism Editor remains separate, and its external API must be enabled and approved for bridge commands.

## Configuration

```yaml
# Configuration for the cubism plugin row:
studioUrl: http://127.0.0.1:17823
timeoutMs: 30000
# Optional: set to the absolute path of your trusted l2d_agent checkout.
# rigWorkspace: '<absolute path to the checkout>'
```

Studio origin is deployment configuration, not an agent tool argument. Only HTTP loopback origins with an explicit non-default port are accepted; paths, credentials, query and fragment are rejected. IPv4 loopback, IPv6 `::1` and `localhost` work. Redirects are refused, JSON responses capped at 1 MiB and caller cancellation is forwarded. Requests have no automatic retry: a timeout/failure may occur after a mutation takes effect. Error response bodies are deliberately not echoed. Requests carry no credentials, and there are no tools to read/write studio config, read registration tokens, or invoke paid generation endpoints. Loopback HTTP is not a substitute for trusted local-machine access control.

Configuring a Cubism executable remains a studio UI/server responsibility. Reload the plugin to apply configuration changes.

**Desktop opt-in:** To register both fixture tools, set `rigWorkspace` in trusted plugin configuration to a local, absolute path to the root of your `l2d_agent` source checkout. The bundle validates `go.mod` (module `local/l2dagent`), `cmd/studio/main.go`, and `scripts/make-face-fixture.go` and rejects redirected paths. An invalid explicit value prevents activation; correct it or remove it to use the default eight tools. This option is not an agent argument. Use only a checkout you control. The desktop recipes themselves require Windows, Cubism FREE 5.3.05, and the calibrated fixture window/layout.

## Tools and exact studio routes

| Tool | Request | What success means |
| --- | --- | --- |
| `cubism_health` | GET `/api/health` | Studio reachable, not Editor ready |
| `cubism_discover` | POST `/api/l2d/cubism/discover` `{}` | Candidate discovery only, no selection/config change |
| `cubism_launch` | POST `/api/l2d/cubism/launch` `{}` | Launch requested; license/readiness/model unverified |
| `cubism_connect` | POST `/api/l2d/cubism/connect` `{endpoint?}` | Inspect returned `connected` and `approved`; approve access in Cubism |
| `cubism_command` | POST `/api/l2d/cubism/command` `{method,data}` | Official supported command result, not inferred task completion |
| `cubism_disconnect` | POST `/api/l2d/cubism/disconnect` `{}` | Bridge closed, Editor not quit |
| `cubism_export_psd` | POST `/api/oc/export-psd` `{width,height,layers}` | Local layered PSD exported, no model/mesh/rig created |
| `cubism_open_psd` | POST `/api/l2d/cubism/open-psd` `{exportId}` | Document launcher invoked; import/model creation unverified |

Enable Cubism Editor's external API and approve plugin access in its UI. Default endpoint `ws://127.0.0.1:22033`; optional overrides must be loopback `ws` with explicit port and no credentials/query/fragment. The studio alone owns the Cubism registration token. HTTP 200 does not imply connected or approved. Suggested flow: health → discover → configure executable in studio if needed → launch → enable external API/approve → connect → GetDocuments/GetCurrentModelUID → model-specific reads/writes.

### Official command subset

`data` uses **PascalCase**, not camelCase. Omitted `data` becomes `{}`.

- `GetDocuments`, `GetCurrentModelUID`: empty data only.
- `GetParameters`: `ModelUID` or `DocumentUID`.
- `GetParameterValues`: `ModelUID`, optional `Ids` array (at most 1024).
- `SetParameterValues`: `ModelUID`, `Parameters: [{Id,Value}]` (1..1024 unique IDs, finite values within ±1000000).
- `ClearParameterValues`: `ModelUID`.

Example tool arguments:

```json
{"method":"SetParameterValues","data":{"ModelUID":"<UID returned by Cubism>","Parameters":[{"Id":"ParamAngleX","Value":10}]}}
```

The official bridge does not expose arbitrary WebSocket envelopes, registration, eval, mesh editing, deformer/rig creation, model saving or `.moc3` export. Parameter changes are not a rigging API and persistence is not promised. Unknown method-specific fields fail closed locally and the server independently enforces its allowlist.

### PSD workflow

Use existing studio asset IDs (24 lowercase hex characters). Canvas is 1..8192 per axis, at most 40 megapixels; 1..64 layers; signed offsets within ±8192. Each layer accepts `assetId`, optional `name`, `group`, `x`, `y`, `width`, `height`. Both resize dimensions zero/omitted preserve source size, otherwise both must be positive within the same size limits. The server additionally enforces source validity, combined 80-megapixel layer budget and output byte budget.

First layer is topmost. Adjacent equal groups form PSD folders; they do not set Cubism numeric draw-order properties. Export uses local assets and no paid provider call. Export response includes `id` and relative download `url`; resolve that URL against the configured studio origin. `cubism_open_psd` accepts only that export ID, not arbitrary file paths. Confirm Model Settings in Cubism. If no dialog appears, download the PSD and use **File > Open**. Import and model creation remain unverified.

### Windows fixture eye rig

`cubism_build_eye_rig` takes `{}` and runs only on an explicit user request. Unlike `cubism_command`, it uses the local Cubism FREE desktop, not the official External API. Start the Editor and make the imported test PSD `8b2b9c88e31a0519f6fe2cf3` active first; arbitrary documents, scripts and paths are not supported. Leave the desktop untouched while it runs.

The tool runs only the bundled `build-eye-rig.ps1`, passing the verified `rigWorkspace` and fixed output `.local/qa/one-click-rig` under it. It allows 90 seconds, forwards cancellation, uses an exclusive workspace lock, and doesn't retry. Successful output is `{status:"saved",modelPath,screenshots}` after confirming the reported model and screenshot files are nonempty and inside the output directory. A failure or cancellation may leave edits in the Editor: inspect it before retrying. A host crash can leave a lock; only remove it after verifying that no recipe process is running.

### Windows deterministic face fixture rig

`cubism_build_face_rig` also takes `{}` and requires an explicit user request. It is only for the deterministic layered face test fixture imported and active in Cubism FREE, **not arbitrary character rigging**. It invokes only the bundled `build-face-rig.ps1`, passing the verified workspace and fixed output `.local/qa/face-rig` under it. Generate the isolated PSD with `go run scripts/make-face-fixture.go` from the workspace root and import `face-fixture.psd` as a new model. The recipe provides independent anatomical `ParamEyeLOpen`/`ParamEyeROpen` keyforms through upper eyelid translation, plus `ParamMouthOpenY` through a separate upper-mouth skin cover. Iris, sclera, cavity and tongue are independently drawn and remain unscaled. The tongue has its own mesh translation linked to `ParamMouthOpenY` (recedes on closure); there is no independent tongue-out/curl parameter. This is an occlusion/translation sample, not production-quality curved eyelid or lip deformation. Do not touch the desktop while either recipe runs.

Both tools share `.local/qa/.cubism-rig.lock` within the configured workspace, so its eye and face recipes cannot control the desktop simultaneously. The face tool inherits the same 90-second timeout, cancellation, no-retry policy, output containment/nonempty-file checks and sanitized failure handling. These checks validate saved files, not visual rig correctness. Tests inject subprocess stubs and never mutate the desktop.

## Validation commands (no dependency/profile installation)

From this package directory:

```bash
npm test
npm run check:sdk -- '<installed DSH package directory>'
```

The first command uses Node built-ins and covers relocated registration, fixture guards, mock requests and ephemeral real loopback HTTP. The second loads a temporary relocated copy and resolves the two peers from the specified DSH installation, confirming eight default tools and ten with a trusted workspace. It does not install packages, activate a profile, or call Cubism Editor. The test-only module resolution hook is not a runtime fallback.

To inspect a distributable file list without installing or enabling anything:

```bash
npm pack --dry-run
```

Run `npm pack` without `--dry-run` to produce the `.tgz` for a GitHub Release; it does not publish anything.
