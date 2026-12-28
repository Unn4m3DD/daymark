import {
  useEffect,
  useState,
  useRef,
  type ReactElement,
  type CSSProperties,
  type PointerEvent,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Clock3,
  CalendarDays,
  ChartNoAxesColumn,
  Settings,
  Plus,
  ChevronLeft,
  ChevronRight,
  Check,
  Copy,
  Trash2,
  X,
  Bell,
  CalendarRange,
  ArrowRight,
  RotateCcw,
  LogOut,
  Download,
  Sun,
  Moon,
} from "lucide-react";
import {
  plan,
  placeMovedBlock,
  resizeBoundary,
  actual,
  trackingStart,
  clip,
  days,
  shift,
  monday,
  dateKey,
  nowMin,
  clock,
  duration,
  weekday,
  respond,
  schema,
  type State,
  type Block,
} from "./model";
import {
  Choices,
  DatePicker,
  TimePicker,
  ColourPicker,
  LeadPicker,
} from "./pickers";
import { Switch } from "./ui/switch";
import { ActivityMenu } from "./activity-menu";
import { Logo, Theme } from "./brand";
const tabs = [
  ["today", "Today", Clock3],
  ["week", "Calendar", CalendarDays],
  ["routine", "Default week", CalendarRange],
  ["reports", "Insights", ChartNoAxesColumn],
  ["settings", "Settings", Settings],
] as const;
const nice = (day: string, pattern = "EEE, d MMM") =>
  format(parseISO(day), pattern);
const uid = () => crypto.randomUUID();
const blue = "#548dff";
type Edit = {
  source?: string;
  d: string;
  original?: Block;
  b: Block;
  log: boolean;
};
type Data = State & { rev: number; createdAt: number };
export function Planner({ uuid, tab }: { uuid: string; tab: string }) {
  const qc = useQueryClient();
  const [now, tick] = useState(new Date()),
    [chosen, choose] = useState(""),
    [edit, setEdit] = useState<Edit>(),
    [notice, say] = useState(""),
    [fresh, show] = useState(false),
    [busy, wait] = useState(false);
  const [cat, setCat] = useState({ name: "", color: blue, id: "" });
  const [snooze, delay] = useState(0);
  const [selected, selectBlock] = useState<string>();
  const [touchStep, setTouchStep] = useState(15);
  const touchInput = useRef(false);
  const [compare, toggle] = useState(false);
  const [prompt, promptAt] = useState(0);
  const today = dateKey(now),
    day = chosen || today,
    min = nowMin(now),
    week = monday(day);
  const dates = days.map((_, i) => shift(week, i)),
    isRoutine = tab === "routine";
  useEffect(() => selectBlock(undefined), [tab, day, compare]);
  const previewRef = useRef<HTMLOutputElement>(null);
  const timeRef = useRef<HTMLDivElement>(null);
  async function api(
    path: string,
    method = "GET",
    body?: unknown,
    rev?: number,
  ) {
    const r = await fetch("/api/" + path, {
      method,
      headers: {
        Authorization: "Bearer " + uuid,
        "Content-Type": "application/json",
        ...(rev !== undefined ? { "If-Match": String(rev) } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const val = await r.json();
    if (!r.ok) throw Error(val.error || "Unable to save");
    return val;
  }
  const q = useQuery<Data>({
    queryKey: [uuid],
    queryFn: () => api("state"),
    refetchInterval: 20000,
    retry: 1,
  });
  const devices = useQuery({
    queryKey: [uuid, "push"],
    queryFn: async () => ({
      ...(await api("devices")),
      enabled:
        !!(await navigator.serviceWorker?.getRegistration())?.pushManager &&
        !!(await (
          await navigator.serviceWorker.ready
        ).pushManager.getSubscription()),
    }),
    enabled: tab === "settings",
  });
  useEffect(() => {
    const timer = setInterval(() => tick(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (q.data) {
      localStorage.daymark = uuid;
      if (sessionStorage.fresh) {
        show(true);
        delete sessionStorage.fresh;
      }
    }
  }, [!!q.data]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => say(""), 4500);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    if (timeRef.current)
      timeRef.current.scrollTop =
        (tab === "today" && day === today ? Math.max(0, min - 90) : 360) * 1.25;
  }, [tab, day, !!q.data, compare]);
  if (q.isError && !q.data)
    return (
      <main className="loading">
        {q.error.message}{" "}
        <a href="/" onClick={() => delete localStorage.daymark}>
          Sign In
        </a>
      </main>
    );
  if (!q.data)
    return (
      <main className="loading">
        <Logo />
        Loading your schedule…
      </main>
    );
  const { rev, createdAt, ...s } = q.data;
  const from = (d: string) => trackingStart(d, createdAt);
  const color = (b: Block) =>
    s.categories.find((c) => c.id === b.category)?.color || blue;
  const tint = (b: Block) => ({ "--ink": color(b) }) as CSSProperties;
  const blocks = (d: string, log = false) =>
    log
      ? s.actual[d] || []
      : isRoutine
        ? s.defaults[weekday(d)] || []
        : plan(s, d);
  async function save(change: (next: State) => void) {
    if (busy) return false;
    wait(true);
    try {
      const copy = structuredClone(s);
      change(copy);
      const parsed = schema.safeParse(copy);
      if (!parsed.success) throw Error(parsed.error.issues[0].message);
      const r = await api("state", "PUT", copy, rev);
      qc.setQueryData([uuid], r);
      selectBlock(undefined);
      setEdit(undefined);
      return true;
    } catch (e: any) {
      say(e.message);
      q.refetch();
      return false;
    } finally {
      wait(false);
    }
  }
  function put(next: State, d: string, log: boolean, bs: Block[]) {
    if (log) next.actual[d] = bs;
    else if (isRoutine) next.defaults[weekday(d)] = bs;
    else next.overrides[d] = bs;
  }
  function open(d: string, start?: number, b?: Block, log = false) {
    if (log && from(d) === 1440)
      return say("Tracking starts after account creation.");
    if (log && start !== undefined) start = Math.max(start, from(d));
    const bs = blocks(d, log);
    let t = start ?? Math.max(480, log ? from(d) : 0);
    if (start === undefined) {
      while (bs.some((a) => a.start < t + 60 && a.end > t) && t < 1380) t += 15;
    }
    const end = Math.min(
      1440,
      t + 60,
      bs.find((a) => a.start > t)?.start ?? 1440,
    );
    setEdit({
      d,
      original: b,
      source: b ? d : undefined,
      b: b || {
        id: uid(),
        title: "",
        start: t,
        end,
        notify: !log,
        ...(log ? { status: "changed" } : {}),
      },
      log,
    });
  }
  function commit(
    { original, d: chosenDate, source, b, log }: Edit,
    remove = false,
    target = chosenDate,
  ) {
    const d = source ?? chosenDate;
    if (log && !remove && b.start < from(target))
      return say("Activity cannot start before account creation.");
    return save((n) => {
      const remaining = blocks(d, log).filter((a) => a.id !== original?.id);
      put(n, d, log, remaining);
      if (!remove) {
        const destination = target === d ? remaining : blocks(target, log);
        // Different dates can inherit the same block ID from a template.
        const incoming =
          target !== d && destination.some((a) => a.id === b.id)
            ? { ...b, id: uid() }
            : b;
        const moved =
          original &&
          (target !== d ||
            original.start !== incoming.start ||
            original.end !== incoming.end);
        put(
          n,
          target,
          log,
          moved
            ? placeMovedBlock(destination, incoming)
            : [...destination, incoming],
        );
      }
    });
  }
  function drag(
    e: PointerEvent<HTMLButtonElement>,
    d: string,
    b: Block,
    log: boolean,
  ) {
    const touch = e.pointerType === "touch";
    if (e.button !== 0 || !e.isPrimary || busy) return;
    if (touch) {
      if (!e.currentTarget.dataset.selected) return;
      // Only a selected block captures touch. Other swipes scroll normally.
      e.preventDefault();
    }
    const handle: HTMLButtonElement = e.currentTarget;
    const list = blocks(d, log);
    const top = (e.target as HTMLElement).classList.contains("resize-top");
    const previous = top ? list.find((a) => a.end === b.start) : undefined;
    const el = previous
      ? (handle.previousElementSibling as HTMLButtonElement)
      : handle;
    if (!el) return;
    if (previous) b = previous;
    const freeTop = top && !previous;
    const resize = top || (e.target as HTMLElement).tagName === "I",
      x = e.clientX,
      y = e.clientY;
    const adjacent =
      resize && !freeTop ? list.find((a) => a.start === b.end) : undefined;
    const neighbor = adjacent
      ? (el.nextElementSibling as HTMLElement | null)
      : null;
    const second = neighbor?.classList.contains("event") ? neighbor : null;
    const secondLabel = second?.querySelector("small");
    const oldSecondLabel = secondLabel?.textContent;
    const secondTop = second?.style.top,
      secondHeight = second?.style.height;
    const preview = previewRef.current!;
    const scroller = timeRef.current!;
    const initialScroll = scroller.scrollTop;
    const initialLeft = scroller.scrollLeft;
    const width = el.parentElement!.getBoundingClientRect().width;
    let moving = false,
      frame = 0;
    const autoScroll = () => {
      if (signal.aborted || !el.isConnected) return;
      const rect = scroller.getBoundingClientRect();
      const speed = (v: number, lo: number, hi: number) =>
        v < lo + 32
          ? -Math.min(7, (lo + 32 - v) / 5)
          : v > hi - 32
            ? Math.min(7, (v - hi + 32) / 5)
            : 0;
      const bottom = Math.min(rect.bottom, window.innerHeight - 78);
      scroller.scrollBy(
        resize || compare || tab === "today" || log
          ? 0
          : speed(lastX, rect.left, rect.right),
        speed(lastY, Math.max(0, rect.top + 50), bottom),
      );
      frame = requestAnimationFrame(autoScroll);
    };
    const initialHeight = el.style.height;
    const durationLabel = el.querySelector("small");
    const initialLabel = durationLabel?.textContent;
    const events = new AbortController();
    const { signal } = events;
    let diff = 0,
      dx = 0,
      lastX = x,
      lastY = y,
      ctrl = e.ctrlKey,
      shiftKey = e.shiftKey;
    const update = () => {
      if (!el.isConnected) {
        finish(false);
        return;
      }
      const step = touch ? touchStep : ctrl ? 1 : shiftKey ? 5 : 15;
      const minutes = (lastY - y + scroller.scrollTop - initialScroll) / 1.25;
      diff = Math.round(minutes / step) * step;
      dx =
        resize || log || tab === "today" || compare
          ? 0
          : Math.min(
              6 - dates.indexOf(d),
              Math.max(
                -dates.indexOf(d),
                Math.round(
                  (lastX - x + scroller.scrollLeft - initialLeft) / width,
                ),
              ),
            );
      diff = freeTop
        ? Math.min(
            b.end - b.start - 1,
            Math.max((log ? from(d) : 0) - b.start, diff),
          )
        : resize
          ? resizeBoundary(b, adjacent, b.end + diff) - b.end
          : Math.min(1440 - b.end, Math.max(-b.start, diff));
      const start = b.start + (resize && !freeTop ? 0 : diff),
        end = b.end + (freeTop ? 0 : diff);
      const range = clock(start) + "–" + clock(end);
      el.style.transform =
        "translate(" +
        dx * width +
        "px," +
        (resize && !freeTop ? 0 : diff * 1.25) +
        "px)";
      el.style.height = (end - start) * 1.25 + "px";
      el.dataset.preview = freeTop ? "top" : resize ? "resize" : "move";
      if (durationLabel) durationLabel.textContent = range;
      if (second && adjacent) {
        second.style.top = end * 1.25 + "px";
        second.style.height = (adjacent.end - end) * 1.25 + "px";
        second.dataset.preview = "neighbor";
        if (secondLabel)
          secondLabel.textContent = clock(end) + "–" + clock(adjacent.end);
      }
      const rect = el.getBoundingClientRect();
      preview.hidden = false;
      preview.textContent =
        range +
        " · " +
        duration(end - start) +
        (adjacent
          ? "\n" +
            clock(end) +
            "–" +
            clock(adjacent.end) +
            " · " +
            duration(adjacent.end - end)
          : "") +
        " · " +
        step +
        " min step";
      const left =
        rect.right + 10 + preview.offsetWidth < window.innerWidth
          ? rect.right + 10
          : rect.left - preview.offsetWidth - 10;
      preview.style.left =
        Math.max(
          6,
          Math.min(left, window.innerWidth - preview.offsetWidth - 6),
        ) + "px";
      const top = touch
        ? lastY > preview.offsetHeight + 80
          ? lastY - preview.offsetHeight - 60
          : lastY + 54
        : (freeTop ? rect.top : rect.bottom) -
          (left < 6 ? preview.offsetHeight + 10 : preview.offsetHeight / 2);
      preview.style.top =
        Math.max(
          6,
          Math.min(top, window.innerHeight - preview.offsetHeight - 6),
        ) + "px";
    };
    function finish(apply: boolean) {
      if (signal.aborted) return;
      cancelAnimationFrame(frame);
      events.abort();
      preview.hidden = true;
      delete el.dataset.preview;
      el.style.transform = "";
      el.style.height = initialHeight;
      if (durationLabel && initialLabel)
        durationLabel.textContent = initialLabel;
      if (second) {
        second.style.top = secondTop!;
        second.style.height = secondHeight!;
        delete second.dataset.preview;
        if (secondLabel && oldSecondLabel)
          secondLabel.textContent = oldSecondLabel;
      }
      if (handle.hasPointerCapture(e.pointerId))
        handle.releasePointerCapture(e.pointerId);
      if (!apply || diff || dx || (touch && (moving || resize))) {
        handle.dataset.drag = "1";
        setTimeout(() => delete handle.dataset.drag, 120);
      }
      if (apply && (diff || dx)) {
        if (adjacent) {
          const boundary = b.end + diff;
          save((n) =>
            put(
              n,
              d,
              log,
              list.map((a) =>
                a.id === b.id
                  ? { ...a, end: boundary }
                  : a.id === adjacent.id
                    ? { ...a, start: boundary }
                    : a,
              ),
            ),
          );
          return;
        }
        commit(
          {
            d,
            original: b,
            log,
            b: {
              ...b,
              start: b.start + (resize && !freeTop ? 0 : diff),
              end: b.end + (freeTop ? 0 : diff),
            },
          },
          false,
          shift(d, dx),
        );
      }
    }
    const key = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        finish(false);
        return;
      }
      if (ev.key === "Control" || ev.key === "Shift") {
        ctrl = ev.ctrlKey;
        shiftKey = ev.shiftKey;
        update();
      }
    };
    handle.setPointerCapture(e.pointerId);
    handle.addEventListener(
      "pointermove",
      (ev) => {
        if (ev.pointerId !== e.pointerId) return;
        if (touch && !moving) {
          if (Math.hypot(ev.clientX - x, ev.clientY - y) < 4) return;
          moving = true;
          frame = requestAnimationFrame(autoScroll);
        }
        lastX = ev.clientX;
        lastY = ev.clientY;
        ctrl = ev.ctrlKey;
        shiftKey = ev.shiftKey;
        update();
      },
      { signal },
    );
    handle.addEventListener("pointerup", () => finish(true), { signal });
    handle.addEventListener("lostpointercapture", () => finish(false), {
      signal,
    });
    handle.addEventListener("pointercancel", () => finish(false), { signal });
    window.addEventListener("blur", () => finish(false), { signal });
    window.addEventListener("keydown", key, { signal });
    window.addEventListener("keyup", key, { signal });
    scroller.addEventListener("scroll", update, { signal });
    if (resize) update();
  }
  const current = plan(s, today).find((b) => b.start <= min && b.end > min);
  const upcoming = Array.from({ length: 8 }, (_, i) => shift(today, i))
    .flatMap((d) =>
      plan(s, d)
        .filter((b) => d !== today || b.start > min)
        .map((b) => ({ d, b })),
    )
    .slice(0, 4);
  const until = (d: string) => (d < today ? 1440 : d === today ? min : 0);
  const logged =
    current && s.actual[today]?.find((b) => b.start <= min && b.end > min);
  const nextBlock = upcoming[0];
  const inMinutes = nextBlock?.d === today ? nextBlock.b.start - min : Infinity;
  const remaining = current ? (current.end - min) * 60 - now.getSeconds() : 0;
  const link = (to: string, content: React.ReactNode) => (
    <Link
      to="/u/$uuid/$"
      params={{ uuid, _splat: to }}
      onClick={() => choose("")}
    >
      {content}
    </Link>
  );
  function activityMenu(
    child: ReactElement,
    d: string,
    visible: Block,
    original: Block | undefined,
    log: boolean,
    timeline = true,
  ) {
    const b = original ?? visible;
    const editActivity = () =>
      original
        ? open(d, 0, original, log)
        : setEdit({
            d,
            log,
            b: { ...visible, id: uid(), status: "confirmed" },
          });
    const change = (updated: Block) => commit({ d, log, original, b: updated });
    return (
      <ActivityMenu
        key={d + "-" + visible.id + "-" + visible.start}
        block={b}
        timeline={timeline}
        log={log}
        edit={editActivity}
        duplicate={
          log
            ? undefined
            : () => {
                const length = b.end - b.start;
                const start =
                  b.end + length <= 1440
                    ? b.end
                    : Math.max(0, b.start - length);
                setEdit({
                  d,
                  log: false,
                  b: { ...b, id: uid(), start, end: start + length },
                });
              }
        }
        split={
          original
            ? (at) =>
                save((n) =>
                  put(
                    n,
                    d,
                    log,
                    blocks(d, log).flatMap((a) =>
                      a.id !== b.id
                        ? [a]
                        : [
                            { ...a, end: at },
                            { ...a, id: uid(), start: at },
                          ],
                    ),
                  ),
                )
            : undefined
        }
        toggleReminder={
          log ? undefined : () => change({ ...b, notify: !b.notify })
        }
        track={
          log
            ? (status) => change({ ...b, id: original?.id ?? uid(), status })
            : undefined
        }
        remove={
          original
            ? () => {
                if (
                  confirm(
                    log
                      ? "Remove this log and return to assumed time?"
                      : isRoutine
                        ? "Delete “" +
                          b.title +
                          "” from the default " +
                          nice(d, "EEEE") +
                          " schedule?"
                        : "Delete “" + b.title + "” for " + nice(d) + "?",
                  )
                )
                  commit({ d, b, original, log }, true);
              }
            : undefined
        }
      >
        {child}
      </ActivityMenu>
    );
  }
  function grid(ds: string[], both = false) {
    const columns = ds.flatMap((d) =>
      both
        ? [
            { d, log: false },
            { d, log: true },
          ]
        : [{ d, log: false }],
    );
    return (
      <div className="calendar-panel">
        <div className="touch-tools">
          {selected ? (
            <>
              <span>Drag block or dots</span>
              <button
                type="button"
                onClick={() =>
                  setTouchStep((v) => (v === 15 ? 5 : v === 5 ? 1 : 15))
                }
                aria-label="Change snap interval"
              >
                {touchStep} min
              </button>
              <button type="button" onClick={() => selectBlock(undefined)}>
                Done
              </button>
            </>
          ) : (
            <span>
              Tap to select, then drag to move or resize. Tap twice to edit.
            </span>
          )}
        </div>
        <div ref={timeRef} className="scroll">
          <div
            className="calendar"
            style={{
              gridTemplateColumns:
                "54px repeat(" +
                columns.length +
                ",minmax(" +
                (ds.length > 1 ? 118 : 106) +
                "px,1fr))",
            }}
          >
            <div className="calhead">Lisbon</div>
            {columns.map(({ d, log }) => (
              <div
                key={d + log}
                className={
                  "calhead " + (d === today && !isRoutine ? "highlight" : "")
                }
              >
                {both
                  ? log
                    ? "Actual"
                    : "Planned"
                  : isRoutine
                    ? weekday(d)
                    : nice(d, "EEE d")}
                {!isRoutine && !log && s.overrides[d] && (
                  <button
                    title="Restore default"
                    aria-label="Restore default"
                    onClick={() =>
                      confirm("Restore the default for " + d + "?") &&
                      save((n) => {
                        delete n.overrides[d];
                      })
                    }
                  >
                    <RotateCcw />
                  </button>
                )}
                <button
                  disabled={log && from(d) === 1440}
                  aria-label={"Add " + d + (log ? " actual" : "")}
                  onClick={() => open(d, undefined, undefined, log)}
                >
                  <Plus />
                </button>
              </div>
            ))}
            <div className="scale">
              {Array.from({ length: 24 }, (_, i) => (
                <span key={i}>{clock(i * 60)}</span>
              ))}
            </div>
            {columns.map(({ d, log }) => (
              <div
                key={d + log}
                className="lane"
                onClick={(e) =>
                  selected
                    ? selectBlock(undefined)
                    : open(
                        d,
                        Math.min(
                          1425,
                          Math.floor(
                            (e.clientY -
                              e.currentTarget.getBoundingClientRect().top) /
                              18.75,
                          ) * 15,
                        ),
                        undefined,
                        log,
                      )
                }
              >
                {(log ? actual(s, d, until(d), from(d)) : blocks(d)).map(
                  (a) => {
                    const b = log
                      ? s.actual[d]?.find(
                          (x) => x.start === a.start && x.id === a.id,
                        )
                      : a;
                    const selectionKey = JSON.stringify([d, log, a.id]);
                    const active = !!b && selected === selectionKey;
                    return activityMenu(
                      <button
                        data-selected={active ? "true" : undefined}
                        style={{
                          ...tint(a),
                          top: a.start * 1.25,
                          height: (a.end - a.start) * 1.25,
                        }}
                        className={
                          "event " +
                          (a.end - a.start < 55 || log ? "compact " : "") +
                          (log ? a.status || "assumed" : "")
                        }
                        title={
                          clock(a.start) +
                          "–" +
                          clock(a.end) +
                          " " +
                          a.title +
                          (log ? " · " + (a.status || "assumed") : "")
                        }
                        onPointerDown={(e) => {
                          touchInput.current = e.pointerType === "touch";
                          if (b) drag(e, d, b, log);
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (e.currentTarget.dataset.drag) return;
                          if (
                            b &&
                            touchInput.current &&
                            e.detail !== 0 &&
                            !active
                          ) {
                            selectBlock(selectionKey);
                            return;
                          }
                          selectBlock(undefined);
                          if (b) open(d, 0, b, log);
                          else
                            setEdit({
                              d,
                              b: { ...a, id: uid(), status: "confirmed" },
                              log: true,
                            });
                        }}
                      >
                        <b>{a.title}</b>
                        {a.end - a.start >= 34 && (
                          <small>
                            {clock(a.start)} – {clock(a.end)}
                          </small>
                        )}
                        {log && a.end - a.start > 50 && (
                          <small>{a.status || "assumed"}</small>
                        )}
                        {b && (
                          <span className="resize-top" aria-hidden="true" />
                        )}
                        <i />
                        {active && (
                          <span className="touch-grip" aria-hidden="true" />
                        )}
                      </button>,
                      d,
                      a,
                      b,
                      log,
                    );
                  },
                )}
                {d === today && !isRoutine && (
                  <div className="nowline" style={{ top: min * 1.25 }} />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }
  function reports() {
    let total = 0,
      confirmed = 0,
      match = 0,
      elapsed = 0,
      assumed = 0;
    const sums = new Map<
      string,
      { name: string; c: string; p: number; a: number }
    >();
    for (const d of dates) {
      const add = (b: Block, k: "p" | "a") => {
        const name =
          s.categories.find((c) => c.id === b.category)?.name || b.title;
        const item = sums.get(name) || { name, c: color(b), p: 0, a: 0 };
        item[k] += b.end - b.start;
        sums.set(name, item);
      };
      const planned = clip(plan(s, d), from(d));
      for (const b of planned) {
        total += b.end - b.start;
        elapsed += Math.max(0, Math.min(until(d), b.end) - b.start);
        add(b, "p");
      }
      for (const b of actual(s, d, until(d), from(d))) {
        if (b.status === "skipped") continue;
        add(b, "a");
        if (!b.status) {
          assumed += b.end - b.start;
          continue;
        }
        confirmed += b.end - b.start;
        for (const a of planned)
          if (a.title === b.title && a.category === b.category)
            match += Math.max(
              0,
              Math.min(a.end, b.end) - Math.max(a.start, b.start),
            );
      }
    }
    return (
      <>
        <div className="stats">
          {[
            ["Planned", duration(total)],
            ["Logged", duration(confirmed)],
            ["Assumed", duration(assumed)],
            [
              "Verified on plan",
              elapsed ? Math.round((match / elapsed) * 100) + "%" : "—",
            ],
          ].map(([k, v]) => (
            <section key={k}>
              {k}
              <h2>{v}</h2>
            </section>
          ))}
        </div>
        <section>
          <h2>Planned vs. actual</h2>
          <p>
            Tracking starts at account creation. Actual includes assumed time
            through now. Verified on plan counts only logged matches against
            elapsed planned minutes.
          </p>
          {Array.from(sums.values()).map(({ name, p, a, c }) => (
            <div className="metric" key={name}>
              <b>{name}</b>
              <div>
                {[p, a].map((n, i) => (
                  <div
                    key={i}
                    style={{
                      background: c,
                      opacity: i ? 1 : 0.4,
                      width: (100 * n) / Math.max(1, p, a) + "%",
                    }}
                  />
                ))}
              </div>
              <span>
                {duration(p)} / {duration(a)}
              </span>
            </div>
          ))}
        </section>
      </>
    );
  }
  async function pushToggle() {
    try {
      if (!devices.data?.publicKey || !("PushManager" in window))
        throw Error(
          "Push unavailable. On iPhone, install to Home Screen first.",
        );
      const perm = await Notification.requestPermission();
      if (perm !== "granted")
        throw Error("Allow notifications in your browser settings.");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await api("devices", "DELETE", sub);
        await sub.unsubscribe();
      } else {
        const next = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: devices.data.publicKey,
        });
        try {
          await api("devices", "POST", next);
        } catch (e) {
          await next.unsubscribe();
          throw e;
        }
      }
      await devices.refetch();
    } catch (e: any) {
      say(e.message);
    }
  }
  const hdr =
    tab === "today"
      ? nice(day, "EEEE, d MMMM")
      : isRoutine
        ? "Default week"
        : tab === "settings"
          ? "Settings"
          : nice(week, "d MMM") + " – " + nice(dates[6], "d MMM yyyy");
  const overlaps =
    edit && edit.b.start < edit.b.end
      ? blocks(edit.d, edit.log).filter(
          (a) =>
            !(edit.source === edit.d && a.id === edit.original?.id) &&
            a.start < edit.b.end &&
            a.end > edit.b.start,
        )
      : [];
  return (
    <div className="shell">
      <output ref={previewRef} className="drag-preview" hidden />
      <aside>
        <Logo />
        <nav>
          {tabs.map(([to, name, Icon]) => (
            <div className={to === tab ? "active" : ""} key={to}>
              {link(
                to,
                <>
                  <Icon />
                  {name}
                </>,
              )}
            </div>
          ))}
        </nav>
        <div className="bottom">
          <Theme />
          <span>Lisbon · {clock(min)}</span>
        </div>
      </aside>
      <main className="workspace">
        <header>
          <div>
            <small>{tabs.find((a) => a[0] === tab)?.[1]}</small>
            <h1>{hdr}</h1>
          </div>
          {["week", "today", "reports"].includes(tab) && (
            <div className="tools">
              <button
                aria-label="Previous"
                onClick={() => choose(shift(day, tab === "today" ? -1 : -7))}
              >
                <ChevronLeft />
              </button>
              <button onClick={() => choose("")}>Today</button>
              <button
                aria-label="Next"
                onClick={() => choose(shift(day, tab === "today" ? 1 : 7))}
              >
                <ChevronRight />
              </button>
            </div>
          )}
          {tab === "week" && (
            <button className="outline" onClick={() => toggle(!compare)}>
              {compare ? "Plan only" : "Compare"}
            </button>
          )}
          {tab !== "settings" && tab !== "reports" && (
            <button className="blue" onClick={() => open(day)}>
              <Plus />
              Add block
            </button>
          )}
        </header>
        {fresh && (
          <section className="banner">
            Save your private ID now. There’s no recovery.
            <button
              onClick={() => {
                navigator.clipboard.writeText(uuid);
                say("ID copied");
              }}
            >
              <Copy />
              Copy ID
            </button>
            <button onClick={() => show(false)}>
              <X />
            </button>
          </section>
        )}
        {tab === "today" && (
          <div className="today">
            <div className="stack">
              {day === today &&
                nextBlock &&
                inMinutes <= s.lead &&
                nextBlock.b.notify &&
                Date.now() > snooze &&
                !s.actual[today]?.some((a) => a.id === nextBlock.b.id) && (
                  <section>
                    <small>In {inMinutes} min</small>
                    <h2>{nextBlock.b.title}</h2>
                    <div className="row" style={{ flexWrap: "wrap" }}>
                      <button onClick={() => delay(Date.now() + 300000)}>
                        Snooze 5m
                      </button>
                      <button
                        onClick={() =>
                          save((n) => respond(n, today, nextBlock.b, "skip"))
                        }
                      >
                        Skip
                      </button>
                      {current?.end === nextBlock.b.start && (
                        <button
                          onClick={() =>
                            save((n) =>
                              respond(n, today, nextBlock.b, "extend"),
                            )
                          }
                        >
                          Extend current 10m
                        </button>
                      )}
                    </div>
                  </section>
                )}
              {day === today && (
                <section className="live">
                  <small>RIGHT NOW</small>
                  <h2>
                    {logged?.status === "skipped"
                      ? "Skipped"
                      : logged?.title || current?.title || "Open time"}
                  </h2>
                  {current ? (
                    <>
                      <p>
                        {clock(current.start)} – {clock(current.end)}
                      </p>
                      <strong className="timer">
                        {clock(Math.floor(remaining / 60))}:
                        {String(remaining % 60).padStart(2, "0")}
                      </strong>
                      <progress
                        value={
                          1 - remaining / ((current.end - current.start) * 60)
                        }
                        max="1"
                      />
                      {!logged &&
                        s.confirm &&
                        min - current.start >= 5 &&
                        Date.now() > prompt && (
                          <div className="ask">
                            Still on plan?{" "}
                            <button
                              onClick={() => promptAt(Date.now() + 300000)}
                            >
                              Ask in 5 min
                            </button>
                          </div>
                        )}
                      <div className="row">
                        <button
                          className="blue"
                          onClick={() =>
                            save((n) => respond(n, today, current, "confirm"))
                          }
                        >
                          <Check />
                          {logged?.status === "confirmed"
                            ? "Confirmed"
                            : "Confirm"}
                        </button>
                        <button
                          className="outline"
                          onClick={() =>
                            save((n) => respond(n, today, current, "skip"))
                          }
                        >
                          Skip
                        </button>
                      </div>
                    </>
                  ) : (
                    <p>
                      {upcoming.length
                        ? "Your next block starts " +
                          nice(upcoming[0].d) +
                          " at " +
                          clock(upcoming[0].b.start) +
                          "."
                        : "Add a block here or build your " + ""}
                      {!upcoming.length && link("routine", "default week.")}
                    </p>
                  )}
                  <button
                    className="outline"
                    onClick={() => open(today, min, undefined, true)}
                  >
                    <Plus />
                    Log actual activity
                  </button>
                </section>
              )}
              <section>
                <h2>{day === today ? "Up next" : "Day plan"}</h2>
                {(day === today
                  ? upcoming
                  : plan(s, day).map((b) => ({ b, d: day }))
                ).map(({ b, d }) =>
                  activityMenu(
                    <button
                      className="next"
                      style={tint(b)}
                      onClick={() => open(d, 0, b)}
                    >
                      <span>
                        {b.title}
                        <small>
                          {nice(d)} · {clock(b.start)}
                        </small>
                      </span>
                      {duration(b.end - b.start)}
                    </button>,
                    d,
                    b,
                    b,
                    false,
                    false,
                  ),
                )}
                {!plan(s, day).length && <p>No blocks planned for this day.</p>}
              </section>
              <small>
                Striped blocks are assumed. Tap one to confirm or correct it.
              </small>
            </div>
            {grid([day], true)}
          </div>
        )}
        {isRoutine && (
          <p>
            Changes apply from the next minute onward. Earlier plans and dates
            with their own edits stay unchanged.
          </p>
        )}
        {(isRoutine || tab === "week") && grid(dates, compare && !isRoutine)}
        {tab === "reports" && reports()}
        {tab === "settings" && (
          <div className="stack settings">
            <section>
              <h2>Categories</h2>
              {s.categories.map((c) => (
                <div className="row" key={c.id}>
                  <button onClick={() => setCat(c)}>
                    <span className="dot" style={{ background: c.color }} />
                    {c.name}
                  </button>
                  <button
                    aria-label="Delete category"
                    onClick={() =>
                      confirm("Remove this category from every block?") &&
                      save((n) => {
                        n.categories = n.categories.filter(
                          (a) => a.id !== c.id,
                        );
                        for (const map of [n.defaults, n.overrides, n.actual])
                          for (const b of Object.values(map).flat())
                            if (b.category === c.id) delete b.category;
                      })
                    }
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
              <form
                className="row"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (
                    await save((n) => {
                      n.categories = [
                        ...n.categories.filter((c) => c.id !== cat.id),
                        { ...cat, id: cat.id || uid() },
                      ];
                    })
                  )
                    setCat({ name: "", color: blue, id: "" });
                }}
              >
                <ColourPicker
                  value={cat.color}
                  onChange={(color) => setCat({ ...cat, color })}
                />
                <input
                  aria-label="Category name"
                  placeholder="Category name"
                  required
                  value={cat.name}
                  onChange={(e) => setCat({ ...cat, name: e.target.value })}
                />
                <button className="blue">{cat.id ? "Update" : "Add"}</button>
              </form>
            </section>
            <section>
              <h2>Reminders</h2>
              <p>
                All subscribed devices · {devices.data?.count || 0} connected
              </p>
              <div className="field">
                Reminder timing
                <LeadPicker
                  value={s.lead}
                  onChange={(v) =>
                    save((n) => {
                      n.lead = v;
                    })
                  }
                />
              </div>
              <label className="row">
                <Switch
                  checked={s.confirm}
                  onCheckedChange={(v) =>
                    save((n) => {
                      n.confirm = v;
                    })
                  }
                />
                Ask whether I’m on track after 5 minutes
              </label>
              <button className="outline" onClick={pushToggle}>
                <Bell />
                {devices.data?.enabled
                  ? "Disable on this device"
                  : "Enable on this device"}
              </button>
              {devices.data?.enabled && (
                <button
                  onClick={async () => {
                    try {
                      const result = await api("test-push", "POST", {});
                      say("Test sent to " + result.sent + " devices");
                    } catch (e: any) {
                      say(e.message);
                    }
                  }}
                >
                  Send test notification
                </button>
              )}
              <p>
                On iPhone, use Add to Home Screen first. Dismissal sync depends
                on browser support.
              </p>
            </section>
            <section>
              <h2>Account</h2>
              <p>
                Your private ID and planner URL grant full access. Keep both
                private.
              </p>
              <div className="row">
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(uuid);
                    say("ID copied");
                  }}
                >
                  <Copy />
                  Copy ID
                </button>
                <a href="/api-guide.html" target="_blank" rel="noreferrer">
                  REST API ↗
                </a>
                <a
                  href={
                    "data:application/json;charset=utf-8," +
                    encodeURIComponent(JSON.stringify(q.data, null, 2))
                  }
                  download="daymark.json"
                >
                  <Download />
                  Export
                </a>
                <Theme />
                <button
                  onClick={async () => {
                    if (devices.data?.enabled) await pushToggle();
                    delete localStorage.daymark;
                    location.replace("/");
                  }}
                >
                  <LogOut />
                  Sign out
                </button>
              </div>
            </section>
          </div>
        )}
      </main>
      <Dialog.Root open={!!edit} onOpenChange={(v) => !v && setEdit(undefined)}>
        <Dialog.Portal>
          <Dialog.Overlay className="veil" />
          {edit && (
            <Dialog.Content className="dialog" aria-describedby={undefined}>
              <Dialog.Title>
                {edit.original ? "Edit" : "Add"}{" "}
                {edit.log ? "actual activity" : "block"}
              </Dialog.Title>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commit(edit);
                }}
              >
                <label>
                  Activity
                  <input
                    required
                    maxLength={80}
                    value={edit.b.title}
                    placeholder="What are you doing?"
                    onChange={(e) =>
                      setEdit({
                        ...edit,
                        b: { ...edit.b, title: e.target.value },
                      })
                    }
                  />
                </label>
                <div className="field">
                  {isRoutine ? "Default weekday" : "Date"}
                  {isRoutine ? (
                    <Choices
                      label="Default weekday"
                      value={weekday(edit.d)}
                      options={days.map((id, i) => ({
                        id,
                        name: nice(dates[i], "EEEE"),
                      }))}
                      onChange={(v) =>
                        setEdit({ ...edit, d: dates[days.indexOf(v)] })
                      }
                    />
                  ) : (
                    <DatePicker
                      value={edit.d}
                      onChange={(d) => setEdit({ ...edit, d })}
                    />
                  )}
                </div>
                <div className="row">
                  {(["start", "end"] as const).map((k) => {
                    const label = k === "start" ? "Start" : "End";
                    return (
                      <div key={k} className="field">
                        {label}
                        <TimePicker
                          label={label}
                          value={edit.b[k]}
                          onChange={(v) => {
                            const b = { ...edit.b, [k]: v };
                            if (k === "start" && v >= b.end)
                              b.end = Math.min(
                                1440,
                                v + Math.max(1, edit.b.end - edit.b.start),
                              );
                            setEdit({ ...edit, b });
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
                {overlaps.length > 0 && (
                  <small
                    role="status"
                    style={{
                      marginTop: 10,
                      color: "var(--accent)",
                      overflowWrap: "anywhere",
                    }}
                  >
                    {overlaps.length === 1
                      ? overlaps[0].start < edit.b.start &&
                        overlaps[0].end > edit.b.end
                        ? `Splits “${overlaps[0].title}” into ${clock(overlaps[0].start)}–${clock(edit.b.start)} and ${clock(edit.b.end)}–${clock(overlaps[0].end)}.`
                        : overlaps[0].start >= edit.b.start &&
                            overlaps[0].end <= edit.b.end
                          ? `Replaces “${overlaps[0].title}”.`
                          : `Shortens “${overlaps[0].title}”.`
                      : `Replaces overlapping time in ${overlaps.length} blocks. Fully covered blocks will be removed.`}
                  </small>
                )}
                <div className="field">
                  Category
                  <Choices
                    label="Category"
                    value={edit.b.category || "@none"}
                    options={[
                      { id: "@none", name: "Uncategorized" },
                      ...s.categories,
                    ]}
                    onChange={(v) =>
                      setEdit({
                        ...edit,
                        b: {
                          ...edit.b,
                          category: v === "@none" ? undefined : v,
                        },
                      })
                    }
                  />
                </div>
                {edit.log ? (
                  <div className="field">
                    Tracking
                    <Choices
                      label="Tracking"
                      value={edit.b.status || "changed"}
                      options={["confirmed", "changed", "skipped"].map(
                        (id) => ({
                          id,
                          name: id[0].toUpperCase() + id.slice(1),
                        }),
                      )}
                      onChange={(v) =>
                        setEdit({
                          ...edit,
                          b: { ...edit.b, status: v as Block["status"] },
                        })
                      }
                    />
                  </div>
                ) : (
                  <label className="row">
                    <Switch
                      checked={edit.b.notify}
                      onCheckedChange={(notify) =>
                        setEdit({ ...edit, b: { ...edit.b, notify } })
                      }
                    />
                    Notify me
                  </label>
                )}
                <div className="row">
                  {edit.original && (
                    <button
                      type="button"
                      aria-label="Delete block"
                      onClick={() => commit(edit, true)}
                    >
                      <Trash2 />
                    </button>
                  )}
                  <Dialog.Close asChild>
                    <button type="button">Cancel</button>
                  </Dialog.Close>
                  <button className="blue" disabled={busy}>
                    Save
                  </button>
                </div>
              </form>
            </Dialog.Content>
          )}
        </Dialog.Portal>
      </Dialog.Root>
      {notice && (
        <div role="alert" className="toast">
          {notice}
        </div>
      )}
    </div>
  );
}
