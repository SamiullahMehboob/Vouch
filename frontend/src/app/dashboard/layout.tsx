"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const navItems = [
  { href: "/dashboard", label: "Overview", exact: true },
  { href: "/dashboard/create", label: "Create Delegation" },
  { href: "/dashboard/given", label: "Given (Client)" },
  { href: "/dashboard/received", label: "Received (Delegate)" },
  { href: "/dashboard/verify", label: "Verify" },
  { href: "/dashboard/activity", label: "Activity Logs" },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="flex flex-col md:flex-row gap-6 max-w-6xl mx-auto">
      <aside className="w-64 shrink-0 hidden md:block">
        <nav className="space-y-1 bg-surface p-4 rounded-xl border border-borderc">
          <div className="text-xs font-bold uppercase tracking-wider text-muted mb-4 px-3">Dashboard</div>
          {navItems.map((item) => {
            const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`block px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  active ? "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300" : "text-ink hover:bg-elevated"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Mobile horizontal nav */}
      <nav className="flex md:hidden gap-2 overflow-x-auto pb-2" aria-label="Dashboard navigation">
        {navItems.map((item) => {
          const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`shrink-0 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                active
                  ? "bg-orange-600 text-white border-orange-600"
                  : "bg-surface text-ink border-borderc hover:bg-elevated"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="flex-1 min-w-0">
        {children}
      </div>
    </div>
  );
}
