type Props = { onHands: () => void; onDemo: () => void; onMouse: () => void; ready: boolean };

export function Cover({ onHands, onDemo, onMouse, ready }: Props) {
  return (
    <section className="cover">
      <p className="by">A project by snow</p>
      <div>
        <h1>Palpate</h1>
        <p className="line">Take anatomy apart with your hands.</p>
        <p className="about">
          AI reads your hands through an ordinary webcam, so you can turn, slice and pull apart six organs. Made for the people training to
          care for us.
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
        <p className="small">The AI runs on your device. Video never leaves it.</p>
      </div>
      <p className="small">Heart, lungs, liver, kidney, eye and brain</p>
    </section>
  );
}
