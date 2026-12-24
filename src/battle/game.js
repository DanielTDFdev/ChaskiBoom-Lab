import {bestAt} from './search';
// BattleChess 2D © 2026 Daniel Camargo. Adaptación para ChaskiBoom-Lab.
import { Chess } from 'chess-classic';
import firebase from 'firebase/compat/app';
import 'firebase/compat/auth';
import 'firebase/compat/database';
import '@fontsource-variable/cinzel';
import '@fontsource-variable/eb-garamond';
import './battle.css';
import markup from './board.html?raw';
import { reviewMove } from './reviewMove';
import { LiveTutor } from './LiveTutor';
import { explain } from './coach';

document.body.classList.add('mode2d');
document.getElementById('root').innerHTML = markup;
const PIECE_SETS = Object.fromEntries(Array.from(document.querySelectorAll('#pset option'), ({value}) => [
  value, Object.fromEntries(['w','b'].flatMap(c => [...'kqrbnp'].map(t => [c+t,'./pieces/'+value+'/'+c+t.toUpperCase()+'.svg'])))
]));
const SOUNDS = Object.fromEntries('castle check come deny lose move_b move_w prompt short_in_time win'.split(' ').map(k=>[k,'./sounds/'+k+'.mp3']));
const BUILD = 'lab-0.13.0';
const $ = id => document.getElementById(id);
const PIECES = Object.fromEntries(Object.entries({p:['Peón','m'],n:['Caballo','m'],b:['Alfil','m'],r:['Torre','f'],q:['Dama','f'],k:['Rey','m']}).map(([k,name])=>[k,{name}]));
  const sideAdj = (c, g) => (c === 'w' ? (g === 'f' ? 'blanca' : 'blanco') : (g === 'f' ? 'negra' : 'negro'));
  const sidePl = c => (c === 'w' ? 'blancas' : 'negras');
  const art = c => ('las ') + sidePl(c);
  const Art = c => ('Las ') + sidePl(c);
  const nameOf = (t, c) => PIECES[t].name[0] + ' ' + sideAdj(c, PIECES[t].name[1]);
  const lc = s => s.charAt(0).toLowerCase() + s.slice(1);
  const FILES = 'abcdefgh';
  const chess = new Chess();
  let busy = false, vsCpu = true, selected = null, targets = [], lastMove = null, skipping = false;
  // premove: jugada anotada durante el turno del rival (CPU u online) que se hace sola apenas te toca
  let premove = null, preSel = null, preTargets = [];
  let ended = null;   // { result: 'w' | 'b' | 'draw', reason }
  const isOver = () => !!ended || chess.game_over();
  const opp = c => c === 'w' ? 'b' : 'w';
  const caption = t => { $('caption').textContent = t; };
  // Posición que se muestra: la actual, o una anterior si el jugador está revisando el historial
  let viewPos = null, viewLast = null;
  const shownPos = () => viewPos || chess;
  const shownLast = () => viewPos ? viewLast : lastMove;
  function drawMarks(){render2D();}
  /* ---------- Premoves ----------
     Durante el turno del rival (CPU u online) se puede anotar una jugada: tocar una pieza propia y su destino.
     Las casillas quedan en azul y la jugada se hace sola apenas te toca, si sigue siendo legal.
     Con un premove anotado, cualquier toque (otra casilla o la misma) lo cancela. */
  // partida por correspondencia (con plazo por jugada): cada jugada se confirma antes de enviarla.
  // Premoves solo contra la CPU (más adelante, también en las online con reloj corto).
  const isCorr = () => !!(online && online.g && online.g.perMove);
  /* Confirmar jugadas (v1.52): en correspondencia siempre; en el resto (CPU, Blitz, Rápida, dos jugadores) según el interruptor
     del Menú. Arranca apagado; se recuerda en el dispositivo (localStorage) y, si entró con Google, en su cuenta
     (users/<uid>/prefs/confirm), así lo tiene igual en todos sus dispositivos. Un premove que se ejecuta solo no pide confirmación. */
  let confirmPref = false;
  try { confirmPref = localStorage.getItem('chaskiboom-lab.confirm') === '1'; } catch (_) {}
  $('confirmMv').checked = confirmPref;
  const needConfirm = () => isCorr() || confirmPref;
  function setConfirmPref(v, fromAccount) {
    confirmPref = !!v; $('confirmMv').checked = confirmPref;
    try { localStorage.setItem('chaskiboom-lab.confirm', confirmPref ? '1' : '0'); } catch (_) {}
    if (!fromAccount && db && me && googleUser())
      db.ref('users/' + me + '/prefs/confirm').set(confirmPref).catch(e => console.warn('pref', e));
  }
  $('confirmMv').addEventListener('change', e => setConfirmPref(e.target.checked));
  // al conectarse con la cuenta de Google se trae la preferencia guardada (si la hay, manda la de la cuenta)
  function loadAccountPrefs() {
    if (!db || !me || !googleUser()) return;
    // apodo: manda el de la cuenta; si la cuenta no tiene, sube el del dispositivo o, si tampoco hay, el nombre de Google
    db.ref('users/' + me + '/prefs/nick').once('value').then(s => {
      const acc = s.val();
      if (typeof acc === 'string' && acc.trim()) setNick(acc.trim().slice(0, 20), true);
      else { const n = getNick() || (gName(fbApp.auth().currentUser).split(' ')[0] || '').slice(0, 20); if (n) setNick(n); }
      const f = $('nick'); if (f && !f.value.trim()) f.value = getNick();
    }).catch(() => {});
    db.ref('users/' + me + '/prefs/confirm').once('value').then(s => {
      if (s.exists()) setConfirmPref(s.val(), true);
      else if (confirmPref) db.ref('users/' + me + '/prefs/confirm').set(true).catch(() => {});   // la del dispositivo pasa a la cuenta
    }).catch(() => {});
  }
  const canPremove = () => started && !learning() && !isOver() && ((vsCpu && !online) || isTimed()) && chess.turn() !== localColor;
  // la posición actual como si movieras vos (para saber a dónde puede ir cada pieza)
  function premovePos() {
    const f = chess.fen().split(' ');
    f[1] = localColor; f[3] = '-';
    const c = new Chess();
    return c.load(f.join(' ')) ? c : null;
  }
  /* Destinos de premove: no se calculan con las jugadas legales de ahora sino con el movimiento "geométrico"
     de la pieza, sin importar qué haya en el camino ni en el destino (vacía, rival o propia), porque la jugada del rival
     puede cambiar todo: abrir una línea, poner una pieza para comer, liberar una casilla. Si al tocarte la jugada no es
     legal, tryPremove() la descarta. Peón: avance de 1 (o 2 desde su fila) y las dos diagonales; rey: también enroques. */
  function premoveDests(P, sq) {
    const pc = P.get(sq); if (!pc) return [];
    const f0 = sq.charCodeAt(0) - 97, r0 = +sq[1] - 1, out = [];
    const add = (f, r) => {
      if (f < 0 || f > 7 || r < 0 || r > 7) return false;
      const to = String.fromCharCode(97 + f) + (r + 1);
      out.push({ from: sq, to, captured: !!P.get(to) }); return true;
    };
    const ray = dirs => dirs.forEach(([df, dr]) => { for (let k = 1; add(f0 + df * k, r0 + dr * k); k++); });
    const ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]], DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
    switch (pc.type) {
      case 'p': {
        const d = pc.color === 'w' ? 1 : -1, start = pc.color === 'w' ? 1 : 6;
        add(f0, r0 + d); if (r0 === start) add(f0, r0 + 2 * d);
        add(f0 - 1, r0 + d); add(f0 + 1, r0 + d); break;
      }
      case 'n': [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]].forEach(([a, b]) => add(f0 + a, r0 + b)); break;
      case 'b': ray(DIAG); break;
      case 'r': ray(ORTH); break;
      case 'q': ray(ORTH.concat(DIAG)); break;
      case 'k': {
        ORTH.concat(DIAG).forEach(([a, b]) => add(f0 + a, r0 + b));
        const home = pc.color === 'w' ? '1' : '8';
        if (sq === 'e' + home) {
          const rook = s => { const x = P.get(s); return x && x.type === 'r' && x.color === pc.color; };
          if (rook('h' + home)) add(6, r0);
          if (rook('a' + home)) add(2, r0);
        }
        break;
      }
    }
    return out;
  }
  function clearPremove(msg) {
    const had = premove || preSel;
    premove = null; preSel = null; preTargets = [];
    if (had) { if (msg) caption(msg); drawMarks(); }
  }
  function tapSquare(sq) {
    if (review || tutor.stepOnBoard()) return;
    if (pendingMove) return;   // esperando que confirme la jugada
    if (premove) { clearPremove('Premove cancelado'); return; }
    if (canPremove()) {
      const P = premovePos();
      if (P && sq && preSel && preTargets.some(m => m.to === sq)) {
        premove = { from: preSel, to: sq };
        preSel = null; preTargets = [];
        caption('Premove: ' + premove.from + ' → ' + premove.to + ' (tocá cualquier casilla para cancelarlo)');
        drawMarks(); return;
      }
      const pc = P && sq ? P.get(sq) : null;
      if (pc && pc.color === localColor && sq !== preSel) { preSel = sq; preTargets = premoveDests(P, sq); }
      else { if (preSel && sq && sq !== preSel) denySfx(); preSel = null; preTargets = []; }
      drawMarks(); return;
    }
    if (busy || isOver() || notMyTurn()) return;
    if (sq && selected && targets.some(m => m.to === sq)) { if (needConfirm()) askConfirm(selected, sq); else play_move(selected, sq); return; }
    const pc = sq ? chess.get(sq) : null;
    if (pc && pc.color === chess.turn()) select(sq === selected ? null : sq);
    else { if (selected && sq) denySfx(); select(null); }   // con una pieza elegida, un destino al que no puede ir
  }
  // movida ilegal (destino al que la pieza elegida no puede ir, soltarla donde no puede o un premove que ya no vale)
  function denySfx() { sfx('deny', 0, { exact: true, vol: 0.8 }); }
  /* Confirmación (correspondencia): la jugada se muestra en el tablero (2D) y abajo un aviso con Jugar / Cambiar.
     Jugar la envía; Cambiar (o Esc) la deshace y la pieza queda seleccionada para elegir otro destino. */
  let pendingMove = null;
  const confirmEl = $('confirm');
  function askConfirm(from, to) {
    const mv = chess.moves({ verbose: true }).find(m => m.from === from && m.to === to && (!m.promotion || m.promotion === 'q'));
    if (!mv) return;
    stopLesson();
    pendingMove = { from, to };
    dragDrop = false;
    const tmp = new Chess(chess.fen()); tmp.move({ from, to, promotion: 'q' });
      selected = null; targets = []; render2D({ pos: tmp, last: { from, to } });
      if (isCastle(mv)) castleSfx(mv); else moveSfx(mv.color, mv);
      if (tmp.in_check()) sfx('check', 0, { exact: true, delay: 0.12 });
    confirmEl.querySelector('.t').textContent = '¿Confirmás ' + sanEs(mv.san) + '?';
    confirmEl.hidden = false;
    placeConfirm();
    nudgeStart();
    caption('Jugada: ' + sanEs(mv.san));
    confirmEl.querySelector('.ok').focus();
  }
  function sqRect(sq) {
    { const c = board2d.querySelector('[data-sq="' + sq + '"]'); return c ? c.getBoundingClientRect() : null; }
  }
  const satProbe = document.createElement('div');
  satProbe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top,0px)';
  document.body.appendChild(satProbe);
  /* v1.62: el cartel va AFUERA del tablero, para ver bien la jugada. En el celular, arriba del tablero (sobre el logo y el estado,
     pegado a la barra del rival); en la PC, en la columna de la izquierda, debajo del estado. Si no hay lugar arriba (celular
     acostado), vuelve a ir sobre el tablero en la franja que no tapa ni el origen ni el destino de la jugada. */
  /* Pone un cartel (centrado con translate(-50%,-50%)) afuera del tablero: en la PC en la columna izquierda debajo del estado;
     en el celular arriba de la barra del rival. Devuelve false si no entra (celular acostado): el que llama decide. */
  function placeOutside(el, maxW) {
    const B = (board2d).getBoundingClientRect();
    const safeTop = parseFloat(getComputedStyle(satProbe).paddingTop) || 0;   // la muesca del iPhone
    if (document.body.classList.contains('wide')) {
      const col = document.querySelector('.top').getBoundingClientRect(), cap = $('caption').getBoundingClientRect();
      el.style.width = Math.min(306, col.width - 24) + 'px';
      const h = el.offsetHeight;
      el.style.left = (col.left + col.width / 2) + 'px';
      el.style.top = (Math.max(cap.bottom, $('status').getBoundingClientRect().bottom) + 14 + h / 2) + 'px';
      return true;
    }
    el.style.width = Math.min(maxW, window.innerWidth - 24) + 'px';
    const h = el.offsetHeight;
    const pTop = $('pTop').getBoundingClientRect();
    const ceil = Math.min(B.top, pTop.height ? pTop.top : B.top) - 8;   // borde de arriba de la barra del rival (o del tablero)
    if (ceil - h < safeTop + 6) return false;
    el.style.left = (window.innerWidth / 2) + 'px';
    el.style.top = (ceil - h / 2) + 'px';
    return true;
  }
  function placeConfirm() {
    if (!pendingMove) return;
    if (placeOutside(confirmEl, 380)) return;
    const B = (board2d).getBoundingClientRect();
    const w = confirmEl.offsetWidth, h = confirmEl.offsetHeight;
    const x = B.left + B.width / 2;
    const sqs = [pendingMove.from, pendingMove.to].map(sqRect).filter(Boolean);
    const box = y => ({ left: x - w / 2 - 6, right: x + w / 2 + 6, top: y - h / 2 - 6, bottom: y + h / 2 + 6 });
    const hits = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const cand = [0.5, 0.375, 0.625, 0.25, 0.75, 0.125, 0.875].map(f => B.top + B.height * f)
      .map(y => Math.max(h / 2 + 8, Math.min(window.innerHeight - h / 2 - 8, y)));
    let y = cand.find(c => !sqs.some(r => hits(box(c), r)));
    if (y === undefined) y = cand.reduce((best, c) => Math.min(...sqs.map(r => Math.abs(c - (r.top + r.bottom) / 2))) > Math.min(...sqs.map(r => Math.abs(best - (r.top + r.bottom) / 2))) ? c : best, cand[0]);
    confirmEl.style.left = x + 'px'; confirmEl.style.top = y + 'px';
  }
  window.addEventListener('resize', () => setTimeout(placeConfirm, 50));
  /* v1.64: mientras la jugada espera confirmación, cada 15 s suena y el cartel se sacude (y vibra el celular, donde se puede)
     hasta que confirme o cancele. Con la página oculta no suena: al volver se reinicia la cuenta. */
  let nudgeTimer = null;
  function nudgeStart() {
    clearInterval(nudgeTimer);
    nudgeTimer = setInterval(() => {
      if (!pendingMove || confirmEl.hidden) { nudgeStop(); return; }
      if (document.hidden) return;
      sfx('prompt', 0, { exact: true });
      confirmEl.classList.remove('nudge'); void confirmEl.offsetWidth; confirmEl.classList.add('nudge');
      try { if (navigator.vibrate) navigator.vibrate([120, 60, 120]); } catch (_) {}
    }, 15000);
  }
  function nudgeStop() { clearInterval(nudgeTimer); nudgeTimer = null; confirmEl.classList.remove('nudge'); }
  confirmEl.addEventListener('animationend', () => confirmEl.classList.remove('nudge'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && pendingMove && !confirmEl.hidden) nudgeStart(); });
  function cancelConfirm(keepSel) {
    if (!pendingMove) return;
    const from = pendingMove.from;
    pendingMove = null; confirmEl.hidden = true; nudgeStop();
    render2D();
    if (keepSel && !isOver() && !notMyTurn()) select(from); else select(null);
    if (!isOver()) updateStatus();
  }
  confirmEl.querySelector('.ok').addEventListener('click', () => {
    if (!pendingMove) return;
    const { from, to } = pendingMove;
    pendingMove = null; confirmEl.hidden = true; nudgeStop();
    if (busy || isOver() || notMyTurn()) { render2D(); return; }
    dragDrop = true;   // en 2D la pieza ya está en su destino: aterriza sin vuelo
    play_move(from, to, { quiet: true });   // el sonido ya sonó al apoyarla (askConfirm)
  });
  // Cancelar: la jugada vuelve atrás y no queda nada seleccionado
  confirmEl.querySelector('.no').addEventListener('click', () => cancelConfirm(false));
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && pendingMove) cancelConfirm(false); });

  // se llama cuando termina una jugada: si te toca y hay un premove, se juega (o se descarta si ya no es legal)
  function tryPremove() {
    if (busy || viewPos || isOver() || notMyTurn()) return false;
    if (preSel && !premove) { const s = preSel; preSel = null; preTargets = []; select(s); }   // estabas eligiendo: queda seleccionada
    if (!premove) return false;
    const pm = premove; premove = null;
    const ok = chess.moves({ verbose: true }).some(m => m.from === pm.from && m.to === pm.to);
    if (!ok) { caption('El premove ' + pm.from + ' → ' + pm.to + ' ya no es válido: se canceló'); denySfx(); drawMarks(); return false; }
    setTimeout(() => { if (!busy && !notMyTurn() && !isOver()) play_move(pm.from, pm.to, { promo: 'q' }); }, 80);
    return true;
  }

  function select(sq) {
    if (learning() && !cpuTurn()) {
      if (explaining) updateStatus();
      stopLesson();
      if (sq) tutor.suggest(chess.fen(), sq);
    }
    selected = sq;
    targets = sq ? chess.moves({ square: sq, verbose: true }) : [];
    drawMarks();
  }
  /* ---------- Sonido ---------- */
  let actx = null;
  const sbuf = {}, lastPick = {};
  // decodeAudioData con callbacks: Safari viejo (iOS < 14.5) no devuelve una promesa
  const decode = ab => new Promise((res, rej) => { const p = actx.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); });
  let unlocked = false;
  // iPhone/iPad: Web Audio queda mudo con el interruptor de silencio (y a veces en la app instalada) porque iOS lo trata
  // como sonido «ambiente». Un <audio> HTML en bucle con silencio pasa la sesión de audio a «reproducción»,
  // y con eso también suena el Web Audio del juego. Se pausa al salir de la página.
  const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let iosKeep = null;
  // Safari 16.4+ tiene la Audio Session API: con type 'playback' el Web Audio suena con el interruptor de silencio
  // sin necesidad del <audio> en bucle, que iOS publica como «música» en la pantalla bloqueada. El truco viejo queda
  // solo para iOS anteriores (o forzado con ?keep, para comparar).
  const HAS_SESSION = !!navigator.audioSession && !/[?&]keep\b/.test(location.search);
  function setSession(t) { try { if (navigator.audioSession && navigator.audioSession.type !== t) navigator.audioSession.type = t; } catch (_) {} }
  const audioDiag = { keepCuts: 0, states: [], tries: 0, lastErr: '', recreated: 0 };
  function iosAudioSession() {
    if (!IOS || HAS_SESSION || !$('sound').checked) return;
    if (!iosKeep) {
      iosKeep = document.createElement('audio');
      iosKeep.src = 'data:audio/wav;base64,UklGRsQPAABXQVZFZm10IBAAAAABAAEAoA8AAKAPAAABAAgAZGF0YaAPAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA';
      iosKeep.loop = true; iosKeep.preload = 'auto';
      iosKeep.setAttribute('playsinline', ''); iosKeep.setAttribute('x-webkit-airplay', 'deny'); iosKeep.disableRemotePlayback = true;
      // si iOS lo corta con la página a la vista (otra app de audio, etc.), se cuenta para el diagnóstico
      iosKeep.addEventListener('pause', () => { if (!document.hidden && $('sound').checked) audioDiag.keepCuts++; });
      iosKeep.addEventListener('ended', () => { audioDiag.keepCuts++; });
    }
    keepPlay(true);
  }
  // retoma el audio de silencio; si iOS rechaza el play() durante un toque, el elemento se descarta y el
  // próximo toque crea uno nuevo (un <audio> que iOS dejó «trabado» no vuelve a arrancar)
  function keepPlay(gesture) {
    if (!iosKeep || !iosKeep.paused || document.hidden || !$('sound').checked) return;
    const el = iosKeep;
    audioDiag.tries++;
    el.play().then(() => { audioDiag.lastErr = ''; }).catch(e => {
      audioDiag.lastErr = (e && e.name) || 'error';
      if (gesture && iosKeep === el) { try { el.removeAttribute('src'); el.load(); } catch (_) {} iosKeep = null; audioDiag.recreated++; }
    });
  }
  // al salir de la página no alcanza con pausar: iOS deja el reproductor pausado en la pantalla bloqueada hasta que el
  // <audio> se destruye. Se descarta (el próximo toque crea otro), se limpia la sesión de medios y se suelta la de audio.
  function iosAudioOff() {
    if (iosKeep) {
      const el = iosKeep; iosKeep = null;
      try { el.pause(); el.removeAttribute('src'); el.load(); el.remove(); } catch (_) {}
    }
    try {
      if ('mediaSession' in navigator) { navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = 'none'; }
    } catch (_) {}
  }
  function audioAway() {
    iosAudioOff();
    if (IOS) {
      setSession('auto');
      if (actx && actx.state === 'running') actx.suspend().catch(() => {});
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) audioAway();
    else if ($('sound').checked) { setSession('playback'); if (actx && actx.state === 'suspended') actx.resume().catch(() => {}); }
  });
  addEventListener('pagehide', audioAway);
  // Diagnóstico de sonido: agregar ?diag a la dirección muestra el estado del audio en una esquina
  if (/[?&]diag\b/.test(location.search)) {
    const box = document.createElement('pre');
    box.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:99;margin:0;padding:6px 8px;font:11px/1.35 monospace;background:rgba(0,0,0,.8);color:#7f7;border-radius:4px;pointer-events:none;white-space:pre-wrap;max-width:94vw';
    document.body.appendChild(box);
    setInterval(() => {
      box.textContent = 'iOS: ' + IOS + ' · app instalada: ' + (matchMedia('(display-mode: standalone)').matches || !!navigator.standalone)
        + '\naudioSession: ' + (navigator.audioSession ? navigator.audioSession.type : 'no existe')
        + ' · método: ' + (!IOS ? '—' : HAS_SESSION ? 'audioSession' : 'audio de silencio')
        + '\nAudioContext: ' + (actx ? actx.state : 'sin crear (tocá la pantalla)') + ' · unlocked: ' + unlocked
        + '\nsonidos cargados: ' + Object.keys(sbuf).length + '/' + Object.keys(SOUNDS).length
        + '\naudio silencio: ' + (iosKeep ? (iosKeep.paused ? 'pausado' : 'sonando') + (iosKeep.error ? ' error ' + iosKeep.error.code : '') : '—')
        + ' · casilla Sonido: ' + $('sound').checked
        + '\nSW: ' + (navigator.serviceWorker && navigator.serviceWorker.controller ? 'activo' : 'no') + ' · ' + $('ver').textContent
        + '\nreducir movimiento: ' + matchMedia('(prefers-reduced-motion: reduce)').matches
        + '\ncortes del silencio: ' + audioDiag.keepCuts + ' · intentos: ' + audioDiag.tries + ' · recreado: ' + audioDiag.recreated
        + (audioDiag.lastErr ? ' · último error: ' + audioDiag.lastErr : '')
        + '\nestados del audio: ' + audioDiag.states.join(' → ');
    }, 500);
  }
  function audioInit() {
    // iPhone: que el juego suene aunque el interruptor de silencio esté activado (Safari 16.4+)
    if ($('sound').checked) setSession('playback');
    iosAudioSession();
    if (!actx) {
      try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) { return; }
      actx.onstatechange = () => {
        audioDiag.states.push(actx.state); if (audioDiag.states.length > 6) audioDiag.states.shift();
        if (actx.state !== 'running' && actx.state !== 'closed' && !document.hidden) { unlocked = false; actx.resume().catch(() => {}); }
      };
      Object.entries(SOUNDS).forEach(async ([k, src]) => {
        try {
          const ab = await (await fetch(src)).arrayBuffer();
          sbuf[k] = await decode(ab);
        } catch (e) { console.warn('No se pudo cargar el sonido', k, e); }
      });
    }
    if (actx.state !== 'running') actx.resume().catch(() => {});
    // iOS solo habilita el audio si se reproduce algo dentro del mismo toque: un instante de silencio
    if (!unlocked) {
      try {
        const s = actx.createBufferSource();
        s.buffer = actx.createBuffer(1, 1, 22050);
        s.connect(actx.destination); s.start(0);
        unlocked = actx.state === 'running';
        if (!unlocked && actx.resume) actx.resume().then(() => { unlocked = actx.state === 'running'; }).catch(() => {});
      } catch (_) {}
    }
  }
  // El navegador solo permite sonido después de un gesto del jugador. En iPhone el gesto válido es
  // el final del toque (touchend/click), no el comienzo, por eso se escuchan todos.
  ['pointerdown', 'touchend', 'pointerup', 'click', 'keydown'].forEach(ev => window.addEventListener(ev, audioInit, { capture: true, passive: true }));
  // al volver a la pestaña (o tras una llamada en iPhone) el audio queda pausado: se reanuda con el próximo toque
  document.addEventListener('visibilitychange', () => { if (!document.hidden && actx && actx.state !== 'running') { unlocked = false; } });
  try { if (localStorage.getItem('chaskiboom-lab:1:audio') === 'false') $('sound').checked = false; } catch (_) {}
  $('sound').addEventListener('change', e => {
    try { localStorage.setItem('chaskiboom-lab:1:audio', JSON.stringify(e.target.checked)); } catch (_) {}
    if (!e.target.checked) { iosAudioOff(); if (IOS) setSession('auto'); }
  });

  // sfx('sword', 3) elige una de sword1..sword3 al azar, sin repetir la última
  function sfx(base, n, opt = {}) {
    if (!actx || !$('sound').checked) return;
    if (actx.state !== 'running') { actx.resume().catch(() => {}); }
    keepPlay(false);
    let key = base;
    if (n) {
      let i;
      do { i = 1 + Math.floor(Math.random() * n); } while (n > 1 && i === lastPick[base]);
      lastPick[base] = i; key = base + i;
    }
    const b = sbuf[key];
    if (!b) return;
    const s = actx.createBufferSource(), g = actx.createGain();
    s.buffer = b;
    s.playbackRate.value = opt.rate || (opt.exact ? 1 : 0.95 + Math.random() * 0.1);
    g.gain.value = opt.vol == null ? 1 : opt.vol;
    s.connect(g).connect(actx.destination);
    s.start(actx.currentTime + (opt.delay || 0));
  }
  // aviso de poco tiempo en el reloj (60 s): sonido short_in_time y vibración
  function lowTimeSfx() {
    try { if (navigator.vibrate) navigator.vibrate([120, 80, 120]); } catch (_) {}
    sfx('short_in_time', 0, { exact: true });
  }
  // el enroque tiene su propio sonido; el resto, según el color que movió
  // sonido al apoyar la pieza: «come» si capturó; el enroque suena al empezar (castleSfx), no al apoyar
  const isCastle = mv => mv && /[kq]/.test(mv.flags);
  const castleSfx = mv => { if (isCastle(mv)) sfx('castle', 0, { exact: true }); };
  const moveSfx = (color, mv) => isCastle(mv) ? null : mv && mv.captured ? sfx('come', 0, { exact: true }) : sfx(color === 'w' ? 'move_w' : 'move_b', 0, { exact: true });
  async function play_move(from, to, opt = {}) {
    // con reloj: si se te acabó el tiempo ya no podés jugar (se reclama la derrota)
    if (!opt.remote && isTimed() && timeoutResult(online.g)) { claimTimeout(online.id, online.g); caption('Se te acabó el tiempo'); select(null); return; }
    clockFlush();   // el tiempo hasta acá es del que mueve
    if (ended && !opt.remote) return;
    if (tutoring() && !cpuTurn() && !opt.remote) return checkProposal(from, to, opt);
    return move2d(from, to, opt);
  }
  function afterMove() {
    if (online) { pumpQueue(); if (!busy && !queue.length) tryPremove(); return; }
    if (cpuTurn() && !isOver()) { cpuPlay(450); return; }
    tryPremove();
  }
  function pickCpu() {
    const V = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
    let best = null, bestS = -Infinity;
    for (const m of chess.moves({ verbose: true })) {
      let s = (m.captured ? V[m.captured] * 10 : 0) + (m.promotion ? 80 : 0);
      chess.move({ from: m.from, to: m.to, promotion: 'q' });
      if (chess.in_checkmate()) s += 10000;
      else {
        if (chess.in_check()) s += 3;
        let worst = 0;
        for (const o of chess.moves({ verbose: true })) if (o.captured) worst = Math.max(worst, V[o.captured] * 10);
        s -= worst * 0.9;
      }
      chess.undo();
      s += Math.random() * 2;
      if (s > bestS) { bestS = s; best = m; }
    }
    return best;
  }

  /* ---------- Motor de la CPU ----------
     Con Stockfish (versión publicada): 6 niveles combinando Skill Level y profundidad.
     Sin Stockfish (vista previa o si no carga): búsqueda propia minimax con poda alfa-beta.
     Stockfish aun en Skill Level 0 juega como un aficionado de club (no regala piezas), así que los dos niveles
     de abajo mezclan jugadas al azar (rnd = probabilidad de jugar cualquier jugada legal):
       Muy fácil: mitad al azar, mitad con el criterio simple de pickCpu (come lo que ve y no deja piezas colgadas a 1 jugada), sin Stockfish.
       Fácil: una de cada cinco al azar, el resto Stockfish nivel 0 a profundidad 1 (desde v1.12).
     v1.40: Medio era Skill 8 a profundidad 6 (≈ 2100 de motor) y nadie le ganaba; se bajó toda la escalera.
     Entre motores lo que más pesa es el azar (una pifia cada tantas jugadas), así que baja de a poco:
     20 % Fácil, 8 % Medio, 4 % Difícil, 0 % Experto. Experto queda apenas arriba del Medio viejo.
     Simulación (40 partidas): Fácil-Medio 3-34, Medio-Difícil 5-33, Difícil-Medio viejo 0-37, Medio viejo-Experto 4-29.
     v1.67: Maestro arriba de todo: Skill 20 con 1 s por jugada (lo que era Experto hasta v1.40), para un rival de verdad. */
  const ENGINE_URL = './engine/stockfish.js';
  const LEVELS = [
    { name: 'Muy fácil', own: true, rnd: 0.5, fb: 0 },
    { name: 'Fácil', skill: 0, depth: 1, rnd: 0.2, fb: 1 },
    { name: 'Medio', skill: 2, depth: 4, rnd: 0.08, fb: 2 },
    { name: 'Difícil', skill: 4, depth: 5, rnd: 0.04, fb: 3 },
    { name: 'Experto', skill: 8, depth: 8, fb: 3 },
    { name: 'Maestro', skill: 20, time: 1000, fb: 3 }   // Stockfish a pleno, 1 s por jugada (el Experto de antes de v1.40)
  ];
  let cpuLevel = 1, gameSerial = 0, sf = null, sfReady = null, sfListener = null, sfFailed = !ENGINE_URL;
  try { const l = Number(localStorage.getItem('chaskiboom-lab.level')); if (l >= 0 && l < LEVELS.length) cpuLevel = l; } catch (_) {}

  function sfInit() {
    if (sfReady) return sfReady;
    sfReady = new Promise((res, rej) => {
      let ok = false;
      const fail = e => { if (ok || sfFailed) return; sfFailed = true; rej(e); updatePlayers(); };
      try { sf = new Worker(ENGINE_URL); } catch (e) { fail(e); return; }
      const t = setTimeout(() => fail(new Error('Stockfish no respondió')), 25000);
      // un firewall que bloquea el .wasm deja a Stockfish colgado hasta los 25 s (o devuelve su página de bloqueo):
      // se pregunta aparte por el .wasm para darse cuenta enseguida
      fetch(ENGINE_URL.replace(/\.js$/, '.wasm'), { method: 'HEAD', cache: 'no-store' }).then(r => {
        if (!r.ok || !/wasm|octet/.test(r.headers.get('content-type') || '')) { clearTimeout(t); fail(new Error('El .wasm de Stockfish no llega (' + r.status + ' ' + r.headers.get('content-type') + ')')); }
      }, e => { if (navigator.onLine) { clearTimeout(t); fail(e); } });   // sin conexión puede estar en la caché: se espera
      sf.onmessage = e => {
        const line = String(e.data);
        if (line === 'uciok') sf.postMessage('isready');
        else if (line === 'readyok') { clearTimeout(t); ok = true; res(); }
        if (sfListener) sfListener(line);
      };
      sf.onerror = e => { clearTimeout(t); fail(e); };
      sf.postMessage('uci');
    });
    return sfReady;
  }
  function sfBest(fen, lvl) {
    return new Promise(res => {
      sfListener = line => {
        if (!line.startsWith('bestmove')) return;
        sfListener = null;
        const m = line.split(' ')[1];
        res(m && m !== '(none)' ? m : null);
      };
      sf.postMessage('setoption name Skill Level value ' + lvl.skill);
      sf.postMessage('position fen ' + fen);
      sf.postMessage(lvl.depth ? 'go depth ' + lvl.depth : 'go movetime ' + lvl.time);
    });
  }

  /* El motor propio corre en un Web Worker (armado con el código de estas funciones y de chess.js) para no congelar
     la pantalla: a profundidad 3 tarda varios segundos. Hace falta cuando Stockfish no carga (p. ej. un firewall que
     bloquea el .wasm). Si no se puede crear el worker, calcula acá mismo como antes. */
  let fbWorker = null, fbSeq = 0;
  const fbPending = new Map();
  function fbWorkerGet() {
    if (fbWorker !== null) return fbWorker;
    try {
      fbWorker = new Worker(new URL('./worker.js', import.meta.url), { type:'module' });
      fbWorker.onmessage = e => { const r = fbPending.get(e.data.id); if (r) { fbPending.delete(e.data.id); r(e.data.m); } };
      fbWorker.onerror = e => { console.warn('Worker del motor propio falló', e); fbWorker = false; fbPending.forEach(r => r(undefined)); fbPending.clear(); };
    } catch (e) { console.warn('Sin worker para el motor propio', e); fbWorker = false; }
    return fbWorker;
  }
  async function fallbackMove(depth) {
    if (depth === 0) return pickCpu();
    const w = fbWorkerGet();
    if (w) {
      const m = await new Promise(res => { const id = ++fbSeq; fbPending.set(id, res); w.postMessage({ id, fen: chess.fen(), depth }); });
      if (m !== undefined) return m;
    }
    await new Promise(r => setTimeout(r, 30));   // deja que se pinte la pantalla antes de calcular
    return bestAt(new Chess(chess.fen()), depth);
  }

  async function chooseCpuMove() {
    const lvl = LEVELS[cpuLevel];
    if (lvl.rnd && Math.random() < lvl.rnd) {
      await new Promise(r => setTimeout(r, 250));   // que no conteste instantáneamente
      const ms = chess.moves({ verbose: true });
      if (ms.length) { const m = ms[Math.floor(Math.random() * ms.length)]; return { from: m.from, to: m.to, promo: m.promotion }; }
    }
    if (!sfFailed && !lvl.own) {
      try {
        if (!sf) caption('Preparando a la CPU…');
        await sfInit();
        const uci = await sfBest(chess.fen(), lvl);
        if (uci) return { from: uci.slice(0, 2), to: uci.slice(2, 4), promo: uci[4] };
      } catch (e) {
        console.warn('Stockfish no disponible; se usa el motor propio', e);
        caption('No se pudo cargar Stockfish (¿un firewall?): la CPU juega con el motor simple');
      }
    }
    return fallbackMove(lvl.fb);
  }

  // busy bloquea el tablero mientras la CPU piensa; cpuThinking hace que en ese rato su reloj sí corra
  let cpuThinking = false;
  async function cpuPlay(delay) {
    clockFlush();
    busy = true; cpuThinking = true;
    const serial = gameSerial;
    await new Promise(r => setTimeout(r, delay));
    let mv = null;
    try { mv = await chooseCpuMove(); } catch (e) { console.error(e); }
    clockFlush();   // todo lo que pensó, aunque el tic no haya caído adentro
    busy = false; cpuThinking = false;
    if (serial !== gameSerial || online || !vsCpu || isOver() || !cpuTurn() || !mv) return;
    play_move(mv.from, mv.to, { promo: mv.promo });
  }

  const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  // con una partida en curso no se puede cambiar de modo ni empezar otra: primero hay que terminarla o abandonarla
  const inGame = () => started && !isOver();
  // una partida online queda guardada en Firebase («Mis partidas»): se puede salir de ella sin abandonarla
  const lockedGame = () => inGame() && !online;
  function lockGameButtons() {
    const lock = lockedGame();
    $('homeHint').hidden = !lock;
    ['mcpu', 'mon', 'newg', 'homeBtn'].forEach(id => {
      $(id).disabled = lock;
      $(id).title = lock ? 'Partida en curso: terminala o abandonala para empezar otra' : '';
    });
  }
  function updateStatus(moving) {
    syncTutorMenu();
    $('mentorBtn').hidden = !!online && !ended;
    $('mentorBtn').disabled = busy && !cpuGame();
    lockGameButtons();
    setDrawBtn();
    document.body.classList.toggle('corr', isCorr());
    const st = $('status');
    const turn = chess.turn(), side = sidePl(turn), other = sidePl(turn === 'w' ? 'b' : 'w');
    st.className = turn === 'w' ? '' : 'b';
    st.classList.toggle('alert', chess.in_check());
    if (ended && ended.reason === 'resign') st.textContent = 'Abandonan ' + art(opp(ended.result)) + '. Ganan ' + art(ended.result);
    else if (ended && ended.reason === 'agreed') st.textContent = 'Tablas de común acuerdo';
    else if (ended && ended.reason === 'timeout') st.textContent = (isTimed() ? 'Se acabó el tiempo de ' : 'Se venció el plazo de ') + art(opp(ended.result)) + '. Ganan ' + art(ended.result);
    else if (ended && ended.reason === 'timeoutDraw') st.textContent = isTimed() ? 'Tablas: se acabó el tiempo sin material para ganar' : 'Tablas: plazo vencido sin material para ganar';
    else if (ended && ended.reason === 'aborted') st.textContent = 'Partida anulada';
    else if (ended && ended.reason === 'left') st.textContent = 'Se fueron ' + art(opp(ended.result)) + '. Ganan ' + art(ended.result);
    else if (chess.in_checkmate()) st.textContent = 'Jaque mate. Ganan las ' + other;
    else if (chess.in_stalemate()) st.textContent = 'Tablas por ahogado';
    else if (chess.in_threefold_repetition()) st.textContent = 'Tablas por repetición';
    else if (chess.insufficient_material()) st.textContent = 'Tablas: material insuficiente';
    else if (chess.in_draw()) st.textContent = 'Tablas';
    else if (chess.in_check()) st.textContent = 'Jaque a las ' + side;
    else st.textContent = 'Juegan las ' + side;
    if (!moving && !isOver() && online && turn !== localColor) caption('Esperando la jugada de ' + (online.oppName || 'tu rival'));
    else if (!moving && !isOver()) caption(vsCpu && turn !== localColor ? 'La CPU está pensando' : 'Tocá una pieza ' + sideAdj(turn, 'f') + ' para moverla');
    updatePlayers();
  }

  /* Barras de jugador al estilo chess.com: piezas capturadas (silueta clásica) y ventaja de material.
     El jugador local va abajo; el rival, arriba. */
  let localColor = 'w';   // se sortea en cada partida; en el modo online lo asignará el servidor
  // Girar tablero (v1.68, solo 2D): con flipped el rival queda abajo. Cada partida arranca sin girar.
  let flipped = false;
  const botColor = () => flipped ? opp(localColor) : localColor;   // el color que se ve abajo
  const cpuTurn = () => vsCpu && chess.turn() !== localColor;
  const tutor = new LiveTutor(botColor);
  const cpuGame = () => started && vsCpu && !online && !isOver();
  const tutoring = () => cpuGame() && tutor.enabled.checked;
  const learning = () => tutoring() && tutor.mode === 'Aprender';
  let review = null, preview = null;
  const modeButtons = $('mentorModes').querySelectorAll('button');
  for (const button of modeButtons) button.onclick = () => tutor.setMode(button.textContent);

  // Antes de confirmar, el tablero muestra una copia. La posición real y
  // el incremento de reloj sólo cambian cuando se llama a move2d.
  async function checkProposal(from, to, opt) {
    if (review) return;
    const fen = chess.fen();
    stopLesson();
    selected = null; targets = [];
    const request = review = new AbortController();
    explaining = true;
    hideArrows();
    caption('Pausa del tutor');
    $('moveReview').hidden = false;
    $('reviewTabs').replaceChildren();
    $('reviewText').textContent = 'Revisando tu jugada…';
    $('commitMove').hidden = true;
    $('rethink').onclick = () => { stopLesson(); updateStatus(); };
    const play = () => {
      if (request.signal.aborted || fen !== chess.fen()) return;
      stopLesson();
      move2d(from, to, opt);
    };
    $('commitMove').onclick = play;
    render2D();
    try {
      const lines = await reviewMove(fen, from, to, tutor.mode, request.signal);
      if (request.signal.aborted) return;
      if (!lines.length) return play();
      const show = line => {
        if (request.signal.aborted) return;
        preview = new Chess(line.fen);
        render2D();
        tutor.showPreview(line.arrows);
        $('reviewText').textContent = line.text;
        $('reviewText').scrollTop = 0;
        for (const tab of $('reviewTabs').children)
          tab.setAttribute('aria-pressed', String(tab.textContent === line.label));
      };
      for (const line of lines) {
        const tab = document.createElement('button');
        tab.textContent = line.label;
        tab.onclick = () => show(line);
        $('reviewTabs').append(tab);
      }
      $('commitMove').hidden = false;
      show(lines[0]);
    } catch {
      if (request.signal.aborted) return;
      $('reviewText').textContent = 'No pude analizar esta jugada. Podés jugarla igual o volver al tablero.';
      $('commitMove').hidden = false;
    }
  }
  window.addEventListener('keydown', e => {
    if (review && e.key === 'Escape') $('rethink').click();
  });
  // El análisis y los comentarios pausan los relojes. Explorar
  // destinos cuenta como tiempo de reflexión del jugador.
  let explaining = false;
  function stopLesson() {
    if (review) {
      review.abort();
      review = preview = null;
      $('moveReview').hidden = true;
      $('reviewTabs').replaceChildren();
      $('commitMove').onclick = $('rethink').onclick = null;
      render2D();
    }
    if (explaining) clockLast = performance.now();
    explaining = false;
    tutor.clear();
  }
  function resumeCpu() {
    if (cpuGame() && cpuTurn() && !busy && !viewPos && !explaining && modal.hidden) {
      updateStatus();
      cpuPlay(450);
    }
  }
  function describeMove(before, move) {
    hideArrows();
    explaining = true;
    caption('Pausa del tutor');
    tutor.explain(before, move, localColor, () => {
      stopLesson();
      updateStatus();
      resumeCpu();
    });
  }
  function guidePosition(pause = false) {
    if (!learning() || busy || pendingMove || review) return;
    hideArrows();
    if (selected && !viewPos) return tutor.suggest(chess.fen(), selected);
    const history = shownPos().history({verbose:true});
    if (!history.length) return tutor.intro();
    const prev = new Chess();
    for (const m of history.slice(0,-1)) prev.move(m);
    if (pause) describeMove(prev.fen(), history.at(-1));
    else tutor.explain(prev.fen(), history.at(-1), localColor);
  }
  function syncTutorMenu() {
    const cpu = cpuGame();
    $('liveTutorLabel').hidden = !cpu;
    $('mentorModes').hidden = !cpu;
    for (const button of modeButtons)
      button.setAttribute('aria-pressed', String(button.textContent === tutor.mode));
    $('liveVoiceLabel').hidden = !learning();
    $('activeMode').textContent = tutor.mode;
    $('liveSlot').classList.toggle('practice', tutor.mode === 'Practicar');
    $('liveIdle').textContent = learning() ? 'Tocá una pieza para explorar una jugada.' : 'Practicá a tu ritmo. Te aviso si una jugada puede costarte mucho.';
    if (cpu) $('mentorBtn').setAttribute('aria-pressed',String(tutoring()));
    else $('mentorBtn').removeAttribute('aria-pressed');
    document.body.classList.toggle('tutoring',tutoring());
  }
  tutor.enabled.onchange = () => {
    stopLesson();
    syncTutorMenu();
    layout();
    if (!busy && !pendingMove) {
      render2D();
      if (!viewPos) updateStatus();
    }
    if (learning()) {
      tutor.activateAudio();
      if (!cpuTurn() || viewPos) guidePosition();
    }
    resumeCpu();
  };

  // contra la CPU o online, el jugador local solo mueve su color
  const notMyTurn = () => (vsCpu || !!online) && chess.turn() !== localColor;
  /* --- Fotos de la cuenta de Google (v1.56) ---
     La propia sale del perfil (user.photoURL); la del rival, de la partida (host/photo, guest/photo), que cada uno guarda al
     crear o aceptar el desafío, porque desde el navegador no se puede leer el perfil de otra cuenta. Solo se aceptan fotos de
     googleusercontent.com (también lo validan las reglas). Sin foto: la inicial del apodo. */
  const okPhoto = u => typeof u === 'string' && /^https:\/\/lh\d\.googleusercontent\.com\//.test(u) && u.length < 500;
  const sizedPhoto = u => u.replace(/=s\d+(-c)?$/, '') + '=s96-c';
  /* Quien vinculó su cuenta anónima con Google (linkWithPopup) queda sin nombre ni foto arriba: Firebase los deja solo en
     providerData. Se leen de ahí y, la primera vez, se copian al perfil (googleProfile). */
  const gData = u => u && (u.providerData || []).find(p => p && p.providerId === 'google.com') || {};
  const gName = u => u ? u.displayName || gData(u).displayName || '' : '';
  function myPhoto() {
    try {
      if (typeof firebase === 'undefined' || !firebase.apps.length) return null;
      const u = fbApp.auth().currentUser;
      const url = u && !u.isAnonymous && (u.photoURL || gData(u).photoURL);
      return okPhoto(url) ? sizedPhoto(url) : null;
    } catch (_) { return null; }
  }
  function googleProfile() {
    try {
      const u = fbApp.auth().currentUser, d = gData(u);
      if (u && !u.isAnonymous && ((!u.displayName && d.displayName) || (!u.photoURL && d.photoURL)))
        u.updateProfile({ displayName: u.displayName || d.displayName || null, photoURL: u.photoURL || d.photoURL || null }).catch(() => {});
    } catch (_) {}
  }
  // pone en el span .av la foto (o la inicial); show = false lo oculta
  function setAvatar(el, photo, name, show = true) {
    if (!el) return;
    const key = show ? (okPhoto(photo) ? photo : '#' + (name || '?')) : '';
    if (el.dataset.k === key) return;
    el.dataset.k = key; el.hidden = !show; el.textContent = '';
    if (!show) return;
    if (okPhoto(photo)) {
      const im = document.createElement('img');
      im.alt = ''; im.referrerPolicy = 'no-referrer'; im.decoding = 'async'; im.src = photo;
      im.onerror = () => { el.textContent = (name || '?').trim().charAt(0).toUpperCase(); };   // si Google no la da, la inicial
      el.appendChild(im);
    } else el.textContent = (name || '?').trim().charAt(0).toUpperCase() || '?';
  }
  const oppPhotoOf = g => !g || !g.host ? null : g.host.uid === me ? g.guest && g.guest.photo : g.host.photo;
  function updatePlayers() {
    const full = { p: 8, n: 2, b: 2, r: 2, q: 1 };
    const count = { w: {}, b: {} }, mat = { w: 0, b: 0 };
    shownPos().board().flat().forEach(p => { if (p) { count[p.color][p.type] = (count[p.color][p.type] || 0) + 1; mat[p.color] += VAL[p.type]; } });
    const fill = (el, c) => {
      const o = opp(c);   // lo que capturó este jugador son piezas del rival
      let html = '';
      ['p', 'n', 'b', 'r', 'q'].forEach(t => {
        const n = Math.max(0, full[t] - (count[o][t] || 0));
        if (n) html += '<span class="grp">' + ('<img src="' + pieceImg(o, t) + '" alt="">').repeat(n) + '</span>';
      });
      const tk = el.querySelector('.taken');
      if (tk.dataset.html !== html) { tk.dataset.html = html; tk.innerHTML = html; }   // reescribirlo siempre hacía parpadear en iPhone
      const adv = mat[c] - mat[o];
      el.querySelector('.adv').textContent = adv > 0 ? '+' + adv : '';
      el.querySelector('.chip').style.background = (c === 'w' ? '#fbf7ee' : '#1e1a16');
      const who = online ? (c === localColor ? (online.myName || 'Vos') : (online.oppName || 'Rival')) : vsCpu ? (c === localColor ? 'Vos' : 'CPU ' + LEVELS[cpuLevel].name.toLowerCase() + (sfFailed && !LEVELS[cpuLevel].own ? ' (simple)' : '')) : (c === localColor ? 'Vos' : 'Rival');
      el.querySelector('.pname').textContent = who + ' · ' + sidePl(c);
      // foto: online, la de los dos (o la inicial); contra la CPU, solo la tuya si entraste con Google
      const mine = c === localColor, av = el.querySelector('.av');
      if (online) setAvatar(av, mine ? myPhoto() : oppPhotoOf(online.g), who);
      else if (vsCpu && mine && myPhoto()) setAvatar(av, myPhoto(), who);
      else setAvatar(av, null, '', false);
      el.querySelector('.pname').title = vsCpu && !online && c !== localColor && sfFailed && !LEVELS[cpuLevel].own ? 'Stockfish no cargó: la CPU usa el motor simple, más flojo' : '';
      el.querySelector('.acc').textContent = analysis && analysis.done ? analysis.acc[c] + ' %' : '';
      el.classList.toggle('turn', chess.turn() === c && !isOver());
    };
    fill($('pBot'), botColor());
    fill($('pTop'), opp(botColor()));
  }

  // Ubica las barras de jugador (y el tablero 2D) entre el encabezado y la consola
  // Pantallas anchas (PC): encabezado y consola en una columna a la izquierda; el tablero usa todo el resto
  const SIDE = 330;
  const wideMQ = window.matchMedia('(min-width: 1000px) and (orientation: landscape)');
  function layout() {
    const wide = wideMQ.matches;
    document.body.classList.toggle('wide', wide);
    const x0 = wide ? SIDE : 0, W = window.innerWidth - x0;
    const pTop = $('pTop'), pBot = $('pBot'), BH = 36, GAP = 6;
    // celular: el logo crece con el espacio que sobra entre el encabezado y la consola, sin achicar el tablero
    // (hasta el 80 % del ancho de la pantalla)
    const logo = $('logo');
    logo.style.height = '';
    if (!wide) {
      const base = logo.getBoundingClientRect().height;
      const t0 = document.querySelector('.top').getBoundingClientRect().bottom + 6;
      const b0 = document.querySelector('.bar').getBoundingClientRect().top - 6;
      const spare = (b0 - t0 - 2 * (BH + GAP)) - Math.min(W - 32, 960);
      if (spare > 8) logo.style.height = Math.round(Math.min(base + spare * 0.85, W * 0.8 * 414 / 480)) + 'px';
    }
    const topY = wide ? 12 : document.querySelector('.top').getBoundingClientRect().bottom + 6;
    if (wide) {
      // planilla: del estado a la consola
      const mt = document.querySelector('.top').getBoundingClientRect().bottom + 8, mb = document.querySelector('.bar').getBoundingClientRect().top - 10;
      Object.assign($('moves').style, { top: mt + 'px', maxHeight: Math.max(0, mb - mt) + 'px', visibility: mb - mt < 90 ? 'hidden' : '' });
      movesKey = ''; renderMoves(viewPos ? viewPly : chess.history().length);
    }
    const botY = wide ? window.innerHeight - 12 : document.querySelector('.bar').getBoundingClientRect().top - 6;
    {
      const avail = botY - topY - 2 * (BH + GAP);
      const size = Math.max(160, Math.min(W - 32, avail, wide ? 1100 : 960));
      const left = x0 + (W - size) / 2, top = topY + BH + GAP + Math.max(0, (avail - size) / 2);
      Object.assign(board2d.style, { left: left + 'px', top: top + 'px', width: size + 'px', height: size + 'px' });
      board2d.style.setProperty('--sq', ((size - 12) / 8) + 'px');
      [[pTop, top - BH - GAP], [pBot, top + size + GAP]].forEach(([el, y]) => Object.assign(el.style, { left: left + 'px', top: y + 'px', width: size + 'px', maxWidth: 'none' }));
      Object.assign($('evalBar').style, { left: Math.max(2, left - 15) + 'px', top: top + 'px', height: size + 'px' });
      // girar tablero: al costado derecho, a la altura del borde de arriba; si no entra (celular), al final de la fila de la barra de arriba
      const FB = 28, fb = $('flipBtn');
      if (x0 + W - (left + size) >= FB + 10) Object.assign(fb.style, { left: (left + size + 6) + 'px', top: top + 'px' });
      else { pTop.style.width = (size - FB - 6) + 'px'; Object.assign(fb.style, { left: (left + size - FB) + 'px', top: (top - BH - GAP + (BH - FB) / 2) + 'px' }); }
    }
  }

  window.addEventListener('resize', layout);
  wideMQ.addEventListener && wideMQ.addEventListener('change', layout);


  function setMode(cpu) {
    vsCpu = cpu;
    $('mcpu').setAttribute('aria-pressed', String(cpu));
    $('mon').setAttribute('aria-pressed', String(!cpu));
    updateStatus();
  }
  $('mcpu').addEventListener('click', () => {
    if (busy || lockedGame() || (!online && vsCpu)) return;
    if (online) {
      // se deja la partida online como está (sigue en «Mis partidas») y se arma una contra la CPU
      leaveOnline();
      started = false; ended = null;
      setMode(true);
      drawColors(chooseMode);
      return;
    }
    setMode(true);
    $('newg').click();
  });
  $('mon').addEventListener('click', () => { if (!lockedGame()) openLobby(); });
  /* «Volver al inicio» (v1.61) reemplaza a Contra la CPU / Online / Nueva partida en el Menú. Con una partida local en curso
     queda bloqueado (hay que terminarla o abandonarla); de una online se sale sin abandonarla (queda en «Partidas»). */
  $('homeBtn').addEventListener('click', () => {
    if (busy || lockedGame()) return;
    if (online) { leaveOnline(); started = false; ended = null; }
    chooseMode();
  });
  $('newg').addEventListener('click', () => {
    if (busy || lockedGame()) return;
    if (online) { openLobby(); return; }
    // con una partida en curso (o terminada), Cancelar vuelve a ella tal como estaba
    drawColors(started ? null : chooseMode);
  });

  // Pantalla inicial: elegir cómo jugar
  // aviso fijo de la pantalla inicial: lo actualiza updatePending() a medida que llegan las partidas vigiladas
  const pendEl = document.createElement('button');
  pendEl.type = 'button'; pendEl.id = 'pend'; pendEl.hidden = true;
  pendEl.innerHTML = '<span class="t"></span><span class="go">Ver ›</span>';
  pendEl.addEventListener('click', () => { closeModal(); openLobby(); });
  /* Pantalla inicial (v1.61): aviso de partidas pendientes y tres tarjetas: Contra la CPU, Online (con el número de novedades)
     y Dos jugadores en el mismo dispositivo */
  const homeEl = document.createElement('div');
  homeEl.className = 'home';
  homeEl.innerHTML = '<fieldset class="hPlay"><legend>Jugar</legend><div class="in">'   // v1.73: las formas de jugar en un recuadro
    + '<button type="button" class="hCard main" data-go="cpu"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M15 2v2M15 20v2M2 15h2M2 9h2M20 15h2M20 9h2M9 2v2M9 20v2"/></svg>'
    + '<span class="tx"><b>Contra la CPU</b><span>6 niveles · elegís tu color</span></span></button>'
    + '<button type="button" class="hCard" data-go="online"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>'
    + '<span class="tx"><b>Online</b><span>Con tus amigos o por link</span></span><span class="nBadge" id="homeOnBadge" hidden></span></button>'
    + '<button type="button" class="hCard login" data-go="login" hidden><span class="gIco"></span><span class="tx"><b>Online</b><span>Iniciá sesión con Google</span></span></button>'
    + '<button type="button" class="hCard" data-go="tutor"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5Q16 3 12 6v14"/></svg><span class="tx"><b>Entrenar con el tutor</b><span>Aprender, practicar y jugar</span></span></button>'
    + '<button type="button" class="hCard minor" data-go="two"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/></svg>'
    + '<span class="tx"><b>Dos jugadores</b><span>En este mismo dispositivo</span></span></button>'
    + '</div></fieldset><a class="academy-link" href="./?academia#cursos">Academia y progreso</a>';
  /* v1.73: la cuenta en la pantalla inicial. Sin sesión de Google: «Iniciar sesión» en lugar de Online. Con sesión: foto, apodo y
     @usuario arriba de las tarjetas (tocarlo abre «Tu cuenta») y «Cerrar sesión» (dos toques). */
  const hAcct = document.createElement('div');
  hAcct.className = 'hAcct'; hAcct.hidden = true;
  hAcct.innerHTML = '<button type="button" class="me"><span class="av"></span><span class="who"><b></b><span></span></span><span class="nBadge" id="acctBadge" hidden></span><span class="arr" aria-hidden="true">›</span></button><button type="button" class="out">Cerrar sesión</button>';
  homeEl.prepend(hAcct);
  homeEl.prepend(pendEl);
  let authKnown = false, outT = null;
  function homeAcct() {
    const onCard = homeEl.querySelector('[data-go="online"]'), inCard = homeEl.querySelector('[data-go="login"]');
    if (!HAS_FB || !authKnown) { hAcct.hidden = inCard.hidden = true; onCard.hidden = false; return; }   // artifact, o todavía no se sabe
    const u = googleUser();
    onCard.hidden = !u; inCard.hidden = !!u; hAcct.hidden = !u;
    if (!inCard.querySelector('.gLogo')) inCard.querySelector('.gIco').innerHTML = G_LOGO;
    if (!u) return;
    const nick = getNick() || gName(u).split(' ')[0] || 'Tu cuenta';
    hAcct.querySelector('b').textContent = nick;
    const sub = hAcct.querySelector('.who span');
    sub.textContent = fr.user ? '@' + fr.user : fr.user === null ? 'Elegí tu usuario ›' : (u.email || '');
    sub.classList.toggle('need', fr.user === null);   // sin @usuario: en dorado, tocar el renglón abre «Tu cuenta» para elegirlo
    hAcct.querySelector('.me').setAttribute('aria-label', 'Tu perfil, amigos y chats: ' + nick + (fr.user ? ', @' + fr.user : ''));
    setAvatar(hAcct.querySelector('.av'), myPhoto(), nick, true);
  }
  // tocar la cuenta lleva a la sala (tus partidas, amigos y chats); «Tu cuenta» (apodo, usuario, salir) está en su chip de arriba a la derecha
  hAcct.querySelector('.me').addEventListener('click', () => { closeModal(); openProfile(); });
  hAcct.querySelector('.out').addEventListener('click', async () => {
    const b = hAcct.querySelector('.out');
    if (!b.classList.contains('sure')) {
      b.classList.add('sure'); b.textContent = 'Tocá de nuevo para salir';
      clearTimeout(outT); outT = setTimeout(() => { b.classList.remove('sure'); b.textContent = 'Cerrar sesión'; }, 5000);
      return;
    }
    clearTimeout(outT); b.classList.remove('sure'); b.textContent = 'Cerrar sesión';
    await signOutAcct();
    homeAcct();
  });
  function homeLogin() {
    if (IN_APP) { needGoogle().then(ok => { if (ok) homeAcct(); else chooseMode(); }); return; }   // el cartel de «Abrilo en Chrome o Safari»
    // la ventana de Google se abre en el mismo toque (googleSignIn no necesita la base); después se conecta para vigilar partidas y amigos
    googleSignIn().then(lost => {
      homeAcct();
      const next = () => afterLogin();
      if (lost) showModal('Entraste con tu cuenta de Google', 'Esa cuenta ya se usaba en otro dispositivo. ' + (lost === 1 ? 'La partida que tenías' : 'Las ' + lost + ' partidas que tenías') + ' sin cuenta en este dispositivo no se pueden pasar solas a tu cuenta.',
        [{ label: 'Entendido', primary: true, onClick: next }]);
      else next();
    }, e => { authError(e); if (modal.hidden) chooseMode(); });
  }
  /* Después de iniciar sesión desde la pantalla inicial: se conecta y, si todavía no tiene @usuario, se lo pide en el momento
     (antes recién al entrar a Online, y quien iniciaba sesión desde el inicio no se enteraba). «Más tarde» vuelve al inicio. */
  async function afterLogin() {
    try { await fbInit(); fStart(); } catch (e) { console.error(e); chooseMode(); return; }
    for (let i = 0; i < 40 && fr.user === undefined; i++) await new Promise(r => setTimeout(r, 100));   // hasta 4 s a que llegue el perfil
    if (fr.user === null && !fr.asked && googleUser()) { fr.asked = true; await askUser(true); }
    if (!online && !started && !ended && lobby.hidden) chooseMode(); else homeAcct();
  }
  homeEl.querySelectorAll('.hCard').forEach(b => b.addEventListener('click', () => {
    const go = b.dataset.go;
    if (go === 'login') { homeLogin(); return; }   // la pantalla queda abierta mientras está la ventana de Google
    closeModal();
    if (go === 'cpu' || go === 'tutor') setupCpu(go === 'tutor');
    else if (go === 'two') { setMode(false); drawColors(chooseMode); }
    else openLobby();
  }));
  $('mentorBtn').addEventListener('click', () => {
    if (cpuGame()) { tutor.enabled.click(); return; }
    if (busy || pendingMove || (online && !ended)) return;
    const moves = chess.history({verbose:true}).slice(0, viewPos ? viewPly : undefined);
    clockFlush();
    if (!modal.hidden) return;
    showModal('Tu tutor', explain(moves, vsCpu || online ? localColor : moves.at(-1)?.color || 'w'), [
      {label:'Volver al tablero', primary:true},
      ...(ended || !started ? [{label:'Entrenar', onClick:()=>location.assign('./?tutor')}] : [])
    ]);
  });
  function chooseMode() {
    const url = new URL(location.href);
    if (url.searchParams.has('tutor')) {
      url.searchParams.delete('tutor');
      history.replaceState(null, '', url);
    }
    showModal('ChaskiBoom Battle Chess', '', [], { logo: true, node: homeEl });
    homeAcct();
    updatePending();
  }

  /* Sorteo de colores al comenzar cada partida.
     El tablero no se toca hasta que se aprieta Comenzar: con Cancelar queda la partida anterior como estaba
     (onCancel null) o se vuelve a la elección inicial (onCancel = chooseMode). */
  let started = false;
  // contra la CPU se elige el color: blancas, al azar o negras (se recuerda la elección)
  let colorPref = 'r';
  try { const c = localStorage.getItem('chaskiboom-lab.color'); if (c === 'w' || c === 'b' || c === 'r') colorPref = c; } catch (_) {}
  function setupCpu(training) {
    setMode(true);
    drawColors(chooseMode, training);
  }
  function drawColors(onCancel, training = false) {
    let col = colorPref === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : colorPref;
    const prevLevel = cpuLevel;
    // Cartel de inicio: lo toca quien juega con blancas (contra la CPU, siempre el jugador local)
    // contra la CPU el cartel no lleva texto: el color se elige con los caballos
    const message = () => vsCpu ? '' : 'Abajo juegan ' + art(col) + '. Que toquen Comenzar ' + art('w') + '. Los relojes arrancan al comenzar.';
    let node = null;
    if (vsCpu) {
      node = document.createElement('div');
      node.className = 'colPick'; node.setAttribute('role', 'group'); node.setAttribute('aria-label', 'Color');
      const knight = c => '<img src="' + pieceImg(c, 'n') + '" alt="">';
      const Side = c => sidePl(c).replace(/^./, m => m.toUpperCase());
      node.innerHTML = '<span class="lbl">Tu color</span>' +
        '<button data-c="w"><span class="ic">' + knight('w') + '</span>' + Side('w') + '</button>' +
        '<button data-c="r"><span class="ic rnd">' + knight('w') + knight('b') + '</span>Al azar</button>' +
        '<button data-c="b"><span class="ic">' + knight('b') + '</span>' + Side('b') + '</button>';
      const mark = () => node.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.c === colorPref)));
      node.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
        colorPref = b.dataset.c;
        try { localStorage.setItem('chaskiboom-lab.color', colorPref); } catch (_) {}
        col = colorPref === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : colorPref;
        mark(); $('mText').textContent = message();
      }));
      mark();
    }
    const settings = document.createElement('div');
    // La selección queda en el formulario hasta que se confirma la partida.
    if (training) {
      const modes = document.createElement('fieldset');
      modes.className = 'trainingModes';
      modes.innerHTML = `
        <legend>Modo de entrenamiento</legend>
        <label><input type="radio" name="trainingMode" value="Aprender" aria-label="Aprender">
          <strong>Aprender</strong><small>Guía paso a paso</small></label>
        <label><input type="radio" name="trainingMode" value="Practicar" aria-label="Practicar">
          <strong>Practicar</strong><small>Avisos de riesgo</small></label>`;
      for (const input of modes.querySelectorAll('input')) input.checked = input.value === tutor.trainingMode;
      settings.append(modes);
    }
    if (node) settings.append(node);
    const clock = document.createElement('label');
    clock.className = 'lab-time';
    clock.textContent = 'Reloj';
    const options = document.createElement('select');
    options.add(new Option('Sin límite',''));
    for (const key of Object.keys(TCS)) options.add(new Option(modeName(modeData(key)),key));
    try { options.value = localStorage.getItem('chaskiboom-lab.clock') || ''; } catch {}
    clock.append(options);
    settings.append(clock);
    showModal(training ? 'Entrenar con el tutor' : 'Nueva partida', message(), [
      { label: 'Comenzar', primary: true, onClick: () => {
        if (vsCpu) tutor.prepare(settings.querySelector('[name=trainingMode]:checked')?.value);
        resetGame(col);
        try { localStorage.setItem('chaskiboom-lab.clock', options.value); } catch {}
        localTC = options.value ? modeData(options.value).tc : null;
        startGame(); } },
      { label: 'Cancelar', onClick: () => { if (cpuLevel !== prevLevel) setLevel(prevLevel); if (onCancel) onCancel(); } }
    ], { levels: vsCpu, node:settings });
  }
  let localTC = null;
  const warned = new Set();
  function resetGame(col) {
    stopLesson();
    localTC = null;
    warned.clear();
    chess.reset(); selected = null; targets = []; lastMove = null; ended = null; viewPos = null; viewLast = null;
    premove = null; preSel = null; preTargets = [];
    clearAnalysis();
    hideArrows(); updateHist();
    started = false;
    gameSerial++;
    if (ENGINE_URL && !sfFailed) sfInit().then(() => sf.postMessage('ucinewgame')).catch(() => {});
    localColor = col; setFlip(false);
    times.w = times.b = 0;
    build2D(); render2D(); drawMarks(); updateStatus(); layout();
    const mine = sidePl(localColor);
    caption(vsCpu ? (colorPref === 'r' ? 'Sorteo: jugás con ' : 'Jugás con ') + art(localColor) + (localColor === 'b' ? '. Empieza la CPU' : '. Te toca empezar')
                  : 'Sorteo: abajo juegan las ' + mine);
  }
  function startGame() {
    audioInit();
    started = true;
    clockLast = performance.now();
    updateStatus();
    layout();
    if (learning()) tutor.activateAudio();
    if (cpuTurn()) cpuPlay(600);
    else guidePosition();
  }

  /* Reloj acumulado de cada jugador (todavía sin límite de tiempo).
     Corre para el bando que mueve; se detiene durante las animaciones, los carteles y al terminar.
     Mientras la CPU piensa el tablero está bloqueado (busy) pero su reloj corre (cpuThinking).
     clockFlush() asigna el tiempo transcurrido según el estado actual. Además del tic de 200 ms se llama en cada cambio
     de estado (la CPU empieza o termina de pensar, empieza o termina una jugada): si la pantalla se trababa mientras
     pensaba la CPU no había tic adentro y ese tiempo se perdía. */
  const times = { w: 0, b: 0 };
  let clockLast = performance.now();
  const fmt = ms => { const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60, ss = String(s % 60).padStart(2, '0');
                      if (d) return d + 'd ' + h + 'h';   // partidas por correspondencia
                      return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + ss; };
  function clockFlush() {
    const now = performance.now(), dt = now - clockLast; clockLast = now;
    if (!started || explaining || (busy && !cpuThinking) || isOver() || !modal.hidden || !$('loading').hidden) return;
    if (viewPos && vsCpu && !online && cpuTurn() && !busy) return;
    const c = chess.turn();
    times[c] += dt;
    if (!online && localTC && times[c] >= localTC.base) {
      const winner = opp(c);
      times[c] = localTC.base;
      if (onlyKing({fen:chess.fen()}, winner)) endGame('draw','timeoutDraw');
      else endGame(winner,'timeout');
    }
  }
  setInterval(() => {
    clockFlush();
    const g = online && online.g, pm = g && g.perMove;
    if (g && g.tc && !ended) { if (timeoutResult(g)) claimTimeout(online.id, g); checkGone(g); }
    [['pBot', botColor()], ['pTop', opp(botColor())]].forEach(([id, c]) => {
      const el = $(id).querySelector('.clock');
      let t = fmt(times[c]), late = false, title = '';
      if (!online && localTC) {
        const left = localTC.base - times[c];
        t = fmtClock(left);
        title = modeTitle({tc:localTC});
        late = left < LOW_MS && !ended;
        if (late && c === chess.turn() && !warned.has(c) && (!vsCpu || c === localColor)) {
          warned.add(c); lowTimeSfx();
        }
      } else if (g && g.tc) {
        const left = g.result && /^timeout/.test(g.result.reason) && g.turn === c ? 0 : clockLeft(g, c);
        t = fmtClock(left); late = left < LOW_MS && !g.result && !ended; title = modeTitle(g);
        // aviso de poco tiempo: una vez por partida, cuando tu reloj corriendo baja de 60 s
        if (c === localColor && late && g.turn === c && (g.ply || 0) >= 2 && g.tc.base > LOW_MS && !online.lowWarned) { online.lowWarned = true; lowTimeSfx(); }
      } else if (pm) {
        // partida por correspondencia: al que le toca, lo que le queda; al otro, el plazo por jugada
        title = plazoTxt(pm) + ' por jugada';
        if (g.started && !g.result && !ended && g.deadline && g.turn === c) {
          const left = g.deadline - srvNow();
          t = fmtLeft(left); late = left < lateMs(pm); title = 'Tiempo que queda para jugar (' + title + ')';
        } else t = plazoTag(pm);
      }
      if (el.textContent !== t) el.textContent = t;
      el.classList.toggle('late', late);
      el.title = title;
    });
  }, 200);

  /* ---------- Fin de partida: mate, tablas y abandono ---------- */
  const modal = $('modal');
  function setLevel(i) {
    cpuLevel = i;
    try { localStorage.setItem('chaskiboom-lab.level', String(i)); } catch (_) {}
    updatePlayers();
  }
  const RESULT_IMG = { win: "./battle/winner.webp", lose: "./battle/loser.webp", draw: "./battle/draw.webp" };   // retratos de los carteles de fin de partida
  function showModal(title, text, buttons, opt = {}) {
    if (tutoring() && !(explaining && cpuTurn())) stopLesson();
    const old = modal.querySelector('.mLogo'); if (old) old.remove();
    const oldSide = modal.querySelector('.mSide'); if (oldSide) oldSide.remove();
    modal.querySelector('.card').classList.toggle('withImg', !!opt.img);
    if (opt.img) {
      // retrato del ganador, del perdedor o de tablas, a la izquierda del texto
      const img = document.createElement('img');
      img.className = 'mSide'; img.src = RESULT_IMG[opt.img]; img.alt = '';
      modal.querySelector('.card').prepend(img);
    }
    if (opt.logo) {
      const img = document.createElement('img');
      img.className = 'mLogo'; img.src = $('logo').src; img.alt = '';
      modal.querySelector('.card').prepend(img);
    }
    const oldPick = modal.querySelector('.lvlPick'); if (oldPick) oldPick.remove();
    modal.querySelectorAll('.mExtra').forEach(x => x.remove());
    if (opt.node) { opt.node.classList.add('mExtra'); modal.querySelector('.card').insertBefore(opt.node, $('mBtns')); }
    if (opt.levels) {
      // selector de nivel de la CPU, antes de empezar
      const pick = document.createElement('div');
      pick.className = 'lvlPick'; pick.setAttribute('role', 'group'); pick.setAttribute('aria-label', 'Nivel de la CPU');
      pick.innerHTML = '<span class="lbl">Nivel de la CPU</span>';
      LEVELS.forEach((l, i) => {
        const b = document.createElement('button');
        b.textContent = l.name; b.setAttribute('aria-pressed', String(i === cpuLevel));
        b.addEventListener('click', () => {
          setLevel(i);
          pick.querySelectorAll('button').forEach((x, j) => x.setAttribute('aria-pressed', String(j === i)));
        });
        pick.appendChild(b);
      });
      modal.querySelector('.card').insertBefore(pick, $('mBtns'));
    }
    $('mTitle').hidden = !!opt.logo;
    $('mTitle').textContent = title;
    $('mText').textContent = text;
    $('mText').hidden = !text;
    const box = $('mBtns'); box.innerHTML = ''; box.hidden = !buttons.length;
    buttons.forEach(b => {
      const el = document.createElement('button');
      el.textContent = b.label;
      if (b.primary) el.className = 'primary';
      el.addEventListener('click', () => { closeModal(); if (b.onClick) b.onClick(); });
      box.appendChild(el);
    });
    modal.hidden = false;
    const first = box.querySelector('.primary') || box.querySelector('button');
    if (first) first.focus();
    if (opt.img === 'win') requestAnimationFrame(() => confetti(modal.querySelector('.card')));
  }

  /* --- Confeti al ganar: una explosión de 1 s desde el cartel, dibujada en un canvas encima de todo.
     Con «Reducir movimiento» activado (accesibilidad) sale una versión suave: menos papelitos, sin giros,
     que caen despacio desde arriba del cartel en vez de explotar. --- */
  function confetti(from) {
    const soft = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const cv = document.createElement('canvas');
    cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:45';
    document.body.appendChild(cv);
    const dpr = Math.min(devicePixelRatio || 1, 2), W = innerWidth, H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    const ctx = cv.getContext('2d'); ctx.scale(dpr, dpr);
    const r = from.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height * 0.35;
    const COLORS = ['#e8a33d', '#f6d365', '#e2483d', '#3d7be8', '#3dbf6e', '#b45de8', '#fbf7ee', '#ff7eb6'];
    const k = Math.min(W, H) / 700;                       // escala con la pantalla
    const P = Array.from({ length: soft ? (W < 600 ? 45 : 70) : (W < 600 ? 140 : 220) }, () => {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.7;   // abanico hacia arriba y a los costados
      const v = (700 + Math.random() * 900) * Math.max(k, 0.6);
      if (soft) return { x: r.left + Math.random() * r.width, y: r.top - Math.random() * 60, vx: 0, vy: (130 + Math.random() * 120) * Math.max(k, 0.7),
                         w: 8 * Math.max(k, 0.7), h: 5 * Math.max(k, 0.7), rot: (Math.random() - 0.5) * 0.6, vr: 0, flip: 0, vf: 0,
                         c: COLORS[Math.floor(Math.random() * COLORS.length)] };
      return { x: cx + (Math.random() - 0.5) * r.width * 0.3, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
               w: (6 + Math.random() * 6) * Math.max(k, 0.7), h: (3 + Math.random() * 4) * Math.max(k, 0.7),
               rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 18, flip: Math.random() * 6.28, vf: 8 + Math.random() * 10,
               c: COLORS[Math.floor(Math.random() * COLORS.length)] };
    });
    const DUR = soft ? 1400 : 1000, t0 = performance.now();
    let last = t0;
    (function frame(now) {
      const dt = Math.min((now - last) / 1000, 0.05), t = now - t0; last = now;
      ctx.clearRect(0, 0, W, H);
      ctx.globalAlpha = t < DUR - 300 ? 1 : Math.max(0, (DUR - t) / 300);   // se desvanece en los últimos 0,3 s
      for (const p of P) {
        if (!soft) { p.vx *= 1 - 2.2 * dt; p.vy = p.vy * (1 - 2.2 * dt) + 1400 * k * dt; }   // rozamiento del aire y gravedad
        p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; p.flip += p.vf * dt;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(1, Math.cos(p.flip));   // el papelito gira y "da vueltas"
        ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
      }
      if (t < DUR) requestAnimationFrame(frame); else cv.remove();
    })(t0);
  }
  function closeModal() {
    clockFlush();
    modal.hidden = true;
    // A confirmation dialog may have opened while the last line finished.
    if (cpuGame() && cpuTurn()) queueMicrotask(resumeCpu);
  }

  function checkEnd() {
    if (ended || !chess.game_over()) return;
    if (chess.in_checkmate()) endGame(opp(chess.turn()), 'mate');
    else endGame('draw', chess.in_stalemate() ? 'stalemate' : chess.in_threefold_repetition() ? 'repetition' : chess.insufficient_material() ? 'material' : 'rule50');
  }

  function endGame(result, reason, opt = {}) {
    if (ended) return;
    stopLesson();
    cancelConfirm(false);
    ended = { result, reason };
    if (online && !opt.remote) online.ref.child('result').transaction(cur => cur || { winner: result, reason });
    premove = null; preSel = null; preTargets = [];
    anaBtnSet(canAnalyze(), 'Analizar');
    select(null);
    updateStatus();
    caption('');
    refreshEndMarks();
    layout();
    showResult();
  }

  function showResult() {
    const { result, reason } = ended;
    if (result !== 'draw') sfx((vsCpu || online) && result !== localColor ? 'lose' : 'win', 0, { exact: true, vol: 0.8 });
    const moves = Math.max(1, Math.ceil(chess.history().length / 2));
    const mv = moves + (moves === 1 ? ' movimiento' : ' movimientos');
    const how = reason === 'mate' ? 'por jaque mate' : reason === 'timeout' ? 'por tiempo' : reason === 'left' ? 'porque tu rival se fue' : 'por abandono';
    const oppN = online && online.oppName || 'Tu rival';
    const again = online ? [{ label: 'Revancha', primary: true, onClick: offerRematch }, { label: 'Ver el tablero' }]
                         : [{ label: 'Nueva partida', primary: true, onClick: () => $('newg').click() }, { label: 'Ver el tablero' }];
    if (canAnalyze()) again.splice(1, 0, { label: 'Analizar', onClick: () => startAnalysis() });
    if (result === 'draw') {
      const why = { agreed: 'Los dos jugadores acordaron tablas.', stalemate: 'Tablas por ahogado: el bando que mueve no tiene jugadas legales y no está en jaque.',
                    repetition: 'Tablas por triple repetición de la posición.', material: 'Tablas: no queda material suficiente para dar mate.', rule50: 'Tablas por la regla de los 50 movimientos.',
                    timeoutDraw: !online ? "Se acabó el tiempo y al rival solo le queda el rey." : online && online.g && online.g.turn === localColor ? (isTimed() ? 'Se te acabó el tiempo' : 'Se venció el plazo de tu jugada') + ', pero a ' + oppN + ' solo le queda el rey y no puede darte mate.'
                                 : (isTimed() ? 'A ' + oppN + ' se le acabó el tiempo' : 'Se venció el plazo de ' + oppN) + ', pero solo te queda el rey y no podés dar mate.',
                    aborted: 'Partida anulada: ' + (online && online.g && online.g.turn === localColor ? 'no hiciste' : oppN + ' no hizo') + ' la primera jugada en 30 segundos. No cuenta para nadie.' }[reason];
      if (reason === 'aborted') { showModal('Partida anulada', why, again, { node: online ? endFriendNode() : null }); return; }
      showModal('Tablas', why + ' La partida duró ' + mv + '.', again, { img: 'draw', node: online ? endFriendNode() : null });
    } else if (vsCpu || online) {
      // Cada jugador ve su propio cartel (en el modo online, cada dispositivo mostrará el suyo)
      const tm = isTimed() || (!online && localTC);
      const node = online ? endFriendNode() : null;
      if (result === localColor) showModal('¡Felicitaciones!', 'Ganaste ' + how + ' en ' + mv + '.' + (reason === 'timeout' ? ' ' + oppN + (tm ? ' se quedó sin tiempo.' : ' no jugó dentro del plazo.') : ''), again, { img: 'win', node });
      else showModal('Derrota', 'Perdés esta partida en ' + mv + ' (' + (reason === 'left' ? 'te fuiste de la partida' : how) + ').' + (reason === 'timeout' ? (tm ? ' Se te acabó el tiempo.' : ' Se venció el plazo para tu jugada.') : ''), again, { img: 'lose', node });
    } else {
      const W = sidePl(result), L = sidePl(opp(result));
      showModal('¡Felicitaciones, ' + W + '!', 'Ganan ' + how + ' en ' + mv + '. ' + Art(opp(result)) + ' pierden esta partida en ' + mv + '.', again, { img: 'win' });
    }
  }

  function material() {
    const m = { w: 0, b: 0 };
    chess.board().flat().forEach(p => { if (p) m[p.color] += VAL[p.type]; });
    return m;
  }

  $('resign').addEventListener('click', () => {
    if (!started || busy || isOver()) return;
    const who = (vsCpu || online) ? localColor : chess.turn();
    sfx('prompt', 0, { exact: true });   // pregunta antes de abandonar (v1.54)
    showModal('¿Abandonar la partida?', ((vsCpu || online) ? 'Vas a perder' : Art(who) + ' van a perder') + ' por abandono. No se puede deshacer.', [
      { label: 'Abandonar', primary: true, onClick: () => endGame(opp(who), 'resign') },
      { label: 'Seguir jugando' }
    ]);
  });

  // aviso de la oferta de tablas, afuera del tablero como los demás avisos de la partida
  function drawNote(text, sound) {
    showTaunt({ name: 'ChaskiBoom', text }, { ms: online && online.g && online.g.tc ? 2500 : 4000, silent: !sound, vol: 1, out: true });
  }
  // texto y color del botón según la oferta propia: sin oferta / enviándose / enviada
  function setDrawBtn() {
    const b = $('drawoffer'), st = online && !ended ? online.myOffer : false;
    b.lastChild.textContent = st === 'sending' ? 'Enviando oferta…' : st ? 'Tablas ofrecidas' : 'Ofrecer tablas';
    b.classList.toggle('pending', !!st);
  }
  $('drawoffer').addEventListener('click', () => {
    if (!started || busy || isOver()) return;
    if (online) {
      /* v1.71: antes solo cambiaba la línea de estado y no se notaba. Ahora el botón queda en «Enviando oferta…» hasta que
         el servidor confirma la escritura y después en «Tablas ofrecidas», con un aviso afuera del tablero. */
      const oppN = online.oppName || 'tu rival';
      if (online.myOffer) { drawNote('Ya le ofreciste tablas a ' + oppN + '. Esperando su respuesta.'); return; }
      const o = online;
      o.myOffer = 'sending'; setDrawBtn();
      o.ref.update({ drawOffer: localColor, drawDeclined: null }).then(() => {
        if (online !== o || ended) return;
        o.myOffer = true; setDrawBtn();
        const g = o.g || {}, on = !!(g.online && g.online[o.oppUid]);
        drawNote('Le ofreciste tablas a ' + oppN + '. ' + (on ? 'Esperando su respuesta.' : 'No está conectado: la va a ver cuando entre.'));
        caption('Ofreciste tablas. Esperando la respuesta de ' + oppN);
      }).catch(e => {
        console.error(e);
        if (online !== o) return;
        o.myOffer = false; setDrawBtn();
        drawNote('No se pudo ofrecer tablas. Revisá tu conexión.');
      });
      return;
    }
    if (vsCpu) {
      // La CPU acepta solo si no va ganando en material
      const m = material(), cpu = opp(localColor);
      if (m[cpu] <= m[localColor]) endGame('draw', 'agreed');
      else showModal('La CPU rechaza las tablas', 'Va ganando en material y prefiere seguir. La partida continúa.', [{ label: 'Seguir jugando', primary: true }]);
      return;
    }
    const from = chess.turn(), to = opp(from);
    showModal('Oferta de tablas', Art(from) + ' ofrecen tablas. ' + sidePl(to).charAt(0).toUpperCase() + sidePl(to).slice(1) + ', ¿aceptan?', [
      { label: 'Aceptar tablas', primary: true, onClick: () => endGame('draw', 'agreed') },
      { label: 'Rechazar', onClick: () => caption(Art(to) + ' rechazaron las tablas') }
    ]);
  });

  /* ---------- Flecha de la jugada (1,5 s y se desvanece) ---------- */
  const sanEs = s => s.replace(/[NBRQK]/g, c => ({ N: 'C', B: 'A', R: 'T', Q: 'D', K: 'R' })[c]);
  function arrowPoints(from, to) {
    const f = [FILES.indexOf(from[0]), Number(from[1]) - 1], d = [FILES.indexOf(to[0]), Number(to[1]) - 1];
    const df = d[0] - f[0], dr = d[1] - f[1], pts = [f];
    if (Math.abs(df * dr) === 2) pts.push(Math.abs(df) === 2 ? [d[0], f[1]] : [f[0], d[1]]);   // caballo: la L, primero el tramo largo
    pts.push(d);
    return pts;
  }
  let arrowTimer;
  function hideArrows() {
    const svg = $('arrow2d'); svg.innerHTML = ''; clearTimeout(arrowTimer);
  }
  // geometría de una flecha en coordenadas de casilla (archivo, fila), con el último tramo acortado para la punta
  function arrowGeom(from, to) {
    const pts = arrowPoints(from, to), HEAD = 0.42;
    const seg = pts.map(p => p.slice());
    const a = seg[seg.length - 2], b = seg[seg.length - 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const tail = [b[0] - (b[0] - a[0]) / len * HEAD, b[1] - (b[1] - a[1]) / len * HEAD];
    return { HEAD, a, b, tail, body: seg.slice(0, -1).concat([tail]), ang: Math.atan2(b[1] - a[1], b[0] - a[0]) };
  }
  // 2D: el SVG de la flecha (viewBox 8×8, con el tablero dado vuelta si jugás con negras)
  function svgArrow(g, color) {
    const bc = botColor(), X = p => (bc === 'w' ? p[0] : 7 - p[0]) + 0.5, Y = p => (bc === 'w' ? 7 - p[1] : p[1]) + 0.5;
    const s2 = bc === 'w' ? 1 : -1;
    const hx = X(g.b), hy = Y(g.b), dx = Math.cos(g.ang) * s2, dy = -Math.sin(g.ang) * s2;
    const bx = hx - dx * g.HEAD, by = hy - dy * g.HEAD;
    return '<polyline points="' + g.body.map(p => X(p) + ',' + Y(p)).join(' ') + '" fill="none" stroke="' + color + '" stroke-width="0.17" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<polygon points="' + hx + ',' + hy + ' ' + (bx - dy * 0.24) + ',' + (by + dx * 0.24) + ' ' + (bx + dy * 0.24) + ',' + (by - dx * 0.24) + '" fill="' + color + '"/>';
  }
  function showArrow(from, to) {
    hideArrows();
    const g = arrowGeom(from, to);
    const svg = $('arrow2d');
    svg.innerHTML = svgArrow(g, '#e3a246');
    svg.style.transition = 'none'; svg.style.opacity = '0.88';
    void svg.getBoundingClientRect();
    arrowTimer = setTimeout(() => { svg.style.transition = 'opacity .6s'; svg.style.opacity = '0'; }, 1500);
  }
  // flecha verde y fija con la mejor jugada (al revisar una partida analizada)
  let bestArgs;
  function hideBest() {
    $('best2d').innerHTML = ''; bestArgs = null;
  }
  function showBest(from, to) {
    hideBest(); bestArgs = [from, to];
    const g = arrowGeom(from, to);
    $('best2d').innerHTML = svgArrow(g, '#5fae3c');
  }

  /* ---------- Historial: revisar jugadas hacia atrás y adelante ---------- */
  function updateHist() {
    const h = chess.history();
    const n = viewPos ? viewPly : h.length;
    const lbl = $('hLabel');
    if (!h.length) lbl.textContent = 'Sin jugadas';
    else if (n === 0) lbl.textContent = 'Inicio · 0/' + h.length;
    else {
      lbl.textContent = Math.ceil(n / 2) + (n % 2 ? '. ' : '… ') + sanEs(h[n - 1]);
      const c = analysis && analysis.done && analysis.cls[n - 1];
      if (c) { const b = document.createElement('span'); b.className = 'cls ' + c; b.textContent = CLS[c].icon; b.title = CLS[c].name; lbl.appendChild(b); }
      const cnt = document.createElement('span'); cnt.className = 'cnt'; cnt.textContent = ' · ' + n + '/' + h.length; lbl.appendChild(cnt);
    }
    showEval(n);
    renderMoves(n);
    $('hFirst').disabled = $('hPrev').disabled = n === 0;
    $('hNext').disabled = $('hLast').disabled = n === h.length;
    document.body.classList.toggle('reviewing', !!viewPos);
  }
  /* Planilla de jugadas (PC): se rehace solo si cambió algo (jugadas, juego de piezas, análisis); si no, solo se marca
     la jugada que se está viendo. Tocar una jugada lleva a esa posición, como las flechas. */
  let movesKey = '';
  function renderMoves(n) {
    const ol = $('moves');
    if (!document.body.classList.contains('wide')) return;
    const h = chess.history({ verbose: true });
    ol.hidden = !h.length;
    const key = h.length + '|' + (h.length ? h[h.length - 1].san : '') + '|' + pieceSet + '|' + (analysis && analysis.done ? 'a' : '');
    if (key !== movesKey) {
      movesKey = key;
      ol.innerHTML = '';
      let li = null;
      h.forEach((m, i) => {
        if (i % 2 === 0) {
          li = document.createElement('li');
          const num = document.createElement('span'); num.className = 'n'; num.textContent = (i / 2 + 1) + '.';
          li.appendChild(num); ol.appendChild(li);
        }
        const b = document.createElement('button');
        b.type = 'button'; b.dataset.ply = i + 1;
        const img = document.createElement('img'); img.src = pieceImg(m.color, m.piece); img.alt = ''; img.className = m.color;
        const castle = /^O-O/.test(m.san);
        b.append(img, document.createTextNode(castle ? m.san : sanEs(m.san.replace(/^[NBRQK]/, ''))));
        b.title = (m.color === 'w' ? 'Blancas' : 'Negras') + ': ' + sanEs(m.san);
        const c = analysis && analysis.done && analysis.cls[i];
        if (c) { const t = document.createElement('span'); t.className = 'cls ' + c; t.textContent = CLS[c].icon; t.title = CLS[c].name; b.appendChild(t); }
        b.addEventListener('click', () => { if (+b.dataset.ply === h.length) goLive(); else viewAt(+b.dataset.ply); });
        li.appendChild(b);
      });
    }
    ol.querySelectorAll('button.cur').forEach(b => b.classList.remove('cur'));
    const cur = n ? ol.querySelector('button[data-ply="' + n + '"]') : null;
    if (cur) {
      cur.classList.add('cur');
      // que la jugada marcada quede a la vista (sin mover la página)
      const r = cur.getBoundingClientRect(), R = ol.getBoundingClientRect();
      if (r.top < R.top || r.bottom > R.bottom) ol.scrollTop += r.top - R.top - (R.height - r.height) / 2;
    } else if (!n) ol.scrollTop = 0;
  }

  let viewPly = 0;
  function viewAt(n) {
    if (busy) return;
    const h = chess.history({ verbose: true });
    n = Math.max(0, Math.min(h.length, n));
    if (n === h.length) { goLive(); return; }
    stopLesson();
    cancelConfirm(false);
    const tmp = new Chess();
    for (let i = 0; i < n; i++) tmp.move(h[i]);
    viewPos = tmp; viewPly = n;
    viewLast = n ? { from: h[n - 1].from, to: h[n - 1].to } : null;
    selected = null; targets = [];
    render2D();
    if (viewLast) showArrow(viewLast.from, viewLast.to); else hideArrows();
    const bm = analysis && analysis.done && n > 0 && analysis.cls[n - 1] !== 'best' && analysis.best[n - 1];
    if (bm) showBest(bm.slice(0, 2), bm.slice(2, 4)); else hideBest();
    setClsMark(n && analysis && analysis.done ? h[n - 1].to : null, n && analysis && analysis.done ? analysis.cls[n - 1] : null);
    caption(n ? (analysis && analysis.done ? moveComment(n) : 'Revisando la jugada ' + n + ' de ' + h.length) : 'Posición inicial');
    updatePlayers(); updateHist();
    guidePosition();
  }
  function goLive(silent) {
    if (!viewPos) return;
    stopLesson();
    viewPos = null; viewLast = null;
    render2D();
    hideArrows(); hideBest(); setClsMark(null);
    if (!silent) updateStatus();
    updatePlayers(); updateHist();
    if (learning() && cpuTurn() && chess.history().length) guidePosition(true);
    else if (cpuGame() && cpuTurn()) resumeCpu();
    else guidePosition();
  }
  $('hFirst').addEventListener('click', () => viewAt(0));
  // de a una jugada, la revisión suena y se mueve como en la partida (los saltos «  » y el gráfico, en silencio)
  function stepReview(d) {
    if (busy) return;
    const n = (viewPos ? viewPly : chess.history().length) + d, h = chess.history({ verbose: true });
    if (n < 0 || n > h.length) return;
    viewAt(n);
    if (n === 0) return;
    const mv = h[n - 1];
    if (isCastle(mv)) castleSfx(mv); else moveSfx(mv.color, mv);
    if (/[+#]/.test(mv.san)) sfx('check', 0, { exact: true, delay: 0.12 });
    wiggle(mv.to);
  }
  $('hPrev').addEventListener('click', () => stepReview(-1));
  $('hNext').addEventListener('click', () => stepReview(1));
  $('hLast').addEventListener('click', () => goLive());
  window.addEventListener('keydown', e => {
    if (!modal.hidden || e.target.closest('input, select, textarea')) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); $('hPrev').click(); }
    if (e.key === 'ArrowRight') { e.preventDefault(); $('hNext').click(); }
  });

  /* ---------- Vista 2D tradicional ---------- */
  const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
  let pieceSet = 'merida';
  try { const s = JSON.parse(localStorage.getItem('chaskiboom-lab:1:pieces') || 'null'); if (Object.hasOwn(PIECE_SETS,s)) pieceSet = s; } catch (_) {}
  const pieceImg = (c, t) => PIECE_SETS[pieceSet][c + t];
  // las 12 piezas del juego elegido quedan cargadas y decodificadas de antemano (se guardan para que no se descarten)
  const preloaded = {};
  function preloadPieces() {
    Object.values(PIECE_SETS[pieceSet]).forEach(src => {
      if (preloaded[src]) return;
      const im = new Image(); im.src = src; preloaded[src] = im;
      if (im.decode) im.decode().catch(() => {});
    });
  }
  preloadPieces();
  const setPicker = document.createElement('label');
  setPicker.className = 'lab-picker';
  setPicker.innerHTML = '<span>Set de piezas</span><img alt=""><img alt="">';
  const homeSets = $('pset').cloneNode(true);
  homeSets.id = 'homeSets';
  setPicker.append(homeSets);
  homeEl.querySelector('.academy-link').before(setPicker);
  const syncSets = () => {
    $('pset').value = homeSets.value = pieceSet;
    setPicker.querySelectorAll('img').forEach((img,i)=> img.src = pieceImg(i ? 'b' : 'w','n'));
  };
  syncSets();
  homeSets.onchange = () => {
    $('pset').value = homeSets.value;
    $('pset').dispatchEvent(new Event('change'));
  };
  $('pset').addEventListener('change', e => {
    pieceSet = e.target.value;
    syncSets();
    try { localStorage.setItem('chaskiboom-lab:1:pieces', JSON.stringify(pieceSet)); } catch (_) {}
    preloadPieces(); render2D(); updatePlayers(); updateHist();
  });
  const board2d = $('board2d');
  function build2D() {
  board2d.querySelectorAll('.sq2').forEach(el => el.remove());
  const bc = botColor();
  for (let i = 0; i < 64; i++) {
    // el lado del jugador local queda abajo (salvo con el tablero girado)
    const r = bc === 'w' ? Math.floor(i / 8) : 7 - Math.floor(i / 8);
    const c = bc === 'w' ? i % 8 : 7 - i % 8;
    const d = document.createElement('div');
    const sq = FILES[c] + (8 - r);
    d.className = 'sq2 ' + ((r + c) % 2 ? 'd' : 'l');
    d.dataset.sq = sq;
    d.setAttribute('role', 'button');
    d.setAttribute('aria-label', sq);
    // contenido fijo de cada casilla: la pieza, la marca de jugada posible y las coordenadas del borde.
    // render2D solo cambia lo que difiere (recrear las imágenes en cada jugada hacía parpadear el tablero en iPhone)
    const bottomRank = bc === 'w' ? '1' : '8', leftFile = bc === 'w' ? 'a' : 'h';
    d.className += ' np';
    d.innerHTML = '<img class="pc" alt="" decoding="sync" hidden><span class="sh"></span><span class="mk" hidden></span>'
      + (sq[1] === bottomRank ? '<span class="co f">' + sq[0] + '</span>' : '')
      + (sq[0] === leftFile ? '<span class="co r">' + sq[1] + '</span>' : '');
    board2d.appendChild(d);
  }
  }
  build2D();
  board2d.addEventListener('click', e => {
    const cell = e.target.closest('.sq2');
    if (cell && viewPos) { caption('Estás viendo una jugada anterior: tocá » para volver a la partida'); return; }
    if (dragEnded) { dragEnded = false; return; }   // el click que el navegador manda después de soltar
    if (!cell || !started) return;
    tapSquare(cell.dataset.sq);
  });

  /* --- Arrastrar y soltar (2D) ---
     Además de tocar origen y destino, se puede arrastrar la pieza: al pasar 6 px se levanta (con sus destinos marcados)
     y sigue al dedo o al mouse; al soltarla en un destino válido se juega sin animación de vuelo. Vale también para
     anotar premoves. Si se suelta en otro lado vuelve a su casilla y queda seleccionada. */
  let drag2 = null, dragDrop = false, dragEnded = false;
  function canDrag(sq) {
    if (review || (explaining && cpuTurn())) return false;
    if (!started || viewPos || premove || pendingMove || isOver()) return false;
    if (canPremove()) { const P = premovePos(), pc = P && P.get(sq); return !!pc && pc.color === localColor; }
    if (busy || notMyTurn()) return false;
    const pc = chess.get(sq); return !!pc && pc.color === chess.turn();
  }
  board2d.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const cell = e.target.closest('.sq2');
    if (!cell || !canDrag(cell.dataset.sq)) return;
    const img = cell.querySelector('img.pc');
    if (!img || img.hidden) return;
    drag2 = { from: cell.dataset.sq, img, x: e.clientX, y: e.clientY, id: e.pointerId, ghost: null, over: null };
  });
  window.addEventListener('pointermove', e => {
    if (!drag2 || e.pointerId !== drag2.id) return;
    if (!drag2.ghost) {
      if (Math.hypot(e.clientX - drag2.x, e.clientY - drag2.y) < 6) return;
      // se levanta la pieza: se selecciona (marca sus destinos) y una copia sigue al puntero
      if (selected !== drag2.from && preSel !== drag2.from) tapSquare(drag2.from);
      if (selected !== drag2.from && preSel !== drag2.from) { drag2 = null; return; }
      const r = drag2.img.getBoundingClientRect(), g = drag2.img.cloneNode();
      g.className = 'dragGhost'; g.removeAttribute('hidden');
      Object.assign(g.style, { width: r.width * 1.15 + 'px', height: r.height * 1.15 + 'px' });
      document.body.appendChild(g);
      drag2.ghost = g; drag2.img.style.visibility = 'hidden'; drag2.img.parentElement.classList.add('drg');
    }
    const g = drag2.ghost;
    g.style.left = e.clientX + 'px'; g.style.top = e.clientY + 'px';
    const under = document.elementFromPoint(e.clientX, e.clientY), cell = under && under.closest && under.closest('#board2d .sq2');
    const sq = cell ? cell.dataset.sq : null;
    if (sq !== drag2.over) {
      board2d.querySelectorAll('.sq2.hover').forEach(c => c.classList.remove('hover'));
      if (cell && sq !== drag2.from) cell.classList.add('hover');
      drag2.over = sq;
    }
  });
  const endDrag = e => {
    if (!drag2 || e.pointerId !== drag2.id) return;
    const d = drag2; drag2 = null;
    if (!d.ghost) return;   // no se movió: fue un toque normal (lo maneja el click)
    d.ghost.remove(); d.img.style.visibility = ''; board2d.querySelectorAll('.sq2.drg').forEach(c => c.classList.remove('drg'));
    board2d.querySelectorAll('.sq2.hover').forEach(c => c.classList.remove('hover'));
    dragEnded = true; setTimeout(() => { dragEnded = false; }, 400);
    const to = e.type === 'pointerup' ? d.over : null;
    if (!to || to === d.from) return;   // vuelve a su casilla y queda seleccionada
    const legal = (selected === d.from && targets.some(m => m.to === to)) || (preSel === d.from && preTargets.some(m => m.to === to));
    if (!legal) { denySfx(); return; }   // vuelve a su casilla y queda seleccionada
    dragDrop = selected === d.from;   // las jugadas reales aterrizan sin vuelo; un premove solo se anota
    tapSquare(to);
    dragDrop = false;
  };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  function render2D(opt) {
    opt = opt || {};
    const P = opt.pos || preview || shownPos(), L = preview ? null : 'last' in opt ? opt.last : shownLast();
    const hideTargets = cpuGame() && tutor.mode === 'Jugar';
    const chk = P.in_check() ? kingSquare2d(P, P.turn()) : null;
    board2d.querySelectorAll('.sq2').forEach(cell => {
      const sq = cell.dataset.sq, p = opt.hide && opt.hide.has(sq) ? null : P.get(sq);
      cell.classList.toggle('last', !!L && (L.from === sq || L.to === sq));
      cell.classList.toggle('sel', selected === sq);
      cell.classList.toggle('pre', preSel === sq || (!!premove && (premove.from === sq || premove.to === sq)));
      cell.classList.toggle('chk', chk === sq);
      const m = hideTargets ? null :
        targets.find(t => t.to === sq) || preTargets.find(t => t.to === sq);
      let img = cell.querySelector('img.pc');
      if (!img) { img = document.createElement('img'); img.className = 'pc'; img.alt = ''; img.decoding = 'sync'; cell.prepend(img); }   // se la llevó una pieza en vuelo
      const src = p ? pieceImg(p.color, p.type) : '';
      if (img.dataset.src !== src) { img.dataset.src = src; if (src) img.src = src; }
      img.hidden = !src;
      cell.classList.toggle('np', !src);   // sin pieza, sin sombra
      const mk = cell.querySelector('.mk'), cls = m ? (m.captured ? 'mk ring' : 'mk dot') : 'mk';
      if (mk.className !== cls) mk.className = cls;
      mk.hidden = !m;
    });
    refreshEndMarks();
  }
  function kingSquare2d(P, color) {
    const b = P.board();
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const p = b[r][c]; if (p && p.type === 'k' && p.color === color) return FILES[c] + (8 - r); }
    return null;
  }
  // La pieza se desliza medio segundo hasta su casilla (en el enroque, también la torre)
  function fly(from, to, color, type, instant) {
    const a = board2d.querySelector('[data-sq="' + from + '"]'), b = board2d.querySelector('[data-sq="' + to + '"]');
    const el = document.createElement('div');
    el.className = 'fly';
    Object.assign(el.style, { left: a.offsetLeft + 'px', top: a.offsetTop + 'px', width: a.offsetWidth + 'px', height: a.offsetHeight + 'px' });
    const own = a.querySelector('img.pc');
    if (own && !own.hidden && own.dataset.src === pieceImg(color, type)) el.appendChild(own);   // se mueve la imagen ya dibujada
    else { const im = new Image(); im.className = 'pc'; im.alt = ''; im.decoding = 'sync'; im.src = im.dataset.src = pieceImg(color, type); el.appendChild(im); }
    el.insertAdjacentHTML('beforeend', '<span class="sh"></span>');
    el.dataset.to = to;
    if (instant) el.style.transition = 'none';
    board2d.appendChild(el);
    void el.offsetWidth;
    el.style.transform = 'translate(' + (b.offsetLeft - a.offsetLeft) + 'px,' + (b.offsetTop - a.offsetTop) + 'px)';
  }
  // meneo corto de la pieza al aterrizar en su casilla (2D)
  // con «Reducir movimiento» (accesibilidad) es una versión suave: un rebote chico, sin girar
  function wiggle(sq) {
    const im = board2d.querySelector('[data-sq="' + sq + '"] img.pc');
    if (!im) return;
    const cls = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'landSoft' : 'land';
    im.classList.remove('land', 'landSoft'); void im.offsetWidth; im.classList.add(cls);
    im.addEventListener('animationend', () => im.classList.remove(cls), { once: true });
  }
  function move2d(from, to, opt = {}) {
    const drop = dragDrop; dragDrop = false;   // jugada hecha arrastrando: la pieza ya está en su lugar, no vuela
    if (viewPos) goLive();
    const before = new Chess(chess.fen());
    const mv = chess.move({ from, to, promotion: opt.promo || 'q' });
    if (!mv) return;
    stopLesson();
    if (!online && localTC) times[mv.color] -= localTC.inc;
    if (!opt.remote) sendMove(mv);
    busy = true;
    selected = null; targets = []; lastMove = { from, to };
    showArrow(from, to); updateHist();
    const flights = [[from, to, mv.color, mv.piece]];
    if (mv.flags.includes('k') || mv.flags.includes('q')) {
      const rank = from[1];
      flights.push(mv.flags.includes('k') ? ['h' + rank, 'f' + rank, mv.color, 'r'] : ['a' + rank, 'd' + rank, mv.color, 'r']);
    }
    // se muestra la posición previa sin las piezas que viajan (la capturada sigue en su casilla hasta que llega el atacante)
    flights.forEach((f, i) => fly(...f, drop && i === 0));
    render2D({ pos: before, hide: new Set(flights.map(f => f[0])), last: null });
    if (!opt.quiet) castleSfx(mv);
    setTimeout(() => {
      // la imagen que viajó se queda en la casilla de destino (reemplaza a la que había, vacía o la pieza comida):
      // cambiarle el src a la de destino obligaba a Safari a redibujar el SVG y la pieza desaparecía un instante
      board2d.querySelectorAll('.fly').forEach(el => {
        const im = el.querySelector('img.pc'), cell = board2d.querySelector('[data-sq="' + el.dataset.to + '"]');
        if (im && cell) {
          const old = cell.querySelector('img.pc');
          if (old) old.replaceWith(im); else cell.prepend(im);
          wiggle(el.dataset.to);
        }
        el.remove();
      });
      clockFlush();
      busy = false;
      if (!opt.quiet) {
        moveSfx(mv.color, mv);
        if (chess.in_check()) sfx('check', 0, { exact: true, delay: 0.12 });
      }
      updateStatus(); render2D(); checkEnd();
      if (mv.captured) caption(nameOf(mv.piece, mv.color) + ' captura ' + lc(nameOf(mv.captured, opp(mv.color))));
      if (learning() && !premove && !preSel) describeMove(before.fen(), mv);
      else afterMove();
    }, drop && flights.length === 1 ? 30 : 370);
  }
  /* Correspondencia (2D): al entrar a la partida, o al volver a la página si el rival jugó mientras estaba oculta,
     se repite la última jugada (propia o del rival) con el vuelo y su sonido, para ver qué fue lo último que pasó.
     Es solo visual: la posición ya está jugada en `chess`; se dibuja la previa y la pieza vuela a su casilla. */
  function replayLast(delay = 450) {
    if (!online || !isCorr()) return;
    const h = chess.history({ verbose: true });
    if (!h.length) return;
    const serial = gameSerial, id = online.id, mv = h[h.length - 1];
    const before = new Chess();
    h.slice(0, -1).forEach(m => before.move({ from: m.from, to: m.to, promotion: m.promotion || 'q' }));
    const flights = [[mv.from, mv.to, mv.color, mv.piece]];
    if (mv.flags.includes('k') || mv.flags.includes('q')) {
      const rank = mv.from[1];
      flights.push(mv.flags.includes('k') ? ['h' + rank, 'f' + rank, mv.color, 'r'] : ['a' + rank, 'd' + rank, mv.color, 'r']);
    }
    const same = () => online && online.id === id && serial === gameSerial && chess.history().length === h.length;
    let tries = 0;
    (function claim() {
      if (!same()) return;
      if (busy || viewPos || !$('loading').hidden) { if (++tries < 200) setTimeout(claim, 300); return; }   // espera a que termine lo que se esté animando (o la carga)
      busy = true;   // el tablero queda quieto (y el cartel de fin espera) hasta que termine la repetición
      selected = null; targets = [];
      render2D({ pos: before, last: null });   // mientras espera, la posición previa
      setTimeout(go, delay);
    })();
    function done() { clockFlush(); busy = false; if (online && online.id === id) { updateStatus(); render2D(); afterMove(); } }
    function go() {
      if (!same()) return done();
      flights.forEach(f => fly(...f));
      render2D({ pos: before, hide: new Set(flights.map(f => f[0])), last: null });
      castleSfx(mv);
      setTimeout(() => {
        board2d.querySelectorAll('.fly').forEach(el => {
          const im = el.querySelector('img.pc'), cell = board2d.querySelector('[data-sq="' + el.dataset.to + '"]');
          if (im && cell) { const old = cell.querySelector('img.pc'); if (old) old.replaceWith(im); else cell.prepend(im); wiggle(el.dataset.to); }
          el.remove();
        });
        if (same()) {
          moveSfx(mv.color, mv);
          if (chess.in_check()) sfx('check', 0, { exact: true, delay: 0.12 });
        }
        done();   // después siguen las jugadas que hayan llegado mientras tanto, o el resultado de la partida
      }, 370);
    }
  }
  // Girar tablero (v1.68): rearma las casillas con el otro color abajo y redibuja lo que depende de la orientación
  function setFlip(v) {
    flipped = v;
    $('flipBtn').setAttribute('aria-pressed', String(flipped));
  }
  $('flipBtn').addEventListener('click', () => {
    if (busy || pendingMove || drag2) return;   // con una pieza en vuelo, por confirmar o arrastrándose, no
    setFlip(!flipped);
    tutor.redraw();
    $('arrow2d').innerHTML = '';
    build2D(); render2D(); updatePlayers(); layout();
    if (bestArgs) showBest(bestArgs[0], bestArgs[1]);
    if (clsAt) setClsMark(clsAt.sq, clsAt.cls);
    if (analysis && analysis.done) showEval(viewPos ? viewPly : chess.history().length);
    refreshEndMarks();
  });
  // Menú plegable del celular: se cierra al tocar una acción o fuera de él
  const bar = document.querySelector('.bar');
  $('menuBtn').addEventListener('click', e => {
    e.stopPropagation();
    const open = bar.classList.toggle('open');
    $('menuBtn').setAttribute('aria-expanded', String(open));
  });
  $('more').addEventListener('click', e => {
    if (e.target.closest('button')) { bar.classList.remove('open'); $('menuBtn').setAttribute('aria-expanded', 'false'); }
  });
  document.addEventListener('pointerdown', e => {
    if (bar.classList.contains('open') && !bar.contains(e.target)) { bar.classList.remove('open'); $('menuBtn').setAttribute('aria-expanded', 'false'); }
  });

  /* ---------- Online (Firebase) ----------
     Cada partida vive en games/<código>. Las jugadas se agregan en orden (moves/0, moves/1, …);
     cada dispositivo las reproduce con su propia animación. index users/<uid>/labGames indexa «Mis partidas». */
  const HAS_FB = true;
  const FB_CONFIG = {
    apiKey: 'AIzaSyCaQ5FGXxR5WHa1CCrcf7scKjm0WtIlKNY',
    authDomain: 'battlechess-d51bf.firebaseapp.com',
    databaseURL: 'https://battlechess-d51bf-default-rtdb.firebaseio.com',
    projectId: 'battlechess-d51bf',
    storageBucket: 'battlechess-d51bf.firebasestorage.app',
    messagingSenderId: '233502549019',
    appId: '1:233502549019:web:d1670401bf2b4015fac4be'
  };
  const fbApp = firebase.initializeApp(FB_CONFIG, 'ChaskiBoom-Lab');
  const labId = id => /^lab-[a-z0-9]{12}$/.test(id);
  const labGames = index => Object.fromEntries(Object.entries(index || {}).filter(([id]) => labId(id)));
  let online = null, db = null, me = null;
  const queue = [];
  const NOW = () => firebase.database.ServerValue.TIMESTAMP;
  const getNick = () => { try { return localStorage.getItem('chaskiboom-lab.nick') || ''; } catch (_) { return ''; } };
  /* El apodo se guarda en el dispositivo y, con cuenta de Google, en users/<uid>/prefs/nick (v1.56): así aparece ya escrito
     en cualquier dispositivo. Se puede cambiar en la sala cuando quieras (se guarda al salir del campo). */
  const setNick = (n, fromAccount) => {
    try { localStorage.setItem('chaskiboom-lab.nick', n); } catch (_) {}
    if (!fromAccount && n && db && me && googleUser()) db.ref('users/' + me + '/prefs/nick').set(n).catch(e => console.warn('nick', e));
    if (n && db && me && googleUser()) db.ref('profiles/' + me + '/nick').set(n.slice(0, 20)).catch(e => console.warn('perfil', e));   // lo que ven tus amigos
    try { homeAcct(); } catch (_) {}
  };

  /* --- Correspondencia: plazo por jugada (1, 3 o 7 días, o sin límite) ---
     games/<código>/perMove = ms (0 = sin límite; las partidas viejas no lo tienen) y deadline = hasta cuándo puede jugar
     el que está a turno (hora del servidor). Lo escriben las blancas al tocar Comenzar y cada jugada junto con la jugada.
     No hay servidor que corte: cualquiera de los dos clientes que vea la partida vencida la cierra (claimTimeout);
     las reglas de la base solo aceptan el resultado por tiempo si de verdad pasó el plazo. */
  const DAY = 86400e3, PLAZOS = [1, 3, 7, 0];
  let srvOff = 0;
  const srvNow = () => Date.now() + srvOff;
  // desde v1.55 el plazo puede ser de horas (1 hora); las partidas viejas de 7 días siguen andando
  const plazoTxt = ms => { if (ms < DAY) { const h = Math.round(ms / 3600e3); return h === 1 ? '1 hora' : h + ' horas'; } const d = Math.round(ms / DAY); return d === 1 ? '1 día' : d + ' días'; };
  const plazoTag = ms => !ms ? '∞' : ms < DAY ? Math.round(ms / 3600e3) + 'h' : Math.round(ms / DAY) + 'd';
  // cuándo se pone en rojo lo que queda: con menos de 12 h, o de un cuarto del plazo si es de menos de un día (1 hora → 15 min)
  const lateMs = pm => pm && pm < DAY ? pm / 4 : 12 * 3600e3;
  function fmtLeft(ms) {
    const s = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60;
    if (d) return d + 'd ' + h + 'h';
    if (h) return h + 'h ' + String(m).padStart(2, '0') + 'm';
    return m + ':' + String(s % 60).padStart(2, '0');
  }
  // dicho para una persona: «2 días», «5 h», «20 min»
  function leftTxt(ms) {
    const h = Math.max(0, ms) / 3600e3;
    if (h >= 24) { const d = Math.floor(h / 24), r = Math.floor(h % 24); return d + (d === 1 ? ' día' : ' días') + (r ? ' ' + r + ' h' : ''); }
    if (h >= 12) return Math.floor(h) + ' h';
    if (h >= 1) return Math.floor(h) + ' h ' + Math.floor(h * 60 % 60) + ' min';
    return Math.max(1, Math.ceil(h * 60)) + ' min';
  }
  /* --- Modos de juego: Blitz y Rápida con reloj (tc = { base, inc } en ms) o correspondencia (perMove) ---
     Con reloj: clock = { w, b } es lo que le quedaba a cada uno en lastMoveAt (hora del servidor); al que le toca se le
     descuenta lo que pasó desde ahí. Los relojes arrancan después de la primera jugada de cada uno; si alguno no la hace
     en 30 s, la partida se anula. Quien juega descuenta su tiempo y suma el incremento en el mismo update de la jugada. */
  const TCS = { '3+0': [3, 0], '3+2': [3, 2], '5+0': [5, 0], '10+0': [10, 0], '10+5': [10, 5], '15+10': [15, 10] };
  const ABORT_MS = 30000, GONE_MS = 40000, LOW_MS = 60000;
  const tcCat = tc => tc.base < 600000 ? 'Blitz' : 'Rápida';
  const tcShort = tc => (tc.base / 60000) + (tc.inc ? '+' + tc.inc / 1000 : ' min');
  // «Blitz (3+2)», «por días (3 días por jugada)», «sin límite de tiempo»
  const modeName = g => g.tc ? tcCat(g.tc) + ' (' + tcShort(g.tc) + ')' : g.perMove ? 'por días (' + plazoTxt(g.perMove) + ' por jugada)' : 'sin límite de tiempo';
  const modeTag = g => g.tc ? (g.tc.base / 60000) + '+' + g.tc.inc / 1000 : plazoTag(g.perMove);
  const modeTitle = g => g.tc ? tcCat(g.tc) + ': ' + (g.tc.base / 60000) + ' min por jugador' + (g.tc.inc ? ' y ' + g.tc.inc / 1000 + ' s más por jugada' : '')
                               : g.perMove ? plazoTxt(g.perMove) + ' por jugada' : 'Sin límite de tiempo';
  // lo que se guarda en la partida al crearla (también para la revancha)
  function modeData(m) {
    if (m[0] === 'd') return { perMove: (+m.slice(1) || 0) * DAY };
    if (m[0] === 'h') return { perMove: (+m.slice(1) || 1) * 3600e3 };
    const [b, i] = TCS[m], base = b * 60000;
    return { tc: { base, inc: i * 1000 }, clock: { w: base, b: base } };
  }
  const gameMode = g => g.tc ? { tc: g.tc, clock: { w: g.tc.base, b: g.tc.base } } : { perMove: g.perMove || 0 };
  let modePref = (() => {
    try {
      const m = localStorage.getItem('chaskiboom-lab.mode'); if (m && (TCS[m] || /^(d[013]|h1)$/.test(m))) return m;   // 7 días ya no se ofrece
      const v = localStorage.getItem('chaskiboom-lab.perMove'); if (v !== null && [0, 1, 3].includes(+v)) return 'd' + v;   // antes solo había plazos
    } catch (_) {}
    return 'd0';
  })();
  // el tipo de partida se elige en el panel «Nueva partida» (v1.61) y se recuerda para la próxima
  function setModePref(m) { modePref = m; try { localStorage.setItem('chaskiboom-lab.mode', m); } catch (_) {} }
  const isTimed = () => !!(online && online.g && online.g.tc);
  // lo que le queda a c (ms) en una partida con reloj, según la hora del servidor
  function clockLeft(g, c) {
    const cl = g.clock && typeof g.clock[c] === 'number' ? g.clock[c] : g.tc.base;
    if (!g.started || g.result || g.turn !== c || (g.ply || 0) < 2 || !g.lastMoveAt) return cl;
    return cl - (srvNow() - g.lastMoveAt);
  }
  // reloj de partida rápida: 2:59, 0:45, y 9.4 en los últimos 10 s
  function fmtClock(ms) {
    ms = Math.max(0, ms);
    if (ms < 10000) return (Math.floor(ms / 100) / 10).toFixed(1);
    const s = Math.ceil(ms / 1000);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  // ¿solo le queda el rey a ese color? (en la posición guardada en la partida)
  function onlyKing(g, c) {
    const board = (g.fen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR').split(' ')[0];
    const mine = c === 'w' ? /[PNBRQ]/ : /[pnbrq]/;
    return !mine.test(board);
  }
  // resultado que corresponde si al que le toca se le venció el plazo (5 s de margen por la diferencia de relojes)
  function timeoutResult(g) {
    if (g && g.tc) {
      if (!g.started || g.result || !g.turn || !g.lastMoveAt) return null;
      if ((g.ply || 0) < 2) return srvNow() - g.lastMoveAt > ABORT_MS + 1000 ? { winner: 'draw', reason: 'aborted' } : null;
      if (clockLeft(g, g.turn) > -500) return null;   // medio segundo de margen por la diferencia de relojes
      const w = opp(g.turn);
      return onlyKing(g, w) ? { winner: 'draw', reason: 'timeoutDraw' } : { winner: w, reason: 'timeout' };
    }
    if (!g || !g.perMove || !g.started || g.result || !g.deadline || !g.turn || srvNow() < g.deadline + 5000) return null;
    const win = opp(g.turn);
    return onlyKing(g, win) ? { winner: 'draw', reason: 'timeoutDraw' } : { winner: win, reason: 'timeout' };
  }
  const claimed = {};
  function claimTimeout(id, g) {
    const r = timeoutResult(g);
    if (!r || !db || (claimed[id] && Date.now() - claimed[id] < (g.tc ? 2000 : 60000))) return r;
    claimed[id] = Date.now();
    db.ref('games/' + id + '/result').transaction(cur => cur || r).catch(e => console.warn('plazo', e));
    return r;
  }
  // cada 20 s se revisan la partida abierta y las vigiladas
  setInterval(() => {
    if (online && online.g) claimTimeout(online.id, online.g);
    Object.keys(watch.games).forEach(id => { const w = watch.games[id]; if (w.prev) claimTimeout(id, w.prev); });
  }, 20000);

  let fbP = null;
  // una sola conexión aunque se llame varias veces a la vez (si no, podían crearse dos usuarios anónimos)
  function fbInit() {
    if (!fbP) fbP = fbConnect().then(() => { watchAll(); loadAccountPrefs(); fStart(); }).catch(e => { fbP = null; throw e; });
    return fbP;
  }
  async function fbConnect() {
    if (db) return;

    const auth = fbApp.auth();
    // hay que esperar a que Firebase restaure la sesión guardada. Desde v1.45 no se crean usuarios anónimos: para jugar
    // online hay que entrar con Google (needGoogle). Los anónimos viejos siguen andando hasta que vinculan su cuenta.
    const user = await new Promise(res => { const off = auth.onAuthStateChanged(u => { off(); res(u); }); });
    me = user ? user.uid : null;
    db = fbApp.database();
    db.ref('.info/serverTimeOffset').on('value', s => { srvOff = s.val() || 0; });
    // al reconectarse, el servidor ya borró la presencia (onDisconnect): se vuelve a marcar en la partida abierta
    db.ref('.info/connected').on('value', s => {
      if (s.val() && online && online.pres) { online.pres.set(true).catch(() => {}); online.pres.onDisconnect().remove(); }
      if (s.val()) fPresence();   // presencia general, la que ven tus amigos
    });
  }
  /* Al arrancar: si hay una sesión de Firebase guardada (ya jugó online en este navegador o esta app), se conecta para
     vigilar sus partidas aunque no tenga apodo guardado (en el iPhone la app instalada y Safari no comparten el apodo).
     Sin sesión guardada no hay nada que vigilar. */
  function fbResume() {
    try {

      const off = fbApp.auth().onAuthStateChanged(u => { off(); if (u) fbInit().catch(() => {}); });
      fbApp.auth().onAuthStateChanged(() => { authKnown = true; try { homeAcct(); } catch (_) {} });   // la pantalla inicial muestra la cuenta o «Iniciar sesión»
    } catch (e) { console.error(e); }
  }

  /* --- Cuenta: para jugar online hay que entrar con Google (desde v1.45). Las sesiones anónimas se perdían al cambiar
     de celular, de navegador o de la app instalada a Safari, y Safari borra los datos de un sitio tras 7 días sin abrirlo.
     Quien ya jugaba como anónimo vincula su cuenta (linkWithPopup) y conserva el uid y sus partidas. --- */
  const G_LOGO = '<svg class="gLogo" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
  // navegadores dentro de otras apps (Instagram, Facebook, Messenger…): Google no deja entrar desde ahí (disallowed_useragent)
  const IN_APP = /FBAN|FBAV|FB_IAB|FBIOS|Instagram|Messenger|Line\/|Snapchat|musical_ly|BytedanceWebview|TikTok/i.test(navigator.userAgent);
  const googleUser = () => { const u = fbApp.auth().currentUser; return u && !u.isAnonymous ? u : null; };
  function authError(e) {
    console.error(e);
    if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request' || e.code === 'auth/user-cancelled') return;
    showModal('No se pudo entrar', e.code === 'auth/popup-blocked' ? 'El navegador bloqueó la ventana de Google. Permití las ventanas emergentes para este sitio e intentá de nuevo.'
      : e.code === 'auth/network-request-failed' ? 'No hay conexión. Revisá tu conexión e intentá de nuevo.'
      : e.code === 'auth/operation-not-allowed' ? 'El inicio de sesión con Google no está activado en Firebase.'
      : 'No se pudo iniciar sesión con Google (' + (e.code || e.message) + ').', [{ label: 'Entendido', primary: true, onClick: backHome }]);
  }
  async function googleSignIn() {
    const auth = fbApp.auth(), u = auth.currentUser, prov = new firebase.auth.GoogleAuthProvider();
    prov.setCustomParameters({ prompt: 'select_account' });
    let lost = 0;
    if (u && u.isAnonymous) {
      try {
        await u.linkWithPopup(prov);   // conserva el uid: sus partidas siguen siendo suyas
      } catch (e) {
        if (e.code !== 'auth/credential-already-in-use' && e.code !== 'auth/email-already-in-use') throw e;
        // esa cuenta de Google ya jugaba en otro dispositivo: se entra con ella y las partidas anónimas de acá quedan afuera
        try { lost = Object.keys((await db.ref('users/' + u.uid + '/labGames').once('value')).val() || {}).length; } catch (_) {}
        const cred = e.credential || (firebase.auth.GoogleAuthProvider.credentialFromError && firebase.auth.GoogleAuthProvider.credentialFromError(e));
        if (cred) await auth.signInWithCredential(cred); else await auth.signInWithPopup(prov);
        if (online) leaveOnline();
      }
    } else await auth.signInWithPopup(prov);
    me = auth.currentUser.uid;
    googleProfile();
    watchAll(); loadAccountPrefs(); fStart();
    return lost;
  }
  // antes de cualquier cosa online: si no entró con Google, cartel que lo pide. Resuelve true si ya puede jugar.
  async function needGoogle() {
    if (googleUser()) return true;
    return new Promise(res => {
      if (IN_APP) {
        const url = location.href;
        showModal('Abrilo en Chrome o Safari', 'Para jugar online tenés que entrar con tu cuenta de Google, y Google no deja hacerlo desde el navegador de esta app. Tocá el menú (⋯) y elegí «Abrir en el navegador», o copiá el link y pegalo en Chrome o Safari.',
          [{ label: 'Copiar link', primary: true, onClick: () => { try { navigator.clipboard.writeText(url); } catch (_) {} res(false); } },
           { label: 'Cancelar', onClick: () => res(false) }]);
        return;
      }
      showModal('Entrar con Google', 'Para jugar online necesitás entrar con tu cuenta de Google. Así tus partidas quedan guardadas aunque cambies de celular o de navegador. Contra la CPU se juega sin cuenta.',
        [{ label: 'Cancelar', onClick: () => res(false) }]);
      const b = document.createElement('button');
      b.className = 'primary gBtn'; b.innerHTML = G_LOGO + 'Entrar con Google';
      // la ventana de Google se abre en el mismo toque (si no, el navegador la bloquea)
      b.addEventListener('click', () => {
        closeModal();
        googleSignIn().then(lost => {
          if (!lost) { res(true); return; }
          showModal('Entraste con tu cuenta de Google', 'Esa cuenta ya se usaba en otro dispositivo. ' + (lost === 1 ? 'La partida que tenías' : 'Las ' + lost + ' partidas que tenías') + ' sin cuenta en este dispositivo no se pueden pasar solas a tu cuenta.',
            [{ label: 'Entendido', primary: true, onClick: () => res(true) }]);
        }, e => { authError(e); res(false); });
      });
      $('mBtns').prepend(b); b.focus();
    });
  }
  function stopWatch() {
    if (watch.idx) watch.idx.off();
    Object.keys(watch.games).forEach(unwatchGame);
    fStop();
    watch.idx = null; watch.uid = null; watch.done.clear(); watch.list = {};
    try { updatePending(); } catch (_) {}
    watch.list = null;
  }
  // chip de la cuenta arriba a la derecha de la sala: apodo, @usuario y foto (tocarlo abre «Tu cuenta»)
  function acctUI() {
    const u = googleUser();
    const nick = getNick() || (u ? gName(u).split(' ')[0] : '') || 'Tu cuenta';
    $('chipNick').textContent = nick;
    $('chipUser').textContent = fr.user ? '@' + fr.user : fr.user === null ? 'Elegí tu usuario' : '';
    $('chipUser').classList.toggle('need', fr.user === null);
    $('acctChip').setAttribute('aria-label', 'Tu cuenta: ' + nick + (fr.user ? ', @' + fr.user : ''));
    setAvatar($('acctAv'), myPhoto(), nick, !!u);
    googleProfile();
  }
  async function signOutAcct() {
    try {
      closeSheet();
      if (online) leaveOnline();
      await fOffline();
      await fbApp.auth().signOut();
      me = null; stopWatch();
      lobby.hidden = true;
      if (!online && !started && !ended && modal.hidden) chooseMode();
    } catch (e) { console.error(e); $('lbMsg').textContent = 'No se pudo cerrar la sesión.'; }
  }
  $('acctChip').addEventListener('click', () => fTab('friends'));   // de Online a «Tu perfil»

  /* --- Sala de espera: apodo, desafío y «Mis partidas» --- */
  const lobby = $('lobby');
  /* v1.74: «Tu perfil» (se llega tocando tu cuenta en el inicio o el chip de la sala): apodo, @usuario, amigos y chats, y Salir.
     La sala Online queda solo con las partidas. Es el mismo #lobby en otro modo (fTab: 'games' = Online, 'friends' = perfil). */
  function openProfile() { return openLobby('friends'); }
  async function openLobby(tab) {
    if (!HAS_FB) {
      if (/github\.io$/.test(location.hostname))
        showModal('Modo online en pruebas', 'El juego online todavía está en desarrollo. Podés probarlo en la versión de pruebas: ' + location.origin + location.pathname.replace(/[^/]*$/, '') + 'dev/', [{ label: 'Entendido', primary: true }]);
      else
        showModal('Modo online', 'El juego online funciona en la versión publicada en GitHub Pages; esta vista previa no puede conectarse a internet.', [{ label: 'Entendido', primary: true }]);
      return;
    }
    try { await fbInit(); }
    catch (e) { console.error(e); showModal('Sin conexión', 'No se pudo conectar con el servidor. Revisá tu conexión e intentá de nuevo.', [{ label: 'Entendido', primary: true, onClick: backHome }]); return; }
    if (!(await needGoogle())) { backHome(); return; }
    fStart();
    $('lbMain').hidden = false; $('lbWait').hidden = true; $('lbJoin').hidden = true; $('lbMsg').textContent = '';
    $('lbTitle').textContent = tab === 'friends' ? 'Tu perfil' : 'Online';
    lobby.hidden = false;
    acctUI(); listGames(); fLobby(tab === 'friends' ? 'friends' : 'games');
  }
  // si se canceló la entrada a online y no hay partida, vuelve a la elección inicial
  function backHome() { if (!online && !started && !ended && modal.hidden && lobby.hidden) chooseMode(); }
  let lbBack = null;   // al aceptar un desafío, «volver» lo cancela (promptNick)
  $('lbClose').addEventListener('click', () => {
    if (lbBack) { const f = lbBack; lbBack = null; f(); return; }
    lobby.hidden = true;
    if (!online && !started && !ended && modal.hidden) chooseMode();   // si todavía no hay partida, vuelve a la elección inicial
  });

  /* Los desafíos que nadie aceptó vencen a las 24 h: el que lo creó lo borra de la base al verlo vencido (no hay servidor
     que lo haga solo); mientras tanto las reglas no dejan entrar a nadie. */
  const inviteExpired = g => g && !g.guest && g.createdAt && srvNow() - g.createdAt > DAY;
  function dropGame(id, whole, g) {
    if (whole) db.ref('games/' + id).remove().catch(e => console.warn('borrar', e));   // solo un desafío propio sin aceptar
    if (whole && g && g.inviteTo) { db.ref('invites/' + g.inviteTo.uid + '/' + id).remove().catch(() => {}); untrackInvite(id); }
    return db.ref('users/' + me + '/labGames/' + id).remove();
  }
  /* «Partidas» (v1.61): agrupadas por lo que hay que hacer. Te toca (las que vencen antes, arriba), Esperando a tu rival
     (también los desafíos sin aceptar) y Terminadas (plegadas). Se toca la fila para abrirla; «⋯» abre sus acciones
     (agregar al rival como amigo, compartir el link, cancelar el desafío o quitar una terminada de la lista). */
  let lbGamesN = 0;
  const ICO = {
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>',
    more: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
    addUser: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="m16 6-4-4-4 4"/><path d="M12 2v13"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
    out: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg>',
    userX: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m17 8 5 5M22 8l-5 5"/></svg>'
  };
  // tipo de partida dicho corto, para la sala: «Blitz 3+2», «Rápida 10 min», «Por días · 1 día por jugada», «Sin límite de tiempo»
  const modeLabel = g => g.tc ? tcCat(g.tc) + ' ' + tcShort(g.tc) : g.perMove ? 'Por días · ' + plazoTxt(g.perMove) + ' por jugada' : 'Sin límite de tiempo';
  // estado de una partida para «Partidas» y su panel de acciones
  function gameInfo(id, g) {
    const myColor = g.white === me ? 'w' : g.black === me ? 'b' : null;
    const oppName = !g.guest ? null : (g.host.uid === me ? g.guest.name : g.host.name);
    const oppUid = !g.guest ? null : (g.host.uid === me ? g.guest.uid : g.host.uid);
    const tr = claimTimeout(id, g);   // si venció el plazo y nadie la cerró todavía, se cierra ahora
    const res = g.result || tr;
    let state, mine = false, late = false;
    if (!g.guest) state = (g.inviteTo ? 'Invitaste a ' + g.inviteTo.name : 'Nadie entró todavía') + (g.createdAt ? ' · vence en ' + leftTxt(g.createdAt + DAY - srvNow()) : '');
    else if (res) state = (res.winner === 'draw' ? 'Tablas' : (res.winner === myColor ? 'Ganaste' : 'Perdiste')) + (/^timeout/.test(res.reason) ? ' por tiempo' : '');
    else if (!g.started) { mine = myColor === 'w'; state = mine ? 'Tocá Comenzar' : 'Esperando que comience'; }
    else {
      mine = g.turn === myColor; state = mine ? 'Te toca' : 'Le toca';
      if (g.perMove && g.deadline) { const left = g.deadline - srvNow(); state += ' · ' + (mine ? 'vence en ' : 'tiene ') + leftTxt(left); late = mine && left < lateMs(g.perMove); }
    }
    const plies = g.guest ? (g.ply || 0) + (g.ply === 1 ? ' jugada' : ' jugadas') : '';
    const title = oppName || (g.inviteTo ? g.inviteTo.name : 'Desafío por link');
    return { myColor, oppName, oppUid, res, state, mine, late, title, plies };
  }
  function gameRow(id, g, I) {
    const li = document.createElement('li');
    li.className = I.mine ? 'mine' : !g.guest ? 'wait' : '';
    li.innerHTML = (g.guest || g.inviteTo ? '<span class="av"></span>' : '<span class="avLink">' + ICO.link + '</span>') + '<div class="who"><b></b><span></span></div>'
      + (g.perMove !== undefined || g.tc ? '<span class="tag"></span>' : '') + '<button class="dot3">' + ICO.more + '</button>';
    li.querySelector('b').textContent = I.title;
    if (g.guest) setAvatar(li.querySelector('.av'), oppPhotoOf(g), I.oppName);
    else if (g.inviteTo) setAvatar(li.querySelector('.av'), null, g.inviteTo.name);
    if (g.perMove !== undefined || g.tc) { const t = li.querySelector('.tag'); t.textContent = modeTag(g); t.title = modeTitle(g); }
    const sp = li.querySelector('.who span'); sp.textContent = I.state; if (I.mine) sp.className = I.late ? 'mine late' : 'mine';
    const more = li.querySelector('.dot3');
    more.setAttribute('aria-label', 'Más opciones: ' + I.title);
    more.addEventListener('click', e => { e.stopPropagation(); gameActions(id, g, I); });
    li.tabIndex = 0; li.setAttribute('role', 'button'); li.setAttribute('aria-label', 'Abrir: ' + I.title + ', ' + I.state);
    const open = () => { lobby.hidden = true; enterOnline(id); };
    li.addEventListener('click', open);
    li.addEventListener('keydown', e => { if (e.target === li && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(); } });
    return li;
  }
  async function listGames() {
    const idx = (await db.ref('users/' + me + '/labGames').once('value')).val() || {};
    const ids = Object.keys(idx).filter(labId).sort((a, b) => (idx[b].updatedAt || 0) - (idx[a].updatedAt || 0)).slice(0, 15);
    const all = await Promise.all(ids.map(id => db.ref('games/' + id).once('value').then(s => [id, s.val()])));
    all.forEach(([id, g]) => {
      if (!g || !g.host) dropGame(id, false);                              // ya no existe: se limpia el índice
      else if (inviteExpired(g) && g.host.uid === me) dropGame(id, true, g);   // desafío vencido
    });
    const games = all.filter(([, g]) => g && g.host && !inviteExpired(g)).map(([id, g]) => [id, g, gameInfo(id, g)]);
    // las que te tocan: las que vencen antes, arriba; el resto como venía, por la última novedad
    const mine = games.filter(x => !x[2].res && x[2].mine).sort((a, b) => (a[1].deadline || Infinity) - (b[1].deadline || Infinity));
    const wait = games.filter(x => !x[2].res && !x[2].mine), past = games.filter(x => x[2].res);
    const fill = (ul, L) => { ul.innerHTML = ''; L.forEach(([id, g, I]) => ul.appendChild(gameRow(id, g, I))); };
    fill($('lbMine'), mine); fill($('lbGames'), wait); fill($('lbPastList'), past);
    $('secMine').hidden = !mine.length; $('nMine').textContent = mine.length;
    $('secWait').hidden = !wait.length; $('nWait').textContent = wait.length;
    $('lbPast').hidden = !past.length; $('lbPastN').textContent = past.length;
    lbGamesN = games.length;
    fRender(true);
  }
  // panel de abajo genérico (Nueva partida, Tu cuenta, acciones)
  const sheet = $('sheet');
  function openSheet(label, build) {
    const body = sheet.querySelector('.shBody');
    body.innerHTML = '';
    sheet.querySelector('.shCard').setAttribute('aria-label', label);
    build(body);
    sheet.hidden = false;
    const f = body.querySelector('.primary') || body.querySelector('button');
    if (f) try { f.focus({ preventScroll: true }); } catch (_) {}
  }
  let sheetAfter = null;   // qué hacer al cerrar el panel (lo usa la cuenta abierta desde la pantalla inicial)
  function closeSheet() {
    if (sheet.hidden) return;
    sheet.hidden = true; sheet.querySelector('.shBody').innerHTML = '';
    const f = sheetAfter; sheetAfter = null; if (f) setTimeout(f, 0);
  }
  sheet.querySelector('.shBack').addEventListener('click', closeSheet);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });
  function shHead(body, title, sub, avInfo) {
    const h = document.createElement('div');
    h.className = 'shHead';
    h.innerHTML = (avInfo ? '<span class="av"></span>' : '') + '<div class="sub"></div><button class="iconBtn dim" aria-label="Cerrar">' + ICO.x + '</button>';
    const sb = h.querySelector('.sub');
    if (avInfo) { setAvatar(h.querySelector('.av'), avInfo.photo, avInfo.name); const b = document.createElement('b'); b.textContent = title; sb.appendChild(b); }
    else { const t = document.createElement('h2'); t.textContent = title; sb.appendChild(t); }
    (sub || []).forEach(x => { if (!x) return; const sp = document.createElement('span'); sp.textContent = x.t || x; if (x.c) sp.className = x.c; sb.appendChild(sp); });
    h.querySelector('.iconBtn').addEventListener('click', closeSheet);
    body.appendChild(h);
    return h;
  }
  function bigBtn(parent, label, fn, icon) {
    const b = document.createElement('button');
    b.className = 'primary big'; b.innerHTML = icon || ''; b.appendChild(document.createTextNode(label));
    b.addEventListener('click', fn);
    parent.appendChild(b);
    return b;
  }
  // botón de una lista de acciones; con sure: dos toques (el primero pide confirmar durante 5 s)
  function actBtn(list, icon, label, fn, opt = {}) {
    const b = document.createElement('button');
    b.innerHTML = icon; const sp = document.createElement('span'); sp.textContent = label; b.appendChild(sp);
    if (opt.danger) b.classList.add('danger');
    if (opt.disabled) b.disabled = true;
    let t = null;
    b.addEventListener('click', async () => {
      if (opt.sure && !b.classList.contains('sure')) {
        b.classList.add('sure'); sp.textContent = opt.sure;
        t = setTimeout(() => { b.classList.remove('sure'); sp.textContent = label; }, 5000);
        return;
      }
      clearTimeout(t); b.disabled = true;
      try { await fn(b, sp); } catch (e) { console.warn(e); $('lbMsg').textContent = 'No se pudo. Revisá tu conexión e intentá de nuevo.'; b.disabled = false; }
    });
    list.appendChild(b);
    return b;
  }
  function challengeMsg(id, g) {
    const url = location.href.split('#')[0] + '#' + id;
    return (getNick() || 'Un amigo') + ' te desafía a una partida ' + (g ? modeName(g) + ' ' : '') + 'de ChaskiBoom Battle Chess'
      + '. Aceptá entrando a este link (el desafío vence en 24 h): ' + url;
  }
  function gameActions(id, g, I) {
    openSheet('Partida: ' + I.title, body => {
      shHead(body, g.guest ? 'Contra ' + I.title : I.title, [modeLabel(g) + (I.plies ? ' · ' + I.plies : ''), { t: I.state, c: I.mine ? 'mine' : '' }],
        { photo: g.guest ? oppPhotoOf(g) : null, name: I.oppName || I.title });
      bigBtn(body, 'Abrir partida', () => { closeSheet(); lobby.hidden = true; enterOnline(id); });
      const list = document.createElement('div'); list.className = 'actList';
      if (I.oppUid && isReg()) {
        let hasUser = false;
        const b = actBtn(list, ICO.addUser, 'Agregar como amigo', async () => { await sendReq(I.oppUid); paint(); });
        const sp = b.querySelector('span');
        // solo si el rival es un jugador registrado (tiene @usuario) y ya se sabe que no es amigo
        const paint = () => {
          const r = rel(I.oppUid);
          b.hidden = !hasUser || !relKnown() || r === 'friend';
          sp.textContent = r === 'sent' ? 'Solicitud de amistad enviada' : r === 'in' ? 'Aceptar como amigo' : 'Agregar como amigo';
          b.disabled = r === 'sent';
        };
        paint(); fHook(b, paint);
        getProf(I.oppUid).then(p => { hasUser = !!p.user; paint(); });
      }
      if (!g.guest && g.host.uid === me && !g.inviteTo)
        actBtn(list, ICO.share, 'Compartir el link', () => {
          const msg = challengeMsg(id, g);
          if (navigator.share) return navigator.share({ title: 'ChaskiBoom Battle Chess', text: msg }).catch(() => {});
          if (navigator.clipboard) return navigator.clipboard.writeText(msg).then(() => { $('lbMsg').textContent = 'Mensaje con el link copiado.'; closeSheet(); });
        });
      if (!g.guest && g.host.uid === me)
        actBtn(list, ICO.trash, g.inviteTo ? 'Cancelar la invitación' : 'Cancelar el desafío', async () => {
          await dropGame(id, true, g); if (online && online.id === id) leaveOnline(); closeSheet(); listGames();
        }, { danger: true, sure: 'Tocá de nuevo para cancelarlo' });
      if (I.res)
        actBtn(list, ICO.trash, 'Quitar de la lista', async () => {
          await dropGame(id, false); if (online && online.id === id) leaveOnline(); closeSheet(); listGames();
        }, { danger: true, sure: 'Tocá de nuevo para quitarla' });
      if (list.children.length) body.appendChild(list);
    });
  }

  /* --- Nueva partida (v1.61): 1) tipo de partida; 2) contra quién: un amigo (se le manda la invitación) o cualquiera con un link --- */
  const MODES = { blitz: [['3+0', '3 min'], ['3+2', '3 + 2'], ['5+0', '5 min']], rapida: [['10+0', '10 min'], ['10+5', '10 + 5'], ['15+10', '15 + 10']],
                  dias: [['h1', '1 hora'], ['d1', '1 día'], ['d3', '3 días'], ['d0', 'Sin límite']] };
  const catOf = m => TCS[m] ? (TCS[m][0] < 10 ? 'blitz' : 'rapida') : 'dias';
  function modeDesc(m) {
    const d = modeData(m);
    if (d.tc) return (d.tc.base / 60000) + ' minutos para cada uno' + (d.tc.inc ? ' y ' + d.tc.inc / 1000 + ' segundos más por jugada' : '') + '. Si se te acaba el tiempo, perdés.';
    return d.perMove ? plazoTxt(d.perMove) + ' para cada jugada. Si se vence el plazo, perdés.' : 'Sin límite de tiempo: cada uno juega cuando puede.';
  }
  function openNewGame(friend) {
    let m = modePref, sel = friend && fr.friends[friend] ? friend : 'link';
    openSheet('Nueva partida', body => {
      shHead(body, 'Nueva partida');
      const s1 = document.createElement('section');
      s1.innerHTML = '<h3>1 · Tipo de partida</h3><div class="tTabs" role="tablist" aria-label="Tipo de partida"></div><div class="tOpts" role="group" aria-label="Duración"></div><p class="muted"></p>';
      const tabs = s1.querySelector('.tTabs'), opts = s1.querySelector('.tOpts'), desc = s1.querySelector('p');
      [['blitz', 'Blitz'], ['rapida', 'Rápida'], ['dias', 'Por días']].forEach(([k, t]) => {
        const b = document.createElement('button'); b.setAttribute('role', 'tab'); b.dataset.k = k; b.textContent = t;
        b.addEventListener('click', () => { if (catOf(m) !== k) { m = MODES[k].find(x => x[0] === modePref) ? modePref : MODES[k][k === 'dias' ? 1 : 0][0]; paint(); } });
        tabs.appendChild(b);
      });
      const paint = () => {
        const k = catOf(m);
        tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.k === k)));
        opts.innerHTML = ''; opts.style.setProperty('--n', MODES[k].length);
        MODES[k].forEach(([v, t]) => {
          const b = document.createElement('button'); b.textContent = t; b.setAttribute('aria-pressed', String(v === m));
          b.addEventListener('click', () => { m = v; paint(); });
          opts.appendChild(b);
        });
        desc.textContent = modeDesc(m);
      };
      body.appendChild(s1);
      const s2 = document.createElement('section');
      s2.innerHTML = '<h3>2 · ¿Contra quién?</h3><div class="rivals" role="radiogroup" aria-label="Rival"></div>';
      const rv = s2.querySelector('.rivals');
      const go = document.createElement('button');
      const label = () => { go.textContent = sel === 'link' ? 'Crear el link' : 'Invitar a ' + pName(sel); };
      const addRival = (val, name, sub, cls, avHtml, photo, on) => {
        const l = document.createElement('label');
        l.className = 'rival' + (cls ? ' ' + cls : '');
        l.innerHTML = '<input type="radio" name="rival">' + avHtml + '<span class="who"><b></b><span></span></span>';
        l.querySelector('b').textContent = name;
        const sp = l.querySelector('.who span'); sp.textContent = sub; if (on) sp.className = 'on';
        const av = l.querySelector('.av'); if (av) setAvatar(av, photo, name);
        const r = l.querySelector('input'); r.checked = sel === val;
        r.addEventListener('change', () => { if (r.checked) { sel = val; label(); } });
        rv.appendChild(l);
      };
      Object.keys(fr.friends).sort((a, b) => (fr.pres[b] ? 1 : 0) - (fr.pres[a] ? 1 : 0) || pName(a).localeCompare(pName(b))).forEach(f => {
        const p = fr.prof[f] || {};
        addRival(f, pName(f), fr.pres[f] ? 'En línea' : 'No está conectado', '', '<span class="avOn' + (fr.pres[f] ? ' yes' : '') + '"><span class="av"></span></span>', p.photo, fr.pres[f]);
      });
      addRival('link', 'Cualquiera, con un link', 'Se lo mandás por WhatsApp', 'link', '<span class="avLink">' + ICO.link + '</span>');
      if (!Object.keys(fr.friends).length) { const p = document.createElement('p'); p.className = 'muted'; p.textContent = 'Agregá amigos en la pestaña Amigos para invitarlos desde acá.'; s2.appendChild(p); }
      body.appendChild(s2);
      go.className = 'primary big';
      go.addEventListener('click', async () => {
        go.disabled = true;
        setModePref(m);
        try {
          if (sel === 'link') await createLinkGame(m);
          else await inviteFriend(sel);
          closeSheet();
        } catch (e) { console.error(e); $('lbMsg').textContent = 'No se pudo crear la partida. Revisá tu conexión e intentá de nuevo.'; closeSheet(); }
        go.disabled = false;
      });
      body.appendChild(go);
      paint(); label();
    });
  }
  $('lbNew').addEventListener('click', () => openNewGame());

  /* --- Tu cuenta (v1.61): apodo, @usuario (con aviso de si está libre) y salir --- */
  function openAccount(msg) { openSheet('Tu cuenta', body => buildAccount(body, msg)); }
  // inline: dentro de «Tu perfil» (no cierra nada al guardar; «Salir» va al pie, después de los amigos)
  function buildAccount(body, msg, inline) {
    const u = googleUser();
    {
      const hd = shHead(body, inline ? (getNick() || (u && gName(u)) || 'Tu cuenta') : 'Tu cuenta', [(u ? gName(u) || u.email : '') + ' · cuenta de Google'], { photo: myPhoto(), name: getNick() || (u && gName(u)) });
      if (inline) hd.querySelector('.iconBtn').remove();   // en el perfil no hay panel que cerrar
      const f = document.createElement('div');
      f.style.display = 'grid'; f.style.gap = '14px';
      f.innerHTML = '<label class="fld">Tu apodo · lo ve tu rival en las partidas<input id="acNick" maxlength="20" autocomplete="nickname"></label>'
        + '<label class="fld">Tu usuario · con este te buscan tus amigos<span class="uField"><span>@</span><input id="acUser" maxlength="20" autocapitalize="none" autocomplete="off" spellcheck="false"><span class="st"></span></span></label>'
        + '<p class="shMsg" role="alert"></p>';
      body.appendChild(f);
      const nk = f.querySelector('#acNick'), us = f.querySelector('#acUser'), st = f.querySelector('.st'), err = f.querySelector('.shMsg');
      nk.value = getNick(); us.value = fr.user || '';
      if (fr.user) {
        // definitivo: se muestra como texto (sin campo para escribir); el input queda fuera de la pantalla solo para la lógica de Guardar
        const lab = us.closest('label'), box = lab.querySelector('.uField');
        lab.firstChild.textContent = 'Tu usuario · con este te buscan tus amigos (definitivo)';
        const fx = document.createElement('div'); fx.className = 'uField fixed';
        fx.innerHTML = '<span>@</span><b></b>' + ICO.lock;
        fx.querySelector('b').textContent = fr.user;
        fx.title = 'El usuario es definitivo: no se puede cambiar';
        box.replaceWith(fx);
      }
      else us.closest('label').firstChild.textContent = 'Tu usuario · con este te buscan tus amigos. Elegilo bien: después no se puede cambiar';
      if (!fr.user) { us.placeholder = 'tu.usuario'; suggestUser().then(v => { if (!us.value) { us.value = v; check(); } }).catch(() => {}); }
      err.textContent = msg || '';
      let tChk = null, free = true;
      const say = (t, c) => { st.textContent = t; st.className = 'st' + (c ? ' ' + c : ''); };
      const check = () => {
        const v = us.value; clearTimeout(tChk);
        if (!v || v === fr.user) { say(''); free = true; return; }
        if (!USER_RE.test(v)) { say('3 a 20', 'bad'); free = false; return; }
        if (RESERVED_USER.test(v)) { say('Reservado', 'bad'); free = false; return; }
        say('…');
        tChk = setTimeout(() => db.ref('usernames/' + v).once('value').then(x => { if (us.value !== v) return; free = !x.exists() || x.val() === me; say(free ? 'Libre' : 'Ocupado', free ? 'ok' : 'bad'); }).catch(() => say('')), 350);
      };
      us.addEventListener('input', () => { const v = us.value.toLowerCase().replace(/[^a-z0-9._]/g, ''); if (v !== us.value) us.value = v; check(); });
      bigBtn(body, 'Guardar', async e => {
        const btn = e.currentTarget;
        const n = nk.value.trim().slice(0, 20), v = us.value.trim();
        if (!n) { err.textContent = 'Escribí un apodo para que tu rival sepa quién sos.'; nk.focus(); return; }
        if (v && !fr.user && !USER_RE.test(v)) { err.textContent = 'El usuario tiene que tener entre 3 y 20 caracteres: minúsculas, números, punto o guion bajo.'; us.focus(); return; }
        if (v && !fr.user && RESERVED_USER.test(v)) { err.textContent = '@' + v + ' está reservado. Probá con otro.'; us.focus(); return; }
        btn.disabled = true; err.textContent = '';
        try {
          if (n !== getNick()) setNick(n);
          if (v && !fr.user) {
            if ((await db.ref('usernames/' + v).once('value')).exists()) { err.textContent = '@' + v + ' ya está ocupado. Probá con otro.'; btn.disabled = false; return; }
            await saveUser(v);
          }
          if (inline) { buildProfileAcct('Guardado'); acctUI(); fRender(true); return; }
          closeSheet(); acctUI(); fRender(true);
        } catch (x) { console.warn(x); err.textContent = 'No se pudo guardar: puede que otro haya tomado @' + v + ' recién. Probá con otro.'; btn.disabled = false; }
      });
      const list = document.createElement('div'); list.className = 'actList';
      actBtn(list, ICO.out, 'Salir de la cuenta', () => signOutAcct(), { danger: true });
      (inline ? $('paneOut') : body).appendChild(list);
      if (msg && !inline) setTimeout(() => nk.focus(), 50);
      if (inline && msg) { err.textContent = msg; err.classList.add('ok'); }
    }
  }
  function buildProfileAcct(msg) {
    $('paneAcct').innerHTML = ''; $('paneOut').innerHTML = '';
    buildAccount($('paneAcct'), msg, true);
  }

  // el apodo se guarda al editarlo (no hace falta crear una partida)
  $('nick').addEventListener('change', () => { const n = $('nick').value.trim().slice(0, 20); if (n) setNick(n); });
  // el apodo se edita en «Tu cuenta» (v1.61); si no hay, se usa el primer nombre de Google
  function askNick() {
    let n = (getNick() || '').trim().slice(0, 20);
    if (!n) { try { n = (gName(fbApp.auth().currentUser).split(' ')[0] || '').slice(0, 20); } catch (_) {} if (n) setNick(n); }
    if (!n) { openAccount('Poné un apodo para que tu rival sepa quién sos.'); return null; }
    return n;
  }
  let lbJoining = false;
  // desafío por link para cualquiera (desde el panel «Nueva partida»)
  async function createLinkGame(m) {
    const name = askNick(); if (!name) return;
    await fbInit();
    const id = await createGame(name, modeData(m));
    enterOnline(id);
  }

  async function createGame(name, extra) {
    const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
    let id = 'lab-';
    for (const n of crypto.getRandomValues(new Uint8Array(12))) id += abc[n % abc.length];
    const host = { uid: me, name }, ph = myPhoto(); if (ph) host.photo = ph;   // la foto de Google, para que la vea el rival
    const data = Object.assign({ host, createdAt: NOW() }, extra || {});
    // las reglas dan permiso en clock/w y clock/b, no en clock: escribirlo como objeto daba PERMISSION_DENIED
    if (data.clock) { data['clock/w'] = data.clock.w; data['clock/b'] = data.clock.b; delete data.clock; }
    await db.ref('games/' + id).update(data);
    await db.ref('users/' + me + '/labGames/' + id).set({ updatedAt: NOW() });
    return id;
  }

  function showWaiting(id) {
    const url = location.href.split('#')[0] + '#' + id;
    const g = online && online.id === id && online.g;
    // el mensaje va entero en «text» (con el link al final): WhatsApp a veces descarta el texto si el link va aparte
    const msg = (getNick() || 'Un amigo') + ' te desafía a una partida ' + (g ? modeName(g) + ' ' : '') + 'de ChaskiBoom Battle Chess'
      + '. Aceptá entrando a este link (el desafío vence en 24 h): ' + url;
    $('lbLink').value = url;
    $('lbWaitTxt').textContent = g && g.inviteTo ? 'Le mandamos la invitación a ' + g.inviteTo.name + '. Cuando la acepte, se sortean los colores y empieza la partida. También podés mandarle el link.'
                                               : 'Mandale este link a tu amigo. Cuando entre, se sortean los colores y empieza la partida.';
    closeSheet();
    fTab('games');   // si se creó desde «Tu perfil» (Jugar con un amigo), la espera es de Online
    $('lbMain').hidden = true; $('lbJoin').hidden = true; $('lbWait').hidden = false; $('lbMsg').textContent = '';
    lobby.hidden = false;
    $('lbCopy').onclick = () => {
      const done = () => { $('lbMsg').textContent = 'Mensaje con el link copiado.'; };
      if (navigator.clipboard) navigator.clipboard.writeText(msg).then(done, () => { $('lbLink').select(); });
      else $('lbLink').select();
    };
    $('lbShare').onclick = () => {
      if (navigator.share) navigator.share({ title: 'ChaskiBoom Battle Chess', text: msg }).catch(() => {});
      else $('lbCopy').click();
    };
  }

  /* --- Entrar a una partida: crearla, unirse o retomarla --- */
  const waitIdle = () => new Promise(res => { const f = () => busy ? setTimeout(f, 100) : res(); f(); });
  async function enterOnline(id) {
    if (!labId(id)) { showModal('Enlace incorrecto', 'Usá un enlace generado desde ChaskiBoom-Lab.', [{label:'Volver al inicio',primary:true,onClick:chooseMode}]); return; }
    await waitIdle();   // si hay una animación en curso, se espera a que termine
    try { await fbInit(); }
    catch (e) { console.error(e); showModal('Sin conexión', 'No se pudo conectar con el servidor. Revisá tu conexión e intentá de nuevo.', [{ label: 'Entendido', primary: true, onClick: backHome }]); return; }
    if (!(await needGoogle())) { backHome(); return; }
    const ref = db.ref('games/' + id);
    const g = (await ref.once('value')).val();
    if (!g || !g.host) { dropInvite(id); showModal('Partida no encontrada', 'El link no corresponde a ninguna partida. Pedile a tu amigo que te lo mande de nuevo.', [{ label: 'Entendido', primary: true, onClick: openLobby }]); return; }
    const isHost = g.host.uid === me, isGuest = g.guest && g.guest.uid === me;
    if (!isHost && !isGuest) {
      if (inviteExpired(g) || g.guest) dropInvite(id);
      if (inviteExpired(g)) { showModal('Desafío vencido', 'Este desafío venció: duran 24 horas. Pedile a ' + (g.host.name || 'tu amigo') + ' que te mande uno nuevo.', [{ label: 'Entendido', primary: true, onClick: openLobby }]); return; }
      if (g.guest) { showModal('Partida completa', 'Esta partida ya tiene dos jugadores.', [{ label: 'Entendido', primary: true, onClick: openLobby }]); return; }
      let name = getNick();
      if (!name || g.perMove || g.tc) { name = await promptNick(g.host.name, g); if (!name) return; }
      // el primero que entra se queda con el lugar; el sorteo de colores lo hace quien se une
      const guest = { uid: me, name }, ph = myPhoto(); if (ph) guest.photo = ph;
      const tx = await ref.child('guest').transaction(cur => cur ? undefined : guest);
      if (!tx.committed) { dropInvite(id); showModal('Partida completa', 'Otra persona entró a esta partida antes que vos.', [{ label: 'Entendido', primary: true, onClick: openLobby }]); return; }
      const whiteUid = Math.random() < 0.5 ? g.host.uid : me;
      await ref.update({ white: whiteUid, black: whiteUid === me ? g.host.uid : me, turn: 'w', ply: 0 });
      await db.ref('users/' + me + '/labGames/' + id).set({ updatedAt: NOW() });
    }
    if (fr.inv[id]) dropInvite(id);   // invitación aceptada (o ya estaba adentro)
    startOnline(id, ref);
  }

  function promptNick(hostName, g) {
    const terms = g.tc ? 'Partida ' + modeName(g) + ': ' + (g.tc.base / 60000) + ' minutos para cada uno' + (g.tc.inc ? ' y ' + g.tc.inc / 1000 + ' segundos más por jugada' : '') + '. Si se te acaba el tiempo, perdés la partida.'
                : g.perMove ? 'Partida por días: ' + plazoTxt(g.perMove) + ' por jugada. Si se te vence el plazo, perdés la partida.' : '';
    return new Promise(res => {
      lbJoining = true;
      closeSheet();
      $('lbMain').hidden = true; $('lbWait').hidden = true; $('lbJoin').hidden = false;
      $('lbTitle').textContent = 'Desafío';
      $('lbJoinTitle').textContent = (hostName || 'Un amigo') + ' te desafía';
      $('lbTerms').hidden = !terms; $('lbTerms').textContent = terms;
      $('nick').value = getNick(); $('lbMsg').textContent = '';
      lobby.hidden = false;
      const restore = () => { lbJoining = false; lbBack = null; $('lbJoin').hidden = true; $('lbMain').hidden = false; $('lbTitle').textContent = 'Online'; $('lbJoinOk').onclick = null; };
      $('lbJoinOk').onclick = () => {
        const n = $('nick').value.trim().slice(0, 20);
        if (!n) { $('lbMsg').textContent = 'Escribí un apodo para que tu rival sepa quién sos.'; $('nick').focus(); return; }
        setNick(n); lobby.hidden = true; restore(); res(n);
      };
      lbBack = () => { lobby.hidden = true; restore(); res(null); };
    });
  }

  function leaveOnline() {
    if (!online) return;
    cancelConfirm(false);
    resetChat();
    online.ref.off();
    online.pres.remove().catch(() => {});
    online.pres.onDisconnect().cancel();
    online = null; queue.length = 0;
    document.body.classList.remove('online');
    history.replaceState(null, '', location.pathname + location.search);
    $('pTop').querySelector('.net').hidden = true;
    document.title = 'ChaskiBoom Battle Chess';
    syncWatch();
  }

  function startOnline(id, ref) {
    stopLesson();
    leaveOnline();
    resetChat();
    closeModal(); lobby.hidden = true;
    history.replaceState(null, '', '#' + id);
    vsCpu = false;
    syncTutorMenu();
    $('mcpu').setAttribute('aria-pressed', 'false'); $('mon').setAttribute('aria-pressed', 'true');
    const pres = db.ref('games/' + id + '/online/' + me);
    pres.set(true); pres.onDisconnect().remove();
    gameSerial++;
    document.body.classList.add('online');
    online = { id, ref, pres, applied: 0, loaded: false, color: null, myName: getNick(), oppName: '', offerShown: false, rematchShown: false, lastDecline: undefined, lastIdx: null };
    // estado inicial vacío hasta que llegue la partida
    chess.reset(); ended = null; started = false; selected = null; targets = []; lastMove = null; viewPos = null; viewLast = null;
    premove = null; preSel = null; preTargets = [];
    clearAnalysis();
    times.w = times.b = 0; queue.length = 0;
    hideArrows();
    ref.on('value', s => onGame(s.val()));
    syncWatch();   // la partida abierta deja de vigilarse aparte; la anterior pasa a vigilarse
  }

  function onGame(g) {
    if (!online || !g) return;
    online.g = g;
    // ¿todavía no entró el rival?
    if (!g.white) {
      if (g.host.uid === me) { showWaiting(online.id); online.waiting = true; trackInvite(online.id, g); }
      caption('Esperando que tu amigo entre a la partida');
      return;
    }
    if (!lobby.hidden && !$('lbWait').hidden) lobby.hidden = true;
    const color = g.white === me ? 'w' : 'b';
    const host = g.host.uid === me;
    online.myName = host ? g.host.name : g.guest.name;
    online.oppName = host ? g.guest.name : g.host.name;
    online.oppUid = host ? g.guest.uid : g.host.uid;
    const moves = g.moves ? Object.keys(g.moves).map(Number).sort((a, b) => a - b).map(k => g.moves[k]) : [];
    if (online.waiting) { online.waiting = false; news('¡' + online.oppName + ' aceptó el desafío!', { sound: true }); }

    // Primera vez: se arma la posición de golpe, sin animaciones (también al retomar una partida)
    if (!online.loaded) {
      online.loaded = true;
      localColor = color; setFlip(false);
      chess.reset();
      moves.forEach(m => chess.move({ from: m.from, to: m.to, promotion: m.promo || 'q' }));
      online.applied = moves.length;
      const h = chess.history({ verbose: true });
      lastMove = h.length ? { from: h[h.length - 1].from, to: h[h.length - 1].to } : null;
      if (g.times) { times.w = g.times.w || 0; times.b = g.times.b || 0; }
      started = !!g.started;
      build2D();
      render2D();
      drawMarks(); updateHist(); updateStatus(); layout();
      replayLast();   // correspondencia: se repite la última jugada para ver qué fue lo último
      if (!started) caption(color === 'w' ? 'Te tocaron ' + art('w') + '. Tocá Comenzar' : 'Te tocaron ' + art('b') + '. Esperando que ' + online.oppName + ' comience');
    }

    // Cartel de inicio: lo toca quien juega con blancas
    if (!g.started && !g.result) {
      if (color === 'w' && modal.hidden) showModal('Partida contra ' + online.oppName, 'Te tocaron ' + art('w') + ': movés primero. '
          + (g.tc ? 'Partida ' + modeName(g) + ': ' + (g.tc.base / 60000) + ' min para cada uno' + (g.tc.inc ? ' y ' + g.tc.inc / 1000 + ' s más por jugada' : '') + '. El reloj arranca después de la primera jugada de cada uno; la primera hay que hacerla en 30 s.'
            : g.perMove ? 'Cada uno tiene ' + plazoTxt(g.perMove) + ' por jugada; si se vence el plazo, se pierde la partida.' : 'Los relojes arrancan al comenzar.'),
        [{ label: 'Comenzar', primary: true, onClick: () => { audioInit(); online.ref.update(g.tc ? { started: true, lastMoveAt: NOW() } : g.perMove ? { started: true, deadline: srvNow() + g.perMove } : { started: true }); } }]);
      if (color === 'b') caption('Te tocaron ' + art('b') + '. Esperando que ' + online.oppName + ' toque Comenzar');
    }
    if (g.started && !started && online.loaded && color === 'b') news(online.oppName + ' comenzó la partida');
    if (g.started && !started) { started = true; clockLast = performance.now(); if (!modal.hidden && $('mTitle').textContent.startsWith('Partida contra')) closeModal(); updateStatus(); }

    // Jugadas nuevas del rival: a la cola, se reproducen con animación
    const before = online.applied + queue.length;
    for (let i = before; i < moves.length; i++) queue.push(moves[i]);
    // la última jugada es del rival (las jugadas pares son de las blancas)
    if (moves.length > before && ((moves.length - 1) % 2 === 0 ? 'w' : 'b') !== color && !g.result) news('¡Tu turno! ' + online.oppName + ' ya jugó', { quiet: !g.tc });   // con reloj suena el aviso: tu tiempo ya corre
    pumpQueue();

    // Ofertas de tablas
    if (g.drawOffer && g.drawOffer !== localColor && !online.offerShown && !ended) {
      online.offerShown = true;
      news(online.oppName + ' ofrece tablas', { banner: false });
      showModal('Oferta de tablas', online.oppName + ' ofrece tablas. ¿Aceptás?', [
        { label: 'Aceptar tablas', primary: true, onClick: () => endGame('draw', 'agreed') },
        { label: 'Rechazar', onClick: () => online && online.ref.update({ drawOffer: null, drawDeclined: NOW() }) }
      ]);
    }
    if (!g.drawOffer) online.offerShown = false;
    const declined = online.lastDecline !== undefined && g.drawDeclined && g.drawDeclined !== online.lastDecline;
    online.lastDecline = g.drawDeclined || null;
    if (g.drawOffer === localColor && !online.myOffer && !ended) { online.myOffer = true; setDrawBtn(); }   // partida abierta con una oferta propia pendiente
    if (online.myOffer === true && g.drawOffer !== localColor && !g.result && !ended) {
      // la oferta propia se fue: la rechazó o jugó sin contestar (jugar equivale a rechazarla)
      online.myOffer = false; setDrawBtn();
      const t = online.oppName + (declined ? ' rechazó las tablas' : ' siguió jugando: no aceptó las tablas');
      drawNote(t, true); caption(t);
    } else if (declined) caption(online.oppName + ' rechazó las tablas');

    claimTimeout(online.id, g);

    // Resultado (jaque mate, abandono o tablas): cada dispositivo muestra su propio cartel
    if (g.result && !ended && !queue.length && !busy) endGame(g.result.winner, g.result.reason, { remote: true });

    // Revancha propuesta por el rival
    if (g.rematch && g.rematch.by !== me && !online.rematchShown) {
      online.rematchShown = true;
      news(online.oppName + ' propone la revancha', { banner: false });
      showModal('Revancha', online.oppName + ' propone la revancha.', [
        { label: 'Aceptar', primary: true, onClick: () => enterOnline(g.rematch.id) },
        { label: 'No, gracias' }
      ]);
    }

    // Conexión del rival
    const net = $('pTop').querySelector('.net');
    net.hidden = false;
    const oppOn = !!(g.online && g.online[online.oppUid]);
    net.classList.toggle('on', oppOn);
    net.title = oppOn ? online.oppName + ' está en línea' : online.oppName + ' no está conectado';
    if (g.lastMoveAt && g.lastMoveAt !== online.lastIdx) {
      online.lastIdx = g.lastMoveAt;
      db.ref('users/' + me + '/labGames/' + online.id + '/updatedAt').set(g.lastMoveAt).catch(() => {});
    }
    $('chatTitle').textContent = 'Chat con ' + online.oppName;
    onChat(g.chat);
    updatePlayers();
    notifyTurn();
  }

  /* Con reloj: si el rival se desconecta y no vuelve en 40 s, pierde (como en chess.com): la victoria se registra sola.
     La conexión es la presencia games/<código>/online/<uid>, que Firebase borra cuando se corta (también al minimizar
     el navegador en el celular). Si vuelve antes, no pasa nada. */
  function checkGone(g) {
    if (!online || !g.started || g.result || ended || (g.ply || 0) < 2 || !online.oppUid) return;
    const on = !!(g.online && g.online[online.oppUid]);
    if (on) {
      if (online.goneAt) { online.goneAt = 0; caption(online.oppName + ' volvió'); }
      return;
    }
    if (!online.goneAt) {
      online.goneAt = Date.now();
      caption(online.oppName + ' se desconectó: si no vuelve en ' + GONE_MS / 1000 + ' s, ganás la partida');
      return;
    }
    if (Date.now() - online.goneAt < GONE_MS) return;
    online.goneAt = 0;
    endGame(localColor, 'left');
  }

  // Reproduce, de a una, las jugadas recibidas (espera a que termine cada animación)
  function pumpQueue() {
    if (!online || busy || !queue.length) {
      if (online && !queue.length && !busy && online.g && online.g.result && !ended) endGame(online.g.result.winner, online.g.result.reason, { remote: true });
      return;
    }
    const m = queue.shift();
    online.applied++;
    online.replayOnShow = document.hidden && isCorr();   // jugó con la página oculta: se repite al volver
    if (online.g && online.g.times) times[opp(localColor)] = online.g.times[opp(localColor)] || times[opp(localColor)];
    play_move(m.from, m.to, { remote: true });
  }

  // Correspondencia: si el rival jugó mientras la página estaba oculta, al volver se repite su jugada
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !online || !online.replayOnShow) return;
    online.replayOnShow = false;
    replayLast(700);
  });

  function sendMove(mv) {
    if (!online) return;
    const n = chess.history().length - 1;
    online.applied = n + 1;
    const upd = {};
    upd['moves/' + n] = { from: mv.from, to: mv.to, promo: mv.promotion || null, san: mv.san };
    upd.ply = n + 1;
    upd.turn = chess.turn();
    upd.fen = chess.fen();
    upd['times/' + mv.color] = Math.round(times[mv.color]);
    upd.lastMoveAt = NOW();
    const pm = online.g && online.g.perMove, G = online.g;
    // jugar rechaza la oferta del rival; la propia sigue en pie (antes ofrecer y mover la borraba al instante, v1.71)
    if (!G || G.drawOffer !== mv.color) upd.drawOffer = null;
    if (pm) upd.deadline = srvNow() + pm;
    if (G && G.tc && n >= 2) upd['clock/' + mv.color] = Math.max(0, Math.round(clockLeft(G, mv.color) + G.tc.inc));
    online.ref.update(upd).catch(e => { console.error(e); caption('No se pudo enviar la jugada. Revisá tu conexión.'); });
    if (pm && !chess.game_over()) offerWhatsApp(pm);
  }

  // Después de jugar en una partida con plazo: aviso arriba con un botón que abre WhatsApp con el link de la partida
  function offerWhatsApp(pm) {
    const o = online, name = o.oppName || 'tu rival';
    const url = location.href.split('#')[0] + '#' + o.id;
    const txt = 'Te toca en ChaskiBoom Battle Chess. Tenés ' + plazoTxt(pm) + ' para jugar: ' + url;
    // v1.63: afuera del tablero y solo 3 s (antes 15 s, tapando el tablero)
    showOther(o.id, 'Jugaste. ¿Le avisás a ' + name + '?', true, { raw: true, silent: true, out: true, ms: 3000, go: 'Avisar por WhatsApp',
      act: () => { window.open('https://wa.me/?text=' + encodeURIComponent(txt), '_blank', 'noopener'); } });
  }

  async function offerRematch() {
    if (!online) return;
    const prev = online;
    try {
      const id = await createGame(prev.myName, gameMode(prev.g || {}));
      await prev.ref.update({ rematch: { id, by: me } });
      startOnline(id, db.ref('games/' + id));
      caption('Revancha propuesta. Esperando que ' + prev.oppName + ' acepte');
    } catch (e) { console.error(e); caption('No se pudo crear la revancha'); }
  }

  // Aviso en la pestaña cuando es tu turno (o pasó algo) y estás mirando otra cosa
  function notifyTurn() {
    const mine = online && started && !ended && chess.turn() === localColor;
    document.title = document.hidden && awayNews ? '⚔ ' + awayNews + ' · ChaskiBoom'
      : document.hidden && chatAway ? '💬 ' + chatAway + ' te escribió · ChaskiBoom'
      : mine && document.hidden ? '¡Tu turno! · ChaskiBoom' : 'ChaskiBoom Battle Chess';
  }
  document.addEventListener('visibilitychange', notifyTurn);

  /* --- Novedades de la partida online mientras la página estaba minimizada, en otra pestaña o con el celular bloqueado ---
     En PC llegan aunque la pestaña esté oculta: cambia el título y suena. En el celular la página se congela y las
     novedades llegan recién al volver (cuando Firebase se reconecta), así que lo que llega hasta 20 s después de
     volver también se avisa con un cartel, sonido y vibración. */
  let hiddenAt = document.hidden ? performance.now() : 0, backAt = -1e9, awayNews = null, awayBanner = false, awayMs = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = performance.now(); return; }
    if (performance.now() - hiddenAt > 3000) backAt = performance.now();   // volvió después de un rato afuera
    if (awayNews) { const t = awayNews, b = awayBanner, q = awayQuiet; awayNews = null; showNews(t, b, q, awayMs); }
  });
  // opt.banner: false = solo título, sonido y vibración (cuando ya hay un cartel con botones); opt.sound: suena aunque esté mirando;
  // opt.quiet: sin el «pin» (las jugadas del rival ya tienen su propio sonido de movimiento)
  let awayQuiet = false;
  function news(text, opt = {}) {
    const banner = opt.banner !== false, quiet = !!opt.quiet;
    if (!opt.ms && isTimed()) opt = Object.assign({}, opt, { ms: 1500 });   // con reloj, el cartel tapa el tablero: corto
    if (document.hidden) { awayNews = text; awayBanner = banner; awayQuiet = quiet; awayMs = opt.ms || 0; notifyTurn(); if (!quiet) sfx('check', 0, { exact: true }); return; }
    if (performance.now() - backAt < 20000) { backAt = -1e9; showNews(text, banner, quiet, opt.ms); }
    else if (opt.sound) sfx('check', 0, { exact: true });
  }
  /* En el celular, con la app en segundo plano el sistema corta la conexión y Firebase puede seguir creyéndose conectado
     un buen rato: las escuchas no reciben nada y el aviso de «te toca» no aparecía hasta entrar a Online. Al volver
     después de más de 10 s se fuerza la reconexión, que vuelve a traer el estado de todas las partidas escuchadas. */
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !db || performance.now() - hiddenAt < 10000) return;
    try { db.goOffline(); db.goOnline(); } catch (e) { console.error(e); }
  });
  // ms: cuánto dura el cartel (5 s; en las partidas con reloj, 1,5 s)
  function showNews(text, banner, quiet, ms) {
    if (banner) showTaunt({ name: 'ChaskiBoom', text }, { ms: ms || 5000, vol: 1, silent: quiet, out: true });
    else if (!quiet) sfx('check', 0, { exact: true });
    try { if (navigator.vibrate) navigator.vibrate([150, 80, 150]); } catch (_) {}
  }

  /* --- Vigía de las otras partidas online ---
     Escucha tus partidas en curso que no están abiertas (las 15 más recientes de index users/<uid>/labGames) y avisa cuando
     en alguna aceptan el desafío, comienzan, juegan, ofrecen tablas, proponen revancha o termina.
     El aviso queda arriba con un botón para pasar a esa partida. Las terminadas se dejan de escuchar. */
  const watch = { uid: null, idx: null, list: null, games: {}, done: new Set() };   // games[id] = { ref, cb, prev }
  function watchAll() {
    if (!db || !me || watch.uid === me) return;
    if (watch.idx) watch.idx.off();
    Object.keys(watch.games).forEach(unwatchGame);
    watch.done.clear(); watch.list = null;
    watch.uid = me;
    watch.idx = db.ref('users/' + me + '/labGames');
    watch.idx.on('value', s => { watch.list = labGames(s.val()); syncWatch(); });
  }
  function syncWatch() {
    if (!watch.list) return;
    const L = watch.list;
    const ids = Object.keys(L).sort((a, b) => (L[b].updatedAt || 0) - (L[a].updatedAt || 0)).slice(0, 15)
      .filter(id => !watch.done.has(id) && !(online && online.id === id));
    Object.keys(watch.games).forEach(id => { if (!ids.includes(id)) unwatchGame(id); });
    ids.forEach(id => { if (!watch.games[id]) watchGame(id); });
    turnSummary();
  }

  /* --- Resumen al abrir la app (o al volver después de un rato): «Te toca en 2 partidas · una vence en 4 h».
     Cuenta las partidas vigiladas (no la abierta) donde te toca mover o comenzar; espera a tenerlas todas leídas.
     «Ver partida» lleva a la que vence primero. En rojo si alguna vence en menos de 12 h. */
  // partidas vigiladas (no la abierta) en las que te toca mover o comenzar, la que vence primero adelante
  function pendingGames() {
    return Object.keys(watch.games).map(id => [id, watch.games[id].prev]).filter(([id, g]) => {
      if (!g || !g.white || g.result || timeoutResult(g) || (online && online.id === id)) return false;
      const c = g.white === me ? 'w' : 'b';
      return g.started ? g.turn === c : c === 'w';
    }).sort((a, b) => (a[1].deadline || Infinity) - (b[1].deadline || Infinity));
  }
  function updatePending() {
    let L = [], nv = [];
    try { if (watch.list) L = pendingGames(); nv = fNews(); } catch (_) { return; }   // todavía no arrancó la parte online
    const n = L.length + nv.length;
    [$('monBadge'), $('homeBadge'), homeEl.querySelector('#homeOnBadge'), homeEl.querySelector('#acctBadge')].forEach(bd => { bd.hidden = !n; bd.textContent = n; });
    const gt = L.length ? 'Te toca en ' + L.length + (L.length === 1 ? ' partida online' : ' partidas online') : '';
    const ft = nv.length === 1 ? nv[0] : nv.length ? nv.length + ' novedades de tus amigos' : '';
    $('mon').title = [gt, ft].filter(Boolean).join(' · ');
    pendEl.hidden = !n;
    pendEl.classList.remove('late');
    if (!n) return;
    let t = '';
    if (L.length) {
      const [, g] = L[0], left = g.deadline ? g.deadline - srvNow() : null;
      const rival = (g.host.uid === me ? g.guest && g.guest.name : g.host.name) || 'tu rival';
      t = L.length === 1 ? 'Te toca en la partida contra ' + rival : 'Te toca en ' + L.length + ' partidas online';
      if (left !== null) t += ' · ' + (L.length === 1 ? 'vence' : 'una vence') + ' en ' + leftTxt(left);
      pendEl.classList.toggle('late', left !== null && left < lateMs(g.perMove));
    }
    pendEl.querySelector('.t').textContent = [t, ft].filter(Boolean).join(' · ');
  }
  setInterval(updatePending, 60000);   // el tiempo que queda

  let summaryDue = true;
  function turnSummary() {
    updatePending();
    if (!summaryDue || !watch.list) return;
    const ws = Object.keys(watch.games).map(id => [id, watch.games[id].prev]);
    if (ws.some(([, g]) => !g)) return;   // todavía faltan leer
    if (!$('loading').hidden) { setTimeout(turnSummary, 1000); return; }
    summaryDue = false;
    const L = ws.filter(([id, g]) => {
      if (!g.white || g.result || timeoutResult(g) || (online && online.id === id)) return false;
      const c = g.white === me ? 'w' : 'b';
      return g.started ? g.turn === c : c === 'w';
    }).sort((a, b) => (a[1].deadline || Infinity) - (b[1].deadline || Infinity));
    if (!L.length) return;
    const [id, g] = L[0], left = g.deadline ? g.deadline - srvNow() : null;
    const rival = (g.host.uid === me ? g.guest && g.guest.name : g.host.name) || 'tu rival';
    let t = L.length === 1 ? 'Te toca en la partida contra ' + rival : 'Te toca en ' + L.length + ' partidas';
    if (left !== null) t += ' · ' + (L.length === 1 ? 'vence' : 'una vence') + ' en ' + leftTxt(left);
    if (pendEl.isConnected && !modal.hidden) return;   // la pantalla inicial ya lo muestra fijo
    showOther(id, t, false, { raw: true, late: left !== null && left < lateMs(g.perMove) });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (performance.now() - hiddenAt > 60000) { summaryDue = true; setTimeout(turnSummary, 1500); }   // después de un rato afuera
  });
  function watchGame(id) {
    const w = { ref: db.ref('games/' + id), prev: null };
    w.cb = s => {
      const g = s.val();
      if (!g || !g.host) { w.prev = w.prev || {}; watch.done.add(id); unwatchGame(id); turnSummary(); return; }
      if (inviteExpired(g)) { if (g.host.uid === me) dropGame(id, true, g); watch.done.add(id); unwatchGame(id); turnSummary(); return; }
      const prev = w.prev; w.prev = g;
      if (g.inviteTo && !g.guest && g.host.uid === me) trackInvite(id, g); else untrackInvite(id);
      if (prev) otherNews(id, prev, g);            // la primera lectura es la referencia, no avisa
      else claimTimeout(id, g);
      if (g.result) { watch.done.add(id); unwatchGame(id); }
      turnSummary();
    };
    w.ref.on('value', w.cb);
    watch.games[id] = w;
  }
  // off con el callback: la partida abierta escucha la misma ruta y no hay que cortarle su escucha
  function unwatchGame(id) { const w = watch.games[id]; if (!w) return; w.ref.off('value', w.cb); delete watch.games[id]; }
  function otherNews(id, p, g) {
    if (online && online.id === id) return;
    const host = g.host.uid === me, myColor = g.white === me ? 'w' : g.black === me ? 'b' : null;
    const opp = (host ? g.guest && g.guest.name : g.host.name) || 'Tu rival';
    let t = null;
    if (!p.white && g.white && host) t = '¡' + opp + ' aceptó el desafío!';
    else if (g.result && !p.result) t = (g.result.winner === 'draw' ? 'Tablas con ' + opp : g.result.winner === myColor ? '¡Le ganaste a ' + opp + '!' : 'Perdiste contra ' + opp) + (/^timeout/.test(g.result.reason) ? ' por tiempo' : '');
    else if (g.rematch && !p.rematch && g.rematch.by !== me) t = opp + ' propone la revancha';
    else if (g.drawOffer && !p.drawOffer && g.drawOffer !== myColor) t = opp + ' ofrece tablas';
    else if (g.started && !p.started && myColor === 'b') t = opp + ' comenzó la partida';
    else if ((g.ply || 0) > (p.ply || 0) && g.turn === myColor) t = opp + ' jugó: te toca';
    if (t) showOther(id, t, /jugó: te toca$/.test(t));
  }
  let otherTimer = null, otherId = null, otherAct = null;
  // opt.raw: el texto va tal cual (sin «en otra partida»); opt.go / opt.act: otro botón y su acción; opt.late: en rojo; opt.silent: sin sonido
  function showOther(id, text, soft, opt = {}) {
    const el = $('other');
    otherId = id; otherAct = opt.act || null;
    el.querySelector('.txt').textContent = opt.raw ? text : text + ' (en otra partida)';
    el.querySelector('.go').textContent = opt.go || 'Ver partida';
    el.classList.toggle('late', !!opt.late);
    el.hidden = false;
    // opt.out: afuera del tablero, como el cartel de confirmar (si no entra, arriba como siempre)
    el.classList.remove('out'); el.style.left = el.style.top = el.style.width = '';
    if (opt.out) { el.classList.add('out'); if (!placeOutside(el, 520)) { el.classList.remove('out'); el.style.left = el.style.top = el.style.width = ''; } }
    void el.offsetWidth; el.classList.add('show');
    clearTimeout(otherTimer); otherTimer = null;
    if (opt.silent) { otherTimer = setTimeout(hideOther, opt.ms || 15000); return; }
    sfx('check', 0, soft ? { exact: true, vol: 0.35, rate: 1.4 } : { exact: true });   // jugada en otra partida: el sonido suave
    if (document.hidden) { awayNews = text; awayBanner = false; notifyTurn(); }
    else { otherTimer = setTimeout(hideOther, 15000); try { if (navigator.vibrate) navigator.vibrate([150, 80, 150]); } catch (_) {} }
  }
  function hideOther() {
    clearTimeout(otherTimer); otherTimer = null;
    const el = $('other'); el.classList.remove('show');
    setTimeout(() => { if (!el.classList.contains('show')) el.hidden = true; }, 220);
  }
  // si el aviso llegó con la página oculta, sus 15 s cuentan recién al volver
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('other').hidden && !otherTimer) otherTimer = setTimeout(hideOther, 15000); });
  $('other').querySelector('.x').addEventListener('click', hideOther);
  $('other').querySelector('.go').addEventListener('click', () => {
    hideOther();
    if (otherAct) { const f = otherAct; otherAct = null; f(); return; }
    if (otherId && !(online && online.id === otherId)) { closeModal(); lobby.hidden = true; enterOnline(otherId); }
  });

  /* ---------- Amigos (v1.58) ----------
     Solo entre jugadores registrados (cuenta de Google): las reglas lo verifican con auth.token.email_verified, porque los
     anónimos no tienen email. Datos:
       profiles/<uid> = { user, nick, photo }   lo que ven los demás (el email nunca)
       usernames/<usuario> = uid               único: lo garantizan las reglas; se busca por prefijo
       emailIndex/<email con ',' por '.'> = uid  solo lo encuentra quien ya sabe el email (no se puede listar)
       friends/<uid>/<amigo> = { since }       amistad mutua (la escribe entera quien acepta la solicitud)
       requests/<para>/<de> = { at }           solicitud pendiente; users/<uid>/sent/<para> la recuerda quien la mandó
       invites/<para>/<código> = { from, at }  invitación a un desafío normal (la partida lleva inviteTo); vence a las 24 h
       presence/<uid> = true                    en línea (onDisconnect la borra); solo la ven tus amigos
     El desafío por link sigue igual para quien no es amigo. */
  const fr = { uid: null, refs: [], friends: {}, reqIn: {}, sent: {}, inv: {}, invGame: {}, prof: {}, profP: {}, pres: {}, presRefs: {}, sentRefs: {},
               out: {}, user: undefined, loaded: {}, asked: false, tab: 'games', found: null, removing: {}, hooks: [], last: {}, lastRefs: {}, seenAt: {} };
  const USER_RE = /^[a-z0-9._]{3,20}$/;
  const RESERVED_USER = /^(admin|administrador|administrator|chaskiboom|chaskibum|soporte|support|ayuda|help|moderador|moderator|mod|staff|sistema|system|oficial|official|root)$/;
  const isReg = () => !!(db && me && googleUser());
  const emailKey = e => { if (!e) return null; const k = String(e).trim().toLowerCase(); return /[#$\[\]\/\s]/.test(k) ? null : k.replace(/\./g, ','); };
  const rel = uid => fr.friends[uid] ? 'friend' : fr.sent[uid] ? 'sent' : fr.reqIn[uid] ? 'in' : 'none';
  const pName = uid => { const p = fr.prof[uid] || {}; return p.nick || (p.user ? '@' + p.user : 'Tu amigo'); };
  // la relación con alguien se conoce recién cuando llegaron amigos, solicitudes recibidas y enviadas
  const relKnown = () => !!(fr.uid && fr.loaded.friends && fr.loaded.req && fr.loaded.sent);
  /* botones sueltos que dependen de la relación (cartel de fin, «⋯» de una partida): se repintan en cada cambio.
     Antes se decidían una sola vez al dibujarse y, si la lista de amigos no había llegado, ofrecían agregar a un amigo. */
  function fHook(el, fn) { fr.hooks.push({ el, fn, t: Date.now() }); }
  function fRunHooks() {
    fr.hooks = fr.hooks.filter(h => {
      if (h.el.isConnected) h.seen = true; else if (h.seen || Date.now() - h.t > 60000) return false;
      try { h.fn(); } catch (e) { console.warn('amigos', e); }
      return true;
    });
  }
  /* Registro de altas y bajas de amigos en users/<uid>/fLog (para averiguar quién quitó a quién).
     En la consola: verAmigosLog() */
  function fLog(f, how) {
    if (!db || !me) return;
    db.ref('users/' + me + '/fLog').push({ f, how, at: NOW(), ver: $('ver').textContent, build: BUILD, dev: navigator.userAgent.slice(0, 120) }).catch(() => {});
  }
  window.verAmigosLog = async () => {
    if (!db || !me) return console.log('Sin sesión');
    const L = Object.values((await db.ref('users/' + me + '/fLog').once('value')).val() || {});
    if (!L.length) return console.log('Sin registros de amigos todavía (empieza a anotar desde esta versión).');
    await Promise.all(L.map(e => getProf(e.f)));
    console.table(L.map(e => ({ cuando: new Date(e.at).toLocaleString(), amigo: pName(e.f), uid: e.f, que: e.how, version: e.ver, dispositivo: e.dev })));
  };
  const fKey = () => 'chaskiboom-lab.friends.' + me;
  function fListen(path, cb) { const r = db.ref(path); r.on('value', cb, e => console.warn(path, e)); fr.refs.push([r, cb]); }

  function fStart() {
    if (!isReg() || fr.uid === me) return;
    fStop();
    fr.uid = me;
    const u = fbApp.auth().currentUser;
    // perfil público: apodo y foto (el usuario lo pone askUser)
    const pub = {}, n = getNick() || (gName(u).split(' ')[0] || '');
    if (n) pub.nick = n.slice(0, 20);
    const ph = myPhoto(); if (ph) pub.photo = ph;
    if (Object.keys(pub).length) db.ref('profiles/' + me).update(pub).catch(e => console.warn('perfil', e));
    const ek = emailKey(u.email); if (ek) db.ref('emailIndex/' + ek).set(me).catch(e => console.warn('email', e));
    fPresence();
    fListen('profiles/' + me + '/user', s => { fr.user = s.val() || null; fRender(); });
    fListen('users/' + me + '/chatSeen', s => { fr.seenAt = s.val() || {}; fRender(); });
    fListen('friends/' + me, s => {
      const prev = fr.friends, first = !fr.loaded.friends;
      fr.friends = s.val() || {};
      let seen = {};
      try { seen = JSON.parse(localStorage.getItem(fKey()) || '{}') || {}; } catch (_) {}
      Object.keys(first ? seen : prev).forEach(f => {
        if (fr.friends[f]) return;
        if (fr.removing[f]) { delete fr.removing[f]; return; }
        fLog(f, first ? 'ya no era amigo al abrir (lo vi como amigo el ' + new Date(seen[f]).toLocaleString() + ')' : 'desapareció de la lista (no lo quité yo)');
      });
      if (!first) Object.keys(fr.friends).forEach(f => { if (!prev[f]) fLog(f, 'pasó a ser amigo'); });
      const keep = {}; Object.keys(fr.friends).forEach(f => keep[f] = Date.now());
      try { localStorage.setItem(fKey(), JSON.stringify(keep)); } catch (_) {}
      Object.keys(fr.presRefs).forEach(f => { if (!fr.friends[f]) { fr.presRefs[f].r.off('value', fr.presRefs[f].cb); delete fr.presRefs[f]; delete fr.pres[f]; } });
      Object.keys(fr.lastRefs).forEach(f => { if (!fr.friends[f]) { fr.lastRefs[f].r.off('value', fr.lastRefs[f].cb); delete fr.lastRefs[f]; delete fr.last[f]; } });
      Object.keys(fr.friends).forEach(f => {
        if (!fr.presRefs[f]) {
          const r = db.ref('presence/' + f), cb = x => { fr.pres[f] = !!x.val(); fRender(); };
          r.on('value', cb, () => {}); fr.presRefs[f] = { r, cb };
        }
        if (!fr.lastRefs[f]) {   // último mensaje de la conversación: para el número de no leídos y el aviso
          let first = true;
          const r = db.ref('chats/' + pairId(f) + '/last'), cb = x => {
            const prev = fr.last[f], L = x.val();
            fr.last[f] = L && typeof L.text === 'string' ? L : null;
            onLast(f, fr.last[f], prev, first); first = false;
            fRender();
          };
          r.on('value', cb, e => console.warn('chat', e)); fr.lastRefs[f] = { r, cb };
        }
        if (!first && !prev[f] && fr.sent[f]) getProf(f).then(() => fNotify(pName(f) + ' aceptó tu solicitud de amistad', 'friends'));
        if (fr.sent[f]) db.ref('users/' + me + '/sent/' + f).remove().catch(() => {});      // ya es amigo
        if (fr.reqIn[f]) db.ref('requests/' + me + '/' + f).remove().catch(() => {});
        getProf(f);
      });
      fr.loaded.friends = true; fRender();
    });
    fListen('requests/' + me, s => {
      const prev = fr.reqIn, first = !fr.loaded.req;
      fr.reqIn = s.val() || {};
      Object.keys(fr.reqIn).forEach(f => {
        if (fr.friends[f]) { db.ref('requests/' + me + '/' + f).remove().catch(() => {}); return; }
        if (fr.sent[f]) { acceptReq(f).catch(e => console.warn('amigo', e)); return; }   // se pidieron los dos: amigos directo
        getProf(f).then(() => { if (!first && !prev[f]) fNotify(pName(f) + ' quiere ser tu amigo', 'friends'); });
      });
      fr.loaded.req = true; fRender();
    });
    fListen('users/' + me + '/sent', s => {
      fr.sent = s.val() || {};
      // cada solicitud enviada se escucha: si desaparece sin que sean amigos, la rechazó (o se canceló) y se olvida
      Object.keys(fr.sentRefs).forEach(f => { if (!fr.sent[f]) { fr.sentRefs[f].r.off('value', fr.sentRefs[f].cb); delete fr.sentRefs[f]; } });
      Object.keys(fr.sent).forEach(f => {
        getProf(f);
        if (fr.sentRefs[f]) return;
        const r = db.ref('requests/' + f + '/' + me);
        const drop = () => setTimeout(() => { if (fr.sent[f] && !fr.friends[f]) db.ref('users/' + me + '/sent/' + f).remove().catch(() => {}); }, 1500);   // si la aceptó, llega la amistad antes
        const cb = x => { if (!x.exists()) drop(); };
        r.on('value', cb, drop); fr.sentRefs[f] = { r, cb };
      });
      fr.loaded.sent = true; fRender();
    });
    fListen('invites/' + me, s => {
      const prev = fr.inv, first = !fr.loaded.inv;
      fr.inv = labGames(s.val());
      Object.keys(fr.invGame).forEach(id => { if (!fr.inv[id]) delete fr.invGame[id]; });
      Object.keys(fr.inv).forEach(id => {
        const v = fr.inv[id] || {};
        if (v.at && srvNow() - v.at > DAY) { dropInvite(id); return; }
        Promise.all([getProf(v.from), loadInvGame(id)]).then(([, g]) => {
          if (g && !first && !prev[id]) fNotify(pName(v.from) + ' te invita a una partida ' + modeName(g), 'games');
        });
      });
      fr.loaded.inv = true; fRender();
    });
  }
  function fStop() {
    fr.refs.forEach(([r, cb]) => r.off('value', cb));
    Object.keys(fr.presRefs).forEach(f => fr.presRefs[f].r.off('value', fr.presRefs[f].cb));
    Object.keys(fr.sentRefs).forEach(f => fr.sentRefs[f].r.off('value', fr.sentRefs[f].cb));
    Object.keys(fr.lastRefs).forEach(f => fr.lastRefs[f].r.off('value', fr.lastRefs[f].cb));
    Object.keys(fr.out).forEach(untrackInvite);
    Object.assign(fr, { uid: null, refs: [], friends: {}, reqIn: {}, sent: {}, inv: {}, invGame: {}, pres: {}, presRefs: {}, sentRefs: {}, user: undefined, loaded: {}, asked: false, found: null, removing: {}, last: {}, lastRefs: {}, seenAt: {} });
    fRunHooks();
    try { updatePending(); } catch (_) {}
  }
  function fPresence() {
    if (!isReg()) return;
    const r = db.ref('presence/' + me);
    r.set(true).catch(() => {}); r.onDisconnect().remove();
  }
  // al salir de la cuenta: deja de figurar en línea (después ya no hay permiso)
  function fOffline() { if (!isReg()) return Promise.resolve(); const r = db.ref('presence/' + me); r.onDisconnect().cancel(); return r.remove().catch(() => {}); }
  function getProf(uid, fresh) {
    if (!uid) return Promise.resolve({});
    if (!fresh && fr.profP[uid]) return fr.profP[uid];
    return fr.profP[uid] = db.ref('profiles/' + uid).once('value').then(s => { const p = s.val() || {}; fr.prof[uid] = p; fRender(); return p; }, () => ({}));
  }
  // la partida de una invitación recibida: si ya no sirve (borrada, aceptada o vencida), la invitación se descarta
  function loadInvGame(id) {
    return db.ref('games/' + id).once('value').then(s => {
      const g = s.val();
      if (!g || !g.host || inviteExpired(g) || (g.guest && g.guest.uid !== me)) { dropInvite(id); return null; }
      if (g.guest) { dropInvite(id); return null; }   // ya entraste
      if (fr.inv[id]) { fr.invGame[id] = g; fRender(); }
      return g;
    }, () => { dropInvite(id); return null; });
  }
  function dropInvite(id) {
    if (!db || !me) return;
    delete fr.inv[id]; delete fr.invGame[id];
    db.ref('invites/' + me + '/' + id).remove().catch(() => {});
    fRender();
  }
  // novedades de amigos para el aviso de la pantalla inicial y el número del botón Online
  function fNews() {
    if (!fr.uid) return [];
    const L = [];
    Object.keys(fr.invGame).forEach(id => { if (fr.inv[id]) L.push(pName(fr.inv[id].from) + ' te invitó a una partida'); });
    Object.keys(fr.reqIn).forEach(f => { if (!fr.friends[f] && fr.prof[f]) L.push(pName(f) + ' quiere ser tu amigo'); });
    Object.keys(fr.friends).forEach(f => { if (chatUnread(f) && fr.prof[f]) L.push(pName(f) + ' te escribió'); });
    return L;
  }
  function fNotify(text, tab) {
    showOther(null, text, false, { raw: true, go: 'Ver', act: () => { closeModal(); openLobby(tab); } });
    updatePending();
  }

  /* --- Solicitudes --- */
  async function sendReq(uid) {
    if (!isReg() || uid === me || fr.friends[uid]) return;
    if (fr.reqIn[uid]) return acceptReq(uid);
    const u = {};
    u['requests/' + uid + '/' + me] = { at: NOW() };
    u['users/' + me + '/sent/' + uid] = { at: NOW() };
    await db.ref().update(u);
    if (!fr.sent[uid]) { fr.sent[uid] = { at: Date.now() }; fRender(); }   // sin esperar a que vuelva de la base
  }
  function acceptReq(f) {
    const u = {};
    u['friends/' + me + '/' + f] = { since: NOW() };
    u['friends/' + f + '/' + me] = { since: NOW() };
    u['requests/' + me + '/' + f] = null;
    return db.ref().update(u).catch(e => { fLog(f, 'aceptar falló: ' + (e && (e.code || e.message))); throw e; });
  }
  const rejectReq = f => db.ref('requests/' + me + '/' + f).remove();
  function cancelReq(f) { const u = {}; u['requests/' + f + '/' + me] = null; u['users/' + me + '/sent/' + f] = null; return db.ref().update(u); }
  async function removeFriend(f, how) {
    const u = {}; u['friends/' + me + '/' + f] = null; u['friends/' + f + '/' + me] = null;
    fr.removing[f] = true;
    fLog(f, 'lo quité yo (' + (how || '?') + ')');
    await db.ref().update(u);
    // invitaciones pendientes entre los dos: se borran (las de él a vos, y tus desafíos a él)
    Object.keys(fr.inv).forEach(id => { if (fr.inv[id] && fr.inv[id].from === f) dropInvite(id); });
    Object.keys(fr.out).forEach(id => { const o = fr.out[id]; if (o.g.inviteTo.uid === f) { untrackInvite(id); dropGame(id, true, o.g); if (online && online.id === id) leaveOnline(); } });
    if (watch.list) Object.keys(watch.games).forEach(id => { const g = watch.games[id].prev; if (g && g.inviteTo && g.inviteTo.uid === f && !g.guest && g.host.uid === me) dropGame(id, true, g); });
  }

  /* --- Invitar a un amigo: un desafío normal (createGame) más la invitación en su bandeja --- */
  async function inviteFriend(f) {
    const name = askNick(); if (!name) return;
    if (!fr.friends[f]) return;
    const p = fr.prof[f] || {};
    const id = await createGame(name, modeData(modePref));
    /* inviteTo va en una segunda escritura: la regla de games/$g/$other mira el host en la base (root), y en la misma
       escritura que crea la partida todavía no existe. Escrito junto con el host, la creación entera daba PERMISSION_DENIED. */
    try {
      await db.ref('games/' + id + '/inviteTo').set({ uid: f, name: (p.nick || p.user || 'tu amigo').slice(0, 20) });
      await db.ref('invites/' + f + '/' + id).set({ from: me, at: NOW() });
    }
    catch (e) { dropGame(id, true); throw e; }
    lobby.hidden = true;
    enterOnline(id);
  }
  /* El que invitó escucha su invitación: si desaparece sin que el amigo haya entrado, la rechazó (o venció).
     Si se pierde el permiso de leerla (las reglas solo dejan leerla mientras existe), es lo mismo. */
  function trackInvite(id, g) {
    if (fr.out[id] || !g.inviteTo || !db) return;
    const r = db.ref('invites/' + g.inviteTo.uid + '/' + id);
    let seen = false;
    const gone = () => { if (!fr.out[id]) return; untrackInvite(id); inviteGone(id, g); };
    const cb = s => { if (s.exists()) seen = true; else if (seen) gone(); };
    // si la escucha empezó antes de que existiera la invitación, el servidor la rechaza aunque la escritura local ya la haya mostrado:
    // inviteGone vuelve a mirar antes de darla por rechazada; sin haberla visto, se deja para la próxima (onGame / vigía)
    r.on('value', cb, () => { if (seen) gone(); else untrackInvite(id); });
    fr.out[id] = { r, cb, g };
  }
  function untrackInvite(id) { const o = fr.out[id]; if (!o) return; o.r.off('value', o.cb); delete fr.out[id]; }
  async function inviteGone(id, g0) {
    // ¿de verdad no está? (si no existe, las reglas no dejan leerla: el error también cuenta como «no está»)
    try { if (g0 && (await db.ref('invites/' + g0.inviteTo.uid + '/' + id).once('value')).exists()) { trackInvite(id, g0); return; } } catch (_) {}
    let g = null;
    try { g = (await db.ref('games/' + id).once('value')).val(); } catch (_) {}
    if (!g || !g.host || g.guest || g.host.uid !== me) return;   // la aceptó (o ya no existe)
    dropGame(id, true, g);
    if (inviteExpired(g)) return;
    const name = g.inviteTo && g.inviteTo.name || 'Tu amigo';
    if (online && online.id === id) {
      leaveOnline(); lobby.hidden = true;
      showModal('Invitación rechazada', name + ' no aceptó la invitación.', [{ label: 'Entendido', primary: true, onClick: () => openLobby('friends') }]);
    } else showOther(null, name + ' rechazó tu invitación', false, { raw: true, go: 'Ver amigos', act: () => { closeModal(); openLobby('friends'); } });
  }

  /* --- Nombre de usuario --- */
  function userBase(name) {
    let b = (name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, '').replace(/[^a-z0-9._]/g, '').slice(0, 20);
    if (b.length < 3) b = (b + 'jugador').slice(0, 20);
    return b;
  }
  async function suggestUser() {
    const u = fbApp.auth().currentUser;
    const base = userBase(gName(u) || getNick() || (u && u.email || '').split('@')[0]);
    for (let i = 0; i < 6; i++) {
      const c = i ? base.slice(0, 17) + Math.floor(10 + Math.random() * 990) : base;
      try { if (!(await db.ref('usernames/' + c).once('value')).exists()) return c; } catch (_) { return base; }
    }
    return base.slice(0, 14) + Date.now().toString(36).slice(-6);
  }
  /* v1.73: el @usuario es definitivo: se elige una sola vez (las reglas no dejan cambiarlo ni liberarlo; si hace falta, a mano en la
     consola). Antes se podía cambiar y el viejo quedaba libre para otro, que podía hacerse pasar por vos ante quien te buscaba.
     También hay nombres reservados (RESERVED_USER, igual que en las reglas). Toma el nombre y lo pone en el perfil en una escritura. */
  async function saveUser(n) {
    if (fr.user) throw new Error('el usuario ya está elegido');
    const u = {};
    u['usernames/' + n] = me;
    u['profiles/' + me + '/user'] = n;
    await db.ref().update(u);
    fr.user = n; fRender();
  }
  function askUser(first) {
    return new Promise(res => {
      const box = document.createElement('div');
      box.className = 'uPick';
      box.innerHTML = '<div class="in"><span>@</span><input maxlength="20" autocapitalize="none" autocomplete="off" spellcheck="false" aria-label="Nombre de usuario"></div>'
        + '<p class="msg">Minúsculas, números, punto y guion bajo (3 a 20).</p><div class="mBtns"><button class="primary">Guardar</button><button>' + (first ? 'Más tarde' : 'Cancelar') + '</button></div>';
      const inp = box.querySelector('input'), msg = box.querySelector('.msg'), [ok, no] = box.querySelectorAll('button');
      const say = (t, bad) => { msg.textContent = t; msg.classList.toggle('bad', !!bad); };
      showModal(first ? 'Elegí tu usuario' : 'Cambiar tu usuario',
        'Con este nombre te encuentran tus amigos para agregarte. Es definitivo: después no se puede cambiar. En las partidas se sigue viendo tu apodo.', [], { node: box });
      $('mBtns').hidden = true;
      const done = v => { $('mBtns').hidden = false; closeModal(); res(v); };
      if (fr.user) inp.value = fr.user;
      else { inp.placeholder = 'Buscando un nombre libre…'; suggestUser().then(v => { if (!inp.value) inp.value = v; inp.placeholder = ''; }); }
      inp.addEventListener('input', () => { const v = inp.value.toLowerCase().replace(/[^a-z0-9._]/g, ''); if (v !== inp.value) inp.value = v; say('Minúsculas, números, punto y guion bajo (3 a 20).'); });
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') ok.click(); });
      ok.addEventListener('click', async () => {
        const v = inp.value.trim();
        if (fr.user) { done(fr.user); return; }
        if (!USER_RE.test(v)) { say('Tiene que tener entre 3 y 20 caracteres: minúsculas, números, punto o guion bajo.', true); inp.focus(); return; }
        if (RESERVED_USER.test(v)) { say('@' + v + ' está reservado. Probá con otro.', true); inp.focus(); return; }
        if (fr.user) { done(fr.user); return; }
        ok.disabled = true; say('Guardando…');
        try {
          if ((await db.ref('usernames/' + v).once('value')).exists()) { say('@' + v + ' ya está ocupado. Probá con otro.', true); return; }
          await saveUser(v); done(v);
        } catch (e) { console.warn('usuario', e); say('No se pudo guardar: puede que otro haya tomado @' + v + ' recién. Probá con otro.', true); }
        finally { ok.disabled = false; }
      });
      no.addEventListener('click', () => done(null));
      setTimeout(() => inp.focus(), 50);
    });
  }

  /* --- Sala: pestañas, bandeja (invitaciones y solicitudes), buscador y lista de amigos --- */
  async function fLobby(tab) {
    fTab(tab === 'friends' ? 'friends' : 'games');
    fRender(true);
    for (let i = 0; i < 30 && fr.user === undefined; i++) await new Promise(r => setTimeout(r, 100));
    // la primera vez que entra a Online (también los que ya jugaban antes de los amigos) se le pide el usuario
    if (fr.user === null && !fr.asked && !lobby.hidden && modal.hidden && !lbJoining) { fr.asked = true; askUser(true); }
  }
  function fTab(t) {
    fr.tab = t;
    const prof = t === 'friends';
    $('lbTitle').textContent = prof ? 'Tu perfil' : 'Online';
    $('acctChip').hidden = prof;   // en el perfil, la cuenta ya está a la vista
    $('paneAcct').hidden = $('paneOut').hidden = !prof;
    if (prof) buildProfileAcct(); else { $('paneAcct').innerHTML = ''; $('paneOut').innerHTML = ''; }
    $('tabGames').setAttribute('aria-selected', String(t === 'games'));
    $('tabFriends').setAttribute('aria-selected', String(t === 'friends'));
    $('paneGames').hidden = t !== 'games'; $('paneFriends').hidden = t !== 'friends';
    if (t === 'friends') fRender(true);
  }
  $('tabGames').addEventListener('click', () => fTab('games'));
  $('tabFriends').addEventListener('click', () => fTab('friends'));
  $('frPickUser').addEventListener('click', () => { const i = $('paneAcct').querySelector('#acUser'); if (i) { i.scrollIntoView({ block: 'center' }); i.focus(); } else openAccount(); });
  let fRenderT = null;
  function fRender(now) {
    if (now) { clearTimeout(fRenderT); fRenderT = null; fPaint(); return; }
    if (!fRenderT) fRenderT = setTimeout(() => { fRenderT = null; fPaint(); }, 60);
  }
  // fila de un jugador: foto (con el punto de en línea si on !== undefined), nombre, línea de abajo y acciones
  function fRow(uid, sub, on) {
    const p = fr.prof[uid] || {}, li = document.createElement('li');
    li.innerHTML = (on === undefined ? '<span class="av"></span>' : '<span class="avOn' + (on ? ' yes' : '') + '"><span class="av"></span></span>') + '<div class="who"><b></b><span></span></div><span class="acts"></span>';
    setAvatar(li.querySelector('.av'), p.photo, p.nick || p.user);
    li.querySelector('b').textContent = p.nick || (p.user ? '@' + p.user : '…');
    const sp = li.querySelector('.who span'); sp.textContent = sub !== undefined ? sub : p.user ? '@' + p.user : '';
    if (on) sp.className = 'on';
    return li;
  }
  function fBtn(li, label, fn, cls, aria) {
    const b = document.createElement('button');
    if (cls === 'x') { b.className = 'x'; b.innerHTML = ICO.x; b.setAttribute('aria-label', label); }
    else { b.textContent = label; if (cls) b.className = cls; }
    if (aria) b.setAttribute('aria-label', aria);
    b.addEventListener('click', async e => {
      e.stopPropagation();
      b.disabled = true;
      try { await fn(b); } catch (x) { console.warn('amigos', x); $('lbMsg').textContent = 'No se pudo. Revisá tu conexión e intentá de nuevo.'; }
      b.disabled = false;
    });
    li.querySelector('.acts').appendChild(b);
    return b;
  }
  // botón según la relación con ese jugador (en el buscador)
  function relActs(li, uid) {
    const r = rel(uid), p = fr.prof[uid] || {};
    const note = t => { const s = document.createElement('span'); s.className = 'ok'; s.textContent = t; li.querySelector('.acts').appendChild(s); };
    if (r === 'friend') note('Ya es tu amigo');
    else if (r === 'sent') { note('Enviada'); fBtn(li, 'Cancelar', () => cancelReq(uid)); }
    else if (r === 'in') fBtn(li, 'Aceptar', () => acceptReq(uid), 'primary');
    else if (!p.user) note('Sin usuario todavía');   // las reglas exigen que el otro esté registrado del todo
    else fBtn(li, 'Agregar', () => sendReq(uid), 'primary');
  }
  // acciones de un amigo: jugar con él o quitarlo
  function friendActions(f) {
    const p = fr.prof[f] || {};
    openSheet('Amigo: ' + pName(f), body => {
      shHead(body, pName(f), [p.user ? '@' + p.user : '', { t: fr.pres[f] ? 'En línea' : 'No está conectado', c: fr.pres[f] ? 'mine' : '' }], { photo: p.photo, name: pName(f) });
      bigBtn(body, 'Jugar con ' + pName(f), () => openNewGame(f));
      const list = document.createElement('div'); list.className = 'actList';
      actBtn(list, ICO.chat, 'Chatear', () => openFriendChat(f));
      actBtn(list, ICO.userX, 'Quitar de tus amigos', async () => { await removeFriend(f, 'Amigos → ⋯ → Quitar'); closeSheet(); }, { danger: true, sure: 'Tocá de nuevo para quitarlo' });
      body.appendChild(list);
    });
  }
  function fPaint() {
    fRunHooks();
    try { homeAcct(); } catch (_) {}   // el @usuario del renglón de la cuenta en la pantalla inicial
    if (!lobby.hidden) try { acctUI(); } catch (_) {}
    if (!fr.uid) { updatePending(); return; }
    $('frNoUser').hidden = fr.user !== null;
    const reqs = Object.keys(fr.reqIn).filter(f => !fr.friends[f] && fr.prof[f]);
    const nUnread = Object.keys(fr.friends).filter(chatUnread).length;
    $('frBadge').hidden = !(reqs.length + nUnread); $('frBadge').textContent = reqs.length + nUnread;
    // invitaciones recibidas (en «Partidas»)
    const ib = $('lbInbox'); ib.innerHTML = '';
    Object.keys(fr.invGame).forEach(id => {
      const v = fr.inv[id], g = fr.invGame[id]; if (!v || !g) return;
      const li = fRow(v.from, 'Te invita · ' + modeLabel(g));
      li.title = 'Vence en ' + leftTxt(g.createdAt + DAY - srvNow());
      fBtn(li, 'Rechazar la invitación de ' + pName(v.from), () => { dropInvite(id); }, 'x');
      fBtn(li, 'Aceptar', () => { lobby.hidden = true; return enterOnline(id); }, 'primary');
      ib.appendChild(li);
    });
    $('secInv').hidden = !ib.children.length;
    $('lbEmpty').hidden = !!(lbGamesN || ib.children.length);
    // solicitudes recibidas (en «Amigos»)
    const rq = $('frReq'); rq.innerHTML = '';
    reqs.forEach(f => {
      const p = fr.prof[f];
      const li = fRow(f, (p.user ? '@' + p.user + ' · ' : '') + 'quiere ser tu amigo');
      fBtn(li, 'Rechazar la solicitud de ' + pName(f), () => rejectReq(f), 'x');
      fBtn(li, 'Aceptar', () => acceptReq(f), 'primary');
      rq.appendChild(li);
    });
    $('secReq').hidden = !reqs.length; $('nReq').textContent = reqs.length;
    // amigos (en línea primero) y solicitudes enviadas
    const ul = $('frList'); ul.innerHTML = '';
    const ids = Object.keys(fr.friends).sort((a, b) => (fr.pres[b] ? 1 : 0) - (fr.pres[a] ? 1 : 0) || pName(a).localeCompare(pName(b)));
    ids.forEach(f => {
      const p = fr.prof[f] || {};
      const li = fRow(f, (fr.pres[f] ? 'En línea' : '') + (fr.pres[f] && p.user ? ' · ' : '') + (p.user ? '@' + p.user : ''), !!fr.pres[f]);
      const cb = fBtn(li, 'Chat con ' + pName(f), () => openFriendChat(f), 'x');
      cb.classList.add('chatI'); cb.innerHTML = ICO.chat + (chatUnread(f) ? '<i class="nd"></i>' : '');
      cb.setAttribute('aria-label', 'Chat con ' + pName(f) + (chatUnread(f) ? ' (mensaje sin leer)' : ''));
      fBtn(li, 'Jugar', () => openNewGame(f), fr.pres[f] ? 'primary' : 'ghost', 'Jugar con ' + pName(f));
      const m = document.createElement('button'); m.className = 'dot3'; m.innerHTML = ICO.more; m.setAttribute('aria-label', 'Más opciones: ' + pName(f));
      m.addEventListener('click', () => friendActions(f));
      li.appendChild(m);
      ul.appendChild(li);
    });
    Object.keys(fr.sent).forEach(f => {
      if (fr.friends[f]) return;
      const li = fRow(f, 'Solicitud enviada');
      li.style.borderStyle = 'dashed';
      fBtn(li, 'Cancelar', () => cancelReq(f), 'ghost');
      ul.appendChild(li);
    });
    $('nFr').textContent = ids.length ? ' · ' + ids.length : '';
    try { syncPairSubs(); } catch (_) {}   // si la lista llegó con una partida contra un amigo abierta
    if (!ul.children.length) ul.innerHTML = '<li class="empty">' + (fr.loaded.friends ? 'Todavía no tenés amigos. Buscalos arriba por @usuario o por email.' : 'Cargando…') + '</li>';
    if (fr.found) renderFound();
    updatePending();
  }

  /* --- Buscador: email exacto o usuario por prefijo --- */
  $('frForm').addEventListener('submit', e => { e.preventDefault(); fSearch(); });
  async function fSearch() {
    const q = $('frQ').value.trim(), ul = $('frFound');
    if (!q || !isReg()) { ul.hidden = true; fr.found = null; return; }
    ul.hidden = false; ul.innerHTML = '<li class="empty">Buscando…</li>';
    const byEmail = q.includes('@') && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(q);
    let uids = [];
    try {
      if (byEmail) {
        const k = emailKey(q);
        if (k) { const s = await db.ref('emailIndex/' + k).once('value'); if (typeof s.val() === 'string') uids = [s.val()]; }
      } else {
        const p = q.replace(/^@/, '').toLowerCase();
        if (!/^[a-z0-9._]+$/.test(p)) { ul.innerHTML = '<li class="empty">Un usuario solo tiene minúsculas, números, punto y guion bajo</li>'; fr.found = null; return; }
        const s = await db.ref('usernames').orderByKey().startAt(p).endAt(p + '').limitToFirst(10).once('value');
        s.forEach(c => { if (typeof c.val() === 'string') uids.push(c.val()); });
      }
    } catch (e) { console.warn('buscar', e); ul.innerHTML = '<li class="empty">No se pudo buscar. Revisá tu conexión.</li>'; fr.found = null; return; }
    uids = uids.filter((u, i) => u !== me && uids.indexOf(u) === i);
    await Promise.all(uids.map(u => getProf(u, true)));
    fr.found = { uids, byEmail };
    renderFound();
  }
  function renderFound() {
    const ul = $('frFound'), F = fr.found;
    ul.innerHTML = ''; ul.hidden = false;
    if (!F.uids.length) {
      ul.innerHTML = '<li class="empty">' + (F.byEmail ? 'Nadie entró a ChaskiBoom con ese email' : 'No hay ningún usuario que empiece así') + '</li>';
      return;
    }
    F.uids.forEach(u => { const li = fRow(u); relActs(li, u); ul.appendChild(li); });
  }

  /* --- Atajo: «Agregar a X como amigo» en el cartel de fin de una partida online (en «Partidas», desde «⋯») --- */
  function endFriendNode() {
    const uid = online && online.oppUid;
    if (!uid || !isReg()) return null;
    const box = document.createElement('div');
    box.className = 'frAdd'; box.hidden = true;
    const b = document.createElement('button');
    const name = online.oppName || 'tu rival';
    let hasUser = false, failed = false;
    // se muestra recién cuando se sabe que no es amigo (la lista puede llegar después de que sale el cartel)
    const paint = () => {
      const r = rel(uid);
      box.hidden = !hasUser || !relKnown() || r === 'friend';
      if (failed) return;
      b.textContent = r === 'sent' ? 'Solicitud enviada a ' + name : r === 'in' ? 'Aceptar a ' + name + ' como amigo' : 'Agregar a ' + name + ' como amigo';
      b.disabled = r === 'sent';
    };
    b.addEventListener('click', async () => { b.disabled = true; failed = false; try { await sendReq(uid); } catch (e) { console.warn('amigos', e); failed = true; b.textContent = 'No se pudo mandar la solicitud'; b.disabled = false; return; } paint(); });
    box.appendChild(b);
    paint(); fHook(box, paint);
    getProf(uid).then(p => { hasUser = !!p.user; paint(); });
    return box;
  }

  /* ---------- Chat y frases para el rival (solo online) ----------
     games/<código>/chat/<clave> = { uid, name, text, kind: 'free' | 'taunt', at } */
  const PHRASES = [
    'Apa, tengo cena gratis',
    '¡Cerrame la doble!',
    'Gracias por jugar así',
    '¿Estás jugando al ajedrez o acomodando las piezas?',
    'Dale, maestro, que el reloj no es decorativo.',
    'Te veo complicado, eh. ¿Querés llamar a un amigo?',
    'Tranqui, pensalo. Total, yo tampoco sé qué hacer.',
    'Jugá tranquilo, no hay apuro… bueno, para vos sí.',
    '¿Ese movimiento venía con explicación o es arte abstracto?',
    'Mirá que las piezas no se mueven por lástima, eh.',
    'Qué linda partida… lástima que la estés jugando vos.',
    'No te quiero apurar, pero mi abuela ya habría movido.',
    '¿Estás calculando o esperando una señal divina?',
    'Te juro que intento respetar tu estrategia, pero no me ayudás.',
    'Con vos es ELO gratis, eh.',
    'FIDE, tenemos un pequeño problema.',
    'Jugás muy bien… cuando no movés.',
    'Después de esta partida seguimos siendo amigos. Vos fijate.',
    'Poné huevo, que el tablero no muerde.',
    'Dale, papá, mové que se enfría el mate.'
  ];
  const TAUNT_GAP = 15000;   // una frase cada 15 segundos
  /* v1.72: chat entre amigos que sigue fuera de las partidas.
       chats/<uidA_uidB>/msgs/<clave> = { uid, name, text, at }   (los dos uid ordenados; solo amigos: lo verifican las reglas)
       chats/<uidA_uidB>/last = { uid, name, text, at, k }       el último mensaje: cada uno lo escucha por amigo para los avisos
       users/<uid>/chatSeen/<amigo> = at                          hasta dónde leyó
     En una partida contra un amigo, cada mensaje escrito va a la partida (games/<código>/chat, como siempre) y a la conversación,
     con la misma clave; el chat de la partida muestra las dos cosas juntas (la historia de antes también). Las frases solo van a la partida.
     Fuera de la partida, el mismo panel #chat se abre «suelto» (clase solo) desde Amigos, sin frases. */
  const CHAT_KEEP = 60;                       // mensajes de la conversación que se traen
  const gameMsgs = new Map();                 // clave → mensaje de la partida abierta
  const pairMsgs = {};                        // amigo → Map(clave → mensaje)
  const pairSubs = {};                        // amigo → { q, cb, loaded }
  const chatCtx = { f: null };                // f: amigo del chat suelto (null = chat de la partida)
  let chatKeys = new Set(), chatLoaded = false, unread = 0, lastTaunt = 0;
  const chatEl = $('chat');
  const pairId = f => [me, f].sort().join('_');
  const gameFriend = () => online && online.oppUid && fr.friends[online.oppUid] ? online.oppUid : null;
  const chatUnread = f => { const L = fr.last[f]; return !!(L && L.uid !== me && L.at > (fr.seenAt[f] || 0)); };
  // la conversación con f está a la vista (chat abierto, suelto con f o el de una partida contra f)
  const pairVisible = f => !chatEl.hidden && (chatCtx.f ? chatCtx.f === f : lobby.hidden && gameFriend() === f);   // con la sala abierta, el chat de la partida queda tapado

  PHRASES.forEach(p => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.type = 'button'; b.textContent = p;
    b.addEventListener('click', () => sendChat(p, 'taunt'));
    li.appendChild(b); $('phrList').appendChild(li);
  });
  $('phrBtn').addEventListener('click', () => {
    const open = $('phrList').hidden;
    $('phrList').hidden = !open; $('phrBtn').setAttribute('aria-expanded', String(open));
  });
  /* Mensaje escrito con el chat cerrado: aviso de 4 s con el texto (tocarlo abre el chat) y un sonido suave.
     Con la página oculta, además el título dice «💬 Fulano te escribió»; los 4 s cuentan recién al volver. */
  let chatToastTimer = null, chatAway = null, chatToastAct = null;
  function hideChatToast() {
    clearTimeout(chatToastTimer); chatToastTimer = null;
    const el = $('chatToast'); el.classList.remove('show');
    setTimeout(() => { if (!el.classList.contains('show')) el.hidden = true; }, 220);
  }
  function chatToast(m, act) {
    const el = $('chatToast'), who = m.name || 'Tu rival';
    chatToastAct = act || null;
    el.querySelector('.n').textContent = who + ':';
    el.querySelector('.t').textContent = m.text;
    el.hidden = false; void el.offsetWidth; el.classList.add('show');
    clearTimeout(chatToastTimer); chatToastTimer = null;
    sfx('check', 0, { exact: true, vol: 0.35, rate: 1.4 });   // más suave y agudo que el de las frases
    if (document.hidden) { chatAway = who; notifyTurn(); }
    else chatToastTimer = setTimeout(hideChatToast, 4000);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    chatAway = null;
    if (!$('chatToast').hidden && !chatToastTimer) chatToastTimer = setTimeout(hideChatToast, 4000);
  });
  $('chatToast').addEventListener('click', () => {
    hideChatToast();
    const f = chatToastAct; chatToastAct = null;
    if (f) f(); else { soloOff(); setChatOpen(true); }
  });
  function setChatOpen(open) {
    if (open) hideChatToast();
    if (!open && chatCtx.f) { soloOff(); }
    chatEl.hidden = !open;
    $('chatBtn').setAttribute('aria-expanded', String(open));
    if (open) {
      if (!chatCtx.f) { unread = 0; updateBadge(); }
      renderChat(true); markSeenView();
    }
  }
  $('chatBtn').addEventListener('click', e => {
    e.stopPropagation();
    if (chatCtx.f) { soloOff(); setChatOpen(true); return; }
    setChatOpen(chatEl.hidden);
  });
  $('chatClose').addEventListener('click', () => setChatOpen(false));
  function updateBadge() { const b = $('chatBadge'); b.hidden = !unread; b.textContent = unread > 9 ? '9+' : String(unread); }

  /* --- Chat suelto con un amigo (desde Amigos) --- */
  function openFriendChat(f) {
    if (!isReg() || !fr.friends[f]) return;
    closeSheet();
    chatCtx.f = f; chatSysLines = [];
    chatEl.classList.add('solo');
    $('chatTitle').textContent = 'Chat con ' + pName(f);
    chatEl.querySelector('.phr').style.display = 'none';
    syncPairSubs();
    chatEl.hidden = true;   // setChatOpen lo abre y lo dibuja
    setChatOpen(true);
    setTimeout(() => { try { $('chatIn').focus({ preventScroll: true }); } catch (_) {} }, 60);
  }
  function soloOff() {
    if (!chatCtx.f) return;
    chatCtx.f = null; chatSysLines = [];
    chatEl.classList.remove('solo');
    chatEl.querySelector('.phr').style.display = '';
    $('chatTitle').textContent = online ? 'Chat con ' + online.oppName : 'Chat';
    syncPairSubs();
    renderChat(true);
  }

  /* --- Conversaciones: se escuchan las que están en uso (la del chat suelto y la del rival de la partida, si es amigo) --- */
  function syncPairSubs() {
    if (!db || !me) return;
    const need = {};
    if (chatCtx.f) need[chatCtx.f] = true;
    const gf = gameFriend(); if (gf) need[gf] = true;
    Object.keys(pairSubs).forEach(f => { if (!need[f]) { pairSubs[f].q.off('value', pairSubs[f].cb); delete pairSubs[f]; } });
    Object.keys(need).forEach(f => {
      if (pairSubs[f]) return;
      const sub = { loaded: false };
      sub.q = db.ref('chats/' + pairId(f) + '/msgs').limitToLast(CHAT_KEEP);
      sub.cb = s => {
        const M = pairMsgs[f] || (pairMsgs[f] = new Map());
        const add = [];
        s.forEach(c => { const m = c.val(); if (m && typeof m.text === 'string' && !M.has(c.key)) { M.set(c.key, m); add.push([c.key, m]); } });
        add.sort((a, b) => (a[1].at || 0) - (b[1].at || 0));
        add.forEach(([k, m]) => incoming(k, m, f, sub.loaded));
        sub.loaded = true;
        renderChat(); markSeenView();
      };
      sub.q.on('value', sub.cb, e => console.warn('chat', e));
      pairSubs[f] = sub;
    });
  }
  // un mensaje nuevo (de la partida: f = null; de la conversación con f). live = llegó ahora, no con el historial
  function incoming(k, m, f, live) {
    if (chatKeys.has(k)) return;
    chatKeys.add(k);
    if (!live || m.uid === me) return;
    if (!f && m.kind === 'taunt') showTaunt(m);
    if (f) { if (pairVisible(f)) return; if (gameFriend() !== f) return; }   // las de otros amigos las avisa el vigía de «last»
    else if (!chatEl.hidden && !chatCtx.f) return;
    unread++; updateBadge();
    if (m.kind !== 'taunt') chatToast(m);
  }
  function markSeenView() {
    if (chatEl.hidden) return;
    const f = chatCtx.f || gameFriend();
    if (f) markSeen(f);
  }
  function markSeen(f) {
    const L = fr.last[f];
    if (!L || !L.at || L.at <= (fr.seenAt[f] || 0)) return;
    fr.seenAt[f] = L.at;
    db.ref('users/' + me + '/chatSeen/' + f).set(L.at).catch(() => {});
    fRender();
  }
  // aviso de un mensaje de un amigo que no está a la vista (lo llama la escucha de chats/<par>/last)
  function onLast(f, L, prev, first) {
    if (pairVisible(f)) { markSeen(f); return; }
    if (first || !L || L.uid === me || (prev && prev.k === L.k)) return;
    if (gameFriend() === f) return;   // lo avisa el chat de la partida
    chatToast({ name: pName(f), text: L.text }, () => openFriendChat(f));
  }

  // contador de espera de las frases
  setInterval(() => {
    const left = Math.ceil((TAUNT_GAP - (Date.now() - lastTaunt)) / 1000);
    const wait = left > 0;
    $('phrList').querySelectorAll('button').forEach(b => { b.disabled = wait; });
    $('phrBtn').textContent = wait ? 'Frases para el rival (' + left + ' s)' : 'Frases para el rival';
  }, 250);

  $('chatForm').addEventListener('submit', e => {
    e.preventDefault();
    const txt = $('chatIn').value.trim();
    if (!txt) return;
    $('chatIn').value = '';
    sendChat(txt, 'free');
  });

  let lastFree = 0;
  function sendChat(text, kind) {
    const now = Date.now();
    if (kind !== 'taunt') {
      if (now - lastFree < 800) return;   // evita mandar mensajes repetidos por doble toque
      lastFree = now;
    }
    text = text.slice(0, 200);
    if (chatCtx.f) {
      sendPair(chatCtx.f, text, getNick() || 'Vos').catch(err => { console.error(err); chatSys('No se pudo enviar el mensaje.'); });
      return;
    }
    if (!online) return;
    if (kind === 'taunt') {
      if (now - lastTaunt < TAUNT_GAP) return;
      lastTaunt = now;
      $('phrList').hidden = true; $('phrBtn').setAttribute('aria-expanded', 'false');
    }
    const key = (online.ref.child('chat').push ? online.ref.child('chat').push().key : null) || (now.toString(36) + Math.random().toString(36).slice(2, 6));
    const name = online.myName || getNick() || 'Vos';
    online.ref.child('chat/' + key).set({ uid: me, name, text, kind, at: NOW() })
      .catch(err => { console.error(err); chatSys('No se pudo enviar el mensaje.'); });
    // contra un amigo, lo escrito queda también en la conversación de los dos (con la misma clave: no se ve repetido)
    const f = gameFriend();
    if (f && kind !== 'taunt') sendPair(f, text, name, key).catch(err => console.warn('chat amigo', err));
  }
  function sendPair(f, text, name, key) {
    const pid = pairId(f);
    key = key || db.ref('chats/' + pid + '/msgs').push().key;
    const m = { uid: me, name: String(name).slice(0, 20), text, at: NOW() };
    const u = {};
    u['chats/' + pid + '/msgs/' + key] = m;
    u['chats/' + pid + '/last'] = Object.assign({ k: key }, m);
    return db.ref().update(u);
  }

  let chatSysLines = [];
  function chatSys(text) { chatSysLines.push(text); renderChat(true); }

  // dibuja la conversación que corresponde (partida + la de siempre si el rival es amigo, o el chat suelto)
  function renderChat(toEnd) {
    const log = $('chatLog');
    const near = toEnd || log.scrollHeight - log.scrollTop - log.clientHeight < 40;
    const all = new Map();
    if (chatCtx.f) (pairMsgs[chatCtx.f] || new Map()).forEach((m, k) => all.set(k, m));
    else {
      gameMsgs.forEach((m, k) => all.set(k, m));
      const gf = gameFriend();
      if (gf && pairMsgs[gf]) pairMsgs[gf].forEach((m, k) => { if (!all.has(k)) all.set(k, m); });
    }
    const L = [...all.entries()].sort((a, b) => (a[1].at || 0) - (b[1].at || 0) || (a[0] < b[0] ? -1 : 1));
    log.innerHTML = '';
    if (!L.length && chatCtx.f) {
      const li = document.createElement('li'); li.className = 'sys';
      li.textContent = pairSubs[chatCtx.f] && pairSubs[chatCtx.f].loaded ? 'Todavía no se escribieron. Lo que se escriban en las partidas también queda acá.' : 'Cargando…';
      log.appendChild(li);
    }
    L.forEach(([, m]) => addChatLine(m));
    chatSysLines.forEach(t => { const li = document.createElement('li'); li.className = 'sys'; li.textContent = t; log.appendChild(li); });
    if (near) log.scrollTop = log.scrollHeight;
  }

  function addChatLine(m) {
    const li = document.createElement('li');
    li.className = (m.uid === me ? 'mine ' : '') + (m.kind === 'taunt' ? 'taunt' : '');
    const n = document.createElement('span'); n.className = 'n'; n.textContent = m.uid === me ? 'Vos' : (m.name || 'Rival');
    li.appendChild(n); li.appendChild(document.createTextNode(m.text || ''));
    $('chatLog').appendChild(li);
  }

  let tauntTimer = null;
  function showTaunt(m, opt = {}) {
    const el = $('taunt');
    el.querySelector('.who').textContent = m.uid === me ? 'Vos' : (m.name || 'Tu rival');
    el.querySelector('.txt').textContent = m.text;
    clearTimeout(tauntTimer);
    el.hidden = false;
    /* v1.63: los avisos de la partida («¡Tu turno! … ya jugó», «aceptó el desafío», …) van afuera del tablero, como el cartel de
       confirmar. Las frases del rival siguen en el centro. Si no entra afuera (celular acostado), también al centro. */
    el.classList.toggle('out', !!opt.out);
    el.style.left = el.style.top = el.style.width = '';
    if (opt.out && !placeOutside(el, 420)) { el.classList.remove('out'); el.style.left = el.style.top = el.style.width = ''; }
    void el.offsetWidth; el.classList.add('show');
    tauntTimer = setTimeout(() => { el.classList.remove('show'); tauntTimer = setTimeout(() => { el.hidden = true; }, 220); }, opt.ms || 3000);
    if (!opt.silent) sfx('check', 0, { exact: true, vol: opt.vol || 0.5 });
  }

  // se llama con cada actualización de la partida
  function onChat(chat) {
    syncPairSubs();   // si el rival es amigo, se trae la conversación de siempre
    const entries = Object.entries(chat || {}).sort((a, b) => (a[1].at || 0) - (b[1].at || 0) || (a[0] < b[0] ? -1 : 1));
    let added = false;
    entries.forEach(([k, m]) => {
      if (gameMsgs.has(k) || !m || typeof m.text !== 'string') return;
      gameMsgs.set(k, m); added = true;
      incoming(k, m, null, chatLoaded);   // al entrar a la partida, el historial se muestra sin avisos
    });
    chatLoaded = true;
    if (added) { renderChat(); markSeenView(); }
  }
  function resetChat() {
    gameMsgs.clear(); chatKeys = new Set(); chatLoaded = false; unread = 0; updateBadge(); chatSysLines = [];
    soloOff(); $('chatLog').innerHTML = ''; setChatOpen(false);
    setTimeout(syncPairSubs, 0);   // online ya cambió: suelta la conversación del rival anterior
  }

  /* ---------- Análisis de la partida ----------
     Al terminar, Stockfish (nivel máximo) evalúa todas las posiciones. Con eso:
     - Precisión de cada jugador: fórmula pública de lichess (cuánto baja tu probabilidad de ganar en cada jugada,
       promedio ponderado por la volatilidad de la partida y media armónica).
     - Clasificación de cada jugada por la probabilidad de ganar que perdiste: mejor (o la del motor), excelente < 2,
       buena < 5, imprecisión < 10, error < 20, metida de pata ≥ 20 (puntos de probabilidad, como chess.com).
     - Barra de evaluación al costado del tablero, que sigue a « ‹ › ».
     No hay análisis durante la partida (online sería trampa) ni sin Stockfish (artifact). */
  const CLS = {
    best: { icon: '★', name: 'Tremendo!!' }, excellent: { icon: '!', name: 'Muy bueno!!' }, good: { icon: '✓', name: 'Bien ahí' },
    inaccuracy: { icon: '?!', name: 'Y esto?' }, mistake: { icon: '?', name: 'Ah bue' }, blunder: { icon: '??', name: 'Calambres' }
  };
  const CLS_ORDER = ['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];
  let analysis = null;   // { done, evals: [cp desde las blancas por posición], best: [uci], cls: [por jugada], acc: { w, b } }
  const canAnalyze = () => !!ENGINE_URL && !sfFailed && chess.history().length > 0;
  function clearAnalysis() {
    if (analysis && !analysis.done) analysis.cancel = true;
    analysis = null;
    document.body.classList.remove('analyzed');
    anaBtnSet(false, 'Analizar');
    hideBest(); setClsMark(null);
  }
  const winPct = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, cp)))) - 1);
  // una posición: devuelve { cp (desde las blancas), best (uci) }
  function sfEval(fen, turn) {
    return new Promise(res => {
      let score = 0;
      sfListener = line => {
        const m = line.match(/ score (cp|mate) (-?\d+)/);
        if (m && !/ (lower|upper)bound/.test(line)) score = m[1] === 'cp' ? +m[2] : (+m[2] > 0 ? 1 : -1) * (100000 - Math.abs(+m[2]) * 100);
        if (!line.startsWith('bestmove')) return;
        sfListener = null;
        const b = line.split(' ')[1];
        res({ cp: turn === 'w' ? score : -score, best: b && b !== '(none)' ? b : null });
      };
      sf.postMessage('position fen ' + fen);
      sf.postMessage('go depth 13 movetime 600');
    });
  }
  async function startAnalysis() {
    if (!canAnalyze() || busy) return;
    if (analysis && analysis.done) { showAnalysisSummary(); return; }
    const hist = chess.history({ verbose: true }), N = hist.length;
    const run = analysis = { done: false, cancel: false, evals: [], best: [], cls: [], acc: { w: 0, b: 0 } };
    const prog = document.createElement('div'); prog.className = 'anaProg'; prog.innerHTML = '<i></i>';
    showModal('Analizando la partida', 'Preparando el motor…', [{ label: 'Cancelar', onClick: () => { run.cancel = true; if (sf) sf.postMessage('stop'); } }], { node: prog });
    try { await sfInit(); } catch (e) { closeModal(); caption('No se pudo cargar el motor de análisis'); analysis = null; return; }
    sf.postMessage('ucinewgame');
    sf.postMessage('setoption name Skill Level value 20');
    const c = new Chess();
    for (let i = 0; i <= N; i++) {
      if (run.cancel) { if (analysis === run) analysis = null; return; }
      $('mText').textContent = 'Stockfish revisa cada posición: ' + i + ' de ' + N + ' jugadas.';
      prog.firstChild.style.width = (i / (N + 1) * 100) + '%';
      let r;
      if (c.in_checkmate()) r = { cp: c.turn() === 'w' ? -100000 : 100000, best: null };
      else if (c.game_over()) r = { cp: 0, best: null };
      else r = await sfEval(c.fen(), c.turn());
      run.evals.push(r.cp); run.best.push(r.best);
      if (i < N) c.move(hist[i]);
    }
    if (run.cancel || analysis !== run) return;
    // clasificación y precisión
    const accs = { w: [], b: [] }, wins = run.evals.map(winPct);
    for (let i = 0; i < N; i++) {
      const mv = hist[i], col = mv.color, sgn = col === 'w' ? 1 : -1;
      const before = col === 'w' ? wins[i] : 100 - wins[i], after = col === 'w' ? wins[i + 1] : 100 - wins[i + 1];
      const loss = Math.max(0, before - after);
      const isBest = run.best[i] && run.best[i].slice(0, 4) === mv.from + mv.to;
      run.cls.push(isBest || loss < 0.5 ? 'best' : loss < 2 ? 'excellent' : loss < 5 ? 'good' : loss < 10 ? 'inaccuracy' : loss < 20 ? 'mistake' : 'blunder');
      accs[col].push(Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669)));
    }
    // precisión de la partida (como lichess): promedio ponderado por volatilidad y media armónica
    const win = Math.max(2, Math.min(8, Math.floor(N / 10)));
    const vol = [];
    for (let i = 0; i < N; i++) {
      const w = wins.slice(Math.max(0, i - win + 1), i + 2), m = w.reduce((a, b) => a + b, 0) / w.length;
      vol.push(Math.max(0.5, Math.min(12, Math.sqrt(w.reduce((a, b) => a + (b - m) * (b - m), 0) / w.length))));
    }
    ['w', 'b'].forEach(col => {
      const idx = hist.map((m, i) => m.color === col ? i : -1).filter(i => i >= 0);
      const a = accs[col];
      if (!a.length) { run.acc[col] = 0; return; }
      const wsum = idx.reduce((s, i) => s + vol[i], 0), wmean = idx.reduce((s, i, k) => s + vol[i] * a[k], 0) / wsum;
      const harm = a.length / a.reduce((s, x) => s + 1 / Math.max(x, 1), 0);
      run.acc[col] = Math.round((wmean + harm) / 2);
    });
    run.done = true;
    document.body.classList.add('analyzed');
    anaBtnSet(true, 'Ver análisis');
    updatePlayers(); updateHist(); layout();
    showAnalysisSummary();
  }
  function showAnalysisSummary() {
    if (!analysis || !analysis.done) return;
    const t = document.createElement('table'); t.className = 'anaSum';
    const nameOfSide = c => online ? (c === localColor ? 'Vos' : (online.oppName || 'Rival')) : vsCpu ? (c === localColor ? 'Vos' : 'CPU') : sidePl(c);
    const cnt = col => { const o = {}; analysis.cls.forEach((c, i) => { if ((i % 2 === 0 ? 'w' : 'b') === col) o[c] = (o[c] || 0) + 1; }); return o; };
    const first = localColor, second = opp(localColor), A = cnt(first), B = cnt(second);
    let html = '<tr><th></th><th>' + nameOfSide(first) + '</th><th>' + nameOfSide(second) + '</th></tr>';
    html += '<tr class="accRow"><td>Precisión</td><td>' + analysis.acc[first] + ' %</td><td>' + analysis.acc[second] + ' %</td></tr>';
    CLS_ORDER.forEach(k => { html += '<tr><td><span class="cls ' + k + '">' + CLS[k].icon + '</span> ' + CLS[k].name + '</td><td>' + (A[k] || 0) + '</td><td>' + (B[k] || 0) + '</td></tr>'; });
    t.innerHTML = html;
    const box = document.createElement('div');
    box.appendChild(evalGraph()); box.appendChild(t);
    showModal('Análisis de la partida', 'Tocá el gráfico para ir a esa jugada, o recorrelas con « ‹ › ».',
      [{ label: 'Revisar jugadas', primary: true, onClick: () => viewAt(1) }, { label: 'Cerrar' }], { node: box });
  }
  // gráfico de la ventaja a lo largo de la partida (blanco = ventaja de las blancas); puntos en los errores
  function evalGraph() {
    const N = analysis.evals.length - 1, W = Math.max(1, N);
    const w = analysis.evals.map(winPct);
    const g = document.createElement('div'); g.className = 'anaGraph';
    const pts = w.map((v, i) => (i / W * 100).toFixed(2) + ',' + (100 - v).toFixed(2)).join(' ');
    g.innerHTML = '<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' +
      '<polygon points="0,100 ' + pts + ' 100,100" fill="#fbf7ee"/>' +
      '<line x1="0" y1="50" x2="100" y2="50" stroke="#7a5c43" stroke-width="0.6" vector-effect="non-scaling-stroke" stroke-dasharray="3 3"/></svg>' +
      '<i class="cur"></i>';
    analysis.cls.forEach((c, i) => {
      if (c !== 'mistake' && c !== 'blunder' && c !== 'inaccuracy') return;
      const d = document.createElement('b'); d.className = 'cls ' + c;
      d.style.left = ((i + 1) / W * 100) + '%'; d.style.top = (100 - w[i + 1]) + '%';
      d.title = Math.ceil((i + 1) / 2) + ((i + 1) % 2 ? '. ' : '… ') + CLS[c].name;
      g.appendChild(d);
    });
    g.addEventListener('click', e => {
      const r = g.getBoundingClientRect(), ply = Math.round((e.clientX - r.left) / r.width * W);
      closeModal(); viewAt(Math.max(1, Math.min(N, ply)));
    });
    return g;
  }
  // el botón queda siempre a la vista en el Menú (v1.61): deshabilitado hasta que se pueda analizar
  function anaBtnSet(on, t) { $('anaBtn').disabled = !on; $('anaBtn').querySelector('.t').textContent = t; }
  $('anaBtn').addEventListener('click', () => startAnalysis());
  // ícono de la clasificación de la jugada revisada, sobre la pieza que la hizo
  let clsAt = null;   // { sq, cls }
  function setClsMark(sq, c) {
    clsAt = sq && c ? { sq, cls: c } : null;
    [$('clsMark')].forEach(el => {
      el.hidden = !clsAt;
      if (!clsAt) return;
      el.className = 'cls ' + c; el.textContent = CLS[c].icon; el.title = CLS[c].name;
    });
    if (!clsAt) return;
    const f = FILES.indexOf(sq[0]), r = Number(sq[1]) - 1;
    const bc = botColor(), col = bc === 'w' ? f : 7 - f, row = bc === 'w' ? 7 - r : r;
    Object.assign($('clsMark').style, { left: ((col + 1) / 8 * 100) + '%', top: (row / 8 * 100) + '%' });
  }
  /* --- Fin de partida sobre el tablero (v1.46): mate, tiempo o abandono → copa verde sobre el rey ganador (salta dos veces)
     y el perdedor se cae 90° con tres estrellitas amarillas que laten; tablas → apretón de manos en los dos reyes.
     Íconos de copa y apretón de manos: Lucide (licencia ISC). --- */
  const END_ICON = {
    win: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>',
    draw: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/><path d="m21 3 1 11h-2"/><path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"/><path d="M3 4h8"/></svg>'
  };
  const STAR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#f2b52e" stroke="#7a4a08" stroke-width="1.2" stroke-linejoin="round" d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z"/></svg>';
  function makeEndSet(parent) {
    const mk = () => { const e = document.createElement('span'); e.className = 'endMark'; e.hidden = true; parent.appendChild(e); return e; };
    const st = document.createElement('span');
    st.className = 'endStars'; st.hidden = true; st.innerHTML = STAR_SVG + STAR_SVG + STAR_SVG;
    parent.appendChild(st);
    return { a: mk(), b: mk(), stars: st };
  }
  const end2d = makeEndSet(board2d);
  let endCur = null, endFxFor = null;   // endCur: lo que se muestra ahora; endFxFor: el final que ya se animó
  function endInfo() {
    if (!ended || ended.reason === 'aborted' || viewPos) return null;
    const w = kingSquare2d(chess, 'w'), b = kingSquare2d(chess, 'b');
    if (!w || !b) return null;
    if (ended.result === 'draw') return { draw: true, a: w, b };
    return { a: ended.result === 'w' ? w : b, lose: ended.result === 'w' ? b : w };
  }
  function restartCls(el, c) { el.classList.remove(c); void el.offsetWidth; el.classList.add(c); }
  function refreshEndMarks() {
    const E = endInfo(), fresh = !!E && endFxFor !== ended;
    if (E) endFxFor = ended;
    endCur = E;
    const anim = fresh && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    // 2D: la imagen del rey perdedor se tumba; la del ganador salta
    board2d.querySelectorAll('.sq2').forEach(cell => {
      const im = cell.querySelector('img.pc'), sq = cell.dataset.sq;
      if (!im) return;
      cell.classList.toggle('fallenSq', !!E && E.lose === sq);
      if (E && E.lose === sq) {
        if (!im.classList.contains('fallen')) {
          im.classList.add('fallen');
          if (anim) { im.classList.add('falling'); im.addEventListener('animationend', () => im.classList.remove('falling'), { once: true }); }
        }
      } else im.classList.remove('fallen', 'falling');
      if (anim && E && !E.draw && E.a === sq) { restartCls(im, 'cheer'); im.addEventListener('animationend', () => im.classList.remove('cheer'), { once: true }); }
    });
    [[end2d, true]].forEach(([S, on]) => {
      const kind = E && (E.draw ? 'draw' : 'win');
      [S.a, S.b].forEach((el, i) => {
        el.hidden = !on || !E || (i === 1 && !E.draw);
        if (el.hidden) return;
        el.className = 'endMark ' + kind;
        el.innerHTML = END_ICON[kind];
        el.title = E.draw ? 'Tablas' : 'Ganador';
        if (anim) restartCls(el, 'pop');
      });
      S.stars.hidden = !on || !E || !E.lose;
      if (!S.stars.hidden && anim) restartCls(S.stars, 'late');
    });
    if (E) {
      const pos = (el, sq, dx, dy) => {
        const f = FILES.indexOf(sq[0]), r = Number(sq[1]) - 1;
        const bc = botColor(), col = bc === 'w' ? f : 7 - f, row = bc === 'w' ? 7 - r : r;
        Object.assign(el.style, { left: ((col + dx) / 8 * 100) + '%', top: ((row + dy) / 8 * 100) + '%' });
      };
      pos(end2d.a, E.a, 1, 0);
      if (E.draw) pos(end2d.b, E.b, 1, 0);
      if (E.lose) pos(end2d.stars, E.lose, 0.5, 0.22);
    }
  }
  // la barra de evaluación en la posición n (0 = inicial)
  function showEval(n) {
    if (!analysis || !analysis.done) return;
    const cp = analysis.evals[Math.min(n, analysis.evals.length - 1)];
    const bar = $('evalBar'), w = winPct(cp);
    bar.classList.toggle('flip', botColor() === 'b');   // el color de abajo es el del jugador local
    bar.querySelector('i').style.height = w + '%';
    const mate = Math.abs(cp) >= 50000 ? Math.round((100000 - Math.abs(cp)) / 100) : null;
    const txt = mate === null ? (Math.abs(cp) / 100).toFixed(1) : mate ? 'M' + mate : '#';
    const whiteAhead = cp >= 0, whiteBottom = botColor() === 'w';
    bar.querySelector('.top').textContent = whiteAhead !== whiteBottom ? txt : '';
    bar.querySelector('.bot').textContent = whiteAhead === whiteBottom ? txt : '';
  }
  // comentario de la jugada n (1 = la primera) para el renglón de abajo
  function moveComment(n) {
    const h = chess.history({ verbose: true }), mv = h[n - 1], c = analysis.cls[n - 1];
    let s = Math.ceil(n / 2) + (n % 2 ? '. ' : '… ') + sanEs(mv.san) + ' · ' + CLS[c].name;
    const b = analysis.best[n - 1];
    if (b && c !== 'best') {
      const t = new Chess(); for (let i = 0; i < n - 1; i++) t.move(h[i]);
      const bm = t.move({ from: b.slice(0, 2), to: b.slice(2, 4), promotion: b[4] || 'q' });
      if (bm) s += ' · Lo mejor era ' + sanEs(bm.san) + ' (flecha verde)';
    }
    return s;
  }

  board2d.hidden = false;
  $('loading').hidden = true;
  drawMarks(); updateHist(); updateStatus(); layout();
  const code = location.hash.slice(1);
  if (code && HAS_FB) enterOnline(code);
  else if (new URLSearchParams(location.search).has('tutor')) setupCpu(true);
  else chooseMode();
  if (HAS_FB) fbResume();
  document.fonts.ready.then(layout);
