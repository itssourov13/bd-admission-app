# Store Navigation Transition Stutter — Source Audit (2026-12-06)

## Status and scope

- **Status:** Source audit (above) plus host investigation and a host-verified correction (see “Investigation and correction (2026-12-06)” at the end). **Not device-verified; RUNTIME-003 stays open pending a release-APK check.**
- **Baseline:** branch `feat/runtime-benchmark-issue-fixes`, audit HEAD `2141b45`, app release context v0.2.2 / Android versionCode 22.
- **Symptom reported:** when leaving the Store, or using the Store bottom-navigation shortcut and then moving to another section/route, the app appears to pause or stick for roughly 1–2 seconds.
- **In scope:** Store tab entry/exit, Store-origin route changes (offer details and the offer's Open target), and Store bottom-tab navigation to other sections.
- **Explicitly out of scope:** Store download-percentage calculation. The owner confirms that issue is fixed. No screenshot directory was inspected for this audit.

“Stuck” is not yet classified as delayed touch response, delayed route-state change, a choppy transition, a blank/loading destination, or a period when the whole UI is unresponsive. Those are different failure modes and must be separated during reproduction.

## Source findings

### 1. Tab navigation itself appears lightweight

- `app/(tabs)/_layout.tsx:20-21` installs a custom tab bar on Expo Router `Tabs`; the app's root `app/_layout.tsx:131-134` uses Expo Router `Stack`.
- `src/components/navigation/AppTabBar.tsx:75-111` maps the four visible root tabs, emits `tabPress`, performs the haptic selection, then calls `navigation.navigate(route.name, route.params)`.
- The custom tab button's onPress path contains no obvious synchronous database query, file scan, or large data transformation. This is a source-level observation, not a measured guarantee.
- Expo documents this Expo Router configuration as JavaScript tabs backed by React Navigation bottom-tabs. React Native documentation explains that a busy JS thread can delay touch handling and drop frames even when native-stack transition animation itself is native-driven. See the links under External references.

### 2. Store eagerly renders all visible offers in a ScrollView

- `app/(tabs)/store.tsx:57-65` derives all, filtered, grouped and shelf-count views.
- `app/(tabs)/store.tsx:146-164` maps every offer in every section to an `OfferCard` inside a vertical `ScrollView`; it is not a virtualized list.
- `src/features/store/offerModel.ts:223-231` rebuilds an `OfferView` for each catalogue offer, appends adopted/installed entries not in the catalogue, then sorts the complete collection.
- The actual installed/catalogue offer count on the owner's device was not captured. The amount of mounted UI work is therefore unknown.

### 3. Store job updates can notify subscribers repeatedly

- `src/services/store/jobs.ts:77-96,115-120` sets a default progress emission interval of 120ms. During the `downloading` phase, progress notifications are rate-limited to that interval; other phases force an emission.
- src/hooks/useStoreJobs.ts (lines 1-10) subscribes through useSyncExternalStore. In src/hooks/useStoreOffers.ts (lines 22-29), the derived views memo explicitly depends on data, configured, state.active, state.queue and state.outcomes.
- Each progress callback creates a new state.active object (src/services/store/jobs.ts, lines 115-120). Thus every emitted download-progress event invalidates that memo and reruns buildOfferViews: the full catalogue is mapped, adopted/installed rows are appended and the complete result is sorted (src/features/store/offerModel.ts, lines 223-231).
- Together with the eager OfferCard tree in the Store ScrollView, this is a concrete repeated-work path during an active download, rather than merely a generic subscription notification.
- React Navigation's documented lifecycle says a screen normally remains mounted when navigating to another screen/tab. The current tab layout does not declare an explicit inactive-screen freeze policy; verify resolved versions and actual behavior on this device instead of assuming defaults. See the lifecycle reference below.
- This makes active Store download + leaving the Store tab a high-priority reproduction condition. It does not explain an identical pause while Store is idle; that would indicate another workload or cause.

### 4. Store focus, warm-up and housekeeping can overlap navigation

- `app/(tabs)/store.tsx:49-55` may start a throttled catalogue refresh whenever the Store receives focus. The shared `storeJobs` controller is module-level, so the catalogue request is not owned by the Store component's lifetime.
- `src/services/store/runtime.ts:94-110` schedules catalogue warm-up after Store changes; `runtime.ts:113-130` also schedules startup warm-up after 2.5s and filesystem housekeeping after 4s.
- `src/services/catalogueWarmup.ts:14-37` runs a sequence including `loadPoolIndex`, `catalogueSize`, `eligibleTotal`, `listInstitutions` and `countEligible`. The default Store-change debounce is 1.2s.
- `src/repositories/poolIndex.ts:37-70` performs two broad SQLite reads before constructing the in-memory index; the JavaScript loops yield every 2,048 rows, but the initial query/row hydration costs have not been measured on the phone.
- The warm-up path waits via `InteractionManager.runAfterInteractions`. React Native 0.86 marks InteractionManager deprecated and documents that queued callbacks are normally executed in one `setImmediate` batch unless a deadline is configured. This scheduling behavior deserves direct inspection; it is not proof that warm-up caused the reported pause.
- Startup housekeeping calls orphan scanning, bounded integrity audit and asset inspection. These tasks may overlap early user navigation depending on launch timing and object count.

### 5. StorageCard performs a filesystem accounting scan

- `src/components/store/StorageCard.tsx:21-25` calls the same `load` callback from both `useFocusEffect(load)` and a mount/revision `useEffect`. On initial focused mount, this appears capable of starting two concurrent measurements; verify the actual effect lifecycle before treating this as a duplicate in a trace.
- `src/services/store/runtime.ts:140-142` delegates to `measureDiskUsage`.
- `src/services/store/housekeeping.ts:68-81` reads Store asset metadata and scans the object directory.
- `src/services/store/objectStorage.ts:122-136` walks shard directories and obtains file sizes. The Expo adapter uses File/Directory APIs in `src/services/store/deviceStorage.ts`.
- No file/object count or scan duration is available, so the cost on this handset is unknown.

### 6. Destination focus queries may contribute to perceived delay

- `src/hooks/useQuery.ts:37-44` runs screen queries on focus.
- The Varsity destination's base query at `src/features/catalog/VarsityScreen.tsx:47-50` runs `countEligible` and `listInstitutions`; if the pool index is not ready, the path may initiate its broad load.
- Store offer detail uses `router.push` (`app/(tabs)/store.tsx:69`) and subscribes to the same Store state (`app/store/[offerId].tsx:17-26`). Installed-offer Open actions can route to Varsity, Medical or Library via `openTargetFor` (`src/features/store/offerModel.ts:146-150`).
- Which destination reproduces the delay and whether its content is simply waiting for data are not known.

## Verification gaps and limits

- No Android device was attached to the audit host; `adb` is unavailable there. No on-device reproduction, frame-rate capture, Android Studio profiler trace, Perfetto trace or logcat analysis was performed.
- Existing `tests/navigation-four-tabs.test.ts` and `tests/store-navigation.test.ts` check route/layout structure and Store route contracts, not real transition latency or focus lifecycle timing.
- `src/services/perf.ts` currently exposes startup-oriented marks/spans; source search found no route-transition timing instrumentation.
- `docs/audits/RUNTIME_PERFORMANCE_AUDIT_2026-12-06.md` contains host-side query/navigation journey timings and explicitly claims no Android device/emulator timing. Those figures do not measure Store tab/route transitions.
- No app code was changed and no performance test was run in this source-only audit.

## Audit conclusion

The tab button callback is not an obvious 1–2 second synchronous bottleneck. The strongest source-level hypothesis is active Store download progress invalidating the useStoreOffers view memo and rebuilding/sorting the full offer model while the Store's eager card tree may remain mounted in the background. This must be tested against an idle Store baseline; it does not explain an idle-only pause. Other candidates to measure are Store-focus catalogue refresh, startup/Store-change background work, filesystem enumeration, and destination focus queries. None is a confirmed root cause, and these findings do not prescribe an implementation.

## Required next investigation

The Claude audit/fix task should capture, on the owner's release APK and same physical device:

1. Tap timestamp and immediate touch feedback.
2. Tab press / route request and navigation-state change.
3. Transition start/end (where the navigator exposes them).
4. Destination focus, query start/end and first meaningful content/layout.
5. JS FPS and UI FPS/frame drops, plus relevant CPU/memory/logcat or profiler evidence.
6. Store offer count, object/file count, active Store job/download state, catalogue refresh state and time since app launch.
7. Cold first visit versus warm revisit; Store tab switch versus Store detail/open route; representative destinations (Home, Library, Profile, Varsity/Medical); idle Store versus active download and active catalogue refresh.

Run timing comparisons on a production/release build; development mode can materially understate performance. Distinguish “tap not processed”, “route/transition delayed”, “destination query/loading”, and “transition animation jank” before attributing cause.

## External references

- React Native 0.86 Performance Overview: https://reactnative.dev/docs/0.86/performance
- React Native 0.86 InteractionManager API (deprecated): https://reactnative.dev/docs/0.86/interactionmanager
- Expo Router JavaScript Tabs (React Navigation bottom-tabs): https://docs.expo.dev/router/advanced/tabs/
- React Navigation Bottom Tabs Navigator: https://reactnavigation.org/docs/bottom-tab-navigator/
- React Navigation lifecycle (screens remain mounted across navigation): https://reactnavigation.org/docs/navigation-lifecycle/


---

# Investigation and correction (2026-12-06, host only)

**Environment limits (stated first):** no Android device, no `adb`, no release APK on this host, so none of the device stages in “Required next investigation” could be captured. There are **no physical-device, profiler, Perfetto, logcat or frame-rate measurements** in this section. Everything below is host evidence (Node 22.23.1 / pnpm 11.10.0, in-memory fake file system, counting instrumentation). Host milliseconds are not device milliseconds and are not presented as such.

## What “stuck” most plausibly is

The reported sequence (open Store, then immediately leave, or leave Store shortly after it is shown) matches a **JS thread held by synchronous work, delaying the tap/route change**, not a native transition or destination-query problem. This is an inference from source: every `FileOps` call in `deviceStorage.ts` (Expo `File`/`Directory`: `.exists`, `.size`, `.list()`) is a *synchronous* native call. It could not be confirmed on a device which of the listed experiences the owner sees.

## Hypotheses tested

| Hypothesis | Host evidence | Verdict |
|---|---|---|
| Progress emissions rebuild/sort the offer model | `buildOfferViews`: 0.02–0.15 ms per rebuild at 8 / 50 / 500 offers (the publisher rehearsal has 8 offers). Even 100× slower on a phone is ≈15 ms at 500 offers. Cannot cause a 1–2 s pause; also cannot explain an idle Store. | Rejected as the cause of a 1–2 s pause (a modest cost during active downloads remains and was left unchanged) |
| Tab-bar `onPress` does heavy work | Source: haptic + `navigation.navigate` only. | Rejected (source-level) |
| Warm-up / pool-index load | Already deferred, debounced, skips while a job is active and waits for `InteractionManager`; async SQLite. Not reproduced or measured; no host evidence of a synchronous multi-second block. | Not established; left unchanged |
| `StorageCard` object-tree walk on Store focus | `scan()` was one uninterrupted loop of synchronous native calls: `measureDiskUsage` issued **1,644 native calls with no yield at 700 objects and 4,258 at 2,000**; `sweepOrphans` 3,044 / 8,258. `StorageCard` starts it on every Store focus, **twice** on first focus (focus effect + mount effect, no de-duplication), and again after every install/remove revision. | **Confirmed mechanism on host; cost on a phone unmeasured** |
| Destination focus queries | Not measurable without the app UI/device. | Not established |

## Chosen explanation

Opening the Store makes `StorageCard` walk `store/objects` with a fully synchronous loop (about 2–4 native calls per object: path resolution, `exists`, `size`, plus a `list` per shard), twice on first focus. With hundreds of installed figures this holds the JS thread for one continuous stretch right when the user is tapping onward (“Store shortcut, then navigate”), so the next tap or route change waits for it. The same unbounded walk also ran in the delayed (4 s) startup `sweepOrphans`, which matches the “early post-launch navigation” case. The codebase already recognised this class of problem in `loadAssetIndex` (yields every 64 stats); `scan()` was the remaining unbounded walk.

The cause on the owner's handset is **inferred, not measured**: the object count and per-call native cost on that device are unknown.

## Correction

- `objectStorage.scan()` is now async and yields to the event loop every `SCAN_SLICE` (32) walk steps.
- `measureDiskUsage` awaits it; `sweepOrphans` awaits it, re-reads the protected sets **after** the walk (the walk can now overlap a Store job), yields once after the walk, yields during removals, and accepts `shouldStop` (wired to “a Store job is active” for both the startup sweep and the student's “free up space”). A job starting mid-sweep aborts the sweep without deleting anything further.
- `storeDiskUsage()` is single-flight per `dataRevision`, so the focus effect and the mount effect share one walk, and a walk begun before an install/remove finished is never reused afterwards.
- Not changed: Store screen rendering, `useStoreOffers`, navigation options, tab layout, catalogue refresh, warm-up, job controller (an active download is unaffected by leaving the Store; no code path touching `storeJobs` was changed).

## Host measurements (same harness, fake FS, 2,000 objects)

| Operation | Longest run of native calls without yielding — before | after |
|---|---|---|
| `measureDiskUsage` | 4,258 | 62 |
| `sweepOrphans` | 8,258 | 95 |

Wall time on the host rose (about 98 → 242 ms and 90 → 357 ms) because each yield costs a timer turn; the work now happens in many short slices instead of one long block. That trade is intentional; its effect on a real device (e.g. slower StorageCard figures appearing) was not measured.

## Regression coverage

`tests/store-scan-yield.test.ts` (6 tests): bounded native-call runs for `scan`, `measureDiskUsage` and `sweepOrphans`; unchanged accounting results; a job starting mid-walk or mid-removal stops the sweep without deleting staged/unstarted files; installed figures and staged objects are still protected. Against the pre-change source this file fails to load (it imports the new `SCAN_SLICE`), so it cannot detect a revert by itself beyond that; the bounded-run assertions are what guard the mechanism going forward.

## Remaining / owner device check

On the release APK and the same handset: record Store object count, open Store then immediately tap Home/Library/Profile, early post-launch (first ~6 s) and warm cases, idle vs. active download; ideally capture a Perfetto/JS-thread trace. Until that shows the pause gone, RUNTIME-003 should not be closed.
