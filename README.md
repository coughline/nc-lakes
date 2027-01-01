# NC lake conditions

Water level, feet above or below full pool, and water temperature for North Carolina lakes, without the clutter.

**Live page:** https://coughline.github.io/nc-lakes/

It is one file, `index.html`, with no build step. GitHub Pages serves it from the top of the `main` branch. To add a lake, add a line to `LAKES` in that file.

## Data

- Readings load live from the [USGS Water Data API](https://api.waterdata.usgs.gov/) and are provisional. The older `waterservices.usgs.gov` is only a backup, and USGS is retiring it in early 2027.
- Level is feet above sea level, not depth.
- Full pool comes from Army Corps of Engineers documents. Hyco's is from a lake guide, not an official source.

## Falls Lake depth app

`falls/` is a separate phone app: https://coughline.github.io/nc-lakes/falls/

It shows your position on a Falls Lake depth map, adjusts depths to today's lake level, warns before shallow water, and works with no signal. It is a first draft and not for navigation. Tracks and notes stay on the phone.

After changing any file in `falls/`, raise the version number at the top of `falls/sw.js`, or phones keep the old copy. Depths come from Copernicus Sentinel-2 images (2017–2026) and USGS topographic maps (1967–1993). Land, roads, streams and names come from USGS and the US Census Bureau. The font is Familjen Grotesk, under the license in `falls/font-license.txt`.
