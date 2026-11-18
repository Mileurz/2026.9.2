# Beaver Noise

**Public site:** https://mileurz.github.io/2026.9.2/

Beaver Noise is an interactive studio about one question: **how beaver activity transforms a river over time.**

You name a beaver, place them on a generated landscape, and watch a colony cut wood, build a dam, and change the water. Years of simulated time can be played in seconds.

The land is made from Perlin noise. It is **not** a mapped real site, and it is **not** a reconstruction of a named river. The colony, dam, pond, and wetland are simplified models for looking at cause and effect, not measured hydrology or a full ecosystem.

---

## What you will see

A North American-style riparian corridor: a river, banks, mature trees, and weather. After you place a beaver, a founding pair settles near the water.

1. They search the woods for trees and branches.
2. They haul wood to a narrow reach and place a dam. A small dam can finish in days. Growing it larger takes weeks of placed wood.
3. Water backs up upstream. A pond forms. Floodplain cells can inundate. Some trees take flood stress.
4. A lodge can grow in the pond. Marsh plants follow the new wet ground.
5. Kits are born about every year once a den is started. Beavers live around 21 years. Older young may leave along the waterway.

The timeline records firsts: first tree cut, first dam, first kits, pond expansion, lodge, dispersal, wetland.

---

## How to play

Open the [public site](https://mileurz.github.io/2026.9.2/) (or run it locally).

### 1. Start

The cover is the beaver drawing, the title **Beaver Noise**, and a short subtitle. Press **Start**.

### 2. Create your beaver

- Type a name.
- Choose **Female** or **Male**.
- Press **Place on the land**.

A partner is added so a colony can form.

### 3. Place them

Click **dry ground**, not the river. They look along the water for a dam site and begin to forage.

### 4. Watch the colony

Use the bar under the landscape:

| Control | What it does |
| --- | --- |
| **Pause / Play** | Stop or run simulated time |
| **1× 5× 20× 100×** | Speed. 1× is slow enough to watch walking and chewing. 20× and 100× race through seasons and years. |
| **Timeline track** | Drag to compare earlier landscape states |
| **Event buttons** | Jump to First Tree Cut, First Dam, First Kits, and later marks when they exist |

Click a beaver for name, age, task, and what that action does. **Beaver** camera follows them. **Stop follow** returns to the study view.

### 5. Look around

**Camera**

- **Overview** — the study area
- **Free** — orbit the land yourself
- **Dam** — the dam site
- **Beaver** — follow the selected beaver
- **Ecology** — the wider corridor
- **Before / After** — founding land versus the live colony

**Landscape process** (numbered stages)

1. Wood collection
2. Dam construction
3. Upstream water retention
4. Flooding changes
5. Vegetation and habitat

Each stage sets a matching camera, overlays, and a short explanation.

**Overlays** (optional marks on the terrain)

- Territory
- Tree targets
- Loose wood
- Inundation
- Marsh

They sit on the model. They are not a separate ecology.

**Metrics** opens a field record: population, dam progress, pond area, trees cut, wetland, lodge, calendar date.

**Restart colony** returns you to Create your beaver.

---

## A short demo path

1. Place a beaver on the bank.
2. Play at **5×** or **20×** until **First Tree Cut**, then **First Dam**.
3. Switch the camera to **Dam**, then turn on **Inundation**.
4. Speed to **100×** to see kits, seasons, and wetland change.
5. Scrub the timeline back to founding and compare **Before / After**.

---

## Run locally

```bash
cd my-react-app
npm install
npm run dev
```

Open [http://localhost:5173/](http://localhost:5173/).

Sign-in is optional. To use it, copy `my-react-app/.env.example` to `my-react-app/.env.local` and add Firebase web app keys. Do not commit `.env.local`.

```bash
cd my-react-app
npm run build
npm run preview
```

The live app code is in `my-react-app`.
