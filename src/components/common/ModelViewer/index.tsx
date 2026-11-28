import { createElement, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, RefreshCw } from "lucide-react";
import { isSafeUrl } from "@/helpers/url";

/** The stage a dish turns on: the bin colour with a warm pool of light where it stands. */
const STAGE = "radial-gradient(60% 42% at 50% 80%, color-mix(in srgb, var(--terracotta) 14%, transparent), transparent 72%), var(--souk-bin)";

/**
 * `<model-viewer>` for a GLB (and a USDZ for iOS AR). The library is loaded on first use, so it never weighs on other pages.
 * When the file can't be loaded (an expired signed link, a server that refuses it to this site) the stage says so and
 * offers to try again, instead of staying empty.
 */
export function ModelViewer({ glb, usdz, poster, className, onLoadError }: { glb?: string | null; usdz?: string | null; poster?: string | null; className?: string; onLoadError?: () => void }) {
  const { t } = useTranslation();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const viewer = useRef<HTMLElement>(null);
  useEffect(() => {
    let live = true;
    import("@google/model-viewer").then(() => live && setReady(true)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => setFailed(false), [glb]);
  useEffect(() => {
    const el = viewer.current;
    if (!ready || !el) return;
    // Signed file links expire: a failed load also tells the page to fetch the data again for fresh links.
    const bad = () => {
      setFailed(true);
      onLoadError?.();
    };
    const good = () => setFailed(false);
    el.addEventListener("error", bad);
    el.addEventListener("load", good);
    return () => {
      el.removeEventListener("error", bad);
      el.removeEventListener("load", good);
    };
  }, [ready, glb, attempt, onLoadError]);
  if (!glb || !isSafeUrl(glb)) return null;
  if (!ready)
    return (
      <div className={className} aria-busy="true">
        <div className="grid size-full min-h-56 animate-pulse place-items-center rounded-xl text-muted-foreground" style={{ background: STAGE }}>
          <Box className="size-8" />
        </div>
      </div>
    );
  return (
    <div className="relative">
      {createElement("model-viewer", {
        key: attempt,
        ref: viewer,
        src: glb,
        "ios-src": usdz && isSafeUrl(usdz) ? usdz : undefined,
        poster: poster && isSafeUrl(poster) ? poster : undefined,
        "camera-controls": true,
        "auto-rotate": true,
        ar: true,
        "shadow-intensity": "1",
        // a size from `className` wins; without one the viewer fills its box (an inline height would override the class)
        style: { width: "100%", ...(className ? {} : { height: "100%" }), minHeight: "16rem", borderRadius: "0.75rem", background: STAGE },
        class: className,
      })}
      {failed && (
        <div role="alert" className="absolute inset-0 grid place-items-center rounded-xl bg-card/85 p-6 text-center backdrop-blur-sm">
          <div className="max-w-xs space-y-3">
            <Box className="mx-auto size-8 text-muted-foreground" />
            <p className="text-sm font-medium text-foreground">{t("model_load_failed")}</p>
            <p className="text-xs leading-relaxed text-muted-foreground">{t("model_load_failed_hint")}</p>
            <button type="button" onClick={() => { setFailed(false); setAttempt((n) => n + 1); }} className="inline-flex h-8 items-center gap-1.5 rounded-[10px] border border-input bg-card px-3 text-xs font-medium text-primary hover:bg-accent">
              <RefreshCw className="size-3.5" />
              {t("try_again")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
