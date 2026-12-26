# GreenLens

GreenLens is a Windows desktop application for comparing the energy use of small buildings. It keeps the models, simulation inputs and results together on your machine. The current preview uses EnergyPlus for thermal simulations and retains earlier Radiance daylight studies.

## A four-zone building with and without shading

In the [recorded study](docs/evidence/v0.8/f2197f3-vd2-outcome.md), the only design change was a 0.60 m overhang on one south-facing window.

| Simulated result | Baseline A | With overhang B |
| --- | ---: | ---: |
| Annual electricity | 16,307.09 kWh | 16,304.93 kWh |
| Peak demand | 5.5161 kW | 5.5117 kW |

The peak fell by about 4.4 W. A report showing the difference in kilowatts to two decimal places displays **0.00 kW**. The record includes the full values so you can check the rounding.

The study used synthetic weather and equipment assumptions. Design B remains unassessed. These small differences don't establish a real-world saving.

The [v0.8 guide](docs/v0.8-usage.md) covers the four-zone example and report viewer. The installed application at `f2197f3` used retained annual simulations at ten-minute intervals and five-minute sensitivity runs. Regenerating the report from the same inputs reproduced all 34 files. The public record documents the results. The installer, issued project and PDFs are separate local files.

## Run the interface tests

From a fresh checkout with **Node.js 24** and **npm**, run these commands in PowerShell. Only the dependency download needs internet access. Both examples run without a desktop installation or EnergyPlus.

```powershell
cd apps/desktop
npm ci --ignore-scripts --no-audit --no-fund
node --test tests/energy-comparison.test.mjs
node --test --test-name-pattern="progressive reference load" tests/reference-view.test.mjs
```

### Keeping comparisons current

The first `node` command runs **five tests** against the Compare panel with synthetic responses from the calculation service. In [one case](apps/desktop/tests/energy-comparison.test.mjs#L105-L117), the proposed cooling system's coefficient of performance changes from 3 to 4. The old result for B still exists, but comparing it with A would show savings for the wrong design.

In **Automatic** mode, GreenLens [matches results to the current inputs and method](crates/greenlens-runner/src/energy.rs#L675-L710). The panel keeps A visible, shows **No current B snapshot matches** and hides the savings. Select an older run explicitly to inspect it, or undo the edit to restore the pair.

### Loading geometry once

The second `node` command runs **one test** on a [model with 16 chunks of 8,192 triangles](apps/desktop/tests/reference-view.test.mjs#L121-L140). The viewer used to index the first chunk 16 times, the second 15 times, and so on. With the display settings held constant, [the updated viewer](https://github.com/AdrianIp0204/GreenLens/pull/1) indexes only the incoming chunk.

| Work during a progressive load | [Before](https://github.com/AdrianIp0204/GreenLens/blob/e59029d0edc54d893d205883d555ace2699d107f/apps/desktop/src/energy/ReferenceOverlay.ts) | [After](apps/desktop/src/energy/ReferenceOverlay.ts) |
| --- | ---: | ---: |
| Index assignments | 136 | 16 |
| Triangles indexed, including repeats | 1,114,112 | 131,072 |

The test counts calls to Three.js `setIndex`. It doesn't measure frame rate or GPU performance.

## Current limits

GreenLens v0.8 adds proposals that change only design B, along with matched analytical drawings and report delivery changes. **Acceptance remains incomplete.** See the [specification](docs/v0.8-spec.md), [acceptance criteria](docs/v0.8-acceptance.md), [delivery notes](docs/v0.8-delivery.md) and [progress](docs/progress.md). The [development protocols](docs/v0.8-report-design-continuation.md) remain source-only.

Earlier results apply to the versions that produced them. See [v0.7 revisions/issues](docs/v0.7-delivery.md), [v0.6 reference/scope intake](docs/v0.6-delivery.md), [v0.5 thermal forms](docs/v0.5-delivery.md), and [v0.4 annual energy/reporting](docs/v0.4-delivery.md). Some native checks remain open. The private architectural case remains undecoded. The synthetic example cannot establish that it works.

The v0.5 real-weather/curve qualification remains stopped. Energy uses a separate thermal model and [method](docs/v0.4-energy-method.md); historical CI does not establish acceptance for new source. Unknown valid models may execute with Unassessed scientific status.

## Historical daylight guides

The historical v0.3 climate-daylight methods remain **failed/unqualified**. Their finite reference investigation is exhausted and closed; energy work neither reopens it nor transfers qualification to it. Historical inspection and replay remain available. See the [retained climate status](docs/v0.3-status.md) and [qualification continuation](docs/v0.3-qualification-continuation.md).

The legacy calculation remains **Static daylight illuminance under a prescribed CIE standard overcast sky.** Its historical inputs, labels, identities and replay tolerance are preserved.

Version 0.2 adds a bounded Rhino-inspired modelling workspace: four persistent views, semantic selection, constrained handles, numeric commands, snapping, layers and Rust-validated undo/redo. Document guards, complete-copy Save As and completed-evidence recovery protect local work. See the [workspace guide](docs/workspace-guide.md), [v0.2 acceptance plan](docs/v0.2-implementation-plan.md) and [progress record](docs/progress.md) for current verification status. Windows packages are unsigned; a separate clean-machine test has not been performed.

**v0.2 acceptance remains open:** explicit selection controls and the installed real A/B workflow passed, but the precise native Shift-add/Ctrl-remove observation is still pending. Passing automated tests are not a substitute for that required observation.

The completed v0.1 [implementation plan](docs/implementation-plan.md), [scientific record](docs/scientific-validation.md) and [native verification](docs/native-verification.md) remain historical evidence. They are not substitutes for fresh v0.2 acceptance.

The daylight workflow models one rectangular room, a rectangular window, an optional horizontal overhang and a detached opaque obstruction. Inputs and completed runs stay in portable local project directories. Normal calculation requires no internet, cloud account, paid service or Python runtime.

The [installation guide](docs/installation.md) retains the daylight launch steps. Historical v0.2 checks are recorded in [scientific and CLI verification](docs/v0.2-scientific-verification.md) and [installed workspace verification](docs/v0.2-native-verification.md). The [v0.1 package hashes](docs/release-artifacts.json) and [v0.1 CI record](docs/ci-evidence.json) describe the historical release only.

The unsigned v0.3 candidate's installed binary and artifact identities are recorded in [native verification](docs/v0.3-native-verification.md); [CI and packaging](docs/v0.3-ci-package-validation.md) records separate outcomes. The historical [v0.2 artifact inventory](docs/v0.2-release-artifacts.json), [candidate 04](docs/v0.2-candidate04-artifacts.json) and [candidate 03](docs/v0.2-candidate03-artifacts.json) remain preserved. Acceptance status remains explicit; a built candidate is not a completed release.

![Installed GreenLens four-view workspace showing explicit Add selection and two selected objects](docs/images/v0.2/selection-workspace-candidate05.jpg)

[Native screenshot context and tested sizes](docs/images/v0.2/README.md).

## Historical v0.5 thermal workbench candidate

The repaired local 0.5.0 candidate is built from application source `94a80e0`. Its [delivery guide](docs/v0.5-delivery.md) identifies the installer, CLI, example project, reports, prerequisites and precise verification limits. The installer is unsigned. Installation/payload checks passed on the existing host; installed interaction and clean-machine acceptance remain unverified.

[Exact-source Windows CI](https://github.com/AdrianIp0204/GreenLens/actions/runs/38501748598) passed build, energy and static compatibility for `94a80e0`. Its [artifact audit](docs/evidence/v0.5/ci-94a80e0-success.json) verifies four annual synthetic cases, frozen sensitivity/comfort criteria, cold reports, real replay and legacy compatibility. This does not close the installed-workflow or real-weather blockers above.

Launch the installed application in PowerShell:

```powershell
& "$env:LOCALAPPDATA/Programs/GreenLens/greenlens-desktop.exe"
```

Choose **Building energy → New**, create adjacent/stacked zones through **Create / edit geometry**, assign inputs and schedules in **Properties**, then import weather. Explicitly copy baseline A to proposed B, edit B and review typed differences. Resolve drafts before running; use **History/Results**, **Sensitivity**, and **Evidence/Reports** to investigate and issue outputs. This is the implemented path; the complete installed no-JSON demonstration remains pending.

The example outputs use actual calculations with clearly synthetic weather and equipment assumptions. They are not the stopped real-weather demonstration, a calibrated building, or a certification assessment. Dependency setup can require a network; calculation, retained inspection and report generation are local. EnergyPlus is needed for calculation/replay; Typst/fonts are separately required for PDF/PNG regeneration. See the [shared CLI examples](docs/v0.5-delivery.md#shared-cli-commands) for reproducible headless use.

## Native Windows development

Install Visual Studio C++ Build Tools, WebView2, Node.js 24 and the pinned Rust toolchain following [toolchain instructions](docs/toolchain.md). The following commands exercise the static workflow from this repository in PowerShell; [climate commands](docs/v0.3-usage.md) configure weather and studies separately:

```powershell
. ./scripts/dev-env.ps1
./scripts/install-radiance.ps1
cargo test -p greenlens-core
cargo test -p greenlens-radiance --lib
cargo run -p greenlens-cli -- doctor
cargo run -p greenlens-cli -- validate examples/synthetic-a.json
cargo run -p greenlens-cli -- run examples/synthetic-a.json --project "$env:LOCALAPPDATA/GreenLens/examples/room" --alternative A
cargo run -p greenlens-cli -- run examples/synthetic-b.json --project "$env:LOCALAPPDATA/GreenLens/examples/room" --alternative B
cargo run -p greenlens-cli -- compare "$env:LOCALAPPDATA/GreenLens/examples/room"
cargo run -p greenlens-cli -- export "$env:LOCALAPPDATA/GreenLens/examples/room" "$env:LOCALAPPDATA/GreenLens/examples/evidence.zip"
cargo run -p greenlens-cli -- replay "$env:LOCALAPPDATA/GreenLens/examples/evidence.zip"
```

The engine acquisition script downloads the pinned upstream engine and verifies its SHA-256. The desktop installer does not bundle or automatically install Radiance. A custom engine location can be supplied with `--engine-dir <directory-containing-bin-and-lib>`. Engine selection/configuration stays on the machine and is excluded from portable provenance.

For the desktop, run `npm ci` followed by `npm run tauri -- dev` from `apps/desktop` in the configured shell. Production build and installation commands are in [installation instructions](docs/installation.md); executed native acceptance is recorded separately. Build caches and active job scratch stay under `%LOCALAPPDATA%/GreenLens`; source and `node_modules` stay in the checkout. `.gitignore` does not disable OneDrive synchronization.

## Interpretation

Static mode has a prescribed exterior illuminance and no date, weather sequence or annual schedule. Climate modes use retained EPW intervals in fixed local standard time; annual studies retain all 8,760 intervals and separate transport identity from occupancy/threshold metrics. DA, cDA and UDI are study metrics, not sDA, ASE, floor-area percentages or certification. The reviewed weather example is reanalysis-derived typical weather, not a measured-building validation or forecast.

Neutral equivalent glass, diffuse surfaces, fixed shading and simplified geometry limit interpretation. A metric is not a criterion evaluation, and a criterion evaluation is not certification. Same-engine replay verifies integration; analytical fixtures test limited behaviors rather than arbitrary building accuracy. Read the current [scientific method](docs/v0.3-scientific-method.md) and its unresolved numerical evidence before interpreting provisional climate results.

Read the [v0.3 specification](docs/v0.3-spec.md), [v0.2 workspace specification](docs/v0.2-spec.md), [historical v0.1 scientific contract](docs/v0.1-spec.md), [architecture](docs/architecture.md), [model contract](docs/model-contract.md), [engine feasibility](docs/engine-feasibility.md) and [excluded roadmap](docs/roadmap.md).

## Credits and licence

[Comparison and viewer changes](https://github.com/AdrianIp0204/GreenLens/pull/1) by Adrian Ip with AI coding assistance.

Original code is licensed under Apache-2.0. Third-party components retain their own licenses; see `LICENSE`, `NOTICE`, `dependencies` and `third-party`.
