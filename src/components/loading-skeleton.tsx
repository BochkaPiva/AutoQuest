import "./loading-skeleton.css";

export function Bone({ width, className = "" }: { width?: number; className?: string }) {
  return <span aria-hidden="true" className={`skeleton-bone ${className}`} style={width ? { width: `${width}%` } : undefined} />;
}

export function LoadingSkeleton({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="loading-skeleton">
    <span className="visually-hidden" role="status">{label}</span>
    <div aria-hidden="true">{children}</div>
  </div>;
}
