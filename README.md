# Luma

**A batch photo editor with creative presets, a desktop interface, and a command-line workflow.**

Luma is a Python photo editor designed to make editing multiple photographs consistent and straightforward. Choose from a collection of themed presets, preview the results, and process entire batches of images without having to edit every photograph individually.

The desktop application combines a modern HTML, CSS, and JavaScript interface with a Python image-processing engine. Luma also provides a command-line interface for users who prefer working in the terminal.

**[Download Luma](https://github.com/BenjaminBristow/luma/releases/latest)** · **[View source](https://github.com/BenjaminBristow/luma)** · **[Report a bug](https://github.com/BenjaminBristow/luma/issues)**

---

## Download and install

Pre-built desktop releases are available for macOS and Windows on the [GitHub Releases page](https://github.com/BenjaminBristow/luma/releases).

### Windows

1. Open the [latest release](https://github.com/BenjaminBristow/luma/releases/latest).
2. Download **`Luma-Windows.zip`**.
3. Right-click the downloaded ZIP file and select **Extract All...** to extract the entire archive to a permanent folder (for example, `C:\Users\<YourName>\Apps\Luma` or your Desktop).
4. Open the extracted `Luma` folder.
5. Double-click **`Luma.exe`** to launch the application.
6. **If Windows SmartScreen appears** (*"Windows protected your PC"*):
   - Click **More info**.
   - Click **Run anyway**.
   *(This warning appears because Luma is not signed with a paid Windows code-signing certificate.)*
7. *(Optional)* Right-click `Luma.exe` → **Send to** → **Desktop (create shortcut)** or pin it to your taskbar for quick access.

**Important:** Keep `Luma.exe` and all of its accompanying files together in the extracted folder. The executable relies on supporting files bundled next to it, so do not move `Luma.exe` out on its own.

*Note: On Windows, the desktop interface uses Microsoft Edge **WebView2**, which is pre-installed on almost all Windows 10 and Windows 11 devices. If the window fails to open with a WebView2 error, install the Evergreen Standalone Installer from Microsoft's WebView2 download page.*

---

### macOS

1. Open the [latest release](https://github.com/BenjaminBristow/luma/releases/latest).
2. Download **`Luma.dmg`** (or **`Luma-macOS.zip`** as an alternative archive).
3. Open `Luma.dmg` (or extract the ZIP file) and drag **`Luma.app`** into your **Applications** folder.
4. **First-launch Gatekeeper prompt:** Because Luma is not currently signed and notarized with a paid Apple Developer certificate, macOS Gatekeeper will block it the first time you open it from a browser download. You can allow it in either of two ways:

   **Option A — Terminal (fastest):**
   Open **Terminal**, paste the following command, and press Enter:
   ```zsh
   xattr -dr com.apple.quarantine /Applications/Luma.app
   ```
   After running this once, Luma will open normally from Applications or Spotlight.

   **Option B — System Settings:**
   1. Try opening `Luma.app` once (it will show a blocked warning—click **Done** / **OK**).
   2. Open **System Settings** → **Privacy & Security**.
   3. Scroll down to the **Security** section where Luma is listed and click **Open Anyway**.
   4. Enter your Mac password if prompted and confirm **Open**.

*(You will only need to do this once per newly downloaded version.)*

---

### Python installation (alternative)

If you prefer to install and run Luma through Python rather than using a pre-built desktop release:

```bash
pip install luma
```

Launch the graphical interface with:

```bash
luma
```

To update an existing installation:

```bash
pip install --upgrade luma
```

*(Note: Use `luma-cli` for the command-line workflow—see below.)*

---

## Features

- **41 built-in presets** across cinematic, artistic, vintage, nature, atmospheric, and urban styles.
- **Desktop graphical interface** with a modern HTML, CSS, and JavaScript frontend.
- **Drag-and-drop importing** alongside file-picker support.
- **Before-and-after previews** to compare the original photograph with the selected effect.
- **Batch processing** to apply a consistent look across multiple images.
- **Recursive folder processing** for working with larger photo collections.
- **JPEG, PNG, and WebP support.**
- **Custom input and output directories** for organising your workflow.
- **Automatic export folders** to keep edited images organised without overwriting previous runs.
- **Progress reporting and processing-time measurements** during batch operations.
- **Per-image error handling** so an individual failed image doesn't stop the rest of a batch.
- **Command-line interface (`luma-cli`)** for repeatable workflows and terminal-based editing.
- **Reusable image-processing operations** built around Pillow and NumPy.

---

## How it works

Luma separates the user interface, presets, image-processing logic, and individual editing operations.

```text
        Desktop GUI / CLI
                |
                v
         Selected preset
                |
                v
          Image processor
                |
                v
       Reusable operations
                |
                v
         Exported images
```

A preset combines individual adjustments into a complete visual style. For example, a cinematic look might combine contrast, exposure, colour grading, highlights, shadows, and vignette effects.

The processor applies the selected operations to each image and handles the batch workflow, while individual operation modules contain the image-adjustment logic.

---

## Using the desktop interface

1. Import photographs using drag-and-drop or the file picker.
2. Browse the available preset categories.
3. Select a preset to preview its effect.
4. Review the before-and-after comparison.
5. Process the selected batch.
6. Find the edited photographs in the generated export folder.

Luma creates a separate export folder for each batch, helping to keep different edits organised. Existing exports are not overwritten; when a folder name already exists, Luma creates a numbered alternative.

---

## Command-line interface

Luma includes `luma-cli` for terminal-based workflows.

### Apply a preset

```bash
luma-cli --cinematic
```

Other examples:

```bash
luma-cli --aurora
luma-cli --forest
luma-cli --noir
luma-cli --dreamy
```

### Choose input and output directories

```bash
luma-cli --cinematic --input photos --output edited
```

### List available presets

```bash
luma-cli --presets
```

The CLI uses `input/` and `output/` as its default directories when no alternatives are supplied.

---

## Preset collection

Luma's 41 presets are organised into themed categories.

| Category             | Example presets                                                                                |
| -------------------- | ---------------------------------------------------------------------------------------------- |
| Dark & Cinematic     | `cinematic`, `noir`, `thriller`, `horror`, `dramatic`                                          |
| Artistic             | `dreamy`, `ethereal`, `crimson`, `pastel`, `monochrome`, `bleach`                              |
| Vintage              | `retro`, `old-fashioned`, `sepia`, `antique`, `faded`, `polaroid`, `film`, `70s`, `80s`, `90s` |
| Nature               | `forest`, `overgrown`, `autumn`, `golden-hour`, `moss`, `earthy`, `ocean`, `tropical`          |
| Weather & Atmosphere | `aurora`, `storm`, `mist`, `fog`, `overcast`, `moonlight`, `twilight`                          |
| Urban                | `industrial`, `abandoned`, `grunge`, `concrete`, `urban`                                       |

---

## Supported image formats

- `.jpg`
- `.jpeg`
- `.png`
- `.webp`

---

## Technology stack

| Technology                | Purpose                                 |
| ------------------------- | --------------------------------------- |
| Python (3.12+)            | Application logic and processing        |
| Pillow                    | Image loading, manipulation, and export |
| NumPy                     | Efficient per-pixel calculations        |
| HTML, CSS, and JavaScript | Desktop interface                       |
| PyWebView                 | Native application window               |
| pytest                    | Automated testing                       |

---

## Automated builds & releases

Luma uses GitHub Actions to automate testing, application builds, and release publishing. Version-tagged releases build the desktop applications for macOS and Windows, package the relevant files, and attach the resulting downloads to the [Releases](https://github.com/BenjaminBristow/luma/releases) page.

---

## Bug reports & feedback

If you encounter a bug or have feedback, please open an issue on the [Issues](https://github.com/BenjaminBristow/luma/issues) page with your operating system, Luma version, and steps to reproduce the problem.

*(Please note: Luma is maintained solely by the author and is not accepting outside code contributions.)*

---

## Licence

All rights reserved © 2026 Benjamin Bristow.

This repository is source-available for viewing and reference purposes only. Permission is not granted to use, copy, modify, distribute, sublicense, or sell this software or its source code without prior written permission. See [`LICENSE`](LICENSE) for full details.

---

**Built by [Benjamin Bristow](https://github.com/BenjaminBristow).**