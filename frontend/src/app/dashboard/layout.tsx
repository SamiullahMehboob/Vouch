"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  
  const navItems = [
    { href: "/dashboard/create", label: "Create Delegation", roles: ["all"] },
    { href: "/dashboard/given", label: "Given (Client)", roles: ["client"] },
    { href: "/dashboard/received", label: "Received (Delegate)", roles: ["delegate"] },
    { href: "/dashboard/verify", label: "Verify", roles: ["verifier"] },
    { href: "/dashboard/activity", label: "Activity Logs", roles: ["all"] },
  ];

  return (
    <div className="flex gap-6 max-w-6xl mx-auto">
      <aside className="w-64 shrink-0 hidden md:block">
        <nav className="space-y-1 bg-surface p-4 rounded-xl border border-borderc">
          <div className="text-xs font-bold uppercase tracking-wider text-muted mb-4 px-3">Dashboard</div>
          {navItems.map((item) => {
            const active = pathname.includes(item.href);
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
            )
          })}
        </nav>
      </aside>
      <div className="flex-1 min-w-0">
        {children}
      </div>
    </div>
  );
}
