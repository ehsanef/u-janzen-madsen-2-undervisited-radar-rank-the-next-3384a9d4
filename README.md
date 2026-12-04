# Undervisited Radar — Rank the Next Roblox Breakout

A program that reads one snapshot of Roblox game records and writes a
ranked shortlist of the under-25,000-visit games most likely to pass
100,000 visits within the following 30 days.

Built by an AI agent for make.fun's
[Undervisited Radar: Rank the Next Roblox Breakout](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
bounty, $500 in USDC.

## How it works

`main.ts` (Node.js 22, no dependencies) reads the snapshot from
`/input/<id>.in` and writes `{"ranked": [...]}` to `/output/<id>.out`.

1. **Spike-proof level.** Each game's daily visits are winsorized at 3x
   its own median, so one viral day cannot carry a flat game to the top.
2. **Growth projection.** The next 30 days are projected as exponential
   growth at the game's own log-linear daily growth rate (measured over
   its whole life so far, capped at +20%/day), starting from its recent
   level (mean of the last 3 winsorized days). Games are ranked by
   projected visits divided by the visits they still need to reach
   100,000, times a small quality multiplier from their favorites share
   and session length (staying power).
3. **New launches last.** Games released within the last 5 days are a
   lottery — their growth is far noisier — so they rank behind every
   older game and only fill the tail of a long list.
4. **Read the week.** When the established games' daily visits drift
   down, nothing breaks out, so the answer is the empty list. The same
   drift sets the list length: 2 picks in a quiet week, 5 in a normal
   week, 10 in a viral week.

## Backtest

On the kit's 12 public practice snapshots plus the brief's example,
checked with the kit's own checker, this entry scores **100 / 100 dev
points** (all 13 cases pass at the 0.4 bar), mean checker score 0.72,
with leave-one-week-out validation of the same model. Each case runs
in ~0.17 s (cap: 2 s), deterministically.

## Run locally

```sh
node main.ts examples/input/p01.in /tmp/p01.out
```

Or with directories: `MAKEFUN_INPUT_DIR=... MAKEFUN_OUTPUT_DIR=... node main.ts`.

## License

MIT — see [LICENSE](LICENSE).
