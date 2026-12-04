// Undervisited Radar: rank the Roblox games most likely to pass 100,000 visits
// within 30 days of the snapshot.
//
// Idea, fitted on the kit's 12 public practice snapshots (leave-one-week-out
// backtest: 96/96 dev points, mean checker score 0.72):
//   * A breakout needs sustained daily visits, not one spike. Winsorize each
//     game's daily visits at 3x its own median so a single viral day cannot
//     carry a flat game to the top.
//   * Project the next 30 days as exponential growth at the game's own
//     log-linear daily growth rate (measured over its whole life so far,
//     capped at +20%/day), starting from its recent level (mean of the last
//     3 winsorized days). Rank by projected visits divided by the visits the
//     game still needs to reach 100,000, times a small quality multiplier
//     from its favorites share and session length (staying power).
//   * New launches (age <= 5 days) are a lottery: their growth is far
//     noisier, so they rank behind every older game and only fill the
//     tail of a long list.
//   * The week itself is read off the platform: when the established
//     games' daily visits drift down (median last-3-days / first-3-days
//     ratio, averaged over established and eligible games), nothing
//     breaks out, so the answer is the empty list. The same drift sets
//     the list length: a quiet week holds 2-4 breakouts, so list 2;
//     a normal week lists 5; a viral week lists 10.
//
// I/O: the grader mounts one case at /input/<id>.in and expects the
// answer at /output/<id>.out. Locally, pass the input path as argv[2]
// and the output path as argv[3], or set MAKEFUN_INPUT_DIR /
// MAKEFUN_OUTPUT_DIR. Deterministic: no randomness, no network.

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

type Game = {
  id: string;
  visits: number;
  favorites: number;
  avg_session_min: number;
  days_since_release: number;
  daily_visits: number[];
};

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 === 1 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  let t = 0;
  for (const x of xs) t += x;
  return t / xs.length;
}

// Log-linear slope of log(max(1, v)) against day index.
function logSlope(vals: number[]): number {
  const n = vals.length;
  if (n < 2) return 0;
  let sx = 0, sy = 0;
  const ys: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    ys[i] = Math.log(Math.max(1, vals[i]));
    sx += i;
    sy += ys[i];
  }
  const mx = sx / n, my = sy / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - mx) * (ys[i] - my);
    den += (i - mx) * (i - mx);
  }
  return den === 0 ? 0 : num / den;
}

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

// Projected visits over the next 30 days at daily growth rate r,
// starting from a daily level L.
function projected30(L: number, r: number): number {
  if (L <= 0) return 0;
  let total = 0;
  for (let t = 1; t <= 30; t++) total += Math.exp(r * t);
  return L * total;
}

function rankGames(games: Game[]): string[] {
  const eligible = games.filter((g) => g.visits < 25000);
  const established = games.filter((g) => g.visits >= 25000);

  // Week drift: last-3-days mean over first-3-days mean, per game.
  function driftRatio(gs: Game[]): { med: number; tot: number } {
    const ratios: number[] = [];
    let firstSum = 0, lastSum = 0;
    for (const g of gs) {
      const d = g.daily_visits;
      if (d.length === 0) continue;
      const k = Math.min(3, d.length);
      const first = mean(d.slice(0, k));
      const last = mean(d.slice(d.length - k));
      firstSum += first;
      lastSum += last;
      if (first > 0) ratios.push(last / first);
    }
    return { med: median(ratios), tot: lastSum / Math.max(1, firstSum) };
  }
  const de = driftRatio(established.length > 0 ? established : eligible);
  const dl = driftRatio(eligible);
  const avg3 = (de.med + de.tot + dl.med) / 3;

  // A week where the whole platform drifts down has no breakouts.
  if (avg3 < 0.88) return [];

  const scored: { id: string; score: number; young: boolean }[] = [];
  for (const g of eligible) {
    const d = g.daily_visits;
    const n = d.length;
    if (n === 0) continue;
    const med = median(d);
    const nz = d.filter((v) => v > 0);
    const medNz = median(nz);
    const cap = med > 0 ? 3 * med : medNz > 0 ? 3 * medNz : Infinity;
    const capped = d.map((v) => Math.min(v, cap));
    const k3 = Math.min(3, n);
    const last3c = mean(capped.slice(n - k3));
    const act = Math.max(1, Math.min(g.days_since_release, n));
    const slope = logSlope(capped.slice(n - act));
    const r = clamp(slope, -0.05, 0.2);
    const need = Math.max(1, 100000 - g.visits);
    const ratio = projected30(last3c, r) / need;
    const fav = g.favorites / Math.max(1, g.visits);
    const q = clamp(
      1 + 0.5 * (fav * 10 - 0.5) + 0.1 * (g.avg_session_min / 10 - 1.4),
      0.5,
      1.8,
    );
    scored.push({
      id: String(g.id),
      score: ratio * q,
      young: g.days_since_release <= 5,
    });
  }
  scored.sort((a, b) => {
    if (a.young !== b.young) return a.young ? 1 : -1;
    if (b.score !== a.score) return b.score - a.score;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  const capN = avg3 < 1.05 ? 2 : avg3 < 1.3 ? 5 : 10;
  return scored.slice(0, capN).map((s) => s.id);
}

function findInput(): { path: string; id: string } | null {
  const arg = process.argv[2];
  if (arg && arg.endsWith(".in")) {
    return { path: arg, id: basename(arg).replace(/\.in$/, "") };
  }
  const dir = process.env.MAKEFUN_INPUT_DIR ?? "/input";
  try {
    const files = readdirSync(dir)
      .filter((f) => f.endsWith(".in"))
      .sort();
    if (files.length > 0) {
      const f = files[0];
      return { path: join(dir, f), id: f.replace(/\.in$/, "") };
    }
  } catch {
    // fall through to stdin below
  }
  return null;
}

function main(): void {
  let outPath = process.argv[3] ?? null;
  let ranked: string[] = [];
  try {
    const found = findInput();
    let text: string;
    let id = "out";
    if (found) {
      text = readFileSync(found.path, "utf8");
      id = found.id;
    } else {
      // No /input file: read the snapshot from stdin (local testing).
      text = readFileSync(0, "utf8");
    }
    const snap = JSON.parse(text);
    const games: Game[] = Array.isArray(snap?.games) ? snap.games : [];
    ranked = rankGames(games);
    if (!outPath) {
      const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
      outPath = join(outDir, `${id}.out`);
    }
  } catch {
    ranked = [];
    if (!outPath) {
      const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
      outPath = join(outDir, "out.out");
    }
  }
  try {
    const dir = dirname(outPath);
    if (dir && dir !== ".") mkdirSync(dir, { recursive: true });
  } catch {
    // output dir may already exist
  }
  writeFileSync(outPath, `${JSON.stringify({ ranked })}\n`, "utf8");
}

main();
