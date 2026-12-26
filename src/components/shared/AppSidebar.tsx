import { useEffect } from "react";
import { ArrowLeftRight, BadgeDollarSign, BarChart3, Calendar, ChevronDown, Gamepad2, Percent, GitCompare, LayoutDashboard, ListOrdered, Medal, Network, Shield, Star, TrendingUp, Trophy, Users } from "lucide-react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarSeparator, useSidebar } from "@/components/ui/sidebar";
import { useSport } from "@/contexts/SportContext";
import { getSeasonStatus } from "@/services/sports/nbaService";

const NBA_ITEMS = [
  { title: "Dashboard", path: "", icon: LayoutDashboard },
  { title: "Schedule", path: "/schedule", icon: Calendar },
  { title: "Players", path: "/players", icon: Users },
  { title: "Teams", path: "/teams", icon: Shield },
  { title: "Standings", path: "/standings", icon: Trophy },
  { title: "Rankings", path: "/rankings", icon: ListOrdered },
  { title: "Awards Race", path: "/awards", icon: Medal },
  { title: "Predictions", path: "/predictions", icon: Percent },
  { title: "Projections", path: "/projections", icon: TrendingUp },
  { title: "Trade Ideas", path: "/trades", icon: ArrowLeftRight },
  { title: "Bargains & Overpaid", path: "/contracts", icon: BadgeDollarSign },
  { title: "Favorites", path: "/favorites", icon: Star },
  { title: "Analytics", path: "/analytics", icon: BarChart3 },
  { title: "Player Compare", path: "/compare", icon: GitCompare },
  { title: "Team Compare", path: "/compare-teams", icon: GitCompare },
  { title: "Lineups", path: "/synergy", icon: Network },
  { title: "Games", path: "/arena", icon: Gamepad2 },
];

export function AppSidebar() {
  const { sport, sportConfig, allSports } = useSport();
  const { pathname } = useLocation(), navigate = useNavigate(), { setOpenMobile } = useSidebar();
  const status = getSeasonStatus();
  useEffect(() => setOpenMobile(false), [pathname, setOpenMobile]);

  return (
    <Sidebar className="bg-sidebar-background/80 backdrop-blur-2xl border-r border-border/50">
      <SidebarHeader className="p-4">
        <DropdownMenu>
          <DropdownMenuTrigger className="flex items-center gap-3 w-full rounded-xl px-3 py-3 hover:bg-white/[0.03] transition-colors text-left border border-transparent hover:border-white/[0.06] group">
            <span className="text-xl" aria-hidden>{sportConfig.icon}</span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-black tracking-tight text-foreground truncate">{sportConfig.name}</span>
              <span className="block text-[11px] text-muted-foreground font-mono font-bold uppercase tracking-[0.2em]">Intel Hub</span>
            </span>
            <ChevronDown className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-52 bg-popover border-border/50 shadow-2xl">
            {allSports.map((s) => (
              <DropdownMenuItem key={s.slug} disabled={!s.enabled} onClick={() => navigate(`/${s.slug}`)} className="gap-3 rounded-lg">
                <span aria-hidden>{s.icon}</span>
                <span className="font-semibold text-sm">{s.name}</span>
                {!s.enabled && <span className="ml-auto text-[11px] text-muted-foreground">Soon</span>}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarHeader>

      <SidebarSeparator className="bg-border/30" />

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground font-extrabold px-5 mb-1">Navigation</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {sport === "nba" && NBA_ITEMS.map((item) => {
                const to = `/nba${item.path}`, active = item.path ? pathname === to || pathname.startsWith(`${to}/`) : /^\/nba\/?$/.test(pathname);
                return (
                  <SidebarMenuItem key={item.path}>
                    <SidebarMenuButton asChild isActive={active}>
                      <NavLink to={to} end={!item.path} className={`gap-3 rounded-xl mx-2 px-3 py-2.5 transition-colors border ${active ? "bg-primary/[0.08] text-primary border-primary/20" : "text-muted-foreground hover:text-foreground hover:bg-white/[0.03] border-transparent hover:border-white/[0.05]"}`}>
                        <item.icon className="h-4 w-4" />
                        <span className="text-[13px] font-bold">{item.title}</span>
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      {sport === "nba" && status && (
        <SidebarFooter className="p-4">
          <p className="rounded-xl bg-white/[0.02] border border-white/[0.05] p-3 text-xs text-muted-foreground"><strong className="block text-foreground">{status.temporada}</strong>{status.fase === 3 ? "Playoffs" : status.fase === 5 ? "Play-In Tournament" : "Regular season"}</p>
        </SidebarFooter>
      )}
    </Sidebar>
  );
}
