# HERA Flight Lab

HERA Flight Lab is a browser-based drone flight simulator with a 3D model based on the RtR HERA. It includes two practice courses. [RtR HERA](https://www.rtrobotics.com/products/hera)

## Run locally

Use Node.js 20.19 or later on the 20.x release line, or Node.js 22.12 or later. The simulator requires a browser with WebGL 2 support.

From the project directory, install dependencies and start Vite.

```bash
npm ci
npm run dev
```

Open the URL printed in the terminal. To test on a phone connected to the same Wi-Fi network, run `npm run dev -- --host 0.0.0.0` and open the **Network** URL shown by Vite on the phone.

Run `npm run build` to generate the static site in `dist`. Run `npm run preview` to serve that build locally over HTTP.

## Flight courses

- **Figure-8 Flight**. Take off from pad H, fly the outer perimeter, maintain the target altitude of 5 m through both loops of the figure eight, then return to pad H and land.
- **Rescue Pilot**. Fly under a bridge, weave around utility poles, circle a landslide to survey it, deliver a rescue buoy to the safe zone, and take supplies to an isolated house while avoiding the no-fly zone. The 3D scene is six times the scale of the reference layout. The flight instruments report measurements at the diagram's original dimensions of 6 × 3 × 3 m.

Select **View reference diagram** to open the corresponding image from `sa_hinh`. The number and placement of the waypoints follow the reference layout.

Select **Start Flight** to open the full-screen cockpit. The flight guide opens on the first flight in each browser. The cockpit toolbar lets you switch between Angle and Acro, adjust wind, change cameras, connect a controller, pause, restart, or exit the flight.

## Controls

| Key | Action |
| --- | --- |
| `W` / `S` | Increase / decrease altitude |
| `A` / `D` | Yaw left / right |
| `↑` / `↓` | Move forward / backward |
| `←` / `→` | Strafe left / right |
| `Shift` | Boost |
| `Space` / `P` | Start, pause, or resume flight |
| `V` | Cycle through Chase, FPV, and Ground cameras |
| `M` | Switch between Angle and Acro |
| `E` | Pick up or release the buoy, or drop supplies in the designated zone |
| `R` / `Esc` | Restart / exit flight |

On mobile, use the left stick for altitude and yaw and the right stick for horizontal movement. Both sticks work at the same time. A payload button appears between the sticks when the course calls for it. The keyboard and virtual stick layouts draw on the Drone Việt simulator. [Drone Việt](https://www.droneviet.vn/bay-mo-phong)

Connect a controller over USB or pair it over Bluetooth in your device settings, then press any button to make the controller available to the browser. The default layout uses both sticks. Press A or Cross to handle the payload and hold RB or R1 to boost. Use **Mapping and calibration** to remap axes and buttons, invert inputs, or adjust deadzones.

## Deploy to Vercel

Import the GitHub repository and select **Vite** as the framework preset. Use `npm run build` as the build command and `dist` as the output directory. Leave environment variables blank.
