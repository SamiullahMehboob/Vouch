import re
import glob
import os

def clean_file(path):
    with open(path, 'r') as f:
        content = f.read()

    # PlainSummaryCard.tsx specific fix
    if "PlainSummaryCard.tsx" in path:
        content = re.sub(r'\(lang === "ur"[\s\S]*?\? "[^"]*"[\s\S]*?: "([^"]*)"\)', r'"\1"', content)

    # StatusBadge.tsx specific fix
    if "StatusBadge.tsx" in path:
        # {lang === "ur" ? STATUS_LABELS[status].ur : STATUS_LABELS[status].en}
        content = re.sub(r'\{lang === "ur" \? STATUS_LABELS\[status\]\.ur : STATUS_LABELS\[status\]\.en\}', r'{STATUS_LABELS[status].en}', content)

    # speech.ts specific fix
    if "speech.ts" in path:
        content = re.sub(r'const synthLang = lang === "ur" \? "ur-PK" : "en-US";', 'const synthLang = "en-US";', content)

    with open(path, 'w') as f:
        f.write(content)

for f in ["src/components/PlainSummaryCard.tsx", "src/components/StatusBadge.tsx", "src/lib/speech.ts"]:
    clean_file(f)
