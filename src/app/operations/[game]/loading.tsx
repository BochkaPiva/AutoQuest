import { DispatchBack, DispatchShell } from "../dispatch-shell";

export default function LoadingOperation() {
  return <DispatchShell>
    <DispatchBack />
    <div className="dispatch-loading" role="status">
      <p className="visually-hidden">Загружаем пульт игры…</p>
      <div className="dispatch-loading-summary" aria-hidden="true"><i /><i /><i /></div>
      <div className="dispatch-loading-columns" aria-hidden="true">
        <div><i /><i /><i /><i /></div><div><i /><i /><i /></div>
      </div>
    </div>
  </DispatchShell>;
}
