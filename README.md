# Beaver Noise

A small beaver colony on a river that runs from the headwaters to a village. Dams change how water is stored. Rainfall shows what that change does to the same valley.

<p>
  <img src="docs/images/hero.jpg" alt="The Beaver Noise valley, with the river running from the labeled headwaters past the habitat to the village, fields, and roads." width="100%">
</p>

**[Open the valley](https://noise-studio.web.app/)**

Place a beaver on the bank, follow it while it gathers wood, and watch a dam take shape across the channel. Choose where rain falls, then read the model’s depths upstream and downstream. The village, the journal, and a six-chapter Field Guide stay on the same valley. The land is generated for this study. It is not a map of a real river.

## Explore the experience

1. **Look along the valley.** The river is laid out from the headwaters, through the meadow and habitat, to the town. The ground falls that way, and the water follows the bed.

2. **Place a beaver and read its card.** A click on open ground founds a beaver. The card keeps its name, age, task, and what it is carrying.

   <img src="docs/images/beaver.jpg" alt="Colony view with two beavers on the bank and Maple’s card: adult female, exploring the shoreline, health 92, energy 82." width="100%">

3. **Follow the work.** Collection and construction are tasks in the colony. Follow keeps that beaver in view while it chews a tree, carries a branch, and adds wood at the dam site. Play runs the valley. 1× is slow enough to watch a trip. 5×, 20×, and 100× shorten the wait without changing what the beaver does.

4. **Set the rain and read the water.** Rain has an intensity, a length in days, and a stretch of the 120 m valley. Depths are model depths on this terrain. After a storm, the same rain can be compared with the dam in place and with the channel left open.

   <img src="docs/images/water.jpg" alt="Water view of the channel, scattered logs, and the rainfall summary: 31 m of the 120 m valley for 36 days at intensity 1.00." width="100%">

5. **Walk the village.** Roads, cottages, fields, and the river sit on the lower ground. The settlement list reports model conditions at the path, garden, meadow, and buildings.

   <img src="docs/images/village.jpg" alt="Village of pale houses with red and blue roofs, garden plots, roads, and the river along the right edge." width="100%">

6. **Read what the valley recorded.** The journal lists events from this session, such as the founding pair. The Field Guide is six still drawings: why a dam is built, water through and over it, a pond, light and heavier rain, farms beside the river, and one possible sequence from an open channel to wetland plants.

   <img src="docs/images/field-guide.jpg" alt="Field Guide chapter Over time, with a four-panel line drawing labeled open channel, cut tree and dam, wider pond, and wetland plants." width="100%">

## How the world is procedural

The picture below is a diagram of the model, not a view from the application.

<p>
  <img src="docs/images/systems.svg" alt="Diagram: valley shape and height noise lead to plants, beaver tasks, dam segments, then depth, storage, rain, and the journal." width="100%">
</p>

The valley’s course is designed. A fixed profile sets the river axis, the dam crossing, the bridge, the meadow, and the village plots. Perlin noise adds variation to that landform, so the hills are not a flat illustration and the bed still falls toward the outlet.

Trees and shore plants are placed by rules: on land, with different crown habits and seeds, and kept off the water. A beaver’s task — exploring, carrying, building — is stored with the wood it has taken and the dam it is feeding. The dam is not one solid wall. It is a row of segments across the channel. Each segment records foundation, raised wood, and seal, and the visible branches, logs, and mud sit on those segments.

Water is a height-based depth and storage model on a grid. It is not a full fluid simulation. Rain is an input: intensity, duration, and the upstream reach. The model keeps a twin of the same storm with the barrier open, so a comparison is two readings of one valley, not a measured flood reduction. Cut trees, pond growth, and wetland plants can leave journal entries. Those entries are records of this run.

## Visual language

The interface uses warm paper, forest green, river blue, and a clay accent for the current action. Terrain, trees, and beavers stay as simple silhouettes so the river and the dam read first. Water is a shaded surface with a wet edge, not a rim of extra geometry. The Field Guide drawings are separate plates: ivory paper, ink line, and flat color. They do not redraw themselves when the rain or the dam changes.

## Run locally

The simulation runs in the browser. Firebase sign-in is optional and is not required to explore the valley.

- Node.js 22 or newer
- npm

```bash
cd my-react-app
npm install
npm run dev
```

Open `http://localhost:5173/`.

To enable the optional Firebase sign-in, copy `my-react-app/.env.example` to `my-react-app/.env.local` and fill in the web app keys. Leave that file uncommitted.

`npm run build` typechecks and writes `dist/`. `npm run preview` serves that build. Hosting for the public site is Firebase Hosting, site `noise-studio`. When the site is updated, deploy hosting only so the database rules stay as they are.

## Technical stack

- React 19 and TypeScript
- Vite 8
- Three.js, React Three Fiber, and Drei
- Firebase for optional sign-in and for Hosting

The simulation — valley, beavers, dam segments, hydrology, village routes, and the journal — lives in `my-react-app/src/simulation` and does not depend on the renderer. The scene in `my-react-app/src` draws that state.

## Scope and limitations

This is a designed model of one valley. It does not predict a real flood, and it does not promise that a dam protects the village. Depths, pond area, and stored-water change are model readings. The open-channel comparison uses the same rainfall with the barrier removed. Seepage and flow over the crest are simplified. Groundwater, sediment, and calibrated peak reduction are not part of the application.

The Field Guide sequence from open channel to wetland plants is one possible illustration, not a timeline the simulation is required to follow.

## Credits

The water model is informed by the U.S. Geological Survey’s description of semi-porous beaver dams and changes in wetted area, depth, and velocity ([Scientific Investigations Report 2025-5039-B](https://pubs.usgs.gov/publication/sir20255039B/full)). Habitat notes draw on the U.S. Fish & Wildlife Service article [Beavers Work to Improve Habitat](https://www.fws.gov/story/beavers-work-improve-habitat) and on the Smithsonian National Zoo’s beaver account for coat, tail, teeth, and feet.

The six Field Guide plates are AI-assisted educational drawings made for this project. They are illustrations, not surveyed sections. The terrain, beavers, village, and interface are original work for Beaver Noise.
