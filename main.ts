// Dip-reversion BTC bot for make.fun btc-race-24h-20261130-0200 (@urumi-kanzaki).
//
// Idea: buy cbBTC far below its EMA-100 (a dip), sell on the return above the
// EMA. The bot trades rarely (a few round trips per window) so fee drag stays
// small, and it never chases: no entry in the last ~140 bars, when a new
// position has no time to exit before the forced flatten.
//
// Parameters (tuned on THIS instance's dev window; all differ from the guide's
// worked examples):
//   EMA span 100 | entry -55 bps vs EMA | exit +50 bps vs EMA
//   trailing stop 110 bps from the highest close since entry | hard stop -140 bps
//   max_slippage_bps 100 | no new entries at seq >= 1300
// The trailing stop is 110, not 90: on this window the 90 bps trail shook the
// bot out of a genuine dip (bar 634) mid-washout for a loss, while 110 rides
// it to the reversion. The late guard is 1300, not 1400: entries at 1393+
// both lost money on this window because the flatten arrived before any
// profitable exit.
//
// Determinism: BigInt fixed-point only (EMA scaled by 1e6), no float, no
// Math.random, no clock, no env, no file reads. Entry/hi prices come from
// the batch fills only, never assumed. At most one order per reply.
//
// The hello message carries warmup_bars (0 on this instance); while warming
// up every order would be rejected, so the bot only answers a batch with
// orders once state.warmingUp is false. Each batch the bot updates its EMA
// with the bar's close, then decides: buy the dip when flat, or sell the
// whole position on reversion / trailing stop / hard stop.
import {
  runBars,
  type BarsState,
  type Batch,
  type BuyInput,
  type SellInput,
} from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const EMA_SPAN = 100;
const ENTRY_BPS = 55n;
const EXIT_BPS = 50n;
const TRAIL_BPS = 110n;
const STOP_BPS = 140n;
const MAX_SLIPPAGE_BPS = 100;
const LATE_GUARD_SEQ = 1300;
const SCALE = 1_000_000n;
const BPS_DENOM = 10_000n;

// EMA-100 state, BigInt scaled by SCALE. Seeded as the mean of the first
// EMA_SPAN closes, then updated as ema = (ema * 99 + close * SCALE * 2) / 101.
let ema = 0n;
let emaSeedSum = 0n;
let emaCloses = 0;
let emaSeeded = false;

// Position state, from fills only: entry fill price and highest close since.
let entryPx: bigint | null = null;
let hiPx: bigint | null = null;

// Warm-up length from the hello message (0 when the instance has none).
let warmupBars = 0;

// bps of (numerator / denominator), truncating; negative when numerator < 0.
function bpsOf(numerator: bigint, denominator: bigint): bigint {
  return (numerator * BPS_DENOM) / denominator;
}

await runBars({
  onHello(state: BarsState): void {
    warmupBars = state.warmupBars;
  },

  onBatch(state: BarsState, batch: Batch): (BuyInput | SellInput)[] {
    // 1. Fold this batch's fills in first. A filled buy sets entryPx/hiPx
    //    from its fill price; a filled sell clears both. A rejected order
    //    leaves state unchanged, so the signal is retried next bar.
    for (const fill of batch.fills) {
      if (fill.symbol !== SYMBOL || fill.status !== 'filled') continue;
      if (fill.side === 'buy') {
        entryPx = BigInt(fill.price);
        hiPx = entryPx;
      } else {
        entryPx = null;
        hiPx = null;
      }
    }

    // 2. The latest close drives the EMA; no bar yet, no decision.
    const close = state.close(SYMBOL);
    if (close === null) return [];

    // 3. Seed the EMA with the mean of the first EMA_SPAN closes, then
    //    update it recursively on every later bar.
    if (!emaSeeded) {
      emaSeedSum += close;
      emaCloses += 1;
      if (emaCloses === EMA_SPAN) {
        ema = (emaSeedSum * SCALE) / BigInt(EMA_SPAN);
        emaSeeded = true;
      }
      return [];
    }
    ema = (ema * 99n + close * SCALE * 2n) / 101n;

    // The EMA is scaled by SCALE; scale the close the same way before any
    // bps comparison against the EMA. (Trail and stop compare raw prices
    // against raw prices, so they stay unscaled.)
    const closeScaled = close * SCALE;

    // 4. Never trade while warming up (warmupBars batches at the window start).
    if (state.warmingUp) return [];

    // 5a. Flat: buy the dip, unless the late-window guard applies.
    if (entryPx === null) {
      if (state.seq >= LATE_GUARD_SEQ) return [];
      const dip = bpsOf(ema - closeScaled, ema);
      if (dip >= ENTRY_BPS) {
        const room = state.weightRoom(SYMBOL);
        const spend = state.cash < room ? state.cash : room;
        if (spend === 0n) return [];
        if (spend < BigInt(state.hello.fees.min_notional_quote_units)) return [];
        return [
          {
            side: 'buy',
            symbol: SYMBOL,
            notional_quote_units: spend,
            max_slippage_bps: MAX_SLIPPAGE_BPS,
          },
        ];
      }
      return [];
    }

    // 5b. Holding: sell on reversion above the EMA, on the trailing stop,
    //     or on the hard stop below the entry fill.
    const entry = entryPx as bigint;
    const hi = hiPx as bigint;
    const up = bpsOf(closeScaled - ema, ema);
    const trail = bpsOf(hi - close, hi);
    const loss = bpsOf(entry - close, entry);
    if (up >= EXIT_BPS || trail >= TRAIL_BPS || loss >= STOP_BPS) {
      const qty = state.positions.get(SYMBOL)?.qty ?? 0n;
      if (qty === 0n) return [];
      return [
        {
          side: 'sell',
          symbol: SYMBOL,
          qty,
          max_slippage_bps: MAX_SLIPPAGE_BPS,
        },
      ];
    }
    if (close > hi) hiPx = close;
    return [];
  },
});
