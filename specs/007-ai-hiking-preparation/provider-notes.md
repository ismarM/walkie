# 007 provider evaluation — 2026-11-09

Status: **Approved specification companion — 2026-11-09.**
Mistral Small 4 remains provisional until live preflight succeeds. Approval of
functional requirements does not verify account access, quotas, EU regional
model availability or exact JSON Schema compatibility.
Public documentation review only; the earlier research is not live verification. No accounts,
keys, billing setup, authenticated model-list calls or live generations performed.
Prices below are standard text USD per million input/output tokens, excluding
taxes, caching, tools and regional premiums. They are observations on this date,
not guaranteed quotes. This comparison intentionally covers three options, not
a benchmark or a commitment to implement three adapters.

## Candidates

| Candidate | Structured output / backend fit | Observed pricing and quotas | Slovenia/EU and tradeoffs |
|---|---|---|---|
| **Mistral Small 4**, versioned `mistral-small-2603` | Model page lists structured outputs; JSON-schema chat completion with plain Node fetch, existing Zod, no SDK | $0.15 input / $0.60 output; exact account limits must be inspected; do not assume free credits | EU inference endpoint is available with 10% premium; model/account/region compatibility and terms must be confirmed. Preferred candidate, conditional on schema/access checks |
| **Google Gemini 2.5 Flash-Lite**, `gemini-2.5-flash-lite` | JSON Schema through generateContent REST; Zod support documented; provider-specific envelope/configuration | $0.10 / $0.40 paid; free tier advertised, but EEA client terms require Paid Services; active quotas are project-specific | Slovenia listed; low cost alternative if the user already has paid project access. Billing/EEA terms complicate a presumed free university demo |
| **OpenAI GPT-5 Mini**, `gpt-5-mini-2025-08-07` | Structured Outputs with strict schema; REST adapter possible without SDK | $0.25 / $2.00; free usage unsupported on checked model page, account/model quotas need inspection | Slovenia listed; checked model page marks it Deprecated. Do not select it for a new implementation without reassessing a supported replacement |

Mistral capability/model ID: [Small 4 model page](https://docs.mistral.ai/models/mistral-small-4-0-26-03).
Prices: [Mistral API pricing](https://docs.mistral.ai/inference/pricing).
Custom schemas: [Mistral custom structured output](https://docs.mistral.ai/inference/conversations/structured-output/custom).
The [provider-owned JSON Schema example](https://github.com/mistralai/client-python/blob/main/examples/mistral/chat/structured_outputs_with_json_schema.py)
shows strict mode and closed objects. It is SDK code: verify the raw REST field
names rather than copying an SDK's `schema_definition` parameter blindly.

Google evidence: [pricing](https://ai.google.dev/gemini-api/docs/pricing),
[structured output](https://ai.google.dev/gemini-api/docs/structured-output),
[regions](https://ai.google.dev/gemini-api/docs/available-regions),
[rate limits](https://ai.google.dev/gemini-api/docs/rate-limits).
The [Gemini terms](https://ai.google.dev/gemini-api/terms) require Paid Services
for clients made available to EEA users. They also apply paid-service data-use
terms to users in the EEA, Switzerland and UK even for unpaid quota; do not
generalize the pricing table's free-tier training label to Slovenia. Neither
regional availability nor that distinction establishes EU-only processing.

OpenAI evidence: [model pricing/capabilities/lifecycle](https://developers.openai.com/api/docs/models/gpt-5-mini),
[Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs),
[supported countries](https://developers.openai.com/api/docs/supported-countries),
[rate limits and access](https://developers.openai.com/api/docs/guides/rate-limits).
Structured output does not eliminate refusal or incomplete-answer handling.
[Data controls](https://developers.openai.com/api/docs/guides/your-data) describe
no training by default, abuse-monitoring retention generally up to 30 days, and
separate eligibility/configuration for residency and retention controls. A
standard account is not evidence of EU-only processing or zero retention.

## Recommendation and cost reasoning

Retain **one provisional Mistral Small 4 adapter, preferring EU inference**
`https://api.eu.mistral.ai/v1/chat/completions`, fixed versioned model ID,
schema-based response format and non-streaming mode, where the selected model
and account support them. Account access, regional model availability, quotas
and the exact generated JSON Schema compatibility require an authorized live
preflight before application implementation. No silent model/region downgrade.
This is an engineering judgment based on small integration scope, documented structured output, low
price and explicit regional processing choice. It is not a measured claim about
quality, latency or hiking expertise. Good JSON still needs semantic checks.

[Regional inference documentation](https://docs.mistral.ai/inference/regional-inference)
specifies a 1.1× price multiplier and EU/US processing choices; regional inference
does not localize all operational metadata or imply zero retention. EU-rate
estimates are therefore $0.165 input / $0.66 output per million tokens.
[Mistral privacy policy](https://legal.mistral.ai/terms/privacy-policy/) describes
standard API input/output retention for generation plus 30 rolling days for
abuse monitoring unless zero retention is activated. Approve actual account
data settings under the [commercial terms](https://legal.mistral.ai/terms/commercial-terms-of-service/),
[additional terms](https://legal.mistral.ai/terms/additional-terms/) and applicable
DPA; EU hosting alone is not a privacy/compliance conclusion. No verified
Slovenia-specific account eligibility statement was found for Mistral: confirm
signup/billing eligibility and permitted use before provider approval.

Illustrative request with 2,500 input + 1,000 output tokens costs approximately
$0.0010725 at the proposed EU rates (100 such requests: $0.10725). This is an
estimate, not an actual measured prompt or a hard upper bound. Prompt size,
schema overhead, output and any billed reasoning affect actual usage. The
4,096-token output cap and 24 KiB serialized upstream cap limit exposure;
byte counts are not exact token counts. Review returned usage during live smoke.
The user set **USD 5 as the initial demonstration budget**. This is a planning
budget, not a guaranteed hard provider spending limit. Bound the complete LLM
request to 24 KiB and output to 4,096 tokens; limit complete preparation attempts
to six per rolling minute, 100 per UTC day and one in flight before any repeated
route/enrichment retrieval. No automatic retries or fallback calls.

Before/after each live session, manually inspect billing/usage and record actual
tokens/costs. Configure billing alerts at USD 1/3/4 where supported, otherwise
manually check and record those thresholds; alerts alone do not stop requests.
Pause live calls before remaining funds cannot cover the next bounded test, or
when delayed billing makes remaining funds uncertain. No automatic top-ups.
In-memory counters reset on restart and do not enforce cumulative monetary spend.
Repeated routing/enrichment consumes separate service quotas and may have separate
charges under those accounts; the USD 5 initial budget is for LLM demonstration
usage, not a claim that all external services are free.

All three are practical to mock at injected fetch, including HTTP statuses,
slow headers/body, envelope/content validation and aborted calls. None needs a
live account for automated tests; each needs an authorized live smoke to prove
actual access, schema compatibility and acceptable output. No provider is
guaranteed to respond within the 20-second LLM deadline; fresh routing/enrichment
adds up to 18s, with a 40s endpoint and 45s preparation-client deadline. These
deadlines do not change existing planning timeouts.

## Live verification gate before application implementation

- Recheck exact model availability, retirement notices, EU endpoint support and
  account eligibility in Slovenia. Do not silently choose a moving `latest` alias
  or substitute another model/provider when access fails.
- Confirm raw chat API payload, schema-field names, strict schema keyword support,
  output-token accounting, non-reasoning mode and completion/refusal semantics.
  The exact schema must be accepted in an authorized live preflight before coding;
  resolve incompatible schema design through review, not weakened validation.
- Inspect organization/project/model RPM, TPM and daily quotas, available credit,
  billing requirements, usage visibility, billing alert options and the USD 5
  demonstration budget. Do not promise a provider-enforced hard ceiling. Public
  [usage-limit docs](https://docs.mistral.ai/admin/billing-usage/usage-limits)
  locate account limits but do not prove this user's actual allowance.
- Confirm current commercial/privacy/retention/training settings, chosen regional
  processing and permitted presentation of provider data. No legal conclusion
  or contractual eligibility is inferred from this comparison.
- Verify Slovenian generation and unchanged English JSON keys with the exact
  schema in preflight. After implementation, review grounded POI/weather behavior
  on two distinct real plans and record sanitized evidence plus actual usage/cost.
  Zod validates the structure, not whether the language is Slovenian.

Functional specification approval was recorded on 2026-11-09; this live gate
remains pending and must precede application implementation.
The present task authorizes documentation only, so account/key creation and live
preflight require a later authorized step. Missing live verification blocks
implementation readiness; it does not revoke functional specification approval.

Google pages returned an unsupported text/markdown error in the web reader;
their official content was fetched read-only through Python urllib as fallback.
All other claims above use opened primary sources. No pricing/quota assumption
depends on community posts or historical remembered free-tier limits.
