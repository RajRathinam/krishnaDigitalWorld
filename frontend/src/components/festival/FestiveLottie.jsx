import { memo, useEffect, useRef, useState } from "react";
import { builtinUrl, loadLottieFile, loadLottiePlayer, lottieUrl, tintLottie } from "@/lib/festival";

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * A festival Lottie animation.
 *   url    uploaded / https animation (admin upload); when it cannot be loaded the built-in one is shown
 *   name   built-in animation (public/festival-animations)
 *   tint   colours for the TINT_* layers of the built-in animations ({ TINT_PRIMARY: '#hex', ... })
 *   fit    'contain' (default) or 'cover'
 * Plays only while on screen, holds one still frame with "reduce motion", and shows `fallback` (or nothing) if nothing loads.
 */
function FestiveLottieView({ url, name, tint, fit = "contain", loop = true, className = "", style, fallback = null, onComplete }) {
  const box = useRef(null);
  const [failed, setFailed] = useState(false);
  const remote = lottieUrl(url);
  const local = builtinUrl(name);
  const tintKey = tint ? JSON.stringify(tint) : "";

  useEffect(() => {
    const sources = [remote, local].filter(Boolean);
    if (!sources.length) return undefined;
    let anim = null;
    let seen = null;
    let alive = true;

    const load = async () => {
      const lottie = await loadLottiePlayer();
      for (const src of sources) {
        try {
          const data = await loadLottieFile(src);
          // lottie-web changes the data it is given: every player gets its own copy (and only built-ins are recoloured)
          const copy = structuredClone(data);
          return { lottie, data: src === local && tintKey ? tintLottie(copy, JSON.parse(tintKey)) : copy };
        } catch { /* try the next source */ }
      }
      throw new Error("no animation");
    };

    load()
      .then(({ lottie, data }) => {
        if (!alive || !box.current) return;
        const still = reducedMotion();
        anim = lottie.loadAnimation({
          container: box.current,
          renderer: "svg",
          loop: still ? false : loop,
          autoplay: false,
          animationData: data,
          rendererSettings: { preserveAspectRatio: fit === "cover" ? "xMidYMid slice" : "xMidYMid meet" },
        });
        if (onComplete) anim.addEventListener("complete", onComplete);
        if (still) { anim.goToAndStop(Math.floor((data.op - data.ip) / 2), true); return; }
        if ("IntersectionObserver" in window) {
          seen = new IntersectionObserver(([e]) => (e.isIntersecting ? anim.play() : anim.pause()));
          seen.observe(box.current);
        } else anim.play();
      })
      .catch(() => { if (alive) setFailed(true); });

    return () => { alive = false; seen?.disconnect(); anim?.destroy(); };
    // onComplete is a one-shot callback; a new one does not need a new player
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remote, local, tintKey, fit, loop]);

  if (failed || (!remote && !local)) return fallback;
  return <div ref={box} aria-hidden="true" className={className} style={style} />;
}

/** give it key={url || name} so a new animation mounts a fresh player */
export default memo(FestiveLottieView);
