import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { History, LogOut, UserPlus } from "lucide-react";
import { Link } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Logo } from "@/components/site/Logo";
import { ThemeToggle } from "@/components/site/ThemeToggle";
import { Overview } from "@/components/admin/Overview";
import { MembersTable } from "@/components/admin/MembersTable";
import { CheckinsPanel } from "@/components/admin/CheckinsPanel";
import { ScanPanel } from "@/components/admin/ScanPanel";
import { OfflineStatus } from "@/components/admin/OfflineStatus";
import { TabletNotificationSettings } from "@/components/admin/TabletNotificationSettings";
import { useAuth } from "@/context/AuthContext";
import { API, apiError, isTabletLocalMode } from "@/lib/api";
import { cacheSetting, getCachedSetting } from "@/lib/offlineStore";

const tabCls = "rounded-none px-3 py-2.5 xs:px-5 text-xs font-bold uppercase tracking-wider data-[state=active]:bg-primary data-[state=active]:text-primary-foreground";

export default function AdminDashboard() {
  const { user, logout } = useAuth();
  const [stats, setStats] = useState(null);
  const [statsError, setStatsError] = useState("");
  const [tick, setTick] = useState(0);

  const loadStats = useCallback(async () => {
    setStatsError("");
    try {
      const { data } = await axios.get(`${API}/admin/stats`, { withCredentials: true });
      setStats(data);
      await cacheSetting("dashboard-stats", data);
    } catch (error) {
      const cached = await getCachedSetting("dashboard-stats").catch(() => null);
      if (cached && !error?.response) {
        setStats(cached);
        setStatsError("Offline view: these figures are from the last successful connection.");
      } else {
        setStats(null);
        setStatsError(apiError(error));
      }
    }
  }, []);
  useEffect(() => { void loadStats(); }, [loadStats, tick]);
  const refresh = () => setTick((t) => t + 1);

  return (
    <div className="min-h-screen bg-background" data-testid="admin-dashboard">
      <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur-xl">
        <div className="safe-x mx-auto flex max-w-7xl items-center justify-between gap-2 py-3 lg:px-8">
            <Logo to="/admin" />
          <div className="flex items-center gap-2 sm:gap-3">
            <ThemeToggle />
            <button onClick={logout} className="inline-flex items-center gap-2 border border-border px-3 py-2 text-xs font-bold uppercase tracking-wider hover:border-primary" data-testid="admin-logout-button"><LogOut className="h-4 w-4" /> <span className="hidden xs:inline">Log out</span></button>
          </div>
        </div>
      </header>
      <main className="safe-x mx-auto max-w-7xl py-8 sm:py-10 lg:px-8">
        <OfflineStatus />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="eyebrow mb-2">Management</p>
            <h1 className="font-display text-5xl uppercase xs:text-6xl">Front desk</h1>
            <p className="text-sm text-muted-foreground">Signed in as {user?.email}{user?.offline ? " · offline session" : ""}. Records marked “sample” are demo data.</p>
            {statsError.startsWith("Offline view:") && <p className="mt-1 text-xs text-warn">{statsError}</p>}
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/admin/register" className="inline-flex items-center justify-center gap-2 bg-primary px-5 py-3 text-sm font-extrabold uppercase tracking-wider text-primary-foreground" data-testid="admin-register-member-link"><UserPlus className="h-4 w-4" /> Register New Member</Link>
            {isTabletLocalMode() && <Link to="/admin/register?type=old" className="inline-flex items-center justify-center gap-2 border border-primary px-5 py-3 text-sm font-extrabold uppercase tracking-wider text-primary hover:bg-accent" data-testid="admin-register-old-member-link"><History className="h-4 w-4" /> Register Old Member</Link>}
          </div>
        </div>
        <Tabs defaultValue="overview" className="mt-8">
          <TabsList className="h-auto flex-wrap justify-start gap-1 rounded-none bg-secondary p-1">
            <TabsTrigger value="overview" className={tabCls} data-testid="tab-overview">Overview</TabsTrigger>
            <TabsTrigger value="members" className={tabCls} data-testid="tab-members">Members{stats?.pending ? ` (${stats.pending} pending)` : ""}</TabsTrigger>
            <TabsTrigger value="scan" className={tabCls} data-testid="tab-scan">Scan QR</TabsTrigger>
            <TabsTrigger value="checkins" className={tabCls} data-testid="tab-checkins">Walk-ins & check-ins</TabsTrigger>
            {isTabletLocalMode() && <TabsTrigger value="notifications" className={tabCls} data-testid="tab-notifications">Notifications</TabsTrigger>}
          </TabsList>
          <TabsContent value="scan" className="mt-6"><ScanPanel onChange={refresh} /></TabsContent>
          <TabsContent value="overview" className="mt-6">
            {stats ? <Overview stats={stats} /> : statsError ? (
              <div className="border border-border bg-card p-6 text-sm" role="alert">
                <p className="font-semibold">Dashboard data could not be loaded.</p>
                <p className="mt-1 text-muted-foreground">{statsError}</p>
                <button type="button" onClick={() => { void loadStats(); }} className="mt-4 border border-border px-4 py-2 font-bold uppercase tracking-wider hover:border-primary hover:text-primary">
                  Retry
                </button>
              </div>
            ) : <Skeleton className="h-96" />}
          </TabsContent>
          <TabsContent value="members" className="mt-6"><MembersTable onChange={refresh} /></TabsContent>
          <TabsContent value="checkins" className="mt-6"><CheckinsPanel onChange={refresh} refreshKey={tick} /></TabsContent>
          {isTabletLocalMode() && <TabsContent value="notifications" className="mt-6"><TabletNotificationSettings /></TabsContent>}
        </Tabs>
      </main>
    </div>
  );
}
