# Snapmaker U1 Stepper Synth

Turn **MIDI** and **audio files** (`.MID`, `.MIDI`, `.MP3`, `.WAV`) into stepper motor music for your 3D printer, directly in your web browser. Made for the **Snapmaker U1**, with presets for 25 other Klipper printers and 11 Bambu printers.

No installation, no server, and no command-line setup required.

---

## Watch It in Action

[![I Programmed My 3D Printer to Play RUSH E (No Speakers)](https://img.youtube.com/vi/7Ix7piGbFGY/hqdefault.jpg)](https://youtu.be/7Ix7piGbFGY)

See the Snapmaker U1 play **RUSH E** with no speakers.

---

## How to Use

1. **Download the app:** Click **`index.html`** in the file list above, then click the **Download raw file** icon in the top-right corner.
2. **Open in your browser:** Double-click `index.html` to launch the studio locally in Chrome, Safari, Edge, or Firefox.
3. **Pick or upload a track:** Choose one of the 4 built-in presets or drop in your own `.MID`, `.MIDI`, `.MP3`, or `.WAV` file.
4. **Choose your printer:** Pick it under **Your printer**. The page sets the bed size, limits and motors.
5. **Export:** Press the export button and follow the short steps shown there.

> [!IMPORTANT]
> Clear the bed first. Exported files home the printer by themselves. If you paste the code into a console instead, run **Home All (`G28`)** first.

---

## Key Features

- **3-Axis Polyphonic Sound** — Plays lead melodies and harmonies on **CoreXY Motors A & B** while vibrating the **steel Z-bed** for bass notes in a compact 10–50 mm safe Z range.
- **Melody First** — If the harmony would drown out the melody, it moves an octave or makes way so both X/Y motors play the melody.
- **Built-In & Custom Tracks** — Includes 4 ready-to-play presets plus drag-and-drop support for `.MID`, `.MIDI`, `.MP3`, and `.WAV` files.
- **MIDI Instruments** — Choose which instrument in a MIDI file plays the melody, the harmony and the bass.
- **MP3 / WAV Note Detection** — Follows the tune and the real bass line of a recording. Bass is only played when the song has it. Combines both stereo channels and includes an optional **Low-Volume Sensitivity** toggle for quiet intros and soft fades.
- **Visual Waveform Trimmer** — Drag handles directly on the waveform to isolate any chorus, hook, or intro.
- **Live 2D Kinematic Simulator** — Preview toolhead movement, motor frequencies (`Hz`), and WebAudio sound before running anything on your printer.
- **Fluidd & OrcaSlicer Ready** — Export straight to the **Fluidd Console** or as a `[gcode_macro START_CHIME]` block for print-start chimes.

---

## Tuning Controls

| Setting | What It Does |
| :--- | :--- |
| **Voice Mode** | Switch between **3-Axis** (`X + Y + Z`), **2-Axis** (`X + Y`), or **1-Axis** (unison lead). |
| **Staccato Articulation** | Adds brief `G4` pauses (`0–60 ms`) between notes for cleaner, plucked separation. |
| **Transient Acceleration** | Boosts X/Y cornering punch (`M204 S10000`–`S20000`) during playback. The `printer.cfg` macro then restores the acceleration you had before; the console version sets `M204 S6000`. Z is capped at `10 mm/s` and planned for `200 mm/s²`; firmware limits stay unchanged. |
| **Wobble bass** | Snapmaker U1 only. Plays most bass notes as tiny front-back steps (under `0.04 mm`) on top of the X/Y melody, much louder than the Z bed. Notes the U1's input shaping filters out, mainly E to F#, stay on Z. The code gets much longer, and reading such a file back in with the G-code import shows wrong notes. |
| **Auto-fit register** | Shifts the whole song to where its melody sounds strongest. Works right away on the U1. Other Klipper printers need their loudest note saved first, see [Tune the Pitch](#tune-the-pitch). Not used for Bambu. |
| **Octave Shift** | Shifts pitches (`-1`, `0`, `+1` octave) into the loudest acoustic sweet spot of the U1 frame. |
| **Continuous Glide** | Chains rising and falling pitches smoothly in one direction, bouncing only at safe box walls. On Z it may sweep across the full safe box instead of reversing at the `0.75 mm` Ping-Pong stroke cap. |

---

## Z-Axis Travel & Safe Speed

The U1 has a **270 mm** Z build height, but the bed does not need that much travel for sound. The default Z box is **`10.0 mm – 50.0 mm`**, with **`Z15.0`** as the start and return point and 10 mm clearance from the bed. This fits printers with much less Z travel. In Ping-Pong mode each Z stroke is capped at **`0.75 mm`**, the same step Snapmaker's own `SHAKE_Z` routine uses. Continuous Glide may sweep across the full 40 mm safe Z box. The Printer Profile limits Bed Z to 50–270 mm.

| Z Limit | App Safe Plan | Stock U1 Firmware | `SHAKE_Z` Burst |
| :--- | :--- | :--- | :--- |
| Max speed | `10 mm/s` cap | `30 mm/s` | `50 mm/s` |
| Max acceleration | `200 mm/s²` plan | `500 mm/s²` | `780 mm/s²` |
| Stroke per direction | `0.75 mm` (Ping-Pong) | — | `0.75 mm` |
| Used by this app? | Yes, for planning | Firmware default | No; bed-mesh routine only |

The app uses standard, conservative Z values with headroom. Every generated Z move is capped at **`10 mm/s`**, and its speed and stroke are kept inside a **`200 mm/s²`** plan. The initial Z move uses `F600` (`10 mm/s`). The return Z move uses at most `F600` and slows more when it is close to the start point, so it also stays inside the `200 mm/s²` plan. The G-code uses standard motion commands only, so the Z motion is compatible with more printers.

The app does **not** override firmware limits. To make a stock U1 enforce the same values, add `max_z_velocity: 10` and `max_z_accel: 200` under `[printer]` in `printer.cfg`, then save and restart. Without that step, a stock U1 still accelerates Z at `500 mm/s²`. Snapmaker also recommends `200 mm/s²` for a noisy Z axis.

Always run `G28` first. The first Z move assumes a normal homed Z position away from `Z15` (U1 homes at `Z275`; many printers home at `Z0`). On a stock U1, the move from `Z275` to `Z15` takes about 26 seconds at `10 mm/s`. Imported `.gcode` is not changed by the app and is **not** checked against the safe box.

## Tune the Pitch

Open **Printer Profile** and use the three copy buttons. Run `G28`, then paste each part into the Fluidd console.

1. **X/Y note** and **Z note:** type what a tuner app shows, in Hz, and press **Save readings**. The app then corrects the pitch. A reading in the wrong octave is fine.
2. **Sweep:** the console prints each note as it plays. Type in the loudest one. This unlocks **Auto-fit**, which then aims songs at that note.

The U1 can skip all of this. Its pitch and loudness were measured on a real U1 and are built in. Every printer keeps its own tuning.

Notes that are too fast for the printer move down an octave instead of playing off pitch.

## Printers

| Brand | Presets | File |
| :--- | :--- | :--- |
| Snapmaker | U1 | `.gcode` or `.3mf` |
| Bambu Lab | A1, A1 mini, A2L, P2S, P3C, X2D, H2S, H2D, H2D Pro, H2C, H3C | `.3mf` |
| Creality | K1, K1C, K1 Max, K2, K2 Pro, K2 Plus, Hi, Ender-3 V3 KE, Ender-3 / V2 ¹, Ender-3 S1 ¹ | `.gcode` |
| Elegoo | Centauri, Centauri Carbon, Neptune 4 / 4 Pro, 4 Plus, 4 Max, Neptune 3 Pro ¹ | `.gcode` |
| Flashforge | Adventurer 5M / 5M Pro ² | `.gcode` |
| Qidi | Q1 Pro, Q2, Plus4, Max4 | `.gcode` |
| Sovol | SV08, SV08 Max, SV06 ¹, SV06 Plus ¹ | `.gcode` |

¹ Only if you installed Klipper on it. ² Needs the community Klipper mod.

**Only the Snapmaker U1 has been tested on a real printer**, with the code pasted into the Fluidd console. Files that home by themselves and `.3mf` files have not been printed yet. The other Klipper presets use the numbers from published `printer.cfg` files. Start with a short clip and stay near the printer.

**Printer not on the list?** Choose **Other Klipper printer** and type in your bed size. For the right pitch, paste your `printer.cfg` into **Printer Profile** and press **Use this printer**. The Snapmaker U1 preset also works on other CoreXY printers with a bed of about 270 × 270 mm, but the notes may be out of tune. Delta printers are not supported.

## Built-In Songs

All four are old enough to be free of copyright, and the notes were written out for this app.

| Song | From |
| :--- | :--- |
| **Korobeiniki** | Russian folk song, 1860s, known to many from a falling-blocks video game |
| **Mountain King** | Edvard Grieg, *In the Hall of the Mountain King*, 1875 |
| **Turkish March** | Wolfgang Amadeus Mozart, about 1783 |
| **Für Elise** | Ludwig van Beethoven, 1810 |

## Better Results From Your Own Songs

- **MIDI is best**, because the notes are exact. If the wrong instrument plays the tune, change **Melody** under **Instruments**. To hear one instrument alone, set the other two to **None**.
- **MP3 and WAV** work best with one clear voice or instrument. In a full band mix, expect some wrong notes.

## Bambu Printers (Untested)

1. Choose your Bambu printer under **Your printer**.
2. Press **Export .3mf**.
3. Open the file in Bambu Studio and press **Print plate**, or start it from a USB stick or SD card.

The plate looks empty in Bambu Studio. That is normal, because the file has no model in it. The printer does not heat or move, it only plays the song. Start with a short clip of about 10 seconds, and keep the printer's own sound setting on.

The files open without errors in Bambu Studio 2.9.1, but this has **not been tried on a real printer yet**. It uses `M1006`, the command behind Bambu's own start and finish sounds. Bambu does not document it, so the notes follow the sounds in Bambu Studio's own printer profiles.

To hear your song at the start of every print instead, open **Play it at the start of every print instead** and follow the steps there.

| Printer | Motor sounds |
| :--- | :--- |
| P2S, P3C, H2S, H2D, H2D Pro, H2C, H3C, X2D, A2L | Should work, up to three notes at once |
| A1, A1 mini | Should work, melody only |
| X1, X1 Carbon | Owners report that custom songs stay silent |
| P1P, P1S, X1E | Not supported, their profiles have no `M1006` sounds |

Do not send the **Fluidd Console** or **printer.cfg** version to a Bambu printer.

## Safety & Bed Limits

On the U1, all generated toolpaths stay strictly inside this safe zone and return to the start point (`X135.0 Y135.0 Z15.0`) for **`0.000 mm` net drift**:

| Axis | Safe Travel Range | Role |
| :--- | :--- | :--- |
| **X Axis** | `102.0 mm – 168.0 mm` | CoreXY Lead & Harmony |
| **Y Axis** | `98.0 mm – 172.0 mm` | CoreXY Lead & Harmony |
| **Z Axis** | `10.0 mm – 50.0 mm` | Steel Bed Bass Resonance |

Every song is checked against this box before export. If a move would leave it, the export is blocked. The X/Y box must also fit on the bed size set in the Printer Profile.

> [!WARNING]
> Always ensure your build plate is clear and home all axes (`G28`) before running custom G-code. Use at your own risk.

---

## Fully Local

Everything runs in your browser from the one `index.html` file. The page blocks its own network access, so your songs never leave your computer.

To run the offline tests (needs [Node.js](https://nodejs.org), no packages):

```bash
node tests/run.js
```

---

## License

Released under the [MIT License](LICENSE) · Created by **orhan.prints**

This is an independent hobby project. It is not connected to or approved by Snapmaker, Bambu Lab or any other printer maker. Their names are only used to say which printers it is for.
