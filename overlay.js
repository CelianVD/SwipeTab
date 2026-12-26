let cards = [], goal = null, pos = null, last = 0, running = false;
// Sens du mouvement quand on avance d'un onglet : axe et côté d'où arrive le suivant.
const WAYS = { rtl: ["x", 1], ltr: ["x", -1], btt: ["y", 1], ttb: ["y", -1] };
let way = WAYS.rtl, ease = 55;

const draw = () => cards.forEach((card, i) => {
  const [axis, side] = way, d = (i - pos) * side;
  const shift = `calc(${d * 100}% + ${d * 16}px)`;
  card.style.transform = axis === "x" ? `translate3d(${shift}, 0, 0)` : `translate3d(0, ${shift}, 0)`;
});

// À chaque image, la bande rattrape la souris en douceur.
function frame(now) {
  const dt = Math.min(now - last, 50);
  last = now;
  pos += (goal - pos) * (1 - Math.exp(-dt / ease));
  if (Math.abs(goal - pos) < 0.001) pos = goal;
  draw();
  running = pos !== goal;
  if (running) requestAnimationFrame(frame);
}
function move() {
  if (running || !cards.length || goal === null) return;
  running = true;
  last = performance.now();
  requestAnimationFrame(frame);
}
addEventListener("message", (e) => { goal = e.data.pos;
  if (e.data.way) { way = WAYS[e.data.way] || WAYS.rtl; ease = 75 * e.data.speed; }
  document.body.classList.toggle("final", !!e.data.final); // coins droits à l'arrivée
  move(); });

browser.runtime.sendMessage({ type: "data", token: location.hash.slice(1) }).then(async ({ tabs, index }) => {
  const images = [];
  cards = tabs.map((t) => {
    const card = document.createElement("div"), view = document.createElement("div");
    card.className = "card"; view.className = "view";
    card.style.willChange = "transform";
    if (t.img) { const img = new Image(); img.src = t.img; images.push(img); view.append(img); }
    else view.append(placeholder(t));
    card.append(view);
    document.body.append(card);
    return card;
  });
  pos = index;
  draw();
  await Promise.all(images.map((i) => i.decode().catch(() => {})));
  parent.postMessage("glisse-ready", "*");
  move();
});