"""Recorta uma folha de sprites (quadros lado a lado) numa tira limpa para o jogo.

Uso:
    python tools/recortar_sprites.py <entrada> <saida.png> <num_quadros> [cabeca|centro|pes|pe_tras]

    cabeca (padrão): alinha pela cabeça/tronco — andar, correr.
    centro: alinha pelo centro do quadro — saltos e giros.
    pes: alinha pelos pés — golpes (o corpo inclina sem o personagem deslizar).
    pe_tras: alinha pelo pé de trás — chutes (1º quadro com os dois pés no chão).
    --sem-sombra: remove sombras desenhadas no chão (o jogo desenha a própria).
    --manter-brilho: mantém brilhos/raios semitransparentes (efeitos de especiais).

- Remove a névoa do fundo (alpha < 128 vira transparente).
- Separa os quadros por blocos de pixels conectados, então funciona mesmo
  quando um quadro invade o espaço do vizinho.
- Alinha cada quadro pela cabeça/tronco (fica parado no lugar) e mantém a
  altura original de cada quadro em relação ao chão (pulos continuam no ar).
- Imprime frameW, frameH, pivotX e pivotY para colar no game.js.
"""
import json
import sys
from collections import deque

from PIL import Image

ALPHA_MIN = 128
GLOW_ALPHA_MIN = 24  # com --manter-brilho, o brilho mais fraco que entra
MIN_BLOB = 30      # blocos menores que isso são sujeira
PAD = 6


def label_blobs(mask, w, h):
    labels = [0] * (w * h)
    blobs = []
    for start in range(w * h):
        if not mask[start] or labels[start]:
            continue
        lid = len(blobs) + 1
        labels[start] = lid
        stack = [start]
        pixels = []
        while stack:
            p = stack.pop()
            pixels.append(p)
            x, y = p % w, p // w
            for q in (p - 1 if x > 0 else -1, p + 1 if x < w - 1 else -1,
                      p - w if y > 0 else -1, p + w if y < h - 1 else -1):
                if q >= 0 and mask[q] and not labels[q]:
                    labels[q] = lid
                    stack.append(q)
        blobs.append(pixels)
    return blobs


def is_drawn_shadow(blob, data, w):
    """Sombra desenhada no chão: bloco achatado e cinza (sem cor)."""
    xs = [p % w for p in blob]
    ys = [p // w for p in blob]
    bw = max(xs) - min(xs) + 1
    bh = max(ys) - min(ys) + 1
    sat = sum(max(data[p][:3]) - min(data[p][:3]) for p in blob) / len(blob)
    return bh <= 30 and bw >= bh * 4 and sat < 12


def main(src, dst, n, anchor_mode='cabeca', drop_shadows=False, keep_glow=False):
    im = Image.open(src).convert('RGBA')
    w, h = im.size
    data = list(im.getdata())
    mask = [a >= ALPHA_MIN for (_, _, _, a) in data]
    blobs = [b for b in label_blobs(mask, w, h) if len(b) >= MIN_BLOB]
    if drop_shadows:
        kept = [b for b in blobs if not is_drawn_shadow(b, data, w)]
        print(f'sombras removidas: {len(blobs) - len(kept)}', file=sys.stderr)
        blobs = kept

    # blocos grandes (corpos) vão para o quadro da grade mais próximo;
    # traços soltos (linhas de velocidade, poeira) vão com o corpo mais perto
    cell = w / n
    frames = [[] for _ in range(n)]
    big = max(len(b) for b in blobs) * 0.25
    bodies = []
    for b in blobs:
        if len(b) >= big:
            cx = sum(p % w for p in b) / len(b)
            i = min(n - 1, int(cx // cell))
            frames[i].extend(b)
            bodies.append((i, b[::7]))  # amostra para medir distância
    for b in blobs:
        if len(b) >= big:
            continue
        bx = sum(p % w for p in b) / len(b)
        by = sum(p // w for p in b) / len(b)
        nearest = min(bodies, key=lambda ib: min(
            (p % w - bx) ** 2 + (p // w - by) ** 2 for p in ib[1]))
        frames[nearest[0]].extend(b)

    # brilho semitransparente: cada pixel vai para o quadro do pixel sólido
    # mais próximo (busca em largura a partir dos quadros já montados)
    glow = [[] for _ in range(n)]
    if keep_glow:
        owner = {}
        queue = deque()
        for i, px in enumerate(frames):
            for p in px:
                owner[p] = i
                queue.append(p)
        while queue:
            p = queue.popleft()
            x, y = p % w, p // w
            for q in (p - 1 if x > 0 else -1, p + 1 if x < w - 1 else -1,
                      p - w if y > 0 else -1, p + w if y < h - 1 else -1):
                if q >= 0 and q not in owner and data[q][3] >= GLOW_ALPHA_MIN:
                    owner[q] = owner[p]
                    glow[owner[p]].append(q)
                    queue.append(q)

    info = []
    for i, px in enumerate(frames):
        if not px:
            sys.exit(f'quadro {i} vazio: confira o número de quadros')
        xs = [p % w for p in px]
        ys = [p // w for p in px]
        top, bottom = min(ys), max(ys)
        if anchor_mode == 'centro':
            # centro do quadro inteiro (bom para giros e saltos)
            anchor = (min(xs) + max(xs)) / 2
        elif anchor_mode in ('pes', 'pe_tras'):
            # pés = 12% de baixo do quadro
            limit = bottom - (bottom - top) * 0.12
            lower = [x for x, y in zip(xs, ys) if y >= limit]
            if anchor_mode == 'pes':
                # centro dos pés: golpes com o corpo inclinado
                anchor = (min(lower) + max(lower)) / 2
            else:
                # pé de trás fixo no chão (chutes, com a perna da frente no ar);
                # o 1º quadro precisa estar com os dois pés no chão
                if i == 0:
                    back_offset = (min(lower) + max(lower)) / 2 - min(lower)
                anchor = min(lower) + back_offset
        else:
            # centro da cabeça/tronco (35% de cima)
            limit = top + (bottom - top) * 0.35
            upper = [x for x, y in zip(xs, ys) if y <= limit]
            anchor = sum(upper) / len(upper)
        # o brilho entra no tamanho do quadro, mas não na âncora nem no chão
        gx = [p % w for p in glow[i]] or xs
        gy = [p // w for p in glow[i]] or ys
        info.append(dict(px=px + glow[i], left=min(min(xs), min(gx)),
                         right=max(max(xs), max(gx)), top=min(top, min(gy)),
                         bottom=bottom, anchor=anchor))

    baseline = max(f['bottom'] for f in info)
    top = min(f['top'] for f in info) - PAD
    half = max(max(f['anchor'] - f['left'], f['right'] - f['anchor']) for f in info)
    frame_w = int(half * 2) + PAD * 2
    frame_w += frame_w % 2
    frame_h = baseline - top + PAD
    pivot_x = frame_w // 2

    out = Image.new('RGBA', (frame_w * n, frame_h), (0, 0, 0, 0))
    opx = out.load()
    for i, f in enumerate(info):
        ox = i * frame_w + pivot_x - round(f['anchor'])
        for p in f['px']:
            x, y = p % w, p // w
            r, g, b, a = data[p]
            if 0 <= y - top < frame_h:
                opx[ox + x, y - top] = (r, g, b, a if keep_glow else 255)
    out.save(dst, optimize=True)

    print(json.dumps(dict(frames=n, frameW=frame_w, frameH=frame_h,
                          pivotX=pivot_x, pivotY=baseline - top)))


if __name__ == '__main__':
    flags = [a for a in sys.argv[1:] if a.startswith('--')]
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    main(args[0], args[1], int(args[2]),
         args[3] if len(args) > 3 else 'cabeca',
         drop_shadows='--sem-sombra' in flags,
         keep_glow='--manter-brilho' in flags)
