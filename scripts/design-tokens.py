#!/usr/bin/env python3
"""Write docs/design/tokens.json colours into src/app/globals.css (signal theme blocks)
and docs/design/tokens.css. Run: python3 scripts/design-tokens.py"""
import json, math, pathlib, re

ROOT = pathlib.Path(__file__).resolve().parent.parent
T = json.loads((ROOT / "docs/design/tokens.json").read_text())

def lin(c):
    c /= 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def oklch(h):
    r, g, b = [lin(int(h[i:i + 2], 16)) for i in (1, 3, 5)]
    l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b
    m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b
    s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b
    l, m, s = [x ** (1 / 3) for x in (l, m, s)]
    L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s
    A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s
    B = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
    C = math.hypot(A, B)
    H = math.degrees(math.atan2(B, A)) % 360 if C > 0.002 else 0
    return f"oklch({L:.3f} {C:.3f} {H:.1f})"

def block(mode):
    c = T["color"][mode]
    lines = [f"  --{k}: {oklch(v)}; /* {v} */" for k, v in c.items()]
    # cat-9..12 duplicate 1..4 (the contrast guardrail parses literal values)
    for i in range(9, 13):
        lines.append(f"  --cat-{i}: {oklch(c[f'cat-{i - 8}'])};")
    if mode == "light":
        lines.append("  --radius: 0.75rem;")
        for k, v in T["shadow"].items():
            lines.append(f"  --shadow-{k}: {v};")
    return "\n".join(lines)

light = (":root,\n[data-theme=\"signal\"] {\n" + block("light") + "\n}")
dark = ("[data-theme=\"signal\"].dark {\n" + block("dark") +
        "\n  --shadow-xs: 0 1px 2px rgba(0,0,0,.3);\n  --shadow-sm: 0 2px 10px rgba(0,0,0,.3);"
        "\n  --shadow-md: 0 8px 24px -8px rgba(0,0,0,.5);\n  --shadow-lg: 0 24px 48px -16px rgba(0,0,0,.6);\n}")

css_path = ROOT / "src/app/globals.css"
css = css_path.read_text()
start = css.index("/* SIGNAL (default)")
end = css.index("/* PAPER */")
css = (css[:start] + "/* SIGNAL (default) = Friendly growth. Generated from docs/design/tokens.json by\n   scripts/design-tokens.py; edit the JSON, not these lines. */\n" + light +
       "\n\n/* Friendly growth dark (generated). */\n" + dark + "\n\n" + css[end:])
css_path.write_text(css)
(ROOT / "docs/design/tokens.css").write_text("/* Friendly growth tokens (generated from tokens.json). */\n" + light + "\n\n" + dark.replace('[data-theme="signal"].dark', ".dark") + "\n")
print("ok")
