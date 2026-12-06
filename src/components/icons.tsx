import type { SVGProps } from "react";
import { ArrowLeft, ArrowRight, CalendarDays, Check, ChevronDown, ClipboardPaste, Clock3, Compass, Flag, House, Lightbulb, MapPin, Monitor, Moon, MoreHorizontal, Send, Sun, Trophy, UserRound, UsersRound, WifiOff } from "lucide-react";

const icons = {
  arrow: ArrowRight, back: ArrowLeft, calendar: CalendarDays, check: Check,
  chevron: ChevronDown, clock: Clock3, compass: Compass, flag: Flag, game: House, rating: Trophy,
  light: Lightbulb, menu: MoreHorizontal, paste: ClipboardPaste, pin: MapPin, profile: UserRound,
  sun: Sun, moon: Moon, system: Monitor, team: UsersRound, telegram: Send, offline: WifiOff,
};

export function Icon({ name, ...props }: SVGProps<SVGSVGElement> & { name: keyof typeof icons }) {
  const Glyph = icons[name];
  return <Glyph aria-hidden="true" size={20} strokeWidth={1.7} {...props} />;
}
