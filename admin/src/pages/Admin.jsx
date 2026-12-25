import { useEffect, useState } from "react";
import { useNavigate, useLocation, Outlet } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { AdminCollapsibleSidebar } from "@/components/AdminCollapsibleSidebar";
import { AdminCommandSearch } from "@/components/AdminCommandSearch";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuSeparator, 
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LogOut, Store } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { PageSkeleton } from "@/components/skeletons/PageSkeleton";
import { useIsBelowMd } from "@/hooks/use-media-query";
const Admin = () => {
    const { user, loading } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();

    // TECH-002: the saved sidebar state is read once when the state is created (no setState inside an effect, no extra render)
    const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => localStorage.getItem("adminSidebarCollapsed") === "true");

    // Phones/small tablets (below Tailwind `md`): the sidebar is an off-canvas drawer opened from the header menu button
    const isBelowMd = useIsBelowMd();
    const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
    const mobileNavOpen = isBelowMd && isMobileNavOpen;

    // While the drawer is open: lock page scroll and let Escape close it
    useEffect(() => {
        if (!mobileNavOpen) return undefined;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        const onKeyDown = (e) => { if (e.key === "Escape") setIsMobileNavOpen(false); };
        window.addEventListener("keydown", onKeyDown);
        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener("keydown", onKeyDown);
        };
    }, [mobileNavOpen]);

    const toggleSidebar = () => {
        const newState = !isSidebarCollapsed;
        setIsSidebarCollapsed(newState);
        localStorage.setItem("adminSidebarCollapsed", String(newState));
    };

    const handleLogout = async () => {
        try {
            if (user?.logout) {
                await user.logout();
            } else {
                localStorage.removeItem('authToken');
                window.dispatchEvent(new Event('authChanged'));
            }
            toast({
                title: 'Logged out',
                description: 'You have been signed out successfully.'
            });
            navigate('/login');
        } catch (error) {
            console.error('Logout error:', error);
            toast({ title: 'Logout failed', variant: 'destructive' });
        }
    };

    const getUserInitials = () => {
        if (user?.name) {
            return user.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
        }
        return 'AD';
    };

    const getUserDisplayName = () => {
        if (user?.name) return user.name;
        if (user?.email) return user.email.split('@')[0];
        return 'Admin';
    };

    if (loading) {
        return <PageSkeleton />;
    }

    const getPageTitle = () => {
        const path = location.pathname;
        if (path.includes('/overview'))
            return "Dashboard Overview";
        if (path.includes('/analytics'))
            return "Customer Analytics";
        if (path.includes('/products'))
            return "Product Management";
        if (path.includes('/orders'))
            return "Order Management";
        if (path.includes('/birthdays'))
            return "Birthday Center";
        if (path.includes('/user-coupons'))
            return "User Coupon Management";
        if (path.includes('/settings'))
            return "Settings";
        if (path.includes('/hero-slider'))
            return "Hero Slider";
        if (path.includes('/brands'))
            return "Brands";
        if (path.includes('/categories'))
            return "Categories";
        if (path.includes('/gifts'))
            return "Gifts";
        if (path.includes('/gift-cadres'))
            return "Gift Cadres & QR";
        if (path.includes('/advertisements'))
            return "Advertisements";
        if (path.includes('/offline-claims'))
            return "Gift Claims";
        if (path.includes('/push-notifications'))
            return "Push Notifications";
        if (path.includes('/festival-themes'))
            return "Festival Themes";
        return "Dashboard";
    };
    const getActiveSection = () => {
        const path = location.pathname;
        if (path.includes('/overview'))
            return 'overview';
        if (path.includes('/analytics'))
            return 'analytics';
        if (path.includes('/products'))
            return 'products';
        if (path.includes('/orders'))
            return 'orders';
        if (path.includes('/birthdays'))
            return 'birthdays';
        if (path.includes('/push-notifications'))
            return 'push-notifications';
        if (path.includes('/festival-themes'))
            return 'festival-themes';
        if (path.includes('/user-coupons'))
            return 'user-coupons';
        if (path.includes('/settings'))
            return 'settings';
        if (path.includes('/hero-slider'))
            return 'hero-slider';
        if (path.includes('/brands'))
            return 'brands';
        if (path.includes('/categories'))
            return 'categories';
        if (path.includes('/gifts'))
            return 'gifts';
        if (path.includes('/gift-cadres'))
            return 'gift-cadres';
        return 'overview';
    };
    return (<div className="min-h-screen bg-background overflow-x-hidden">
        {/* Mobile drawer backdrop */}
        {mobileNavOpen && (
            <div
                className="fixed inset-0 z-40 bg-black/50 md:hidden"
                onClick={() => setIsMobileNavOpen(false)}
                aria-hidden="true"
            />
        )}

        {/* Collapsible Sidebar (desktop) / off-canvas drawer (mobile) */}
        <AdminCollapsibleSidebar
            activeSection={getActiveSection()}
            showFooter={false}
            isCollapsed={isSidebarCollapsed}
            toggleSidebar={toggleSidebar}
            isMobile={isBelowMd}
            mobileOpen={mobileNavOpen}
            onMobileClose={() => setIsMobileNavOpen(false)}
        />

        {/* Main content area: no left margin on mobile, sidebar width from md up */}
        <div className={`min-w-0 transition-all duration-300 ease-in-out ${isSidebarCollapsed ? 'md:ml-[60px]' : 'md:ml-64'}`}>
            {/* Top bar */}
            <header className="sticky top-0 z-30 bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/80 border-b px-3 sm:px-6 py-2 sm:py-3 flex items-center justify-between gap-2 shadow-sm">
                <div className="flex items-center gap-2 min-w-0">
                    <Button
                        variant="ghost"
                        size="icon"
                        className="md:hidden h-9 w-9 shrink-0"
                        onClick={() => setIsMobileNavOpen(true)}
                        aria-label="Open menu"
                    >
                        <Menu className="h-5 w-5" />
                    </Button>
                    <span className="hidden sm:block h-6 w-1 rounded-full bg-gradient-to-b from-primary to-amber-400 shrink-0" aria-hidden="true" />
                    <h1 className="text-base sm:text-lg font-semibold truncate">{getPageTitle()}</h1>
                </div>

                <div className="flex items-center gap-2 sm:gap-4 ml-auto shrink-0">
                    <AdminCommandSearch />
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" className="flex items-center gap-2 px-2 py-1.5 h-auto">
                                <Avatar className="h-8 w-8">
                                    <AvatarFallback className="bg-gradient-to-br from-primary to-violet-500 text-primary-foreground font-semibold">{getUserInitials()}</AvatarFallback>
                                </Avatar>
                                <div className="flex flex-col items-start overflow-hidden hidden sm:flex">
                                    <span className="text-sm font-medium truncate w-32 text-left">{getUserDisplayName()}</span>
                                    <span className="text-xs text-muted-foreground truncate w-32 text-left">Admin</span>
                                </div>
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56">
                            <div className="flex items-center gap-2 p-2 mx-1 my-1 bg-muted/50 rounded-md">
                                <Avatar className="h-8 w-8">
                                    <AvatarFallback>{getUserInitials()}</AvatarFallback>
                                </Avatar>
                                <div className="flex flex-col">
                                    <span className="text-sm font-medium">{getUserDisplayName()}</span>
                                    <span className="text-xs text-muted-foreground">Administrator</span>
                                </div>
                            </div>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={() => navigate('/')} className="cursor-pointer">
                                <Store className="h-4 w-4 mr-2" /> Back to Store
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={handleLogout} className="text-destructive cursor-pointer">
                                <LogOut className="h-4 w-4 mr-2" /> Sign Out
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </header>

            {/* Page content - This is where nested routes will render */}
            <main className="p-3 sm:p-4 md:p-6 min-w-0">
                <ErrorBoundary>
                    <Outlet />
                </ErrorBoundary>
            </main>
        </div>
    </div>);
};
export default Admin;
