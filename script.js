/* ============================================================
   Premium Cinematic Anime Website — Script
   Canvas sequence · GSAP ScrollTrigger · Interactions
   ============================================================ */

(function () {
  "use strict";

  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ limitCallbacks: true });

  /* ==========================================================
     Configuration
     ========================================================== */

  const CONFIG = {
    framePrefix: "assets/ezgif-frame-",
    framePad: 3,
    maxFrameProbe: 500,
    batchSize: 12,
    landingScrollMultiplier: 5.5,
    scrubSmoothing: 0.8,
    resizeDebounce: 150,
    navShowAfter: "#section-1",
    lazyRootMargin: "300px 0px",
  };

  /* ==========================================================
     DOM references
     ========================================================== */

  const DOM = {
    loader: document.getElementById("loader"),
    loaderFill: document.getElementById("loader-fill"),
    loaderPercent: document.getElementById("loader-percent"),
    landing: document.getElementById("landing"),
    canvas: document.getElementById("sequence-canvas"),
    nav: document.getElementById("nav"),
    navToggle: document.getElementById("nav-toggle"),
    navMenu: document.getElementById("nav-menu"),
    navLinks: document.querySelectorAll(".nav__link"),
    cursorGlow: document.getElementById("cursor-glow"),
    cardsTrack: document.getElementById("cards-track"),
    carouselDots: document.getElementById("carousel-dots"),
    particlesCanvas: document.getElementById("particles-canvas"),
    pricingCard: document.getElementById("pricing-card"),
    magneticBtns: document.querySelectorAll(".btn-glow--magnetic"),
  };

  const ctx = DOM.canvas.getContext("2d", { alpha: false });

  /* ==========================================================
     State
     ========================================================== */

  const state = {
    frames: [],
    currentFrame: -1,
    canvasWidth: 0,
    canvasHeight: 0,
    dpr: 1,
    rafId: null,
    pendingFrame: 0,
    landingST: null,
    lastScrollY: 0,
    navVisible: false,
    reduceMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    isDesktop: window.matchMedia("(min-width: 769px) and (hover: hover)").matches,
  };

  /* ==========================================================
     Utilities
     ========================================================== */

  function debounce(fn, ms) {
    let timer;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), ms);
    };
  }

  function framePath(index) {
    return `${CONFIG.framePrefix}${String(index).padStart(CONFIG.framePad, "0")}.jpg`;
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Failed: ${src}`));
      img.src = src;
    });
  }

  function updateLoaderProgress(loaded, estimated) {
    const pct = estimated > 0 ? Math.min(100, Math.round((loaded / estimated) * 100)) : 0;
    DOM.loaderFill.style.width = `${pct}%`;
    DOM.loaderPercent.textContent = `${pct}%`;
  }

  /* ==========================================================
     Frame loader — single-pass batched preload
     ========================================================== */

  async function loadAllFrames(onProgress) {
    const loaded = [];
    let index = 1;

    while (index <= CONFIG.maxFrameProbe) {
      const batchEnd = Math.min(index + CONFIG.batchSize - 1, CONFIG.maxFrameProbe);
      const paths = [];

      for (let i = index; i <= batchEnd; i++) {
        paths.push(framePath(i));
      }

      const results = await Promise.all(
        paths.map((src) =>
          loadImage(src).then(
            (img) => ({ ok: true, img }),
            () => ({ ok: false })
          )
        )
      );

      let batchFailed = false;
      for (const result of results) {
        if (!result.ok) {
          batchFailed = true;
          break;
        }
        loaded.push(result.img);
      }

      onProgress(loaded.length, batchFailed ? loaded.length : loaded.length + CONFIG.batchSize);

      if (batchFailed) break;
      index = batchEnd + 1;
    }

    return loaded;
  }

  /* ==========================================================
     Canvas renderer
     ========================================================== */

  function setCanvasSize() {
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);
    state.canvasWidth = window.innerWidth;
    state.canvasHeight = window.innerHeight;

    DOM.canvas.width = Math.round(state.canvasWidth * state.dpr);
    DOM.canvas.height = Math.round(state.canvasHeight * state.dpr);
    DOM.canvas.style.width = `${state.canvasWidth}px`;
    DOM.canvas.style.height = `${state.canvasHeight}px`;

    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
  }

  function drawFrame(index) {
    const img = state.frames[index];
    if (!img || !img.complete) return;

    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const scale = Math.max(state.canvasWidth / iw, state.canvasHeight / ih);
    const w = iw * scale;
    const h = ih * scale;
    const x = (state.canvasWidth - w) * 0.5;
    const y = (state.canvasHeight - h) * 0.5;

    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, state.canvasWidth, state.canvasHeight);
    ctx.drawImage(img, x, y, w, h);
  }

  function requestDraw(index) {
    state.pendingFrame = index;
    if (state.rafId !== null) return;

    state.rafId = requestAnimationFrame(() => {
      state.rafId = null;
      if (state.pendingFrame !== state.currentFrame) {
        state.currentFrame = state.pendingFrame;
        drawFrame(state.currentFrame);
      }
    });
  }

  /** Sync frame to scroll progress — used on refresh & fast scroll */
  function syncFrameFromProgress(progress) {
    const lastIndex = state.frames.length - 1;
    const scrubPortion = 7.5 / 10;
    const scrubProgress = Math.min(1, progress / scrubPortion);
    const idx = Math.min(lastIndex, Math.max(0, Math.round(scrubProgress * lastIndex)));
    requestDraw(idx);
  }

  /* ==========================================================
     Lazy background loading
     ========================================================== */

  function initLazyBackgrounds() {
    const backgrounds = document.querySelectorAll(".section__bg[data-bg]");

    const loadBg = (el) => {
      if (el.dataset.loaded) return;
      const src = el.dataset.bg;
      const img = new Image();
      img.onload = () => {
        el.style.backgroundImage = `url('${src}')`;
        el.dataset.loaded = "true";
      };
      img.src = src;
    };

    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              loadBg(entry.target);
              observer.unobserve(entry.target);
            }
          });
        },
        { rootMargin: CONFIG.lazyRootMargin }
      );
      backgrounds.forEach((bg) => observer.observe(bg));
    } else {
      backgrounds.forEach(loadBg);
    }
  }

  /* ==========================================================
     Landing scroll sequence (preserved core behavior)
     ========================================================== */

  function initLandingSequence() {
    const playhead = { frame: 0 };
    const lastIndex = state.frames.length - 1;

    const tl = gsap.timeline({
      defaults: { ease: "none" },
      scrollTrigger: {
        trigger: DOM.landing,
        start: "top top",
        end: () => `+=${Math.round(window.innerHeight * CONFIG.landingScrollMultiplier)}`,
        pin: true,
        pinSpacing: true,
        scrub: CONFIG.scrubSmoothing,
        anticipatePin: 1,
        invalidateOnRefresh: true,
        fastScrollEnd: true,
        onUpdate: (self) => syncFrameFromProgress(self.progress),
        onRefresh: (self) => syncFrameFromProgress(self.progress),
      },
    });

    state.landingST = tl.scrollTrigger;

    tl.to(
      playhead,
      {
        frame: lastIndex,
        duration: 7.5,
        ease: "none",
        onUpdate: () => {
          const idx = Math.min(lastIndex, Math.max(0, Math.round(playhead.frame)));
          requestDraw(idx);
        },
      },
      0
    );

    tl.to({}, { duration: 1.25 }, ">");

    tl.to(
      DOM.canvas,
      {
        opacity: 0,
        duration: 1.25,
        ease: "power2.inOut",
        onComplete: () => showNavigation(),
      },
      ">"
    );

    tl.eventCallback("onUpdate", () => {
      if (tl.progress() > 0.85) showNavigation();
    });
  }

  function showNavigation() {
    if (state.navVisible) return;
    state.navVisible = true;
    DOM.nav.classList.add("is-visible");
    document.body.classList.add("has-nav");
  }

  /* ==========================================================
     Navigation — hide on scroll down, show on scroll up
     ========================================================== */

  function initNavigation() {
    DOM.navToggle.addEventListener("click", () => {
      const expanded = DOM.navToggle.getAttribute("aria-expanded") === "true";
      DOM.navToggle.setAttribute("aria-expanded", String(!expanded));
      DOM.navMenu.classList.toggle("is-open", !expanded);
    });

    DOM.navLinks.forEach((link) => {
      link.addEventListener("click", () => {
        DOM.navToggle.setAttribute("aria-expanded", "false");
        DOM.navMenu.classList.remove("is-open");
      });
    });

    ScrollTrigger.create({
      start: 0,
      end: "max",
      onUpdate: (self) => {
        if (!state.navVisible) return;

        const y = self.scroll();
        const delta = y - state.lastScrollY;

        if (y < window.innerHeight * 0.5) {
          DOM.nav.classList.remove("is-hidden");
        } else if (delta > 8) {
          DOM.nav.classList.add("is-hidden");
          DOM.navMenu.classList.remove("is-open");
          DOM.navToggle.setAttribute("aria-expanded", "false");
        } else if (delta < -8) {
          DOM.nav.classList.remove("is-hidden");
        }

        state.lastScrollY = y;
      },
    });

    document.querySelectorAll(".section[id]").forEach((section) => {
      ScrollTrigger.create({
        trigger: section,
        start: "top 55%",
        end: "bottom 45%",
        onToggle: (self) => {
          if (!self.isActive) return;
          DOM.navLinks.forEach((link) => {
            link.classList.toggle("is-active", link.dataset.section === section.id);
          });
        },
      });
    });
  }

  /* ==========================================================
     Section animations — cinematic transitions
     ========================================================== */

  function initSectionAnimations() {
    const mm = gsap.matchMedia();

    mm.add(
      {
        isMobile: "(max-width: 767px)",
        reduceMotion: "(prefers-reduced-motion: reduce)",
      },
      (context) => {
        const { isMobile, reduceMotion } = context.conditions;
        const dur = reduceMotion ? 0.01 : 1;
        const scrub = reduceMotion ? false : 1.2;

        /* Shared section entrance helper */
        function sectionEntrance(sectionId, elements, panelSelector) {
          const section = document.querySelector(sectionId);
          const bg = section.querySelector(".section__bg");
          const panel = panelSelector ? section.querySelector(panelSelector) : null;
          const targets = panel ? [panel, ...elements] : elements;

          gsap.set(targets, {
            autoAlpha: 0,
            y: isMobile ? 36 : 56,
            scale: reduceMotion ? 1 : 0.97,
          });

          ScrollTrigger.create({
            trigger: section,
            start: "top 78%",
            onEnter: () => {
              gsap.to(targets, {
                autoAlpha: 1,
                y: 0,
                scale: 1,
                duration: dur,
                stagger: reduceMotion ? 0 : 0.12,
                ease: "power3.out",
              });
            },
            onLeaveBack: () => {
              gsap.set(targets, {
                autoAlpha: 0,
                y: isMobile ? 36 : 56,
                scale: reduceMotion ? 1 : 0.97,
              });
            },
          });

          gsap.to(bg, {
            scale: reduceMotion ? 1 : 1.12,
            ease: "none",
            scrollTrigger: {
              trigger: section,
              start: "top bottom",
              end: "bottom top",
              scrub,
            },
          });
        }

        /* Section 1 */
        sectionEntrance("#section-1", [], ".glass-panel");

        /* Section 2 — cards */
        const s2Title = document.querySelector("#section-2 .section__header");
        const s2Cards = document.querySelectorAll("#section-2 .reveal-card");

        gsap.set(s2Title, { autoAlpha: 0, y: 40 });
        gsap.set(s2Cards, { autoAlpha: 0, y: isMobile ? 50 : 80 });

        ScrollTrigger.create({
          trigger: "#section-2",
          start: "top 75%",
          onEnter: () => {
            gsap.to(s2Title, { autoAlpha: 1, y: 0, duration: dur, ease: "power3.out" });
            gsap.to(s2Cards, {
              autoAlpha: 1,
              y: 0,
              duration: reduceMotion ? 0.01 : 0.85,
              stagger: reduceMotion ? 0 : 0.1,
              ease: "power3.out",
              delay: reduceMotion ? 0 : 0.12,
            });
          },
          onLeaveBack: () => {
            gsap.set(s2Title, { autoAlpha: 0, y: 40 });
            gsap.set(s2Cards, { autoAlpha: 0, y: isMobile ? 50 : 80 });
          },
        });

        gsap.to("#section-2 .section__bg", {
          scale: reduceMotion ? 1 : 1.1,
          ease: "none",
          scrollTrigger: {
            trigger: "#section-2",
            start: "top bottom",
            end: "bottom top",
            scrub,
          },
        });

        /* Section 3 — pricing */
        const s3Panel = document.querySelector("#pricing-card");
        const s3Price = document.querySelector("#price");
        const s3Features = document.querySelectorAll("#section-3 .reveal-feature");
        const s3Cta = document.querySelector("#pricing-cta");

        gsap.set(s3Panel, { autoAlpha: 0, y: 50, scale: reduceMotion ? 1 : 0.94 });
        gsap.set(s3Price, { autoAlpha: 0, scale: reduceMotion ? 1 : 0.6 });
        gsap.set(s3Features, { autoAlpha: 0, x: -20 });
        gsap.set(s3Cta, { autoAlpha: 0, y: 20 });

        ScrollTrigger.create({
          trigger: "#section-3",
          start: "top 70%",
          onEnter: () => {
            gsap.to(s3Panel, { autoAlpha: 1, y: 0, scale: 1, duration: dur, ease: "power3.out" });
            gsap.to(s3Price, {
              autoAlpha: 1,
              scale: 1,
              duration: reduceMotion ? 0.01 : 1.1,
              ease: "back.out(1.4)",
              delay: reduceMotion ? 0 : 0.15,
            });
            gsap.to(s3Features, {
              autoAlpha: 1,
              x: 0,
              duration: reduceMotion ? 0.01 : 0.6,
              stagger: reduceMotion ? 0 : 0.08,
              ease: "power2.out",
              delay: reduceMotion ? 0 : 0.3,
              onStart: function () {
                s3Features.forEach((f) => f.classList.add("is-checked"));
              },
            });
            gsap.to(s3Cta, {
              autoAlpha: 1,
              y: 0,
              duration: reduceMotion ? 0.01 : 0.7,
              ease: "power2.out",
              delay: reduceMotion ? 0 : 0.55,
            });
          },
          onLeaveBack: () => {
            gsap.set(s3Panel, { autoAlpha: 0, y: 50, scale: reduceMotion ? 1 : 0.94 });
            gsap.set(s3Price, { autoAlpha: 0, scale: reduceMotion ? 1 : 0.6 });
            gsap.set(s3Features, { autoAlpha: 0, x: -20 });
            gsap.set(s3Cta, { autoAlpha: 0, y: 20 });
            s3Features.forEach((f) => f.classList.remove("is-checked"));
          },
        });

        if (!reduceMotion && DOM.pricingCard) {
          gsap.to(DOM.pricingCard, {
            y: -8,
            duration: 2.5,
            ease: "sine.inOut",
            yoyo: true,
            repeat: -1,
          });
        }

        gsap.to("#section-3 .section__bg", {
          scale: reduceMotion ? 1 : 1.12,
          ease: "none",
          scrollTrigger: {
            trigger: "#section-3",
            start: "top bottom",
            end: "bottom top",
            scrub,
          },
        });

        /* Section 4 — contact + footer */
        const s4Panel = document.querySelector("#section-4 .glass-panel");
        const s4Footer = document.querySelector(".site-footer");

        gsap.set([s4Panel, s4Footer], { autoAlpha: 0, y: isMobile ? 30 : 45 });

        ScrollTrigger.create({
          trigger: "#section-4",
          start: "top 75%",
          onEnter: () => {
            gsap.to([s4Panel, s4Footer], {
              autoAlpha: 1,
              y: 0,
              duration: dur,
              stagger: reduceMotion ? 0 : 0.15,
              ease: "power3.out",
            });
          },
          onLeaveBack: () => {
            gsap.set([s4Panel, s4Footer], { autoAlpha: 0, y: isMobile ? 30 : 45 });
          },
        });

        gsap.to("#section-4 .section__bg", {
          scale: reduceMotion ? 1 : 1.1,
          ease: "none",
          scrollTrigger: {
            trigger: "#section-4",
            start: "top bottom",
            end: "bottom top",
            scrub,
          },
        });

        /* Cross-section fade transitions */
        document.querySelectorAll(".section").forEach((section, i, arr) => {
          if (i === 0) return;
          gsap.fromTo(
            section,
            { opacity: reduceMotion ? 1 : 0.6 },
            {
              opacity: 1,
              ease: "none",
              scrollTrigger: {
                trigger: section,
                start: "top 90%",
                end: "top 40%",
                scrub: reduceMotion ? false : 0.8,
              },
            }
          );
        });
      }
    );
  }

  /* ==========================================================
     Mobile carousel dots
     ========================================================== */

  function initMobileCarousel() {
    const track = DOM.cardsTrack;
    const cards = track?.querySelectorAll(".glass-card");
    if (!track || !cards.length || !DOM.carouselDots) return;

    const mm = window.matchMedia("(max-width: 767px)");
    let dots = [];

    function buildDots() {
      DOM.carouselDots.innerHTML = "";
      dots = [];
      if (!mm.matches) return;

      cards.forEach((_, i) => {
        const dot = document.createElement("button");
        dot.className = "carousel-dot" + (i === 0 ? " is-active" : "");
        dot.type = "button";
        dot.setAttribute("aria-label", `Go to card ${i + 1}`);
        dot.addEventListener("click", () => {
          cards[i].scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
        });
        DOM.carouselDots.appendChild(dot);
        dots.push(dot);
      });
    }

    function updateActiveDot() {
      if (!mm.matches || !dots.length) return;
      const scrollLeft = track.scrollLeft;
      const cardWidth = cards[0].offsetWidth + 16;
      const active = Math.round(scrollLeft / cardWidth);
      dots.forEach((d, i) => d.classList.toggle("is-active", i === active));
    }

    buildDots();
    track.addEventListener("scroll", updateActiveDot, { passive: true });
    mm.addEventListener("change", buildDots);
  }

  /* ==========================================================
     Magnetic buttons (desktop)
     ========================================================== */

  function initMagneticButtons() {
    if (!state.isDesktop || state.reduceMotion) return;

    DOM.magneticBtns.forEach((btn) => {
      btn.addEventListener("mousemove", (e) => {
        const rect = btn.getBoundingClientRect();
        const x = e.clientX - rect.left - rect.width / 2;
        const y = e.clientY - rect.top - rect.height / 2;
        gsap.to(btn, {
          x: x * 0.25,
          y: y * 0.25,
          duration: 0.4,
          ease: "power2.out",
          overwrite: "auto",
        });
      });

      btn.addEventListener("mouseleave", () => {
        gsap.to(btn, { x: 0, y: 0, duration: 0.6, ease: "elastic.out(1, 0.5)" });
      });
    });
  }

  /* ==========================================================
     Cursor glow (desktop)
     ========================================================== */

  function initCursorGlow() {
    if (!state.isDesktop || state.reduceMotion || !DOM.cursorGlow) return;

    document.body.classList.add("is-desktop");
    DOM.cursorGlow.classList.add("is-active");

    const pos = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const target = { x: pos.x, y: pos.y };

    window.addEventListener(
      "mousemove",
      (e) => {
        target.x = e.clientX;
        target.y = e.clientY;
      },
      { passive: true }
    );

    gsap.ticker.add(() => {
      pos.x += (target.x - pos.x) * 0.08;
      pos.y += (target.y - pos.y) * 0.08;
      DOM.cursorGlow.style.transform = `translate(${pos.x}px, ${pos.y}px) translate(-50%, -50%)`;
    });
  }

  /* ==========================================================
     Lightweight particles (contact section)
     ========================================================== */

  function initParticles() {
    const canvas = DOM.particlesCanvas;
    if (!canvas || state.reduceMotion) return;

    const pCtx = canvas.getContext("2d");
    let animId = null;
    let visible = false;

    const particles = Array.from({ length: 28 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: Math.random() * 1.5 + 0.5,
      speed: Math.random() * 0.0003 + 0.0001,
      opacity: Math.random() * 0.4 + 0.1,
    }));

    function resize() {
      canvas.width = canvas.offsetWidth;
      canvas.height = canvas.offsetHeight;
    }

    function draw() {
      if (!visible) return;
      pCtx.clearRect(0, 0, canvas.width, canvas.height);
      particles.forEach((p) => {
        p.y -= p.speed;
        if (p.y < 0) p.y = 1;
        pCtx.beginPath();
        pCtx.arc(p.x * canvas.width, p.y * canvas.height, p.r, 0, Math.PI * 2);
        pCtx.fillStyle = `rgba(255, 255, 255, ${p.opacity})`;
        pCtx.fill();
      });
      animId = requestAnimationFrame(draw);
    }

    resize();

    ScrollTrigger.create({
      trigger: "#section-4",
      start: "top bottom",
      end: "bottom top",
      onEnter: () => {
        visible = true;
        if (!animId) draw();
      },
      onLeave: () => {
        visible = false;
        if (animId) {
          cancelAnimationFrame(animId);
          animId = null;
        }
      },
      onEnterBack: () => {
        visible = true;
        if (!animId) draw();
      },
      onLeaveBack: () => {
        visible = false;
        if (animId) {
          cancelAnimationFrame(animId);
          animId = null;
        }
      },
    });

    window.addEventListener("resize", debounce(resize, CONFIG.resizeDebounce), { passive: true });
  }

  /* ==========================================================
     Card parallax tilt (desktop)
     ========================================================== */

  function initCardTilt() {
    if (!state.isDesktop || state.reduceMotion) return;

    document.querySelectorAll(".glass-card").forEach((card) => {
      card.addEventListener("mousemove", (e) => {
        const rect = card.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width - 0.5;
        const y = (e.clientY - rect.top) / rect.height - 0.5;
        gsap.to(card, {
          rotateY: x * 6,
          rotateX: -y * 6,
          y: -6,
          scale: 1.02,
          duration: 0.4,
          ease: "power2.out",
          transformPerspective: 600,
        });
      });

      card.addEventListener("mouseleave", () => {
        gsap.to(card, {
          rotateY: 0,
          rotateX: 0,
          y: 0,
          scale: 1,
          duration: 0.6,
          ease: "power2.out",
        });
      });
    });
  }

  /* ==========================================================
     Resize & orientation — refresh ScrollTrigger
     ========================================================== */

  const handleResize = debounce(() => {
    state.isDesktop = window.matchMedia("(min-width: 769px) and (hover: hover)").matches;
    setCanvasSize();
    if (state.currentFrame >= 0) drawFrame(state.currentFrame);
    if (state.landingST) syncFrameFromProgress(state.landingST.progress);
    ScrollTrigger.refresh(true);
  }, CONFIG.resizeDebounce);

  /* ==========================================================
     Boot
     ========================================================== */

  async function init() {
    document.body.classList.add("is-loading");
    initLazyBackgrounds();

    state.frames = await loadAllFrames(updateLoaderProgress);

    if (state.frames.length === 0) {
      DOM.loaderPercent.textContent = "No frames found";
      console.error("No frames found in assets/ folder.");
      return;
    }

    updateLoaderProgress(state.frames.length, state.frames.length);

    setCanvasSize();
    requestDraw(0);

    initLandingSequence();
    initSectionAnimations();
    initNavigation();
    initMobileCarousel();
    initMagneticButtons();
    initCursorGlow();
    initParticles();
    initCardTilt();

    window.addEventListener("resize", handleResize, { passive: true });
    window.addEventListener("orientationchange", () => {
      setTimeout(handleResize, 100);
    });

    ScrollTrigger.refresh();

    await new Promise((r) => setTimeout(r, 400));
    DOM.loader.classList.add("is-hidden");
    document.body.classList.remove("is-loading");

    setTimeout(() => DOM.loader.remove(), 900);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
