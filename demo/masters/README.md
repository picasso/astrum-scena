# Demo masters

The 32 photos of the demo are generated images, not photographs: an agent ran the prompts of
[`prompts.yaml`](prompts.yaml) through Codex image generation, and the owner approved every frame
before it became a master. No script of the repository and no CI job calls a generation API. The
images are released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

- `<id>.jpg` — the master of photo `<id>`: the approved frame as a JPEG, with a synthetic
  `DateTimeOriginal` and GPS point and no other metadata.
- [`masters.yaml`](masters.yaml) — the parameters of each master: its size, an optional crop to the
  exact aspect of its format, the capture time and the GPS point; `maxUpscale` bounds the
  enlargement of a frame smaller than the core's ladder.
- [`prompts.yaml`](prompts.yaml) — the prompt, album, aspect and colour mode of each frame.

`pnpm check:masters-budget` (part of `pnpm check`) keeps this directory within 50 MB.

## Format matrix

Every cell is shown on a route or a layout of the demo. Codex returns a frame of about 1.57
megapixels in the requested aspect (3:2 is 1536×1024, 3:1 is 2172×724); the 16:9 frames of 1672×941
are cropped to 1664×936.

| Format        | Colour                                                                                                                       | Black and white                                                              |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Landscape 3:2 | albums `coastal-light`, `highland-haze`, `quiet-forms`, `forest-fog`; article galleries                                      | album `monochrome` (`cloud-pinnacles` is its cover); article gallery         |
| Portrait 2:3  | every colour album; Wrap Around on the `blocks` page (`misty-stone-shore`)                                                   | album `monochrome` (`snow-oak`)                                              |
| Square 1:1    | album `quiet-forms` (`square` layout, its cover `ice-cloud`); Wrap Around (`islet-lone-tree`)                                | album `monochrome` (`pine-cone-litter`)                                      |
| Panorama 3:1  | albums `coastal-light`, `highland-haze`, `forest-fog`; justified Gallery of `blocks`                                         | album `monochrome` (`winter-valley-panorama`); justified Gallery of `blocks` |
| Wide 16:9     | home slides (`rock-pool-sunset`, `mirror-peaks`, `frozen-falls-dawn`); albums `coastal-light`, `highland-haze`, `forest-fog` | fourth home slide (`rapids-misty-valley`); album `monochrome`                |

The layouts: `coastal-light` is `justified`, `highland-haze` and `monochrome` are `masonry`,
`quiet-forms` is `square` and `forest-fog` is `rect`. Covers: each album's `coverId`, and the two
articles (`reading-the-light` shows `frozen-falls-dawn`, `waiting-for-the-tide` shows
`tide-pool-ripples`). Galleries: both articles and the `blocks` page.

## Rewriting the masters

The approved frames themselves (`.cache/approved-frames/<id>.png`) are not committed. The writer has
no single-frame mode: it rewrites every master from the full set of approved frames, one PNG for each
entry of `masters.yaml`, and fails before writing anything when a frame is missing. The encoding is
deterministic, so the masters of unchanged frames keep their bytes. After a frame is approved and its
entry added, rewrite the masters and cut the derivatives from the repository root:

```sh
node --experimental-strip-types scripts/write-demo-masters.ts
pnpm demo:images
```
