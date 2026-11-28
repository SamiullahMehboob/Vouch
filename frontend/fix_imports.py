import os
import re

files = [
    "src/app/dashboard/create/page.tsx",
    "src/app/dashboard/verify/page.tsx",
    "src/app/dashboard/activity/page.tsx"
]

for fpath in files:
    if os.path.exists(fpath):
        with open(fpath, 'r') as f:
            content = f.read()
        
        # Replace the mangled ones that got hit multiple times or have wrong depth.
        # They are in src/app/dashboard/create/page.tsx, depth from there to src/lib is ../../../lib
        # Depth to components is ../../../components
        
        content = re.sub(r'\.\./\.\./\.\./\.\./\.\./\.\./components', '../../../components', content)
        content = re.sub(r'\.\./\.\./\.\./\.\./\.\./components', '../../../components', content)
        content = re.sub(r'\.\./\.\./\.\./\.\./components', '../../../components', content)
        content = re.sub(r'\.\./\.\./\.\./lib', '../../../lib', content)
        content = re.sub(r'\.\./\.\./\.\./\.\./lib', '../../../lib', content)
        
        with open(fpath, 'w') as f:
            f.write(content)
