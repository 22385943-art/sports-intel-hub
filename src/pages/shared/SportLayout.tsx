import { lazy, Suspense, useEffect, useRef } from "react";
import { Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { AppSidebar } from "@/components/shared/AppSidebar";
import { DataFooter } from "@/components/shared/DataFooter";
import { ErrorBoundary } from "@/components/shared/ErrorBoundary";
import { Header } from "@/components/shared/Header";
import { EmptyState, PageLoader, RetryButton } from "@/components/shared/States";
import { SidebarProvider } from "@/components/ui/sidebar";
import { SportProvider, useSport } from "@/contexts/SportContext";
import { useFreshData } from "@/hooks/useNba";
import NotFound from "@/pages/NotFound";
import ComingSoon from "@/pages/shared/ComingSoon";
import { getSeasonStatus } from "@/services/sports/nbaService";

// Cada página se descarga al abrirla, no todas al entrar en la web.
const NBADashboard = lazy(() => import("@/pages/nba/Dashboard"));
const NBAPlayers = lazy(() => import("@/pages/nba/Players"));
const NBAPlayerProfile = lazy(() => import("@/pages/nba/PlayerProfile"));
const NBATeams = lazy(() => import("@/pages/nba/Teams"));
const NBATeamProfile = lazy(() => import("@/pages/nba/TeamProfile"));
const NBAStandings = lazy(() => import("@/pages/nba/Standings"));
const NBAAnalytics = lazy(() => import("@/pages/nba/Analytics"));
const NBACompare = lazy(() => import("@/pages/nba/Compare"));
const NBACompareTeams = lazy(() => import("@/pages/nba/CompareTeams"));
const NBASynergy = lazy(() => import("@/pages/nba/Synergy"));
const NBASchedule = lazy(() => import("@/pages/nba/Schedule"));
const NBAGamePreview = lazy(() => import("@/pages/nba/GamePreview"));
const NBARankings = lazy(() => import("@/pages/nba/Rankings"));
const NBAAwardsTracker = lazy(() => import("@/pages/nba/AwardsTracker"));
const NBAPredictions = lazy(() => import("@/pages/nba/Predictions"));
const NBAProjections = lazy(() => import("@/pages/nba/Projections"));
const NBAContracts = lazy(() => import("@/pages/nba/Contracts"));
const NBATrades = lazy(() => import("@/pages/nba/Trades"));
const NBAGamesHub = lazy(() => import("@/pages/nba/GamesHub"));
const Favorites = lazy(() => import("@/pages/shared/Favorites"));

/** Al ir de un jugador (o equipo, o partido) a otro la página se crea de nuevo: nunca se ve la ficha de uno con datos de otro. */
const Fresh = ({ page: Page }: { page: React.ComponentType }) => { const { id } = useParams(); return <Page key={id} />; };
/** El acta tuvo su propia dirección: los enlaces antiguos siguen valiendo. */
const ToGame = () => <Navigate to={`/nba/games/${useParams().id}?tab=boxscore`} replace />;

function SportRoutes() {
  const { sportConfig, isValidSport } = useSport();
  if (!isValidSport) return <NotFound />;
  if (!sportConfig.enabled) return <ComingSoon />;
  if (!getSeasonStatus()) return (
    <EmptyState title="NBA data is not available right now" className="my-16">
      <p>The data files could not be loaded. It may be a connection problem.</p>
      <RetryButton />
    </EmptyState>
  );
  return (
    <Routes>
      <Route index element={<NBADashboard />} />
      <Route path="players" element={<NBAPlayers />} />
      <Route path="players/:id" element={<Fresh page={NBAPlayerProfile} />} />
      <Route path="teams" element={<NBATeams />} />
      <Route path="teams/:id" element={<Fresh page={NBATeamProfile} />} />
      <Route path="standings" element={<NBAStandings />} />
      <Route path="schedule" element={<NBASchedule />} />
      <Route path="games/:id" element={<Fresh page={NBAGamePreview} />} />
      <Route path="games/:id/boxscore" element={<ToGame />} />
      <Route path="analytics" element={<NBAAnalytics />} />
      <Route path="compare" element={<NBACompare />} />
      <Route path="compare-teams" element={<NBACompareTeams />} />
      <Route path="synergy" element={<NBASynergy />} />
      <Route path="rankings" element={<NBARankings />} />
      <Route path="awards" element={<NBAAwardsTracker />} />
      <Route path="predictions" element={<NBAPredictions />} />
      <Route path="projections" element={<NBAProjections />} />
      <Route path="contracts" element={<NBAContracts />} />
      <Route path="trades" element={<NBATrades />} />
      <Route path="arena" element={<NBAGamesHub />} />
      <Route path="favorites" element={<Favorites />} />
      <Route path="home" element={<Navigate to="/nba" replace />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

function AnimatedContent() {
  const { pathname } = useLocation(), main = useRef<HTMLElement>(null);
  useFreshData();
  useEffect(() => { main.current?.scrollTo(0, 0); window.scrollTo(0, 0); }, [pathname]);

  return (
    <div className="flex-1 flex flex-col min-w-0 relative">
      <Header />
      <main ref={main} className="flex-1 relative overflow-x-clip">
        {/* Luces de fondo: fijas, para no gastar batería con una animación continua */}
        <div aria-hidden className="fixed inset-0 z-0 pointer-events-none overflow-hidden mix-blend-screen">
          <div className="absolute inset-0 bg-noise opacity-50 mix-blend-overlay z-10" />
          <div className="absolute -top-[400px] -left-[200px] w-[1000px] h-[1000px] rounded-full bg-cyan-900/[0.15] opacity-20 blur-[150px]" />
          <div className="absolute top-[20%] right-[-400px] w-[900px] h-[900px] rounded-full bg-emerald-900/[0.12] opacity-20 blur-[180px]" />
          <div className="absolute -bottom-[300px] left-[10%] w-[1000px] h-[1000px] rounded-full bg-rose-900/[0.12] opacity-20 blur-[160px]" />
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={pathname}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 p-4 sm:p-6 lg:p-10"
          >
            <ErrorBoundary>
              <Suspense fallback={<PageLoader />}>
                <SportRoutes />
              </Suspense>
            </ErrorBoundary>
          </motion.div>
        </AnimatePresence>
        <DataFooter />
      </main>
    </div>
  );
}

export default function SportLayout() {
  return (
    <MotionConfig reducedMotion="user">
      <SportProvider>
        <SidebarProvider>
          <div className="min-h-screen flex w-full bg-background selection:bg-primary/30 selection:text-primary">
            <AppSidebar />
            <AnimatedContent />
          </div>
        </SidebarProvider>
      </SportProvider>
    </MotionConfig>
  );
}
