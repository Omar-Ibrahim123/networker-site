// Hero: the tap, the ripple through the headline, Omar's profile. The 3D badge is hero-badge.js, loaded only where it can run.

export async function mount(el, ctx) {
  const $ = s => el.querySelector(s);
  const h1 = $('h1'), status = $('.hero-status'), tap = $('.hero-tap'), phone = $('.hero-phone'), screen = $('.hero-screen'), sheet = $('.hero-sheet'), card = $('template').content.firstElementChild;
  const small = matchMedia('(max-width:999px),(max-height:560px)');
  let taps = 0, badge = null, sheetTimer = 0;

  /* The profile: a sheet on a small screen, inside the drawn phone on a big one. */
  function showProfile(first) {
    if (first) { screen.append(card.cloneNode(true)); sheet.append(card.cloneNode(true)); }
    if (small.matches) {
      clearTimeout(sheetTimer);
      sheetTimer = setTimeout(() => { sheet.hidden = false; void sheet.offsetWidth; sheet.classList.add('open'); }, ctx.reduce ? 0 : first ? 620 : 120);   // let the ripple be seen first
    } else {
      // On a short screen the phone comes up far enough to show the whole profile.
      const c = screen.querySelector('.hero-card'), low = c.lastElementChild.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom + 22;
      if (first && low > 0) phone.style.translate = `0 ${-Math.round(low)}px`;
      if (ctx.reduce) return;
      if (first) {
        c.animate([{ clipPath: 'circle(0% at 0% 22%)' }, { clipPath: 'circle(150% at 0% 22%)' }], { duration: 620, delay: 130, easing: 'cubic-bezier(.4,.1,.2,1)', fill: 'backwards' });   // opens from the side the badge is on
        [...c.children].forEach((n, i) => n.animate([{ transform: 'translateY(22px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 480, delay: 260 + i * 55, easing: 'cubic-bezier(.23,1,.32,1)', fill: 'backwards' }));
      } else c.animate([{ transform: 'scale(1)' }, { transform: 'scale(.975)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
    }
  }
  function closeSheet(back = true) { clearTimeout(sheetTimer); if (back && sheet.contains(document.activeElement)) tap.focus({ preventScroll: true }); sheet.classList.remove('open'); }
  $('.hero-close').addEventListener('click', closeSheet);
  sheet.addEventListener('click', e => { if (e.target.closest('.hero-book')) closeSheet(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
  new IntersectionObserver(l => { if (l.at(-1).intersectionRatio < .35) closeSheet(); }, { rootMargin: '-1px', threshold: [0, .35, .7] }).observe(el);

  /* One ripple from the "Tap here" mark, with the sticker behind it. Letters it passes are knocked outward and spring back. The canvas lights the same ring. */
  const letters = headline(h1);
  function connect() {
    const r = tap.getBoundingClientRect(), o = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height * .84, first = !taps++;
    status.textContent = first ? "That's a tap. This is what guests see." : 'Each pair counts once.';
    ctx.emit('tap', { first, x, y });
    ctx.sound.play('tap');
    navigator.vibrate?.(12);
    if (!ctx.reduce) {
      letters.ripple(x, y, first ? 1 : .6);
      badge?.ripple(x - o.left, y - o.top, first ? 1 : .6);
      if (!small.matches) phone.animate([{ transform: 'none' }, { transform: 'translate(-1.5em,-.5em) rotate(-3.2deg)', offset: .2, easing: 'cubic-bezier(.3,0,.3,1)' }, { transform: 'translate(.35em,.1em) rotate(.7deg)', offset: .56, easing: 'ease-in-out' }, { transform: 'none' }], { duration: 760, easing: 'cubic-bezier(.2,.8,.3,1)' });
    }
    showProfile(first);
  }
  tap.addEventListener('click', e => { if (e.detail && badge?.dragged()) return;   // letting go of the badge after a swing isn't a tap
    badge?.press(); connect(); });

  if (!ctx.gl) return el.classList.add('plain');
  // The 3D badge has 4 seconds to be ready; after that the still one stays for good.
  let late = false;
  const giveUp = () => { late = true; el.classList.add('plain'); el.classList.remove('live', 'held', 'flipped'); $('.hero-hit').style.cssText = $('.hero-stage').style.cssText = ''; badge = null; };
  const timer = setTimeout(giveUp, 4000);
  try {
    const m = await import('./hero-badge.js');
    const b = await m.hang(el, { ctx, small, rippleAt, reach: connect, late: () => late, fail: giveUp });
    clearTimeout(timer);
    if (!late) badge = b;
  } catch (e) { clearTimeout(timer); giveUp(); console.warn('hero badge', e); }
}

/** How far the ripple has travelled (px) t seconds after a tap. Fast out, then easing off. */
const rippleAt = (t, size) => size * 1.3 * (1 - Math.exp(-t * 1.55));

function headline(h1) {
  let raf = 0, layer = null, set = [];
  // A copy of each letter, laid exactly over the real one. The real text stays put (only see-through), so layout,
  // kerning and screen readers never notice.
  function lift() {
    drop();
    layer = document.createElement('span'); layer.className = 'hero-letters'; layer.setAttribute('aria-hidden', 'true');
    const range = document.createRange(), spots = [];
    h1.querySelectorAll('span').forEach(line => { const t = line.firstChild; for (let i = 0; i < t.length; i++) { if (t.data[i] === ' ') continue; range.setStart(t, i); range.setEnd(t, i + 1); spots.push([t.data[i], range.getBoundingClientRect()]); } });
    set = spots.map(([c, r]) => { const n = document.createElement('i'); n.textContent = c; layer.append(n); return { n, r, cx: r.left + r.width / 2, cy: r.top + r.height / 2, p: 0, v: 0, hit: false }; });
    h1.append(layer);
    const at = set.map(l => { range.selectNodeContents(l.n); return range.getBoundingClientRect(); });
    set.forEach((l, i) => { l.n.style.left = l.r.left - at[i].left + 'px'; l.n.style.top = l.r.top - at[i].top + 'px'; });
    h1.classList.add('lifted');
  }
  function drop() { cancelAnimationFrame(raf); raf = 0; layer?.remove(); layer = null; set = []; h1.classList.remove('lifted'); }
  return {
    ripple(x, y, power) {
      lift();
      const size = Math.max(innerWidth, 700), em = parseFloat(getComputedStyle(h1).fontSize);
      set.forEach(l => { const dx = l.cx - x, dy = l.cy - y; l.d = Math.hypot(dx, dy) || 1; l.ux = dx / l.d; l.uy = dy / l.d; l.kick = power * em * 9.5 * Math.max(.34, 1 - l.d / (size * 1.05)); });
      const t0 = performance.now(); let last = t0;
      const frame = now => {
        const r = rippleAt((now - t0) / 1000, size); let dt = Math.min(.05, (now - last) / 1000), busy = false; last = now;
        for (; dt > 0; dt -= 1 / 240) for (const l of set) {
          if (!l.hit && r >= l.d) { l.hit = true; l.v = l.kick; }
          l.v += (-330 * l.p - 15 * l.v) / 240; l.p += l.v / 240;
        }
        for (const l of set) {
          if (!l.hit || Math.abs(l.p) > .15 || Math.abs(l.v) > 4) busy = true;
          const k = l.p / em;   // lean away from the ring, and grow a little, as if lifted
          l.n.style.transform = `translate(${(l.ux * l.p).toFixed(2)}px,${(l.uy * l.p).toFixed(2)}px) rotate(${(k * l.uy * -34).toFixed(2)}deg) scale(${(1 + Math.max(-.1, k * .42)).toFixed(4)})`;
        }
        if (busy && now - t0 < 4000) raf = requestAnimationFrame(frame); else drop();
      };
      raf = requestAnimationFrame(frame);
    },
  };
}
