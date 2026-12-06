import { useMemo, useState } from 'react';
import { DEFAULT_MAX_CREATIVE, DEFAULT_MAX_RING, HARD_MAX_RING, buildPlan, seededRandom, type PlannedRing } from '../importer/plan';
import { readTable, type Table } from '../importer/table';
import type { Tournament } from '../store/model';
import { importRings } from '../store/ops';
import { Banner, Chip, Field, Sheet } from './common';

/** Competition age counts as of December 31 of the tournament season, which starts in August. */
function seasonYearOf(isoDate: string): number {
  const [y, m] = isoDate.split('-').map(Number);
  if (!y || !m) return new Date().getFullYear();
  return m >= 8 ? y : y - 1;
}

const toInt = (s: string, fallback: number) => {
  const n = parseInt(s, 10);
  return Number.isFinite(n) && n >= 1 ? n : fallback;
};

/** The first person in a ring whose name contains the search text, so a search by name shows why a ring matched. */
function matchedName(ring: PlannedRing, q: string): string {
  if (!q) return '';
  for (const list of Object.values(ring.events)) {
    const hit = list?.find((e) => e.name.toLowerCase().includes(q));
    if (hit) return hit.name;
  }
  return '';
}

export function ImportSheet({ tournament, onClose }: { tournament: Tournament; onClose: () => void }) {
  const [table, setTable] = useState<Table | null>(null);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [maxRing, setMaxRing] = useState(String(DEFAULT_MAX_RING));
  const [maxCreative, setMaxCreative] = useState(String(DEFAULT_MAX_CREATIVE));
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{ created: number; skipped: number } | null>(null);

  const plan = useMemo(
    () =>
      table
        ? buildPlan(table, {
            seasonYear: seasonYearOf(tournament.date),
            maxRing: toInt(maxRing, DEFAULT_MAX_RING),
            maxCreative: toInt(maxCreative, DEFAULT_MAX_CREATIVE),
            random: seededRandom(seed),
          })
        : null,
    [table, tournament.date, maxRing, maxCreative, seed],
  );

  const have = new Set(tournament.rings.map((r) => r.sourceKey).filter((k): k is string => !!k));
  const q = query.trim().toLowerCase();
  const shown = (plan?.rings ?? []).filter(
    (r) => !q || r.label.toLowerCase().includes(q) || r.division.toLowerCase().includes(q) || r.code.toLowerCase().includes(q) || r.names.some((n) => n.includes(q)),
  );
  const keys = new Set((plan?.rings ?? []).map((r) => r.key));
  const chosen = [...picked].filter((k) => keys.has(k) && !have.has(k));

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const t = readTable(file.name, await file.arrayBuffer());
      setTable(t);
      setFileName(file.name);
      setPicked(new Set());
      setQuery('');
    } catch (e) {
      setTable(null);
      setError(e instanceof Error ? e.message : 'I could not read that file.');
    } finally {
      setBusy(false);
    }
  };

  const toggle = (key: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const selectShown = () =>
    setPicked((prev) => {
      const next = new Set(prev);
      for (const r of shown) if (!have.has(r.key)) next.add(r.key);
      return next;
    });

  const create = () => {
    if (!plan) return;
    const want = new Set(chosen);
    setResult(importRings(tournament.id, plan.rings.filter((r) => want.has(r.key))));
  };

  if (result) {
    return (
      <Sheet title="Import finished" onClose={onClose}>
        <Banner tone="good">
          {result.created === 1 ? '1 ring was created.' : `${result.created} rings were created.`} Each has its own ring code, and the competitors are already entered in their events.
          {result.skipped > 0 ? ` ${result.skipped} were already in this tournament and were left alone.` : ''}
        </Banner>
        <div className="small muted">Use the search box on the tournament page to find a ring by competitor name, ring number or code.</div>
        <button className="btn primary" onClick={onClose}>
          Show my rings
        </button>
      </Sheet>
    );
  }

  if (!plan) {
    return (
      <Sheet title="Import from a spreadsheet" onClose={onClose}>
        <div className="small muted">
          Choose the registration spreadsheet (.xlsx or .csv). It is read on this phone and is not uploaded anywhere. You will see every ring before anything is created, and you pick the ones you want.
        </div>
        {error ? <Banner tone="warn">{error}</Banner> : null}
        <label className="btn primary file-btn">
          {busy ? 'Reading the file…' : 'Choose a spreadsheet'}
          <input
            type="file"
            accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(e) => {
              void onFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
        <div className="tiny muted">
          If the sheet has a ring code for each person, the app follows it. If not, it needs columns for gender, age or birth date, and rank, and it builds the rings itself.
        </div>
      </Sheet>
    );
  }

  const footer = (
    <button className="btn primary" disabled={chosen.length === 0} onClick={create}>
      {chosen.length === 0 ? 'Check the rings to create' : `Create ${chosen.length} ring${chosen.length === 1 ? '' : 's'}`}
    </button>
  );

  return (
    <Sheet title="Choose the rings" onClose={onClose} footer={plan.problems.length ? undefined : footer}>
      <div className="small muted">{fileName}</div>

      {plan.problems.length > 0 ? (
        <>
          {plan.problems.map((p) => (
            <Banner key={p} tone="warn">
              {p}
            </Banner>
          ))}
          <button className="btn" onClick={() => setTable(null)}>
            Choose a different file
          </button>
        </>
      ) : (
        <>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <Chip tone="blue">{plan.stats.people} people</Chip>
            <Chip>{plan.rings.length} rings</Chip>
            <Chip>{plan.mode === 'codes' ? 'Ring codes from the sheet' : 'Built by age and rank'}</Chip>
          </div>

          {plan.warnings.map((w) => (
            <Banner key={w}>{w}</Banner>
          ))}

          {plan.mode === 'divisions' ? (
            <div className="card flat">
              <div className="strong">Ring size</div>
              <div className="row">
                <Field label="Most in a ring" hint={`Rulebook: 12 is recommended, 16 at most`}>
                  <input className="input" inputMode="numeric" value={maxRing} onChange={(e) => setMaxRing(e.target.value)} />
                </Field>
                <Field label="Most in Creative/Xtreme" hint="Your rule: one ring, split evenly above this">
                  <input className="input" inputMode="numeric" value={maxCreative} onChange={(e) => setMaxCreative(e.target.value)} />
                </Field>
              </div>
              <button className="btn small" onClick={() => setSeed(Math.floor(Math.random() * 2 ** 31))}>
                Mix the random split again
              </button>
            </div>
          ) : null}

          <input className="input" type="search" placeholder="Search by competitor, ring number or code" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="row spread">
            <div className="small muted">
              {shown.length} shown, {chosen.length} checked
            </div>
            <div className="row">
              <button className="btn small" onClick={selectShown} disabled={shown.length === 0}>
                Check shown
              </button>
              <button className="btn small" onClick={() => setPicked(new Set())} disabled={picked.size === 0}>
                Clear
              </button>
            </div>
          </div>

          {shown.length === 0 ? (
            <div className="muted small">Nothing matches that search.</div>
          ) : (
            <div className="list">
              {shown.map((r) => {
                const already = have.has(r.key);
                const by = matchedName(r, q);
                return (
                  <label className="item pick" key={r.key} style={{ opacity: already ? 0.6 : 1 }}>
                    <input type="checkbox" checked={already || picked.has(r.key)} disabled={already} onChange={() => toggle(r.key)} />
                    <div className="grow">
                      <div className="strong">{r.label}</div>
                      <div className="small muted">{r.division}</div>
                      {by ? <div className="small found">Includes {by}</div> : null}
                      <div className="row chips">
                        <Chip tone={r.people > HARD_MAX_RING ? 'red' : r.people > DEFAULT_MAX_RING ? 'warn' : undefined}>
                          {r.people} {r.people === 1 ? 'person' : 'people'}
                        </Chip>
                        {!r.earnsPoints ? <Chip>No points, {r.noPointsReason}</Chip> : null}
                        {already ? <Chip tone="good">Already added</Chip> : null}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </>
      )}
    </Sheet>
  );
}
