import { useState } from "react";
import { CalendarDays, Check, ChevronDown, Clock3 } from "lucide-react";
import { format, parseISO } from "date-fns";
import { clock, minute } from "./model";
import { Popover, PopoverTrigger, PopoverContent } from "./ui/popover";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectItem,
  SelectContent,
} from "./ui/select";
import { Calendar } from "./ui/calendar";
import { Button } from "./ui/button";

type Picker<T> = { value: T; onChange: (value: T) => void };
type Choice = { id: string; name: string; color?: string };
export function Choices({
  value,
  onChange,
  label,
  options,
}: Picker<string> & { label: string; options: Choice[] }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="picker">
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" align="start" collisionPadding={10}>
        {options.map((o) => (
          <SelectItem key={o.id} value={o.id} textValue={o.name}>
            <span className="choice">
              {o.color && (
                <span className="dot" style={{ background: o.color }} />
              )}
              {o.name}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function DatePicker({ value, onChange }: Picker<string>) {
  const [open, setOpen] = useState(false);
  const date = parseISO(value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          type="button"
          className="picker"
          aria-label="Date"
        >
          <CalendarDays />
          {format(date, "EEE, d MMM yyyy")}
          <ChevronDown />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={8} className="w-auto p-0">
        <Calendar
          mode="single"
          required
          weekStartsOn={1}
          selected={date}
          defaultMonth={date}
          onSelect={(d) => {
            onChange(format(d, "yyyy-MM-dd"));
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
function parseClock(s: string, end: boolean) {
  const m = s.trim().match(/^(\d{1,2}):?([0-5]\d)$/);
  if (!m || Number(m[1]) > 23) return end && /^24:?00$/.test(s) ? 1440 : null;
  const v = minute(m[1].padStart(2, "0") + ":" + m[2]);
  return end && !v ? 1440 : v;
}
export function TimePicker({
  value,
  onChange,
  label,
}: Picker<number> & { label: string }) {
  const [open, setOpen] = useState(false),
    [draft, set] = useState(clock(value));
  const end = label === "End",
    number = parseClock(draft, end);
  const selected = number === 1440 ? 0 : (number ?? value);
  function apply(n: number) {
    onChange(n);
    setOpen(false);
  }
  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        if (v) set(clock(value));
        setOpen(v);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="picker"
          aria-label={label}
        >
          <Clock3 />
          {clock(value)}
          <ChevronDown />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        collisionPadding={8}
        className="time-menu"
        onOpenAutoFocus={(e) => {
          if (window.matchMedia("(pointer: coarse)").matches)
            e.preventDefault();
        }}
      >
        <div className="row">
          <input
            aria-label={label + " time"}
            aria-invalid={number === null}
            inputMode="numeric"
            value={draft}
            maxLength={5}
            onFocus={(e) => e.target.select()}
            onChange={(e) => set(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (number !== null) apply(number);
              }
            }}
          />
          <Button
            type="button"
            disabled={number === null}
            onClick={() => number !== null && apply(number)}
          >
            Apply
          </Button>
        </div>
        <small>Hour</small>
        <div className="digits">
          {Array.from({ length: 24 }, (_, i) => (
            <Button
              variant="ghost"
              type="button"
              key={i}
              aria-label={"Hour " + pad(i)}
              aria-pressed={Math.floor(selected / 60) === i}
              onClick={() => set(pad(i) + ":" + pad(selected % 60))}
            >
              {pad(i)}
            </Button>
          ))}
        </div>
        <small>Minute</small>
        <div className="digits">
          {Array.from({ length: 12 }, (_, i) => i * 5).map((i) => (
            <Button
              variant="ghost"
              type="button"
              key={i}
              aria-label={"Minute " + pad(i)}
              aria-pressed={selected % 60 === i}
              onClick={() => {
                const n = (Math.floor(selected / 60) % 24) * 60 + i;
                apply(n === 0 && end ? 1440 : n);
              }}
            >
              {pad(i)}
            </Button>
          ))}
        </div>
        {end && (
          <Button
            type="button"
            variant="ghost"
            className="w-full mt-2"
            onClick={() => apply(1440)}
          >
            Midnight · 24:00
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}

const colors = [
  "#548dff",
  "#2563eb",
  "#6366f1",
  "#a58afa",
  "#bd72e7",
  "#e47fac",
  "#f55562",
  "#ff964a",
  "#eaba46",
  "#a3cc45",
  "#46bc76",
  "#50c9ad",
  "#56c4ee",
  "#8091b7",
  "#91a5a6",
];
export function ColourPicker({ value, onChange }: Picker<string>) {
  const [open, toggle] = useState(false),
    [text, set] = useState(value);
  const hex = text.startsWith("#") ? text : "#" + text;
  const valid = /^#[0-9a-f]{6}$/i.test(hex);
  function pick(c: string) {
    onChange(c);
    toggle(false);
  }
  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        if (v) set(value);
        toggle(v);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          aria-label="Category colour"
          className="swatch"
        >
          <span style={{ background: value }} />
          <ChevronDown />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={10}>
        <div className="palette">
          {colors.map((c) => (
            <button
              type="button"
              key={c}
              aria-label={c}
              style={{ background: c }}
              onClick={() => pick(c)}
            >
              {value.toLowerCase() === c && <Check />}
            </button>
          ))}
        </div>
        <div className="row">
          <input
            aria-label="Hex colour"
            maxLength={7}
            value={text}
            onChange={(e) => set(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (valid) pick(hex);
              }
            }}
          />
          <Button type="button" disabled={!valid} onClick={() => pick(hex)}>
            Apply
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
export function LeadPicker({ value, onChange }: Picker<number>) {
  const [open, toggle] = useState(false),
    [text, set] = useState("");
  const valid = /^\d{1,3}$/.test(text) && Number(text) <= 120;
  function pick(n: number) {
    onChange(n);
    toggle(false);
  }
  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        if (v) set(String(value));
        toggle(v);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="picker"
          aria-label="Reminder timing"
        >
          <Clock3 />
          {value === 0 ? "At start" : value + " min before"}
          <ChevronDown />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={8}>
        <div className="presets">
          {[0, 5, 10, 15, 30, 60].map((n) => (
            <Button
              type="button"
              variant="ghost"
              key={n}
              aria-pressed={value === n}
              onClick={() => pick(n)}
            >
              {n ? n + " min" : "At start"}
            </Button>
          ))}
        </div>
        <small>Custom minutes · 0–120</small>
        <div className="row">
          <input
            aria-label="Custom minutes"
            inputMode="numeric"
            maxLength={3}
            value={text}
            onChange={(e) => set(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && valid) pick(+text);
            }}
          />
          <Button type="button" disabled={!valid} onClick={() => pick(+text)}>
            Apply
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
