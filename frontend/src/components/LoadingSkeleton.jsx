export function Skeleton({ height = 240 }) {
  return <div className="skeleton" style={{ height }} />;
}

export function ErrorState({ message }) {
  return (
    <div className="error-state">
      <div className="error-title">Couldn't load this data</div>
      <div className="error-detail">{message}</div>
    </div>
  );
}

/** Wraps a chart/section: shows skeleton while loading, error state on
 * failure, or the real content — so no page ever silently shows blank
 * white space or a raw crash. */
export function DataBoundary({ loading, error, children, height }) {
  if (loading) return <Skeleton height={height} />;
  if (error) return <ErrorState message={error} />;
  return children;
}
