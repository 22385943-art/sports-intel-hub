import type { ReactNode } from "react";
import { CloudOff, Loader2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export const PageLoader = ({ label = "Loading data..." }: { label?: string }) => (
  <div role="status" className="flex flex-col items-center justify-center min-h-[60vh] gap-5">
    <Loader2 className="h-10 w-10 text-primary animate-spin" />
    <p className="text-xs font-bold uppercase tracking-[0.25em] text-muted-foreground">{label}</p>
  </div>
);

interface EmptyStateProps { icon?: LucideIcon; title: string; children?: ReactNode; className?: string }
/** Hueco sin datos: dice qué falta y por qué, en vez de enseñar números de relleno. */
export const EmptyState = ({ icon: Icon = CloudOff, title, children, className }: EmptyStateProps) => (
  <div className={cn("flex flex-col items-center justify-center text-center gap-3 rounded-2xl border border-dashed border-white/[0.1] px-6 py-14", className)}>
    <Icon className="h-8 w-8 text-muted-foreground" />
    <p className="text-base font-bold text-foreground">{title}</p>
    {children && <div className="text-sm text-muted-foreground max-w-md">{children}</div>}
  </div>
);

export const RetryButton = ({ onClick = () => window.location.reload(), children = "Try again" }: { onClick?: () => void; children?: ReactNode }) => (
  <button type="button" onClick={onClick} className="mt-2 rounded-xl border border-primary/30 bg-primary/10 px-5 py-2.5 text-sm font-bold text-primary hover:bg-primary/20 transition-colors">{children}</button>
);
