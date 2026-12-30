"""Draws the logo: a rocket that is also an A, with a chart line for its crossbar. Writes the SVG, the phone icons, and the
small picture the share cards use. Needs playwright and Chrome: python3 tools/make-logo.py [folder for the big versions]"""
import asyncio, os, sys
from playwright.async_api import async_playwright
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
G = lambda i, x1, y1, x2, y2, *s: f'<linearGradient id="{i}" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" gradientUnits="userSpaceOnUse">' + ''.join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in s) + '</linearGradient>'
DEFS = (G('a', 0, 0, 64, 64, (0, '#f4f6f7'), (.38, '#aeb5bc'), (.55, '#e3e7ea'), (1, '#868e96')) + G('b', 64, 0, 0, 64, (0, '#c9cfd5'), (.5, '#7d858d'), (1, '#aab1b8'))
        + G('c', 0, 0, 64, 64, (0, '#3b4249'), (.5, '#1c2024'), (1, '#2b3036')) + G('d', 8, 56, 58, 8, (0, '#ffb13d'), (.33, '#ff5d5d'), (.64, '#b14bff'), (1, '#3f8bff')))
LINE, HEAD = 'M9 39.5 21 36.5l7.5-6 7 4.8L52 17.5', 'M45.4 13.4 56.4 11.8 55.4 22.9Z'
def art(small):  # the small one has no window and a heavier line, so it holds up at 16 pixels
    w, gap, head = (6.4, 10.8, 3) if small else (4.8, 9.6, 1.6); win = '' if small else '<path d="M32 14.5 35.3 24H28.7Z" fill="#1c2024"/>'
    return (f'<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64"><rect width="64" height="64" fill="#fff"/><path d="{LINE}" fill="none" stroke="#000" stroke-width="{gap}" stroke-linejoin="round" stroke-linecap="round"/><path d="{HEAD}" stroke="#000" stroke-width="{head + 4.4}" stroke-linejoin="round"/></mask>'
            f'<g mask="url(#m)"><path d="M32 5C40 13 43.5 24 43.5 35.5L52 46.5V52L40.5 46.5H23.5L12 52V46.5L20.5 35.5C20.5 24 24 13 32 5Z" fill="url(#a)"/><path d="M32 5C40 13 43.5 24 43.5 35.5L52 46.5V52L40.5 46.5H32Z" fill="url(#b)"/>{win}</g>'
            f'<path d="M26.2 50H37.8L32 60Z" fill="#ff8a45" stroke="#ff8a45" stroke-linejoin="round"/><path d="{LINE}" fill="none" stroke="url(#d)" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"/><path d="{HEAD}" fill="#3f8bff" stroke="#3f8bff" stroke-width="{head}" stroke-linejoin="round"/>')
def svg(kind, small=False, k=1):
    tile = {'tile': '<rect x="1" y="1" width="62" height="62" rx="15" fill="url(#c)"/><rect x="1.75" y="1.75" width="60.5" height="60.5" rx="14.25" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="1.5"/>', 'full': '<rect width="64" height="64" fill="url(#c)"/>', 'bare': ''}[kind]
    o = 32 * (1 - k); return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs>{DEFS}</defs>{tile}<g transform="translate({o} {o}) scale({k})">{art(small)}</g></svg>'
async def main():
    pub = os.path.join(ROOT, 'public'); open(os.path.join(pub, 'favicon.svg'), 'w').write(svg('tile', True) + '\n'); open(os.path.join(pub, 'logo.svg'), 'w').write(svg('tile') + '\n')
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        async def png(s, size, out):
            g = await b.new_page(viewport={'width': size, 'height': size}); await g.set_content('<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>' + s); await g.screenshot(path=out, omit_background=True); await g.close()
        for n in (180, 192, 512): await png(svg('full', k=.86), n, os.path.join(pub, f'icon-{n}.png'))
        tmp = '/tmp/logo-card.png'; await png(svg('tile'), 72, tmp)
        from PIL import Image
        i = Image.open(tmp).convert('RGBA'); open(os.path.join(ROOT, 'assets', 'logo.rgba'), 'wb').write(i.tobytes())
        if len(sys.argv) > 1: await png(svg('full', k=.78), 1024, os.path.join(sys.argv[1], 'alphapad-profile.png')); await png(svg('bare'), 1024, os.path.join(sys.argv[1], 'alphapad-logo-transparent.png'))
        await b.close()
asyncio.run(main())
