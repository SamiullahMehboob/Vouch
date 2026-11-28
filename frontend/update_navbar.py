import re

with open("src/components/Navbar.tsx", "r") as f:
    content = f.read()

content = content.replace('import Link from "next/link";', 'import Link from "next/link";\nimport Image from "next/image";\nimport { motion, AnimatePresence } from "framer-motion";')
content = content.replace('import { useI18n } from "../lib/i18n-context";\n', '')
content = content.replace('const { lang, toggleLang, t } = useI18n();\n', '')
content = content.replace('Globe,\n', '')

nav_items = """  const navItems = [
    { href: "/", label: "Home" },
    { href: "/use-cases", label: "Use Cases" },
    { href: "/dashboard", label: "Dashboard" },
  ];"""

content = re.sub(r'const navItems = \[\s*\{ href: "/", label: t\.navHome \},.*?\n  \];', nav_items, content, flags=re.DOTALL)

# language toggle replace
content = re.sub(r'\{/\* Language toggle \*/\}.*?</button>', '', content, flags=re.DOTALL)

# tag replacement for logo
logo_replacement = """<Link
              href="/"
              className="flex items-center gap-2.5 text-ink focus:outline-none"
            >
              <Image src="/brand/vouch-mark.svg" alt="Vouch" width={36} height={36} className="rounded-xl" />
            </Link>"""
content = re.sub(r'<Link\s+href="/"\s+className="flex items-center gap-2\.5 text-ink focus:outline-none"\s*>.*?</Link>', logo_replacement, content, flags=re.DOTALL)

# active tab replacement
nav_html = """<nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
              {navItems.map((item) => {
                const active =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`relative rounded-xl px-3 py-2 text-sm font-medium transition ${
                      active ? "text-orange-700 dark:text-orange-300" : "text-muted hover:text-ink"
                    }`}
                  >
                    {active && (
                      <motion.div
                        layoutId="nav-pill"
                        className="absolute inset-0 z-[-1] rounded-xl bg-orange-600/10 dark:bg-orange-400/15"
                        transition={{ type: "spring", stiffness: 300, damping: 30 }}
                      />
                    )}
                    <span className="relative z-10">{item.label}</span>
                  </Link>
                );
              })}
            </nav>"""
content = re.sub(r'<nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">.*?</nav>', nav_html, content, flags=re.DOTALL)

# Mobile menu replacement
mobile_menu = """<AnimatePresence>
        {mobileOpen && (
          <motion.nav
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-t border-borderc bg-surface md:hidden"
          >
            <div className="flex flex-col gap-1 px-4 py-3">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-xl px-3 py-2.5 text-sm font-medium text-ink hover:bg-elevated"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </motion.nav>
        )}
        </AnimatePresence>"""
content = re.sub(r'\{mobileOpen && \(\s*<nav className="border-t border-borderc bg-surface px-4 py-3 md:hidden">.*?</nav>\s*\)\}', mobile_menu, content, flags=re.DOTALL)

# Delete t usages (like t.brand, t.connectMetaMask, etc)
content = content.replace('{t.connectMetaMask}', '"Connect MetaMask"')
content = content.replace('{t.switchNetwork}', '"Switch Network"')
content = content.replace('{t.wrongNetwork}', '"Wrong Network"')

# Toast lang usage
content = content.replace('{lang === "ur" ? toast.messageUr : toast.messageEn}', '{toast.messageEn}')

with open("src/components/Navbar.tsx", "w") as f:
    f.write(content)

