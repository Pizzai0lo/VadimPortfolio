(() => {
  'use strict';

  const wrap = (index, length) => (index + length) % length;

  function initTouchFeedback() {
    const touch = matchMedia('(hover: none), (pointer: coarse)');
    const controls = [
      '.menu-toggle', '.menu a', '.action', '.case-card', '.arrows button', '.preview-image',
      '.service-row button', '.filters button', '.project-tile', '.testimonial-attribution button',
      '.thumbnail-rail button', '.footer-main nav a', '.socials a', '.footer-contact a', '.footer-bottom button',
    ].join(',');
    let pressed;

    function clearPress() {
      pressed?.control.classList.remove('is-pressed');
      pressed = null;
    }

    function endPress(event) {
      if (pressed?.id === event.pointerId) clearPress();
    }

    document.getElementById('site').addEventListener('pointerdown', event => {
      if (!touch.matches || event.pointerType === 'mouse' || !event.isPrimary || event.button !== 0) return;
      const control = event.target.closest(controls);
      if (!control || control.closest(':disabled,[inert]')) return;

      clearPress();
      pressed = { id: event.pointerId, control };
      control.classList.add('is-pressed');
    }, { passive: true });

    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      window.addEventListener(type, endPress, { capture: true, passive: true });
    }
    window.addEventListener('blur', clearPress);
    window.addEventListener('pagehide', clearPress);
  }

  function bindArrows(container, move) {
    const buttons = [...container.querySelectorAll('button')];
    buttons.forEach((button, index) => {
      button.addEventListener('click', () => move(index === 0 ? -1 : 1));
    });
    return buttons;
  }

  function initSiteIntro() {
    const root = document.documentElement;
    const overlay = document.querySelector('.site-intro');
    const site = document.getElementById('site');
    const video = overlay.querySelector('video');
    const logo = overlay.querySelector('.intro-logo');
    const target = site.querySelector('.header-brand .wordmark');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    if (root.dataset.intro !== 'pending' || motion.matches || !logo.animate) {
      delete root.dataset.intro;
      overlay.remove();
      return;
    }

    const events = new AbortController();
    const { signal } = events;
    const wasInert = site.inert;
    let flight;
    const deadline = setTimeout(finish, 9_500);
    site.inert = true;
    root.dataset.intro = 'playing';

    function finish() {
      if (signal.aborted) return;
      events.abort();
      clearTimeout(deadline);
      video.pause();
      flight?.cancel();
      overlay.remove();
      site.inert = wasInert;
      delete root.dataset.intro;
      document.dispatchEvent(new Event('site-intro-complete'));
    }

    function fly() {
      const from = logo.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      if (!from.width || !to.width) {
        finish();
        return;
      }

      flight?.cancel();
      Object.assign(logo.style, {
        left: `${from.left}px`,
        top: `${from.top}px`,
        width: `${from.width}px`
      });
      logo.classList.add('is-flying');
      const scale = to.width / from.width;
      flight = logo.animate([
        { transform: 'translate3d(0,0,0) scale(1)' },
        { transform: `translate3d(${to.left - from.left}px,${to.top - from.top}px,0) scale(${scale})` }
      ], { duration: 840, easing: 'cubic-bezier(0.76, 0, 0.24, 1)', fill: 'forwards' });

      flight.finished.then(() => {
        // Swap to the real Header logo in the same frame it rises above the backdrop.
        logo.hidden = true;
        root.dataset.intro = 'reveal';
        overlay.animate([{ opacity: 1 }, { opacity: 0 }],
          { duration: 620, easing: 'ease-out', fill: 'forwards' }).finished.then(finish, finish);
      }, () => {});
    }

    function playIntro() {
      return new Promise(resolve => {
        const mediaEvents = new AbortController();
        const timeout = setTimeout(() => settle(false), 6_500);
        function settle(ended) {
          if (mediaEvents.signal.aborted) return;
          mediaEvents.abort();
          clearTimeout(timeout);
          resolve(ended);
        }
        const options = { signal: mediaEvents.signal };
        signal.addEventListener('abort', () => settle(false), options);
        video.addEventListener('ended', () => settle(true), options);
        video.addEventListener('error', () => settle(false), options);
        video.src = video.dataset.src;
        video.play().catch(() => settle(false));
      });
    }

    motion.addEventListener('change', () => { if (motion.matches) finish(); }, { signal });
    window.addEventListener('pagehide', finish, { signal });
    window.addEventListener('resize', () => {
      if (root.dataset.intro === 'flying') fly();
    }, { signal });
    overlay.addEventListener('wheel', event => event.preventDefault(), { signal, passive: false });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') finish();
      if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) {
        event.preventDefault();
      }
    }, { signal });

    async function run() {
      const decoding = Promise.all([logo.decode(), target.decode()]).catch(finish);
      const ended = await playIntro();
      await decoding;
      if (signal.aborted) return;

      video.pause();
      if (!ended) {
        video.hidden = true;
        await logo.animate([{ opacity: 0 }, { opacity: 1 }],
          { duration: 110, fill: 'forwards' }).finished;
        if (signal.aborted) return;
      }
      video.hidden = true;
      root.dataset.intro = 'flying';
      fly();
    }
    run().catch(finish);
  }

  function initShowreel() {
    const section = document.querySelector('.showreel');
    if (!section || !window.IntersectionObserver) return;
    const video = section.querySelector('video');
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const slowDisplay = matchMedia('(update: slow)');
    const smallScreen = matchMedia('(max-width: 767px)');
    let visible = false;
    let frame = 0;

    function syncPlayback() {
      if (!visible || document.hidden || reducedMotion.matches || document.documentElement.hasAttribute('data-intro')) {
        video.pause();
        return;
      }
      if (!video.hasAttribute('src')) video.src = video.dataset.src;
      video.muted = true;
      if (video.paused) video.play().catch(() => {});
    }

    function scheduleParallax() {
      if (!visible || frame || reducedMotion.matches || slowDisplay.matches) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!visible || reducedMotion.matches || slowDisplay.matches) return;
        const bounds = section.getBoundingClientRect();
        const overscan = -parseFloat(getComputedStyle(video).top) - .5;
        if (overscan <= 0) return;
        const distance = (innerHeight - bounds.height) / 2 - bounds.top;
        const strength = smallScreen.matches ? .22 : .65;
        // Ease toward the overscan limit so the crop never exposes an edge.
        const offset = overscan * Math.tanh(distance * strength / overscan);
        video.style.setProperty('--showreel-offset', `${offset}px`);
      });
    }

    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio > 0;
      syncPlayback();
      scheduleParallax();
    }, { threshold: [0, .001] }).observe(section);

    window.addEventListener('scroll', scheduleParallax, { passive: true });
    window.addEventListener('resize', scheduleParallax);
    document.addEventListener('visibilitychange', syncPlayback);
    document.addEventListener('site-intro-complete', syncPlayback, { once: true });
    slowDisplay.addEventListener('change', scheduleParallax);
    reducedMotion.addEventListener('change', () => {
      syncPlayback();
      if (reducedMotion.matches && video.hasAttribute('src')) {
        video.removeAttribute('src');
        video.load();
      }
      scheduleParallax();
    });
  }

  function initScrollReveals() {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    if (motion.matches || !window.IntersectionObserver || !Element.prototype.animate) return;

    const heroOrder = ['.hero-note', '.hero-date', '.hero-title', '.hero-actions', '.hero-preview'];
    const riseSelectors = [
      ...heroOrder, '.studio-note', '.studio-title', '.studio-copy', '.tools-card',
      '.studio-cards > *', '.services-title', '.services-note', '.services-actions',
      '.filters', '.work-note', '.work-title', '.testimonials-head > *',
      '.footer-brand', '.footer-studio > p', '.socials', '.footer-main > nav',
      '.footer-contact > *', '.footer-bottom > *'
    ].join(',');
    const fadeSelectors = [
      '.service-portrait', '.service-row', '.gallery-viewport', '.gallery-info',
      '.gallery-head', '.testimonial-attribution', '.thumbnail-rail', '.quote-wrap',
      '.footer-graphic', '.showreel-media'
    ].join(',');
    const pending = new Set(document.querySelectorAll(`${riseSelectors},${fadeSelectors}`));
    const running = new Map();
    const events = new AbortController();
    const { signal } = events;
    const smallScreen = matchMedia('(max-width: 767px)');
    const easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
    const header = document.querySelector('.header');
    let observer;

    function inReadingOrder(entries) {
      if (entries[0].target.closest('.hero')) {
        const heroRank = el => heroOrder.findIndex(selector => el.matches(selector));
        return entries.sort((a, b) => heroRank(a.target) - heroRank(b.target));
      }

      const rows = [];
      entries.sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top ||
        a.boundingClientRect.left - b.boundingClientRect.left);
      for (const entry of entries) {
        const rect = entry.boundingClientRect;
        let row = rows.at(-1);
        // Share a row when boxes overlap vertically and sit alongside one another.
        if (!row || rect.top > row.bottom || row.entries.some(item => {
          const other = item.boundingClientRect;
          return rect.left < other.right - 2 && rect.right > other.left + 2;
        })) {
          row = { entries: [], bottom: rect.bottom };
          rows.push(row);
        }
        row.bottom = Math.min(row.bottom, rect.bottom);
        row.entries.push(entry);
      }
      return rows.flatMap(row => row.entries.sort((a, b) =>
        a.boundingClientRect.left - b.boundingClientRect.left));
    }

    function release(element) {
      observer?.unobserve(element);
      pending.delete(element);
      element.classList.remove('scroll-reveal-pending');
    }

    function finishIfIdle() {
      if (pending.size || running.size) return;
      observer?.disconnect();
      events.abort();
    }

    function show(element, delay) {
      release(element);
      if (element.contains(document.activeElement)) return;
      const small = smallScreen.matches;
      const keyframes = element.matches(riseSelectors)
        ? [{ opacity: 0, translate: `0 ${small ? 12 : 20}px` }, { opacity: 1, translate: '0 0' }]
        : [{ opacity: 0 }, { opacity: 1 }];
      const animation = element.animate(keyframes, {
        duration: (small ? 520 : 640) * 1.2, delay, easing, fill: 'backwards'
      });
      running.set(element, animation);
      function settle() {
        running.delete(element);
        finishIfIdle();
      }
      animation.finished.then(settle, settle);
    }

    function stop() {
      for (const element of pending) release(element);
      for (const animation of running.values()) animation.cancel();
      finishIfIdle();
    }

    function revealEntries(entries) {
      const groups = new Map();
      try {
        for (const entry of entries) {
          if (!entry.isIntersecting || !pending.has(entry.target)) continue;
          const section = entry.target.closest('section, footer');
          if (!groups.has(section)) groups.set(section, []);
          groups.get(section).push(entry);
        }
        for (const group of groups.values()) {
          const step = Math.min(smallScreen.matches ? 60 : 80, 200 / Math.max(1, group.length - 1));
          inReadingOrder(group).forEach(({ target }, index) => show(target, index * step));
        }
        finishIfIdle();
      } catch {
        stop();
      }
    }

    function visibleEntries(top, bottom, candidates) {
      const entries = [];
      for (const target of candidates) {
        const rect = target.getBoundingClientRect();
        if (rect.bottom > top && rect.top < bottom) {
          entries.push({ target, boundingClientRect: rect, isIntersecting: true });
        }
      }
      return entries;
    }

    function revealAtPageEnd() {
      const { clientHeight, scrollHeight } = document.documentElement;
      if (window.scrollY + clientHeight < scrollHeight - 2) return;
      // At the scroll limit, elements near the bottom cannot reach the normal trigger line.
      revealEntries(visibleEntries(header.getBoundingClientRect().bottom, clientHeight, pending));
    }

    function observeViewport(showInitialHero = false) {
      if (signal.aborted) return;
      const height = document.documentElement.clientHeight;
      const headerBottom = Math.ceil(header.getBoundingClientRect().bottom);
      // Percentage root margins are width-based. Use pixels for a viewport-height boundary.
      const inset = Math.round(height * .18);
      observer?.disconnect();
      observer = new IntersectionObserver(entries => {
        revealEntries(entries.filter(({ boundingClientRect, intersectionRatio }) => {
          const size = boundingClientRect.height;
          // Small elements need a larger fraction to reach a comparable visible depth.
          return intersectionRatio >= (size <= 180 ? .1 : size <= 360 ? .05 : .025);
        }));
      }, { rootMargin: `-${headerBottom}px 0px -${inset}px 0px`, threshold: [.025, .05, .1] });

      if (showInitialHero) {
        const hero = [...pending].filter(element => element.closest('.hero'));
        revealEntries(visibleEntries(headerBottom, height, hero));
      }
      for (const element of pending) {
        observer.observe(element);
      }
      revealAtPageEnd();
    }

    function start() {
      if (signal.aborted) return;
      observeViewport(true);
      window.addEventListener('resize', () => observeViewport(), { signal });
      window.addEventListener('scroll', revealAtPageEnd, { passive: true, signal });
    }

    document.addEventListener('focusin', ({ target }) => {
      for (let element = target; element instanceof Element; element = element.parentElement) {
        if (pending.has(element)) release(element);
        running.get(element)?.cancel();
      }
      finishIfIdle();
    }, { signal });
    motion.addEventListener('change', event => { if (event.matches) stop(); }, { signal });

    for (const element of pending) {
      if (!element.contains(document.activeElement)) element.classList.add('scroll-reveal-pending');
      else pending.delete(element);
    }

    if (document.documentElement.hasAttribute('data-intro')) {
      document.addEventListener('site-intro-complete', start, { once: true, signal });
    } else {
      start();
    }
  }

  function initHeroClock() {
    const clock = document.querySelector('.hero-date');
    const weekday = clock.querySelector('.lime').firstChild;
    const time = clock.querySelector('time');
    const timeText = time.firstChild;
    const format = {
      weekday: 'long', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
      day: '2-digit', month: 'short', year: 'numeric'
    };
    const second = 1_000;
    let formatter, zone, timer;
    let offset = 0;
    let nextSync = 0;
    let syncing = false;
    let lastDeviceTime = Date.now();
    let lastTick = performance.now();

    function update() {
      clearTimeout(timer);
      const deviceTime = Date.now();
      const tick = performance.now();
      if (Math.abs((deviceTime - lastDeviceTime) - (tick - lastTick)) > 2_000) {
        offset = 0;
        nextSync = 0;
      }
      lastDeviceTime = deviceTime;
      lastTick = tick;

      const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (!formatter || deviceZone !== zone) {
        zone = deviceZone;
        try {
          formatter = new Intl.DateTimeFormat('en-US', { ...format, timeZone: zone });
        } catch {
          formatter = new Intl.DateTimeFormat('en-US', format);
        }
      }

      const now = new Date(deviceTime + offset);
      const parts = Object.fromEntries(formatter.formatToParts(now).map(({ type, value }) => [type, value]));
      const day = parts.weekday.toUpperCase();
      const label = `${parts.hour}:${parts.minute}:${parts.second} — ${parts.day} ${parts.month.toUpperCase()} ${parts.year.padStart(4, '0')}`;
      if (weekday.nodeValue !== day) weekday.nodeValue = day;
      if (timeText.nodeValue !== label) timeText.nodeValue = label;
      const datetime = now.toISOString().slice(0, 19) + 'Z';
      if (time.dateTime !== datetime) time.dateTime = datetime;
      timer = setTimeout(update, second - (now.getTime() % second));

      if (location.protocol === 'https:' && navigator.onLine && !syncing && tick >= nextSync) {
        void sync(tick, deviceTime);
      }
    }

    async function sync(sentTick, sentDeviceTime) {
      syncing = true;
      nextSync = sentTick + 60 * 60 * second;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3_000);
      let correction = 0;
      try {
        // Use the HTTPS host's clock when it provides a fresh HTTP Date.
        const response = await fetch(location.pathname + location.search, {
          method: 'HEAD', cache: 'no-store', mode: 'same-origin', signal: controller.signal
        });
        const serverTime = Date.parse(response.headers.get('Date'));
        const elapsed = performance.now() - sentTick;
        const received = Date.now();
        if (response.ok && Number.isFinite(serverTime) && Number(response.headers.get('Age')) === 0 &&
            Math.abs(received - sentDeviceTime - elapsed) < 1_000 && navigator.onLine) {
          correction = Math.round(serverTime + elapsed / 2 - received);
        }
      } catch {
        // The device clock is available even when the host cannot be reached.
      } finally {
        clearTimeout(timeout);
        syncing = false;
        offset = correction;
        update();
      }
    }

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) update();
    });
    window.addEventListener('pageshow', update);
    window.addEventListener('focus', update);
    window.addEventListener('online', () => {
      nextSync = 0;
      update();
    });
    window.addEventListener('offline', () => {
      offset = 0;
      update();
    });
    update();
  }

  function readWorkProjects() {
    return [...document.querySelectorAll('#work .gallery-track > [data-project]')].map(card => {
      const info = card.querySelector('.project-info');
      return {
        id: card.dataset.project,
        categories: card.dataset.categories.split('|'),
        card, info,
        heading: info.querySelector('h3'),
        description: info.querySelector('p'),
        year: info.querySelector('span'),
        button: card.querySelector('.project-tile'),
        crop: card.querySelector('.project-crop'),
        image: card.querySelector('img'),
      };
    });
  }

  function initPreviews(projects) {
    if (!projects.length) return;
    const preview = document.querySelector('.hero-preview');
    const firstCaption = preview.querySelector('[data-preview-copy]');
    const firstImage = preview.querySelector('[data-preview-image]');
    const captionTrack = firstCaption.parentElement;
    const imageTrack = firstImage.parentElement;
    const captions = [];
    const images = [];
    projects.forEach((project, index) => {
      const caption = index ? firstCaption.cloneNode(false) : firstCaption;
      const slide = index ? firstImage.cloneNode(true) : firstImage;
      const image = slide.querySelector('img');
      const name = project.heading.textContent;
      const detail = document.createElement('span');
      detail.className = 'lime';
      detail.textContent = project.description.textContent;
      const year = ` (’${project.year.textContent.trim().slice(-2)})`;
      const yearOnTitle = project.id === 'clari-fi' || project.id === 'tmnt';
      if (yearOnTitle) caption.replaceChildren(name + year, document.createElement('br'), detail);
      else caption.replaceChildren(name, document.createElement('br'), detail, year);
      caption.dataset.project = slide.dataset.project = project.id;
      slide.dataset.categories = project.categories.join('|');
      slide.dataset.year = project.year.textContent.trim();
      slide.setAttribute('aria-label', `Explore ${name} in Selected Work`);
      image.src = project.image.getAttribute('src');
      image.alt = project.image.alt;
      caption.hidden = slide.hidden = index !== 0;
      captions.push(caption);
      images.push(slide);
      if (index) {
        captionTrack.append(caption);
        imageTrack.append(slide);
      }
    });
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const duration = 400;
    const easing = 'cubic-bezier(0.45, 0, 0.55, 1)';
    let current = captions.findIndex(caption => !caption.hidden);
    let pendingSteps = 0;
    let animations = null;

    function move(direction) {
      const next = wrap(current + direction, images.length);
      const outgoing = images[current];
      const incoming = images[next];
      const oldCaption = captions[current];
      const newCaption = captions[next];
      current = next;

      if (reducedMotion.matches) {
        oldCaption.hidden = outgoing.hidden = true;
        newCaption.hidden = incoming.hidden = false;
        return;
      }

      if (outgoing.contains(document.activeElement)) {
        buttons[direction > 0 ? 1 : 0].focus({ preventScroll: true });
      }
      outgoing.inert = incoming.inert = oldCaption.inert = true;
      newCaption.hidden = incoming.hidden = false;

      // The two images travel edge to edge through a shared, fixed crop.
      const slide = (element, from, to) => element.animate(
        [{ transform: `translate3d(${from}%, 0, 0)` }, { transform: `translate3d(${to}%, 0, 0)` }],
        { duration, easing, fill: 'both' }
      );
      const fade = (element, from, to, delay) => element.animate(
        [{ opacity: from }, { opacity: to }],
        { duration: duration / 2, easing: 'ease-in-out', delay, fill: 'both' }
      );
      animations = [
        slide(outgoing, 0, -direction * 100),
        slide(incoming, direction * 100, 0),
        fade(oldCaption, 1, 0, 0),
        fade(newCaption, 0, 1, duration / 2)
      ];

      Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
        oldCaption.hidden = outgoing.hidden = true;
        outgoing.inert = incoming.inert = oldCaption.inert = false;
        for (const animation of animations) animation.cancel();
        animations = null;
        advance();
      });
    }

    function advance() {
      if (animations || !pendingSteps) return;
      const direction = Math.sign(pendingSteps);
      if (reducedMotion.matches) {
        move(pendingSteps);
        pendingSteps = 0;
        return;
      }
      pendingSteps -= direction;
      move(direction);
    }

    const buttons = bindArrows(preview.querySelector('.arrows'), direction => {
      pendingSteps = (pendingSteps + direction) % images.length;
      advance();
    });
    reducedMotion.addEventListener('change', () => {
      if (reducedMotion.matches) animations?.forEach(animation => animation.finish());
    });
  }

  function initServices() {
    const serviceButtons = [...document.querySelectorAll('.accordion h3 button')];
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    let current = serviceButtons.find(button => button.getAttribute('aria-expanded') === 'true');

    function setExpanded(button, expanded) {
      const panel = document.getElementById(button.getAttribute('aria-controls'));
      button.setAttribute('aria-expanded', String(expanded));
      button.closest('.service-row').classList.toggle('is-open', expanded);
      panel.inert = !expanded;
    }

    function titleWords(button) {
      return [...button.querySelectorAll('.service-name > span')];
    }

    function cancelWordMotion(words) {
      for (const word of words) {
        for (const animation of word.getAnimations()) animation.cancel();
      }
    }

    reducedMotion.addEventListener('change', event => {
      if (event.matches) cancelWordMotion(serviceButtons.flatMap(titleWords));
    });

    for (const button of serviceButtons) {
      button.addEventListener('click', () => {
        const shouldOpen = button !== current;
        const affected = current && shouldOpen ? [current, button] : [button];
        const words = reducedMotion.matches ? [] : affected.flatMap(titleWords);
        const before = words.map(word => word.getBoundingClientRect());
        cancelWordMotion(words);

        if (current) setExpanded(current, false);
        current = shouldOpen ? button : null;
        if (current) setExpanded(current, true);

        // On narrow screens the title can rewrap. Offset individual words
        // from their new positions so the line break moves with the title.
        if (!words.length) return;
        const after = words.map(word => word.getBoundingClientRect());
        const style = getComputedStyle(button);
        const duration = parseFloat(style.getPropertyValue('--service-motion'));
        const easing = style.getPropertyValue('--service-ease').trim();
        words.forEach((word, index) => {
          const x = before[index].x - after[index].x;
          const y = before[index].y - after[index].y;
          if (Math.abs(x) > 0.25 || Math.abs(y) > 0.25) {
            word.animate([{ translate: `${x}px ${y}px` }, { translate: 'none' }], { duration, easing });
          }
        });
      });
    }
  }

  function initGallery(workProjects) {
    const work = document.getElementById('work');
    const gallery = work.querySelector('.gallery');
    const viewport = gallery.querySelector('.gallery-viewport');
    const track = gallery.querySelector('.gallery-track');
    const metadata = document.createElement('div');
    metadata.className = 'gallery-info';
    viewport.before(metadata);
    const controls = gallery.querySelector('.arrows');
    const status = gallery.querySelector('.gallery-status');
    const filters = [...work.querySelectorAll('.filters button')];
    const projects = workProjects.map(project => {
      const { card, info, heading, year } = project;
      const caption = document.createElement('span');
      const title = document.createElement('strong');
      caption.className = 'tile-meta mono';
      caption.setAttribute('aria-hidden', 'true');
      title.textContent = heading.textContent;
      caption.append(title, year.cloneNode(true));
      card.append(caption);
      metadata.append(info);
      return { ...project, caption };
    });
    if (!projects.length) return;

    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const canHover = matchMedia('(hover: hover) and (pointer: fine)');
    const easing = 'cubic-bezier(.45, 0, .55, 1)';
    let selection = projects;
    let index = 0;
    let layout;
    let motion;
    let textFrame;
    const textRange = document.createRange();

    const arrows = bindArrows(controls, direction => {
      if (selection.length > 1) show(selection, wrap(index + direction, selection.length), direction, true);
    });

    function measureLayout(collection, active) {
      const width = viewport.getBoundingClientRect().width;
      const style = getComputedStyle(gallery);
      const stack = style.getPropertyValue('--gallery-layout').trim() === 'stack';
      const gap = parseFloat(style.columnGap);
      const stackGap = parseFloat(style.getPropertyValue('--gallery-stack-gap'));
      const leadRatio = parseFloat(style.getPropertyValue('--gallery-lead-ratio')) || .73;
      const tileRatio = parseFloat(style.getPropertyValue('--gallery-tile-ratio')) || .75;
      const leadLimit = parseFloat(getComputedStyle(viewport).maxBlockSize) || Infinity;
      const leadWidth = stack ? width : Math.min(width * .405, leadLimit * leadRatio);
      const leadHeight = stack ? leadWidth : leadWidth / leadRatio;
      const railWidth = stack ? width : width - leadWidth - gap;
      const minimum = Math.max(145, Math.min(260, width * .19));
      const capacity = Math.max(1, Math.min(3, Math.floor((railWidth + gap) / (minimum + gap))));
      const order = Array.from({ length: Math.min(collection.length, capacity + 1) },
        (_, offset) => collection[wrap(active + offset, collection.length)]);
      const lead = order[0];
      lead.card.hidden = false;
      const railLeft = stack ? 0 : leadWidth + gap;
      const headTop = stack ? leadHeight + stackGap : 0;
      gallery.style.setProperty('--gallery-info-left', `${railLeft}px`);
      gallery.style.setProperty('--gallery-info-top', `${headTop}px`);
      gallery.style.setProperty('--gallery-info-width', `${Math.max(0, railWidth - controls.offsetWidth - 12)}px`);
      const infoHeight = metadata.getBoundingClientRect().height;
      const headHeight = Math.max(controls.offsetHeight, Math.round(infoHeight));
      gallery.style.setProperty('--gallery-controls-center', `${headTop + headHeight / 2}px`);
      const heightConstrained = !stack && leadWidth < width * .405;
      const railTileWidth = (railWidth - (capacity - 1) * gap) / capacity;
      // Leave space for thumbnail captions above the images.
      const tileLimit = heightConstrained ? Math.max(90, leadHeight - headHeight - 48) * tileRatio : Infinity;
      const tileWidth = Math.min(leadWidth * .9, railTileWidth, tileLimit);
      const tileHeight = tileWidth / tileRatio;
      const tileGap = heightConstrained && capacity > 1
        ? (railWidth - capacity * tileWidth) / (capacity - 1) : gap;
      const tileTop = stack
        ? headTop + headHeight + stackGap + lead.caption.offsetHeight + 12
        : leadHeight - tileHeight;
      const slots = new Map(order.map((project, slot) => [project.id, slot === 0
        ? { x: 0, y: 0, width: leadWidth, height: leadHeight, opacity: 1 }
        : { x: railLeft + (slot - 1) * (tileWidth + tileGap), y: tileTop,
          width: tileWidth, height: tileHeight, opacity: 1 }]));
      const height = stack ? (order.length > 1 ? tileTop + tileHeight : headTop + headHeight) : leadHeight;
      return { width, height, slots, order, tileWidth, tileHeight, tileTop, gap, leadLimit };
    }

    function capture() {
      const origin = viewport.getBoundingClientRect();
      const poses = new Map();
      for (const project of projects) {
        if (project.card.hidden) continue;
        const rect = project.card.getBoundingClientRect();
        const opacity = Number(getComputedStyle(project.card).opacity);
        if (opacity < .005) continue;
        const image = getComputedStyle(project.image);
        poses.set(project.id, {
          x: rect.left - origin.left, y: rect.top - origin.top, width: rect.width, height: rect.height,
          opacity, cut: getComputedStyle(project.crop).getPropertyValue('--project-cut').trim(), filter: image.filter,
          caption: Number(getComputedStyle(project.caption).opacity),
        });
      }
      return poses;
    }

    function cancelMotion() {
      if (!motion) return;
      const running = motion;
      motion = null;
      cancelAnimationFrame(textFrame);
      for (const animation of running) animation.cancel();
      for (const { info, caption } of projects) {
        info.classList.remove('is-image-occluded');
        caption.classList.remove('is-image-occluded');
      }
    }

    function captureMetadata() {
      for (const project of projects) {
        const style = getComputedStyle(project.info);
        if (Number(style.opacity) > .002) {
          return { project, opacity: Number(style.opacity) };
        }
      }
      return null;
    }

    function showMetadata(project) {
      for (const item of projects) {
        const current = item === project;
        item.info.classList.toggle('is-current', current);
        item.info.setAttribute('aria-hidden', String(!current));
        item.info.inert = !current;
      }
      const announcement = project.info.textContent.trim().replace(/\s+/g, ' ');
      if (status.textContent !== announcement) status.textContent = announcement;
    }

    function protectTextDuringMotion() {
      const images = projects.filter(({ card }) => !card.hidden && Number(getComputedStyle(card).opacity) > 0)
        .map(({ crop }) => crop.getBoundingClientRect());
      const updates = [];
      for (const { info, caption, card } of projects) {
        for (const label of [info, caption]) {
          if ((label === info || !card.hidden) && Number(getComputedStyle(label).opacity) > 0) {
            const overlapsImage = [...label.children].some(child => {
              textRange.selectNodeContents(child);
              return [...textRange.getClientRects()].some(text => images.some(image =>
                text.left < image.right + .5 && text.right > image.left - .5 &&
                text.top < image.bottom + .5 && text.bottom > image.top - .5));
            });
            updates.push([label, overlapsImage]);
          }
        }
      }
      // Include the diagonal cutout in the image bounds so text cannot show through it.
      for (const [label, occluded] of updates) label.classList.toggle('is-image-occluded', occluded);
      textFrame = requestAnimationFrame(protectTextDuringMotion);
    }

    function geometry({ x, y, width, height }) {
      return { transform: `translate(${x}px, ${y}px)`, width: `${width}px`, height: `${height}px` };
    }

    function edge(layout, side) {
      const { width, tileWidth, tileHeight, tileTop, gap } = layout;
      return { x: side < 0 ? -tileWidth - gap : width + gap, y: tileTop,
        width: tileWidth, height: tileHeight, opacity: 0 };
    }

    function show(collection, active, direction = 0, animate = true, focusHeading = false) {
      const previous = layout;
      const previousSelection = selection;
      const previousIndex = index;
      const moving = animate && !!previous && !reducedMotion.matches;
      const starting = moving ? capture() : new Map();
      const outgoing = moving ? captureMetadata() : null;
      cancelMotion();
      selection = collection;
      index = active;
      layout = measureLayout(collection, active);
      const target = layout;
      const featured = target.order[0];
      gallery.style.setProperty('--gallery-height', `${moving ? Math.max(previous.height, target.height) : target.height}px`);
      for (const arrow of arrows) arrow.disabled = collection.length < 2;

      const wraps = direction && previous && previousSelection === collection &&
        previous.order.length === collection.length && target.order.length === collection.length &&
        active === wrap(previousIndex + direction, collection.length);
      const crossing = wraps ? (direction > 0 ? previous.order[0] : previous.order.at(-1)) : null;
      const duration = direction ? 380 : 540;
      const animations = [];
      function play(element, keyframes, time = duration, delay = 0) {
        const animation = element.animate(keyframes, { duration: time, delay, easing, fill: 'both' });
        animations.push(animation);
        return animation;
      }

      const returning = outgoing?.project === featured;
      const exitTime = outgoing && !returning ? 170 : 0;
      if (exitTime) {
        // Commit the incoming text only once the outgoing copy has faded.
        const exit = play(outgoing.project.info, [{ opacity: outgoing.opacity }, { opacity: 0 }], exitTime);
        exit.finished.then(() => {
          if (motion === animations) showMetadata(featured);
        }, () => {});
      } else {
        showMetadata(featured);
      }
      if (moving) {
        if (!returning || outgoing.opacity < 1) {
          play(featured.info, [
            { opacity: returning ? outgoing.opacity : 0 },
            { opacity: 1 },
          ], 210, exitTime);
        }
      }

      for (const project of target.order) track.append(project.card);
      for (const project of projects) {
        const { card, crop, image, caption, button, id } = project;
        const first = starting.get(id);
        const slot = target.slots.get(id);
        const activeRole = project === featured;
        card.hidden = !first && !slot;
        card.inert = !slot;
        card.classList.toggle('is-featured', activeRole);
        button.disabled = activeRole || !slot;
        card.style.zIndex = activeRole ? '1' : '';
        if (card.hidden) continue;

        const last = slot || (direction ? edge(target, -direction) : { ...first, y: first.y - 16, opacity: 0 });
        Object.assign(card.style, geometry(last), { opacity: last.opacity });
        if (!moving) continue;

        const start = first || (direction ? edge(target, direction) : { ...last, y: last.y + 16, opacity: 0 });
        // Full tracks wrap the same card between two offscreen poses, with both poses transparent.
        if (project === crossing && first && slot) {
          play(card, [
            { ...geometry(start), opacity: start.opacity },
            { ...geometry(edge(target, -direction)), opacity: 0, offset: .48 },
            { ...geometry(edge(target, direction)), opacity: 0, offset: .52 },
            { ...geometry(last), opacity: 1 },
          ]);
        } else {
          play(card, [geometry(start), geometry(last)]);
          if (start.opacity !== last.opacity) {
            const fade = direction ? (slot ? 220 : 180) : (slot ? 390 : 320);
            play(card, [{ opacity: start.opacity }, { opacity: last.opacity }], fade);
          }
        }

        const cut = getComputedStyle(crop).getPropertyValue('--project-cut').trim();
        if (first && first.cut !== cut) {
          play(crop, [{ '--project-cut': first.cut }, { '--project-cut': cut }]);
        }
        // An incoming featured card may start offscreen without a captured image pose.
        const startFilter = first?.filter ?? (activeRole ? 'grayscale(1)' : null);
        const colored = activeRole || button.matches(':focus-visible, .is-pressed') ||
          (canHover.matches && button.matches(':hover'));
        const endFilter = colored ? 'grayscale(0)' : 'grayscale(1)';
        if (startFilter && startFilter !== endFilter) {
          play(image, [{ filter: startFilter }, { filter: endFilter }]);
        }
        const captionFrom = first?.caption ?? 0;
        const captionTo = slot && !activeRole ? 1 : 0;
        if (captionFrom !== captionTo) {
          const fade = direction ? (captionTo ? 185 : 145) : (captionTo ? 330 : 260);
          const delay = captionTo ? (direction ? 64 : 115) : 0;
          play(caption, [{ opacity: captionFrom }, { opacity: captionTo }], fade, delay);
        }
      }

      if (animations.length) {
        motion = animations;
        protectTextDuringMotion();
        Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
          if (motion !== animations) return;
          cancelMotion();
          for (const project of projects) project.card.hidden = !target.slots.has(project.id);
          gallery.style.setProperty('--gallery-height', `${target.height}px`);
          if (focusHeading && [document.body, featured.button].includes(document.activeElement)) {
            featured.heading.focus({ preventScroll: true });
          }
        });
      } else if (focusHeading) {
        featured.heading.focus({ preventScroll: true });
      }
      for (let offset = -1; offset <= target.order.length; offset++) {
        collection[wrap(active + offset, collection.length)].image.loading = 'eager';
      }
    }

    for (const button of filters) {
      const category = button.textContent.trim();
      const matches = category === 'All' ? projects : projects.filter(project => project.categories.includes(category));
      button.disabled = !matches.length;
      button.addEventListener('click', () => {
        if (selection === matches && index === 0) return;
        for (const filter of filters) filter.setAttribute('aria-pressed', String(filter === button));
        show(matches, 0);
      });
    }
    for (const project of projects) {
      project.button.addEventListener('click', () => {
        const active = selection.indexOf(project);
        if (active < 0) return;
        show(selection, active, 1, true, true);
      });
    }

    show(projects, 0, 0, false);
    function resizeGallery() {
      const leadLimit = parseFloat(getComputedStyle(viewport).maxBlockSize) || Infinity;
      if (leadLimit !== layout.leadLimit || Math.abs(viewport.getBoundingClientRect().width - layout.width) > .25) {
        show(selection, index, 0, false);
      }
    }
    new ResizeObserver(resizeGallery).observe(viewport);
    window.addEventListener('resize', resizeGallery);
    reducedMotion.addEventListener('change', () => show(selection, index, 0, false));
    document.fonts.ready.then(() => show(selection, index, 0, false));
  }

  function createPortraitTrack(rail, buttons, initial) {
    const track = document.createElement('div');
    track.className = 'portrait-track';
    const portraits = buttons.map(button => {
      const image = button.querySelector('img');
      const { width, height } = image;
      const sourceWidth = Number(image.getAttribute('width')) || image.naturalWidth || width;
      const sourceHeight = Number(image.getAttribute('height')) || image.naturalHeight || height;
      Object.assign(image.style, { width: `${sourceWidth}px`, height: `${sourceHeight}px` });
      track.append(button);
      return { button, image, sourceWidth, sourceHeight };
    });
    rail.append(track);

    const count = portraits.length;
    const center = Math.floor(count / 2);
    const easing = 'cubic-bezier(.45, 0, .55, 1)';
    let destination = initial;
    let motion;
    let layout;

    function measure() {
      const styles = getComputedStyle(rail);
      const small = getComputedStyle(track, '::before');
      const large = getComputedStyle(track, '::after');
      const horizontal = styles.getPropertyValue('--portrait-axis').trim() === 'horizontal';
      const smallWidth = parseFloat(small.width);
      const smallHeight = parseFloat(small.height);
      const width = parseFloat(large.width);
      const height = parseFloat(large.height);
      const gap = parseFloat(styles.rowGap);
      const pitch = (horizontal ? smallWidth : smallHeight) + gap;
      const length = (count - 1) * pitch + (horizontal ? width : height);
      const trackWidth = horizontal ? length : width;
      const trackHeight = horizontal ? height : length;
      const bounds = rail.getBoundingClientRect();
      const top = parseFloat(styles.paddingTop);
      const left = parseFloat(styles.paddingLeft);
      const availableHeight = bounds.height - parseFloat(styles.borderTopWidth) - parseFloat(styles.borderBottomWidth);
      const availableWidth = bounds.width - parseFloat(styles.borderLeftWidth) - parseFloat(styles.borderRightWidth);
      Object.assign(track.style, {
        width: `${trackWidth}px`, height: `${trackHeight}px`,
        left: `${horizontal ? (availableWidth + left - parseFloat(styles.paddingRight) - trackWidth) / 2 : left}px`,
        top: `${(availableHeight + top - parseFloat(styles.paddingBottom) - trackHeight) / 2}px`,
      });
      return {
        horizontal, smallWidth, smallHeight, width, height, gap, pitch, length, cut: parseFloat(large.paddingTop),
        railWidth: bounds.width, railHeight: bounds.height,
      };
    }

    function pose(portrait, slot) {
      const { horizontal, smallWidth, smallHeight, width, height, gap, pitch, length, cut } = layout;
      const active = slot === center;
      const w = active ? width : smallWidth;
      const h = active ? height : smallHeight;
      const left = (width - w) / 2;
      const top = (height - h) / 2;
      const right = left + w;
      const bottom = top + h;
      const bevel = active ? cut : 8;
      const along = slot >= count ? length + gap + (slot - count) * pitch
        : slot * pitch + (slot > center ? (horizontal ? width - smallWidth : height - smallHeight) : 0);
      const x = horizontal ? along - left : -left;
      const y = horizontal ? 0 : along - top;
      const scale = Math.max(w / portrait.sourceWidth, h / portrait.sourceHeight);
      // Keep the source aspect ratio while the chamfered crop grows around it.
      const imageX = left + (w - portrait.sourceWidth * scale) / 2;
      const imageY = top + (h - portrait.sourceHeight * scale) * (active ? .28 : .5);
      return {
        active,
        position: `translate3d(${x}px,${y}px,0)`,
        photo: `translate3d(${imageX}px,${imageY}px,0) scale(${scale})`,
        crop: `polygon(${left + bevel}px ${top}px,${right}px ${top}px,${right}px ${bottom}px,${left}px ${bottom}px,${left}px ${top + bevel}px)`,
        inset: `${top}px ${width - right}px ${height - bottom}px ${left}px`,
      };
    }

    function apply(portrait, frame) {
      portrait.button.toggleAttribute('data-centered', frame.active);
      portrait.button.style.transform = frame.position;
      portrait.button.style.clipPath = frame.crop;
      portrait.button.style.setProperty('--portrait-focus-inset', frame.inset);
      portrait.image.style.transform = frame.photo;
    }

    function stop() {
      if (!motion) return;
      const running = motion;
      motion = null;
      for (const animation of running.animations) animation.cancel();
      for (const copy of running.copies) copy.remove();
    }

    function place(index) {
      stop();
      destination = index;
      portraits.forEach((portrait, i) => apply(portrait, pose(portrait, wrap(i - index + center, count))));
    }

    function move(target, direction) {
      const forward = wrap(target - destination, count);
      const steps = direction > 0 ? forward : direction < 0 ? forward - count
        : forward > center ? forward - count : forward;
      if (target === destination) return;
      stop();
      const start = destination;
      destination = target;
      const run = { animations: [], copies: [] };
      motion = run;

      function play(element, from, to, duration) {
        run.animations.push(element.animate([from, to], { duration, easing, fill: 'both' }));
      }

      function travel(portrait, from, to, startOpacity, endOpacity) {
        apply(portrait, to);
        play(portrait.button, { transform: from.position, clipPath: from.crop },
          { transform: to.position, clipPath: to.crop }, 340);
        play(portrait.image, { transform: from.photo }, { transform: to.photo }, 340);
        play(portrait.button, { opacity: startOpacity }, { opacity: endOpacity }, 300);
      }

      const startOpacities = portraits.map(({ button }) => Number(getComputedStyle(button).opacity));
      portraits.forEach((portrait, i) => {
        const oldSlot = wrap(i - start + center, count);
        const newSlot = oldSlot - steps;
        const from = pose(portrait, oldSlot);
        const to = pose(portrait, wrap(newSlot, count));
        const endOpacity = to.active ? 1 : .4;
        if (newSlot < 0 || newSlot >= count) {
          // A non-interactive copy finishes leaving while the real portrait enters from the other edge.
          const copy = portrait.button.cloneNode(true);
          copy.inert = true;
          copy.setAttribute('aria-hidden', 'true');
          copy.tabIndex = -1;
          track.append(copy);
          run.copies.push(copy);
          travel({ ...portrait, button: copy, image: copy.querySelector('img') },
            from, pose(portrait, newSlot), startOpacities[i], 0);
          travel(portrait, pose(portrait, wrap(newSlot, count) + steps), to, 0, endOpacity);
        } else {
          travel(portrait, from, to, startOpacities[i], endOpacity);
        }
      });
      Promise.allSettled(run.animations.map(animation => animation.finished)).then(() => {
        if (motion === run) stop();
      });
    }

    layout = measure();
    place(initial);
    new ResizeObserver(() => {
      const { width, height } = rail.getBoundingClientRect();
      if (width === layout.railWidth && height === layout.railHeight) return;
      layout = measure();
      place(destination);
    }).observe(rail);
    return { place, move };
  }

  function initTestimonials(workProjects) {
    const strip = document.querySelector('.testimonial-strip');
    const attribution = strip.querySelector('.testimonial-attribution');
    const credits = [...attribution.querySelectorAll('p')];
    const reviews = [...strip.querySelectorAll('.quote-panel')];
    const options = [...strip.querySelectorAll('.thumbnail-rail button')];
    const localPreview = location.protocol === 'file:' ||
      ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    if (localPreview) {
      for (const label of strip.querySelectorAll('.testimonial-sample')) label.hidden = true;
    }
    const content = reviews.map((review, index) => {
      const figure = review.querySelector('.quote-top');
      const project = workProjects.find(item => item.id === review.dataset.project);
      if (project) {
        const image = figure.querySelector('img');
        image.src = project.image.getAttribute('src');
        image.alt = `${project.heading.textContent} project preview`;
      }
      return [...credits[index].children, figure, review.querySelector('blockquote')];
    });
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    let current = options.findIndex(button => button.getAttribute('aria-pressed') === 'true');
    const portraits = createPortraitTrack(strip.querySelector('.thumbnail-rail'), options, current);
    let requested = current;
    let requestedDirection = 0;
    let transition;

    function setReview(index) {
      if (index === current) return;
      credits[current].inert = reviews[current].inert = true;
      options[current].setAttribute('aria-pressed', 'false');
      current = index;
      credits[current].inert = reviews[current].inert = false;
      options[current].setAttribute('aria-pressed', 'true');
    }

    function fade(run, from, to, duration) {
      run.animations = content[current].map(element => element.animate(
        [{ opacity: from }, { opacity: to }],
        { duration, easing: 'ease-in-out', fill: 'both' },
      ));
      return Promise.allSettled(run.animations.map(animation => animation.finished));
    }

    async function advance() {
      if (transition || requested === current) return;
      const run = {};
      transition = run;
      const next = requested;
      portraits.move(next, requestedDirection);
      await fade(run, 1, 0, 190);
      if (transition !== run) return;
      setReview(next);
      for (const animation of run.animations) animation.cancel();
      await fade(run, 0, 1, 250);
      if (transition !== run) return;
      for (const animation of run.animations) animation.cancel();
      transition = null;
      advance();
    }

    function showReview(index, direction = 0) {
      requested = index;
      requestedDirection = direction;
      if (reducedMotion.matches) {
        const running = transition;
        transition = null;
        for (const animation of running?.animations ?? []) animation.cancel();
        portraits.place(requested);
        setReview(requested);
        return;
      }
      advance();
    }

    reducedMotion.addEventListener('change', event => {
      if (event.matches) showReview(requested);
    });
    bindArrows(attribution, direction => showReview(wrap(requested + direction, reviews.length), direction));
    options.forEach((button, index) => button.addEventListener('click', () => showReview(index)));
  }

  initSiteIntro();
  initHeroClock();
  const workProjects = readWorkProjects();
  initPreviews(workProjects);
  initServices();
  initShowreel();
  initGallery(workProjects);
  initTestimonials(workProjects);
  initScrollReveals();
  initTouchFeedback();

  for (const button of document.querySelectorAll('[data-dialog]')) {
    const dialog = document.getElementById(button.dataset.dialog);
    button.addEventListener('click', () => dialog.showModal());
  }
})();
