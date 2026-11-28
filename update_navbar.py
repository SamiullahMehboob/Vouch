import re

with open("frontend/src/components/Navbar.tsx", "r") as f:
    content = f.read()

# We want to replace the whole block starting from `{/* Demo Persona Switcher or Connect */}` up to its closing brace
# Since we just want the metamask connect buttons.
replacement = """
            <div className="flex items-center gap-1.5">
              {mode === "metamask" && address ? (
                <button
                  type="button"
                  onClick={() => void signInWithWallet()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-borderc bg-elevated px-3 py-1.5 font-mono text-xs font-semibold text-ink"
                >
                  {shortAddr(address)}
                  {jwt && (
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleMetaMask()}
                  className="hidden min-h-[38px] items-center gap-1.5 rounded-xl border border-borderc bg-elevated px-3 py-1.5 text-xs font-semibold text-ink hover:border-teal-600 sm:inline-flex"
                >
                  <WalletIcon className="h-3.5 w-3.5" />
                  {t.connectMetaMask}
                </button>
              )}
            </div>
"""

pattern = re.compile(r'\{\/\* Demo Persona Switcher or Connect \*\/\}\s*\{mode === "demo" \? \(.*?\)\s*:\s*\(\s*<div className="flex items-center gap-1\.5">\s*<button\s*type="button"\s*onClick=\{\(\) => void enableDemoMode\("sara"\)\}.*?<\/button>\s*(\{mode === "metamask" && address \? \(.*?\)\s*:\s*\(.*?\)\})\s*<\/div>\s*\)', re.DOTALL)

new_content = pattern.sub(replacement, content)

# We should also remove the demo mode banner at the top.
banner_pattern = re.compile(r'\{mode === "demo" && \(\s*<div[^>]*data-testid="demo-mode-banner"[^>]*>.*?<\/div>\s*\)\}', re.DOTALL)
new_content = banner_pattern.sub('', new_content)

with open("frontend/src/components/Navbar.tsx", "w") as f:
    f.write(new_content)
