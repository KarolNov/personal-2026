// The logic behind the <UndoPlayground> demos: three sticky notes on a small canvas, edited by two
// clients through a server, each person with undo and redo. Kept free of DOM code, like
// ./reorder-engine.ts, so the two ways of keeping history read on their own.
//
// Every note is a record of last-write-wins fields (text, colour, position, deleted), like a Y.Map.
// Undo never rewinds the document: it writes the old values back as new edits, with a new clock,
// and those edits sync like any other.

export type ClientId = 'alice' | 'bob';
export type Replica = ClientId | 'server';
export const CLIENTS: ClientId[] = ['alice', 'bob'];
export const NAME: Record<ClientId, string> = { alice: 'Alice', bob: 'Bob' };
const other = (c: ClientId): ClientId => (c === 'alice' ? 'bob' : 'alice');

export const COLOURS = ['yellow', 'pink', 'blue'] as const;
export type Colour = (typeof COLOURS)[number];
export type Field = 'text' | 'colour' | 'pos' | 'deleted';
/** Positions are "x,y", each 0–1 across the room the canvas leaves for a note. */
type Value = string | boolean;
export const pos = (x: number, y: number) => `${x.toFixed(3)},${y.toFixed(3)}`;
export const xy = (p: string) => p.split(',').map(Number) as [number, number];

/**
 * `shared`: one history for the whole document, the way a single-player editor keeps it. Undo
 * takes back the last step anyone made.
 * `local`: each person has their own history of their own steps.
 */
export type Mode = 'shared' | 'local';

// Same clock rule as the other demos in this series: the higher clock wins, a tie goes to the
// higher client.
type Stamp = { clock: number; by: ClientId | 'seed' };
const RANK = { seed: 0, alice: 1, bob: 2 };
/** A step is named after its first write, so every copy calls it the same thing. */
const keyOf = (s: Stamp) => `${s.by}${s.clock}`;
const newer = (a: Stamp, b: Stamp) => a.clock > b.clock || (a.clock === b.clock && RANK[a.by] > RANK[b.by]);

type Reg<V> = { value: V; stamp: Stamp };
type Note = { id: string; text: Reg<string>; colour: Reg<Colour>; pos: Reg<string>; deleted: Reg<boolean> };

/** One field changed: `before` is what was there when the change was made, `after` what it wrote. */
type Change = { id: string; field: Field; before: Value; after: Value };
/**
 * One undo step: everything one gesture changed. A drag is many position writes; with grouping on,
 * they all land in one step, the way Liveblocks' history.pause() and resume() work.
 */
type Step = { key: string; by: ClientId; group?: string; changes: Change[] };

/** What goes over the wire: field writes, and, in shared mode, which history step they take back. */
type Op = { id: string; field: Field; value: Value; stamp: Stamp };
type Payload = { ops: Op[]; group?: string; pops?: string; undo?: boolean };

export type Action =
  | { kind: 'set'; id: string; field: Field; value: Value; group?: string }
  | { kind: 'undo' }
  | { kind: 'redo' };

export type NoteView = { id: string; text: string; colour: Colour; pos: string; deleted: boolean; by: ClientId | 'seed' };
export type StepView = { key: string; by: ClientId; label: string };
export type LogEntry = { by: ClientId; text: string; changed?: boolean };
export type Message = { label: string; from?: ClientId; payload: Payload };

export interface Engine {
  notes(who: Replica): NoteView[];
  /** This person's undo and redo stacks, newest last, as the playground draws them. */
  history(who: ClientId): { undo: StepView[]; redo: StepView[] };
  /** What a person did. Returns the message to send, if any, and a note to show them, if any. */
  act(who: ClientId, a: Action): { msg?: Message; note?: string; warn?: boolean };
  serverReceive(from: ClientId, msg: Message): { log: LogEntry; to: ClientId };
  clientReceive(who: ClientId, msg: Message): void;
}

const SEED: [string, string, Colour, string][] = [
  ['a', 'Kickoff', 'yellow', pos(0.03, 0.08)],
  ['b', 'Roadmap', 'blue', pos(0.97, 0.92)],
  ['c', 'Retro', 'yellow', pos(0.97, 0.08)],
];
export const NOTE_IDS = SEED.map(([id]) => id);

const ID = (id: string) => id.toUpperCase();
const FIELD: Record<Field, string> = { text: 'text', colour: 'colour', pos: 'move', deleted: 'delete' };
const show = (field: Field, v: Value) =>
  field === 'deleted' ? (v ? 'deleted' : 'restored') : field === 'text' ? `“${v}”` : field === 'pos' ? 'moved' : String(v);
/** A step's name in the history: "A colour", "B move ×12", "C delete". */
const name = (s: Step) => {
  const c = s.changes[0];
  const what = c.field === 'deleted' ? (c.after ? 'delete' : 'restore') : FIELD[c.field];
  return `${ID(c.id)} ${what}`;
};
/** The short label a message carries on the wire. */
const pill = (c: { id: string; field: Field; value: Value }, undo?: 'undo' | 'redo') => {
  const what =
    c.field === 'deleted' ? `${c.value ? 'del' : 'restore'} ${ID(c.id)}` : c.field === 'colour' ? `${ID(c.id)} ${c.value}` : `${ID(c.id)} ${FIELD[c.field]}`;
  return undo ? `${undo} · ${what}` : what;
};

export function engine(opts: { mode: Mode; skipIfChanged: () => boolean; groupDrags: () => boolean }): Engine {
  const seed = () => {
    const notes = new Map<string, Note>();
    const s: Stamp = { clock: 0, by: 'seed' };
    for (const [id, text, colour, p] of SEED)
      notes.set(id, { id, text: { value: text, stamp: s }, colour: { value: colour, stamp: s }, pos: { value: p, stamp: s }, deleted: { value: false, stamp: s } });
    // `log` is the shared history: every step this copy has seen, in the order it saw them.
    return { notes, clock: 0, log: [] as Step[] };
  };
  type Doc = ReturnType<typeof seed>;
  const docs: Record<Replica, Doc> = { alice: seed(), bob: seed(), server: seed() };
  // Each person's own undo and redo stacks. In shared mode, undo comes from the log instead.
  const stacks: Record<ClientId, { undo: Step[]; redo: Step[] }> = { alice: { undo: [], redo: [] }, bob: { undo: [], redo: [] } };

  const reg = (n: Note, f: Field) => n[f] as Reg<Value>;

  /** Add changes to a history, merging into the top step if they're the same gesture. */
  const record = (list: Step[], by: ClientId, changes: Change[], key: string, group?: string) => {
    const top = list[list.length - 1];
    if (group && top && top.group === group && top.by === by) {
      for (const c of changes) {
        const same = top.changes.find((t) => t.id === c.id && t.field === c.field);
        // Keep the first "before": undoing the drag puts the note back where the drag started.
        if (same) same.after = c.after;
        else top.changes.push({ ...c });
      }
      return top;
    }
    const step: Step = { key, by, group, changes: changes.map((c) => ({ ...c })) };
    list.push(step);
    return step;
  };

  /** Write ops to a copy. Returns the changes that won; older writes lose to newer ones. */
  const apply = (d: Doc, p: Payload): Change[] => {
    if (p.pops) d.log = d.log.filter((s) => s.key !== p.pops);
    const won: Change[] = [];
    for (const op of p.ops) {
      d.clock = Math.max(d.clock, op.stamp.clock);
      const n = d.notes.get(op.id);
      if (!n) continue;
      const r = reg(n, op.field);
      if (!newer(op.stamp, r.stamp)) continue;
      won.push({ id: op.id, field: op.field, before: r.value, after: op.value });
      (n[op.field] as Reg<Value>) = { value: op.value, stamp: op.stamp };
    }
    const by = p.ops[0]?.stamp.by;
    // An undo doesn't go on the shared history; it took something off it.
    if (won.length && !p.pops && by && by !== 'seed') {
      record(d.log, by, won, keyOf(p.ops[0].stamp), p.group);
    }
    return won;
  };

  const step = (who: ClientId, dir: 'undo' | 'redo'): ReturnType<Engine['act']> => {
    const d = docs[who];
    const mine = stacks[who];
    const from = opts.mode === 'shared' && dir === 'undo' ? d.log : mine[dir];
    const s = from[from.length - 1];
    if (!s) return { note: `Nothing to ${dir}` };

    // Has anyone else written to these fields since this step?
    let since: ClientId | undefined;
    for (const c of s.changes) {
      const r = reg(d.notes.get(c.id)!, c.field);
      if (r.value !== c.after && r.stamp.by !== who && r.stamp.by !== 'seed') since = r.stamp.by;
    }
    from.pop();
    if (since && opts.mode === 'local' && opts.skipIfChanged()) {
      // Leave their value alone and drop the step.
      return { note: `Skipped ${name(s)}: ${NAME[since]} changed it since`, warn: true };
    }

    // Write every "before" back, newest change first, as one new edit.
    const ops: Op[] = [];
    const inverse: Change[] = [];
    for (const c of [...s.changes].reverse()) {
      const current = reg(d.notes.get(c.id)!, c.field).value;
      ops.push({ id: c.id, field: c.field, value: c.before, stamp: { clock: ++d.clock, by: who } });
      inverse.push({ id: c.id, field: c.field, before: current, after: c.before });
    }
    const payload: Payload = { ops, undo: true, pops: opts.mode === 'shared' && dir === 'undo' ? s.key : undefined };
    apply(d, payload);
    // Record the way back at the moment of the undo, from what the document held then. (A redo in
    // shared mode is an ordinary write, and apply() has already put it on the shared history.)
    if (dir === 'undo') record(mine.redo, who, inverse, keyOf(ops[0].stamp));
    else if (opts.mode === 'local') record(mine.undo, who, inverse, keyOf(ops[0].stamp));

    const whose = s.by !== who ? `${NAME[s.by]}’s ` : '';
    const over = since ? `, over ${NAME[since]}’s change` : '';
    return {
      msg: { label: pill({ ...s.changes[0], value: s.changes[0].before }, dir), payload },
      note: `${dir === 'undo' ? 'Undid' : 'Redid'} ${whose}${name(s)}${over}`,
      warn: !!whose || !!since,
    };
  };

  const views = (list: Step[]): StepView[] =>
    list.map((s) => ({ key: s.key, by: s.by, label: name(s) }));

  return {
    notes(who) {
      return [...docs[who].notes.values()].map((n) => ({
        id: n.id,
        text: n.text.value,
        colour: n.colour.value,
        pos: n.pos.value,
        deleted: n.deleted.value,
        // Whoever last touched the note, for the coloured edge.
        by: [n.text, n.colour, n.pos, n.deleted].reduce<Reg<Value>>((a, b) => (newer(b.stamp, a.stamp) ? b : a), n.text).stamp.by,
      }));
    },
    history(who) {
      const undo = opts.mode === 'shared' ? docs[who].log : stacks[who].undo;
      return { undo: views(undo), redo: views(stacks[who].redo) };
    },
    act(who, a) {
      if (a.kind !== 'set') return step(who, a.kind);
      const d = docs[who];
      const n = d.notes.get(a.id);
      if (!n || reg(n, a.field).value === a.value) return {};
      const group = a.group && opts.groupDrags() ? a.group : undefined;
      const payload: Payload = { ops: [{ id: a.id, field: a.field, value: a.value, stamp: { clock: ++d.clock, by: who } }], group };
      const won = apply(d, payload);
      if (opts.mode === 'local') record(stacks[who].undo, who, won, keyOf(payload.ops[0].stamp), group);
      // A new edit makes the old redo steps meaningless.
      stacks[who].redo = [];
      return { msg: { label: pill(payload.ops[0]), payload } };
    },
    serverReceive(from, msg) {
      const p = msg.payload;
      const first = p.ops[0];
      const n = docs.server.notes.get(first.id)!;
      const wasDeleted = n.deleted.value;
      const before = reg(n, first.field);
      const won = apply(docs.server, p);
      const id = ID(first.id);
      const what = first.field === 'deleted' ? (p.undo ? `${id} delete` : `${id} ${show('deleted', first.value)}`) : `${id} ${FIELD[first.field]}${first.field === 'pos' ? '' : ` → ${show(first.field, first.value)}`}`;
      let text = `${NAME[from]}: ${p.undo ? 'undo ' : ''}${what}`;
      let changed = false;
      if (!won.length) {
        text += ', lost to a newer write';
        changed = true;
      } else if (p.undo && before.stamp.by !== from && before.stamp.by !== 'seed') {
        text += `, over ${NAME[before.stamp.by]}’s ${first.field === 'pos' ? 'move' : show(first.field, before.value)}`;
        changed = true;
      } else if (!p.undo && wasDeleted && first.field !== 'deleted') {
        text += ' (on a deleted note)';
        changed = true;
      }
      return { log: { by: from, text, changed }, to: other(from) };
    },
    clientReceive(who, msg) {
      // A remote change goes on the shared history, but never on this person's own stack.
      apply(docs[who], msg.payload);
    },
  };
}

/**
 * A scripted step: someone does something. `with` happens at the same moment. `then: 'sync'` waits
 * for every message to land first. A `drag` moves a note there in small steps, like a hand would.
 */
export type Script = { who: ClientId; a: Action | { kind: 'drag'; id: string; to: [number, number] }; with?: Script; then?: 'sync' };

export const SCENARIOS: Record<string, { label: string; steps: Script[] }> = {
  others: {
    label: 'Undo after Bob’s edit',
    steps: [
      { who: 'alice', a: { kind: 'set', id: 'a', field: 'colour', value: 'pink' }, then: 'sync' },
      { who: 'bob', a: { kind: 'set', id: 'b', field: 'text', value: 'Ship it' }, then: 'sync' },
      { who: 'alice', a: { kind: 'undo' } },
    ],
  },
  same: {
    label: 'Same note, then undo',
    steps: [
      { who: 'alice', a: { kind: 'set', id: 'a', field: 'colour', value: 'pink' }, then: 'sync' },
      { who: 'bob', a: { kind: 'set', id: 'a', field: 'colour', value: 'blue' }, then: 'sync' },
      { who: 'alice', a: { kind: 'undo' } },
    ],
  },
  deleted: {
    label: 'Undo a delete',
    steps: [
      {
        who: 'alice',
        a: { kind: 'set', id: 'c', field: 'deleted', value: true },
        with: { who: 'bob', a: { kind: 'set', id: 'c', field: 'text', value: 'Retro: what went well' } },
        then: 'sync',
      },
      { who: 'alice', a: { kind: 'undo' } },
    ],
  },
  drag: {
    label: 'Drag, then undo',
    steps: [
      { who: 'alice', a: { kind: 'drag', id: 'a', to: [0.4, 0.9] }, then: 'sync' },
      { who: 'alice', a: { kind: 'undo' } },
    ],
  },
};
