// Syslae Fight — base do jogo: cenário, câmera e lutadores provisórios.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;

const VIEW_W = canvas.width;   // 960
const VIEW_H = canvas.height;  // 540

// ---------- Cenário ----------
// A imagem é escalada para a altura da tela; ela fica mais larga que a tela,
// então só o meio aparece no início e os lados surgem quando a câmera anda.
const stage = {
  img: new Image(),
  width: VIEW_W,  // largura do cenário em pixels do jogo (definida ao carregar)
  floorY: 0,      // linha do chão onde os pés dos personagens ficam
};
stage.img.src = 'assets/cenario.webp';

// ---------- Câmera ----------
const camera = { x: 0 };

// ---------- Entrada (teclado + controle) ----------
const keys = new Set();
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code.startsWith('Arrow')) e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

const STICK_DEADZONE = 0.5;

// Botões do controle no mapeamento padrão do navegador.
const PAD_SQUARE = 2; // Quadrado (PlayStation) / X (Xbox)
const PAD_CIRCLE = 1; // Círculo (PlayStation) / B (Xbox)
const PAD_CROSS = 0;  // X (PlayStation) / A (Xbox)

// Lê o teclado e o controle (1º controle = P1, 2º = P2).
// Controle: direcional (botões 12/14/15) ou analógico esquerdo.
function readInput(f) {
  let left = keys.has(f.controls.left);
  let right = keys.has(f.controls.right);
  let up = keys.has(f.controls.up);
  let punch = keys.has(f.controls.punch);
  let kick = keys.has(f.controls.kick);
  let special = keys.has(f.controls.special);
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const pad = [...pads].filter(Boolean)[f.controls.pad];
  if (pad) {
    const ax = pad.axes[0] || 0;
    const ay = pad.axes[1] || 0;
    left = left || ax < -STICK_DEADZONE || !!pad.buttons[14]?.pressed;
    right = right || ax > STICK_DEADZONE || !!pad.buttons[15]?.pressed;
    up = up || ay < -STICK_DEADZONE || !!pad.buttons[12]?.pressed;
    punch = punch || !!pad.buttons[PAD_SQUARE]?.pressed;
    kick = kick || !!pad.buttons[PAD_CIRCLE]?.pressed;
    special = special || !!pad.buttons[PAD_CROSS]?.pressed;
  }
  return { left, right, up, punch, kick, special };
}

// ---------- Sprites ----------
// Cada animação é uma tira horizontal de quadros do mesmo tamanho.
// pivotX/pivotY = ponto dos pés (centro, no chão) dentro do quadro, em pixels da imagem.
// scale corrige folhas em que o personagem foi desenhado menor/maior que no "parado".
function loadAnimation(src, { frames, frameW, frameH, fps, pivotX, pivotY, loop = true, scale = 1 }) {
  const img = new Image();
  img.src = src;
  return { img, frames, frameW, frameH, fps, pivotX, pivotY, loop, scale };
}

const SPRITE_SCALE = 0.5; // tamanho do personagem na tela em relação à imagem

const ANIMS = {
  syslae: {
    parado: loadAnimation('assets/syslae/parado.png', {
      frames: 8, frameW: 250, frameH: 484, fps: 10, pivotX: 125, pivotY: 481,
    }),
    // gerados com tools/recortar_sprites.py
    caminhar: loadAnimation('assets/syslae/caminhar.png', {
      frames: 8, frameW: 358, frameH: 528, fps: 10, pivotX: 179, pivotY: 522,
    }),
    correr: loadAnimation('assets/syslae/correr.png', {
      frames: 8, frameW: 482, frameH: 475, fps: 14, pivotX: 241, pivotY: 469,
    }),
    // recortado com a opção "centro"; o arco do desenho já vem nos quadros
    salto_tras: loadAnimation('assets/syslae/salto_tras.png', {
      frames: 8, frameW: 294, frameH: 541, fps: 10, pivotX: 147, pivotY: 535, loop: false,
    }),
    salto_frente: loadAnimation('assets/syslae/salto_frente.png', {
      frames: 8, frameW: 454, frameH: 566, fps: 10, pivotX: 227, pivotY: 560, loop: false,
    }),
    // recortado com a opção "pes": o corpo inclina sem o personagem deslizar
    soco: loadAnimation('assets/syslae/soco.png', {
      frames: 8, frameW: 440, frameH: 426, fps: 14, pivotX: 220, pivotY: 420, loop: false,
      scale: 1.1, // desenhado ~10% menor que o parado
    }),
    // recortado com "pes" e --manter-brilho (raios semitransparentes)
    especial: loadAnimation('assets/syslae/especial.png', {
      frames: 8, frameW: 438, frameH: 377, fps: 14, pivotX: 219, pivotY: 371, loop: false,
      scale: 1.27, // desenhado ~20% menor que o parado
    }),
    // recortado com a opção "pe_tras": o pé de apoio fica fixo no chão
    chute: loadAnimation('assets/syslae/chute.png', {
      frames: 8, frameW: 396, frameH: 458, fps: 14, pivotX: 198, pivotY: 452, loop: false,
    }),
    // salto inteiro com soco no topo; o jogo usa só os quadros do soco (ver AIR_ATTACKS)
    soco_ar: loadAnimation('assets/syslae/soco_ar.png', {
      frames: 8, frameW: 320, frameH: 567, fps: 10, pivotX: 160, pivotY: 561, loop: false,
    }),
    // salto inteiro com chute no topo; alinhado pela cabeça para a perna esticar para frente
    chute_ar: loadAnimation('assets/syslae/chute_ar.png', {
      frames: 8, frameW: 398, frameH: 549, fps: 10, pivotX: 199, pivotY: 543, loop: false,
    }),
    // recortado com --sem-sombra (o jogo desenha a sombra no chão)
    salto_cima: loadAnimation('assets/syslae/salto_cima.png', {
      frames: 8, frameW: 276, frameH: 530, fps: 10, pivotX: 138, pivotY: 524, loop: false,
    }),
  },
};

// Saltos: airFrom/airTo = quadros em que o personagem está no ar (altura extra
// somada ao arco do desenho); moveFrom/moveTo = quadros em que ele se desloca
// (padrão: os mesmos do ar); speed = velocidade horizontal (negativa = para trás).
const JUMPS = {
  tras: { anim: 'salto_tras', airFrom: 2, airTo: 7, height: 90, speed: -280 },
  frente: { anim: 'salto_frente', airFrom: 3, airTo: 6, moveFrom: 2, moveTo: 7, height: 70, speed: 280 },
  cima: { anim: 'salto_cima', airFrom: 3, airTo: 6, height: 90, speed: 0 },
};

// Botão de golpe → animação que ele toca.
const ATTACK_BUTTONS = { punch: 'soco', kick: 'chute', special: 'especial' };

// Especial (socos rápidos): entrada → rajada repetida → saída.
// Os números são quadros da folha "especial".
const SPECIAL = {
  anim: 'especial',
  startFrames: [0, 1, 2], startFps: 14,   // prepara o golpe
  loopFrames: [3, 4, 5, 6], loopFps: 24,  // rajada de socos, bem rápida
  endFrames: [7], endFps: 8,              // volta à guarda
  duration: 5,                            // segundos de rajada
  slide: 45,                              // desliza para frente (pixels por segundo)
};

// Golpes no ar: o salto continua igual (movimento e altura) e só o desenho
// troca para estes quadros até o pouso. sequence = quadros tocados em ordem;
// o último fica parado até pousar.
const AIR_ATTACKS = {
  soco: { anim: 'soco_ar', sequence: [4, 4, 5], fps: 10 },
  chute: { anim: 'chute_ar', sequence: [3, 4, 4, 5], fps: 12 },
};

// ---------- Lutadores ----------
const FIGHTER_W = 90;   // largura da caixa de colisão (pixels do jogo)
const FIGHTER_H = 236;
const WALK_SPEED = 170;           // andar para frente (pixels por segundo)
const BACK_SPEED = 140;           // andar para trás
const RUN_SPEED = 400;            // correr (toque duplo para frente)
const DOUBLE_TAP = 0.25;          // segundos entre os dois toques para correr
const EDGE_MARGIN = 40;           // espaço mínimo entre lutador e borda da tela
const MAX_GAP = VIEW_W - EDGE_MARGIN * 2 - FIGHTER_W; // distância máx. entre os dois

function createFighter(name, color, character, controls) {
  return {
    name, color, controls,
    anims: ANIMS[character],
    state: 'parado',
    animTime: 0,
    animDir: 1,         // -1 toca a animação de trás para frente
    x: 0,
    y: 0,               // altura acima do chão (saltos)
    jump: null,         // salto em andamento (um item de JUMPS)
    attack: null,       // golpe em andamento (nome da animação)
    airAttack: null,    // golpe no ar em andamento ({ ...AIR_ATTACKS[x], time })
    usedAirAttack: false, // só um golpe no ar por salto
    held: {},           // botões de golpe segurados: o golpe sai só ao apertar
    facing: 1,
    move: 0,           // direção em que andou neste quadro (-1, 0, 1)
    forwardHeld: false,
    lastForwardTap: -Infinity,
    running: false,
  };
}

const fighters = [
  createFighter('P1', '#3fa9f5', 'syslae', {
    left: 'KeyA', right: 'KeyD', up: 'KeyW', punch: 'KeyS', kick: 'KeyC', special: 'KeyE', pad: 0,
  }),
  createFighter('P2', '#f5643f', 'syslae', {
    left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', punch: 'KeyL', kick: 'KeyK', special: 'KeyJ', pad: 1,
  }),
];

function setState(f, state, dir = 1) {
  if (f.state !== state) {
    f.state = state;
    f.animTime = 0;
  }
  f.animDir = dir;
}

function resetPositions() {
  const center = stage.width / 2;
  fighters[0].x = center - 200 - FIGHTER_W / 2;
  fighters[1].x = center + 200 - FIGHTER_W / 2;
  camera.x = center - VIEW_W / 2;
}

// ---------- Saltos ----------
function startJump(f, jump) {
  f.jump = jump;
  setState(f, jump.anim);
}

// O salto segue o tempo da animação: decola, sobe em arco e pousa.
function updateJump(f, dt) {
  const jump = f.jump;
  const anim = f.anims[jump.anim];
  const t = f.animTime;
  const t0 = jump.airFrom / anim.fps;
  const t1 = jump.airTo / anim.fps;
  const air = t >= t0 && t < t1;
  const m0 = (jump.moveFrom ?? jump.airFrom) / anim.fps;
  const m1 = (jump.moveTo ?? jump.airTo) / anim.fps;
  const moving = t >= m0 && t < m1;

  if (moving) {
    f.x += jump.speed * f.facing * dt;
    f.x = Math.max(0, Math.min(stage.width - FIGHTER_W, f.x));
  }
  f.y = air ? jump.height * Math.sin(Math.PI * (t - t0) / (t1 - t0)) : 0;
  f.move = moving ? Math.sign(jump.speed) * f.facing : 0;

  // golpe no ar dura até o pouso; aí volta aos quadros de pouso do salto
  if (f.airAttack) {
    f.airAttack.time += dt;
    if (t >= t1) f.airAttack = null;
  }

  if (t >= anim.frames / anim.fps) {
    f.jump = null;
    f.airAttack = null;
    f.y = 0;
    setState(f, 'parado');
  }
}

// ---------- Especial ----------
// Em que parte do especial estamos, e qual quadro mostrar, t segundos depois de começar.
function specialPhase(t) {
  const startDur = SPECIAL.startFrames.length / SPECIAL.startFps;
  const endDur = SPECIAL.endFrames.length / SPECIAL.endFps;
  const pick = (frames, fps, time) => frames[Math.min(frames.length - 1, Math.floor(time * fps))];
  if (t < startDur) {
    return { name: 'entrada', frame: pick(SPECIAL.startFrames, SPECIAL.startFps, t) };
  }
  t -= startDur;
  if (t < SPECIAL.duration) {
    const i = Math.floor(t * SPECIAL.loopFps) % SPECIAL.loopFrames.length;
    return { name: 'loop', frame: SPECIAL.loopFrames[i] };
  }
  t -= SPECIAL.duration;
  if (t < endDur) {
    return { name: 'saida', frame: pick(SPECIAL.endFrames, SPECIAL.endFps, t) };
  }
  return { name: 'fim', frame: SPECIAL.endFrames[SPECIAL.endFrames.length - 1] };
}

// ---------- Atualização ----------
let clock = 0;

function update(dt) {
  clock += dt;
  for (const f of fighters) {
    f.animTime += dt;
    const input = readInput(f);
    // golpe cujo botão acabou de ser apertado (o primeiro da lista ganha)
    let attackPressed = null;
    for (const [button, anim] of Object.entries(ATTACK_BUTTONS)) {
      if (input[button] && !f.held[button] && !attackPressed) attackPressed = anim;
      f.held[button] = input[button];
    }

    if (f.jump) {
      // no ar: soco/chute viram soco/chute no ar (um golpe por salto)
      const air = AIR_ATTACKS[attackPressed];
      if (air && f.y > 0 && !f.airAttack && !f.usedAirAttack) {
        f.airAttack = { ...air, time: 0 };
        f.usedAirAttack = true;
      }
      updateJump(f, dt);
      continue;
    }
    f.usedAirAttack = false;

    if (f.attack === SPECIAL.anim) {
      // especial: rajada de socos deslizando para frente
      const phase = specialPhase(f.animTime);
      if (phase.name === 'loop') {
        f.x += SPECIAL.slide * f.facing * dt;
        f.x = Math.max(0, Math.min(stage.width - FIGHTER_W, f.x));
        f.move = f.facing; // empurra o oponente
      } else {
        f.move = 0;
      }
      if (phase.name !== 'fim') continue;
      f.attack = null;
      setState(f, 'parado');
    } else if (f.attack) {
      // golpe em andamento: fica parado até a animação terminar
      f.move = 0;
      const anim = f.anims[f.attack];
      if (f.animTime >= anim.frames / anim.fps) {
        f.attack = null;
        setState(f, 'parado');
      } else {
        continue;
      }
    }

    // soco (S / Quadrado), chute (C / Círculo) e especial (E / X)
    if (attackPressed) {
      f.attack = attackPressed;
      f.running = false;
      f.forwardHeld = false;
      f.move = 0;
      setState(f, attackPressed);
      f.animTime = 0;
      continue;
    }

    // "frente" é sempre na direção do oponente
    const forward = f.facing === 1 ? input.right : input.left;
    const back = f.facing === 1 ? input.left : input.right;

    // cima = salto vertical; com trás ou frente, salta nessa direção
    if (input.up) {
      const jump = back && !forward ? JUMPS.tras
        : forward && !back ? JUMPS.frente
        : JUMPS.cima;
      startJump(f, jump);
      f.forwardHeld = false;
      f.running = false;
      updateJump(f, 0);
      continue;
    }

    // toque duplo para frente = correr (enquanto segurar)
    if (forward && !f.forwardHeld) {
      f.running = clock - f.lastForwardTap < DOUBLE_TAP;
      f.lastForwardTap = clock;
    }
    if (!forward) f.running = false;
    f.forwardHeld = forward;

    let speed = 0;
    if (forward && !back) {
      speed = f.running ? RUN_SPEED : WALK_SPEED;
      setState(f, f.running ? 'correr' : 'caminhar');
    } else if (back && !forward) {
      speed = -BACK_SPEED;
      // ainda sem sprite de andar para trás: caminhada tocada ao contrário
      setState(f, 'caminhar', -1);
    } else {
      setState(f, 'parado');
    }
    f.move = Math.sign(speed) * f.facing;
    f.x += speed * f.facing * dt;
    // limites do cenário
    f.x = Math.max(0, Math.min(stage.width - FIGHTER_W, f.x));
  }

  const [a, b] = fighters;
  const left = a.x < b.x ? a : b;
  const right = left === a ? b : a;

  // os corpos não se atravessam: quem avança empurra o outro
  const overlap = left.x + FIGHTER_W - right.x;
  // durante o salto para frente os corpos não colidem (dá para pular por cima);
  // ao pousar, quem ficou sobreposto é afastado
  const jumpingOver = [a, b].some((f) => f.jump && f.jump.speed > 0);
  if (overlap > 0 && !jumpingOver) {
    if (left.move > 0 && right.move >= 0) right.x += overlap;
    else if (right.move < 0 && left.move <= 0) left.x -= overlap;
    else { left.x -= overlap / 2; right.x += overlap / 2; }
    for (const f of fighters) f.x = Math.max(0, Math.min(stage.width - FIGHTER_W, f.x));
    // se alguém foi prensado na borda, o outro para
    const stillOverlap = left.x + FIGHTER_W - right.x;
    if (stillOverlap > 0) {
      if (left.x <= 0) right.x += stillOverlap;
      else left.x -= stillOverlap;
    }
  }

  // os dois nunca se afastam mais do que cabe na tela
  const gap = right.x - left.x;
  if (gap > MAX_GAP) {
    const excess = gap - MAX_GAP;
    // quem tentou se afastar é empurrado de volta
    const leftMovingAway = left.move < 0;
    const rightMovingAway = right.move > 0;
    if (leftMovingAway && !rightMovingAway) left.x += excess;
    else if (rightMovingAway && !leftMovingAway) right.x -= excess;
    else { left.x += excess / 2; right.x -= excess / 2; }
  }

  // um sempre olha para o outro (no ar mantém a direção do salto)
  if (!a.jump) a.facing = a.x < b.x ? 1 : -1;
  if (!b.jump) b.facing = b.x < a.x ? 1 : -1;

  // câmera centrada entre os dois, presa às bordas do cenário
  const mid = (a.x + b.x + FIGHTER_W) / 2;
  const target = mid - VIEW_W / 2;
  camera.x += (target - camera.x) * Math.min(1, dt * 8);
  camera.x = Math.max(0, Math.min(stage.width - VIEW_W, camera.x));
}

// ---------- Desenho ----------
// Animação e quadro que o lutador mostra agora.
function currentSprite(f) {
  if (f.airAttack) {
    const a = f.airAttack;
    const i = Math.min(Math.floor(a.time * a.fps), a.sequence.length - 1);
    return { anim: f.anims[a.anim], frame: a.sequence[i] };
  }
  if (f.attack === SPECIAL.anim) {
    return { anim: f.anims[SPECIAL.anim], frame: specialPhase(f.animTime).frame };
  }
  const anim = f.anims[f.state];
  const raw = Math.floor(f.animTime * anim.fps);
  const step = anim.loop ? raw % anim.frames : Math.min(raw, anim.frames - 1);
  return { anim, frame: f.animDir === 1 ? step : anim.frames - 1 - step };
}

function drawFighter(f) {
  const sx = Math.round(f.x - camera.x);
  const sy = stage.floorY - FIGHTER_H;
  // sombra (fica no chão e diminui quando o personagem sobe)
  const shadow = 1 - Math.min(0.5, f.y / 300);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(sx + FIGHTER_W / 2, stage.floorY, FIGHTER_W * 0.7 * shadow, 8 * shadow, 0, 0, Math.PI * 2);
  ctx.fill();
  // sprite (a arte original olha para a direita; espelha quando olha para a esquerda)
  const { anim, frame } = currentSprite(f);
  if (anim.img.complete && anim.img.naturalWidth) {
    const footX = sx + FIGHTER_W / 2;
    ctx.save();
    ctx.translate(footX, stage.floorY - Math.round(f.y));
    const s = SPRITE_SCALE * anim.scale;
    ctx.scale(f.facing * s, s);
    ctx.drawImage(
      anim.img,
      frame * anim.frameW, 0, anim.frameW, anim.frameH,
      -anim.pivotX, -anim.pivotY, anim.frameW, anim.frameH,
    );
    ctx.restore();
  }
  // nome
  ctx.fillStyle = f.color;
  ctx.font = 'bold 16px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(f.name, sx + FIGHTER_W / 2, sy - 10);
}

function draw() {
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  if (stage.img.complete && stage.img.naturalWidth) {
    ctx.drawImage(stage.img, Math.round(-camera.x), 0, stage.width, VIEW_H);
  }
  // o mais distante da câmera não importa num jogo 2D; desenha P1 por cima
  drawFighter(fighters[1]);
  drawFighter(fighters[0]);
}

// ---------- Loop ----------
let last = 0;
function frame(t) {
  const dt = Math.min(0.05, (t - last) / 1000);
  last = t;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}

stage.img.onload = () => {
  const scale = VIEW_H / stage.img.naturalHeight;
  stage.width = Math.round(stage.img.naturalWidth * scale);
  stage.floorY = Math.round(VIEW_H * 0.88);
  resetPositions();
  requestAnimationFrame((t) => { last = t; frame(t); });
};
