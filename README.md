# ESP32 Workbench for GitHub Pages

## Publish

1. Extract the ZIP. Upload **its contents** to the root of a GitHub repository on the default branch. Include the hidden `.github/workflows/compile.yml` file. On Mac press **Cmd + Shift + .** in Finder to show hidden files. If the web uploader skips it, use **Add file → Create new file**, name it `.github/workflows/compile.yml`, and paste the supplied workflow. The repo root should contain `index.html`.
2. In **Settings → Pages**, select **Deploy from a branch**, your default branch, and **/(root)**. Save. In the repository’s **Actions** tab, enable workflows if prompted and check that **Compile ESP32** appears. The delivery job needs permission to write a Git blob in this repository.
3. Open the published HTTPS site in desktop Chrome or Edge. Under **GitHub & board settings**, confirm `owner/repository` and enter a fine-grained GitHub personal access token scoped to this repository with **Actions: Read and write** and **Contents: Read**. Create it in GitHub account settings → Developer settings → Personal access tokens → Fine-grained tokens. Each builder uses their own authorized account. The token stays in tab memory until reload. Never add it to the repository.
4. Plug in your ESP32, click **Connect ESP32**, select the serial port, then **Upload**. The default sketch blinks GPIO 2 on the 30-pin DOIT-style board. Verify compiles without a device. A fresh runner downloads the ESP32 toolchain, which can take several minutes. Later runs can restore the board package cache.

## Usage

- Choose the board ID from the list, or enter another installed Espressif core board ID. The default is `esp32doit-devkit-v1`. ESP32 core version 3.3.12 is pinned to match the working local setup.
- Open one or more sketch source files, or edit directly. Files share a single Arduino sketch folder. The imported main file becomes `Sketch.ino`. Save current file downloads the active tab. Sketch files, board, libraries and repository settings autosave in this browser.
- List Arduino Library Manager library names one per line. Include `@version` to pin a library. Builds receive the whole sketch, board and dependency list. GitHub's workflow dispatch size limits this version to 60 KB per project request.
- A successful build returns individual binary downloads labeled with their flash offsets. Upload writes all build segments at their compiler-generated addresses at 115200 baud. For standalone firmware, choose a binary and its documented offset under **Flash a binary file**. Use a compatible merged image if you need to flash a complete standalone firmware in one operation.
- Serial monitor sends and receives text with an adjustable baud rate. Close other apps using the serial port. Workbench releases its own monitor before flashing.
- The first connection requires Chrome's device picker. Flashing requires the laptop's USB driver and an ESP32 serial bootloader. Anyone with the page can use the monitor and prebuilt binary flasher. Compiling requires GitHub access.

## Where builds run

The browser dispatches `.github/workflows/compile.yml`. A read-only build job installs Arduino CLI and the selected libraries on a GitHub-hosted Linux runner. It compiles the project, reads the generated flash layout, and packages compressed segments or compiler errors. A separate job publishes the result as a Git blob in the same repository. It returns the blob ID through the run's job metadata. Chrome retrieves the result directly from GitHub's API, checks the detected chip family for compiled uploads, and flashes over Web Serial using bundled Espressif esptool-js 0.7.1.

Use a repository whose visibility suits your sketches. Workflow inputs, artifacts and firmware can contain source code or embedded credentials. Avoid including passwords or private keys. The intermediate artifact is retained for one day. Git blob retention is controlled by GitHub. Only trusted collaborators should have write access to the workflow or Pages source. Actions usage is subject to your GitHub plan. Keep the tab open during the build and upload. The View GitHub run link shows runner or permission errors.
