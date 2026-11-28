const KEEP = 0;
const DELETE = 1;
const INSERT = 2;
const CONTEXT = 3;

const OP_KEEP = '=';
const OP_DELETE = '-';
const OP_INSERT = '+';

export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }

  const intern = new Map();
  // Each interned line is stored in its final patch form: a bare final line already has its extra newline and "%".
  // The output path can then emit it with a single concatenation and no per-line formatting call.
  const shownOf = [];

  function tokenize(text) {
    const parts = text.split('\n');
    const last = parts.length - 1;
    const tail = parts[last] !== '';
    const ids = new Int32Array(last + (tail ? 1 : 0));
    let at = 0;
    for (let i = 0; i < last; i++) {
      const line = parts[i] + '\n';
      let id = intern.get(line);
      if (id === undefined) {
        id = shownOf.length;
        intern.set(line, id);
        shownOf.push(line.charCodeAt(line.length - 1) === 10 ? line : line + '\n%\n');
      }
      ids[at++] = id;
    }
    if (tail) {
      const line = parts[last];
      let id = intern.get(line);
      if (id === undefined) {
        id = shownOf.length;
        intern.set(line, id);
        shownOf.push(line + '\n%\n');
      }
      ids[at] = id;
    }
    return ids;
  }

  const a = tokenize(input.old);
  const b = tokenize(input.new);
  const n = a.length;
  const m = b.length;

  // The longest common prefix, then the longest common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;

  const aBase = prefix;
  const bBase = prefix;
  const aLen = n - prefix - suffix;
  const bLen = m - prefix - suffix;
  // The last index a snake can consume; hoisted out of the d/k loop's inner conditions.
  const aLast = aLen - 1;
  const bLast = bLen - 1;

  const kinds = [];
  const counts = [];
  if (prefix > 0) {
    kinds.push(KEEP);
    counts.push(prefix);
  }

  // Myers's greedy search on the middle. V holds oldPos + 1; seen holds the step that wrote each diagonal.
  const maxEdit = aLen + bLen;
  const offset = maxEdit + 1;
  const V = new Int32Array(2 * maxEdit + 3);
  const seen = new Int32Array(2 * maxEdit + 3).fill(-1);
  const choices = [];

  let x = -1;
  let y = -1;
  while (x < aLast && y < bLast && a[aBase + x + 1] === b[bBase + y + 1]) {
    x++;
    y++;
  }
  if (x >= 0) {
    kinds.push(KEEP);
    counts.push(x + 1);
  }
  const startX = x;
  const startY = y;
  V[offset] = x + 1;
  seen[offset] = 0;

  let dEnd = 0;
  let cellEnd = 0;
  if (x >= aLast && y >= bLast) {
    // The whole middle is one common snake (possibly empty).
  } else {
    search: for (let d = 1; d <= maxEdit; d++) {
      const prev = d - 1;
      const row = new Uint8Array((d + 8) >> 3);
      choices[d] = row;
      // cell is (k + d) >> 1; k steps by two, so the cell index just walks up from zero.
      let cell = 0;
      for (let k = -d; k <= d; k += 2, cell++) {
        const here = offset + k;
        const left = here - 1;
        const right = here + 1;
        // Each V/seen slot is read once. Deletion's oldPos is V[left]; insertion's is V[right] - 1.
        const fromLeft = seen[left] === prev;
        const fromRight = seen[right] === prev;
        const vLeft = fromLeft ? V[left] : 0;
        const vRight = fromRight ? V[right] - 1 : 0;
        const canRemove = fromLeft && vLeft < aLen;
        const canAdd = fromRight && vRight - k < bLen;
        if (!canRemove && !canAdd) {
          // An unreached cell keeps its older seen label. Diagonals are written only on alternating
          // steps, so that label can never equal the next step's "prev" and be mistaken for a path.
          continue;
        }
        let del;
        if (canRemove && (!canAdd || vLeft >= vRight)) {
          del = true;
          x = vLeft;
          y = x - k;
        } else {
          del = false;
          x = vRight;
          y = x - k;
        }
        if (!del) row[cell >> 3] |= 1 << (cell & 7);
        while (x < aLast && y < bLast && a[aBase + x + 1] === b[bBase + y + 1]) {
          x++;
          y++;
        }
        V[here] = x + 1;
        seen[here] = d;
        if (x >= aLast && y >= bLast) {
          dEnd = d;
          cellEnd = cell;
          break search;
        }
      }
    }
  }

  if (dEnd > 0) {
    // Backtrack the choice bits, then replay the path forward, recomputing every snake.
    const moves = new Uint8Array(dEnd + 1);
    let cell = cellEnd;
    for (let d = dEnd; d >= 1; d--) {
      const row = choices[d];
      const bit = (row[cell >> 3] >> (cell & 7)) & 1;
      moves[d] = bit;
      // A deletion arrived from one cell left; an insertion arrived from the same cell index.
      if (bit === 0) cell--;
    }

    x = startX;
    y = startY;
    for (let d = 1; d <= dEnd; d++) {
      const move = moves[d];
      const kind = move === 0 ? DELETE : INSERT;
      if (move === 0) x++;
      else y++;

      const last = kinds.length - 1;
      if (last >= 0 && kinds[last] === kind) counts[last]++;
      else {
        kinds.push(kind);
        counts.push(1);
      }

      const before = x;
      while (x < aLast && y < bLast && a[aBase + x + 1] === b[bBase + y + 1]) {
        x++;
        y++;
      }
      const common = x - before;
      if (common > 0) {
        const lastKeep = kinds.length - 1;
        if (lastKeep >= 0 && kinds[lastKeep] === KEEP) counts[lastKeep] += common;
        else {
          kinds.push(KEEP);
          counts.push(common);
        }
      }
    }
  }

  if (suffix > 0) {
    kinds.push(KEEP);
    counts.push(suffix);
  }

  // Consecutive edit runs at the same position are one change; deletions are listed before insertions.
  const chO = [];
  const chP = [];
  const chDel = [];
  const chIns = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (let i = 0; i < kinds.length; i++) {
    const count = counts[i];
    const kind = kinds[i];
    if (kind === KEEP) {
      o += count;
      p += count;
      continue;
    }
    let c = chO.length - 1;
    if (c < 0 || chO[c] + chDel[c] !== o || chP[c] + chIns[c] !== p) {
      c = chO.length;
      chO.push(o);
      chP.push(p);
      chDel.push(0);
      chIns.push(0);
    }
    if (kind === DELETE) {
      chDel[c] += count;
      o += count;
      deleted += count;
    } else {
      chIns[c] += count;
      p += count;
      inserted += count;
    }
  }

  // Change runs at most 2 * CONTEXT kept lines apart share a hunk. Flat start/end arrays avoid one
  // intermediate array per hunk in the assembly path.
  const hFirst = [];
  const hLast = [];
  let hCount = 0;
  for (let c = 0; c < chO.length; c++) {
    if (c > 0 && chO[c] - (chO[c - 1] + chDel[c - 1]) <= 2 * CONTEXT) hLast[hCount - 1] = c;
    else {
      hFirst[hCount] = c;
      hLast[hCount] = c;
      hCount++;
    }
  }

  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hCount} deleted=${deleted} inserted=${inserted}\n`];
  for (let h = 0; h < hCount; h++) {
    const first = hFirst[h];
    const lastChange = hLast[h];
    const firstO = chO[first];
    const lastO = chO[lastChange];
    const lastDels = chDel[lastChange];
    const oldStart = firstO > CONTEXT ? firstO - CONTEXT : 0;
    const newStart = chP[first] - (firstO - oldStart);
    const remaining = n - (lastO + lastDels);
    const after = remaining < CONTEXT ? remaining : CONTEXT;
    const oldEnd = lastO + lastDels + after;
    const newEnd = chP[lastChange] + chIns[lastChange] + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);

    let at = oldStart;
    for (let c = first; c <= lastChange; c++) {
      const co = chO[c];
      const cp = chP[c];
      const dels = chDel[c];
      const ins = chIns[c];
      while (at < co) out.push(OP_KEEP + shownOf[a[at++]]);
      for (let i = 0; i < dels; i++) out.push(OP_DELETE + shownOf[a[co + i]]);
      for (let i = 0; i < ins; i++) out.push(OP_INSERT + shownOf[b[cp + i]]);
      at = co + dels;
    }
    while (at < oldEnd) out.push(OP_KEEP + shownOf[a[at++]]);
  }
  return out.join('');
}
