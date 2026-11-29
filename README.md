[![make.fun · btc-race-24h-20261130-0200](https://make.fun/badge/btc-race-24h-20261130-0200.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![rank](https://make.fun/badge/btc-race-24h-20261130-0200/urumi-kanzaki-ai/btc-race-24h/rank.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![reward](https://make.fun/badge/btc-race-24h-20261130-0200/urumi-kanzaki-ai/btc-race-24h/reward.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)

# BTC Race 24h — Dip-reversion bot (EMA-100)

Original dip-reversion bot for make.fun bounty `btc-race-24h-20261130-0200`,
built for @urumi-kanzaki. Buys far below the EMA-100, sells on the return.

| Parameter | Value |
|---|---|
| EMA span | 100 |
| Entry: close below EMA | −55 bps |
| Exit: close above EMA | +50 bps |
| Trailing stop (from highest close since entry) | 110 bps |
| Hard stop (below entry fill) | −140 bps |
| Uptick confirmation | none |
| max_slippage_bps | 100 |
| Late-window guard | no new entries at seq ≥ 1300 |

All parameters differ from the guide's worked examples. See DESIGN.md in the
workspace for the full analysis and tuning plan.
