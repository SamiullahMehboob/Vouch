#!/bin/bash
cd /home/sami/Projects/hackathon/delegation-ledger/frontend

# Update globals.css
cat << 'CSS' > src/app/globals.css
@tailwind base;
@tailwind components;
@tailwind utilities;

:root {
  --bg-canvas: #fafaf9;
  --bg-surface: #ffffff;
  --bg-elevated: #f5f5f4;
  --text-ink: #0a0a0a;
  --text-muted: #526071;
  --border-color: #e5e5e4;
}

.dark {
  --bg-canvas: #0a0a0a;
  --bg-surface: #121212;
  --bg-elevated: #1a1a1a;
  --text-ink: #fafaf9;
  --text-muted: #a1a1aa;
  --border-color: #27272a;
}

body {
  background-color: var(--bg-canvas);
  color: var(--text-ink);
  font-family: var(--font-sans), system-ui, -apple-system, sans-serif;
  -webkit-font-smoothing: antialiased;
}
CSS

# Replace blue and teal with orange
find src -type f -name "*.tsx" -o -name "*.ts" | xargs sed -i 's/blue-50/orange-50/g'
find src -type f -name "*.tsx" -o -name "*.ts" | xargs sed -i 's/blue-100/orange-100/g'
find src -type f -name "*.tsx" -o -name "*.ts" | xargs sed -i 's/blue-200/orange-200/g'
find src -type f -name "*.tsx" -o -name "*.ts" | xargs sed -i 's/blue-300/orange-300/g'
find src -type f -name "*.tsx" -o -name "*.ts" | xargs sed -i 's/blue-400/orange-400/g'
find src -type f -name "*.tsx" -o -name "*.ts" | xargs sed -i 's/blue-500/orange-500/g'
find src -type f -name "*.tsx" -o -name "*.ts" | xargs sed -i 's/blue-600/orange-600/g'
find src -type f -name "*.tsx" -o -name "*.ts" | xargs sed -i 's/blue-700/orange-600/g'
find src -type f -name "*.tsx" -o -name "*.ts" | xargs sed -i 's/blue-800/orange-700/g'
find src -type f -name "*.tsx" -o -name "*.ts" | xargs sed -i 's/blue-900/orange-900/g'
find src -type f -name "*.tsx" -o -name "*.ts" | xargs sed -i 's/blue-950/orange-950/g'

find src -type f -name "*.tsx" -o -name "*.ts" | xargs sed -i 's/teal-50/orange-50/g'
find src -type f -name "*.tsx" -o -name "*.ts" | xargs sed -i 's/teal-100/orange-100/g'
find src -type f -name "*.tsx" -o -name "*.ts" | xargs sed -i 's/teal-200/orange-200/g'
find src -type f -name "*.tsx" -o -name "*.ts" | xargs sed -i 's/teal-300/orange-300/g'
find src -type f -name "*.tsx" -o -name "*.ts" | xargs sed -i 's/teal-400/orange-400/g'
find src -type f -name "*.tsx" -o -name "*.ts" | xargs sed -i 's/teal-500/orange-500/g'
find src -type f -name "*.tsx" -o -name "*.ts" | xargs sed -i 's/teal-600/orange-600/g'
find src -type f -name "*.tsx" -o -name "*.ts" | xargs sed -i 's/teal-700/orange-600/g'
find src -type f -name "*.tsx" -o -name "*.ts" | xargs sed -i 's/teal-800/orange-700/g'
find src -type f -name "*.tsx" -o -name "*.ts" | xargs sed -i 's/teal-900/orange-900/g'
find src -type f -name "*.tsx" -o -name "*.ts" | xargs sed -i 's/teal-950/orange-950/g'
