# Zero-allocation byte scan: direct-index short words, exact-compare hash table, bounded top-10

[![make.fun · u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/akhmadabid123-source/makefun-word-freq-sprint/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/akhmadabid123-source/makefun-word-freq-sprint/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Top-10 word frequency in Node, built for speed with correctness first:

- **One byte-scan pass** over the input `Buffer` — no regex, no split, no
  string allocated per word occurrence.
- **Words of length ≤ 3** are counted by direct index into an
  `Int32Array(18278)` (26 + 26² + 26³ slots), decided by three lookahead
  bytes — no hashing, no probing.
- **Longer words** go to a linear-probe open-addressing table over typed
  arrays (first-seen offset, length, count, hash), presized from the input
  size and grown at load 0.5. Every hit is confirmed by an **exact byte
  comparison**, so planted hash collisions can only cost probes, never
  correctness — and 3,000-letter words sharing a 2,999-letter prefix stay
  distinct.
- **Bounded top-10 selection**: one pass over the counters with a threshold
  skip; strings are materialised only for contenders. No sorting of all
  distinct words. Ties break lexicographically ascending, including at
  10th place; counts are Int32, safe far past 131,074.

## Run

`node main.ts` (Node ≥ 22, standard library only, no network). Reads the
single file in `/input`, writes `/output/<id>.out` with up to 10 lines of
`<word> <count>`, count descending, ties lexicographic ascending.
Deterministic: two runs are byte-identical.

Verified locally against a `latin1` + `match(/[a-z]+/g)` + `Map` reference
on edge cases (mixed CRLF/CR whitespace, trailing word without separator,
`constructor`, prefix ties, >65,535 counts, 3,000-letter words, crafted
hash-collision pairs) and synthetic families mirroring the hidden tests
(88k distinct, 38.4k-way ties, 702 short words, prose) — roughly 4× faster
than the reference in-process.

MIT licensed. An original entry for the make.fun Fastest Top-10 Word
Frequency Sprint bounty.
