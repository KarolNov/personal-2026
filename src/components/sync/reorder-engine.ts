// The logic behind the <ReorderPlayground> demos: a short to-do list, reordered by two clients
// through a server, stored two different ways. Kept free of DOM code, like ./clip-engine.ts, so
// each data model reads on its own and both sit behind one interface.

export type ClientId = 'alice' | 'bob';
export type Replica = ClientId | 'server';
export const CLIENTS: ClientId[] = ['alice', 'bob'];

/** What a person did: dragged a card to a new index, ticked one, or added one at an index. */
export type Gesture =
  | { kind: 'move'; id: string; to: number }
  | { kind: 'tick'; id: string }
  | { kind: 'add'; label: string; at: number };

/**
 * One card as the playground draws it. `id` is what the UI tracks across renders (a moved card in
 * the naive list is a new element, so it gets a new id). `label` is what a person reads. `meta` is
 * what's stored for its position, shown under the card.
 */
export type Card = { id: string; label: string; done: boolean; meta: string; by?: ClientId | 'seed'; clash?: boolean };

export type LogEntry = { by: ClientId; text: string; changed?: boolean };
export type Message = { label: string; from?: ClientId; payload: unknown };

export interface Strategy {
  cards(who: Replica): Card[];
  /** The id of the card a person means by `label`, as this copy shows it: the first one, if there are two. */
  find(who: Replica, label: string): string | undefined;
  gesture(who: ClientId, g: Gesture): Message[];
  serverReceive(from: ClientId, msg: Message): { log?: LogEntry; out: { to: ClientId; msg: Message }[] };
  clientReceive(who: ClientId, msg: Message): void;
}

const NAME: Record<ClientId, string> = { alice: 'Alice', bob: 'Bob' };
const other = (c: ClientId): ClientId => (c === 'alice' ? 'bob' : 'alice');
const SEED = ['Design', 'Build', 'Test', 'Ship', 'Celebrate'];

// Every write carries a Lamport clock; the higher clock wins, and a tie goes to the higher client.
// Same rule as the clip demos in part two.
type Stamp = { clock: number; by: ClientId | 'seed' };
const RANK = { seed: 0, alice: 1, bob: 2 };
const newer = (a: Stamp, b: Stamp) => a.clock > b.clock || (a.clock === b.clock && RANK[a.by] > RANK[b.by]);
const short = (s: Stamp) => `${s.clock}${s.by === 'seed' ? '' : s.by[0].toUpperCase()}`;

const without = <T>(list: T[], i: number) => list.filter((_, j) => j !== i);

// ---------------------------------------------------------------------------------------------
// A list CRDT, the kind behind Y.Array, Automerge lists and Loro's List. Every element has a
// unique id and remembers the element it was inserted after. Siblings inserted after the same
// element are ordered newest first, so every copy builds the same list from the same elements.
// Deleting leaves a tombstone. There's no move: you delete the element and insert a copy.

type Elem = { id: string; stamp: Stamp; after: string | null; label: string; done: Stamp & { value: boolean }; deleted: boolean };
type ListOp =
  | { type: 'ins'; elem: Elem }
  | { type: 'del'; id: string }
  | { type: 'tick'; id: string; done: Stamp & { value: boolean } };

export function naive(): Strategy {
  const seed = () => {
    const elems = new Map<string, Elem>();
    let prev: string | null = null;
    SEED.forEach((label, i) => {
      const id = `s${i}`;
      elems.set(id, { id, stamp: { clock: 0, by: 'seed' }, after: prev, label, done: { clock: 0, by: 'seed', value: false }, deleted: false });
      prev = id;
    });
    return { elems, clock: 0 };
  };
  type Doc = ReturnType<typeof seed>;
  const docs: Record<Replica, Doc> = { alice: seed(), bob: seed(), server: seed() };

  /** Walk the elements in list order, tombstones included. */
  const walk = (d: Doc): Elem[] => {
    const children = new Map<string | null, Elem[]>();
    for (const e of d.elems.values()) {
      const key = e.after != null && d.elems.has(e.after) ? e.after : null;
      children.set(key, [...(children.get(key) ?? []), e]);
    }
    const out: Elem[] = [];
    const visit = (key: string | null) => {
      const kids = (children.get(key) ?? []).sort((a, b) => (newer(a.stamp, b.stamp) ? -1 : 1));
      for (const k of kids) {
        out.push(k);
        visit(k.id);
      }
    };
    visit(null);
    return out;
  };
  const visible = (d: Doc) => walk(d).filter((e) => !e.deleted);

  const apply = (d: Doc, ops: ListOp[]) => {
    const lost: string[] = [];
    for (const op of ops) {
      if (op.type === 'ins') {
        d.clock = Math.max(d.clock, op.elem.stamp.clock);
        if (!d.elems.has(op.elem.id)) d.elems.set(op.elem.id, structuredClone(op.elem));
      } else if (op.type === 'del') {
        const e = d.elems.get(op.id);
        if (e) e.deleted = true;
      } else {
        d.clock = Math.max(d.clock, op.done.clock);
        const e = d.elems.get(op.id);
        if (!e) continue;
        if (newer(op.done, e.done)) e.done = { ...op.done };
        // The tick landed, but on an element nobody can see any more.
        if (e.deleted) lost.push(e.label);
      }
    }
    return lost;
  };

  const describe = (ops: ListOp[], d: Doc) => {
    const ins = ops.find((o) => o.type === 'ins') as Extract<ListOp, { type: 'ins' }> | undefined;
    const del = ops.find((o) => o.type === 'del') as Extract<ListOp, { type: 'del' }> | undefined;
    const tick = ops.find((o) => o.type === 'tick') as Extract<ListOp, { type: 'tick' }> | undefined;
    if (tick) return `tick ${d.elems.get(tick.id)?.label ?? '?'}`;
    if (ins && del) return `del ${ins.elem.label} · ins ${ins.elem.label}`;
    if (ins) return `ins ${ins.elem.label}`;
    return 'del';
  };

  return {
    cards(who) {
      const list = visible(docs[who]);
      const count = new Map<string, number>();
      for (const e of list) count.set(e.label, (count.get(e.label) ?? 0) + 1);
      return list.map((e) => ({
        id: e.id,
        label: e.label,
        done: e.done.value,
        meta: e.stamp.by === 'seed' ? `id ${e.id}` : `id ${short(e.stamp)}`,
        by: e.stamp.by,
        clash: (count.get(e.label) ?? 0) > 1,
      }));
    },
    find: (who, label) => visible(docs[who]).find((e) => e.label === label)?.id,
    gesture(who, g) {
      const d = docs[who];
      const list = visible(d);
      const ops: ListOp[] = [];
      if (g.kind === 'tick') {
        const e = d.elems.get(g.id);
        if (!e) return [];
        ops.push({ type: 'tick', id: g.id, done: { clock: ++d.clock, by: who, value: !e.done.value } });
      } else {
        // Moving is deleting the element and inserting a copy of it after its new neighbour.
        const from = g.kind === 'move' ? list.findIndex((e) => e.id === g.id) : -1;
        if (g.kind === 'move' && (from < 0 || from === g.to)) return [];
        const rest = from >= 0 ? without(list, from) : list;
        const at = g.kind === 'move' ? g.to : g.at;
        const after = at > 0 ? rest[at - 1].id : null;
        const src = from >= 0 ? list[from] : undefined;
        const stamp: Stamp = { clock: ++d.clock, by: who };
        if (src) ops.push({ type: 'del', id: src.id });
        ops.push({
          type: 'ins',
          elem: {
            id: `${stamp.clock}${who[0].toUpperCase()}`,
            stamp,
            after,
            label: src?.label ?? (g as { label: string }).label,
            done: src ? { ...src.done } : { clock: 0, by: 'seed', value: false },
            deleted: false,
          },
        });
      }
      apply(d, ops);
      return [{ label: describe(ops, d), payload: ops }];
    },
    serverReceive(from, msg) {
      const ops = msg.payload as ListOp[];
      const label = msg.label;
      const lost = apply(docs.server, ops);
      const list = visible(docs.server);
      const dupes = [...new Set(list.map((e) => e.label).filter((l, i, all) => all.indexOf(l) !== i))];
      let text = `${NAME[from]}: ${label} stored`;
      if (lost.length) text = `${NAME[from]}: tick ${lost[0]} landed on a deleted copy`;
      else if (dupes.length) text = `${NAME[from]}: ${label} → ${dupes[0]} is in the list twice`;
      return { log: { by: from, text, changed: lost.length > 0 || dupes.length > 0 }, out: [{ to: other(from), msg }] };
    },
    clientReceive(who, msg) {
      apply(docs[who], msg.payload as ListOp[]);
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Fractional indexing. Each card is a record with a `pos` key and a `done` flag, each its own
// last-write-wins register, like fields in a Y.Map. The list is the cards sorted by `pos`. Moving
// a card writes one new `pos` between its new neighbours, so two moves of the same card collide on
// one field and one of them wins. There is never a second copy.

/** The alphabet keys are written in. Keys compare as plain strings, so these must be in ASCII order. */
export const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';

/**
 * A key strictly between `a` and `b`, reading each as the digits after "0.". `''` is the start of
 * the list and `null` the end. Keys never end in "0", so there's always room on both sides.
 * Same idea as David Greenspan's algorithm in rocicorp/fractional-indexing, without the integer part.
 */
export function between(a: string, b: string | null): string {
  if (b !== null && a >= b) throw new Error(`${a} is not before ${b}`);
  if (b !== null) {
    // Copy the shared prefix, then find room after it.
    let n = 0;
    while ((a[n] ?? '0') === b[n]) n++;
    if (n > 0) return b.slice(0, n) + between(a.slice(n), b.slice(n));
  }
  const lo = a ? DIGITS.indexOf(a[0]) : 0;
  const hi = b !== null ? DIGITS.indexOf(b[0]) : DIGITS.length;
  if (hi - lo > 1) return DIGITS[Math.round((lo + hi) / 2)];
  // The first digits are neighbours: take b's first digit if b has more after it…
  if (b !== null && b.length > 1) return b.slice(0, 1);
  // …otherwise keep a's first digit and look for room in the rest of a.
  return DIGITS[lo] + between(a.slice(1), null);
}

/**
 * `between`, plus a suffix that makes the key unlikely or unable to match another client's: the
 * client's id, some random characters ("jitter"), or both.
 */
export function betweenWith(a: string, b: string | null, suffix: string): string {
  let m = between(a, b);
  if (!suffix) return m;
  // Appending makes the key a little bigger. If that pushes it past b, look closer to a.
  while (b !== null && m + suffix >= b) m = between(a, m);
  return m + suffix;
}

/** Two random characters. The last one is never "0", so the key never ends in "0". */
export const jitter = (random = Math.random) =>
  DIGITS[Math.floor(random() * DIGITS.length)] + DIGITS[1 + Math.floor(random() * (DIGITS.length - 1))];

type Reg<V> = { value: V; stamp: Stamp };
type Rec = { id: string; label: string; pos: Reg<string>; done: Reg<boolean> };
type MapOp =
  | { type: 'add'; rec: Rec }
  | { type: 'set'; id: string; field: 'pos' | 'done'; value: string | boolean; stamp: Stamp };

export function fractional(opts: { clientId: () => boolean; jitter: () => boolean }): Strategy {
  const KEYS = ['5', 'a', 'f', 'k', 'p'];
  const seed = () => {
    const recs = new Map<string, Rec>();
    SEED.forEach((label, i) => {
      const id = label.toLowerCase();
      recs.set(id, { id, label, pos: { value: KEYS[i], stamp: { clock: 0, by: 'seed' } }, done: { value: false, stamp: { clock: 0, by: 'seed' } } });
    });
    return { recs, clock: 0 };
  };
  type Doc = ReturnType<typeof seed>;
  const docs: Record<Replica, Doc> = { alice: seed(), bob: seed(), server: seed() };

  // Sort by key. Two cards can end up with the same key; the id breaks the tie so every copy
  // still agrees on the order.
  const sorted = (d: Doc) =>
    [...d.recs.values()].sort((x, y) => (x.pos.value < y.pos.value ? -1 : x.pos.value > y.pos.value ? 1 : x.id < y.id ? -1 : 1));

  const apply = (d: Doc, ops: MapOp[]) => {
    let won = 0;
    for (const op of ops) {
      if (op.type === 'add') {
        d.clock = Math.max(d.clock, op.rec.pos.stamp.clock);
        if (!d.recs.has(op.rec.id)) d.recs.set(op.rec.id, structuredClone(op.rec));
        won++;
        continue;
      }
      d.clock = Math.max(d.clock, op.stamp.clock);
      const r = d.recs.get(op.id);
      if (!r) continue;
      const reg = r[op.field] as Reg<string | boolean>;
      if (newer(op.stamp, reg.stamp)) {
        (r[op.field] as Reg<string | boolean>) = { value: op.value, stamp: op.stamp };
        won++;
      }
    }
    return won;
  };

  const describe = (op: MapOp, d: Doc) =>
    op.type === 'add'
      ? `add ${op.rec.label} @ ${op.rec.pos.value}`
      : op.field === 'pos'
        ? `${d.recs.get(op.id)?.label} pos ${op.value}`
        : `${d.recs.get(op.id)?.label} done ${op.value ? '✓' : '✗'}`;

  return {
    cards(who) {
      const list = sorted(docs[who]);
      const keys = list.map((r) => r.pos.value);
      return list.map((r) => ({
        id: r.id,
        label: r.label,
        done: r.done.value,
        meta: `pos ${r.pos.value}`,
        by: r.pos.stamp.by,
        clash: keys.filter((k) => k === r.pos.value).length > 1,
      }));
    },
    find: (who, label) => sorted(docs[who]).find((r) => r.label === label)?.id,
    gesture(who, g) {
      const d = docs[who];
      const list = sorted(d);
      const stamp: Stamp = { clock: ++d.clock, by: who };
      let op: MapOp;
      if (g.kind === 'tick') {
        const r = d.recs.get(g.id);
        if (!r) return [];
        op = { type: 'set', id: g.id, field: 'done', value: !r.done.value, stamp };
      } else {
        const from = g.kind === 'move' ? list.findIndex((r) => r.id === g.id) : -1;
        if (g.kind === 'move' && (from < 0 || from === g.to)) return [];
        const rest = from >= 0 ? without(list, from) : list;
        const at = g.kind === 'move' ? g.to : g.at;
        const lo = at > 0 ? rest[at - 1].pos.value : '';
        // Two cards with the same key leave no room between them, so skip past any that tie with lo.
        const hi = rest.slice(at).find((r) => r.pos.value > lo)?.pos.value ?? null;
        const key = betweenWith(lo, hi, (opts.clientId() ? who[0] : '') + (opts.jitter() ? jitter() : ''));
        op =
          g.kind === 'move'
            ? { type: 'set', id: g.id, field: 'pos', value: key, stamp }
            : {
                type: 'add',
                rec: { id: `${g.label.toLowerCase()}`, label: g.label, pos: { value: key, stamp }, done: { value: false, stamp } },
              };
      }
      apply(d, [op]);
      return [{ label: describe(op, d), payload: [op] }];
    },
    serverReceive(from, msg) {
      const ops = msg.payload as MapOp[];
      const won = apply(docs.server, ops);
      const list = sorted(docs.server);
      const keys = list.map((r) => r.pos.value);
      const clash = keys.find((k, i) => keys.indexOf(k) !== i);
      let text = won ? `${NAME[from]}: ${msg.label} stored` : `${NAME[from]}: ${msg.label} lost to a newer write`;
      if (clash) text = `${NAME[from]}: ${msg.label} → two cards at pos ${clash}`;
      return { log: { by: from, text, changed: !won || !!clash }, out: [{ to: other(from), msg }] };
    },
    clientReceive(who, msg) {
      apply(docs[who], msg.payload as MapOp[]);
    },
  };
}

export type Mode = 'naive' | 'fractional';

/** Scripted situations, the same in both demos, so the two models can be compared side by side. */
export const SCENARIOS: Record<string, { label: string; alice: { label: string; g: (id: string) => Gesture }; bob: { label: string; g: (id: string) => Gesture } }> = {
  bothMove: {
    label: 'Both move Test',
    alice: { label: 'Test', g: (id) => ({ kind: 'move', id, to: 0 }) },
    bob: { label: 'Test', g: (id) => ({ kind: 'move', id, to: 4 }) },
  },
  moveTick: {
    label: 'Move + tick',
    alice: { label: 'Test', g: (id) => ({ kind: 'move', id, to: 0 }) },
    bob: { label: 'Test', g: (id) => ({ kind: 'tick', id }) },
  },
  bothAdd: {
    label: 'Both add after Design',
    alice: { label: '', g: () => ({ kind: 'add', label: 'Review', at: 1 }) },
    bob: { label: '', g: () => ({ kind: 'add', label: 'Docs', at: 1 }) },
  },
};
