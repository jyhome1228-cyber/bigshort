# S01 — Authoritative market data contract (v1)

Status: repository design and rules draft only. No production Firestore rules deployed, no live market initialized, no client cutover.

## Ownership
One long-running authoritative market writer, based on server.cjs. Firebase Authentication identifies a UID. The writer and trusted trade API use Admin SDK/service identity; no browser can write prices, balances, orders, ranking or achievements. Never use a signed-in user's token as a market writer.

## Collections
| Path | Purpose |
| --- | --- |
| marketPublic/current | epoch, revision, simulationAt, publishedAt, ready, schemaVersion, immutable snapshot manifest |
| marketPublic/current/revisions/{revision} | immutable manifest; counts, shard references, checksums, index values, sessions |
| marketPublic/current/revisions/{revision}/quotes/{shard} | bounded quote shard keyed by ticker |
| marketPublic/events/items/{eventId} | published news, economic releases and corporate reports |
| marketPublic/catalog/items/{ticker} | public instrument definitions, listing and corporate action status |
| marketPublic/history/items/{ticker}/days/{day} | completed OHLCV daily bars; provenance seeded or observed |
| marketPublic/calendar/items/{eventId} | shared scheduled announcements, only public forecasts and released results |
| marketPublic/ai/items/{id} | public AI portfolio projections |
| marketPrivate/current | pointer to private checkpoint; never expose pending shocks, future results or random state |
| marketOperations/{operationId} | server-only leases, idempotency, migration audit |
| accounts/{uid} | cash, initialCapital, deposits, debt, version, marketEpoch, initializedAt |
| accounts/{uid}/positions/{positionId} | quantities, cost basis, source, instrument |
| accounts/{uid}/orders/{orderId} | server-validated orders, status and reservations |
| accounts/{uid}/fills/{fillId} | immutable trade settlement |
| accounts/{uid}/ledger/{entryId} | cash movement, fees, dividends, rewards, interest |
| accounts/{uid}/achievements/{achievementId} | server-calculated progress and one-time rewards |
| rankings/{uid} | public nickname, net equity, return, rank and revision; no private identity or financial credentials |
| publicPortfolios/{uid} | explicitly opted-in sanitized holdings and trading summaries, visible flag |

Document sizes: target under 250 KiB per shard, reject above 750 KiB serialized as a conservative guard (Firestore limit 1 MiB). Store checkpoint on durable server storage, not one oversized Firestore document. Publish immutable quote shards before updating current pointer in a transaction guarded by writer fencing token and strictly increasing revision. Clients accept only complete matching epoch/revision snapshots. Never publish unconsumed shocks, unreleased results, private account fields, or credentials. Retain bounded revisions and archive history.

## Clock and economic settings
KST daily KR closed 12:00–13:00, US closed 22:00–23:00; public macro releases at 12:30 and 22:30. Server tick 3 seconds; public snapshot cadence configurable, start 15 seconds to manage cost, events on release. Server processes pending impacts at reopen before matching queued orders. Starting cash 20,000,000 KRW; loan increment 20,000,000; per-product principal limit 100,000,000; aggregate 200,000,000. Retain game-only rates and existing instruments. Client countdowns use simulationAt and server clock offset. No local price generation in shared mode. If stale/unavailable, freeze trading, show connection state, never silently switch to local prices.

## Migration
Keep current local beta game unchanged until shared read API and trusted trade endpoints tested. Local balances are untrusted; do not upload them as authoritative amounts. Initialize one server account per UID idempotently with 20,000,000 and server-approved welcome gift entitlement. Existing local gift records require verification or operator-approved migration; never accept arbitrary client-supplied quantities or cost basis. No deletion of legacy storage until reconciliation. Server rank excludes local accounts; client projections must not include raw UIDs as display names. Do not reset existing server accounts on reconnect.

## Next
S02: single writer, persistent checkpoint and lease/fencing, deterministic recovery; S03: snapshot publishing and shared reader; S04: 30-day history; S05–S08: shared session, events, IPO, AI; S09–S12: private account and transactional trading, ranking and portfolio; S13–S15: achievements, security, cost and concurrency tests.
Deploy rules only after emulator tests and explicit project verification. Existing users/visits/admin rules preserved.
