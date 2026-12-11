import Image from "next/image";

export function WorkspaceLoadingSignal({ message }: { message: string }) {
  return <div className="workspace-loading-signal">
    <Image src="/brand/monogram.webp" alt="" width={440} height={198} unoptimized />
    <p>{message}</p>
    <span className="workspace-loading-track" aria-hidden="true" />
  </div>;
}
