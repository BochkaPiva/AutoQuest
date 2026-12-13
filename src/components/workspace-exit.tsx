import { LogOut } from "lucide-react";
import { WorkspaceLink } from "./workspace-transition";

export function WorkspaceExit() {
  return <WorkspaceLink href="/games" resume className="workspace-exit" aria-label="На платформу">
    <span><LogOut size={16} aria-hidden="true" /><span>На платформу</span></span>
  </WorkspaceLink>;
}
