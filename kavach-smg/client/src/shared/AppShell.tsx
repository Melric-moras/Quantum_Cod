import { Bell, ChevronDown, LogOut, Menu, X, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useAuth } from './auth';
import { CheckMitraLogo, KarnatakaCrest } from './GovEmblem';

export interface ShellNavItem {
  to: string;
  label: string;
  end?: boolean;
  Icon: LucideIcon;
}

export interface AppShellProps {
  portalTitle: string;
  roleLabel: string;
  navItems: ShellNavItem[];
  notificationTo?: string;
  districtBadge?: string;
  children: ReactNode;
}

export function AppShell({
  portalTitle,
  roleLabel,
  navItems,
  notificationTo,
  districtBadge = 'Shivamogga District',
  children,
}: AppShellProps) {
  const { user, logout } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [menuOpen]);

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#163244] text-white">
      {/* Top civic + brand header */}
      <div className="border-b border-white/10 px-4 py-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <KarnatakaCrest className="h-10 w-10 shrink-0" inverted />
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[11px] font-semibold text-[#E8C56E]">ಕರ್ನಾಟಕ ಸರ್ಕಾರ</p>
              <p className="truncate text-[10px] uppercase tracking-wider text-white/70">
                Govt. of Karnataka
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="rounded-full p-1.5 text-white/75 hover:bg-[#1F4258] hover:text-white lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex items-center gap-2.5 rounded-2xl bg-[#1F4258]/80 px-3 py-2.5">
          <CheckMitraLogo className="h-7 w-7 shrink-0" inverted />
          <div className="min-w-0 leading-tight">
            <p className="truncate text-sm font-semibold tracking-tight text-white">CheckMitra</p>
            <p className="truncate text-[10px] text-white/65">Check-Post Monitor</p>
          </div>
        </div>
      </div>

      {/* Curved active-tab navigation */}
      <nav
        className="flex-1 space-y-1.5 overflow-y-auto overflow-x-hidden py-6 pl-3 pr-3 lg:pr-0"
        aria-label="Primary navigation"
      >
        {navItems.map(({ to, label, end, Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={() => setDrawerOpen(false)}
            className={({ isActive }) =>
              `group flex items-center gap-3 px-4 py-3 text-[13px] transition-colors ${
                isActive
                  ? 'sidebar-tab-active'
                  : 'rounded-full font-medium text-white/75 hover:bg-[#1F4258] hover:text-white lg:mr-3'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                    isActive ? 'text-[#C99A2E]' : 'text-white/70 group-hover:text-white'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>

      {/* Bottom account strip */}
      <div className="border-t border-white/10 p-4">
        <div className="mb-3 flex items-center gap-2.5 px-1">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#C99A2E]/20 text-xs font-bold text-[#E8C56E] ring-1 ring-[#C99A2E]/60">
            {(user?.full_name ?? 'O').charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-white">
              {user?.full_name ?? 'Official'}
            </p>
            <p className="truncate text-[11px] text-white/65">{roleLabel}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="flex w-full items-center justify-center gap-1.5 rounded-full bg-[#1F4258] px-3 py-2 text-xs font-medium text-white/90 transition-colors hover:bg-white/15 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#EBF1F3] text-[#162B3A]">
      {/* Persistent desktop curved sidebar */}
      <aside className="no-print sticky top-0 hidden h-screen w-64 shrink-0 lg:block">
        {sidebarContent}
      </aside>

      {/* Collapsible mobile / tablet drawer */}
      {drawerOpen && (
        <div className="no-print fixed inset-0 z-[1200] lg:hidden">
          <div
            className="fixed inset-0 bg-[#102533]/55"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 z-[1210] w-64 shadow-[0_8px_32px_rgba(15,35,50,0.3)]">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col bg-[#EBF1F3]">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-3 bg-[#EBF1F3]/95 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[#163244] shadow-xs hover:bg-[#F4F8F9] lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold tracking-tight text-[#162B3A] sm:text-[17px]">
                {portalTitle}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden rounded-full bg-white px-3.5 py-1.5 text-[11px] font-semibold text-[#5B7080] shadow-xs sm:inline-flex">
              {districtBadge}
            </span>

            {notificationTo && (
              <Link
                to={notificationTo}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#163244] shadow-xs transition-colors hover:bg-[#F4F8F9]"
                aria-label="Alerts and notifications"
                title="Alerts"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
              </Link>
            )}

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                className="inline-flex h-9 items-center gap-2 rounded-full bg-white pl-3.5 pr-2.5 text-xs font-medium text-[#162B3A] shadow-xs transition-colors hover:bg-[#F4F8F9]"
                aria-expanded={menuOpen}
              >
                <span className="hidden max-w-[140px] truncate sm:inline">
                  {user?.full_name ?? 'Official'}
                </span>
                <span className="rounded-full bg-[#FAF3E1] px-2.5 py-0.5 text-[10px] font-semibold text-[#9A6300]">
                  {roleLabel}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-[#7C909E]" aria-hidden="true" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-2xl bg-white p-2 shadow-[0_8px_28px_rgba(15,35,50,0.12)]">
                  <div className="border-b border-dashed border-[#DCE5E9] px-3 py-2">
                    <p className="truncate text-xs font-semibold text-[#162B3A]">
                      {user?.full_name ?? 'Official'}
                    </p>
                    <p className="truncate font-mono text-[11px] text-[#7C909E]">
                      {user?.email ?? user?.login_id ?? ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      logout();
                    }}
                    className="mt-1.5 flex w-full items-center gap-2 rounded-full px-3 py-2 text-left text-xs font-medium text-[#A12323] transition-colors hover:bg-[#FCE6E6]"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="min-w-0 flex-1 bg-[#EBF1F3]">{children}</main>
      </div>
    </div>
  );
}
