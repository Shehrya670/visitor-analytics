import { useAuth } from "@/_core/hooks/useAuth";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { startLogin } from "@/const";
import { useIsMobile } from "@/hooks/useMobile";
import { Activity, BarChart3, BookOpen, Building2, LogIn, LogOut, PanelLeft, Settings, Users, Webhook } from "lucide-react";
import { CSSProperties, useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { DashboardLayoutSkeleton } from "./DashboardLayoutSkeleton";

const menuItems = [
  { icon: BarChart3, label: "Overview", path: "/" },
  { icon: Activity, label: "Live activity", path: "/activity" },
  { icon: Users, label: "Visitors", path: "/visitors" },
  { icon: Building2, label: "Segments", path: "/segments" },
  { icon: BookOpen, label: "Tracking docs", path: "/docs" },
  { icon: Webhook, label: "Integrations", path: "/integrations" },
];

const SIDEBAR_WIDTH_KEY = "sidebar-width";
const DEFAULT_WIDTH = 264;
const MIN_WIDTH = 220;
const MAX_WIDTH = 420;

export default function DashboardLayout({ children, sampleMode = false }: { children: React.ReactNode; sampleMode?: boolean }) {
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = localStorage.getItem(SIDEBAR_WIDTH_KEY);
    return saved ? parseInt(saved, 10) : DEFAULT_WIDTH;
  });
  const { loading } = useAuth();

  useEffect(() => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, sidebarWidth.toString());
  }, [sidebarWidth]);

  if (loading) return <DashboardLayoutSkeleton />;

  return (
    <SidebarProvider style={{ "--sidebar-width": `${sidebarWidth}px` } as CSSProperties}>
      <DashboardLayoutContent setSidebarWidth={setSidebarWidth} sampleMode={sampleMode}>{children}</DashboardLayoutContent>
    </SidebarProvider>
  );
}

type DashboardLayoutContentProps = { children: React.ReactNode; setSidebarWidth: (width: number) => void; sampleMode: boolean };

function DashboardLayoutContent({ children, setSidebarWidth, sampleMode }: DashboardLayoutContentProps) {
  const { user, logout } = useAuth();
  const [location, setLocation] = useLocation();
  const { state, toggleSidebar } = useSidebar();
  const isCollapsed = state === "collapsed";
  const [isResizing, setIsResizing] = useState(false);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const activeMenuItem = menuItems.find(item => item.path === location);
  const isMobile = useIsMobile();
  const displayName = user?.name || (sampleMode ? "Sample workspace" : "Not signed in");
  const displayEmail = user?.email || (sampleMode ? "Local preview · no database" : "Visitor Signal");

  useEffect(() => {
    if (isCollapsed) setIsResizing(false);
  }, [isCollapsed]);

  useEffect(() => {
    const handleMouseMove = (event: MouseEvent) => {
      if (!isResizing) return;
      const sidebarLeft = sidebarRef.current?.getBoundingClientRect().left ?? 0;
      const newWidth = event.clientX - sidebarLeft;
      if (newWidth >= MIN_WIDTH && newWidth <= MAX_WIDTH) setSidebarWidth(newWidth);
    };
    const handleMouseUp = () => setIsResizing(false);
    if (isResizing) {
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    }
    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [isResizing, setSidebarWidth]);

  return (
    <>
      <div className="relative" ref={sidebarRef}>
        <Sidebar collapsible="icon" className="border-r-0" disableTransition={isResizing}>
          <SidebarHeader className="h-[76px] justify-center border-b border-sidebar-border/60">
            <div className="flex items-center gap-3 px-2 w-full">
              <button onClick={toggleSidebar} className="grid h-9 w-9 place-items-center rounded-xl bg-sidebar-primary text-sidebar-primary-foreground transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Toggle navigation">
                <PanelLeft className="h-4 w-4" />
              </button>
              {!isCollapsed && (
                <div className="min-w-0">
                  <div className="flex items-center gap-2"><span className="font-display text-base font-semibold tracking-tight truncate">Visitor Signal</span>{sampleMode && <span className="rounded-full bg-[#e6b87a]/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-[#e6b87a]">sample</span>}</div>
                  <p className="mt-0.5 text-[11px] text-sidebar-foreground/55">Behavior intelligence</p>
                </div>
              )}
            </div>
          </SidebarHeader>
          <SidebarContent className="gap-0 py-4">
            <div className="px-4 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-sidebar-foreground/40 group-data-[collapsible=icon]:hidden">Workspace</div>
            <SidebarMenu className="px-2 py-1">
              {menuItems.map(item => {
                const isActive = location === item.path;
                return (
                  <SidebarMenuItem key={item.path}>
                    <SidebarMenuButton isActive={isActive} onClick={() => setLocation(item.path)} tooltip={item.label} className="h-11 rounded-xl font-medium transition-colors">
                      <item.icon className={`h-4 w-4 ${isActive ? "text-sidebar-primary" : "text-sidebar-foreground/65"}`} />
                      <span>{item.label}</span>
                      
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
            <div className="mt-7 px-4 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-sidebar-foreground/40 group-data-[collapsible=icon]:hidden">Manage</div>
            <SidebarMenu className="px-2 py-1">
              <SidebarMenuItem><SidebarMenuButton isActive={location === "/settings"} onClick={() => setLocation("/settings")} tooltip="Settings" className="h-11 rounded-xl font-medium"><Settings className={`h-4 w-4 ${location === "/settings" ? "text-sidebar-primary" : "text-sidebar-foreground/65"}`} /><span>Settings</span></SidebarMenuButton></SidebarMenuItem>
            </SidebarMenu>
          </SidebarContent>
          <SidebarFooter className="p-3">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-3 rounded-xl border border-sidebar-border/60 bg-sidebar-accent/40 px-2 py-2 hover:bg-sidebar-accent transition-colors w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:bg-transparent">
                  <Avatar className="h-9 w-9 border border-sidebar-border shrink-0"><AvatarFallback className="bg-sidebar-primary/15 text-xs font-semibold text-sidebar-primary">{displayName.charAt(0).toUpperCase()}</AvatarFallback></Avatar>
                  <div className="flex-1 min-w-0 group-data-[collapsible=icon]:hidden"><p className="text-sm font-medium truncate leading-none">{displayName}</p><p className="text-[11px] text-sidebar-foreground/55 truncate mt-1.5">{displayEmail}</p></div>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                {user ? <DropdownMenuItem onClick={logout} className="cursor-pointer text-destructive focus:text-destructive"><LogOut className="mr-2 h-4 w-4" /><span>Sign out</span></DropdownMenuItem> : <DropdownMenuItem onClick={() => startLogin()} className="cursor-pointer"><LogIn className="mr-2 h-4 w-4" /><span>Sign in to save your workspace</span></DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarFooter>
        </Sidebar>
        <div className={`absolute top-0 right-0 w-1 h-full cursor-col-resize hover:bg-sidebar-primary/20 transition-colors ${isCollapsed ? "hidden" : ""}`} onMouseDown={() => !isCollapsed && setIsResizing(true)} style={{ zIndex: 50 }} />
      </div>
      <SidebarInset>
        {isMobile && <div className="flex border-b h-14 items-center justify-between bg-background/95 px-2 backdrop-blur sticky top-0 z-40"><div className="flex items-center gap-2"><SidebarTrigger className="h-9 w-9 rounded-lg" /><span className="font-medium">{activeMenuItem?.label ?? "Workspace"}</span></div></div>}
        <main className="min-h-screen flex-1 p-0">{children}</main>
      </SidebarInset>
    </>
  );
}
