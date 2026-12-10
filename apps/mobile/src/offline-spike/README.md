# F8-0 feasibility spike (THROWAWAY)

Everything in this directory, `apps/mobile/test/offline-spike-*`, `scripts/f8-spike/` and `docs/testing/F8_0_*` exists only to answer
the F8-0 questions in `docs/product/F8_OFFLINE_MAPS.md` §5. It is **not** the F8 implementation: F8-1..F8-5 re-implement what is kept.
Delete the whole directory if the spike is rejected; nothing outside it (except the dev entry in `NavigationPreviewScreen`) imports it.

Isolation rule (tested in `offline-spike-isolation.test.ts`): nothing here may import the F7 controller, provider, store, files, background
task or location modules. The spike only *reads* a `NavLine` and `Fix[]`, and runs its OWN private copy of the pure engine.
