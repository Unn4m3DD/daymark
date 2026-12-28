import { useState, type ReactElement } from "react";
import {
  Bell,
  BellOff,
  Check,
  Copy,
  Pencil,
  Scissors,
  SkipForward,
  Trash2,
} from "lucide-react";
import { clock, type Block } from "./model";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
} from "./ui/context-menu";

type Props = {
  children: ReactElement;
  block: Block;
  timeline: boolean;
  edit: () => void;
  duplicate?: () => void;
  split?: (at: number) => void;
  toggleReminder?: () => void;
  track?: (status: "confirmed" | "skipped") => void;
  remove?: () => void;
  log: boolean;
};
export function ActivityMenu({
  children,
  block: b,
  timeline,
  edit,
  duplicate,
  split,
  toggleReminder,
  track,
  remove,
  log,
}: Props) {
  const mid = Math.floor((b.start + b.end) / 2);
  const [point, setPoint] = useState<number>();
  const at =
    point !== undefined && point > b.start && point < b.end ? point : mid;
  return (
    <ContextMenu
      onOpenChange={(open) => {
        if (!open) setPoint(undefined);
      }}
    >
      <ContextMenuTrigger
        asChild
        data-slot={undefined}
        onContextMenu={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const pos = (e.clientY - rect.top) / rect.height;
          setPoint(
            timeline && pos > 0 && pos < 1
              ? Math.round((b.start + pos * (b.end - b.start)) / 5) * 5
              : mid,
          );
        }}
      >
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent
        className="activity-menu"
        collisionPadding={8}
        onClick={(e) => e.stopPropagation()}
      >
        <ContextMenuLabel>
          <strong>{b.title}</strong>
          <small>
            {clock(b.start)} – {clock(b.end)}
          </small>
        </ContextMenuLabel>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={edit}>
          <Pencil />
          Edit activity
        </ContextMenuItem>
        {duplicate && (
          <ContextMenuItem onSelect={duplicate}>
            <Copy />
            Duplicate…
          </ContextMenuItem>
        )}
        {split && b.end - b.start > 1 && (
          <ContextMenuItem onSelect={() => split(at)}>
            <Scissors />
            Split at {clock(at)}
          </ContextMenuItem>
        )}
        {toggleReminder && (
          <ContextMenuItem onSelect={toggleReminder}>
            {b.notify ? <BellOff /> : <Bell />}
            {b.notify ? "Turn off reminder" : "Turn on reminder"}
          </ContextMenuItem>
        )}
        {track && (
          <>
            <ContextMenuSeparator />
            {b.status !== "confirmed" && (
              <ContextMenuItem onSelect={() => track("confirmed")}>
                <Check />
                Confirm activity
              </ContextMenuItem>
            )}
            {b.status !== "skipped" && (
              <ContextMenuItem onSelect={() => track("skipped")}>
                <SkipForward />
                Skip activity
              </ContextMenuItem>
            )}
          </>
        )}
        {remove && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem className="remove-activity" onSelect={remove}>
              <Trash2 />
              {log ? "Remove log" : "Delete activity"}
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}
