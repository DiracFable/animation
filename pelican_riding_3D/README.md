# Pelican on a Bicycle (3D)

A 3D pelican riding a bicycle along a seaside boardwalk, rendered live in the browser with [three.js](https://threejs.org/) (r186). No build step and no downloaded assets: every model, texture and sound is generated in code when the page loads.

## Run it

Open `index.html` in a current browser (Chrome, Edge, Firefox or Safari). Double-clicking the file works; so does serving the folder with any static server:

```sh
cd pelican_riding_3D
python3 -m http.server 8000   # then visit http://localhost:8000
```

The page needs an internet connection the first time, because it loads three.js from `cdn.jsdelivr.net` and fonts from Google Fonts. It needs WebGL.

## Controls

| Action | Mouse / touch | Key |
| --- | --- | --- |
| Look around | Drag | |
| Zoom | Scroll wheel or pinch | |
| Pause or resume the ride | Pause / Ride button | `Space` |
| Change pedalling cadence (30–120 rpm) | Cadence slider | `↑` / `↓` |
| Ring the bell | Ring bell | `B` |
| Toss the pelican a fish | Toss a fish | `F` |
| Camera shot: Orbit, Side, Front, Chase, Cinema | View buttons | `1`–`5` |
| Species: American white, brown, great white | Pelican buttons | |
| Lighting: day, sunset, night | Light buttons | |

The cyclocomputer in the corner shows real ride numbers: the speed comes from cadence × gear ratio (44×18 single speed) × wheel size, and the distance counts up as you ride.

## What's in the scene

**The pelican**
- Body and head are signed-distance shapes (blended ellipsoids and cones) turned into smooth meshes with a surface-nets polygoniser, then given a procedural feather relief in the shader.
- The neck is re-lofted along a Bézier curve every frame. The head stays steady while the body bobs with each pedal stroke, as real birds stabilise their heads.
- The bill is a lofted upper mandible with a hooked nail (and the breeding-season "horn" on the white pelican) over a hinged lower jaw that carries the gular pouch. The pouch sways with the ride and flutters now and then, the way pelicans cool off.
- Wings stay folded along the flanks, black-edged like a real white pelican's. Two-bone IK brings the forearms forward so the primaries curl around the grips.
- Legs use IK as well: the heel bends backwards like a bird's, and the webbed feet stay planted on the pedals.
- It blinks, looks around (at you, at the sea, at the fish in its basket), shakes its head when the bell rings, and catches and swallows a thrown fish. You can watch the lump travel down its neck.
- Three species, each with its own plumage, bill, pouch, eye and leg colours: American white pelican, brown pelican (Pacific breeding plumage) and great white pelican.

**The bicycle**
- A diamond-frame city bike built from real geometry (seat and head angles, fork rake, chainstay length), scaled to fit the rider.
- Wheels with 36 three-cross spokes, gumwall tyres, fenders, a sprung leather saddle, a bell, a headlamp and a wicker basket of mackerel.
- A working single-speed drivetrain. The chainstay length is solved so the chain is a whole number of links, and every roller sits in a tooth valley as the chain runs.

**The world**
- A sky shader with sun, clouds and stars, also baked into the environment map so the chrome and water reflect it.
- A Gerstner-wave ocean with shore foam and wet sand, scrolling dunes, and a plank boardwalk with a rope railing, lamps, benches, palms, umbrellas, a lifeguard tower and beach huts.
- A headland with a lighthouse whose beam sweeps at night, gulls circling overhead, and a line of pelicans skimming the swell.
- The rider stays at the origin while the world scrolls past, so the wheels, planks and waves all move at the same speed.

## Files

```
pelican_riding_3D/
├── index.html      page, styles, controls and the bootstrap that loads three.js
└── js/
    ├── util.js     maths, SDF polygoniser, lofts, IK, canvas textures
    ├── bicycle.js  the bike and its drivetrain
    ├── pelican.js  the pelican: modelling, rig, behaviour, species
    ├── world.js    sky, ocean, beach, boardwalk, props, birds, lighting presets
    ├── camera.js   orbit camera and framed shots
    ├── audio.js    synthesised bell and gulp (Web Audio)
    ├── ui.js       buttons, keyboard shortcuts, cyclocomputer
    └── main.js     renderer, ride simulation, main loop
```

The scripts are plain classic scripts that register factories with a tiny `PR.define` registry. A small module script in `index.html` imports three.js and hands it to each factory in order. This way the page runs straight from the file system, where browsers block local ES-module imports.

## Accessibility and performance

- With "reduce motion" turned on in the operating system, the ride starts paused and the camera doesn't drift on its own.
- The page steps its render resolution down automatically if a device can't hold about 40 frames per second.
