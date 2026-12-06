import type { SVGProps } from "react";
import { ArrowLeft, ArrowRight, CalendarDays, Check, ChevronDown, ClipboardPaste, Clock3, Compass, Crown, Flag, House, Inbox, Lightbulb, MapPin, Monitor, Moon, MoreHorizontal, Pause, Play, Plus, Send, Square, Sun, Trophy, UserRound, UsersRound, WifiOff, X } from "lucide-react";

const icons = {
  arrow: ArrowRight, back: ArrowLeft, calendar: CalendarDays, check: Check,
  chevron: ChevronDown, clock: Clock3, compass: Compass, flag: Flag, game: House, rating: Trophy,
  light: Lightbulb, menu: MoreHorizontal, paste: ClipboardPaste, pin: MapPin, profile: UserRound,
  sun: Sun, moon: Moon, system: Monitor, team: UsersRound, telegram: Send, offline: WifiOff,
  crown: Crown, inbox: Inbox, plus: Plus, close: X,
  play: Play, pause: Pause, stop: Square,
};

export function Icon({ name, ...props }: SVGProps<SVGSVGElement> & { name: keyof typeof icons }) {
  const Glyph = icons[name];
  return <Glyph aria-hidden="true" size={20} strokeWidth={1.7} {...props} />;
}
