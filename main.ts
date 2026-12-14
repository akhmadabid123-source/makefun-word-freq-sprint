// Fastest Top-10 Word Frequency Sprint — zero-allocation byte scan.
//
// One pass over the input Buffer. Words of length <= 3 go to a direct-index
// Int32Array counter (26 + 26^2 + 26^3 slots, no hashing, no probing).
// Longer words go to a linear-probe open-addressing table over typed arrays
// that stores the first-seen offset, length, count and hash; every hit is
// confirmed by an exact byte comparison, so hash collisions (planted or
// natural) can only cost probes, never correctness. No string is allocated
// per occurrence — words are materialised only when they contend for the
// bounded top-10 selection at the end.
//
// Input : the single file in /input  (ASCII, words are maximal runs of a-z,
//         separated by space / tab / LF / CR; a trailing word without a
//         separator still counts).
// Output: /output/<id>.out with up to 10 lines "<word> <count>", count
//         descending, ties broken lexicographically ascending (byte-wise,
//         a strict prefix sorts before its extensions).
// Node >= 22, standard library only, no network, deterministic.

const fs = require("node:fs");

// ---- locate the single input file -----------------------------------------
// The grader mounts /input and /output; the local process driver hands the
// same directories over as environment variables instead.
const inDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const names = fs.readdirSync(inDir);
let inName = names[0];
for (let i = 1; i < names.length; i++) {
  // Defensive only: the contract guarantees exactly one file. If extras ever
  // appear, take the first name that looks like an input file.
  if (names[i].endsWith(".in")) { inName = names[i]; break; }
}
const buf = fs.readFileSync(inDir + "/" + inName);
const n = buf.length;
const id = inName.endsWith(".in") ? inName.slice(0, -3) : inName;

// ---- counters --------------------------------------------------------------
// Short words (len 1..3): index = base + packed letters.
//   len 1: c0                          (0 .. 25)
//   len 2: 26 + c0*26 + c1            (26 .. 701)
//   len 3: 702 + (c0*26 + c1)*26 + c2 (702 .. 18277)
const SHORT_SLOTS = 18278;
const shortCounts = new Int32Array(SHORT_SLOTS);

// Long words (len >= 4): open addressing, linear probe, power-of-two size.
let cap = 32768;
while (cap < n / 8 && cap < 524288) cap <<= 1; // presize by input size
let mask = cap - 1;
let offs = new Int32Array(cap);   // offset of first occurrence, -1 = empty
offs.fill(-1);
let lens = new Int32Array(cap);
let cnts = new Int32Array(cap);
let hashes = new Int32Array(cap);
let used = new Int32Array(65536); // slot indices in insertion order
let usedLen = 0;
let longDistinct = 0;

function growTable() {
  const oldOffs = offs, oldLens = lens, oldCnts = cnts, oldHashes = hashes;
  const oldUsed = used, oldUsedLen = usedLen;
  cap <<= 1;
  mask = cap - 1;
  offs = new Int32Array(cap); offs.fill(-1);
  lens = new Int32Array(cap);
  cnts = new Int32Array(cap);
  hashes = new Int32Array(cap);
  if (used.length < cap) used = new Int32Array(cap);
  usedLen = 0;
  for (let i = 0; i < oldUsedLen; i++) {
    const s = oldUsed[i];
    let slot = oldHashes[s] & mask;
    while (offs[slot] !== -1) slot = (slot + 1) & mask;
    offs[slot] = oldOffs[s];
    lens[slot] = oldLens[s];
    cnts[slot] = oldCnts[s];
    hashes[slot] = oldHashes[s];
    used[usedLen++] = slot;
  }
}

// (exact byte comparison is inlined in the probe loop below)

// ---- single scan -----------------------------------------------------------
let i = 0;
while (i < n) {
  let c = buf[i];
  if (c < 97 || c > 122) { i++; continue; } // separator byte
  // Fast path: words of length <= 3 are counted by direct index without
  // hashing — three lookahead bytes decide. A byte past the end of the
  // buffer reads as 0, i.e. a separator, so a trailing word still counts.
  const c1 = i + 1 < n ? buf[i + 1] : 0;
  if (c1 < 97 || c1 > 122) { shortCounts[c - 97]++; i++; continue; }
  const c2 = i + 2 < n ? buf[i + 2] : 0;
  if (c2 < 97 || c2 > 122) {
    shortCounts[26 + (c - 97) * 26 + (c1 - 97)]++;
    i += 2;
    continue;
  }
  const c3 = i + 3 < n ? buf[i + 3] : 0;
  if (c3 < 97 || c3 > 122) {
    shortCounts[702 + ((c - 97) * 26 + (c1 - 97)) * 26 + (c2 - 97)]++;
    i += 3;
    continue;
  }
  const start = i;
  // Walk the word, folding bytes into the hash as we go. The multiplier is
  // the Knuth golden-ratio constant — deliberately none of the classic
  // hashes (FNV, djb2, sdbm, Murmur3 seed 0, mult-31/33/131), and exact
  // comparison makes the choice a performance detail only.
  let h = 0;
  do {
    h = Math.imul(h ^ c, 2654435761);
    i++;
    if (i >= n) break;
    c = buf[i];
  } while (c >= 97 && c <= 122);
  const len = i - start;

  // Long word (len >= 4 by construction): probe the table.
  if ((longDistinct + 1) * 2 > cap) growTable();
  let slot = h & mask;
  for (;;) {
    const o = offs[slot];
    if (o === -1) {
      offs[slot] = start;
      lens[slot] = len;
      cnts[slot] = 1;
      hashes[slot] = h;
      if (usedLen === used.length) {
        const bigger = new Int32Array(used.length * 2);
        bigger.set(used);
        used = bigger;
      }
      used[usedLen++] = slot;
      longDistinct++;
      break;
    }
    if (hashes[slot] === h && lens[slot] === len) {
      let same = true;
      for (let k = 0; k < len; k++) {
        if (buf[o + k] !== buf[start + k]) { same = false; break; }
      }
      if (same) {
        cnts[slot]++;
        break;
      }
    }
    slot = (slot + 1) & mask;
  }
}

// ---- bounded top-10 selection ----------------------------------------------
// topWords/topCounts stay sorted (count desc, word asc); at most 10 entries.
const topWords = [];
const topCounts = [];

function consider(word, count) {
  const size = topWords.length;
  if (size === 10) {
    const lastCount = topCounts[9];
    if (count < lastCount) return;
    if (count === lastCount && word >= topWords[9]) return;
  }
  let pos = size < 10 ? size : 9;
  while (pos > 0) {
    const pc = topCounts[pos - 1];
    if (pc > count || (pc === count && topWords[pos - 1] < word)) break;
    pos--;
  }
  if (size < 10) {
    topWords.splice(pos, 0, word);
    topCounts.splice(pos, 0, count);
  } else if (pos < 10) {
    topWords.splice(pos, 0, word);
    topCounts.splice(pos, 0, count);
    topWords.length = 10;
    topCounts.length = 10;
  }
}

// Short words: decode the word from its index only for real contenders.
// A cheap threshold skip avoids decoding when the board is already full of
// strictly higher counts.
for (let idx = 0; idx < SHORT_SLOTS; idx++) {
  const count = shortCounts[idx];
  if (count === 0) continue;
  if (topWords.length === 10 && count < topCounts[9]) continue;
  let word;
  if (idx < 26) {
    word = String.fromCharCode(97 + idx);
  } else if (idx < 702) {
    const v = idx - 26;
    word = String.fromCharCode(97 + ((v / 26) | 0), 97 + (v % 26));
  } else {
    const v = idx - 702;
    word = String.fromCharCode(
      97 + ((v / 676) | 0),
      97 + (((v / 26) | 0) % 26),
      97 + (v % 26)
    );
  }
  consider(word, count);
}

// Long words: slice the latin1 string only for contenders.
for (let u = 0; u < usedLen; u++) {
  const slot = used[u];
  const count = cnts[slot];
  if (topWords.length === 10 && count < topCounts[9]) continue;
  const word = buf.toString("latin1", offs[slot], offs[slot] + lens[slot]);
  consider(word, count);
}

// ---- write output ------------------------------------------------------------
let out = "";
for (let k = 0; k < topWords.length; k++) {
  out += topWords[k] + " " + topCounts[k] + "\n";
}
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outDir + "/" + id + ".out", out);
