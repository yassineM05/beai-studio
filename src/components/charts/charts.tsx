"use client";

import * as React from "react";
import { motion } from "motion/react";
import { BarChart3, Table2 } from "lucide-react";
import { SegmentedControl } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

/*
 * Chart primitives following the dataviz method:
 *  - colour comes from validated series tokens (--series-1/2/3), never cycled
 *  - 2px lines, ≤24px bars with a 4px rounded data-end, 2px surface gaps
 *  - hairline solid gridlines in --chart-grid, text in text tokens only
 *  - hover/focus tooltips that never gate: every value is also in the table view
 */

export interface SeriesDef {
  key: string;
  label: string;
  color: string;
}

function useWidth<T extends HTMLElement>() {
  const ref = React.useRef<T>(null);
  const [w, setW] = React.useState(0);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Axis max chosen so the four gridline steps land on round numbers with little headroom. */
function niceMax(v: number) {
  if (v <= 0) return 4;
  const raw = Math.max(1, v / 4);
  const exp = Math.pow(10, Math.floor(Math.log10(raw)));
  const step =
    [1, 2, 2.5, 3, 4, 5, 6, 8, 10]
      .filter((m) => exp > 1 || Number.isInteger(m))
      .map((m) => m * exp)
      .find((s) => s >= raw) ?? 10 * exp;
  return step * 4;
}

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const tickFmt = (n: number) =>
  n >= 10_000 ? `${Math.round(n / 1000)}K` : n.toLocaleString("en-US");

function xLabelIndexes(n: number, width: number) {
  const max = Math.max(2, Math.floor(width / 70));
  const step = Math.max(1, Math.ceil(n / max));
  const out: number[] = [];
  for (let i = 0; i < n; i += step) out.push(i);
  return out;
}

const PAD = { top: 12, right: 12, bottom: 26, left: 44 };

function Tooltip({
  x,
  y,
  width,
  children,
}: {
  x: number;
  y: number;
  width: number;
  children: React.ReactNode;
}) {
  const flip = x > width - 170;
  return (
    <div
      role="status"
      className="border-line bg-surface pointer-events-none absolute z-10 min-w-36 rounded-lg border px-3 py-2 text-xs shadow-lg"
      style={{
        left: flip ? undefined : x + 12,
        right: flip ? width - x + 12 : undefined,
        top: Math.max(0, y - 12),
      }}
    >
      {children}
    </div>
  );
}

function TooltipRow({
  color,
  label,
  value,
  line = true,
}: {
  color: string;
  label: string;
  value: string;
  line?: boolean;
}) {
  return (
    <div className="flex items-center gap-2 py-0.5">
      <span
        className={cn("shrink-0", line ? "h-0.5 w-3 rounded-full" : "size-2 rounded-[2px]")}
        style={{ background: color }}
      />
      <span className="text-fg tabular font-semibold">{value}</span>
      <span className="text-fg-muted">{label}</span>
    </div>
  );
}

/* ---------------------------------- Area ---------------------------------- */

export function AreaChart({
  data,
  label,
  color = "var(--series-1)",
  format = (n: number) => n.toLocaleString("en-US"),
  height = 220,
}: {
  data: { date: string; value: number }[];
  label: string;
  color?: string;
  format?: (n: number) => string;
  height?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = React.useState<number | null>(null);
  const id = React.useId().replace(/[^a-zA-Z0-9]/g, "");
  const iw = Math.max(0, width - PAD.left - PAD.right);
  const ih = height - PAD.top - PAD.bottom;
  const max = niceMax(Math.max(...data.map((d) => d.value), 1));
  const x = (i: number) => PAD.left + (data.length <= 1 ? iw / 2 : (i / (data.length - 1)) * iw);
  const y = (v: number) => PAD.top + ih - (v / max) * ih;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const line = data.map((d, i) => `${i ? "L" : "M"}${r2(x(i))} ${r2(y(d.value))}`).join(" ");
  const area = `${line} L${r2(x(data.length - 1))} ${PAD.top + ih} L${PAD.left} ${PAD.top + ih} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const last = data.length - 1;

  const fromPointer = (clientX: number, el: Element) => {
    const r = el.getBoundingClientRect();
    const rel = (clientX - r.left - PAD.left) / Math.max(1, iw);
    return Math.max(0, Math.min(last, Math.round(rel * last)));
  };

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          tabIndex={0}
          aria-label={`${label}: ${data.length} points from ${shortDate(data[0].date)} to ${shortDate(data[last].date)}, latest ${format(data[last].value)}. Use arrow keys to read values.`}
          className="focus-visible:outline-cobalt overflow-visible outline-none focus-visible:rounded-md focus-visible:outline-2"
          onPointerMove={(e) => setHover(fromPointer(e.clientX, e.currentTarget))}
          onPointerLeave={() => setHover(null)}
          onFocus={() => setHover((h) => h ?? last)}
          onBlur={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? last) - 1));
            if (e.key === "ArrowRight") setHover((h) => Math.min(last, (h ?? last) + 1));
          }}
        >
          <defs>
            <linearGradient id={`a${id}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={color} stopOpacity="0.14" />
              <stop offset="1" stopColor={color} stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={PAD.left}
                x2={PAD.left + iw}
                y1={r2(y(t))}
                y2={r2(y(t))}
                stroke="var(--chart-grid)"
                strokeWidth="1"
              />
              <text
                x={PAD.left - 8}
                y={r2(y(t))}
                dy="0.32em"
                textAnchor="end"
                className="fill-fg-subtle tabular text-[10.5px]"
              >
                {tickFmt(t)}
              </text>
            </g>
          ))}
          {xLabelIndexes(data.length, iw).map((i) => (
            <text
              key={i}
              x={r2(x(i))}
              y={height - 6}
              textAnchor={i === 0 ? "start" : "middle"}
              className="fill-fg-subtle text-[10.5px]"
            >
              {shortDate(data[i].date)}
            </text>
          ))}
          <motion.path
            d={area}
            fill={`url(#a${id})`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6 }}
          />
          <motion.path
            key={data.length}
            d={line}
            fill="none"
            stroke={color}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          />
          {/* Latest value — the one direct label this chart carries. */}
          <circle
            cx={r2(x(last))}
            cy={r2(y(data[last].value))}
            r="4"
            fill={color}
            stroke="var(--surface)"
            strokeWidth="2"
          />
          {hover !== null && (
            <g pointerEvents="none">
              <line
                x1={r2(x(hover))}
                x2={r2(x(hover))}
                y1={PAD.top}
                y2={PAD.top + ih}
                stroke="var(--fg-subtle)"
                strokeWidth="1"
              />
              <circle
                cx={r2(x(hover))}
                cy={r2(y(data[hover].value))}
                r="4.5"
                fill={color}
                stroke="var(--surface)"
                strokeWidth="2"
              />
            </g>
          )}
        </svg>
      )}
      {hover !== null && width > 0 && (
        <Tooltip x={x(hover)} y={y(data[hover].value)} width={width}>
          <p className="text-fg-subtle mb-1">{shortDate(data[hover].date)}</p>
          <TooltipRow color={color} label={label} value={format(data[hover].value)} />
        </Tooltip>
      )}
    </div>
  );
}

/* ----------------------------- Stacked columns ---------------------------- */

export function StackedColumns({
  data,
  series,
  format = (n: number) => n.toLocaleString("en-US"),
  height = 240,
  bucketLabel = shortDate,
}: {
  data: ({ date: string } & Record<string, number | string>)[];
  series: SeriesDef[];
  format?: (n: number) => string;
  height?: number;
  /** Tooltip/ARIA title for a column, e.g. "Week of Sep 2" when bucketed. */
  bucketLabel?: (iso: string) => string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = React.useState<number | null>(null);
  const iw = Math.max(0, width - PAD.left - PAD.right);
  const ih = height - PAD.top - PAD.bottom;
  const totals = data.map((d) => series.reduce((n, s) => n + Number(d[s.key] ?? 0), 0));
  const max = niceMax(Math.max(...totals, 1));
  const band = iw / Math.max(1, data.length);
  const bw = Math.max(2, Math.min(24, band - 2));
  const y = (v: number) => (v / max) * ih;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const GAP = 2;

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={`Stacked columns, ${data.length} days. Totals range ${Math.min(...totals)} to ${Math.max(...totals)}.`}
          className="overflow-visible"
          onPointerLeave={() => setHover(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={PAD.left}
                x2={PAD.left + iw}
                y1={r2(PAD.top + ih - y(t))}
                y2={r2(PAD.top + ih - y(t))}
                stroke="var(--chart-grid)"
                strokeWidth="1"
              />
              <text
                x={PAD.left - 8}
                y={r2(PAD.top + ih - y(t))}
                dy="0.32em"
                textAnchor="end"
                className="fill-fg-subtle tabular text-[10.5px]"
              >
                {tickFmt(t)}
              </text>
            </g>
          ))}
          {xLabelIndexes(data.length, iw).map((i) => (
            <text
              key={i}
              x={r2(PAD.left + band * i + band / 2)}
              y={height - 6}
              textAnchor={i === 0 ? "start" : "middle"}
              className="fill-fg-subtle text-[10.5px]"
            >
              {shortDate(data[i].date)}
            </text>
          ))}
          {data.map((d, i) => {
            const cx = PAD.left + band * i + (band - bw) / 2;
            let acc = 0;
            const segs = series.map((s) => {
              const v = Number(d[s.key] ?? 0);
              const seg = { s, v, y0: acc, y1: acc + v };
              acc += v;
              return seg;
            });
            const topIdx = segs.map((sg) => sg.v > 0).lastIndexOf(true);
            return (
              <g
                key={d.date}
                tabIndex={0}
                role="graphics-symbol"
                aria-label={`${bucketLabel(d.date)}: ${segs.map((sg) => `${sg.s.label} ${format(sg.v)}`).join(", ")}`}
                onPointerEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className="outline-none"
                style={{
                  opacity: hover === null || hover === i ? 1 : 0.45,
                  transition: "opacity .15s",
                }}
              >
                {/* Hit target is the whole band, bigger than the mark. */}
                <rect
                  x={PAD.left + band * i}
                  y={PAD.top}
                  width={band}
                  height={ih}
                  fill="transparent"
                />
                {segs.map((sg, k) => {
                  if (sg.v <= 0) return null;
                  const bottom =
                    PAD.top +
                    ih -
                    y(sg.y0) -
                    (k > 0 && segs.slice(0, k).some((p) => p.v > 0) ? GAP : 0);
                  const top = PAD.top + ih - y(sg.y1);
                  const h = Math.max(0, bottom - top);
                  if (h <= 0) return null;
                  const rr = k === topIdx ? Math.min(4, bw / 2, h) : 0;
                  const path = `M${r2(cx)} ${r2(bottom)} L${r2(cx)} ${r2(top + rr)} Q${r2(cx)} ${r2(top)} ${r2(cx + rr)} ${r2(top)} L${r2(cx + bw - rr)} ${r2(top)} Q${r2(cx + bw)} ${r2(top)} ${r2(cx + bw)} ${r2(top + rr)} L${r2(cx + bw)} ${r2(bottom)} Z`;
                  return (
                    <motion.path
                      key={sg.s.key}
                      d={path}
                      fill={sg.s.color}
                      initial={{ scaleY: 0 }}
                      animate={{ scaleY: 1 }}
                      style={{ originY: `${PAD.top + ih}px`, transformBox: "view-box" }}
                      transition={{
                        duration: 0.5,
                        delay: Math.min(i, 40) * 0.008,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                    />
                  );
                })}
              </g>
            );
          })}
        </svg>
      )}
      {hover !== null && width > 0 && (
        <Tooltip
          x={PAD.left + band * hover + band / 2}
          y={PAD.top + ih - y(totals[hover])}
          width={width}
        >
          <p className="text-fg-subtle mb-1">
            {bucketLabel(data[hover].date)} ·{" "}
            <span className="text-fg tabular font-medium">{format(totals[hover])}</span> total
          </p>
          {[...series].reverse().map((s) => (
            <TooltipRow
              key={s.key}
              color={s.color}
              label={s.label}
              value={format(Number(data[hover][s.key] ?? 0))}
              line={false}
            />
          ))}
        </Tooltip>
      )}
    </div>
  );
}

/* ------------------------------ Horizontal bars --------------------------- */

export function BarList({
  items,
  format,
  color = "var(--series-1)",
}: {
  items: { label: string; value: number }[];
  format: (n: number) => string;
  color?: string;
}) {
  const max = Math.max(...items.map((i) => i.value), 0.0001);
  return (
    <ul className="flex flex-col gap-3">
      {items.map((it, i) => (
        <li
          key={it.label}
          className="grid grid-cols-[88px_minmax(0,1fr)_44px] items-center gap-3 text-[13px]"
        >
          <span className="text-fg-muted truncate">{it.label}</span>
          <span className="relative h-4">
            <motion.span
              className="absolute inset-y-0 left-0 rounded-r-[4px]"
              style={{ background: color }}
              initial={{ width: 0 }}
              animate={{ width: `${(it.value / max) * 100}%` }}
              transition={{ duration: 0.7, delay: i * 0.05, ease: [0.22, 1, 0.36, 1] }}
            />
          </span>
          <span className="tabular text-right font-medium">{format(it.value)}</span>
        </li>
      ))}
    </ul>
  );
}

/* ---------------------------------- Legend --------------------------------- */

export function Legend({ items, shape = "rect" }: { items: SeriesDef[]; shape?: "rect" | "line" }) {
  return (
    <ul
      className="text-fg-muted flex flex-wrap items-center gap-x-4 gap-y-1 text-xs"
      aria-label="Légende"
    >
      {items.map((s) => (
        <li key={s.key} className="flex items-center gap-1.5">
          <span
            className={shape === "line" ? "h-0.5 w-3 rounded-full" : "size-2.5 rounded-[3px]"}
            style={{ background: s.color }}
          />
          {s.label}
        </li>
      ))}
    </ul>
  );
}

/* --------------------------------- Card shell ------------------------------ */

export interface TableSpec {
  columns: { key: string; label: string; align?: "left" | "right" }[];
  rows: Record<string, React.ReactNode>[];
}

export function ChartCard({
  title,
  description,
  legend,
  table,
  className,
  children,
  aside,
}: {
  title: string;
  description?: string;
  legend?: React.ReactNode;
  table?: TableSpec;
  className?: string;
  children: React.ReactNode;
  aside?: React.ReactNode;
}) {
  const [view, setView] = React.useState<"chart" | "table">("chart");
  return (
    <section
      className={cn("border-line bg-surface flex flex-col rounded-xl border p-5", className)}
      aria-label={title}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
          {description && <p className="text-fg-muted mt-0.5 text-xs">{description}</p>}
        </div>
        <div className="flex items-center gap-2">
          {aside}
          {table && (
            <SegmentedControl
              aria-label={`${title} view`}
              size="sm"
              value={view}
              onChange={setView}
              options={[
                { value: "chart", label: <BarChart3 className="size-3.5" />, title: "Chart" },
                { value: "table", label: <Table2 className="size-3.5" />, title: "Table" },
              ]}
            />
          )}
        </div>
      </div>
      {legend && view === "chart" && <div className="mb-3">{legend}</div>}
      {view === "chart" || !table ? (
        children
      ) : (
        <div className="border-line max-h-[260px] overflow-auto rounded-lg border">
          <table className="w-full text-[13px]">
            <thead className="bg-surface-2 text-fg-muted sticky top-0 text-xs">
              <tr>
                {table.columns.map((c) => (
                  <th
                    key={c.key}
                    scope="col"
                    className={cn(
                      "px-3 py-2 font-medium",
                      c.align === "right" ? "text-right" : "text-left",
                    )}
                  >
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-line divide-y">
              {table.rows.map((r, i) => (
                <tr key={i}>
                  {table.columns.map((c) => (
                    <td
                      key={c.key}
                      className={cn(
                        "tabular px-3 py-1.5",
                        c.align === "right" ? "text-right" : "text-left",
                      )}
                    >
                      {r[c.key]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
