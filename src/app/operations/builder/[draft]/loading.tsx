import { WorkspaceLoadingSignal } from "@/components/workspace-loading";

export default function LoadingDraft() {
  return <main className="workspace-loading" id="main" data-workspace-loading>
    <div role="status"><WorkspaceLoadingSignal message="Открываем черновик…" /></div>
  </main>;
}
