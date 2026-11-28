import xml.etree.ElementTree as ET

# Register namespace to avoid prefixing
ET.register_namespace('', "http://www.w3.org/2000/svg")

tree = ET.parse('/home/sami/Projects/hackathon/delegation-ledger/logo-square-black.svg')
root = tree.getroot()

# Remove metadata
for metadata in root.findall('{http://www.w3.org/2000/svg}metadata'):
    root.remove(metadata)

# Remove rect background
for rect in root.findall('{http://www.w3.org/2000/svg}rect'):
    if rect.get('fill') == '#0A0A0A':
        root.remove(rect)

# 1. vouch-logo-dark.svg
root.set('viewBox', '22 132 356 136')
root.set('width', '356')
root.set('height', '136')
tree.write('/home/sami/Projects/hackathon/delegation-ledger/frontend/public/brand/vouch-logo-dark.svg', encoding='unicode', xml_declaration=False)

# 2. vouch-logo-light.svg
# Change #FAFAF9 to #0A0A0A. Wait, in ET we can just change attributes or text.
svg_str = ET.tostring(root, encoding='unicode')
light_svg_str = svg_str.replace('#FAFAF9', '#0A0A0A')
with open('/home/sami/Projects/hackathon/delegation-ledger/frontend/public/brand/vouch-logo-light.svg', 'w') as f:
    f.write(light_svg_str)

# 3. vouch-mark.svg
# Find the group containing OUCH
for g in root.findall('.//{http://www.w3.org/2000/svg}g'):
    if g.get('transform') == 'translate(-116.15,0)':
        # Remove it from its parent
        for parent in root.iter():
            if g in list(parent):
                parent.remove(g)
                break

root.set('viewBox', '30 140 100 100')
root.set('width', '100')
root.set('height', '100')
tree.write('/home/sami/Projects/hackathon/delegation-ledger/frontend/public/brand/vouch-mark.svg', encoding='unicode', xml_declaration=False)

