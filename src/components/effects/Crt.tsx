/**
 * An old TV over the site: scanlines, the faint stripes of the phosphor, dark rounded corners, a slow
 * rolling band and a flicker. It's all CSS, so it costs next to nothing.
 */
export const Crt = () => (
  <div className="fx-crt" aria-hidden="true">
    <div className="fx-crt-roll" />
  </div>
);
