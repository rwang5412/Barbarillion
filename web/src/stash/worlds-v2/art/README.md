# Artwork

Drop the painted artwork here and the app uses it in place of the vector stand-ins. No code change is needed: a file is picked up by its name at build time.

| File name (any of .webp .avif .png .jpg) | What it is | Shape |
| --- | --- | --- |
| `beach-landing` | Beach at sunset, the landing scene | Landscape, about 16:10, at least 2400 px wide |
| `beach-play` | Underwater scene. The top edge should be the water's surface, because the camera drops into it from the landing scene | Tall, about 8:7, at least 2400 px wide |
| `beach-hero` | The diver, swimming. Transparent background | Square, at least 800 px |
| `beach-hero-idle` | The diver standing on the sand. Transparent background. Optional | Square, at least 800 px |
| `campus-landing` | Campus with Storke Tower, the landing scene. Keep the tower about 78% of the way across | Landscape, about 16:10 |
| `campus-play` | The side of the tower with the rope, sky behind. Keep the rope about 70% of the way across | Tall, about 8:7 |
| `campus-hero` | The climber on the rope. Transparent background | Square |
| `campus-hero-idle` | The climber standing. Transparent background. Optional | Square |

The character must be a separate file from the scenes. It is the one thing that stays on screen while the camera moves from the landing scene into play, and that is what makes the move read as one shot.

Where the character stands in each scene is set by the `--hx`, `--hy` and `--hs` values near the top of `src/styles.css`. Expect to nudge them once real artwork is in.
