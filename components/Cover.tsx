type Props = { onHands: () => void; onDemo: () => void; onMouse: () => void; onScan: () => void; ready: boolean };

export function Cover({ onHands, onDemo, onMouse, onScan, ready }: Props) {
  return (
    <section className="cover">
      <p className="by">A project by snow</p>
      <div>
        <h1>Palpate</h1>
        <p className="line">Take anatomy apart with your hands.</p>
        <p className="about">
          AI rebuilds a patient&apos;s organ from a CT scan, with its possible tumours. A webcam reads your hands, so you can turn it, slice it
          and take it apart.
        </p>
        <div className="ways">
          <button className="button primary" onClick={onHands} disabled={!ready}>
            Use my hands
          </button>
          <button className="button" onClick={onScan} disabled={!ready}>
            Open a CT scan
          </button>
          <button className="button" onClick={onDemo} disabled={!ready}>
            Watch a demo
          </button>
          <button className="button" onClick={onMouse}>
            Use a mouse
          </button>
        </div>
        <p className="small">Your video and your scans never leave your computer.</p>
      </div>
      <p className="small">For study, not diagnosis</p>
    </section>
  );
}
