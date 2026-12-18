// Fastest Bulk IBAN Checksum Validator (Node, program/v1).
//
// Single pass over the input Buffer, no per-line allocation and no
// second pass: bytes are folded through a 256-entry table (spaces
// dropped, a-z uppercased), shape is checked by a class table
// ([A-Z]{2}[0-9]{2}[A-Z0-9]+, stripped length 15..34), and the
// mod-97 checksum is accumulated speculatively as characters arrive.
// Because the checksum order is chars[4..] followed by chars[0..4],
// the first four folded bytes are stashed and stepped at line end.
// One unified step table TSTEP[rem*128 + byte] covers both cases:
// digits step rem*10+d, letters expand to two digits (10..35) and
// step rem*100+v, anything else is a no-op (the line is INVALID
// anyway). Output bytes go into a growing Buffer directly.
//
// I/O: /input/<id>.in -> /output/<id>.out when /input holds .in files
// (output dir overridable via MAKEFUN_OUTPUT_DIR), else stdin -> stdout.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const FOLD = new Uint8Array(256); // 0 = strip, else folded byte
const CLS = new Uint8Array(256);  // 1 = digit, 2 = letter, 0 = other
for (let c = 0; c < 256; c++) FOLD[c] = c;
FOLD[32] = 0; FOLD[9] = 0; FOLD[13] = 0;
for (let c = 97; c <= 122; c++) FOLD[c] = c - 32;
for (let c = 48; c <= 57; c++) CLS[c] = 1;
for (let c = 65; c <= 90; c++) CLS[c] = 2;

const TSTEP = new Uint8Array(97 * 128);
for (let r = 0; r < 97; r++) {
  for (let c = 0; c < 128; c++) {
    TSTEP[r * 128 + c] =
      c >= 48 && c <= 57 ? (r * 10 + (c - 48)) % 97 :
      c >= 65 && c <= 90 ? (r * 100 + (c - 55)) % 97 : r;
  }
}

function run(buf) {
  let out = Buffer.allocUnsafe(Math.max(1024, buf.length >> 1));
  let op = 0;
  const n = buf.length;
  let i = 0;
  while (i < n) {
    let len = 0;
    let ok = 1;
    let rem = 0;
    let h0 = 0, h1 = 0, h2 = 0, h3 = 0;
    while (i < n) {
      const c = buf[i++];
      if (c === 10) break;
      const f = FOLD[c];
      if (f === 0) continue;
      const pos = len++;
      if (pos < 4) {
        if (pos === 0) h0 = f; else if (pos === 1) h1 = f;
        else if (pos === 2) h2 = f; else h3 = f;
        ok &= pos < 2 ? CLS[f] === 2 : CLS[f] === 1;
      } else {
        ok &= CLS[f] !== 0;
        rem = TSTEP[(rem << 7) + (f & 127)];
      }
    }
    if (len === 0 && i >= n) break; // trailing newline: no extra line
    let valid = false;
    if (ok && len >= 15 && len <= 34) {
      rem = TSTEP[(rem << 7) + h0];
      rem = TSTEP[(rem << 7) + h1];
      rem = TSTEP[(rem << 7) + h2];
      rem = TSTEP[(rem << 7) + h3];
      valid = rem === 1;
    }
    if (op + 16 > out.length) {
      const bigger = Buffer.allocUnsafe(out.length * 2);
      out.copy(bigger, 0, 0, op);
      out = bigger;
    }
    if (CLS[h0] === 2 && CLS[h1] === 2) {
      out[op++] = h0; out[op++] = h1;
    } else {
      out[op++] = 88; out[op++] = 88; // XX
    }
    if (valid) {
      out[op++] = 32; out[op++] = 86; out[op++] = 65; out[op++] = 76;
      out[op++] = 73; out[op++] = 68; out[op++] = 10; // " VALID\n"
    } else {
      out[op++] = 32; out[op++] = 73; out[op++] = 78; out[op++] = 86;
      out[op++] = 65; out[op++] = 76; out[op++] = 73; out[op++] = 68;
      out[op++] = 10; // " INVALID\n"
    }
  }
  return out.subarray(0, op);
}

let inputs = [];
try {
  inputs = readdirSync('/input').filter((f) => f.endsWith('.in')).sort();
} catch { inputs = []; }

if (inputs.length > 0) {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  mkdirSync(outDir, { recursive: true });
  for (const f of inputs) {
    const id = f.slice(0, -3);
    writeFileSync(`${outDir}/${id}.out`, run(readFileSync(`/input/${f}`)));
  }
} else {
  process.stdout.write(run(readFileSync(0)));
}
