"use client";
import { cn } from "@/lib/utils";
import { ScrollArea } from "@/components/ui/scroll-area";
import { motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { 
  LayoutDashboard, 
  LogOut, 
  Settings, 
  UserCircle, 
  Package, 
  ShoppingCart, 
  Cake, 
  BarChart3, 
  PanelLeftClose, 
  PanelLeftOpen, 
  UserCog, 
  Blocks, 
  Store, 
  Tag, 
  ChevronRight, 
  Image as ImageIcon,
  Video, // Add Video icon for advertisements
  PlayCircle, // Alternative icon
  Ticket, // Add Ticket icon for coupons
  Gift, // Add Gift icon
  BellRing,
  X
} from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuSeparator, 
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { MAIN_MENU, MANAGEMENT_MENU } from "@/config/adminMenu";

const sidebarVariants = {
  open: {
    width: "16rem",
    x: 0,
  },
  closed: {
    width: "60px",
    x: 0,
  },
  // Mobile drawer: always full width, slides in/out from the left
  mobileOpen: {
    width: "16rem",
    x: 0,
  },
  mobileClosed: {
    width: "16rem",
    x: "-100%",
  },
};
export function AdminCollapsibleSidebar({ isCollapsed: isCollapsedProp, toggleSidebar, isMobile = false, mobileOpen = false, onMobileClose }) {
  const location = useLocation();
  const navigate = useNavigate();

  // On mobile the drawer always shows labels; the desktop collapsed state is kept for when the screen is wide again
  const isCollapsed = isMobile ? false : isCollapsedProp;
  const animateState = isMobile ? (mobileOpen ? "mobileOpen" : "mobileClosed") : (isCollapsedProp ? "closed" : "open");

  const goTo = (path) => {
    navigate(path);
    if (isMobile && onMobileClose) onMobileClose();
  };

  // Use the real AuthContext

  const menuItems = MAIN_MENU;
  const managementItems = MANAGEMENT_MENU;



  return (
    <motion.div
      className={cn(
        "sidebar fixed left-0 top-0 h-full shrink-0 border-r border-sidebar-border bg-sidebar text-sidebar-foreground shadow-lg",
        isMobile ? "z-50 shadow-xl" : "z-40"
      )}
      initial={false}
      animate={animateState}
      aria-hidden={isMobile && !mobileOpen ? true : undefined}
      inert={isMobile && !mobileOpen ? true : undefined}
      variants={sidebarVariants}
      transition={{ duration: 0.3, ease: "easeInOut" }}
    >
      <div className="flex h-full w-full flex-col">
        {/* Header Section */}
        <div className="p-3 border-b border-sidebar-border flex items-center justify-between h-16">
          <div className={cn("flex items-center gap-2 overflow-hidden transition-all", isCollapsed ? "w-0 opacity-0" : "w-auto opacity-100")}>
            <div className="h-9 w-9 shrink-0 rounded-lg bg-gradient-to-br from-amber-300 to-amber-500 flex items-center justify-center shadow-md shadow-amber-500/20">
              <span className="text-slate-900 font-extrabold text-sm">SK</span>
            </div>
            <div className="flex flex-col leading-tight">
              <span className="font-bold whitespace-nowrap text-white">Sri Krishna</span>
              <span className="text-[10px] uppercase tracking-widest text-sidebar-foreground/60 whitespace-nowrap">Admin Panel</span>
            </div>
          </div>
          {isMobile ? (
            <Button variant="ghost" size="icon" onClick={onMobileClose} className="ml-auto h-8 w-8 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground" aria-label="Close menu">
              <X className="h-4 w-4" />
            </Button>
          ) : (
            <Button variant="ghost" size="icon" onClick={toggleSidebar} className="ml-auto h-8 w-8 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground">
              {isCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </Button>
          )}
        </div>



        <Separator className="bg-sidebar-border" />

        <ScrollArea className="flex-1 py-3">
          <div className="space-y-1 px-3">
            {menuItems.map((item) => (
              <Button
                key={item.id}
                variant={location.pathname === item.path || (item.path !== "/" && location.pathname.startsWith(item.path)) ? "secondary" : "ghost"}
                className={cn(
                  "w-full justify-start overflow-hidden text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                  (location.pathname === item.path || (item.path !== "/" && location.pathname.startsWith(item.path))) && 
                  "bg-sidebar-primary text-sidebar-primary-foreground font-medium shadow-md shadow-indigo-950/40 hover:bg-sidebar-primary/90 hover:text-sidebar-primary-foreground",
                  isCollapsed ? "px-2 justify-center" : ""
                )}
                onClick={() => goTo(item.path)}
                title={isCollapsed ? item.title : undefined}
              >
                <item.icon className={cn("h-4 w-4", isCollapsed ? "mr-0" : "mr-2")} />
                {!isCollapsed && <span>{item.title}</span>}
              </Button>
            ))}

            {!isCollapsed && (
              <div className="px-2 py-2 mt-4 text-[11px] font-semibold text-sidebar-foreground/50 uppercase tracking-wider">
                Management
              </div>
            )}
            {isCollapsed && <Separator className="my-2 bg-sidebar-border" />}

            {managementItems.map((item) => (
              <Button
                key={item.id}
                variant={location.pathname === item.path || location.pathname.startsWith(item.path) ? "secondary" : "ghost"}
                className={cn(
                  "w-full justify-start overflow-hidden text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                  (location.pathname === item.path || location.pathname.startsWith(item.path)) && 
                  "bg-sidebar-primary text-sidebar-primary-foreground font-medium shadow-md shadow-indigo-950/40 hover:bg-sidebar-primary/90 hover:text-sidebar-primary-foreground",
                  isCollapsed ? "px-2 justify-center" : ""
                )}
                onClick={() => goTo(item.path)}
                title={isCollapsed ? item.title : undefined}
              >
                <item.icon className={cn("h-4 w-4", isCollapsed ? "mr-0" : "mr-2")} />
                {!isCollapsed && <span>{item.title}</span>}
              </Button>
            ))}
          </div>
        </ScrollArea>

        {/* Footer */}
        <div className="p-3 mt-auto border-t border-sidebar-border">
          {!isCollapsed ? (
            <div className="text-xs text-center text-sidebar-foreground/60">
              <p>Admin Panel v1.0.0</p>
              <p>&copy; 2024 Krishna Stores</p>
            </div>
          ) : (
            <div className="flex justify-center">
              <Badge variant="outline" className="text-[10px] border-sidebar-border text-sidebar-foreground/70">v1.0</Badge>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}