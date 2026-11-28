import re

with open("src/lib/i18n.ts", "r") as f:
    content = f.read()

# Remove Urdu from UI_TEXT
content = re.sub(r',\s*ur:\s*\{[^\}]+\}', '', content, flags=re.DOTALL) # wait, UI_TEXT has nested objects...
# Better to just regex out the whole ur block. It's at the end of UI_TEXT.
content = re.sub(r',\s*ur:\s*\{.*?\n  \},?\n', '\n', content, flags=re.DOTALL)

# Remove ur: from STATUS_LABELS
content = re.sub(r'ur:\s*"[^"]+",\s*', '', content)
# Remove ur: from REASON_EXPLANATIONS
content = re.sub(r'ur:\s*"[^"]+",?\s*', '', content)

# Remove ur from Lang
content = content.replace('export type Lang = "en" | "ur";', 'export type Lang = "en";')
content = content.replace('en: string; ur: string;', 'en: string;')
content = content.replace('en: string; ur: string }', 'en: string; }')

with open("src/lib/i18n.ts", "w") as f:
    f.write(content)

