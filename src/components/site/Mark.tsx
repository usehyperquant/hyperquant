import { MARK_SRC } from "@/config/brandAssets";

/*
 * Hyperquant mark: the owner's bracketed H (public/brand/mark.webp, trimmed from HYPERQUANT.png, brand red #FF6362 on
 * transparent). A plain <img>, not next/image: at 64 px and below the optimiser can serve a blank frame.
 */
export function Mark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={MARK_SRC}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      decoding="async"
      className={className ? `mark ${className}` : "mark"}
      style={{ display: "inline-block", flex: "none", width: size, height: size }}
    />
  );
}
