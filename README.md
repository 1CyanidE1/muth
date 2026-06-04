# Muth

Draw a graph, hear its shape. You type a formula, the line gets drawn from left to right, and a tone rides along with it. When the curve climbs, the pitch climbs too.

The idea came from staring at a sine wave one evening and thinking it looked like it should sound like something. So I wired up the height of the curve to the pitch of an oscillator to find out. A spiral turned out to sound pretty weird, and a butterfly even weirder, which is the whole point.

**Live demo:** https://1CyanidE1.github.io/muth/

![Muth drawing a butterfly curve](muth-demo.gif)

## What it does

- Plots functions, like `sin(x)`, `x^2 / 5`, or `3*sin(x) + cos(2*x)`.
- Plots parametric curves `x(t), y(t)` over a range of `t`. Spirals, the deltoid, spirographs, a butterfly.
- Plays the curve as you draw it. The Y value sets the pitch on a log scale, the way octaves actually work, so the intervals come out sounding right.
- Has a *Quantize to notes* toggle that rounds the pitch to whole semitones when you want a melody instead of a slide.
- Comes with a few example presets so you don't have to think of a formula to start.
- Auto-fits parametric plots and keeps the aspect ratio, so a circle stays round.

## Formula syntax

Parsing is done by [math.js](https://mathjs.org), with a couple of extra niceties:

- Use `x` for functions and `t` for parametric curves.
- Powers are written with `^`, so `x^2` or `t^3`.
- `sin^5(x)` is treated as `(sin(x))^5`, so the textbook way of writing it just works.
- You can skip the multiplication sign: `2cos(t)` and `t sin(t)` are both fine.
- `pi` and `e` are built in. If you paste a `π` or a Unicode minus `−`, it gets fixed for you.

Two to try in parametric mode:

```
Spiral      x = t*sin(t)              y = t*cos(t)              t in [0, 5π]
Butterfly   x = sin(t)*(e^(cos(t))-2*cos(4*t)+sin^5(1/12*t))   t in [0, 12π]
```

## Run it locally

No build, nothing to install. math.js comes from a CDN. You only need a static server, since browsers won't run the scripts straight off the filesystem:

```bash
python -m http.server 8000
# then open http://localhost:8000
```

Sound starts on your first click of **Play**. Browsers block audio until you interact with the page, so that first click is what wakes it up.

## Built with

Plain HTML, CSS and JavaScript. The graph is a `<canvas>`, the sound is the Web Audio API (an `OscillatorNode` into a `GainNode`), and math.js reads the formulas.

## License

MIT. See [LICENSE](LICENSE).
