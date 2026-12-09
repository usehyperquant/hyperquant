/** Top of every inner page: mono eyebrow, a light display title whose lines rise in, an optional lead. */
export function PageHead({ kicker, title, children }: { kicker: string; title: string; children?: React.ReactNode }) {
  return (
    <section className="page-head">
      <div className="wrap">
        <p className="eyebrow">{kicker}</p>
        <h1 className="display" style={{ marginTop: 14, fontSize: "clamp(2rem, 4.6vw, 3.5rem)" }}>
          <span className="line">
            <span>{title}</span>
          </span>
        </h1>
        {children ? <div style={{ marginTop: 16, maxWidth: 760 }}>{children}</div> : null}
      </div>
    </section>
  );
}
