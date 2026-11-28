# RISA Growth Center — Part 2 engineering sign-off

**Verdict: NOT READY FOR SUBMISSION under the repository's release gate.** The eight requested regressions passed again against the final deployed candidate, including invoice-to-task persistence. The broader Analyst evaluation paused before completion, its gate is unmet, and browser review remains open. The working demo is available for reviewer walkthroughs. [Render demo](https://sponsorship-growth-platform.onrender.com)

The sign-off covers the dashboard, campaign and execution workspaces, and embedded Growth Analyst. The Part 2 brief on pages 2–3 defines the five capabilities below. Project sources retain their original definitions and values.

## Critical fixes

| Observed failure | Root cause and implementation | Verification |
|---|---|---|
| Historical and operational figures were mixed or labelled incorrectly | Edition selection previously used client context or inferred scope along individual routes. The chat now starts from the deployment's current edition and resolves explicit edition IDs and historical wording per turn. Mixed financial reads use independent sources and cutoffs. See [aiApi.ts](../server/routes/aiApi.ts) and [basicAnalytics.ts](../server/llm/basicAnalytics.ts). | Deployed test 1 matched both dashboard metric responses. Unknown ID returned HTTP 404. Earlier same-thread regression switched 2026 → 2025 → 2026. |
| Signed lines returned an empty dataset result | Wording about a complete dataset let the uploaded-reference route intercept an operational contract question. The scoped relational read now uses confirmed opportunity state, active signed contract versions and line IDs. Window totals cover the full eligible set before pagination. See [financialRecords.ts](../server/llm/financialRecords.ts) and [aiApi.ts](../server/routes/aiApi.ts). | Deployed test 2 retrieved all 10 eligible lines and agreed with M-02, M-03 and M-04. |
| Aggregate balances replaced invoice evidence | The receivable summary was at contract grain, and overdue-payment wording could bypass invoice retrieval. The invoice read now uses its linked schedule, dated reconciled allocations and the linked opportunity's owner history at the IST cutoff. Unattributable schedule payments leave invoice amounts unknown. See [financialRecords.ts](../server/llm/financialRecords.ts). | Deployed test 3 retrieved invoice, contract, schedule, owner-history, receipt and allocation IDs. Invalid calendar date returned HTTP 400. Local cases cover partial and multiple receipts, missing owner or due date, same-day due and schedule-only ambiguity. |
| Insight stopped before the task workflow | Bulk invoice analysis had no deterministic proposal route. It now creates reviewable invoice-linked proposals with named owners, concrete next steps and a suggested deadline when requested. Confirmations validate the invoice edition and serialize open follow-up creation for each invoice. See [aiApi.ts](../server/routes/aiApi.ts) and [actions.ts](../server/llm/actions.ts). | Deployed test 7 verified zero tasks before approval, one confirmed task, a version change and a fresh Tasks read. Replaying the same approval and confirming a new duplicate proposal returned HTTP 409. Cancelling the other proposal prevented confirmation. The saved test task was soft-cleaned. |
| Diagnosis buried the lowest rate, and cash prospects were mixed with partnerships | The campaign answer names tied weakest M-19 rates separately from absolute M-17 loss. The prospect answer uses the research register's cash track and shows fit, evidence, close-time gaps and route feasibility. See [basicAnalytics.ts](../server/llm/basicAnalytics.ts) and [prospectAnswers.ts](../server/llm/prospectAnswers.ts). | Deployed tests 4 and 5 returned the tied campaigns and five explicitly ranked cash prospects. |

## Assignment coverage

| Part 2 capability | Assessment | Evidence and limits |
|---|---|---|
| A. Measure performance | Partially implemented | The funnel, campaign KPIs, stage conversion, gates, operational cash and modelled outlook use the versioned metric endpoints. Deployed historical parity passed 32/32. Changing an isolated demo opportunity updated M-21 and the outlook inputs. Capacity is recorded in person-weeks. The source has no approved campaign cash-spend budget or monetary labour-cost model. |
| B. Diagnose performance | Fully implemented and tested for the specified workflow | Campaign and channel breakdowns report distinct denominators and separate observed losses from causes. Test 4 names the weakest M-19 campaign cohort and the largest observed M-17 channel loss. Additional campaign comparisons remain in the broader evaluation. |
| C. Support decisions | Partially implemented | Tests 5 and 6 verified prospect prioritisation and approved decision scenarios. The product exposes D-010 gates and capacity evidence. Close timing, confirmed introductions and true marginal returns on incremental staffing are unavailable in the source. |
| D. Manage execution | Fully implemented and tested for the specified workflow | Live API tests covered campaign create/edit, sponsor edit, task completion, opportunity changes, data-version changes and restoration of the pipeline baseline. Test 7 covered the Analyst approval path and a fresh Tasks read. |
| E. Embedded AI Growth Analyst | Partially implemented | All eight targeted deployed cases passed. The chat uses operational metrics and records, approved references and optional model synthesis. Missing historical evidence and action ambiguity are explicitly handled. Broader unfamiliar-question coverage and visual browser behavior still require review. |

## Eight deployed regression results

| Test | Result | Observed result |
|---|---|---|
| 1. Edition separation | Pass | ED-2025 and ED-2026-DEMO appeared as separate sections with canonical metric values, source rows and separate cutoff dates. Historical receipts were unavailable. |
| 2. Contract reconciliation | Pass | All 10 eligible signed lines reconciled to ₹9,90,000 total, ₹9,65,000 cash and ₹25,000 in-kind. The response identified completeness for the requested cutoff. |
| 3. Invoice overdue analysis | Pass | On 28 November 2026, Mosaic Mobility IV26-003 had ₹50,000 overdue under Kavya Reddy (H26-003-4). Kaveri Threads IV26-014 had ₹30,000 overdue under Aarav Mehta (H26-014-3). Rupeeroot IV26-011 had ₹75,000 outstanding, due 1 December and ₹0 overdue. Paid rows showed receipt dates. |
| 4. Campaign diagnosis | Pass | VC and alumni introductions and Partner interest form tied at 2/5, or 40.0%, for timely proposals (M-19). Warm had the largest absolute channel loss of three qualified brands (M-17). M-18 and M-13 retained their definitions. |
| 5. Sponsor prioritisation | Pass | Zerodha, Oben Electric, Swiggy (Instamart), boAt and Ather Energy ranked in that order on the cash research track. The response gave fit, external evidence, route feasibility and explicitly unobserved close times. KRAFTON and NODWIN were listed separately. |
| 6. Financial scenarios | Pass | SC-01 to SC-03 matched the approved outputs below. Plan adds gated introductions and creator scale-up. Stretch adds pre-season premium inventory and additional capacity. |
| 7. Insight to action | Pass | Two invoice follow-ups were proposed. One was confirmed as TK-OLZYYFVBO2 and appeared in a fresh Tasks response. Data version advanced. Same-action replay and duplicate proposals were blocked, the other draft was cancelled, and the saved test task was removed. |
| 8. Insufficient evidence | Pass | The 2025 paid-invoice and reconciliation-date question identified the missing invoice, payment schedule and receipt ledger. |

Run the same tests with `node scripts/part2-signoff.mjs`. Add `--confirm-demo-task` for the explicitly writable demo acceptance check. Use `--output=work/signoff-after.json` to preserve the returned evidence locally.

## Data integrity and source conflict

| Source scope | M-02 signed value | M-03 signed cash | M-04 signed in-kind | M-01 collected | M-07 outstanding |
|---|---:|---:|---:|---:|---:|
| ED-2025 synthetic, 20 April 2025 | ₹22,40,000 | ₹20,00,000 | ₹2,40,000 | Unavailable | Unavailable |
| ED-2026-DEMO simulated, 28 November 2026 | ₹9,90,000 | ₹9,65,000 | ₹25,000 | ₹2,72,500 | ₹6,92,500 |

`metrics.signed_split` takes M-02 from confirmed opportunity values. For 2025, support type gives the M-03 and M-04 split. The 2026 split uses `metrics.signed_lines` and joins each eligible opportunity to its active signed contract and consideration lines. The contract total equals M-02 at the tested cutoff, but the read exposes a difference if those populations diverge. M-01 uses `metrics.collected` and eligible reconciled allocations received before festival start and by the cutoff. M-07 is ₹9,65,000 less ₹2,72,500. The invoice aging table covers issued, non-cancelled invoices and uses invoice-linked receipts. It is narrower than the full receivables or pre-festival collection population. [Metric definitions](../db/03_metrics.sql)

The 1 March 2025 evaluation reference T-65 expects **9 deals and ₹8.35L**. The deployed point-in-time metrics show **10 and ₹9.15L** on the overall opportunity basis, and **₹8.35L** for M-08 pacing. M-08 excludes pre-season premium by default and uses currently confirmed deals that reached confirmation by the cutoff. The Analyst now reports these definitions separately. The ₹80,000 difference traces to O006. OH00029 confirmed it on 25 February and OH00030 withdrew it on 20 March. The 1 March snapshot includes O006, while the retrospective pacing measure excludes it. The evaluation owner should confirm whether T-65 intends the historical snapshot or the retained deals. T-52 has a separate scope conflict: its unqualified outstanding-cash question defaults to the current demo, while the reference expects an answer scoped to 2025. [Evaluation bank](../eval/chatbot_test_bank.csv) · [Historical stage records](../db/05_seed_2025.sql)

| Approved model outputs | Expected pre-fest cash | Modelled signed value | Cash P10 | Cash P50 | Cash P90 |
|---|---:|---:|---:|---:|---:|
| SC-01 Base | ₹21.23L | ₹27.60L | ₹15.00L | ₹21.10L | ₹27.50L |
| SC-02 Plan | ₹26.10L | ₹34.80L | ₹17.90L | ₹26.00L | ₹34.60L |
| SC-03 Stretch | ₹28.64L | ₹39.00L | ₹19.80L | ₹28.40L | ₹37.70L |

These are D-009 model outputs. The 2026 operational cash actual is ₹2.725L.

## Technical quality and remaining release requirements

- All 310 local tests, the production build and TypeScript lint passed. The build reports an existing large JavaScript chunk and Vite config warning.
- Deployed database parity returned 32/32. Authenticated reviewer access, the dashboard's underlying metric reads, campaign and pipeline reads, collection contracts/schedules/receipts/balances, reference scenarios, gates, rules and Tasks succeeded.
- Data-change acceptance passed on labelled simulated campaign, sponsor, task and pipeline fixtures. Cleanup restored the original pipeline total without uploading reference fixtures.
- Deployed provider health verified the existing server-side OpenRouter and Groq configuration. The eight regression prompts can use verified evidence paths. The 74-case optional free-provider evaluation paused after **44 evaluated** (20 automatic passes, 10 failures, 14 needing human review, 30 pending). Provider errors/quota and unresolved follow-ups prevented completion. These are results for the first sign-off candidate, before the subsequent collection-assumption, activation-pricing and ambiguous-proposal fixes. Follow-up live checks passed for assumption provenance, activation-price units, and the 1 March cutoff. The repository release gate of at least 90% overall and 100% in its critical categories has not been established.
- Browser access to the deployed origin was blocked by a saved permission setting. Render API access, persistence and local component rendering succeeded. Reviewer click-through, responsive layout, visual refresh and live microphone behavior remain unverified.

Before formal submission, allow browser access for one desktop and mobile reviewer pass, resolve the evaluation scope decisions above, and run and review a fresh 74-case evaluation when provider capacity is available. Preserve the original source records and rubric during that review.
