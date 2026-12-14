# Morodok Techo National Stadium

A static 3D seat viewer built with React, TypeScript, Vite, Three.js and React Three Fiber. All geometry and textures are generated locally. No API keys or backend are needed.

## Run locally

Use Node.js 24 and a WebGL 2 browser.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. The default overview selects B1, Row 11, Seat 33. Append the following path to the local origin for the night demo.

```text
/stadium?stand=b1&row=11&seat=33&view=seat&time=night&crowd=on&players=on
```

- Drag to orbit or look around. Pinch, scroll, or use the zoom buttons. Reset restores the original angle and zoom.
- Hover over a visible chair to select it, then click to enter its view. On phones, tap the chair and use **View seat**. Zoom in for finer control.
- In the overview, choose a stand on the labeled map or use the dropdown. The yellow section shows the selected stand. On phones, tap the seat summary to open the picker.
- In seat view, use the controls at the bottom or open the map with the miniature stadium. Hovering highlights the chair in yellow and shows its location in the picker as **Preview**. The spectator in that chair is temporarily hidden. Move the pointer away to restore your current seat in the picker. Click or tap the chair to move there and update the shared link.
- Enter with the seat marker or the seat view button. Left and right change seat numbers. Up and down change row numbers. Overview or Esc returns to the exterior.
- Share view copies a link that restores the selection, mode, time, crowd and players. Look direction and zoom reset on reload. Clipboard access works on localhost and HTTPS.
- Select **Free view** to fly around the stadium. Drag to look, hold WASD or the arrow keys to move, and hold Space to rise or Shift to descend. Scroll or pinch to move along your sightline at a fixed field of view. On touch screens, you can also hold the movement buttons. Click or tap a visible seat to sit there. A shared Free view link starts at the same pitch-side position as the mode button.
- In Free view, a cyan pin marks the seat you last sat in. Select **Last seat** to return to it. Shared Free view links also remember that seat.

## Build and deploy

```sh
npm run build
npm run preview
```

For Cloudflare Pages, use the project root, build command `npm run build`, and output directory `dist`. The site uses the [Pages SPA fallback](https://developers.cloudflare.com/pages/configuration/serving-pages/#single-page-application-spa-rendering) for direct loads of `/stadium`. Keep the build root free of a custom `404.html` to preserve that behavior. For direct upload, use the contents of `dist`.

## Browser checks

```sh
npx playwright install chromium
npm run build
npm test
```

The tests start a temporary Vite preview, check navigation and camera coordinates, read the copied link, refresh the demo, compare scene pixels, and exercise the touch picker. Set `CHROMIUM_PATH` to use an existing Chromium executable. Captures are written to [captures](captures/).

Run `node tests/chairs.mjs` after building to benchmark ten moves between B1 seats 33 and 34 at night, with spectators and players off. It reports WebGL buffer updates, instanced triangles and time to render each move. Compare timings on the same device. The viewer uses detailed chairs within 7.5 metres and simpler panels with shared row supports farther away. Hovering always highlights the full chair.

## Model assumptions

These are approximate seat views. The model contains 55,060 selectable chairs. Its 16 stand codes, seat numbering, tier dimensions, tunnel locations and camera height are estimates. There is no official ticket map in the project. One world unit represents one metre. The eye is 1.21 m above the selected row surface. Seat spacing follows the arc of each block, with room left for stairs and the four field entrances.

The lower and middle tiers wrap around the ends. The upper tier is limited to the long sides. The picker and shared links clamp out-of-range rows to the nearest modeled row.

| Modeled stands | Tiers | Selectable rows |
| --- | --- | --- |
| A1, A2, B4, C1, C2, D4 | Lower and middle | 1–32 |
| A3, A4, B1, B2, B3, C3, C4, D1, D2, D3 | Lower, middle and upper | 1–54 |

- [src/seats.ts](src/seats.ts) defines the bowl curve, tiers, section order, seat coordinates and URL format.
- [src/bowl.ts](src/bowl.ts) builds the stepped seating, seats, boards and spectators. The camera and seats share the same position function.
- [src/architecture.ts](src/architecture.ts) generates the roof, cables, pylons, facade, lighting banks and plaza.
- [src/field.ts](src/field.ts) draws the track and turf and animates the match.
- [src/Viewer.tsx](src/Viewer.tsx) handles camera motion, zoom, rendering resolution and the projected seat marker.

## References

The [photo comparison guide](REFERENCES.md) pairs completed-stadium photographs with the modeled views. The early [CSCEC rendering](https://en.cscec.com/Auxiliary_column/The40th/zlhw/202206/3534235.html) helped establish the initial framing. [seat.view](https://seats-view.pages.dev/stadium?stand=b1&row=11&seat=33&view=seat&time=night&crowd=on&players=on) informed navigation and sharing. No external models or reference photographs are bundled.
