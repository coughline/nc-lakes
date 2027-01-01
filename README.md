# NC lake conditions

Water level, feet above or below full pool, and water temperature for North Carolina lakes, without the clutter.

**Live page:** https://coughline.github.io/nc-lakes/

It is one file, `index.html`, with no build step. GitHub Pages serves it from the top of the `main` branch. To add a lake, add a line to `LAKES` in that file.

## Data

- Readings load live from the [USGS Water Data API](https://api.waterdata.usgs.gov/) and are provisional. The older `waterservices.usgs.gov` is only a backup, and USGS is retiring it in early 2027.
- Level is feet above sea level, not depth.
- Full pool comes from Army Corps of Engineers documents. Hyco's is from a lake guide, not an official source.
