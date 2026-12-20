# Snapmaker U1 Stepper Synth

Turn **MIDI** and **audio files** (`.MID`, `.MIDI`, `.MP3`, `.WAV`) into 3-axis stepper motor music for your **Snapmaker U1**—directly in your web browser.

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
4. **Preview & export:** Test the melody in the 2D simulator, then copy the G-code into the **Fluidd Console** or save it as a `START_CHIME` macro in `printer.cfg`.

> [!IMPORTANT]
> Always run **Home All (`G28`)** on your printer before sending generated G-code.

---

## Key Features

- **3-Axis Polyphonic Sound** — Plays lead melodies and harmonies on **CoreXY Motors A & B** while vibrating the **steel Z-bed** for bass notes in a compact 10–50 mm safe Z range.
- **Built-In & Custom Tracks** — Includes 4 ready-to-play presets plus drag-and-drop support for `.MID`, `.MIDI`, `.MP3`, and `.WAV` files.
- **Stereo `L+R` Audio Detection** — Combines both stereo channels and includes an optional **Low-Volume Sensitivity** toggle for quiet intros and soft fades.
- **Visual Waveform Trimmer** — Drag handles directly on the waveform to isolate any chorus, hook, or intro.
- **Live 2D Kinematic Simulator** — Preview toolhead movement, motor frequencies (`Hz`), and WebAudio sound before running anything on your printer.
- **Fluidd & OrcaSlicer Ready** — Export straight to the **Fluidd Console** or as a `[gcode_macro START_CHIME]` block for print-start chimes.

---

## Tuning Controls

| Setting | What It Does |
| :--- | :--- |
| **Voice Mode** | Switch between **3-Axis** (`X + Y + Z`), **2-Axis** (`X + Y`), or **1-Axis** (unison lead). |
| **Staccato Articulation** | Adds brief `G4` pauses (`0–60 ms`) between notes for cleaner, plucked separation. |
| **Transient Acceleration** | Boosts X/Y cornering punch (`M204 S10000`–`S20000`) during playback, then resets to `M204 S6000`. Z is capped at `10 mm/s` and planned for `200 mm/s²`; firmware limits stay unchanged. |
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

Always run `G28` first. The first Z move assumes a normal homed Z position away from `Z15` (U1 homes at `Z275`; many printers home at `Z0`). On a stock U1, the move from `Z275` to `Z15` takes about 26 seconds at `10 mm/s`. Imported `.gcode` plays as written, so the app does not change it.

## Safety & Bed Limits

All generated toolpaths stay strictly inside this safe zone and return to the start point (`X135.0 Y135.0 Z15.0`) for **`0.000 mm` net drift**:

| Axis | Safe Travel Range | Role |
| :--- | :--- | :--- |
| **X Axis** | `102.0 mm – 168.0 mm` | CoreXY Lead & Harmony |
| **Y Axis** | `98.0 mm – 172.0 mm` | CoreXY Lead & Harmony |
| **Z Axis** | `10.0 mm – 50.0 mm` | Steel Bed Bass Resonance |

> [!WARNING]
> Always ensure your build plate is clear and home all axes (`G28`) before running custom G-code. Use at your own risk.

---

## License

Released under the [MIT License](LICENSE) · Created by **orhan.prints**
