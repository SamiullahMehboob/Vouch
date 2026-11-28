import re

with open("src/app/page.tsx", "r") as f:
    content = f.read()

if 'import Image from "next/image";' not in content:
    content = content.replace('import Link from "next/link";', 'import Link from "next/link";\nimport Image from "next/image";')

# Replace H1 text with logo image
logo_html = """<motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex justify-center mb-6"
        >
          <Image src="/brand/vouch-logo-light.svg" alt="Vouch" width={280} height={107} className="dark:hidden" priority />
          <Image src="/brand/vouch-logo-dark.svg" alt="Vouch" width={280} height={107} className="hidden dark:block" priority />
        </motion.div>"""

content = re.sub(r'<motion\.h1[^>]*>.*?</motion\.h1>', logo_html, content, flags=re.DOTALL)

# Update roles flow to remove emojis and change names
# From: <div className="w-16 h-16 bg-orange-100 rounded-full flex items-center justify-center mx-auto text-2xl">👩</div>
# To: <div className="w-16 h-16 bg-orange-100 rounded-full flex items-center justify-center mx-auto text-sm font-bold text-orange-700">Client</div>  Wait, no, the text is outside.
# Let's just remove the emoji div and keep the text below, or put text inside.
# "no names/emoji". I'll just change the text below to the role and remove the emoji from the circle.

def remove_emoji_div(m):
    return '<div className="' + m.group(1).replace('text-2xl', '') + '"></div>'

content = re.sub(r'<div className="([^"]+)">[👩🧑👨‍💼🧑‍💼⛓️]+</div>', remove_emoji_div, content)
content = content.replace('Sara (Owner)', 'Client')
content = content.replace('Bilal (Delegate)', 'Delegate')
content = content.replace('Clerk (Verifier)', 'Verifier')

with open("src/app/page.tsx", "w") as f:
    f.write(content)

