type Props = { onHands: () => void; onDemo: () => void; onMouse: () => void; ready: boolean };

export function Cover({ onHands, onDemo, onMouse, ready }: Props) {
  return (
    <section className="cover">
      <p className="by">A project by snow</p>
      <div>
        <h1>Palpate</h1>
        <p className="line">Take anatomy apart with your hands.</p>
        <p className="about">
          Six organs for medical students. Turn them, slice them and pull them to pieces with nothing but your hands and a webcam. Then test
          yourself on every part.
        </p>
        <div className="ways">
          <button className="button primary" onClick={onHands} disabled={!ready}>
            Use my hands
          </button>
          <button className="button" onClick={onDemo} disabled={!ready}>
            Watch a demo
          </button>
          <button className="button" onClick={onMouse}>
            Use a mouse
          </button>
        </div>
        <p className="small">No account, no install. Video never leaves your device.</p>
      </div>
      <p className="small">Heart, lungs, liver, kidney, eye and brain</p>
    </section>
  );
}
