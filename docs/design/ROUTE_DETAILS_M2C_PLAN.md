# M2C — visual polish and navigation QA

User-authorized scope: investigate before polish, preserve M2A/B sessions, Home,
provider contracts and protected environment. The aspirational mockup defines visual
composition, not feature scope. No GPS, fabricated data, new dependencies or paid calls.

C1 App.ui.test.tsx: reproduce fitting before positive native layout; require both
map readiness and visible layout, defer hidden new results, retain already fitted
viewport on tab return. Existing Cancel/Replace and stale-response assertions remain.
Add deterministic differing short/long synthetic results, endpoint replacement,
stale completion and explicit retained-plan notice tests. Report screen figures as
user observations, not a replay of unseen provider requests/geometry.
C2 RouteDetailsScreen.ui.test.tsx: compact strip with sourced difficulty, adaptive
small/large-text layout, one combined unavailable section, secondary route details
collapsed, photo creator/license/source links visible, expanded provenance complete.
C3 forecast component tests: spatial start/middle/end assignment, deduplicated and
missing samples honest, maxima/date visible, coordinates expandable, no current or
arrival-time claims, original numerical values and no automatic requests.
C4 compact AI preview separate from forecast, valid association gate unchanged;
existing checklist/request/cooldown/state tests remain binding.
C5 full verify, separate types, Expo compatibility, Android/iOS exports, diff and
protected-template checks. Record actual results in docs/testing/ROUTE_DETAILS_M2C.md.

Approved presentation corrections: M2B always-visible technical route/source/sample
text moves into disclosures; photography creator/license and required links stay
visible. Geometry/waypoint missing states group into one compact disclosure. Tests
must expand those sections to retain factual assertions; no assertion is deleted
merely to accommodate new output. No framework migration or ORS formula change.

Physical iPhone screenshots, native camera behavior/scroll, 320/375/390 widths,
large text, VoiceOver and Android Back/TalkBack remain explicit pending manual cases.
Stop for review after this checkpoint, without commit or push.
