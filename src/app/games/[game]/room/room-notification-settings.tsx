import { Bell, ChevronDown, ChevronRight, Send } from "lucide-react";
import Link from "next/link";
import { useId } from "react";
import type { LiveRoom } from "@/lib/live-game-room";
import { RoomPushSettings } from "./room-push-settings";
import "./room-notification-settings.css";

type Props = {
  pushPublicKey: string | null;
  pushEnabled: boolean;
  endpoint: string;
  player: string;
  offline: boolean;
  telegramNotice: LiveRoom["telegramNotice"];
  telegramDeliveryReady: boolean;
  telegramPending: boolean;
  telegramError: string;
  onTelegramChange: (enabled: boolean) => Promise<void>;
  miniApp: boolean;
};

export function RoomNotificationSettings({ pushPublicKey, pushEnabled, endpoint, player, offline,
  telegramNotice, telegramDeliveryReady, telegramPending, telegramError, onTelegramChange, miniApp }: Props) {
  const telegramHint = useId();
  const telegram = telegramNotice && (telegramDeliveryReady || telegramNotice.enabled) ? telegramNotice : null;
  const telegramStatus = telegramPending ? "Сохраняем…" : telegramError ||
    (!telegramDeliveryReady ? "Доставка в Telegram временно недоступна." : "");

  if (!pushPublicKey && !pushEnabled && !telegram) return null;
  return <details className="room-game-notifications">
    <summary>
      <Bell aria-hidden="true" />
      Уведомления этой игры
      <ChevronDown className="room-channel-chevron" aria-hidden="true" />
    </summary>
    {offline && <p role="status">Изменить настройки можно после подключения к сети.</p>}
    {(pushPublicKey || pushEnabled) && <RoomPushSettings publicKey={pushPublicKey} initialEnabled={pushEnabled}
      endpoint={endpoint} player={player} offline={offline} />}
    {telegram && <div className="room-channel">
      <label>
        <Send aria-hidden="true" />
        ШУМ в Telegram
        <input type="checkbox" role="switch" checked={telegram.enabled} aria-busy={telegramPending}
          aria-describedby={telegramStatus || !telegram.available ? telegramHint : undefined}
          disabled={telegramPending || offline || (!telegram.enabled && (!telegramDeliveryReady || !telegram.available))}
          onChange={event => void onTelegramChange(event.currentTarget.checked)} />
      </label>
      <div id={telegramHint}>
        {telegramStatus && <p role="status" data-error={Boolean(telegramError)}>{telegramStatus}</p>}
        {!telegram.available && <Link href="/account/shum" target={miniApp ? "_blank" : undefined}
          rel={miniApp ? "noopener noreferrer" : undefined}>
          Проверить подключение ШУМа <ChevronRight aria-hidden="true" />
        </Link>}
      </div>
    </div>}
  </details>;
}
